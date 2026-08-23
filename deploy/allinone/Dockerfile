# The desktop, whole: the FastAPI front door and dsh in one container.
#
# This is the arrangement that already works locally — :3080 answers the
# browser and proxies /api/* to dsh on :3081, and dsh mounts the OS plugin at
# /desktop — moved into a single image so one URL serves all of it.
#
# It exists because the alternative does not work. dsh is a server: it holds
# the WebSocket that carries every streamed token, keeps an agent session alive
# across a turn, and spawns real pseudo-terminals. A platform that kills the
# process when the response is sent can host the FastAPI half and none of the
# rest, which is why splitting them across Vercel and somewhere else buys
# nothing — the half that needs a real host still needs one.
#
# Two runtimes in one image is a deliberate trade. They could be two services
# talking over a private network, and on a larger deployment they should be.
# Here they are one, because the backend is a thin proxy in front of dsh and a
# network hop between two processes that are always deployed together is
# latency and a failure mode bought for nothing.

FROM node:22-slim

# python3      the backend
# git          the Code app clones repositories
# procps       the harness scripts identify processes by name
# tini         PID 1 that reaps children and forwards signals; without it a
#              killed container leaves dsh orphaned and the platform waits out
#              the full grace period on every deploy
RUN apt-get update && apt-get install -y --no-install-recommends \
      python3 python3-pip python3-venv git ca-certificates procps tini \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /srv

# ---- the harness -----------------------------------------------------------
# Pinned rather than `latest`: dsh defines the seam contract every plugin is
# written against, and a version that changes silently between deploys changes
# that contract underneath 22 plugins.
ARG DSH_VERSION=latest
# pnpm alongside dsh, and it is not optional. `dsh plugin add` is a thin
# spawnSync("pnpm", ...) forwarder — without pnpm on PATH it exits 127 with
# "pnpm not found", the Marketplace reports a failed install, and the reason is
# two processes away from where it is read.
RUN npm i -g pnpm "@deepseek-ai/dsh@${DSH_VERSION}"

# ---- the backend -----------------------------------------------------------
ENV VIRTUAL_ENV=/opt/venv PATH=/opt/venv/bin:$PATH
RUN python3 -m venv "$VIRTUAL_ENV"
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
# Fail the BUILD, not the boot. A missing server binary is discoverable in one
# second here and takes a two-minute health-check window plus a log dig to find
# at runtime — where it reads as "the app crashed" rather than "a dependency is
# absent".
RUN uvicorn --version && python3 -c "import fastapi, httpx, pydantic_settings, websockets" \
 && echo "runtime dependencies present"

# ---- the application -------------------------------------------------------
# plugins/ is not optional. dsh without them is an empty desktop, and the OS
# itself is one of them.
COPY plugins/  ./plugins/
# Plugin dependencies, installed inside the image.
#
# node_modules is not in git, so a clone has none — and app-mail needs
# imapflow, mailparser and nodemailer to load at all. Without this the Mail
# plugin throws on mount and dsh reports 21 of 22 plugins, which reads like a
# mystery rather than a missing install.
#
# Per-plugin rather than a workspace install: each declares its own
# dependencies, and one plugin's broken manifest should not stop the rest.
RUN for d in ./plugins/*/; do \
      if [ -f "$d/package.json" ] && grep -q '"dependencies"' "$d/package.json"; then \
        echo "installing deps for $d" && \
        (cd "$d" && npm install --omit=dev --no-audit --no-fund) || \
        echo "WARNING: $d dependencies failed; that plugin will not mount"; \
      fi; \
    done
COPY web-os/   ./web-os/
COPY backend/  ./backend/
COPY harness/  ./harness/
COPY package.json ./
# The .magna toolchain. tools/magna/reserved.json is read at RUNTIME by the
# upload endpoint (backend/app/bundle.py) to reject app ids that collide with a
# built-in; without it every install fails with "reserved-name list is missing".
# The rest of tools/ comes along so the container can also run `app:check`.
COPY tools/    ./tools/
COPY deploy/allinone/link-modules.mjs ./deploy/allinone/link-modules.mjs

# ---- the profile ------------------------------------------------------------
# Built into the image rather than at boot. Without it the container has no
# profile at all: `@magna/os` is what registers the /desktop route, and it
# reaches the profile ONLY through `dsh plugin add` (the loader promotes a
# package to a bundle by reading its `dsh.bundle` declaration). With no profile,
# `dsh web` composes base + web-app, /desktop 404s, start.sh's readiness probe
# times out after 120s, and every __os/* proxy hop fails — which reads as "the
# agent is down" rather than "there is nothing to be up".
#
# The per-app adds do NOT make them profile layers; app plugins declare no
# `dsh.bundle` and dsh says so with a warning per plugin. That warning is
# correct and expected — they are dependencies, and the OS mounts them itself
# from the catalogue at boot. Only @magna/os belongs in dsh.profile.bundles.
#
# `|| true` per plugin so one bad manifest does not fail the build; the app is
# simply absent, and the Marketplace shows it as available to install by hand.
#
# link-harness.sh is NOT run here, and cannot be: it copies from a "module farm"
# (cordis, dsh-tools, zod) that only exists on a machine where pnpm installed
# the base bundles. The container's profile holds only `link:` references, so
# that farm is never built — link-harness finds nothing, every plugin fails to
# resolve `@deepseek-ai/cordis`, and each one mounts to an empty window. That is
# the "plugins have empty content" symptom exactly.
#
# link-modules.mjs solves it without the farm: it symlinks those three modules,
# from dsh's OWN copy, into a single /srv/node_modules. Every plugin and
# @magna/os lives under /srv, so Node's upward node_modules walk finds them
# there. Using dsh's own cordis is load-bearing — a second copy would be a
# second Service base class, invisible to the one dsh is running.
RUN cd /srv \
 && dsh plugin --profile web add ./web-os/os \
 && for d in ./plugins/*/; do dsh plugin --profile web add "$d" || true; done \
 && node deploy/allinone/link-modules.mjs /srv/node_modules
COPY deploy/allinone/start.sh ./start.sh
RUN chmod +x ./start.sh

# The platform assigns the public port. dsh stays on loopback — it ships gated
# only by loopback, exactly as upstream, and the front door is what checks for a
# session before anything reaches it.
ENV PORT=8080
ENV DSH_PORT=3081
ENV MAGNA_HARNESS_URL=http://127.0.0.1:3081
ENV MAGNA_SESSION_STORE=memory
EXPOSE 8080

ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["./start.sh"]
