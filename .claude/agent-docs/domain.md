# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase. This repo is
single-context: one root `GLOSSARY.md` and one ADR directory, once they exist.

Neither exists yet. There is no `GLOSSARY.md` and no ADR. Until there is a glossary, these are the nearest thing to
one:

- The Settings table in `README.md` names every setting by its environment variable, with its default. Code and docs
  use those names.
- The rest of the top half of `README.md` defines the terms for member names: the pod IP, the namespace-scoped short
  name (`mongo-prod-0.mongodb:27017`) and the stable network ID
  (`$(statefulset name)-$(ordinal).$(service name).$(namespace).svc.cluster.local`), and normalization, which renames
  existing members to the stable network ID one member per work cycle.
- The comments in `src/worker.ts` explain the work cycle, the unhealthy and startup grace periods, and the forced
  reconfig and the time fence around it.

ADRs live under `.claude/agent-docs/adr/`, not `docs/adr/`, so agent docs stay together under `.claude/agent-docs/`.
Where a skill says `docs/adr/`, read and write `.claude/agent-docs/adr/`.

## Starting them

When a decision passes the three ADR tests in the `domain-modeling` skill (hard to reverse, surprising without
context, result of a real trade-off), write it as `.claude/agent-docs/adr/0001-<slug>.md` in the same change. Start
`GLOSSARY.md` the same way, the first time a change needs a term defined that `README.md` does not cover.

`BEST_PRACTICES.md` (release notes, docs, production data, branches, versioning, tests, Docker image, edge cases,
readability, hygiene) is loaded via `CLAUDE.md`. Treat it as binding alongside any ADR; an ADR that contradicts it is a
conflict to surface, not a silent override.

## File structure

```
/
├── GLOSSARY.md              ← once started
├── README.md                ← settings table, member names, normalization
├── .claude/agent-docs/
│   ├── issue-tracker.md
│   ├── triage-labels.md
│   ├── domain.md            ← this file
│   └── adr/                 ← once started
└── src/
    └── worker.ts            ← comments on the work cycle, grace periods, forced reconfig
```
