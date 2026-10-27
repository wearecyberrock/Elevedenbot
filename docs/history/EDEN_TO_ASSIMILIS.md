# eden_to_assimilis — product milestone

## Vision

Assimilis is Shakir Russell's agent product: a cohesive, useful assistant that can
understand, evaluate and integrate compatible open-source capabilities through
controlled assimilation. The priorities are reliable customer service, useful
revenue work and measured operational efficiency—not a claim of consciousness.

Hermes Agent by Nous Research is the execution foundation, not newly authored
Assimilis source. Preserve its MIT license and attribution. The WebUI derives
from Hermes WebUI; retain its LICENSE and upstream notices. Vigil is the defensive
integration with approval-gated changes. Eden Memory (formerly ANANSI) is a
replaceable, permission-isolated memory/system-understanding component. AGY is an
optional external proprietary backend; its code is not assimilated or owned here.
Eden and Unname are legacy product names, not additional owners.

## What this checkpoint preserves

### Implemented / deployed owner surface

- Assimilis terminal launcher and protected tmux workspace, red/cyan branding,
  command/skill navigation, with original agents retained as explicit backups.
  Terminal customizations are preserved under `integration/terminal/` as patches,
  additions and launcher/skin sources, not as a replacement upstream checkout.
- Hermes-based Assimilis WebUI and branded login/intro, owner-session gate and
  existing public prefix routing. The browser uses the server-side Hermes agent
  loop; it is not a browser-to-provider API wrapper.
- Searchable GO navigation and Tools menu; unfinished tools are labelled rather
  than presented as working integrations.
- A-reactor presence and optional initiative UI. Visual state and local planning
  controls are not evidence of autonomous consciousness or a complete background
  execution service.
- Fixed short-window navigation clipping, pinned reachable settings gear,
  accessible account/profile menu and native Appearance/Settings destinations.
- Stopped the legacy dashboard shortcut from opening VPS loopback in a remote
  browser. The install-app popup is the successor user-facing function; PWA
  availability is governed by browser/OS support and requires user acceptance.

### Implemented / tested in staging, not released to customers

- Identity/session storage with bound Developer/Creator authority distinct from
  administrator claims, private personal/context records and quarantined skills.
- Encrypted BYOK save/list/revoke and selected-provider lookup with no silent
  owner/neighbor fallback. Saving a key does not prove inference entitlement.
- Scoped HTTP control-plane API, logout/disable/re-enable checks and reason-
  required audited developer inspection. Combined fixture suite: 27 passing
  tests, including overlapping threaded HTTP clients.
- Two disposable non-root workers each passed 16 focused offline containment
  probes using shared read-only engine code and private temporary state.
- Wha Gwan sidecar contract/approval-state implementation exists, without live
  WhatsApp transport promotion. It is a tool of Assimilis, not the main product.

## What is NOT complete

- The customer worker image cannot yet import Hermes: first observed missing
  dependency is `python-dotenv`. No tenant inference was performed in these
  workers. The failed all-extras native bundle is not a finished distribution.
- Reviewed core-only dependency provisioning, narrowly controlled provider
  egress, explicit tool policy, persistent tenant state and real BYOK inference
  remain release gates.
- Legacy account migration, immutable creator provenance across the old login,
  backup/restore and rollback acceptance are not complete. The existing owner
  gate uses a legacy compatibility heuristic, not the final canonical role model.
- Active-stream revocation/cancellation, transaction-level authorization races
  and all cross-user attachment/cache/job/export paths are not fully verified.
- Installed PWA availability is not offline inference; server login and network
  connectivity are still required. A browser install popup does not prove a
  taskbar/home-screen shortcut has actually been installed on a physical device.
- WebUI, terminal and WhatsApp remain separate conversations/runtimes unless an
  explicit authorized continuity path has been implemented and verified.

Customer access stays closed until the stated boundaries are exercised end to
end. Existing WhatsApp/customer data has not been deleted or migrated by this
checkpoint. Do not broaden the root owner WebUI gate to simulate multi-user
completion.

## Checkpoint and backup policy

The owner-authorized destination is production source branch `main` in the
existing repository. `eden_to_assimilis` is an annotated milestone tag, not a
replacement product name. Required legacy source and component licenses are
preserved; this milestone does not itself migrate live customer state or deploy
unfinished tenant execution. The source provenance receipt records the legacy
base SHA. Use a normal fast-forward push, never a forced history rewrite.

This is a **source/configuration-template checkpoint**, not a full VPS backup.
It intentionally excludes credentials, auth stores, private memories, sessions,
customer uploads/data, encrypted vault keys/databases, rollbacks, dependency
caches and large downloaded runtime images. Keep operational state backups
separate, access-controlled and tested. A local Git bundle provides an additional
portable source backup; it does not restore customer state or provider accounts.

## Verification commands

```
python3 -m unittest discover -s controlplane/tests -v
node --test webui/tests/test_assimilis_account.cjs
node --test webui/tests/test_dashboard_remote_loopback.cjs
node --test webui/tests/test_assimilis_install.cjs
node --test organelle/channels/wahgwan/tests/service.test.mjs
```

Browser/installation fixtures do not prove a physical device installation.
Runtime containment probes require the separately provisioned pinned probe
image and source snapshot; large binary inputs are deliberately not in Git.
The entire upstream WebUI test suite and GitHub CI have not been claimed green.
