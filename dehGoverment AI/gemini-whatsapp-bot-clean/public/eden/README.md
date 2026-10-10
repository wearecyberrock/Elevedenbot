# Eden welcome sequence

The dashboard, Business desk and phone-instance manager load `boot.css` and `boot.js`. The first visit in each browser tab shows a seven-second welcome experience. **Initialize Eden** plays the bundled voice and sound effects; **Continue silently**, **Skip intro**, Escape and **Replay Eden intro** are available. Volume is saved in browser preferences. Completed intros stay dismissed for the tab's session.

This is a welcome animation, not a claim that WhatsApp or an AI provider has connected. Normal dashboard connection indicators remain the source of connection status. Browser audio starts only after a user gesture. An unavailable audio file falls back to a timed visual sequence; a stalled download is bounded by a twelve-second timeout. Reduced-motion preferences disable decorative motion.

Assets are served locally behind the existing login:

- `eden-boot.mp3`: final stereo mix, approximately 7.2 seconds.
- `eden-voice.mp3`: generated stock voice greeting: “Hi, I'm Eden, your AI orchestrator.”
- `eden-effects.mp3`: original synthesized reactor hum, scan sweep, interface beeps and glass activation chord.

No external voice service, API key or generated download URL is required at playback time. The voice uses the stock George voice through vidIQ; it does not clone a performer. Sound effects were synthesized locally.

Run `npm run test:boot` for Chromium browser checks. Set `PUPPETEER_EXECUTABLE_PATH` to your Chromium/Chrome executable if it is not `/usr/bin/chromium`. The test starts an isolated local server and temporary test users; it does not connect a WhatsApp phone or call an AI provider.
