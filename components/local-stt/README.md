# Local WhatsApp speech adapter 1.0.0

A credential-free CPU speech-recognition service, separate from Hermes's model
runtime and WhatsApp session processes. It is not a new foundation model.

## Pinned provenance

- faster-whisper 1.2.1 (SYSTRAN, MIT), CTranslate2 4.6.0 (MIT), PyAV 15.1.0
  (BSD-3-Clause and bundled codec notices), onnxruntime 1.22.1 (MIT).
- Model: Systran/faster-whisper-base.en at
  `3d3d5dee26484f91867d81cb899cfcf72b96be6c`, converted from OpenAI Whisper
  base.en, MIT. Model card is retained in the installed model directory.
- `requirements.lock` binds all 26 wheels to exact versions and SHA-256 hashes;
  each wheel's digest was matched against PyPI release metadata.
- `model-provenance.json` records the pinned Hugging Face tree, including the
  model.bin SHA-256 `2a166925539a16005f14ff328359f9b9adb9dc4fb631bb3b227526862e93e2ef`.
  All downloaded model files were checked against the pinned Git/LFS identity.
- `provenance.json` retains dependency licenses, sources and notice-file paths.
  Existing wheel/package notices remain in the installed distribution. Two
  `.pth` startup files (coloredlogs opt-in and setuptools distutils shim) were
  explicitly inspected; no unknown `.pth` file was accepted.
- `osv.json` contains the dependency-version advisory query response: no known
  matches at intake. Static AST parsing covered 3,114 packaged Python files.
  Binary/native libraries were not exhaustively source-audited. These checks are
  not proof that dependencies are harmless or free of vulnerabilities.

## Runtime and limits

Installed payload: `/opt/assimilis/components/local-stt/releases/1.0.0`.
It contains immutable root-owned packages/model and preserved notices; runtime
payloads are intentionally excluded from Git. No upstream package was executed
in the privileged owner model runtime: installation and the first real audio
check ran under a transient DynamicUser with private networking and hidden homes.

`assimilis-speech.service` runs `controlplane/wahgwan_speech.py` under DynamicUser,
with no network, no capabilities, hidden owner/customer state, 1GB RAM and a
150% CPU quota. A root or `assimilis-link` peer can submit a bounded audio-only
Unix-socket frame. One request is processed at a time; the backlog is bounded.
Input is limited to 1,400,000 base64 characters and two minutes of decoded audio.
English base.en is an initial practical route, not a multilingual/accent accuracy
guarantee. Accuracy for Jamaican speech still needs representative holdout tests.
Audio uses a request-private temporary directory that is removed after the turn;
the service stores no transcript/history. The owning conversation may retain its
transcript under its existing account policy.

A real public JFK speech sample from whisper.cpp commit
`a8d002cfd879315632a579e73f0148d06959de36` transcribed correctly in the isolated
runtime. This proves actual decoding/inference, not physical-phone ingress.

## Rollback

Disable/remove the link service's `ASSIMILIS_SPEECH_SOCKET` override and restart
only the link process, then stop/disable the speech service. Preserve WhatsApp
session files and the release directory. Existing account-owned API media paths
remain available. No credential, account, playbook or history migration is needed.
