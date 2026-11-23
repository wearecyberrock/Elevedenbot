# GPU worker (from jarvis_ai)

Run this on a machine with an NVIDIA GPU to give Assimilis fast, big-model speech-to-text. Unchanged from
`wearecyberrock/jarvis_ai` (`worker/`, MIT).

```bash
pip install fastapi uvicorn numpy faster-whisper
JARVIS_STT_TOKEN=pick-a-secret python3 stt_server.py      # listens on :8768 (JARVIS_STT_PORT)
```

Then point Assimilis at it (desktop: in the shell that runs `start.sh`; VPS: in the engine's service):

```bash
export ASSIMILIS_STT_WORKER_URL=http://<gpu-machine>:8768
export ASSIMILIS_STT_WORKER_TOKEN=pick-a-secret
```

When the GPU machine is off, Assimilis uses its normal transcriber. For speech out on the GPU, set
`ASSIMILIS_LOCAL_TTS_URL` (Chatterbox or Qwen3-TTS, see `server/api/local_tts.py`).
