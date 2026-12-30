# Publishing on XSPARC

Use one release per project, platform and version. An Android build and a Windows build may ship independently at the same version. Group files for the same platform and version in one release, including different CPU architectures or package formats.

| Platform key | Visitor label | Destinations |
| --- | --- | --- |
| `web` | Web apps | A permanent HTTPS app or game URL |
| `android` | Android | Google Play or an approved signed APK |
| `ios` | iPhone | Verified App Store listing |
| `linux` | Linux | Flathub, Snap Store, AppImage, DEB, RPM, tar.gz or ZIP |
| `windows` | Windows | Microsoft Store, EXE, MSI, MSIX or ZIP |

## Identity

- Keep a stable lower-case project slug such as `combo-crush`. Use a tag of the form `<slug>-<platform>-v<version>`, for example `combo-crush-android-v0.1.0`.
- Use two to four numeric version components. Put platform build codes in the build field. GitHub prereleases correspond to `beta`. Standard releases correspond to `stable`. Use a fresh version when moving from a test build to production.
- Keep the producer's approved, versioned filename. For new packages use `<slug>-<version>-<platform>-<arch>.<format>`. Architectures are `universal`, `arm64`, `armv7`, `x64` and `x86`. Use `universal` for store and browser links.
- Use exact release tags and filenames for app links. GitHub's repository-wide latest release could belong to a different app.
- Release binaries belong under GitHub Release assets. Keep app source, signing material, internal build records and private URLs outside this repository. Never upload an AAB as an installable APK.

## Checklist

1. Verify the build, signature, device requirements and distribution approval. Label test builds clearly. Review app support and privacy information for the website.
2. Prepare a draft with plain-language release notes and the exact tag. For direct downloads attach the reviewed packages and a `SHA256SUMS.txt` file. For web and store launches include the verified permanent destination. Include no temporary or authenticated links.
3. Compare uploaded asset names, byte counts and SHA-256 digests to the original files. Verify the channel before publishing. Never replace a published binary under an existing version.
4. Check the release and download anonymously. Recompute the checksum after downloading. For web or store destinations, check that the app opens or that the publisher, listing and rollout match the announcement.
5. Append one event per format and architecture to `catalog/<slug>/<platform>.json`. Use the UTC release date. Each file holds `schema` (1), `slug`, `name`, `platform` and `events`. Each event carries version, channel, date, requirements, notes and delivery information. The index lists the newest release for each combination of app, platform, format, architecture and channel.
6. Run `node tools/catalog.mjs --write` and then `node tools/catalog.mjs --check` with Node.js 22 or newer. Review the changed files and links before committing. The commands run locally without publishing.
7. A website handoff for a single event consists of `schema`, `slug` and `event`. Confirm the corresponding product profile separately. For an urgent removal, disable the affected download at its host and remove its public links. Record a withdrawal with the original event key, UTC date and reason. Also withdraw the website listing. Recheck earlier versions before making one available again.

The public index is a directory of releases. The website and each app maintain their own publication schedules.

## Directory checks

Run `node --test tools/catalog.test.mjs` and `node tools/catalog.mjs --check`.
The read-only workflow repeats these on pull requests and pushes to main.
Keep exactly one ordered pair of catalogue markers in README.md. If the
table is stale, regenerate it with `--write` and review the diff. These
checks do not fetch packages or establish which builds may be published.
