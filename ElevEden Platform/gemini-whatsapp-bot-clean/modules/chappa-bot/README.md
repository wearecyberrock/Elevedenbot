# 🤖 AI Companion (Puppet Face, Voice Input & Synchronized Speech)

A browser-based AI companion featuring a real-time animated vector puppet face, speech recognition for voice input, and synchronized text-to-speech mouth lip-sync animations.

---

## 🚀 Quick Start

The server is currently running at:
👉 **[http://localhost:8000](http://localhost:8000)**

To start the server at any time in the future:
- Double-click **`start.bat`**, or
- Run:
  ```powershell
  cd c:\Users\shaki\Desktop\ai-companion
  py -3 server.py
  ```

---

## ✨ Built Across All 3 Phases

### Phase 1: The UI and The "Puppet" Face
- **Vector Puppet Face**: Stylized SVG humanoid face with glowing neon cyber contour, expressive eyebrows, and dynamic eyes.
- **Idle Animation**: Periodic natural eye blinking, gentle floating/breathing hover effect, and occasional pupil glances.
- **Talking Animation**: Dynamic mouth cavity that opens and closes across multiple syllable visemes (`AH`, `OH`, `EE`, `MM`, `UH`).
- **Visual Statuses**:
  - `IDLE`: Resting state, eyes blinking, soft blue glow.
  - `LISTENING`: Triggered when voice mic is active, alert eyes, green audio ripples.
  - `THINKING`: Triggered while querying the backend brain, purple aura.
  - `SPEAKING`: Triggered when vocalizing, mouth animated in sync with audio boundaries, red/gold aura.

### Phase 2: The Brain (Python Backend & Multi-Model Support)
- **Backend API**: `POST /api/chat` with conversation history memory.
- **Out-of-the-box Offline Engine**: Works instantly without requiring any API keys. Recognizes questions, greetings, jokes, time, and conversation.
- **Live LLM Support**: Configure Google Gemini API or OpenAI / local Ollama via the Settings modal (`⚙`) or environment variables (`GEMINI_API_KEY`, `OPENAI_API_KEY`).
- **Interactive Chat Input**: Text box and send button on the UI for manual testing and conversation history drawer.

### Phase 3: Voice and Synchronization
- **Voice Recognition (STT)**: Built using the browser's Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`).
  - Click the **Microphone** button to speak.
  - Live transcript updates in the speech bubble as you speak.
  - When you finish speaking, the query is automatically sent to the AI companion.
- **Text-to-Speech (TTS)**: Built using `window.speechSynthesis`.
  - Automatically picks natural English voices installed on your system.
  - Speed / pitch customization in settings.
- **Audio-Visual Lip-Sync**:
  - `onstart`: Mouth immediately begins animating and switches state to **Speaking**.
  - `onboundary`: Modulates mouth aperture dynamically at word and syllable boundaries.
  - `onend`: Seamlessly returns mouth to a calm resting smile and switches state back to **Idle**.

---

## 📁 File Structure

```
ai-companion/
├── start.bat              # One-click Windows launcher
├── server.py              # Python HTTP server & /api/chat brain proxy
├── README.md              # Project documentation
└── public/
    ├── index.html         # Main UI, status indicators & controls
    ├── style.css          # Futuristic animations, glowing aura, layout
    ├── avatar.js          # SVG puppet face controller (blinking, visemes, sync)
    ├── speech.js          # Web Speech API wrapper (STT & TTS)
    └── app.js             # Orchestrator connecting avatar, speech, and backend
```
