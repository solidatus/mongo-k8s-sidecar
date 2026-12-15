# Review instructions for this repo

Standing instructions for `/solidatus-pr-review-max:pr-review` in `mongo-k8s-sidecar`. Judge changes against
`BEST_PRACTICES.md`. The rules below cover what a reviewer would get wrong without repo context.

## Versions

- Do not flag the "Node version bump" commit from `teamcity` on `stable`, or its merge back to `master`. It is the
  automatic patch bump after a release.
- Do not ask a fix to bump the version in `package.json`. Do flag a new setting or a behaviour change deployers notice
  that leaves the version at the last released one (see "Versioning" in `BEST_PRACTICES.md`).

## Production data

- The repo is public. Flag any real client name, cluster, namespace, host name, IP address or production log line
  anywhere in the diff, in a commit message, or in the PR title or body. See "Production data" in
  `BEST_PRACTICES.md` for what counts.

## Branches

- A release PR from `master` to `stable`, a merge from `stable` back to `master`, a merge-back PR from
  `stable-conflicts` and a Dependabot PR have no ticket. Do not flag that.
- On a release PR or a merge from `stable`, do not flag the ticket keys in its commits. They come from changes already
  merged.

## Tests

- Do not flag the integration tests as not run when the machine has no Docker. Say they were not run instead.
