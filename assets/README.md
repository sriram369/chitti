# Icons

[`mark.svg`](mark.svg) is the Chitti robot and the only file here to edit by hand. The colors and tile shapes are in [`scripts/export-brand-icons.ts`](../scripts/export-brand-icons.ts). After changing either, run this from the repository root and commit the result:

```sh
vp run icons:export
```

It draws one set of icons per release channel:

| Folder     | Channel     | Robot     |
| ---------- | ----------- | --------- |
| `prod/`    | Releases    | Lake blue |
| `nightly/` | Nightly     | Lilac     |
| `dev/`     | Development | Yellow    |

| File                  | Used for                                                                   |
| --------------------- | -------------------------------------------------------------------------- |
| `icon-macos-1024.png` | The Mac app. An 824 px tile, 100 px clear on each side to hold its shadow. |
| `icon-linux-1024.png` | The Linux app                                                              |
| `icon-windows.ico`    | The Windows app and its installer                                          |
| `web-*`               | The window's own page: favicon, splash screen and web app icons            |

`schema/chitti.json` describes a project's `chitti.json` to editors. A test in `packages/shared/src/t3ProjectFile.test.ts` writes it.

The pictures in `readme/` are screenshots of the packaged app for the project's front page.

The development `web-*` files are also copied to `apps/web/public`, which is what the app shows when run from source. A packaged build replaces them with its own channel's.

Three places draw the robot themselves, so change them with `mark.svg`: `apps/web/src/components/ChittiMark.tsx` and the two installer backgrounds in `apps/desktop/resources/dmg`.
