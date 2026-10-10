/**
 * CHAPPA BOT - Binary Matrix Entity (Enhanced)
 * Features:
 * - Dormant / Standby state with low power indicator
 * - Boot sequence surge effect when triggered by "chappa boot up"
 * - Dynamic mouth open/close and syllable modulation for speech
 * - Real-time matrix flicker (1 <-> 0)
 */

class AvatarPuppet {
    constructor(containerId) {
        this.container = document.getElementById(containerId);
        this.state = 'dormant'; // 'dormant', 'idle', 'listening', 'thinking', 'talking'
        this.isTalking = false;
        this.isBlinking = false;
        this.bootFlare = 0;
        this.blinkTimer = null;
        this.talkMouthOpen = 0.0;
        this.talkTargetOpen = 0.0;
        this.scanlineY = 0;
        this.frameCount = 0;

        // Grid Configuration
        this.cols = 42;
        this.rows = 26;
        this.grid = [];

        this.initDOM();
        this.initGrid();
        this.startBlinkLoop();
        this.startAnimationLoop();
    }

    initDOM() {
        this.container.innerHTML = `
            <div class="chappa-viewport" id="chappaViewport">
                <!-- Retro CRT Scanline & Curved Glass Overlay -->
                <div class="crt-overlay"></div>
                <div class="crt-glow"></div>

                <!-- Main Binary Matrix Canvas -->
                <canvas id="chappaCanvas" width="460" height="340"></canvas>

                <!-- Digital Terminal Sub-label -->
                <div class="chappa-badge">
                    <span id="chappaBadgeText" class="matrix-text">[ STANDBY // SAY "CHAPPA BOOT UP" ]</span>
                </div>
            </div>
        `;

        this.canvas = document.getElementById('chappaCanvas');
        this.ctx = this.canvas.getContext('2d');
        this.viewport = document.getElementById('chappaViewport');
        this.badgeText = document.getElementById('chappaBadgeText');
    }

    initGrid() {
        for (let r = 0; r < this.rows; r++) {
            this.grid[r] = [];
            for (let c = 0; c < this.cols; c++) {
                this.grid[r][c] = {
                    char: Math.random() > 0.5 ? '1' : '0',
                    lastFlip: Math.random() * 100
                };
            }
        }
    }

    triggerBootSequence() {
        this.bootFlare = 35; // Frames of explosive boot flare
        this.setVisualState('idle');
        this.updateBadge('[ UBUNTU (my_osint_env) // ONLINE ]');
    }

    updateBadge(text) {
        if (this.badgeText) {
            this.badgeText.textContent = text;
        }
    }

    startBlinkLoop() {
        const schedule = () => {
            const delay = 2600 + Math.random() * 3200;
            this.blinkTimer = setTimeout(() => {
                if (this.state !== 'dormant') {
                    this.isBlinking = true;
                    setTimeout(() => {
                        this.isBlinking = false;
                        if (Math.random() < 0.25) {
                            setTimeout(() => {
                                this.isBlinking = true;
                                setTimeout(() => { this.isBlinking = false; }, 140);
                            }, 120);
                        }
                    }, 160);
                }
                schedule();
            }, delay);
        };
        schedule();
    }

    setVisualState(state) {
        this.state = state;
        if (state === 'talking') {
            this.isTalking = true;
        } else if (state === 'idle') {
            this.isTalking = false;
            this.talkTargetOpen = 0.0;
            this.updateBadge('[ UBUNTU (my_osint_env) // ONLINE ]');
        } else if (state === 'dormant') {
            this.isTalking = false;
            this.talkTargetOpen = 0.0;
            this.updateBadge('[ STANDBY // SAY "CHAPPA BOOT UP" ]');
        } else if (state === 'thinking') {
            this.isTalking = false;
            this.talkTargetOpen = 0.0;
            this.updateBadge('[ ⚡ COMPUTING: UBUNTU (my_osint_env) // ACTIVE ]');
        } else if (state === 'listening') {
            this.isTalking = false;
            this.talkTargetOpen = 0.0;
            this.updateBadge('[ 🔴 RECORDING AUDIO STREAM... ]');
        }
    }

    startTalking() {
        this.isTalking = true;
        this.setVisualState('talking');
    }

    modulateMouth(intensity = 1.0) {
        if (!this.isTalking) return;
        this.talkTargetOpen = Math.min(1.0, 0.4 + intensity * 0.6);
    }

    stopTalking() {
        this.isTalking = false;
        this.talkTargetOpen = 0.0;
        if (this.state !== 'dormant') {
            this.setVisualState('idle');
        }
    }

    getChappaRegion(c, r, hoverOffset) {
        const cy = r + hoverOffset;
        const cx = c;
        const midX = this.cols / 2;

        // 1. Antennae
        if (cy >= 2 && cy <= 4) {
            if ((cx === midX - 8 || cx === midX + 7) && cy >= 3) return 'antenna';
            if (cy === 2 && (cx >= midX - 9 && cx <= midX - 7 || cx >= midX + 6 && cx <= midX + 8)) return 'antenna_tip';
        }

        // 2. Ears
        if (cy >= 8 && cy <= 15) {
            if (cx === 6 || cx === 7 || cx === this.cols - 8 || cx === this.cols - 7) return 'ear';
        }

        // 3. Main Head Chassis
        if (cx >= 8 && cx <= this.cols - 9 && cy >= 5 && cy <= 21) {
            if ((cx <= 10 || cx >= this.cols - 11) && (cy <= 6 || cy >= 20)) {
                return 'empty';
            }
            if (cx <= 9 || cx >= this.cols - 10 || cy <= 6 || cy >= 20) {
                return 'chassis_rim';
            }

            // Eyebrows
            if (cy === 8 && cx >= 12 && cx <= this.cols - 13) {
                if (this.state === 'thinking') return 'forehead_thinking';
                return 'forehead';
            }

            // Eyes / Visor
            const isLeftEye = (cx >= 13 && cx <= 17 && cy >= 10 && cy <= 13);
            const isRightEye = (cx >= 24 && cx <= 28 && cy >= 10 && cy <= 13);

            if (isLeftEye || isRightEye) {
                if (this.state === 'dormant') {
                    return (cy === 12) ? 'eye_dormant' : 'empty';
                }
                if (this.isBlinking) {
                    return (cy === 11) ? 'eye_blink' : 'chassis_inner';
                }
                return 'eye';
            }

            // Mouth Area
            if (cx >= 15 && cx <= 26 && cy >= 16 && cy <= 19) {
                if (this.state === 'dormant') {
                    return (cy === 17 && cx >= 18 && cx <= 23) ? 'mouth_dormant' : 'empty';
                }
                if (this.isTalking && this.talkMouthOpen > 0.15) {
                    const mouthHeight = Math.round(this.talkMouthOpen * 2.8);
                    const mouthWidth = Math.round(this.talkMouthOpen * 5);
                    const isInMouthHole = Math.abs(cx - midX) <= mouthWidth && Math.abs(cy - 17.5) <= mouthHeight * 0.5;
                    return isInMouthHole ? 'mouth_open' : 'mouth_rim';
                } else {
                    return (cy === 17 && cx >= 16 && cx <= 25) ? 'mouth_resting' : 'chassis_inner';
                }
            }

            return 'chassis_inner';
        }

        return 'bg_matrix';
    }

    startAnimationLoop() {
        const render = () => {
            this.frameCount++;

            if (this.bootFlare > 0) {
                this.bootFlare--;
            }

            // Smooth mouth transition
            if (this.isTalking) {
                const autoSyllable = 0.5 + 0.5 * Math.sin(this.frameCount * 0.45);
                const target = Math.max(autoSyllable, this.talkTargetOpen);
                this.talkMouthOpen += (target - this.talkMouthOpen) * 0.35;
                this.talkTargetOpen *= 0.85;
            } else {
                this.talkMouthOpen += (0 - this.talkMouthOpen) * 0.2;
            }

            // Slower breathing when dormant
            const hoverSpeed = (this.state === 'dormant') ? 0.02 : 0.06;
            const hoverAmp = (this.state === 'dormant') ? 0.3 : 0.7;
            const hover = Math.sin(this.frameCount * hoverSpeed) * hoverAmp;

            this.scanlineY = (this.scanlineY + 0.5) % this.rows;

            this.drawFrame(hover);
            requestAnimationFrame(render);
        };
        requestAnimationFrame(render);
    }

    drawFrame(hover) {
        const ctx = this.ctx;
        const width = this.canvas.width;
        const height = this.canvas.height;

        ctx.fillStyle = '#060102';
        ctx.fillRect(0, 0, width, height);

        const cellW = width / this.cols;
        const cellH = height / this.rows;
        ctx.font = 'bold 12px "Courier New", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const RED_EYE_GLOW = '#ff1133';
        const RED_BRIGHT = '#ff2244';
        const RED_RIM = '#ef4444';
        const RED_BODY = '#b91c1c';
        const RED_DIM = '#580e18';
        const RED_BG = '#1e0508';

        const isDormant = (this.state === 'dormant');
        const isBooting = (this.bootFlare > 0);

        for (let r = 0; r < this.rows; r++) {
            for (let c = 0; c < this.cols; c++) {
                const cell = this.grid[r][c];

                let flipProb = isDormant ? 0.01 : 0.04;
                if (this.state === 'talking') flipProb = 0.12;
                if (this.state === 'thinking') flipProb = 0.38;
                if (isBooting) flipProb = 0.5;

                if (Math.random() < flipProb) {
                    cell.char = (cell.char === '1') ? '0' : '1';
                }

                const region = this.getChappaRegion(c, r, hover);
                const x = c * cellW + cellW / 2;
                const y = r * cellH + cellH / 2;

                let charToDraw = cell.char;
                let color = null;
                let hasGlow = false;

                if (isBooting) {
                    // Explosive red-white boot surge
                    color = (Math.random() > 0.4) ? '#ffffff' : RED_BRIGHT;
                    hasGlow = true;
                } else if (isDormant) {
                    // Low-power dormant silhouette
                    switch (region) {
                        case 'chassis_rim':
                        case 'antenna':
                        case 'ear':
                            color = RED_DIM;
                            break;
                        case 'eye_dormant':
                        case 'mouth_dormant':
                            color = (Math.random() > 0.2) ? RED_BODY : RED_BRIGHT;
                            hasGlow = true;
                            break;
                        case 'chassis_inner':
                            if (Math.random() < 0.15) color = RED_BG;
                            break;
                        default:
                            break;
                    }
                } else {
                    switch (region) {
                        case 'eye':
                            if (this.state === 'thinking') {
                                color = (this.frameCount % 6 < 3) ? '#ffaa00' : '#ff2244';
                            } else {
                                color = (this.frameCount % 4 === 0) ? '#ff5577' : RED_BRIGHT;
                            }
                            hasGlow = true;
                            break;
                        case 'eye_blink':
                            color = RED_DIM;
                            break;
                        case 'mouth_open':
                            color = (Math.random() > 0.5) ? '#ffffff' : RED_BRIGHT;
                            hasGlow = true;
                            break;
                        case 'mouth_resting':
                            color = RED_RIM;
                            hasGlow = true;
                            break;
                        case 'mouth_rim':
                            color = RED_BRIGHT;
                            break;
                        case 'chassis_rim':
                        case 'antenna':
                        case 'antenna_tip':
                        case 'ear':
                            color = RED_RIM;
                            hasGlow = (Math.random() > 0.85);
                            break;
                        case 'chassis_inner':
                        case 'forehead':
                            color = (Math.random() > 0.08) ? RED_BODY : RED_BRIGHT;
                            break;
                        case 'forehead_thinking':
                            color = (this.frameCount % 4 < 2) ? '#ffcc00' : '#ff4466';
                            hasGlow = true;
                            break;
                        case 'bg_matrix':
                            if (this.state === 'thinking' && Math.random() < 0.35) {
                                color = '#2e0a12';
                            } else if (Math.random() < 0.22) {
                                color = RED_BG;
                            }
                            break;
                        default:
                            break;
                    }

                    // Active high-speed laser scan when thinking so user knows system is computing
                    if (this.state === 'thinking') {
                        const scanCol = Math.floor((this.frameCount * 0.8) % this.cols);
                        if (Math.abs(c - scanCol) <= 1 && color) {
                            color = '#ffffff';
                            hasGlow = true;
                        }
                    }

                    if (this.state === 'listening' && Math.abs(r - this.scanlineY) < 1.2 && color) {
                        color = '#ff8899';
                        hasGlow = true;
                    }
                }

                if (color) {
                    if (hasGlow) {
                        ctx.shadowColor = RED_EYE_GLOW;
                        ctx.shadowBlur = 10;
                    } else {
                        ctx.shadowBlur = 0;
                    }

                    ctx.fillStyle = color;
                    ctx.fillText(charToDraw, x, y);
                }
            }
        }

        ctx.shadowBlur = 0;
    }
}
