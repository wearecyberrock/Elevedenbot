# Eden welcome sequence

The dashboard, Business desk and phone-instance manager load `boot.css` and `boot.js`. **Update:** Eden now starts by itself with real checks (no Skip/Initialize buttons) once per browser session; see docs/INSTANT_BOTS_AND_CUSTOMER_SHEET.md. The notes below describe the Chappa/Quantgent replay intros. The welcome experience is optional: use **Replay Eden intro**, **Replay Chappa intro** or **Replay Quantgent intro** to open it. **Initialize Eden** plays the bundled voice and sound effects; **Continue silently**, **Skip intro**, Escape and **Replay Eden intro** are available. Volume is saved in browser preferences. Intros never open automatically on initial visits, navigation or reloads.

This is a welcome animation, not a claim that WhatsApp or an AI provider has connected. Normal dashboard connection indicators remain the source of connection status. Browser audio starts only after a user gesture. An unavailable audio file falls back to a timed visual sequence; a stalled download is bounded by a twelve-second timeout. Reduced-motion preferences disable decorative motion.

Assets are served locally behind the existing login:

- `eden-boot.mp3`: final stereo mix, approximately 7.2 seconds.
- `eden-voice.mp3`: generated stock voice greeting: “Hi, I'm Eden, your AI orchestrator.”
- `eden-effects.mp3`: original synthesized reactor hum, scan sweep, interface beeps and glass activation chord.

No external voice service, API key or generated download URL is required at playback time. The voice uses the stock George voice through vidIQ; it does not clone a performer. Sound effects were synthesized locally.

Run `npm run test:boot` for Chromium browser checks. Set `PUPPETEER_EXECUTABLE_PATH` to your Chromium/Chrome executable if it is not `/usr/bin/chromium`. The test starts an isolated local server and temporary test users; it does not connect a WhatsApp phone or call an AI provider.

## Chappa and Quantgent

Chappa (`/chappa/`) has a red operations intro, decorative hexadecimal streams and a terminal core. Its line is **“Wah gwaan, bro. Chappa deh yah. Mek wi get to work.”** Quantgent (`/quantgent/`) has an illustrative candlestick chart and a scanning sweep. Its line is **“Quantgent online. Let's read the market. Find the edge.”** The chart is decorative and does not fetch a market feed or submit orders. Each bot has its own Replay button; navigating between bots opens their original GUI directly.

Each bot has `<bot>-voice.mp3`, `<bot>-effects.mp3` and `<bot>-boot.mp3`. **`voice-profiles.json` is the voice identity reference for all three bots.** It stores the stock provider and exact voice ID, transcript, delivery direction, separate sample paths, sample checksums and mix timing. Use the same `activeVoice.voiceId` with `vidiq_voiceover_generate` when generating additional lines. Listen to the stored clean sample before changing voices. Do not regenerate or overwrite samples merely to play the intro.

Chappa's current sample uses Roger with Patois wording. A native Jamaican accent is not verified. The accent-controlled speech service had exhausted its credits, so `accentUpgrade` preserves an OpenAI `gpt-4o-mini-tts` / `onyx` request with Jamaican accent instructions for a later deliberate upgrade. It is a proposed alternate voice, not the source of the current sample. Quantgent uses Daniel; Eden retains George.

These assets prepare consistent future speech; they do not switch the existing browser `speechSynthesis` controller to a cloud voice. That controller can vary by device. For future spoken replies, synthesize server-side with the saved profile and play the resulting audio rather than selecting the first browser voice. No microphone, clone, continuous voice service or new TTS endpoint is enabled by these intro screens.
