# God's Red Eye — real OSINT adapters

## Catalogue review scope

Reference catalogue: `wearecyberrock/hackingtool-plugin`, commit `39a001a9c3f1932f8621de6676d370b029bd3d24`. All 183 records were parsed and counted in code. 33 belong to its information-gathering, email-verifier, socialmedia-finder, web-crawling or homograph categories. Triage: 8 active-probe/attack entries outside this passive adapter scope, 1 whose catalogue warns of provider blocking, 22 requiring separate upstream review and 2 selected below. The other 150 records are outside these OSINT categories. This is metadata triage, not a source-code safety audit of all 183 programs.

No plugin runner or install command was executed or copied. No licence grant for that plugin was established; independently licensed upstream tools were used directly. Catalogue flags are not authoritative: Sherlock's interactive/sudo flags do not describe the constrained library adapter implemented here. External commands are never accepted from browser input.

## Selected upstreams and provenance

Sherlock 0.16.2: `sherlock-project/sherlock`, commit `a38ba54fda799cd786a2ab67a50143e1a63169e6`, MIT. Source archive SHA-256 `a17e6381d694ae4ed0f946914a8ebf3ce3022f22fce0183ef5f518c006df5965`. Source screening hashed 56 files, parsed Python and inspected runtime dispatch/network paths. The shell invocation finding is in upstream interactive tests, which are not imported. Two recorded adaptations make pandas lazy for optional XLSX export and use standard-library tomllib. The actual Sherlock matching engine is retained. The fixed adapter queries four pinned public endpoints: GitHub, GitLab, Reddit and Pinterest. It does not claim every site or verified personal identity.

Requests-futures 1.0.2: Apache-2.0, wheel SHA-256 `a3534af7c2bf670cd7aa730716e9e7d4386497554f87792be7514063b8912897`. Its small pure-Python runtime was inspected, and its notice is preserved. Existing OS Requests/Colorama supply the remaining constrained runtime dependencies; no global pip installation was performed.

Subfinder 2.17.0: `projectdiscovery/subfinder`, commit `c97f25802892093060f0fc424bfc3f39e273693a`, MIT. Official Linux amd64 archive SHA-256 `a39c3e5c7a26ef3c430915c4d6cbf7716a00f26769a75e9405aba796142eba37`, also matching GitHub's release asset digest. Source screening hashed 140 files and inspected fixed CLI options, passive CRT source and update behavior. The shell finding is an upstream integration-test helper, not the production entry. Its intact official binary and upstream notice are kept separately from this source repository; the adapter does not enable active verification or port scans.

Static pattern screening is limited and is not proof that either program or its dependencies are harmless. Do not describe it as exhaustive security certification. Live data/provider terms remain independent of code licences; no commercial provider subscription or dataset relicense is implied.

## Runtime contract

`GET /overview` advertises real tool metadata and availability. `investigate`, `investigateMany`, single scoped scans and batches retain fixed `toolId` and version in saved jobs. Existing records without a tool ID continue to use Nose. Case authorization, scope, queue/storage limits, cancellation/revocation and JSON reports remain the existing authority.

The registry pins all 20 runtime files in `lib/toolchain.json`. Unavailable or changed runtimes fail closed. The executor uses argument arrays with `shell:false`, stripped credentials, bounded output/deadlines and ephemeral home directories. Source polling and updates are not started on opening the UI. Sherlock's adapter enforces a plain-username grammar, pinned source hosts, GET/HEAD only, bounded responses, no redirects/proxies and the existing private-network guard. Subfinder is limited to passive CRT collection, with updates disabled, bounded rate/time and no caller-supplied sources, flags, paths or commands. Source/network failures and unverified empty output do not become clean findings.

`install_osint_tools.py <new absolute staging directory>` downloads fixed reviewed artifacts, validates archive and final-file hashes, builds only data files, preserves notices and does not execute an upstream installer or activate anything. Rebuilding was exercised independently and all 20 runtime files matched. Activation is separate.

## Executed evidence

- Node worker/adapter suites: 10 passed, including tool IDs surviving single/batch dispatch and unknown tools unable to widen scope.
- Actual Sherlock library offline holdouts: 3 passed. A local HTTP fixture produces one candidate, one absent result and one rate-limited source; the real upstream engine computes these, not a fabricated scanner response.
- Actual Subfinder offline holdout: 1 passed. The official binary collected two controlled certificate names through a local TLS fixture proxy. External networking was disabled by systemd PrivateNetwork. The production adapter exposes no proxy setting.
- Actual production Sherlock adapter failure holdout: all four sources were failed under network isolation, with no false clean result.
- Upstream execution used the dedicated nonroot worker identity with restricted filesystem, credentials, network and resources. No real person's accounts or live target were investigated to produce this evidence.

These establish executable adapters and controlled boundary behavior, not real-provider success against an owner's signed-in production case. Do not advertise all catalogue tools as installed or safe. Further tools require their own provenance/licence, restricted adapter, holdouts and promotion.
