# Publishing

`publisher` in `package.json` is a placeholder (`smorillas`): change it to the real Marketplace publisher ID before the first publish.

The repository URL in `package.json` is also a TODO.

## Release

1. Bump `version` in `package.json` and add the entry to `CHANGELOG.md`.
2. Commit, then tag and push: `git tag vX.Y.Z && git push origin main vX.Y.Z`.
3. `release.yml` runs on the tag: lint, typecheck, tests, build, `vsce package`, then publishes to the Marketplace, to Open VSX if `OVSX_PAT` is set, and creates a GitHub Release with the `.vsix`.

The workflow fails if the tag does not match `package.json`'s version.

## Visual Studio Marketplace

Needed once:

1. Create the publisher at <https://marketplace.visualstudio.com/manage> and use its ID as `publisher`.
2. Trusted publishing (no PAT stored): in the publisher's settings add a federated identity for this GitHub repository and the workflow `release.yml`. `vsce publish --oidc` (vsce 4.x) exchanges the job's `id-token` for a short-lived Marketplace credential.
3. Check the first release in the Actions log.

Manual publish with a PAT instead:

1. Create an Azure DevOps PAT with scope **Marketplace › Manage** (organization: all accessible organizations).
2. `export VSCE_PAT=<token>`
3. `npx @vscode/vsce publish`

## Open VSX

1. Sign in at <https://open-vsx.org> with a GitHub account and accept the Publisher Agreement.
2. Create an access token under Settings › Access Tokens.
3. Create the namespace: `npx ovsx create-namespace <publisher> -p <token>`.
4. Store the token as the repository secret `OVSX_PAT`. The release workflow publishes to Open VSX only when it is set.

Manual publish: `npx ovsx publish vault-notes-X.Y.Z.vsix -p <token>`.
