-- ---------------------------------------------------------------------------
-- Settings.
--
-- This is what replaces the 25 `mv7.*` localStorage keys the Console uses
-- today — theme, wallpaper, dock contents and position, window layout, icon
-- coordinates, widgets per space, focus mode, notification style, wake word.
--
-- Those keys die with a browser profile, which is why the desktop looks like a
-- stranger's on a second machine. Here they follow the person.
--
-- Split by what the setting is ABOUT, not by who set it:
--   user_settings      — travels with the person across every workspace.
--   workspace_settings — belongs to the workspace, shared by its members.
-- ---------------------------------------------------------------------------

create table app.user_settings (
  user_id    uuid not null references auth.users on delete cascade,
  key        text not null,
  value      jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

create table app.workspace_settings (
  workspace_id uuid not null references app.workspaces on delete cascade,
  key          text not null,
  value        jsonb not null,
  updated_at   timestamptz not null default now(),
  primary key (workspace_id, key)
);

-- Which workspace each person is currently looking at. Stored server-side so a
-- workspace_id can never be taken from a request body — the OS already learned
-- that lesson once, when it made scopeFor() stamp appId from the registration
-- rather than from the caller.
create table app.user_state (
  user_id            uuid primary key references auth.users on delete cascade,
  active_workspace   uuid references app.workspaces on delete set null,
  updated_at         timestamptz not null default now()
);
