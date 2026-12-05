# Formal models

TLA+ models of the state machines that the code carries without naming them, checked with TLC.
Each folder has its own README with the model list, the properties, the mutants that prove each
property can fail, the replays that reproduce a finding against the real code, and the commands to
run it again.

| Folder              | What it models                                                                     |
| ------------------- | ---------------------------------------------------------------------------------- |
| `webdav/`           | locks, conditional writes, MOVE/COPY and tree removal, and the R2/S3 move journal  |
| `auth/`             | owner creation, sessions, step-up, API keys and their scope, the audit log         |
| `storage/`          | mounts, backends, Durable Object lifetime, key scope against mount removal         |
| `dashboard/`        | the Dashboard's step-up dialog, sign-in, key creation and selection                |
| `delivery/`         | CI, tags, release and deploy, migrations and the order they run in                 |
| `site/`             | the marketing site: language redirect, appearance, search, menu, hero light, build |
| `fstar/webdav-xml/` | F\* models of the WebDAV XML writer and reader, name escaping and hrefs (not TLA+) |

## Findings

A finding is a schedule the model allows and the code allows too, shown by a replay or a test
against the real code. Findings are open until a pull request fixes them.

- **WebDAV**: a PUT streams its body after the lock check, so a lock granted in between is
  overwritten; `If-None-Match: *` and `If-Match` on PUT are check-then-write; `removeTree` deletes
  a lock granted in between; MOVE or COPY over an existing destination leaves locks under the
  replaced one. (Fixed: the R2/S3 move journal no longer overwrites an edit or merges into a
  recreated destination when it resumes.)
- **Auth**: a half-created owner (user row without its account row) leaves the instance unable to
  sign up or in. (Fixed: a key made while its mount is removed or renamed is revoked; a username
  change and the 2FA enrollment steps are audited; key metadata that is not an object makes the key
  malformed, so it is refused.)
- **Storage**: none open. (Fixed: a removed backend's Durable Object is closed for good after its
  record is deleted, and a stale move journal cannot merge into a recreated destination.)
- **Dashboard**: the step-up dialog hangs until reload when it unmounts while pending; a second
  sign-in is needed after the session expires; a key's secret is never shown when the form is
  cancelled while the request is pending.
- **Delivery**: none open.
- **Site**: none open.

Fixed since the models found them: stale ticks in the Dashboard's selection (pruned when the listing
changes) and a finished form closing the next form's dialog (`useFormDialog.show` hands each form its
own `hide`); `deploy.yml` deploying an old commit (it checks the tip of `main`), a manual deploy that
reports success without secrets (it fails), destructive D1 migrations (`scripts/check-migrations.ts`),
a `v*` tag on a commit outside `main` (the `on-main` job); and all six site findings (fragment of the
language redirect, new-tab clicks on the language switcher, the theme glyph at first paint, the blank
hero frame on resize, the phone menu on a link to the current page, the theme in another tab). A tag
ruleset for `v*` is not in `.github/rulesets/`.

Accepted, with the reason in each README: revocation lag of up to 30 s across isolates, a password
change that keeps other sessions, writes in flight while a mount is removed, same-name uploads.

## F\* scan

`formal/fstar/` holds refinement-type models of pure parsing and arithmetic (F\* 2025.12.15 with z3;
nothing there is part of `bun run check`). Each folder has its own README with what is proved and
what is not modelled. The scan found and fixed:

- `POST /api/keys` with `expiresInDays` from 366 to 3650 answered 500: Better Auth caps a key at 365
  days unless `keyExpiration.maxExpiresIn` says otherwise.
- A file name that XML 1.0 cannot hold (U+0001, U+000B, U+FFFE, …) made every PROPFIND of its folder
  unparseable; CR in a name or dead property came back as LF; a dead property in the XML namespace
  and a namespace containing `}` produced invalid XML.
- A dead property of an entry named `__proto__` was lost (also through a Mount).
- `parseHttpDate` read `Date.parse` leniency (`0`, `garbage 5`, `31 Feb`) as dates, so
  `If-Unmodified-Since: 0` answered 412; a Range with both ends above 2^53 was misjudged.

Reported, not changed: the If header strips `W/` from entity-tag conditions and cuts a tag at the
first `)` or `]`; a scoped key's PROPFIND shows the whole backend's `quota-used-bytes`; the Durable
Object `read` does not clamp `stop` to the file size (unreachable through HTTP); GET serves the
stored `Content-Type` inline with no `nosniff` or `Content-Disposition`.
