# Contributing to Chitti

Thank you for helping. Bug reports, fixes, translations and documentation are all welcome.

## Before you start

- **Found a bug?** Search [the issues](https://github.com/sriram369/chitti/issues) first, then [open one](https://github.com/sriram369/chitti/issues/new/choose). Say what you did, what happened, and your version from **Settings → About**.
- **Have an idea?** Open an issue and describe the problem before writing code. It saves you from building something that does not fit.
- **Security problem?** Do not open an issue. Follow [SECURITY.md](./SECURITY.md).
- **Small fix?** Go straight to a pull request.

## Set up

You need [Vite+](https://viteplus.dev/guide/) (it brings the right version of Node) and [Rust](https://rustup.rs).

```sh
git clone https://github.com/sriram369/chitti.git
cd chitti
vp i
vp run dev
```

Open the pairing link it prints. This copy of Chitti keeps its data in `~/.chitti/dev`, away from an installed one. The [development guide](./docs/operations/00_development.md) covers the desktop app, installers and more.

Choose the `Replay (dev)` provider to work on the interface without spending any of your Claude or Codex allowance.

## Where things are

| Folder               | What it holds                                                      |
| -------------------- | ------------------------------------------------------------------ |
| `apps/web`           | The interface: React and Tailwind                                  |
| `apps/desktop`       | The desktop window around it: Electron                             |
| `apps/server`        | The server that runs coding agents: TypeScript                     |
| `native/chitti-core` | Chitti's own records, such as your agents: Rust                    |
| `packages/`          | Code shared by the three apps                                      |
| `docs/`              | Guides for people using Chitti, and notes for people working on it |

[AGENTS.md](./AGENTS.md) has the conventions. It is written for coding agents and just as useful to people.

## Pull requests

1. **One change per pull request.** Leave unrelated cleanup for another.
2. **Check it before you push:**

   ```sh
   vp run check                       # format, lint and types
   vp test run path/to/file.test.ts   # the tests near your change
   vp run test:chitti-core            # if you touched the Rust code
   ```

3. **Say how you know it works.** Describe what you tried and what you saw. For a change people can see, add a picture from before and after.
4. **Add a test when it would catch a real mistake.** A fix does not always need one. [Testing](./docs/internals/15_testing.md) says when it does.
5. **New words on screen need translating.** Run `vp run i18n:generate` in `apps/web` and fill in what you can. We help with the rest.

`Check` has to pass before a merge. A pull request runs only the jobs its change can break, picked by [`ci-changes.mjs`](./.github/scripts/ci-changes.mjs); `main` always runs all of them. To try a change as an installed Mac app, a maintainer can run **Release** by hand on its branch: it builds the app and publishes nothing. Write commit titles as a plain sentence that says what changes, such as "Keep an agent's draft when you switch chats".

You may use AI tools. You are responsible for what you send: read it, run it, and be ready to explain it.

A fix for something that also happens in [T3 Code](https://github.com/pingdotgg/t3code) usually belongs there first, and reaches Chitti with its next release. [Following T3 Code](./docs/internals/upstream.md) explains how.

## License

By contributing you agree that your work is released under the [MIT License](./LICENSE). Everyone taking part follows the [code of conduct](./CODE_OF_CONDUCT.md).
