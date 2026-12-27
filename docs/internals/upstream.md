# Following T3 Code

Chitti is built on [T3 Code](https://github.com/pingdotgg/t3code), started from its release `v0.1.18`. T3 Code changes daily, so Chitti takes in whole releases, not single commits.

## How the two stay mergeable

- **The name is changed by a script, never by hand.** `scripts/rebrand-upstream.mjs` turns a T3 Code tree into one that says Chitti. Running it on each T3 Code release before merging means a merge never conflicts over the name. If you find a leftover, fix the script, run it, and commit both. Run on `main`, it also renames the lines that credit T3 Code (`git diff | grep '^-.*T3 Code'` finds them), so put those back.
- **Chitti's own code is in its own files** where that is possible: `native/chitti-core`, `apps/server/src/chitti`, `apps/web/src/components/{agents,rooms,crm,email,dashboard}`, `packages/contracts/src/chitti*.ts`. Hooks into T3 Code's files stay small.
- **The look is set through tokens** in `apps/web/src/index.css` and the standard palette in `packages/shared/src/themePalettes.ts`, not by editing components.

## Taking in a release

The branch `upstream` holds T3 Code's releases after the rename, and nothing else.

```sh
t3=https://github.com/pingdotgg/t3code.git
git fetch --depth 1 "$t3" refs/tags/v0.1.19:refs/t3/v0.1.19   # the release to take in
git switch upstream
git restore --source=refs/t3/v0.1.19 --staged --worktree .
node scripts/rebrand-upstream.mjs                    # from a copy on main
git add -A && git commit -m "T3 Code v0.1.19, renamed"
git switch main
git merge upstream
```

T3 Code's tags go under `refs/t3`, because some have the same names as Chitti's. Its history is over 2 GB and is not needed: Chitti's own history starts with one commit that holds T3 Code `v0.1.18` as released.

Then:

1. Delete again what Chitti does not ship (the list below). Git reports these as "deleted by us".
2. Run `vp run html-render:generate`, then `vp run i18n:generate` in `apps/web` and `apps/desktop`, then `node scripts/rebrand-upstream.mjs --translations <old release>` to fill in messages that are still English from T3 Code's translations. Read what it fills in: a short word such as "When" can mean two things.
3. Search for new addresses: `git grep -nE 't3\.codes|t3\.tools|t3\.gg'`. Chitti must not contact, link to or update itself from any of them.
4. Make sure Chitti's version is not below the T3 Code release it now contains, and raise it if it is ([why](../operations/03_release.md#choosing-the-version)).
5. Run every check and test, and open the packaged app beside an installed T3 Code. The two must not share data, ports, links or updates.

## What Chitti does not ship

The phone apps, the marketing site, the relay behind T3 Connect, T3 Code's evals and vendored references, its npm package, and its GitHub workflows.

## What still says T3

- `@t3tools/*` package names and symbols inside the code, such as `T3_MCP_TOOL_NAMES`. Nobody using Chitti meets them, and renaming them would make every merge conflict.
- Addresses that only name a format, such as `urn:t3:…`.
- T3's own services and branches: T3 Chat, `t3-words`.
- [LICENSE](../../LICENSE) and [NOTICE.md](../../NOTICE.md), which credit T3 Code and must keep doing so.

## Where Chitti differs on purpose

| Area              | Chitti                                                                                                                  |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Usage data        | Nothing is sent. The code stays, but has no address unless `CHITTI_TELEMETRY_HOST` is set, and every default is off.    |
| Updates           | Releases are found on GitHub through `chitti-release.json`, not on npm, where the name `chitti` could belong to anyone. |
| T3 Connect        | Off without build settings Chitti does not set.                                                                         |
| Links to a thread | `chitti://app/…`, answered by the installed app. There is no hosted web app.                                            |
| Data              | `~/.chitti`, with its own ports, app identifier and keychain entries.                                                   |
| Project file      | `chitti.json`, described by `assets/schema/chitti.json`. T3 Code's `t3.json` is not read.                               |
| Tools in Pi       | Registered once. T3 Code registers each twice, because its server name has a dash that Pi spells with an underscore.    |
| Icons             | Drawn from `assets/mark.svg` by `scripts/export-brand-icons.ts`.                                                        |
