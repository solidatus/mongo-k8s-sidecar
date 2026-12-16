# mongo-k8s-sidecar

## Readme

See @README.md for the publish guide, the settings (environment variables) with their defaults, how the sidecar names
replica set members and renames them to the stable network ID, and how the unit and integration tests run.

## Best practices

See @BEST_PRACTICES.md for standards that apply to all work, writing and reviewing code alike (release notes, docs,
production data, branches, versioning, tests, Docker image, edge cases, readability, hygiene).

## Architecture

The repo has no architecture doc. The comments in `src/worker.ts` explain the work cycle and why each replica set
change is made the way it is (member names, the unhealthy and startup grace periods, the forced reconfig fence). Read
them before changing that code, and keep them true when you do.

## Docs and release notes

- `README.md` is the only user doc; there is no `docs/` folder. People who deploy the sidecar read its settings
  table.
- `CHANGELOG.md`: all releases since 0.18.0, in the Keep a Changelog format. Entry rules are in `BEST_PRACTICES.md`.
- `example/` holds Kubernetes manifests kept from the upstream project (`cvallance/mongo-k8s-sidecar`). They are not
  kept in step with the code.

## Agent skills

Agent-facing config lives under `.claude/agent-docs/`. Where a skill names `docs/agents/...` or `docs/adr/`, read
`.claude/agent-docs/...` and `.claude/agent-docs/adr/` instead.

### Issue tracker

Issues live in YouTrack, project `SOL`, reached via the `youtrack` MCP server, not GitHub Issues. See
`.claude/agent-docs/issue-tracker.md`.

### Triage labels

Default five-role vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`), applied
as YouTrack tags. See `.claude/agent-docs/triage-labels.md`.

### Domain docs

Single-context, with no `GLOSSARY.md` and no ADRs yet. `README.md` stands in for a glossary. See
`.claude/agent-docs/domain.md` for which parts, and where the glossary and ADRs go once started.
