# Releasing

Three packages with the same version: `compose-typescript` here, `create-compose-typescript` in `create/`, and `compose-typescript-pictures` in `pictures/`.

## Once, on npmjs.com

For **each** of the three packages: Settings, "Trusted publishing", "GitHub Actions".

| Field | Value |
|---|---|
| Organization or user | `ahmadnathanfirdaus` |
| Repository | `compose-typescript` |
| Workflow filename | `publish.yml` |
| Environment name | `npm` |
| Allowed actions | leave as it is: only `npm stage publish` |

A connection that is not used within two days is dropped, so do this shortly before a release. Afterwards, "Publishing access" can be set to "Require two-factor authentication and disallow tokens".

A package has to be there before npm can connect it. The first version of a new one is published by hand: `npm publish` in its folder.

In the settings of the repository on GitHub, "Environments", make `npm`, and allow only tags that match `v*`.

## Every version

1. `node scripts/set-version.mjs 0.2.1` writes the version everywhere.
2. Write what changed into `CHANGELOG.md`.
3. Look whether the codecs in `pictures/codecs` need a newer version, because of their security. `pictures/codecs/README.md` has the addresses.
4. Commit, push to `main`, and wait until the checks are green.
5. `git tag v0.2.1 && git push origin v0.2.1`

`.github/workflows/publish.yml` runs all tests again and sends the packages to npm, where they wait. **Nobody can install them before you approve all three**: on npmjs.com under "Staged Packages", or with `npm stage list` and `npm stage approve <id>`. It stops when a file has another version than the tag, or when `CHANGELOG.md` says nothing about it.

## A version to try

`1.1.0-rc.1` is made in the same way: `node scripts/set-version.mjs 1.1.0-rc.1`, a section in `CHANGELOG.md`, and the tag `v1.1.0-rc.1`. The workflow gives it the name `next` on npm, so `npm install compose-typescript` still gives the last finished version. By hand that is `npm publish --tag next`, in all three folders. **Never publish one without `--tag next`.**

People try it with `npm install compose-typescript@next` or `npm create compose-typescript@next`. Look at the names with `npm dist-tag ls compose-typescript`.

## By hand

It works without GitHub too: `npm publish` here, then in `pictures/` and `create/`. The first command takes a moment, because it writes the type files. npm needs a few minutes until people can install the framework, and until then new projects cannot be installed. Publish from `next`, and wait with `create/` until `npm view compose-typescript version` says the new number. Merge into `main` and make the tag afterwards: the websites name the new version, and the workflow leaves out what is on npm already.

## Afterwards

- `npm create compose-typescript@latest` in an empty folder, then `npm install` and `npm run dev`.
- The extension for VS Code has versions of its own: `vscode/PUBLISHING.md`.
