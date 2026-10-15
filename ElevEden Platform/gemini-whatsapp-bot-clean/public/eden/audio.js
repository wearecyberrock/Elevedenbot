(() => {
  "use strict";
  if (window.EdenAudio) return;
  const KEY = "eden-audio-v1";
  const read = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY) || "{}");
    } catch {
      return {};
    }
  };
  const clean = (value) => {
    const v = value && typeof value === "object" ? value : {};
    return {
      enabled: v.enabled === true,
      voice: v.voice !== false,
      volume: Number.isFinite(v.volume)
        ? Math.max(0, Math.min(1, v.volume))
        : 0.45,
    };
  };
  let prefs = clean(read()),
    context,
    analyser,
    source,
    frame,
    speaking = false,
    unlocked = false,
    welcomePending = false,
    lastTone = -Infinity,
    playback = 0;
  const mode = /chappa/.test(location.pathname)
    ? "chappa"
    : /quantgent/.test(location.pathname)
      ? "quantgent"
      : "eden";
  const seenKey = "eden-audio-welcome-" + mode;
  const seen = () => {
    try {
      return sessionStorage.getItem(seenKey) === "1";
    } catch {
      return false;
    }
  };
  const voice = new Audio("/eden/eden-voice.mp3");
  voice.preload = "none";
  const oscillators = new Set();
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = "/eden/audio.css";
  document.head.append(link);
  const dock = document.createElement("details");
  dock.className = "eden-audio-dock";
  dock.innerHTML =
    '<summary aria-label="Eden sound settings"><span aria-hidden="true">◖))</span> <span class="ea-summary">Enable sound</span></summary><section aria-label="Eden audio settings"><div class="ea-heading"><strong>EDEN / AUDIO</strong><button type="button" class="ea-close" aria-label="Close sound settings">×</button></div><p class="ea-status" role="status">Interface sounds and a spoken welcome.</p><button type="button" class="ea-enable" aria-pressed="false">Enable sound</button><label class="ea-check"><input type="checkbox" class="ea-voice" checked> Spoken welcome</label><label>Volume <input type="range" class="ea-volume" min="0" max="100" aria-label="Eden audio volume"></label><button type="button" class="ea-replay">Say hello, Eden</button><p class="ea-foot">Local voice and original interface tones. No microphone or API key needed.</p></section>';
  const $ = (s) => dock.querySelector(s);
  const announce = (message) => {
    $(".ea-status").textContent = message;
  };
  const emit = (energy) =>
    window.dispatchEvent(
      new CustomEvent("eden:audio", { detail: { speaking, energy } }),
    );
  function paint() {
    $(".ea-summary").textContent = prefs.enabled
      ? prefs.volume
        ? "Sound on"
        : "Sound muted"
      : "Enable sound";
    $(".ea-enable").textContent = prefs.enabled ? "Mute Eden" : "Enable sound";
    $(".ea-enable").setAttribute("aria-pressed", String(prefs.enabled));
    $(".ea-voice").checked = prefs.voice;
    $(".ea-volume").value = Math.round(prefs.volume * 100);
    $(".ea-replay").disabled = !prefs.enabled || !prefs.voice || !prefs.volume;
    voice.volume = prefs.volume;
  }
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(prefs));
    } catch {}
    paint();
  }
  function stopVoice() {
    playback++;
    welcomePending = false;
    voice.pause();
    voice.currentTime = 0;
    speaking = false;
    cancelAnimationFrame(frame);
    emit(0);
  }
  function stop() {
    welcomePending = false;
    stopVoice();
    for (const osc of oscillators) {
      try {
        osc.stop();
      } catch {}
    }
    oscillators.clear();
    context?.suspend().catch(() => {});
  }
  function unlock() {
    if (!prefs.enabled) return;
    unlocked = true;
    try {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!context && C) context = new C();
      context?.resume().catch(() => {});
      if (context && !source) {
        analyser = context.createAnalyser();
        analyser.fftSize = 128;
        source = context.createMediaElementSource(voice);
        source.connect(analyser);
        analyser.connect(context.destination);
      }
    } catch {
      /* The local recording can also play without Web Audio. */
    }
  }
  function tone(kind = "tap") {
    if (
      !prefs.enabled ||
      !prefs.volume ||
      !unlocked ||
      document.hidden ||
      context?.state !== "running"
    )
      return false;
    const now = context.currentTime;
    if (now - lastTone < 0.07) return false;
    lastTone = now;
    const notes =
      kind === "navigate"
        ? [560, 840]
        : kind === "boot"
          ? [220, 440, 660]
          : kind === "attention"
            ? [420, 310]
            : [960];
    for (const [i, hz] of notes.entries()) {
      const osc = context.createOscillator(),
        gain = context.createGain(),
        at = now + i * 0.055;
      osc.type = "sine";
      osc.frequency.setValueAtTime(hz, at);
      osc.frequency.exponentialRampToValueAtTime(hz * 1.06, at + 0.09);
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(
        0.07 * prefs.volume * (speaking ? 0.25 : 1),
        at + 0.008,
      );
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.12);
      osc.connect(gain);
      gain.connect(context.destination);
      oscillators.add(osc);
      osc.onended = () => {
        oscillators.delete(osc);
        osc.disconnect();
        gain.disconnect();
      };
      osc.start(at);
      osc.stop(at + 0.14);
    }
    window.dispatchEvent(new CustomEvent("eden:sound", { detail: { kind } }));
    return true;
  }
  function welcome({ force = false } = {}) {
    if (
      !prefs.enabled ||
      !prefs.voice ||
      !prefs.volume ||
      document.hidden ||
      speaking ||
      welcomePending ||
      (!force && seen())
    )
      return false;
    welcomePending = true;
    const request = ++playback;
    voice.volume = prefs.volume;
    const result = voice.play();
    result?.catch((e) => {
      if (request !== playback) return;
      welcomePending = false;
      announce(
        e.name === "NotAllowedError"
          ? "Click a control to activate sound in this browser."
          : "Voice unavailable. Interface sounds remain available.",
      );
    });
    return true;
  }
  voice.addEventListener("playing", () => {
    if (!prefs.enabled || !prefs.voice || !prefs.volume || document.hidden) {
      stopVoice();
      return;
    }
    welcomePending = false;
    speaking = true;
    try {
      sessionStorage.setItem(seenKey, "1");
    } catch {}
    announce("“Hi, I’m Eden, your AI orchestrator.”");
    const bins = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    const meter = () => {
      if (!speaking) return;
      let energy = 0.3 + 0.2 * Math.sin(voice.currentTime * 17) ** 2;
      if (analyser && bins) {
        analyser.getByteFrequencyData(bins);
        energy = bins.reduce((s, v) => s + v, 0) / bins.length / 255;
      }
      emit(energy);
      frame = requestAnimationFrame(meter);
    };
    meter();
  });
  voice.addEventListener("ended", () => {
    stopVoice();
    announce("Eden is ready. Navigation sounds are on.");
  });
  voice.addEventListener("error", () => {
    welcomePending = false;
    stopVoice();
    announce("Voice unavailable. You can still use interface sounds.");
  });
  $(".ea-enable").onclick = () => {
    prefs.enabled = !prefs.enabled;
    save();
    if (prefs.enabled) {
      unlock();
      tone("boot");
      welcome({ force: true });
      announce("Sound enabled.");
    } else {
      stop();
      announce("Eden is muted.");
    }
  };
  $(".ea-voice").onchange = () => {
    prefs.voice = $(".ea-voice").checked;
    if (!prefs.voice) {
      welcomePending = false;
      stopVoice();
    }
    save();
  };
  $(".ea-volume").oninput = () => {
    prefs.volume = Number($(".ea-volume").value) / 100;
    if (!prefs.volume) stop();
    save();
  };
  $(".ea-replay").onclick = () => {
    unlock();
    stopVoice();
    welcome({ force: true });
  };
  $(".ea-close").onclick = () => {
    dock.open = false;
    dock.querySelector("summary").focus();
  };
  dock.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      dock.open = false;
      dock.querySelector("summary").focus();
    }
  });
  function attach() {
    if (!dock.isConnected)
      (document.querySelector(".eden-boot[open]") || document.body).append(
        dock,
      );
    paint();
    welcome();
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", attach, { once: true });
  else attach();
  const gesture = (e) => {
    if (
      !e.isTrusted ||
      !prefs.enabled ||
      (e.type === "keydown" && !["Enter", " "].includes(e.key))
    )
      return;
    unlock();
    if (!seen() && !speaking && !welcomePending) welcome();
  };
  document.addEventListener("pointerdown", gesture, { capture: true });
  document.addEventListener("keydown", gesture, { capture: true });
  document.addEventListener(
    "click",
    (e) => {
      const target = e.target.closest?.('button,a[href],summary,[role="tab"]');
      if (
        !e.isTrusted ||
        !target ||
        target.closest(".eden-audio-dock") ||
        target.disabled ||
        target.getAttribute("aria-disabled") === "true"
      )
        return;
      tone(
        target.matches('a,[data-view],[data-tab],[role="tab"]')
          ? "navigate"
          : "tap",
      );
      if (target.hasAttribute("data-eden-greet")) {
        if (prefs.enabled && prefs.voice && prefs.volume) {
          unlock();
          stopVoice();
          welcome({ force: true });
        } else {
          dock.open = true;
          $(
            !prefs.enabled
              ? ".ea-enable"
              : !prefs.voice
                ? ".ea-voice"
                : ".ea-volume",
          ).focus();
          announce(
            !prefs.enabled
              ? "Enable sound to hear Eden."
              : !prefs.voice
                ? "Turn on Spoken welcome to hear Eden."
                : "Turn up the volume to hear Eden.",
          );
        }
      }
    },
    { capture: true },
  );
  window.addEventListener("bot-intro-start", () => {
    const dialog = document.querySelector(".eden-boot[open]");
    if (dialog) dialog.append(dock);
    tone("boot");
    welcome();
  });
  window.addEventListener("bot-intro-end", () => {
    document.body.append(dock);
  });
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) {
      prefs = clean(read());
      if (!prefs.enabled || !prefs.voice || !prefs.volume) stop();
      paint();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  });
  window.addEventListener("pagehide", stop);
  window.addEventListener("pageshow", () => {
    if (prefs.enabled) welcome();
  });
  window.EdenAudio = {
    tone,
    welcome,
    stop,
    get settings() {
      return { ...prefs, speaking };
    },
  };
})();
