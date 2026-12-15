# Best practices

Standards that apply to all work on the sidecar: while writing code, while reviewing it, and everything in between.
They supplement the general concerns of correctness, security, code quality, performance, test coverage and edge
cases.

The sidecar manages the MongoDB replica sets behind client production sites. A wrong reconfig can drop a member or
leave a set without a primary, so changes to replica set handling get the most care, in code and in review.

## Release notes

- Every change that alters what the sidecar does, or what a deployer has to set, ships with a `CHANGELOG.md` entry,
  or an explicit reason for none.
  - Put the entry under the heading for the version in `package.json` on `master`, which is the next release (see
    "Versioning"). Add that heading, as `## [x.y.z]`, at the top when it is not there yet.
  - Use the Keep a Changelog sections the file already uses: `### Added`, `### Changed`, `### Fixed`.
  - Write for the people who deploy the sidecar: what changes for them, which setting to read about, and what happens
    on upgrade. Name settings by their environment variable and give the default, as `` `LOG_DEBUG` (default
    `false`) ``.
  - Follow the existing entries: no ticket keys, and one entry per change, however many files it touched.
  - When a release changes what deployers see on upgrade, open the version with a short paragraph that says so, as
    0.18.0 does.
- A dependency bump gets no entry of its own. A release whose only changes are dependency bumps gets one `### Changed`
  line: "Updated dependencies, fixing known vulnerabilities."

## Documentation

`README.md` is the user doc. Say what the sidecar does and what changes for the deployer; leave MongoDB and Kubernetes
themselves to their own docs.

- A new setting gets a row in the Settings table of `README.md`, with its default. The default in the table must match
  the one in `src/config.ts`.
- When a change alters how members are named, added, renamed or removed, update the matching part of `README.md`.
- When a change alters how the tests run or what the integration harness covers, update the Tests section of
  `README.md`, including its "Not covered yet" line.
- Do not update `example/` to match the code. It is upstream material, not a supported deployment.

## Production data

The sidecar runs in client production clusters, and this repo is public on GitHub. Never copy production data into
it. That means anything that identifies a client or their environment: client names, cluster, project and namespace
names, pod and service names, host names, IP addresses, replica set names, and raw log lines or `rs.status()` output
from a production cluster.

- Use the made-up names the repo already uses: `mongo-prod-0.mongodb.db-namespace.svc.cluster.local` in `README.md`,
  and `db-0.db.test-ns.svc.cluster.local` in the tests.
- This applies everywhere: `README.md`, `CHANGELOG.md`, `CLAUDE.md`, this file, `.claude/`, code comments, test names
  and fixtures, commit messages, and PR titles and bodies.
- When a doc, comment or PR needs to say where something was seen, say "a production replica set", not which client,
  cluster or namespace.

## Branches

- PRs target `master`. A release is a PR from `master` to `stable`; its TeamCity PR build needs approval to start.
- The TeamCity build on `stable` publishes the image to the dev, prod and external registries and creates the GitHub
  release (`github-release.sh`). It then commits a patch bump to `package.json` on `stable`, named "Node version
  bump".
- `.github/workflows/auto_mergeback.yaml` merges `stable` into `master` after that commit and every night at 23:00
  UTC. If the merge conflicts, it pushes `stable-conflicts` and opens a PR from it to `master`.

## Versioning

- The version in `package.json` on `master` is the next release. TeamCity bumps the patch after each release, so a fix
  leaves the version as it is.
- Follow SemVer. A PR that adds a setting or changes behaviour in a way deployers notice bumps the minor version in
  `package.json` and `package-lock.json` itself, as the 0.18.0 change did. Bump at most once per release: if the
  version on `master` already carries a minor or major bump that is not released yet, leave it.
- Announce a breaking change plainly and loudly in the changelog:
  - What breaks, so deployers can judge if they are affected.
  - How it breaks, e.g. the sidecar logs "Some message" and stops adding members.
  - The migration path, ideally with the setting that keeps the previous behaviour.

## Tests

- `npm test` runs the unit tests (`tests/*.test.ts`) with Vitest. They need no mongod and no Kubernetes, and run in
  milliseconds. They need Node 24 (`.nvmrc` is `lts/krypton`).
- `src/config.ts` reads the environment once, at import. Settings the unit tests rely on are pinned in the `env`
  block of `vitest.config.mts`; a test that needs another value has to set it before the module under test loads.
- `npm run test:integration` runs `tests/integration/` against three real `mongo:7` containers. It needs Docker and
  takes about a minute. `npm run test:integration:down` removes the containers after an interrupted run.
- The integration scenarios walk one replica set through its life in order and share state. Do not reorder them or
  run them in parallel; add a new scenario where it fits in that order.
- Every behaviour change gets a unit test. Add an integration scenario when the behaviour depends on what a real
  mongod does: elections, reconfig checks, heartbeats.
- Follow the ESLint and Prettier config in `eslint.config.mjs` and `.prettierrc` (`npm run lint`,
  `npm run format:check`).

## Docker image

- `Dockerfile` follows the Solidatus
  [Dockerfile best practices](https://www.notion.so/solidatus/Dockerfile-Best-Practises-197d1b030a5b80b18a09ef23b5348a7c):
  a build stage, then a runtime stage that runs as user `3737` and has no `npm`.
- Keep the Node major version the same in `package.json` (`engines`), `.nvmrc`, both `FROM` lines of
  `Dockerfile` and the `FROM` line of `Dockerfile.itest`.

## Edge cases

Handle edge cases:

- For strings, consider `undefined`, `null`, empty string `''`, and blank string `'   '`. Settings come from the
  environment as strings; trim them and compare case-insensitively where the README says so.
- For optional values and properties, consider `undefined` and, where pragmatic, `null`.
- For numbers with special meaning, consider `-1`, `0`, `1`, negative numbers, `NaN`, etc. A setting parsed with
  `parseInt` gives `NaN` for a value that is not a number.
- For the replica set, consider a set with no primary, a member that has never been reachable, a pod that is a member
  under a name the sidecar did not choose, and two sidecars acting on the same set at once.
- Give `if`/`else if` chains an `else`, and `switch` statements a `default`, or a correctly handled no-match case.

## Readability

Readability is highly valued.

- Follow the clean code guidelines on [Outline](https://outline.solidatus.dev/doc/clean-code-xpp8hHwX1c).
- Keep code readable; a change should not make code significantly more complex, or significantly less maintainable,
  performant, secure, testable, extensible, debuggable, user-friendly, intuitive, consistent with the rest of the
  codebase, consistent with industry best practices, or consistent with the principles of good software design.
- Where code makes a replica set change in a way that is not obvious, say why in a comment, as `src/worker.ts`
  already does.
- Build messages with template literals, not string concatenation, especially when split over multiple lines.

## Hygiene

- Log through `log` in `src/log.ts`. ESLint's `no-console` rule fails any other `console` call.
- Read settings in `src/config.ts`, not with `process.env` elsewhere. `src/log.ts` reads `LOG_DEBUG` directly because
  `src/config.ts` imports it.
- Never log passwords or connection strings that contain them.
- Avoid typos in code, comments, and documentation.
- Keep comments logical and relevant to the lines they are on.
