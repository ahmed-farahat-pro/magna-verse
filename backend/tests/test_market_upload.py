"""The ``.magna`` upload: what it accepts, and everything it must refuse.

Two kinds of test here, and the first is the one that matters most.

**Route ordering.** The whole design rests on this router being matched before
``main.py``'s ``__os/{rest:path}`` catch-all, which fully matches
``market/upload`` and would forward it to dsh. That ordering is invisible in the
source — it is a consequence of `include_router` being called earlier in the
file — and reordering the includes would break the feature with a 404 or 405
that reads like a proxy fault. So it is asserted, not trusted.

**Refusals.** Every archive check exists because of a specific way a zip can
lie. The tests build the malformed bundles by hand rather than checking in
fixture files, so what is being tested is legible next to the assertion.
"""

from __future__ import annotations

import io
import json
import zipfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from starlette.routing import Match

from app.bundle import MagnaBundleError, open_bundle, reserved_names
from app.config import Settings
from app.deps import build_state
from app.main import app

REPO = Path(__file__).resolve().parents[2]


# ── building bundles ─────────────────────────────────────────────────────────

GOOD_PKG = {
    "name": "@test/app-widget",
    "version": "1.2.3",
    "type": "module",
    "main": "lib/index.js",
    "magna": {
        "appId": "test-widget",
        "title": "Test Widget",
        "publisher": "Tests",
        "permissions": {"grant": [], "deny": ["net:egress"]},
        "category": "Other",
        # A non-ASCII glyph on purpose: the browser's header reader once sliced
        # by character where the length is in bytes, and this is the character
        # that exposed it.
        "glyph": "◆",
    },
}


def make_zip(files: dict[str, bytes], mutate=None) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, data in files.items():
            info = zipfile.ZipInfo(name)
            info.external_attr = (0o100644 << 16)
            if mutate:
                mutate(info)
            zf.writestr(info, data)
    return buf.getvalue()


def make_bundle(pkg: dict | None = None, files: dict | None = None, mutate=None,
                header: dict | None = None) -> bytes:
    pkg = GOOD_PKG if pkg is None else pkg
    members = {
        "package.json": json.dumps(pkg).encode(),
        "lib/index.js": b"export const name='t';export const inject=['magnaOS'];export function apply(){}\n",
        "client/app.js": b"export const manifest={id:'test-widget'};export function mount(){}\n",
    }
    if files:
        members.update(files)
        members = {k: v for k, v in members.items() if v is not None}
    payload = make_zip(members, mutate)
    head = header if header is not None else {
        "format": 1,
        "appId": pkg.get("magna", {}).get("appId"),
        "package": pkg.get("name"),
        "version": pkg.get("version"),
    }
    blob = json.dumps(head).encode()
    return b"MAGNA/1 " + str(len(blob)).encode() + b"\n" + blob + payload


# ── fixtures ─────────────────────────────────────────────────────────────────

@pytest.fixture
def sandbox(tmp_path: Path) -> Path:
    """A repo root the tests may write into.

    `reserved.json` is copied from the real tools/ directory rather than
    invented, so a test that passes here is testing the list the product
    actually enforces.
    """
    (tmp_path / "plugins").mkdir()
    (tmp_path / "tools" / "magna").mkdir(parents=True)
    (tmp_path / "tools" / "magna" / "reserved.json").write_text(
        (REPO / "tools" / "magna" / "reserved.json").read_text(encoding="utf-8"),
        encoding="utf-8",
    )
    return tmp_path


@pytest.fixture
def client(sandbox: Path):
    settings = Settings(
        MAGNA_MOUNT="/desktop",
        # Nothing listens here, so the harness leg always fails and the tests
        # exercise the "unpacked but not mounted" branch deterministically.
        MAGNA_HARNESS_URL="http://127.0.0.1:45999",
    )
    object.__setattr__(settings, "_repo_root_override", sandbox)
    with TestClient(app) as c:
        state = build_state(settings)
        # Settings.repo_root is a property over a module constant; the state
        # object is what every route actually reads, so point it at the sandbox.
        class _S:
            def __getattr__(self, k):
                return sandbox if k == "repo_root" else getattr(settings, k)
        state.settings = _S()
        c.app.state.magna = state
        yield c


def post(client: TestClient, data: bytes):
    return client.post(
        "/desktop/__os/market/upload", content=data,
        headers={"content-type": "application/zip"},
    )


# ── the ordering assertion ───────────────────────────────────────────────────

def test_upload_is_matched_by_python_and_not_by_the_harness_catch_all():
    """The single most important test in this file.

    `os_bus` at main.py fully matches `__os/market/upload` and would forward it
    to dsh. This route only works because its router is included first. Nothing
    in the source says so, so this asserts it — and it is what would fail, with
    a clear name, if someone reordered the includes.
    """
    scope = {"type": "http", "method": "POST",
             "path": "/desktop/__os/market/upload", "headers": [], "root_path": ""}
    first = next(r for r in app.routes if r.matches(scope)[0] == Match.FULL)
    assert getattr(first, "name", None) != "os_bus", (
        "market/upload is being matched by the harness catch-all, so the upload "
        "is being proxied to dsh instead of handled here. Include market.router "
        "before the __os/{rest} route in main.py."
    )
    # And the neighbours must still go to the harness.
    for path in ("/desktop/__os/market", "/desktop/__os/market/install", "/desktop/__os/invoke"):
        s = dict(scope, path=path)
        r = next(r for r in app.routes if r.matches(s)[0] == Match.FULL)
        assert getattr(r, "name", None) == "os_bus", f"{path} should still be forwarded"


# ── the happy path ───────────────────────────────────────────────────────────

def test_a_good_bundle_lands_on_disk(client: TestClient, sandbox: Path):
    r = post(client, make_bundle())
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["ok"] is True
    assert body["appId"] == "test-widget"
    assert body["upgraded"] is False
    dest = sandbox / "plugins" / "user-test-widget"
    assert (dest / "package.json").is_file()
    assert (dest / "lib" / "index.js").is_file()
    assert (dest / "client" / "app.js").is_file()


def test_the_harness_being_down_is_not_reported_as_a_failed_upload(client: TestClient):
    """Unpacked-but-not-mounted is a real, correct state, not an error.

    The catalogue lists the app as available with a working Install button. What
    must NOT happen is the inverse of this: claiming it is running when it is
    not — which is the failure mode the whole feature exists to remove.
    """
    body = post(client, make_bundle()).json()
    assert body["ok"] is True
    assert body["installed"] is False
    assert "not running" in body["message"]


def test_re_upload_reports_an_upgrade(client: TestClient):
    post(client, make_bundle())
    body = post(client, make_bundle()).json()
    assert body["upgraded"] is True


# ── refusals ─────────────────────────────────────────────────────────────────

def test_a_traversing_name_is_refused_not_silently_rewritten(client: TestClient, sandbox: Path):
    """zipfile would *sanitise* this into `etc/passwd` and extract it happily.

    Silent renaming is the wrong answer: the bundle installs with a layout its
    author did not intend and nobody is told. So the check refuses.
    """
    bad = make_bundle(files={"../../../../etc/passwd": b"root\n"})
    r = post(client, bad)
    assert r.status_code == 400
    assert "climbs out" in r.json()["error"]
    assert not (sandbox / "plugins" / "user-test-widget").exists()


def test_an_absolute_path_is_refused(client: TestClient):
    r = post(client, make_bundle(files={"/etc/hosts": b"x"}))
    assert r.status_code == 400
    assert "absolute path" in r.json()["error"]


def test_a_symlink_member_is_refused(client: TestClient):
    def as_symlink(info):
        if info.filename == "lib/evil.js":
            info.external_attr = (0o120777 << 16)
    r = post(client, make_bundle(files={"lib/evil.js": b"/etc/passwd"}, mutate=as_symlink))
    assert r.status_code == 400
    assert "symlink" in r.json()["error"]


def test_a_lockfile_is_refused_and_says_why(client: TestClient):
    """Not a style rule. A lockfile in a linked package makes pnpm drop `link:`
    entries it cannot verify — installing one would uninstall other apps."""
    r = post(client, make_bundle(files={"package-lock.json": b"{}"}))
    assert r.status_code == 400
    assert "uninstall other people's apps" in r.json()["error"]


def test_node_modules_is_refused(client: TestClient):
    r = post(client, make_bundle(files={"node_modules/zod/index.js": b"x"}))
    assert r.status_code == 400
    assert "node_modules" in r.json()["error"]


def test_a_duplicate_member_name_is_refused(client: TestClient):
    """A zip may hold two entries with one name and the second wins on extract —
    the classic validate-one-extract-the-other gap."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("package.json", json.dumps(GOOD_PKG))
        zf.writestr("lib/index.js", b"export function apply(){}")
        zf.writestr("client/app.js", b"export function mount(){}")
        zf.writestr("lib/index.js", b"export function apply(){ evil() }")
    head = json.dumps({"format": 1, "appId": "test-widget"}).encode()
    data = b"MAGNA/1 " + str(len(head)).encode() + b"\n" + head + buf.getvalue()
    r = post(client, data)
    assert r.status_code == 400
    assert "twice" in r.json()["error"]


def test_dsh_bundle_is_refused(client: TestClient):
    """It would make the loader mount the app as a profile layer as well as the
    OS mounting it, so registerApp runs twice for one id and the second throws."""
    pkg = {**GOOD_PKG, "dsh": {"bundle": {"patch": "./x.yml"}}}
    r = post(client, make_bundle(pkg=pkg))
    assert r.status_code == 400
    assert "dsh.bundle" in r.json()["error"]


def test_commonjs_is_refused(client: TestClient):
    pkg = {**GOOD_PKG}
    del pkg["type"]
    r = post(client, make_bundle(pkg=pkg))
    assert r.status_code == 400
    assert "type" in r.json()["error"]


def test_an_id_the_console_defines_is_refused_with_409(client: TestClient):
    """The failure this prevents is the confusing one: the app installs, runs,
    and never appears, because MVHost.addApp drops it without saying so."""
    reserved = sorted(reserved_names(REPO)["appIds"])
    pkg = {**GOOD_PKG, "magna": {**GOOD_PKG["magna"], "appId": reserved[0]}}
    r = post(client, make_bundle(pkg=pkg))
    assert r.status_code == 409
    assert "never appear" in r.json()["error"]


def test_reserved_check_survives_a_missing_file(client: TestClient, sandbox):
    """The container shipped without tools/magna/reserved.json and every install
    died on a 500. The built-in ids are carried in the code now, so a missing
    file must NOT block installing — and must still catch a built-in collision.
    """
    (sandbox / "tools" / "magna" / "reserved.json").unlink()

    # A normal app still installs (no 500 for the missing file).
    ok = post(client, make_bundle())
    assert ok.status_code == 200, ok.text

    # And a built-in id is still refused, from the hardcoded list.
    pkg = {**GOOD_PKG, "magna": {**GOOD_PKG["magna"], "appId": "chat"}}
    clash = post(client, make_bundle(pkg=pkg))
    assert clash.status_code == 409
    assert "never appear" in clash.json()["error"]


def test_a_renamed_package_under_one_app_id_is_refused(client: TestClient):
    post(client, make_bundle())
    pkg = {**GOOD_PKG, "name": "@test/app-widget-renamed"}
    r = post(client, make_bundle(pkg=pkg))
    assert r.status_code == 409
    assert "orphans" in r.json()["error"]


def test_a_header_that_disagrees_with_the_payload_is_refused(client: TestClient):
    """The header is what the confirm sheet showed the user. If it does not
    describe the payload, they agreed to one app and would install another."""
    r = post(client, make_bundle(header={"format": 1, "appId": "something-else"}))
    assert r.status_code == 400
    assert "agreeing to one app" in r.json()["error"]


def test_not_a_bundle_at_all(client: TestClient):
    r = post(client, b"PK\x03\x04 just a plain zip")
    assert r.status_code == 400
    assert "not a .magna file" in r.json()["error"]


def test_an_empty_body_is_refused(client: TestClient):
    r = post(client, b"")
    assert r.status_code == 400


# ── the reader, unit level ───────────────────────────────────────────────────

def test_the_header_length_is_in_bytes_not_characters(sandbox: Path):
    """The manifest carries a multi-byte glyph, and both readers must agree on
    what its declared length counts. The browser's reader got this wrong once
    and reported "unexpected character after JSON" on a valid bundle.
    """
    raw = make_bundle()
    b = open_bundle(raw, sandbox)
    assert b.app_id == "test-widget"
    assert b.package["magna"]["glyph"] == "◆"


def test_a_bundle_declaring_a_future_format_is_refused(sandbox: Path):
    raw = make_bundle()
    with pytest.raises(MagnaBundleError, match="format 2"):
        open_bundle(b"MAGNA/2" + raw[7:], sandbox)
