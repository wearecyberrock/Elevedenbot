# Shared Hermes runtime: packaging and containment findings

## Status

**Not production-ready; no real inference performed.** The official bundle is still incomplete. This work supplies a tested offline containment artifact and a minimal-core dependency export, not a counterfeit successful `hermes pm bundle` result.

No files in `/opt/Elevedenbot` were changed. No service was restarted, no port was published, no APT package was installed, no downloaded build script was executed, and no live owner profile, credentials, database, or environment was mounted into a worker. All new host artifacts are below `/opt/assimilis/runtime`. A local Docker probe image was created; disposable probe containers were removed.

## Why the original bundle failed, and why not install make

- `make` is absent; the reported original failure was the python-olm build. We did not rerun an all-extras build merely to reproduce that supplied failure.
- At pinned source `scripts/bundles/native.py:226-229`, native staging explicitly invokes `build_environment(..., all_extras=True, sealed=True, explicit=True)`.
- At `pyproject.toml:274-287`, Matrix's optional `mautrix[encryption]` pulls python-olm. Installing make alone is not evidence that libolm headers/libraries and other all-extras prerequisites are satisfied.
- The output directory has no `manifest.json`, `venv`, or `enabled-features.json`. The successful PM-runtime/tool staging is not a successful Hermes runtime.
- No upstream patch or fabricated official manifest was made.

The safe minimal route is **core-only frozen wheel dependencies**, plus a deliberately selected provider extra if needed. `core-requirements.txt` was actually exported from the existing `uv.lock` using the pre-existing pinned uv binary, offline, frozen, no-build, no default groups, no project emission. The export contains neither python-olm nor mautrix. It is a universal lock export with platform markers; it is not an installed Linux wheelhouse. Do not remove arbitrary dependencies from it or claim this broad core is a tiny bespoke runtime.

## Concrete artifacts and rerunning

- `package_probe.py`: verifies the existing source snapshot against the pinned Git archive; archives the already-local standalone CPython and its directly linked host glibc libraries with licensing notices; imports the archive as a Docker scratch image. No Dockerfile RUN step, network download or package build occurs.
- `probe-image/rootfs.tar`: local proof image root filesystem. It is not a production distribution. It contains the already-staged Python tree (including bundled site-packages), not an optimized minimal CPython installation.
- `probe-provenance.json`: exact source commit, important hashes, image ID, glibc inputs and snapshot exceptions.
- `engine-files.sha256.json`: per-file hashes for 6,200 byte-identical tracked snapshot files. Four PowerShell files differ only in line endings and are explicitly recorded, not silently called byte-identical. The staging snapshot deliberately lacks other tracked files; the absent list is preserved.
- `containment_probe.py`: stdlib-only in-container checks and actual `run_agent` import attempt.
- `test_containment.py`: checks the engine hash inventory before creating workers, validates Docker settings by `docker inspect`, runs two separate disposable tenant workers, reads their actual exit status, and removes them.
- `containment-results.json`: real test output. Its `passed` flag means **containment checks passed**, not inference success. `engine_import` separately records failure.
- `core-requirements.txt`: frozen core-only requirements with hashes, no extras.
- `reference/*.html`: retrieved official documentation pages used in the decision.

Rerun from any working directory:

```sh
python3 /opt/assimilis/runtime/package_probe.py
python3 /opt/assimilis/runtime/test_containment.py
```

Packaging creates a new local image ID and updates provenance. The test starts no long-lived process and publishes no listener. Treat these as operator-side diagnostics, not customer-callable APIs. They intentionally have no arbitrary command, mount, network or tenant-path arguments. Do not run Python with `-O`, which would disable diagnostic assertions.

## What actually passed

Two sequential disposable workers, each UID/GID 65532, each exited 0 without OOM. Each passed 16 in-container checks:

- shared source and Python filesystem reject writes;
- fresh private tmpfs state is writable, with `HOME=/state` and `HERMES_HOME=/state/hermes`;
- live engine path, owner home and Docker socket are absent;
- effective capabilities are zero; no-new-privileges is active;
- only loopback exists; owner port 8790 and an external IP are unreachable;
- entrypoint bytes match the pinned source;
- a non-secret fixture delivered over stdin reaches a child-only environment mapping; the parent's environment is unchanged.

Docker readback verified non-root, read-only root, network `none`, no privileged flag, no published ports, no host PID/IPC mode, cap-drop ALL, and exactly one read-only source bind mount. The runner also applies memory/CPU/PID/file descriptor limits, init reaping, and size-bounded noexec/nosuid/nodev tmpfs mounts. These are configuration and focused functional probes, not an adversarial sandbox escape audit or proof of VM-grade isolation.

## Current dependency/import milestone

The later core-wheel staging resolved the baseline import blocker below:

- `wheel-download-receipt.json` records 66 hash-matched compatible wheels.
- `sealed-deps-quarantine/` contains 4,336 extracted files (138,103,837 uncompressed bytes), plus its hash inventory. No package install hooks or `.pth` processing were run.
- Extraction ran non-root, read-only-root and network-none with a private tmpfs. The extracted tree was streamed as a tar archive **while the container was running**, then unpacked with the standard-library data filter. Copying `/deps` after container exit does not preserve tmpfs contents; that earlier attempt left an empty host directory and was not a usable dependency export.
- `verify_dependency_runtime.py` revalidates engine/dependency hashes, launches two concurrent non-root workers with code and dependencies mounted read-only, checks Docker configuration, and removes both workers.
- `dependency-import-results.json` records `engine_import: ok`, `containment_passed: true`, and exit code 0 for both workers. Neither worker made a provider call; both lacked network access and real credentials.
- `python3 -m unittest discover -s /opt/assimilis/runtime -p 'test_wheel*.py' -v` passes four planner/extraction tests.

Rerun the current import gate:

```sh
python3 /opt/assimilis/runtime/verify_dependency_runtime.py
```

These are local quarantine artifacts, not an installed customer runtime. Licensing/security review, protected deployment inventories, controlled provider egress, real selected-BYOK inference, tool policy, lifecycle revocation, persistent-state isolation and public integration remain release gates. Keep customer runs fail-closed.

## Historical baseline blocker (resolved by the milestone above)

The original dependency-free pinned engine import in both workers returned:

```text
ModuleNotFoundError: No module named 'dotenv'
```

That is the **first observed missing dependency**, not a claim that python-dotenv is the only missing package. The partial output contains no core environment. No provider call, token charge, real credential injection into Hermes, tool-policy enforcement, persistent tenant storage, concurrency test, or customer-facing worker integration was exercised.

To become a usable worker, the following still require a separately reviewed provisioning/integration step:

1. Assemble a hash-verified wheelhouse for the frozen Linux/Python 3.14 core graph. Use a dedicated non-root build/download environment, reject sdists (`--no-build` / binary-only), and fail closed if a compatible wheel is missing. Install offline into an isolated writable staging environment, preserving dependency licenses. Do not install all extras or use the live owner's venv/cache as the worker environment.
2. Seal that dependency environment and source snapshot as read-only deployment inputs; keep deployer-owned hash inventories protected. Revalidate before launch. A read-only bind prevents container writes, not privileged host replacement.
3. Use one isolated worker process/container per tenant/request, sharing only immutable code/dependencies. Persist only that tenant's explicitly selected state/work directories when persistence is needed. Never share state.db, `.env`, auth, memory, hooks, plugins or writable skills across tenants. These probes deliberately use ephemeral state only.
4. Select an explicit tool allowlist and disable unneeded hooks/plugins/MCP, shell/terminal, filesystem, browser, scheduler and delegation surfaces. A writable profile can activate trusted-by-placement code; tenant state is not a code-safety boundary. Profiles alone are not a multiuser security sandbox. The outer container, not the Docker terminal backend alone, contains the agent process itself.
5. Inject BYOK into the one request's process only, preferably direct constructor/client parameters for the selected provider. Pinned source `agent/agent_init.py:989-1013` constructs an explicit OpenAI-compatible client when both api_key and base_url are supplied. Never mutate a long-running shared `os.environ`, write a global `.env`, put real keys in argv/Docker create env, or echo them into logs. The fixture proves process-scoped mechanics only; production API logging/redaction remains unverified.
6. `--network=none` intentionally prevents real provider inference. Add only an authenticated, narrowly scoped broker/egress path after review, without access to owner services, metadata endpoints or other tenant networks. Do not replace it with host networking or an unrestricted bridge simply to make an API call succeed. A tool allowlist is not a network boundary.
7. Run real import, allowed-tool/denied-tool, tenant-isolation, cancellation, resource-limit and provider inference acceptance tests before claiming readiness. The existing owner service on 8790 remains separate.

## Provenance and licensing

Engine source is pinned to `61675f1c0ccd9615934e2d88e585576c954752d5`; the live working tree had pre-existing changes and was not copied as an unversioned live deployment. Snapshot `LICENSE` and `VENDORED.md` remain intact and are hashed. Standalone Python licensing material stays in its complete local runtime tree. Host glibc copyright is copied into `licenses/glibc-copyright` in the rootfs archive; exact library hashes are recorded. This is local provenance, not a completed redistribution compliance audit, third-party SBOM, signed upstream attestation, or proof that the existing tool downloads were independently authenticated. Review LGPL source/notice obligations and all bundled runtime components before distributing the image.

## Official references consulted

- https://hermes-agent.nousresearch.com/docs/llms.txt
- https://hermes-agent.nousresearch.com/docs/user-guide/security
- https://hermes-agent.nousresearch.com/docs/user-guide/docker
- https://hermes-agent.nousresearch.com/docs/developer-guide/programmatic-integration

Official Docker documentation describes the full supervised image and mutable profile bootstrapping; this scratch probe deliberately is not that image and claims none of its lifecycle support. Programmatic docs support direct AIAgent embedding and existing protocols, not an invented shell-output API. Security docs distinguish production non-root/container/resource safeguards and trusted-by-placement extension code. The restriction-first pattern above is an operator packaging recommendation, not a claim that upstream profiles inherently provide hostile-tenant isolation.
