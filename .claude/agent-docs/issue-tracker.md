# Issue tracker: YouTrack

Issues and PRDs for this repo live in YouTrack, project key `SOL` (tickets look like `SOL-18487`). The repo's GitHub
Issues are not used.

Load the `solidatus-youtrack:youtrack` skill before any YouTrack read or write. It holds the shared rules: MCP access,
reading, searching, fields, comments, closing, linking, and ticket IDs in branches, commits and PRs.

Triage labels are YouTrack tags, applied with `mcp__youtrack__manage_issue_tags`. See
`.claude/agent-docs/triage-labels.md` for the vocabulary.

## Pull requests as a triage surface

PRs as a request surface: no. `/triage` reads this flag.

The repo is public, but PRs come from the team and from Dependabot and are reviewed directly, not triaged as incoming
requests.

## When a skill says "publish to the issue tracker"

Create a ticket, as the `youtrack` skill says.

## When a skill says "fetch the relevant ticket"

Read the ticket and its comments, as the `youtrack` skill says.

## Wayfinding operations

Used by `/wayfinder`. The map is one YouTrack issue with subtask children as tickets.

- Map: an issue in `SOL` tagged `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body. Create with
  `create_issue`, then `manage_issue_tags` to add the tag.
- Child ticket: an issue linked to the map with `link_issues` using the subtask link type (map is parent). Tag it
  `wayfinder:<type>` (`research` / `prototype` / `grilling` / `task`). Once claimed, assign it to the driving dev.
- Blocking: `link_issues` with the depends-on link type - child depends on blocker. A ticket is unblocked when every
  issue it depends on is resolved.
- Frontier query: `search_issues` with `project: SOL tag: wayfinder:map` to find the map, then list its unresolved
  subtasks; drop any with an unresolved depends-on link or an assignee. First in map order wins.
- Claim: `change_issue_assignee` to yourself (`get_current_user` for your own login) - the session's first write.
- Resolve: `add_issue_comment` with the answer, set the state to resolved via `update_issue`, then append a context
  pointer to the map's Decisions-so-far with `update_issue`.
