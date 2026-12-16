# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versioning: [SemVer](https://semver.org/spec/v2.0.0.html).
Releases before 0.18.0: see git history.

## [0.19.0]

### Changed

- With authentication on, the `MONGODB_USERNAME` user now needs the `clusterMonitor` role (or `clusterAdmin` or `root`) to create a new replica set, as the sidecar reads the replica set name from mongod's startup options. `clusterManager` alone is no longer enough for that step: the sidecar logs an error naming the missing role and does not create the set. Grant `clusterMonitor` before a fresh install. Existing replica sets are not affected.

### Fixed

- On a fresh install, the replica set was first created with the mongod's own host name as its only member and renamed to the stable network name a moment later. An app that connected in between could keep the old name and fail to reach the database until it was restarted. The set is now created under the stable network name from the start.
  - If mongod does not accept the stable network name as its own host, the sidecar now logs a warning with mongod's reason and tries again on the next cycle, instead of creating the set under the mongod's own host name. Check that `KUBE_MONGO_SERVICE_NAME` (default `db`) names the headless service of the mongo pods and `KUBE_CLUSTER_DOMAIN` (default `cluster.local`) the cluster's DNS domain.
- A site restored from another site's MongoDB data had no working database for about 5 minutes after it started. Its replica set config still named the source site's pod, which the sidecar only removed once `MONGODB_STARTUP_GRACE_SECONDS` (default `300`) had passed. When its own mongod is missing from the config, the sidecar now removes members in a namespace other than `KUBE_NAMESPACE` in the same reconfig that adds its pods. When every member is in another namespace, it does this after one work cycle (`MONGODB_LOOP_SLEEP_SECONDS`, default `5`) instead of waiting `MONGODB_FORCE_RECONFIG_GRACE_SECONDS` (default `30`). A replica set that spans namespaces on purpose loses its members in other namespaces whenever its config turns invalid. See the README for which member hosts count as being in another namespace.

## [0.18.1]

### Changed

- Updated dependencies, fixing known vulnerabilities.

## [0.18.0]

Makes replica set management more reliable: fixes cases where the sidecar could create a second replica set, drop a member or add the same pod twice. After upgrading, existing members are renamed to their pod's stable network name, one per cycle, unless `KUBE_NORMALIZE_MEMBER_HOSTS` is set to `false`.

### Added

- `KUBE_NORMALIZE_MEMBER_HOSTS` (default `true`): renames existing replica set members to their pod's stable network name, one member per cycle. Set to `false` to leave member host names as they are.
- `MONGODB_STARTUP_GRACE_SECONDS` (default `300`): how long a member that has never been reachable gets before it is removed, so a mongod still loading a large dataset is not removed while it starts.
- `MONGODB_FORCE_RECONFIG_GRACE_SECONDS` (default `30`): how long the replica set gets to elect a primary by itself before the sidecar forces a reconfig, and the minimum time between forced reconfigs.
- `LOG_DEBUG` (default `false`): logs extra detail, including the full replica set config on every reconfig.

### Changed

- The image no longer contains `npm`.
- Clearer logs when a member is removed: the reason, its state and how long it was unhealthy.
- Shorter reconfig logs. The full config is only logged with `LOG_DEBUG`.

### Fixed

- A pod that started with an empty data directory could create a second replica set next to the live one.
- Two sidecars could force reconfigs at the same time and silently drop a member.
- The same pod could be added to the replica set twice under different host names.
- One unreachable pod could stall the sidecar for every other pod.
- The sidecar crashed when its own mongod had been removed from the replica set. It now waits to be added back.
- Removing dead members and renaming members could block each other.
- When the sidecar cannot log in to a mongod, it now says so and names the credential settings to check. The replica set is not created until this is fixed.
- The settings table in the README now matches the real setting names and defaults.
- Updated dependencies, fixing known vulnerabilities.
