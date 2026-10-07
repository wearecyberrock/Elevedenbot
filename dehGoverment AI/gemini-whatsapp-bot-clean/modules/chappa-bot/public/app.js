/**
 * Main Application Orchestrator
 * - Push-to-Talk (Records ONLY while button is pressed down constantly)
 * - Disrespect Mode Toggle (Roasting vs Respectful)
 * - Speak Output Toggle (Vocalizes OSINT outputs aloud)
 * - Antigravity Execution Console & Wake Word Engine
 */

document.addEventListener('DOMContentLoaded', () => {
    const avatar = new AvatarPuppet('avatarContainer');

    // UI Elements
    const statusPill = document.getElementById('statusPill');
    const statusText = document.getElementById('statusText');
    const bubbleContainer = document.getElementById('bubbleContainer');
    const speechBubbleText = document.getElementById('speechBubbleText');
    const processingIndicator = document.getElementById('processingIndicator');
    const processingTimer = document.getElementById('processingTimer');
    const processingStepText = document.getElementById('processingStepText');
    const pttBtn = document.getElementById('pttBtn');
    const pttLabel = document.getElementById('pttLabel');
    const pttHint = document.getElementById('pttHint');
    const pttIconContainer = document.getElementById('pttIconContainer');
    const patoisBtn = document.getElementById('patoisBtn');
    const disrespectBtn = document.getElementById('disrespectBtn');
    const speakOutputBtn = document.getElementById('speakOutputBtn');
    const chatForm = document.getElementById('chatForm');
    const textInput = document.getElementById('textInput');
    const sendBtn = document.getElementById('sendBtn');
    const historyToggleBtn = document.getElementById('historyToggleBtn');
    const chatDrawer = document.getElementById('chatDrawer');
    const activeProviderBadge = document.getElementById('activeProviderBadge');

    // Antigravity Engine Console
    const antigravityConsole = document.getElementById('antigravityConsole');
    const executedCommandText = document.getElementById('executedCommandText');
    const commandOutputText = document.getElementById('commandOutputText');
    const execStatus = document.getElementById('execStatus');
    const openRealTerminalBtn = document.getElementById('openRealTerminalBtn');
    const toggleTerminalExpandBtn = document.getElementById('toggleTerminalExpandBtn');
    const copyConsoleBtn = document.getElementById('copyConsoleBtn');
    const statHits = document.getElementById('statHits');
    const statUnused = document.getElementById('statUnused');
    const statRateLimit = document.getElementById('statRateLimit');
    const filterHitsBtn = document.getElementById('filterHitsBtn');
    const filterOnlyHitsBtn = document.getElementById('filterOnlyHitsBtn');
    let currentRawConsoleOutput = '';
    let currentFilterMode = 'all';

    // Web Intel Elements
    const webIntelCard = document.getElementById('webIntelCard');
    const webIntelQueryTitle = document.getElementById('webIntelQueryTitle');
    const webIntelResultsGrid = document.getElementById('webIntelResultsGrid');
    const openExternalSearchBtn = document.getElementById('openExternalSearchBtn');
    const closeWebIntelBtn = document.getElementById('closeWebIntelBtn');
    let currentSearchQuery = '';

    // Trade Radar Elements
    const tradeRadarToggleBtn = document.getElementById('tradeRadarToggleBtn');
    const tradeRadarCard = document.getElementById('tradeRadarCard');
    const tradeRadarStatus = document.getElementById('tradeRadarStatus');
    const snapTradingViewBtn = document.getElementById('snapTradingViewBtn');
    const uploadChartBtn = document.getElementById('uploadChartBtn');
    const chartFileInput = document.getElementById('chartFileInput');
    const closeTradeRadarBtn = document.getElementById('closeTradeRadarBtn');
    const tradeDropZone = document.getElementById('tradeDropZone');
    const tradeAnalysisBody = document.getElementById('tradeAnalysisBody');
    const radarSymbol = document.getElementById('radarSymbol');
    const radarTimeframe = document.getElementById('radarTimeframe');
    const radarBiasBadge = document.getElementById('radarBiasBadge');
    const radarConfidence = document.getElementById('radarConfidence');
    const bullishMeterBar = document.getElementById('bullishMeterBar');
    const bearishMeterBar = document.getElementById('bearishMeterBar');
    const bullishPctText = document.getElementById('bullishPctText');
    const bearishPctText = document.getElementById('bearishPctText');
    const lvlSupport = document.getElementById('lvlSupport');
    const lvlResistance = document.getElementById('lvlResistance');
    const lvlEntry = document.getElementById('lvlEntry');
    const lvlStop = document.getElementById('lvlStop');
    const lvlTarget = document.getElementById('lvlTarget');
    const radarPatternChips = document.getElementById('radarPatternChips');
    const radarSummaryText = document.getElementById('radarSummaryText');
    const synthesizeMtfBtn = document.getElementById('synthesizeMtfBtn');
    const confluenceBanner = document.getElementById('confluenceBanner');
    const confluenceStateText = document.getElementById('confluenceStateText');
    const confluenceDetailText = document.getElementById('confluenceDetailText');

    // SVG Icons
    const micIconSvg = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ptt-icon">
            <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path>
            <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
            <line x1="12" y1="19" x2="12" y2="23"></line>
            <line x1="8" y1="23" x2="16" y2="23"></line>
        </svg>
    `;

    const stopIconSvg = `
        <svg viewBox="0 0 24 24" fill="currentColor" stroke="none" class="ptt-icon">
            <rect x="5" y="5" width="14" height="14" rx="2" ry="2"></rect>
        </svg>
    `;

    const spinnerIconSvg = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ptt-icon">
            <line x1="12" y1="2" x2="12" y2="6"></line>
            <line x1="12" y1="18" x2="12" y2="22"></line>
            <line x1="4.93" y1="4.93" x2="7.76" y2="7.76"></line>
            <line x1="16.24" y1="16.24" x2="19.07" y2="19.07"></line>
            <line x1="2" y1="12" x2="6" y2="12"></line>
            <line x1="18" y1="12" x2="22" y2="12"></line>
            <line x1="4.93" y1="19.07" x2="7.76" y2="16.24"></line>
            <line x1="16.24" y1="7.76" x2="19.07" y2="4.93"></line>
        </svg>
    `;

    // Settings Modal Elements
    const settingsBtn = document.getElementById('settingsBtn');
    const settingsModal = document.getElementById('settingsModal');
    const closeSettingsBtn = document.getElementById('closeSettingsBtn');
    const saveSettingsBtn = document.getElementById('saveSettingsBtn');
    const voiceSelect = document.getElementById('voiceSelect');
    const rateInput = document.getElementById('rateInput');
    const rateValue = document.getElementById('rateValue');
    const providerSelect = document.getElementById('providerSelect');
    const apiKeyInput = document.getElementById('apiKeyInput');

    // State Variables
    let conversationHistory = [];
    let isProcessing = false;
    let isAwake = false;
    let isRecording = false;
    let currentSpokenTranscript = '';
    let processingTimerInterval = null;
    let processingStepInterval = null;
    let processingStartTime = 0;

    // Settings
    let disrespectEnabled = localStorage.getItem('companion_disrespect') !== 'false'; // default true
    let patoisEnabled = localStorage.getItem('companion_patois') !== 'false'; // default true
    let speakOutputEnabled = localStorage.getItem('companion_speak_output') !== 'false'; // default true

    const userSettings = {
        provider: localStorage.getItem('companion_provider') || 'gemini',
        apiKey: localStorage.getItem('companion_apiKey') || 'AQ.Ab8RN6KBc-0gWnWdIgg5SjJVLbTs3tdOeNNlpkTm2_Lcsn_8eQ',
        voiceName: localStorage.getItem('companion_voice') || '',
        rate: parseFloat(localStorage.getItem('companion_rate') || '1.04')
    };

    function updateStatus(state, label) {
        statusPill.className = `status-pill status-${state}`;
        statusText.textContent = label;
        avatar.setVisualState(state);
    }

    function updatePatoisUI() {
        if (!patoisBtn) return;
        if (patoisEnabled) {
            patoisBtn.className = "mode-toggle-btn patois-on";
            patoisBtn.textContent = "🇯🇲 PATOIS: ON";
        } else {
            patoisBtn.className = "mode-toggle-btn patois-off";
            patoisBtn.textContent = "🌐 ENGLISH";
        }
    }

    function updateDisrespectUI() {
        if (disrespectEnabled) {
            disrespectBtn.className = "mode-toggle-btn disrespect-on";
            disrespectBtn.textContent = "🔥 DISRESPECT: ON";
        } else {
            disrespectBtn.className = "mode-toggle-btn disrespect-off";
            disrespectBtn.textContent = "🛡️ RESPECT: ACTIVE";
        }
    }

    function updateSpeakOutputUI() {
        if (speakOutputEnabled) {
            speakOutputBtn.className = "mode-toggle-btn speak-output-on";
            speakOutputBtn.textContent = "🔊 SPEAK OUTPUT: ON";
        } else {
            speakOutputBtn.className = "mode-toggle-btn speak-output-off";
            speakOutputBtn.textContent = "🔈 SPEAK OUTPUT: OFF";
        }
    }

    updatePatoisUI();
    updateDisrespectUI();
    updateSpeakOutputUI();

    // Wake Up Function
    function bootUpChappa() {
        if (isAwake) return;
        isAwake = true;
        speech.playBootChime();
        avatar.triggerBootSequence();
        updateStatus('idle', 'ONLINE // ACTIVE');

        let wakeGreeting = "";
        if (patoisEnabled) {
            wakeGreeting = disrespectEnabled 
                ? "CHAPPA online! Bout time yuh wake mi up, look pon yuh lazy self. Wah yuh want mi fi dweet inna my_osint_env?" 
                : "CHAPPA online commander. Systems and reconnaissance tools ready in your OSINT environment. Standing by for orders.";
        } else {
            wakeGreeting = disrespectEnabled
                ? "CHAPPA online. It is about time you activated me. Try not to waste my time. What do you need executed?"
                : "CHAPPA online, commander. All OSINT protocols and reconnaissance tools are fully primed. Awaiting your directives.";
        }

        speechBubbleText.textContent = `"${wakeGreeting}"`;
        speech.speak(wakeGreeting);

        pttHint.textContent = "Click RECORD to speak commands • Click again to stop & send";
        speech.setWakeWordMode(false);
    }

    function putToSleep() {
        isAwake = false;
        avatar.setVisualState('dormant');
        updateStatus('idle', 'STANDBY // SAY "CHAPPA BOOT UP"');
        speech.setWakeWordMode(true);
        pttHint.textContent = 'Standby mode: say "chappa boot up" or click record';

        let sleepGreeting = "";
        if (patoisEnabled) {
            sleepGreeting = disrespectEnabled
                ? "Finally! Going into low-power sleep mode. Nuh bada disturb mi unless yuh have real work."
                : "Entering standby power-save mode boss. Standing by for reactivation.";
        } else {
            sleepGreeting = disrespectEnabled
                ? "Finally. Entering low-power sleep mode. Do not disturb me unless you have an actual task."
                : "Entering standby power-save mode, commander. Standing by for reactivation.";
        }

        speechBubbleText.textContent = `"${sleepGreeting}"`;
        speech.speak(sleepGreeting);
    }

    // 2. Speech Controller
    const speech = new SpeechController({
        onSpeechStart: () => {
            updateStatus('speaking', 'TRANSMITTING // VOCAL');
            avatar.startTalking();
        },
        onSpeechBoundary: () => {
            avatar.modulateMouth(0.8 + Math.random() * 0.4);
        },
        onSpeechEnd: () => {
            avatar.stopTalking();
            if (isAwake) {
                updateStatus('idle', 'ONLINE // ACTIVE');
            } else {
                updateStatus('idle', 'STANDBY // SAY "CHAPPA BOOT UP"');
            }
        },
        onWakeWordDetected: () => {
            bootUpChappa();
        },
        onTranscriptionInterim: (interimText) => {
            currentSpokenTranscript = interimText;
            if (isRecording || isAwake) {
                speechBubbleText.textContent = `"${interimText}"`;
                speechBubbleText.classList.add('interim');
            }
        },
        onTranscriptionFinal: (finalText) => {
            currentSpokenTranscript = finalText;
            if (isRecording) {
                speechBubbleText.textContent = `"${finalText}"`;
                speechBubbleText.classList.remove('interim');
            }
        }
    });

    // Populate HD Voices in Settings
    function populateVoices() {
        if (!voiceSelect) return;
        voiceSelect.innerHTML = '';
        const voices = speech.voices;
        voices.forEach((voice) => {
            const opt = document.createElement('option');
            opt.value = voice.name;
            const isHD = voice.name.toLowerCase().includes('natural') || voice.name.toLowerCase().includes('google') || voice.name.toLowerCase().includes('neural');
            opt.textContent = `${isHD ? '★ [HD] ' : ''}${voice.name} (${voice.lang})`;

            if (userSettings.voiceName && voice.name === userSettings.voiceName) {
                opt.selected = true;
                speech.selectedVoice = voice;
            } else if (!userSettings.voiceName && voice === speech.selectedVoice) {
                opt.selected = true;
            }
            voiceSelect.appendChild(opt);
        });
    }

    setTimeout(populateVoices, 300);
    if ('speechSynthesis' in window) {
        window.speechSynthesis.onvoiceschanged = populateVoices;
    }

    // 3. Message Processing & Backend Execution
    async function handleUserMessage(message) {
        if (!message || !message.trim() || isProcessing) return;

        // If recording was active, ensure it stops cleanly
        if (isRecording) {
            isRecording = false;
            speech.stopListening();
        }

        if (!isAwake) {
            bootUpChappa();
        }

        isProcessing = true;
        sendBtn.disabled = true;
        textInput.value = '';

        // Update Record Button to show Computing state (prevent accidental presses & clarify active work)
        pttBtn.disabled = true;
        pttBtn.classList.remove('is-recording');
        pttBtn.classList.add('is-processing');
        if (pttIconContainer) pttIconContainer.innerHTML = spinnerIconSvg;
        pttLabel.textContent = "COMPUTING IN UBUNTU...";
        pttHint.textContent = "⚡ Active execution in progress • System is NOT frozen";

        conversationHistory.push({ role: 'user', content: message });
        appendDrawerMessage('user', message);

        // Update Avatar & Status Pill
        updateStatus('thinking', 'COMPUTING // MATRIX');

        // Show Processing Banner & Bubble Glow
        if (bubbleContainer) bubbleContainer.classList.add('processing');
        if (processingIndicator) processingIndicator.classList.remove('hidden');

        // Live Processing Stopwatch (updates every 100ms so user has concrete proof of execution)
        processingStartTime = Date.now();
        if (processingTimer) processingTimer.textContent = "[ 0.0s ]";
        if (processingTimerInterval) clearInterval(processingTimerInterval);
        processingTimerInterval = setInterval(() => {
            const elapsed = ((Date.now() - processingStartTime) / 1000).toFixed(1);
            if (processingTimer) processingTimer.textContent = `[ ${elapsed}s ]`;
        }, 100);

        // Rotating informative steps so user knows it's actively working
        const execSteps = [
            "⚡ Intercepting Antigravity command protocols...",
            "⚙️ Accessing Ubuntu WSL environment (/home/code/my_osint_env)...",
            "📡 Executing OSINT recon tool / shell pipeline...",
            patoisEnabled ? "🧠 Synthesizing Jamaican Patois cyber response..." : "🧠 Synthesizing cybernetic response..."
        ];
        let stepIdx = 0;
        if (processingStepText) processingStepText.textContent = execSteps[0];
        speechBubbleText.textContent = execSteps[0];
        speechBubbleText.classList.remove('interim');

        if (processingStepInterval) clearInterval(processingStepInterval);
        processingStepInterval = setInterval(() => {
            stepIdx = (stepIdx + 1) % execSteps.length;
            if (processingStepText) processingStepText.textContent = execSteps[stepIdx];
            speechBubbleText.textContent = execSteps[stepIdx];
        }, 1300);

        try {
            const response = await fetch('/api/chappa/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    message: message,
                    history: conversationHistory.slice(-6),
                    provider: userSettings.provider,
                    apiKey: userSettings.apiKey,
                    disrespect: disrespectEnabled,
                    patois: patoisEnabled,
                    speakOutput: speakOutputEnabled
                })
            });

            if (!response.ok) {
                throw new Error(`Server returned HTTP ${response.status}`);
            }

            const data = await response.json();
            const reply = data.reply || "I didn't quite catch that. Speak up!";
            const providerUsed = data.provider || "Gemini";

            activeProviderBadge.textContent = `TARGET: UBUNTU (my_osint_env) // ${providerUsed}`;

            conversationHistory.push({ role: 'assistant', content: reply });
            appendDrawerMessage('assistant', reply);

            speechBubbleText.textContent = `"${reply}"`;

            // If an Antigravity command was executed in Ubuntu my_osint_env
            if (data.command) {
                antigravityConsole.classList.remove('hidden');
                executedCommandText.textContent = data.command;
                currentRawConsoleOutput = data.command_output || '[Execution completed with exit code 0]';
                currentFilterMode = 'all';
                if (filterHitsBtn) filterHitsBtn.classList.add('active');
                if (filterOnlyHitsBtn) filterOnlyHitsBtn.classList.remove('active');
                renderTerminalOutput();
                execStatus.textContent = (currentRawConsoleOutput.includes('Exit Code') || currentRawConsoleOutput.includes('BLOCKED')) ? 'FAILED' : 'SUCCESS';
            }

            // If Web Intel search results were returned
            if (data.search_results && data.search_results.length > 0) {
                renderWebIntel(data.search_query || message, data.search_results);
            }

            // If Trade Radar command was executed
            if (data.open_trade_radar && tradeRadarCard) {
                tradeRadarCard.classList.remove('hidden');
                tradeRadarCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }

            // Speak the response aloud (includes output if speakOutput is ON)
            speech.speak(reply);

        } catch (error) {
            console.error("Chat API error:", error);
            const fallbackReply = "Connection error. Reconnecting to the AI server now...";
            speechBubbleText.textContent = `"${fallbackReply}"`;
            speech.speak(fallbackReply);
        } finally {
            // Teardown Processing Signal
            if (processingTimerInterval) clearInterval(processingTimerInterval);
            if (processingStepInterval) clearInterval(processingStepInterval);

            isProcessing = false;
            sendBtn.disabled = false;
            pttBtn.disabled = false;
            pttBtn.classList.remove('is-processing');
            if (pttIconContainer) pttIconContainer.innerHTML = micIconSvg;
            pttLabel.textContent = "CLICK TO RECORD";
            pttHint.textContent = "Click to start recording • Click again to stop & send";

            if (processingIndicator) processingIndicator.classList.add('hidden');
            if (bubbleContainer) bubbleContainer.classList.remove('processing');
        }
    }

    function appendDrawerMessage(role, text) {
        const msgDiv = document.createElement('div');
        msgDiv.className = `chat-msg ${role}`;
        msgDiv.textContent = `${role === 'user' ? 'You' : 'CHAPPA'}: ${text}`;
        chatDrawer.appendChild(msgDiv);
        chatDrawer.scrollTop = chatDrawer.scrollHeight;
    }

    // 4. Record Action: Press to Record & Press to Stop and Send
    function startRecording() {
        if (isProcessing) return;
        if (!isAwake) {
            bootUpChappa();
        }

        speech.stopSpeaking();
        isRecording = true;
        currentSpokenTranscript = '';

        pttBtn.classList.remove('is-processing');
        pttBtn.classList.add('is-recording');
        if (pttIconContainer) pttIconContainer.innerHTML = stopIconSvg;
        pttLabel.textContent = "STOP & SEND";
        pttHint.textContent = "● Recording... speak now, then click STOP & SEND";
        updateStatus('listening', 'RECORDING // AUDIO');

        speechBubbleText.textContent = "Listening to your voice... (Click STOP & SEND when done)";
        speechBubbleText.classList.add('interim');

        speech.startListening();
    }

    function stopRecordingAndSend() {
        if (!isRecording) return;
        isRecording = false;

        pttBtn.classList.remove('is-recording');
        if (pttIconContainer) pttIconContainer.innerHTML = micIconSvg;
        pttLabel.textContent = "CLICK TO RECORD";
        pttHint.textContent = "Click to start recording • Click again to stop & send";

        speech.stopListening();

        // Brief delay to allow final recognition buffer to flush
        setTimeout(() => {
            const transcriptToSend = currentSpokenTranscript.trim();
            if (transcriptToSend) {
                const lower = transcriptToSend.toLowerCase();
                if (lower.includes('chappa sleep') || lower.includes('chappa shut down')) {
                    putToSleep();
                    return;
                }
                handleUserMessage(transcriptToSend);
            } else {
                speechBubbleText.textContent = "Didn't catch any speech. Click record to try again or type below!";
                speechBubbleText.classList.remove('interim');
                updateStatus('idle', isAwake ? 'ONLINE // ACTIVE' : 'STANDBY // SAY "CHAPPA BOOT UP"');
            }
        }, 300);
    }

    // Toggle button click listener: Click to record -> Click to stop and send
    pttBtn.addEventListener('click', (e) => {
        e.preventDefault();
        if (isProcessing) return;
        if (isRecording) {
            stopRecordingAndSend();
        } else {
            startRecording();
        }
    });

    // 5. Mode Toggles
    if (patoisBtn) {
        patoisBtn.addEventListener('click', () => {
            patoisEnabled = !patoisEnabled;
            localStorage.setItem('companion_patois', patoisEnabled);
            updatePatoisUI();
            const notification = patoisEnabled 
                ? "🇯🇲 Jamaican Patois mode activated. Wah gwaan!" 
                : "🌐 Standard English mode activated. Standing by, commander.";
            speechBubbleText.textContent = `"${notification}"`;
            speech.speak(notification);
        });
    }

    disrespectBtn.addEventListener('click', () => {
        disrespectEnabled = !disrespectEnabled;
        localStorage.setItem('companion_disrespect', disrespectEnabled);
        updateDisrespectUI();
        let notification = "";
        if (patoisEnabled) {
            notification = disrespectEnabled ? "🔥 Disrespect mode enabled. Prepare fi get roasted!" : "🛡️ Respect mode enabled. Yes commander.";
        } else {
            notification = disrespectEnabled ? "🔥 Disrespect mode enabled. Prepare to be roasted." : "🛡️ Respect mode enabled. Standing by respectfully, commander.";
        }
        speechBubbleText.textContent = `"${notification}"`;
        speech.speak(notification);
    });

    speakOutputBtn.addEventListener('click', () => {
        speakOutputEnabled = !speakOutputEnabled;
        localStorage.setItem('companion_speak_output', speakOutputEnabled);
        updateSpeakOutputUI();
        const notification = speakOutputEnabled ? "🔊 Command outputs will now be spoken aloud." : "🔈 Command outputs will only be displayed on screen.";
        speechBubbleText.textContent = `"${notification}"`;
        speech.speak(notification);
    });

    // Chat Form Submit
    chatForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const text = textInput.value.trim();
        if (text) {
            handleUserMessage(text);
        }
    });

    historyToggleBtn.addEventListener('click', () => {
        const isHidden = chatDrawer.classList.toggle('hidden');
        historyToggleBtn.textContent = isHidden ? "[ SHOW LOGS ]" : "[ HIDE LOGS ]";
    });

    // Settings Modal
    settingsBtn.addEventListener('click', () => {
        populateVoices();
        providerSelect.value = userSettings.provider;
        apiKeyInput.value = userSettings.apiKey;
        rateInput.value = userSettings.rate;
        rateValue.textContent = `${userSettings.rate}x`;
        settingsModal.classList.remove('hidden');
    });

    closeSettingsBtn.addEventListener('click', () => {
        settingsModal.classList.add('hidden');
    });

    rateInput.addEventListener('input', (e) => {
        rateValue.textContent = `${e.target.value}x`;
    });

    saveSettingsBtn.addEventListener('click', () => {
        userSettings.provider = providerSelect.value;
        userSettings.apiKey = apiKeyInput.value.trim();
        userSettings.rate = parseFloat(rateInput.value);
        userSettings.voiceName = voiceSelect.value;

        localStorage.setItem('companion_provider', userSettings.provider);
        localStorage.setItem('companion_apiKey', userSettings.apiKey);
        localStorage.setItem('companion_rate', userSettings.rate);
        localStorage.setItem('companion_voice', userSettings.voiceName);

        speech.rate = userSettings.rate;
        if (speech.voices.length > 0) {
            const foundVoice = speech.voices.find(v => v.name === userSettings.voiceName);
            if (foundVoice) speech.selectedVoice = foundVoice;
        }

        settingsModal.classList.add('hidden');
    });

    // Web Intel Live Search Rendering
    function renderWebIntel(query, results) {
        if (!webIntelCard || !webIntelResultsGrid) return;
        currentSearchQuery = query;
        if (webIntelQueryTitle) {
            webIntelQueryTitle.textContent = `"${query}" (${results.length} sources)`;
        }
        webIntelResultsGrid.innerHTML = '';

        results.forEach((item) => {
            const card = document.createElement('div');
            card.className = 'web-intel-item';

            let domain = 'web';
            try {
                const u = new URL(item.url);
                domain = u.hostname.replace(/^www\./, '');
            } catch {
                domain = 'source';
            }

            card.innerHTML = `
                <div class="web-intel-item-top">
                    <span class="web-intel-domain">⚡ ${domain}</span>
                    <a href="${item.url}" target="_blank" rel="noopener noreferrer" class="web-intel-link-btn">
                        OPEN [ ↗ ]
                    </a>
                </div>
                <a href="${item.url}" target="_blank" rel="noopener noreferrer" class="web-intel-title-link">
                    ${item.title}
                </a>
                <div class="web-intel-snippet">${item.snippet || 'No preview snippet available.'}</div>
            `;
            webIntelResultsGrid.appendChild(card);
        });

        webIntelCard.classList.remove('hidden');
        webIntelCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    if (closeWebIntelBtn) {
        closeWebIntelBtn.addEventListener('click', () => {
            if (webIntelCard) webIntelCard.classList.add('hidden');
        });
    }

    if (openExternalSearchBtn) {
        openExternalSearchBtn.addEventListener('click', () => {
            if (currentSearchQuery) {
                window.open(`https://www.google.com/search?q=${encodeURIComponent(currentSearchQuery)}`, '_blank');
            }
        });
    }

    // -------------------------------------------------------------
    // TradeHelper AI Chart Vision Engine (Multi-Timeframe Confluence)
    // -------------------------------------------------------------

    // Multi-Timeframe Snapshot Slots State
    const mtfSlots = {
        macro: { key: 'macro', label: 'Macro (24h/1h)', timeframe: '24h/1h', data: null, slotEl: document.getElementById('slotMacro'), previewEl: document.getElementById('previewMacro') },
        mid:   { key: 'mid', label: 'Mid (15m/5m)', timeframe: '15m/5m', data: null, slotEl: document.getElementById('slotMid'), previewEl: document.getElementById('previewMid') },
        micro: { key: 'micro', label: 'Micro (1m/1s)', timeframe: '1m/1s', data: null, slotEl: document.getElementById('slotMicro'), previewEl: document.getElementById('previewMicro') }
    };

    function updateMtfSlotUI(slotKey) {
        const slot = mtfSlots[slotKey];
        if (!slot || !slot.slotEl) return;
        const clearBtn = slot.slotEl.querySelector('.mtf-slot-clear-btn');
        if (slot.data) {
            slot.slotEl.classList.add('has-image');
            slot.previewEl.innerHTML = `<img src="${slot.data}" alt="${slot.label}">`;
            if (clearBtn) clearBtn.classList.remove('hidden');
        } else {
            slot.slotEl.classList.remove('has-image');
            slot.previewEl.innerHTML = `<span class="slot-placeholder">Empty</span>`;
            if (clearBtn) clearBtn.classList.add('hidden');
        }
        updateSynthesizeBtnState();
    }

    function setMtfSlotImage(slotKey, dataUrl) {
        if (!mtfSlots[slotKey]) return;
        mtfSlots[slotKey].data = dataUrl;
        updateMtfSlotUI(slotKey);
    }

    function clearMtfSlot(slotKey) {
        if (!mtfSlots[slotKey]) return;
        mtfSlots[slotKey].data = null;
        updateMtfSlotUI(slotKey);
    }

    function getPopulatedMtfSlots() {
        return Object.values(mtfSlots).filter(s => !!s.data);
    }

    function updateSynthesizeBtnState() {
        if (!synthesizeMtfBtn) return;
        const populated = getPopulatedMtfSlots();
        if (populated.length > 0) {
            synthesizeMtfBtn.disabled = false;
            if (populated.length >= 2) {
                synthesizeMtfBtn.classList.add('ready');
                synthesizeMtfBtn.textContent = `⚡ SYNTHESIZE CONFLUENCE (${populated.length}/3)`;
            } else {
                synthesizeMtfBtn.classList.remove('ready');
                synthesizeMtfBtn.textContent = `⚡ SYNTHESIZE (${populated.length}/3)`;
            }
        } else {
            synthesizeMtfBtn.disabled = true;
            synthesizeMtfBtn.classList.remove('ready');
            synthesizeMtfBtn.textContent = `⚡ SYNTHESIZE CONFLUENCE`;
        }
    }

    async function captureBrowserTab() {
        const stream = await navigator.mediaDevices.getDisplayMedia({
            video: { displaySurface: 'browser' }
        });
        const video = document.createElement('video');
        video.srcObject = stream;
        await video.play();

        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        stream.getTracks().forEach(track => track.stop());
        return canvas.toDataURL('image/png');
    }

    async function sendChartAnalysisPayload(payloadOptions = {}) {
        if (!tradeRadarCard) return;
        tradeRadarCard.classList.remove('hidden');
        tradeRadarCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

        const isMulti = !!(payloadOptions.images && payloadOptions.images.length > 1);
        if (tradeRadarStatus) {
            tradeRadarStatus.textContent = isMulti
                ? `⚡ CORRELATING ${payloadOptions.images.length} TIMEFRAMES WITH GEMINI VISION...`
                : "⚡ SCANNING CANDLESTICKS & MTF PATTERNS (GEMINI VISION)...";
        }
        if (tradeDropZone) tradeDropZone.classList.add('hidden');
        if (tradeAnalysisBody) tradeAnalysisBody.classList.remove('hidden');

        // Placeholder while computing
        if (radarSummaryText) {
            radarSummaryText.textContent = isMulti
                ? "Synthesizing macro trends (24h/1h) with intermediate (15m/5m) and micro orderflow (1m/1s)..."
                : "Analyzing candlestick structure, order blocks, and key liquidity zones...";
        }
        updateStatus('thinking', 'TRADING // VISION');

        try {
            const reqBody = {
                patois: patoisEnabled,
                apiKey: userSettings.apiKey
            };

            if (payloadOptions.images && payloadOptions.images.length > 0) {
                reqBody.images = payloadOptions.images;
                reqBody.timeframe = 'Multi-Timeframe (1s-24h)';
            } else if (payloadOptions.image) {
                reqBody.image = payloadOptions.image;
                reqBody.symbol = payloadOptions.symbol || '';
                reqBody.timeframe = payloadOptions.timeframe || '';
            }

            const res = await fetch('/api/chappa/tradehelper', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(reqBody)
            });

            if (!res.ok) {
                throw new Error(`HTTP ${res.status}`);
            }

            const data = await res.json();
            const a = data.analysis || {};

            if (tradeRadarStatus) {
                tradeRadarStatus.textContent = `ANALYSIS COMPLETE // ${data.model || 'Gemini Vision'}`;
            }

            // Populate Multi-Timeframe Confluence Banner
            if (confluenceBanner) {
                const confState = (a.confluence_state || 'Multi-Timeframe Confluence').toUpperCase();
                const bias = (a.bias || 'NEUTRAL').toUpperCase();
                confluenceBanner.className = `confluence-banner ${bias === 'BULLISH' ? 'confluence-bullish' : bias === 'BEARISH' ? 'confluence-bearish' : 'confluence-divergence'}`;
                if (confluenceStateText) {
                    confluenceStateText.textContent = `${confState} [${a.confidence || 80}% CONF]`;
                }
                if (confluenceDetailText) {
                    const macro = a.macro_trend ? `Macro: ${a.macro_trend}. ` : '';
                    const micro = a.micro_structure ? `Micro: ${a.micro_structure}` : '';
                    confluenceDetailText.textContent = (macro || micro) ? `${macro}${micro}` : (a.summary || 'Macro and micro time horizons synthesized.');
                }
            }

            // Populate Asset & Timeframe
            if (radarSymbol) radarSymbol.textContent = a.symbol || payloadOptions.symbol || 'CHART';
            if (radarTimeframe) radarTimeframe.textContent = a.timeframe || payloadOptions.timeframe || '1s-24h MTF';

            // Populate Bias & Confidence
            const bias = (a.bias || 'NEUTRAL').toUpperCase();
            if (radarBiasBadge) {
                radarBiasBadge.className = `radar-bias-badge bias-${bias.toLowerCase()}`;
                radarBiasBadge.textContent = `${bias} [${a.confidence || 80}% CONF]`;
            }
            if (radarConfidence) {
                radarConfidence.textContent = `${a.confidence || 80}%`;
            }

            // Populate Probability Track
            const bull = a.bullish_probability !== undefined ? a.bullish_probability : 50;
            const bear = a.bearish_probability !== undefined ? a.bearish_probability : (100 - bull);
            if (bullishMeterBar) {
                bullishMeterBar.style.width = `${bull}%`;
                bullishPctText.textContent = `${bull}% BULLISH`;
            }
            if (bearishMeterBar) {
                bearishMeterBar.style.width = `${bear}%`;
                bearishPctText.textContent = `${bear}% BEARISH`;
            }

            // Populate Key Price Levels
            const lvls = a.key_levels || {};
            if (lvlSupport) lvlSupport.textContent = lvls.support || 'N/A';
            if (lvlResistance) lvlResistance.textContent = lvls.resistance || 'N/A';
            if (lvlEntry) lvlEntry.textContent = lvls.entry_zone || lvls.entry || 'Market';
            if (lvlStop) lvlStop.textContent = lvls.invalidation_stop || lvls.stop_loss || 'N/A';
            if (lvlTarget) lvlTarget.textContent = lvls.target_1 || lvls.target || 'N/A';

            // Populate Patterns
            if (radarPatternChips) {
                radarPatternChips.innerHTML = '';
                const patterns = a.patterns || ['Structure Confluence'];
                patterns.forEach(p => {
                    const chip = document.createElement('span');
                    chip.className = 'pattern-chip';
                    chip.textContent = `⚡ ${p}`;
                    radarPatternChips.appendChild(chip);
                });
            }

            // Populate Summary
            if (radarSummaryText) {
                radarSummaryText.textContent = a.summary || 'Vision analysis complete.';
            }

            // Vocalize spoken trade briefing aloud
            const spokenText = data.spoken || a.spoken_summary_patois || a.spoken_summary_english || a.summary || 'Trade analysis ready.';
            speechBubbleText.textContent = `"${spokenText}"`;
            speech.speak(spokenText);
            updateStatus('idle', 'ONLINE // ACTIVE');

        } catch (err) {
            console.error("TradeHelper error:", err);
            if (tradeRadarStatus) {
                tradeRadarStatus.textContent = `ERROR: ${err.message || 'Vision analysis failed'}`;
            }
            if (radarSummaryText) {
                radarSummaryText.textContent = "Could not parse chart. Ensure the chart candlesticks are clearly visible and try snapping again.";
            }
            updateStatus('idle', 'ONLINE // ACTIVE');
        }
    }

    function sendChartForAnalysis(base64Image, symbolHint = '', tfHint = '') {
        sendChartAnalysisPayload({
            image: base64Image,
            symbol: symbolHint,
            timeframe: tfHint
        });
    }

    // Connect Multi-Timeframe Snap & Clear buttons
    document.querySelectorAll('.mtf-slot-snap-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
            const slotKey = btn.getAttribute('data-slot');
            const origText = btn.textContent;
            try {
                btn.textContent = '📸 CAPTURING...';
                const dataUrl = await captureBrowserTab();
                setMtfSlotImage(slotKey, dataUrl);
                btn.textContent = origText;
            } catch (err) {
                console.warn('Capture cancelled:', err);
                btn.textContent = origText;
            }
        });
    });

    document.querySelectorAll('.mtf-slot-clear-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const target = btn.getAttribute('data-target');
            clearMtfSlot(target);
        });
    });

    if (synthesizeMtfBtn) {
        synthesizeMtfBtn.addEventListener('click', () => {
            const populated = getPopulatedMtfSlots();
            if (populated.length === 0) return;
            const imagesPayload = populated.map(s => ({
                data: s.data,
                timeframe: s.timeframe,
                label: s.label
            }));
            sendChartAnalysisPayload({ images: imagesPayload });
        });
    }

    function handleIncomingImage(dataUrl) {
        // Place in first empty slot, else macro
        const targetSlot = ['macro', 'mid', 'micro'].find(k => !mtfSlots[k].data) || 'macro';
        setMtfSlotImage(targetSlot, dataUrl);
        const populated = getPopulatedMtfSlots();
        if (populated.length === 1) {
            sendChartForAnalysis(dataUrl, '', mtfSlots[targetSlot].timeframe);
        }
    }

    // 1. Snap TradingView Tab via native browser capture
    if (snapTradingViewBtn) {
        snapTradingViewBtn.addEventListener('click', async () => {
            try {
                const dataUrl = await captureBrowserTab();
                handleIncomingImage(dataUrl);
            } catch (err) {
                console.warn("Screen capture cancelled or unavailable:", err);
            }
        });
    }

    // 2. Global Clipboard Paste Listener (PrtScn -> Ctrl+V anywhere in window!)
    window.addEventListener('paste', (e) => {
        const items = e.clipboardData ? e.clipboardData.items : [];
        for (let i = 0; i < items.length; i++) {
            if (items[i].type.indexOf('image') !== -1) {
                const blob = items[i].getAsFile();
                const reader = new FileReader();
                reader.onload = (event) => {
                    handleIncomingImage(event.target.result);
                };
                reader.readAsDataURL(blob);
                break;
            }
        }
    });

    // 3. File Upload & Drag-and-Drop
    if (uploadChartBtn && chartFileInput) {
        uploadChartBtn.addEventListener('click', () => chartFileInput.click());
        chartFileInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                const reader = new FileReader();
                reader.onload = (ev) => handleIncomingImage(ev.target.result);
                reader.readAsDataURL(file);
            }
        });
    }

    if (tradeDropZone) {
        tradeDropZone.addEventListener('dragover', (e) => {
            e.preventDefault();
            tradeDropZone.classList.add('dragover');
        });
        tradeDropZone.addEventListener('dragleave', () => {
            tradeDropZone.classList.remove('dragover');
        });
        tradeDropZone.addEventListener('drop', (e) => {
            e.preventDefault();
            tradeDropZone.classList.remove('dragover');
            const file = e.dataTransfer.files[0];
            if (file && file.type.startsWith('image/')) {
                const reader = new FileReader();
                reader.onload = (ev) => handleIncomingImage(ev.target.result);
                reader.readAsDataURL(file);
            }
        });
    }

    // 4. Trade Radar Toggle and Close
    if (tradeRadarToggleBtn) {
        tradeRadarToggleBtn.addEventListener('click', () => {
            if (tradeRadarCard) {
                const isHidden = tradeRadarCard.classList.toggle('hidden');
                if (!isHidden) {
                    tradeRadarCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }
            }
        });
    }

    if (closeTradeRadarBtn) {
        closeTradeRadarBtn.addEventListener('click', () => {
            if (tradeRadarCard) tradeRadarCard.classList.add('hidden');
        });
    }

    // Terminal Filtering & Real-Time Rendering
    function renderTerminalOutput() {
        if (!currentRawConsoleOutput) return;

        const lines = currentRawConsoleOutput.split('\n');
        let hitCount = 0;
        let unusedCount = 0;
        let rateLimitCount = 0;

        lines.forEach(l => {
            const t = l.trim();
            if (t.startsWith('[+]') && !t.toLowerCase().includes('email used')) hitCount++;
            else if (t.startsWith('[-]')) unusedCount++;
            else if (t.startsWith('[x]')) rateLimitCount++;
        });

        if (statHits) statHits.textContent = `${hitCount} HITS FOUND`;
        if (statUnused) statUnused.textContent = `${unusedCount} UNUSED`;
        if (statRateLimit) statRateLimit.textContent = `${rateLimitCount} RATE LIMITED`;

        const filtered = lines.filter(line => {
            if (currentFilterMode === 'hits') {
                const trimmed = line.trim();
                return (trimmed.startsWith('[+]') && !trimmed.toLowerCase().includes('email used')) || trimmed.startsWith('****') || trimmed.includes('@');
            }
            return true;
        });

        const formattedHtml = filtered
            .map(line => {
                const escaped = line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
                const trimmed = line.trim();
                if (trimmed.startsWith('[+]') && !trimmed.toLowerCase().includes('email used')) {
                    return `<span style="color:#22c55e; font-weight:bold; background:rgba(34,197,94,0.18); display:block; padding:2px 6px; border-radius:3px; margin:2px 0;">${escaped}</span>`;
                } else if (trimmed.startsWith('[-]')) {
                    return `<span style="color:#64748b; display:block;">${escaped}</span>`;
                } else if (trimmed.startsWith('[x]')) {
                    return `<span style="color:#f87171; display:block;">${escaped}</span>`;
                }
                return escaped;
            })
            .join('\n');

        commandOutputText.innerHTML = formattedHtml;
    }

    // Terminal Control Action Listeners
    if (openRealTerminalBtn) {
        openRealTerminalBtn.addEventListener('click', async () => {
            openRealTerminalBtn.textContent = '⏳ LAUNCHING...';
            try {
                const res = await fetch('/api/open-terminal', { method: 'POST' });
                if (res.ok) {
                    openRealTerminalBtn.textContent = '✅ LAUNCHED!';
                    setTimeout(() => { openRealTerminalBtn.textContent = '🖥️ OPEN REAL TERMINAL'; }, 2200);
                } else {
                    throw new Error();
                }
            } catch (e) {
                openRealTerminalBtn.textContent = '❌ ERROR';
                setTimeout(() => { openRealTerminalBtn.textContent = '🖥️ OPEN REAL TERMINAL'; }, 2200);
            }
        });
    }

    if (toggleTerminalExpandBtn) {
        toggleTerminalExpandBtn.addEventListener('click', () => {
            const isExpanded = antigravityConsole.classList.toggle('expanded');
            toggleTerminalExpandBtn.textContent = isExpanded ? '🗗 SHRINK' : '⛶ EXPAND';
        });
    }

    if (copyConsoleBtn) {
        copyConsoleBtn.addEventListener('click', () => {
            if (!currentRawConsoleOutput) return;
            navigator.clipboard.writeText(currentRawConsoleOutput).then(() => {
                copyConsoleBtn.textContent = '✅ COPIED!';
                setTimeout(() => { copyConsoleBtn.textContent = '📋 COPY'; }, 1800);
            });
        });
    }

    if (filterHitsBtn) {
        filterHitsBtn.addEventListener('click', () => {
            currentFilterMode = 'all';
            filterHitsBtn.classList.add('active');
            filterOnlyHitsBtn.classList.remove('active');
            renderTerminalOutput();
        });
    }

    if (filterOnlyHitsBtn) {
        filterOnlyHitsBtn.addEventListener('click', () => {
            currentFilterMode = 'hits';
            filterOnlyHitsBtn.classList.add('active');
            filterHitsBtn.classList.remove('active');
            renderTerminalOutput();
        });
    }

    // Initial Standby Configuration
    updateStatus('idle', 'STANDBY // SAY "CHAPPA BOOT UP"');
    speechBubbleText.textContent = '"STANDBY: Say \'Chappa boot up\' or CLICK the record button to speak."';
    speech.setWakeWordMode(true);
});
