# Releasing Chitti

Pushing a tag such as `v0.2.0` builds everything and opens a **draft** release on GitHub. Nobody sees it until a maintainer reads the draft and publishes it. The work is done by [`release.yml`](../../.github/workflows/release.yml), which calls [`release-package.yml`](../../.github/workflows/release-package.yml) once for each platform and processor.

There is one channel. There are no nightly builds, no hosted web app, no phone app and no npm package. The npm name `chitti` is not ours, so nothing may tell people to install from there.

## Mac only, for now

A release holds the Mac files only. The Windows and Linux jobs are in the workflow and are skipped until the repository variable `RELEASE_ALL_PLATFORMS` is `true` (repository **Settings → Secrets and variables → Actions → Variables**). Before you turn it on, run the workflow by hand with it on, and try the apps on real Windows and Linux computers: saving an email password in their keychains has never been tested there. Then update the install tables in [README.md](../../README.md) and [install.md](../user/install.md).

## Choosing the version

Chitti uses `major.minor.patch`, with one extra rule: **the version must never be below the T3 Code release Chitti contains.** Some of T3 Code's own checks compare against the app's version, such as which models a version supports and which background service launcher it can update. A lower number would switch those off without an error. [upstream.md](../internals/upstream.md) says which release is in.

## Making a release

1. Set the version. The workflow stops if any of these disagree with each other or with the tag.

   ```sh
   node scripts/update-release-package-versions.ts 0.3.0
   # then the same number in native/chitti-core/Cargo.toml, and
   cargo update --workspace --offline --manifest-path native/chitti-core/Cargo.toml
   vp install
   ```

2. Copy `apps/server/src/policy/fixtures/current.json` to `v0.3.0.json` beside it, and freeze any new Windows Group Policy names in `apps/server/src/policy/policyTemplates.test.ts`. This proves that a later version still reads policies written for this one.
3. Merge that as a pull request and wait for `Check` to pass on `main`.
4. To try the build first, run **Release** by hand from the Actions tab. It builds and tests every file and publishes nothing.
5. Tag the merged commit and push the tag.

   ```sh
   git tag -a v0.3.0 -m "Chitti 0.3.0"
   git push origin v0.3.0
   ```

6. Open the draft. It is a normal release with "Beta" in its title, not a GitHub pre-release: the install commands and the app's update check use `releases/latest`, which skips pre-releases. Above the generated notes, say in plain words what changed, as a list of at most eight lines: the app shows only the first list before and after an update. How to install goes below it.
7. Download the installer for your own computer from the draft. Install it over the previous version, open an existing agent and send it a message.
8. Publish the draft. Installed copies find it from then on.

A published release is never changed, because people may already have the files and their checksums. To correct one, release the next patch version. A draft can be deleted together with its tag and made again.

## What a release contains

| File                                      | For                                                             |
| ----------------------------------------- | --------------------------------------------------------------- |
| `Chitti-*.dmg`, `.exe`, `.AppImage`       | Installing the app on Mac, Windows and Linux                    |
| `Chitti-*.zip`                            | Updating the Mac app                                            |
| `chitti-*.tar.gz`, `chitti-*-win32-*.zip` | The command line version. Intel Macs have none                  |
| `install-mac.sh`                          | Installing the Mac app from Terminal                            |
| `install.sh`, `install.ps1`               | Installing the command line version                             |
| `latest*.yml`, `*.blockmap`               | How the app finds and downloads an update                       |
| `chitti-release.json`                     | How the command line version and connected servers find updates |
| `SHA256SUMS`                              | The checksum of every file above                                |

GitHub also signs a statement of which commit and workflow built the files. Anyone can check it:

```sh
gh attestation verify Chitti-0.3.0-arm64.dmg --repo sriram369/chitti
```

## Signing the apps

The apps are not signed by Apple or Microsoft yet, because that needs paid accounts. Until then:

- **Mac:** the first launch of a copy downloaded in a browser is blocked. People open System Settings, Privacy & Security, and choose **Open Anyway**, or install with `install-mac.sh`, which macOS does not block. Updates from inside the app are not blocked.
- **Windows:** SmartScreen warns first. People choose **More info**, then **Run anyway**.

[install.md](../user/install.md) tells people the same. Change both when signing is added.

`scripts/build-desktop-artifact.ts --signed` already knows how to sign. To turn it on, pass `--signed` in `release-package.yml` and add these as secrets of a protected GitHub environment that only release tags can use:

- **Apple:** `CSC_LINK` (the certificate as base64 `.p12`), `CSC_KEY_PASSWORD`, `APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`.
- **Microsoft:** the `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET` and `AZURE_TRUSTED_SIGNING_*` values that the script reads.

## The key that signs Mac updates

Without Apple's signature, macOS cannot tell whose update it is given, so Chitti checks its own. The release workflow signs each Mac file in `latest-mac.yml` with a private key, and the app refuses a file that does not match the public key in [`macUpdateSignature.ts`](../../packages/shared/src/macUpdateSignature.ts).

- The private key is the secret `CHITTI_MAC_UPDATE_KEY` of the GitHub environment `release`, which only `v*` tags can use. GitHub never shows it again.
- The maintainer's backup is in the login Keychain of the Mac it was made on, under **Chitti update key**.
- **Losing both copies means installed apps can never accept an update again.** Everyone would have to download a new version by hand.
- **Anyone who has it can send people an update.** If it leaks, make a new key, put its public half in the app, and tell people to install that version by hand. Installed copies only know the old key.

The first release with a new key still has to be signed with the old one, or installed copies refuse it. A build from a branch is not signed, so installed apps refuse it too.

## Rules that keep installed copies working

- **Everything or nothing.** The last job checks that every file is present before it makes the draft. Never publish a draft with files missing: a copy that looks for its own file would fail to update.
- **The Node version stays exact.** `engines.node` in the root `package.json` is the version packed into the command line archives, and a mismatch stops the build.
- **Never regenerate `scripts/fixtures/desktop-launch`.** It is an old database on purpose. Opening it in the packaged app proves that people's existing data still loads.
- **Never edit the frozen files in `apps/server/src/policy/fixtures`,** for the same reason.
- **Windows keeps its server in `resources/server.asar`,** with native parts beside it, and carries the Linux command line archive for WSL. The packaging script checks all of this while building.
