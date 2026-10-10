/**
 * High-Fidelity Speech Controller & Wake Word Detector
 * Features:
 * - Prioritizes HD Neural / Natural voices (Edge Natural, Google TTS)
 * - Wake Word Engine: listens continuously for "chappa boot up"
 * - Web Audio API cyber boot sound synthesizer
 * - Boundary event lip-sync modulation
 */

class SpeechController {
    constructor(callbacks = {}) {
        this.onSpeechStart = callbacks.onSpeechStart || (() => {});
        this.onSpeechBoundary = callbacks.onSpeechBoundary || (() => {});
        this.onSpeechEnd = callbacks.onSpeechEnd || (() => {});
        this.onTranscriptionInterim = callbacks.onTranscriptionInterim || (() => {});
        this.onTranscriptionFinal = callbacks.onTranscriptionFinal || (() => {});
        this.onRecognitionStateChange = callbacks.onRecognitionStateChange || (() => {});
        this.onWakeWordDetected = callbacks.onWakeWordDetected || (() => {});

        this.recognition = null;
        this.isListening = false;
        this.isWakeWordListening = false;
        this.voices = [];
        this.selectedVoice = null;
        this.rate = 1.04; // Natural cadence for Patois banter
        this.pitch = 0.96; // Slightly richer, deeper tone
        this.currentUtterance = null;

        this.audioCtx = null;

        this.initRecognition();
        this.initSynthesis();
    }

    initAudioContext() {
        if (!this.audioCtx) {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            if (AudioContext) {
                this.audioCtx = new AudioContext();
            }
        }
    }

    playBootChime() {
        try {
            this.initAudioContext();
            if (!this.audioCtx) return;
            if (this.audioCtx.state === 'suspended') {
                this.audioCtx.resume();
            }

            const now = this.audioCtx.currentTime;
            const osc = this.audioCtx.createOscillator();
            const gain = this.audioCtx.createGain();

            osc.type = 'sawtooth';
            // Rising sci-fi boot chirp
            osc.frequency.setValueAtTime(140, now);
            osc.frequency.exponentialRampToValueAtTime(740, now + 0.35);

            gain.gain.setValueAtTime(0.18, now);
            gain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);

            osc.connect(gain);
            gain.connect(this.audioCtx.destination);

            osc.start(now);
            osc.stop(now + 0.4);
        } catch (e) {
            console.warn("Audio chime error:", e);
        }
    }

    initRecognition() {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            console.warn("SpeechRecognition API is not supported in this browser.");
            return;
        }

        this.isExplicitRecording = false;

        this.recognition = new SpeechRecognition();
        this.recognition.continuous = true;
        this.recognition.interimResults = true;
        this.recognition.lang = 'en-US';

        this.recognition.onstart = () => {
            this.isListening = true;
            this.onRecognitionStateChange(true);
        };

        this.recognition.onresult = (event) => {
            let interimTranscript = '';
            let finalTranscript = '';

            for (let i = 0; i < event.results.length; ++i) {
                const text = event.results[i][0].transcript;
                if (event.results[i].isFinal) {
                    finalTranscript += text + ' ';
                } else {
                    interimTranscript += text;
                }
            }

            finalTranscript = finalTranscript.trim();
            const combined = (finalTranscript ? (finalTranscript + ' ' + interimTranscript) : interimTranscript).toLowerCase().trim();

            // Wake Word Check (e.g. "chappa boot up", "chappa boot", "boot up chappa")
            if (this.isWakeWordListening) {
                if (this.checkWakeWord(combined)) {
                    this.onWakeWordDetected();
                    return;
                }
                this.onTranscriptionInterim(interimTranscript);
                return;
            }

            const currentFull = (finalTranscript ? (finalTranscript + ' ' + interimTranscript) : interimTranscript).trim();
            if (currentFull) {
                this.onTranscriptionInterim(currentFull);
            }
            if (finalTranscript) {
                this.onTranscriptionFinal(finalTranscript);
            }
        };

        this.recognition.onerror = (event) => {
            if (event.error !== 'no-speech') {
                console.warn('Speech recognition error:', event.error);
            }
            this.isListening = false;
            this.onRecognitionStateChange(false);
            // If in wake word mode, seamlessly restart
            if (this.isWakeWordListening) {
                setTimeout(() => {
                    if (this.isWakeWordListening && !this.isListening) {
                        try { this.recognition.start(); } catch(e){}
                    }
                }, 300);
            } else if (this.isExplicitRecording) {
                setTimeout(() => {
                    if (this.isExplicitRecording && !this.isListening) {
                        try { this.recognition.start(); } catch(e){}
                    }
                }, 200);
            }
        };

        this.recognition.onend = () => {
            this.isListening = false;
            this.onRecognitionStateChange(false);
            // If in wake word mode, auto restart listening
            if (this.isWakeWordListening) {
                setTimeout(() => {
                    if (this.isWakeWordListening && !this.isListening) {
                        try { this.recognition.start(); } catch(e){}
                    }
                }, 200);
            } else if (this.isExplicitRecording) {
                // If user is actively in toggle record mode and browser timed out on silence, keep listening seamlessly
                setTimeout(() => {
                    if (this.isExplicitRecording && !this.isListening) {
                        try { this.recognition.start(); } catch(e){}
                    }
                }, 100);
            }
        };
    }

    checkWakeWord(text) {
        if (!text) return false;
        const normalized = text.toLowerCase().replace(/[^a-z0-9 ]/g, ' ');
        return (
            normalized.includes('chappa boot up') ||
            normalized.includes('chappa boot') ||
            normalized.includes('boot up chappa') ||
            normalized.includes('wake up chappa') ||
            normalized.includes('chappa wake up') ||
            normalized.includes('shoppa boot') ||
            normalized.includes('chapa boot')
        );
    }

    setWakeWordMode(active) {
        this.isWakeWordListening = active;
        if (active && !this.isListening) {
            this.startListening();
        }
    }

    initSynthesis() {
        if (!('speechSynthesis' in window)) {
            console.warn("SpeechSynthesis API is not supported.");
            return;
        }

        const rankVoice = (v) => {
            const name = v.name.toLowerCase();
            let score = 0;
            if (v.lang.startsWith('en')) score += 10;
            if (name.includes('natural')) score += 50;
            if (name.includes('neural')) score += 45;
            if (name.includes('online')) score += 40;
            if (name.includes('google')) score += 35;
            if (name.includes('guy') || name.includes('christopher') || name.includes('eric')) score += 20; // energetic male
            if (name.includes('david desktop')) score -= 20; // penalize robotic desktop
            return score;
        };

        const loadVoices = () => {
            const allVoices = window.speechSynthesis.getVoices();
            if (allVoices.length > 0) {
                this.voices = allVoices.sort((a, b) => rankVoice(b) - rankVoice(a));
                this.selectedVoice = this.voices[0];
            }
        };

        loadVoices();
        if (speechSynthesis.onvoiceschanged !== undefined) {
            speechSynthesis.onvoiceschanged = loadVoices;
        }
    }

    startListening() {
        if (!this.recognition) return;
        this.isExplicitRecording = true;
        if (this.isListening) return;

        this.stopSpeaking();
        try {
            this.recognition.start();
        } catch (e) {
            // Already started
        }
    }

    stopListening() {
        this.isExplicitRecording = false;
        if (this.recognition && this.isListening) {
            try {
                this.recognition.stop();
            } catch(e){}
        }
    }

    speak(text) {
        if (!('speechSynthesis' in window) || !text) return;

        this.stopSpeaking();
        window.speechSynthesis.resume();

        const utterance = new SpeechSynthesisUtterance(text);
        if (this.selectedVoice) {
            utterance.voice = this.selectedVoice;
        }
        utterance.rate = this.rate;
        utterance.pitch = this.pitch;

        utterance.onstart = () => {
            this.currentUtterance = utterance;
            this.onSpeechStart();
        };

        utterance.onboundary = (event) => {
            if (event.name === 'word' || event.charIndex !== undefined) {
                this.onSpeechBoundary();
            }
        };

        utterance.onend = () => {
            this.currentUtterance = null;
            this.onSpeechEnd();
        };

        utterance.onerror = (err) => {
            console.warn("SpeechSynthesis error:", err);
            this.currentUtterance = null;
            this.onSpeechEnd();
        };

        window.speechSynthesis.speak(utterance);
    }

    stopSpeaking() {
        if ('speechSynthesis' in window) {
            window.speechSynthesis.cancel();
        }
        if (this.currentUtterance) {
            this.currentUtterance = null;
            this.onSpeechEnd();
        }
    }
}
