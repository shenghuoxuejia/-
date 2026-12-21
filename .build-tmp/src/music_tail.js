  // ============================================================
  //  Offline rendering (used for analysis / tests — the live page
  //  synthesises in real time with a small look-ahead scheduler;
  //  nothing has to be rendered before the first click)
  // ============================================================
  function getOAC() {
    const OAC = (typeof window !== 'undefined') && (window.OfflineAudioContext || window.webkitOfflineAudioContext);
    if (!OAC) throw new Error('OfflineAudioContext is not available');
    return OAC;
  }

  async function renderOffline(seconds = 20, sampleRate = 44100, options = {}) {
    const OAC = getOAC(), sr = sampleRate;
    const total = Math.max(1, Math.ceil(seconds * sr));
    const o = new OAC(2, total, sr);
    const rt = makeRuntime(o, { offline: true, destination: o.destination, volume: options.volume == null ? .78 : options.volume, seed: options.seed, gains: options.gains });
    let t = 0, guard = 0;
    while (t < seconds && guard++ < 8) { rt.scheduleCycle(t); t += DURATION; }
    return await o.startRendering();
  }

  // ------------------------------------------------------------
  //  Flat, chronological event list; every cycle replays the same
  //  score. Consecutive bow notes know their predecessor so legato
  //  portamento survives across the schedule boundaries.
  // ------------------------------------------------------------
  const KIND_ORDER = { pad: 0, bass: 1, harp: 2, bow: 3, flute: 4 };
  const JITTER = { pad: .03, bass: .012, harp: .020, bow: .024, flute: .028 };
  const EVENTS = (() => {
    const all = [];
    const add = (kind, arr) => { for (const ev of arr) all.push({ kind, beat: ev.beat, ev, legMidi: null }); };
    add('pad', SCORE.pads); add('bass', SCORE.basses); add('harp', SCORE.harps);
    let prev = null;
    for (const ev of SCORE.bows) {
      const gap = prev ? ev.beat - (prev.beat + prev.durBeats) : 99;
      const leg = prev && gap < .16 && gap > -.3;
      all.push({ kind: 'bow', beat: ev.beat, ev, legMidi: leg ? prev.midi : null });
      prev = ev;
    }
    add('flute', SCORE.flutes);
    all.sort((a, b) => a.beat - b.beat || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
    return all;
  })();

  // ============================================================
  //  Real-time engine — clean pure-tone synthesis, scheduled a few
  //  seconds ahead on the fly. No noise sources, no samples, no
  //  compressor, no offline render wait.
  // ============================================================
  function create(options = {}) {
    const AC = (typeof window !== 'undefined') && (window.AudioContext || window.webkitAudioContext);
    if (!AC) throw new Error('Web Audio API is not available in this browser');
    const ctx = options.context || new AC({ latencyHint: 'playback' });
    const LOOKAHEAD = 5.5, TICK = .35;
    let volume = clamp(options.volume == null ? .78 : options.volume, 0, 1);
    const rt = makeRuntime(ctx, { volume, seed: options.seed, gains: options.gains });
    let playing = false, starting = null, token = 0, everStarted = false, interval = 0, pauseTimer = 0, pausePending = false;
    let baseTime = 0, cursor = 0, cyclesCompleted = 0, cyclesStarted = 0;
    let js = (((options.seed == null ? 20261221 : options.seed) ^ 0x51a7e5) >>> 0) || 1;
    function jr() { js ^= js << 13; js >>>= 0; js ^= js >>> 17; js ^= js << 5; js >>>= 0; return js / 4294967296; }

    function tick() {
      if (!playing || ctx.state !== 'running' || !EVENTS.length) return;
      const now = ctx.currentTime;
      if (baseTime + EVENTS[cursor].beat * BEAT < now - .3) {
        // timers were throttled (hidden tab etc.): continue gracefully from the next unscheduled note
        baseTime = now + .16 - EVENTS[cursor].beat * BEAT;
        cyclesStarted = cyclesCompleted + 1;
      }
      const horizon = now + LOOKAHEAD;
      let guard = 0;
      while (guard++ < 400) {
        const it = EVENTS[cursor];
        const nominal = baseTime + it.beat * BEAT;
        if (nominal >= horizon) break;
        let jt = (jr() - .5) * JITTER[it.kind];
        if (it.kind === 'pad') jt = Math.min(0, jt);
        const t = Math.max(now + .004, nominal + jt);
        rt.playEvent(it.kind, t, it.ev, it.legMidi);
        cursor++;
        if (cursor >= EVENTS.length) { cursor = 0; baseTime += DURATION; cyclesCompleted++; }
      }
      rt.prune(now - .8);
    }

    async function start() {
      if (starting) return starting;
      if (playing && ctx.state === 'running') return true;
      const my = ++token;
      starting = (async () => {
        try { if (ctx.state !== 'running') await ctx.resume(); } catch (_) {}
        if (my !== token) return false;
        if (ctx.state !== 'running') return false;
        clearTimeout(pauseTimer);
        rt.stopAllSources(); rt.prune(Infinity);
        pausePending = false;
        const now = ctx.currentTime;
        baseTime = now + .17; cursor = 0; cyclesCompleted = 0; cyclesStarted = 1;
        const fadeIn = everStarted ? .9 : 1.85;
        playing = true; everStarted = true;
        rt.setMaster(1, now, fadeIn, false);
        tick();
        if (interval) clearInterval(interval);
        interval = setInterval(tick, TICK * 1000);
        return true;
      })();
      try { return await starting; } finally { if (my === token) starting = null; }
    }

    function stop() {
      token++; starting = null;
      if (interval) { clearInterval(interval); interval = 0; }
      if (!playing) return;
      playing = false; pausePending = true;
      const now = ctx.currentTime;
      rt.setMaster(0, now, .28, true);
      clearTimeout(pauseTimer);
      pauseTimer = setTimeout(() => {
        if (playing) return;
        rt.stopAllSources(); rt.prune(Infinity);
        pausePending = false;
        if (ctx.state === 'running') { try { const p = ctx.suspend(); if (p && p.catch) p.catch(() => {}); } catch (_) {} }
      }, 420);
    }

    function setVolume(v) { volume = clamp(v, 0, 1); rt.setVolume(volume); }

    function getLevel() {
      if (!playing) return { rms: 0, peak: 0 };
      const arr = new Float32Array(rt.analyser.fftSize); rt.analyser.getFloatTimeDomainData(arr);
      let sum = 0, peak = 0;
      for (let i = 0; i < arr.length; i++) { const x = arr[i]; sum += x * x; if (Math.abs(x) > peak) peak = Math.abs(x); }
      return { rms: Math.sqrt(sum / arr.length), peak };
    }

    function getPosition() {
      if (!playing) return 0;
      return (((ctx.currentTime - baseTime) % DURATION) + DURATION) % DURATION;
    }

    function getState() {
      const pos = getPosition(), snap = rt.snapshot();
      return {
        playing, contextState: ctx.state, sampleRate: ctx.sampleRate, time: ctx.currentTime, volume,
        loopDuration: DURATION, totalBeats: TOTAL_BEATS, bars: BARS, bpm: 60 / BEAT, position: pos,
        level: getLevel(),
        runtime: {
          live: snap.live, wind: false, ksCount: 0, noiseFree: true, volume, ctxState: ctx.state, currentTime: ctx.currentTime,
          lookahead: LOOKAHEAD, tick: TICK, events: EVENTS.length, scheduled: cyclesCompleted * EVENTS.length + cursor,
          cyclesStarted, cyclesCompleted, renderMs: 0, bufferSeconds: 0, rendered: false,
        },
      };
    }

    const runtimeView = {
      get live() { return rt.snapshot().live; },
      get wind() { return false; },
      get ksCount() { return 0; },
      get noiseFree() { return true; },
      get volume() { return volume; },
      get ctxState() { return ctx.state; },
      get currentTime() { return ctx.currentTime; },
      get lookahead() { return LOOKAHEAD; },
      get tick() { return TICK; },
      get scheduled() { return cyclesCompleted * EVENTS.length + cursor; },
      get cyclesCompleted() { return cyclesCompleted; },
      get cyclesStarted() { return cyclesStarted; },
    };
    return { start, stop, setVolume, getState, ctx, runtime: runtimeView, score: SCORE };
  }

  return { BEAT, BARS, TOTAL_BEATS, DURATION, SECTIONS, CHORDS, SCORE, EVENTS, create, renderOffline };
})();
