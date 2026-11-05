# Approved toolbox delivery

## Owner-selected scope
- Dedicated network-enabled toolbox; never mount owner credentials, customer state or the Docker socket inside it.
- Keep permitted third-party source packages under `hackingtools/`, with their original licences and pinned provenance. Install programs only when requested in the toolbox.
- Publish on `feature/hackingtools-toolbox` in `wearecyberrock/Elevedenbot`, not main.
- Sidebar selection opens a genuine interactive interface when known; otherwise show launch/install instructions. Expand icon remains the information popup.
- Default batch concurrency: four independent target jobs, reduced for heavy/conflicting tools. Do not manufacture native batch support for interactive programs.
- Label server/desktop/device requirements and high-impact tools with visible red warnings and explanatory text.

## Acceptance gates
1. Inventory all catalogue entries and unique upstream source references; distinguish source downloaded, installed, runnable, hardware requirements and review status.
2. Retrieve permitted sources at immutable commits without executing upstream installers. Preserve licences. Keep unknown licences, source scan findings, oversized archives and inaccessible sources outside the published collection with an explicit reason.
3. Build a pinned toolbox base; test real interactive input, internet access, persistent data, absence of host credentials/devices/socket mounts, and denial of private/metadata destinations.
4. Expose on-demand manual installs through the toolbox terminal, not owner-host root. Inventory must refresh from the toolbox itself after changes.
5. Test sidebar/manual launching, risk/device labels, clear batch guidance and bounded four-job behavior. Preserve existing owner chat and working PTY fallback.
6. Review the exact publication set for credentials/private state and large files. Commit/push the feature branch and read back its exact remote SHA. Report source collection counts and exclusions honestly; a source package is not an installed program.

## Progress/evidence
This file records authorized scope, not completion. Actual test reports and collection manifests are separate. The existing no-network launcher remains the fallback until the replacement passes its gates.
