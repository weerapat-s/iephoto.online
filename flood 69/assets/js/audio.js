/**
 * Pathum Thani Smart Water Level Monitoring System
 * Web Audio API & Sound Alert Manager
 * 
 * Provides robust browser sound alerts using Web Audio API synthesis
 * with HTML5 Audio element fallback. Complies with browser autoplay policies.
 */

const AudioManager = (function() {
    let audioCtx = null;
    let isSoundEnabled = false;
    let isMuted = false;
    let isPlayingCritical = false;
    let criticalOscLoop = null;
    let criticalGain = null;

    // Load persisted permission state
    try {
        const saved = localStorage.getItem('waterSoundEnabled');
        if (saved === 'true') {
            isSoundEnabled = true;
        }
    } catch (e) {}

    /**
     * Get or initialize Web Audio Context safely
     */
    function getAudioContext() {
        if (!audioCtx) {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (AudioContextClass) {
                audioCtx = new AudioContextClass();
            }
        }
        if (audioCtx && audioCtx.state === 'suspended') {
            audioCtx.resume().catch(() => {});
        }
        return audioCtx;
    }

    // Auto-unlock AudioContext on first user interaction
    function initUserGestureUnlock() {
        const unlock = () => {
            if (!audioCtx) {
                const AudioContextClass = window.AudioContext || window.webkitAudioContext;
                if (AudioContextClass) audioCtx = new AudioContextClass();
            }
            if (audioCtx && audioCtx.state === 'suspended') {
                audioCtx.resume().catch(() => {});
            }
            window.removeEventListener('click', unlock, true);
            window.removeEventListener('touchstart', unlock, true);
            window.removeEventListener('keydown', unlock, true);
        };
        window.addEventListener('click', unlock, true);
        window.addEventListener('touchstart', unlock, true);
        window.addEventListener('keydown', unlock, true);
    }
    initUserGestureUnlock();

    /**
     * Synthesize a Warning Beep (Dual-tone 880Hz / 1046Hz, 2 short beeps)
     */
    function playWarningSynth() {
        const ctx = getAudioContext();
        if (!ctx) return;

        const now = ctx.currentTime;
        const beeps = [0, 0.22]; // timing of 2 short beeps

        beeps.forEach(delay => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();

            osc.type = 'sine';
            osc.frequency.setValueAtTime(880, now + delay);
            osc.frequency.setValueAtTime(1046.5, now + delay + 0.08);

            // Envelope
            gain.gain.setValueAtTime(0, now + delay);
            gain.gain.linearRampToValueAtTime(0.4, now + delay + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.16);

            osc.connect(gain);
            gain.connect(ctx.destination);

            osc.start(now + delay);
            osc.stop(now + delay + 0.18);
        });
    }

    /**
     * Start Looping Emergency Siren for Critical Flood Alert
     */
    function startCriticalSirenSynth() {
        if (isPlayingCritical) return;
        const ctx = getAudioContext();
        if (!ctx) return;

        try {
            isPlayingCritical = true;
            const now = ctx.currentTime;

            const osc = ctx.createOscillator();
            const gain = ctx.createGain();

            osc.type = 'sawtooth';
            gain.gain.setValueAtTime(0.3, now);

            // Frequency modulation sweep (600Hz -> 1200Hz -> 600Hz)
            const lfo = ctx.createOscillator();
            const lfoGain = ctx.createGain();

            lfo.type = 'triangle';
            lfo.frequency.setValueAtTime(1.5, now); // 1.5 Hz modulation
            lfoGain.gain.setValueAtTime(300, now);

            osc.frequency.setValueAtTime(850, now);

            lfo.connect(osc.frequency);
            osc.connect(gain);
            gain.connect(ctx.destination);

            lfo.start(now);
            osc.start(now);

            criticalOscLoop = { osc, lfo, gain };
        } catch (e) {
            console.error('[Audio] Critical siren synthesis error:', e);
        }
    }

    /**
     * Stop Critical Siren
     */
    function stopCriticalSiren() {
        if (!isPlayingCritical) return;
        try {
            if (criticalOscLoop) {
                const ctx = getAudioContext();
                const now = ctx ? ctx.currentTime : 0;
                if (criticalOscLoop.gain) {
                    criticalOscLoop.gain.gain.linearRampToValueAtTime(0.001, now + 0.1);
                }
                setTimeout(() => {
                    try {
                        if (criticalOscLoop.osc) criticalOscLoop.osc.stop();
                        if (criticalOscLoop.lfo) criticalOscLoop.lfo.stop();
                    } catch (e) {}
                    criticalOscLoop = null;
                }, 120);
            }
        } catch (e) {}
        isPlayingCritical = false;
    }

    /**
     * Play Warning Sound
     */
    function playWarning() {
        if (!isSoundEnabled || isMuted) return;

        // Try HTML Audio element first
        const el = document.getElementById('audioWarning');
        if (el && el.play) {
            el.currentTime = 0;
            el.play().catch(() => {
                // Autoplay or path fallback -> use Web Audio Synth
                playWarningSynth();
            });
        } else {
            playWarningSynth();
        }
    }

    /**
     * Play Critical Sound (continuous / looping)
     */
    function playCritical() {
        if (!isSoundEnabled || isMuted) return;

        // Try HTML Audio element first with loop
        const el = document.getElementById('audioCritical');
        if (el && el.play) {
            el.currentTime = 0;
            el.loop = true;
            el.play().then(() => {
                isPlayingCritical = true;
            }).catch(() => {
                startCriticalSirenSynth();
            });
        } else {
            startCriticalSirenSynth();
        }
    }

    /**
     * Stop all alerting sounds
     */
    function stopAll() {
        stopCriticalSiren();
        const elCrit = document.getElementById('audioCritical');
        if (elCrit) {
            elCrit.pause();
            elCrit.currentTime = 0;
        }
        const elWarn = document.getElementById('audioWarning');
        if (elWarn) {
            elWarn.pause();
            elWarn.currentTime = 0;
        }
    }

    /**
     * Toggle sound on/off from Header Button
     */
    function toggleSound() {
        const ctx = getAudioContext();
        if (!isSoundEnabled) {
            isSoundEnabled = true;
            isMuted = false;
            try {
                localStorage.setItem('waterSoundEnabled', 'true');
            } catch (e) {}
            // Play brief confirmation beep
            playWarningSynth();
        } else {
            isSoundEnabled = false;
            isMuted = true;
            stopAll();
            try {
                localStorage.setItem('waterSoundEnabled', 'false');
            } catch (e) {}
        }
        updateUi();
        return isSoundEnabled;
    }

    /**
     * Update UI Buttons & Indicators
     */
    function updateUi() {
        const btn = document.getElementById('btnSoundToggle');
        const icon = document.getElementById('soundIcon');
        const label = document.getElementById('soundLabel');
        const valAudio = document.getElementById('valAudio');
        const dotAudio = document.getElementById('dotAudio');

        if (isSoundEnabled && !isMuted) {
            if (btn) btn.classList.add('active');
            if (icon) icon.className = 'fa-solid fa-volume-high';
            if (label) label.textContent = '🔊 เปิดเสียงเตือนแล้ว';
            if (valAudio) {
                valAudio.textContent = 'ENABLED';
                valAudio.className = 'health-val text-success';
            }
            if (dotAudio) dotAudio.className = 'health-dot green';
        } else {
            if (btn) btn.classList.remove('active');
            if (icon) icon.className = 'fa-solid fa-volume-xmark';
            if (label) label.textContent = 'เปิดเสียงเตือน';
            if (valAudio) {
                valAudio.textContent = 'MUTED / STANDBY';
                valAudio.className = 'health-val';
            }
            if (dotAudio) dotAudio.className = 'health-dot yellow';
        }
    }

    // Auto-update UI on load
    document.addEventListener('DOMContentLoaded', () => {
        updateUi();
        const btn = document.getElementById('btnSoundToggle');
        if (btn) {
            btn.addEventListener('click', () => {
                toggleSound();
            });
        }
    });

    return {
        getAudioContext,
        playWarning,
        playCritical,
        stopCriticalSiren,
        stopAll,
        toggleSound,
        testWarning: () => {
            const prev = isSoundEnabled;
            isSoundEnabled = true;
            isMuted = false;
            playWarningSynth();
            isSoundEnabled = prev;
        },
        testCritical: () => {
            const prev = isSoundEnabled;
            isSoundEnabled = true;
            isMuted = false;
            startCriticalSirenSynth();
            setTimeout(() => {
                stopCriticalSiren();
                isSoundEnabled = prev;
            }, 3500);
        },
        isSoundEnabled: () => isSoundEnabled,
        updateUi
    };
})();

window.AudioManager = AudioManager;
