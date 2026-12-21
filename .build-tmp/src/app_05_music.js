// ============================================================
//  05 · 《莲园牧歌》 — a self-contained pastoral score,
//  synthesised live from pure tones (no noise sources, no samples, no compressor)
// ============================================================
const PastoralMusic = (() => {
  'use strict';
  const BEAT = 60 / 64;                 // 64 BPM — slow, unhurried
  const BEATS_PER_BAR = 4;
  const BARS = 34;                      // 2 intro + A(8) + A'(8) + B(8) + A''(8)
  const TOTAL_BEATS = BARS * BEATS_PER_BAR;
  const DURATION = TOTAL_BEATS * BEAT;  // 127.5 s
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function rng32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // --- voicings (MIDI): bass root, warm pad, ascending harp ---
  const CHORDS = {
    'Gadd9': { bass: 43, pad: [55, 62, 67, 69], harp: [43, 50, 55, 62, 67, 71, 74, 79] },
    'D/F#':  { bass: 42, pad: [54, 57, 62, 69], harp: [42, 50, 57, 62, 66, 69, 74, 78] },
    'Em7':   { bass: 40, pad: [52, 59, 62, 67], harp: [40, 47, 52, 59, 62, 67, 71, 74] },
    'Cmaj7': { bass: 48, pad: [48, 55, 59, 64], harp: [48, 55, 59, 64, 67, 71, 74, 79] },
    'G/B':   { bass: 47, pad: [55, 59, 62, 67], harp: [47, 50, 55, 59, 62, 67, 71, 74] },
    'Cadd9': { bass: 48, pad: [48, 55, 62, 64], harp: [48, 55, 62, 64, 67, 74, 76, 79] },
    'Dsus4': { bass: 38, pad: [50, 57, 62, 67], harp: [38, 45, 50, 57, 62, 67, 69, 74] },
    'D':     { bass: 38, pad: [50, 57, 62, 66], harp: [38, 45, 50, 57, 62, 66, 69, 74] },
    'Em':    { bass: 40, pad: [52, 59, 64, 67], harp: [40, 47, 52, 59, 64, 67, 71, 76] },
    'Am7':   { bass: 45, pad: [57, 64, 67, 72], harp: [45, 52, 57, 60, 64, 67, 72, 76] },
  };
  const A_PROG = ['Gadd9', 'D/F#', 'Em7', 'Cmaj7', 'G/B', 'Cadd9', ['Dsus4', 'D'], 'Gadd9'];
  const B_PROG = ['Em', 'Cmaj7', 'G/B', ['Dsus4', 'D'], 'Em', 'Cadd9', 'Am7', ['Dsus4', 'D']];
  const PROG = ['Gadd9', 'Gadd9', ...A_PROG, ...A_PROG, ...B_PROG, ...A_PROG];
  const SECTIONS = [
    { id: 'intro', bar: 0, bars: 2, cn: '序 · 风起草低' },
    { id: 'A', bar: 2, bars: 8, cn: '一 · 牧笛初响' },
    { id: 'A2', bar: 10, bars: 8, cn: '二 · 云过原野' },
    { id: 'B', bar: 18, bars: 8, cn: '三 · 柳岸悠然' },
    { id: 'A3', bar: 26, bars: 8, cn: '四 · 归笛' },
  ];

  // --- the singing line (beat offset in phrase, MIDI, duration in beats) ---
  const PHRASE_A = [
    [0, 71, 1.5], [1.5, 74, .5], [2, 76, 1], [3, 74, 1],
    [4, 69, 1], [5, 71, .5], [5.5, 74, .5], [6, 74, 1.8],
    [8, 76, 1.5], [9.5, 79, .5], [10, 76, 1], [11, 74, 1],
    [12, 71, 1.5], [13.5, 69, .5], [14, 67, 2],
    [16, 71, 1], [17, 74, 1], [18, 76, .5], [18.5, 74, .5], [19, 71, 1],
    [20, 69, 1.5], [21.5, 71, .5], [22, 74, 2],
    [24, 76, 1], [25, 74, .5], [25.5, 71, .5], [26, 69, 1], [27, 71, 1],
    [28, 67, 3],
  ];
  const PHRASE_A2 = [
    ...PHRASE_A.slice(0, -1),
    [28, 67, 1], [29, 69, .5], [29.5, 71, .5], [30, 74, 1.8],
  ];
  const PHRASE_A3 = [
    ...PHRASE_A.slice(0, -1),
    [28, 67, 1.25], [29.25, 69, .25], [29.5, 71, .5], [30, 69, .5], [30.5, 67, 1.5],
  ];
  const PHRASE_B = [
    [0, 71, 2], [2, 76, 1], [3, 79, 1],
    [4, 76, 1.5], [5.5, 74, .5], [6, 71, 2],
    [8, 74, 1], [9, 76, 1], [10, 74, .5], [10.5, 71, .5], [11, 69, 1],
    [12, 71, 1], [13, 69, 1], [14, 74, 2],
    [16, 79, 2], [18, 76, 1], [19, 74, 1],
    [20, 76, 1.5], [21.5, 74, .5], [22, 71, 1], [23, 69, 1],
    [24, 67, 1], [25, 69, 1], [26, 71, 1], [27, 74, 1],
    [28, 76, 1], [29, 74, 1], [30, 69, 1.9],
  ];
  const FLUTE_PICKUP = [[5.5, 74, .5], [6, 76, 1], [7, 74, .5], [7.5, 71, .5]];
  const FLUTE_ECHO = [[31, 74, .35], [31.38, 71, .55]];

  function buildScore() {
    const rng = rng32(0x51a7e5);
    const R = (a, b) => a + (b - a) * rng();
    const SC = { pads: [], basses: [], harps: [], bows: [], flutes: [] };
    const secOf = (bar) => bar < 2 ? 0 : bar < 10 ? 1 : bar < 18 ? 2 : bar < 26 ? 3 : 4;
    const padLv = [.72, .82, .89, .95, .91];
    const bassLv = [.72, .82, .88, .94, .90];
    const harpLv = [.86, .90, .95, 1.0, .96];
    const accentAt = (b) => {
      const m = ((b % 4) + 4) % 4;
      return m < .01 ? 1.0 : Math.abs(m - 2) < .01 ? .94 : .86;
    };
    for (let bar = 0; bar < BARS; bar++) {
      const sec = secOf(bar), prog = PROG[bar], barBeat = bar * 4;
      const segs = (Array.isArray(prog) ? prog : [prog]).map((name, i, arr) => ({
        name, beat: barBeat + i * (4 / arr.length), dur: 4 / arr.length,
      }));
      for (const sg of segs) {
        SC.pads.push({ beat: sg.beat, durBeats: sg.dur, notes: CHORDS[sg.name].pad, level: padLv[sec] * (sg.dur < 3 ? .92 : 1), short: sg.dur < 3 });
        SC.basses.push({ beat: sg.beat, durBeats: sg.dur, midi: CHORDS[sg.name].bass, level: bassLv[sec] * (sg.dur < 3 ? .93 : 1) });
      }
      const chordAtSlot = (slot) => {
        if (!Array.isArray(prog)) return CHORDS[prog];
        return CHORDS[slot < 4 ? prog[0] : prog[1]];
      };
      // ---- harp / guzheng-like plucks ----
      if (sec === 0) {
        const ev = bar === 0
          ? [[0, 0, .80], [1.5, 2, .58], [2.5, 4, .60], [3.5, 5, .52]]
          : [[0, 0, .80], [1, 1, .55], [2, 3, .60], [2.5, 4, .55], [3, 5, .62], [3.5, 4, .48]];
        for (const [slot, idx, v] of ev) SC.harps.push({ beat: barBeat + slot, midi: CHORDS[prog].harp[idx], vel: v * harpLv[sec], pan: idx % 2 ? .24 : -.22 });
      } else if (bar === 33) {
        const idxs = [0, 1, 2, 3, 4, 5, 6, 5], vs = [.82, .58, .56, .60, .62, .64, .60, .46];
        for (let s = 0; s < 8; s++) SC.harps.push({ beat: barBeat + s * .5, midi: chordAtSlot(s).harp[idxs[s]], vel: vs[s] * harpLv[sec], pan: idxs[s] % 2 ? .26 : -.22 });
      } else if (bar === 9 || bar === 17) {
        const idxs = [0, 2, 4, 5], slots = [0, 1, 2, 3], vs = [.82, .56, .62, .58];
        for (let k = 0; k < 4; k++) SC.harps.push({ beat: barBeat + slots[k], midi: chordAtSlot(slots[k]).harp[idxs[k]], vel: vs[k] * harpLv[sec], pan: k % 2 ? .24 : -.22 });
      } else {
        const pats = {
          1: { idx: [0, 2, 3, 4, 5, 4, 3, 2], vel: [.80, .50, .52, .56, .64, .48, .44, .40] },
          2: { idx: [0, 1, 2, 3, 4, 5, 4, 3], vel: [.80, .50, .52, .55, .58, .64, .50, .44] },
          3: { idx: [0, 2, 3, 4, 5, 4, 3, 2], vel: [.82, .52, .55, .58, .66, .50, .46, .42] },
          4: { idx: [0, 1, 2, 3, 4, 5, 4, 3], vel: [.82, .52, .54, .56, .60, .66, .52, .46] },
        }[sec];
        for (let s = 0; s < 8; s++) {
          const idx = pats.idx[s];
          SC.harps.push({ beat: barBeat + s * .5, midi: chordAtSlot(s).harp[idx], vel: pats.vel[s] * harpLv[sec] * R(.96, 1.04), pan: clamp((idx % 2 ? .23 : -.20) + R(-.06, .06), -1, 1) });
        }
      }
    }
    // ---- melodic phrases ----
    const addPhrase = (sec, startBar, phrase, level, fluteRule) => {
      const baseBeat = startBar * 4;
      let gi = 0;
      for (const [lb, midi, d] of phrase) {
        const abs = baseBeat + lb;
        const vel = level * accentAt(lb) * R(.97, 1.03);
        SC.bows.push({ beat: abs, durBeats: d, midi, vel, phraseBeat: lb, sec });
        if (fluteRule && fluteRule(lb, d)) {
          SC.flutes.push({ beat: abs, durBeats: d, midi, vel: vel * fluteRule.gain, grace: (d >= 1 && (gi % 3 !== 1)) });
          gi++;
        }
      }
      if (fluteRule && fluteRule.extra) {
        for (const [lb, midi, d] of fluteRule.extra) {
          SC.flutes.push({ beat: baseBeat + lb, durBeats: d, midi, vel: level * .60 * accentAt(lb), grace: false });
        }
      }
    };
    // intro: solo bamboo flute call across the open field
    for (const [beat, midi, d] of FLUTE_PICKUP) SC.flutes.push({ beat, durBeats: d, midi, vel: .82 * accentAt(beat) * R(.97, 1.03), grace: d >= 1 });
    const aRule = (lb) => lb >= 16;
    aRule.gain = .82; aRule.extra = FLUTE_ECHO;
    const a2Rule = () => true; a2Rule.gain = .91;
    const bRule = () => true; bRule.gain = .97;
    const a3Rule = () => true; a3Rule.gain = .95;
    addPhrase(1, 2, PHRASE_A, .86, aRule);
    addPhrase(2, 10, PHRASE_A2, .94, a2Rule);
    addPhrase(3, 18, PHRASE_B, 1.0, bRule);
    addPhrase(4, 26, PHRASE_A3, .93, a3Rule);
    for (const k of ['pads', 'basses', 'harps', 'bows', 'flutes']) SC[k].sort((a, b) => a.beat - b.beat);
    return SC;
  }
  const SCORE = buildScore();
  SCORE.sections = SECTIONS; SCORE.totalBeats = TOTAL_BEATS; SCORE.bars = BARS; SCORE.durationSec = DURATION;

  // ============================================================
  //  Runtime graph builder — clean, noise-free synthesis
  //  (works on AudioContext & OfflineAudioContext)
  // ============================================================
  function makeRuntime(ctx, options = {}) {
    const sr = ctx.sampleRate;
    const offline = !!options.offline;
    const gains = Object.assign({ pad: 1, harp: 1, bass: 1, bow: 1, flute: 1, wet: 1 }, options.gains || {});
    let volume = clamp(options.volume == null ? .78 : options.volume, 0, 1);
    const rnd = rng32(options.seed || 0x2468ace);

    // ---- master chain: instruments → gentle tone shaping → fade → volume → speakers ----
    const fade = ctx.createGain(); fade.gain.value = offline ? 1 : 0;
    const masterTone = ctx.createBiquadFilter(); masterTone.type = 'lowpass';
    masterTone.frequency.value = Math.min(8600, sr * .34); masterTone.Q.value = .3;
    const outGain = ctx.createGain(); outGain.gain.value = volume;
    fade.connect(masterTone); masterTone.connect(outGain);
    outGain.connect(options.destination || ctx.destination);
    const analyser = ctx.createAnalyser(); analyser.fftSize = 2048; analyser.smoothingTimeConstant = .8;
    outGain.connect(analyser);

    const dry = ctx.createGain(); dry.gain.value = 1; dry.connect(fade);
    const revIn = ctx.createGain(); revIn.gain.value = 1;

    // ---- reverb built purely from damped delay lines (no noise convolution) ----
    const revOut = ctx.createGain(); revOut.gain.value = .86; revOut.connect(fade);
    {
      const rp = ctx.createBiquadFilter(); rp.type = 'highpass'; rp.frequency.value = 190; rp.Q.value = .45;
      const rl = ctx.createBiquadFilter(); rl.type = 'lowpass'; rl.frequency.value = 4200; rl.Q.value = .35;
      const pre = ctx.createDelay(.12); pre.delayTime.value = .028;
      revIn.connect(rp); rp.connect(rl); rl.connect(pre);
      const combs = [
        [.0311, .82, 2400, -.80], [.0437, .80, 2150, -.42], [.0569, .78, 1900, .30], [.0701, .76, 1650, .72],
        [.0337, .82, 2300, .80], [.0461, .80, 2100, .42], [.0533, .78, 1850, -.30], [.0743, .76, 1600, -.72],
      ];
      for (const [d, fb, damp, pan] of combs) {
        const dl = ctx.createDelay(.2); dl.delayTime.value = d;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = damp; lp.Q.value = .35;
        const fg = ctx.createGain(); fg.gain.value = fb;
        pre.connect(dl); dl.connect(lp); lp.connect(fg); fg.connect(dl);
        const og = ctx.createGain(); og.gain.value = .23; lp.connect(og);
        const sp = ctx.createStereoPanner(); sp.pan.value = pan; og.connect(sp); sp.connect(revOut);
      }
    }

    // ---- a soft valley echo for the flute ----
    const echoIn = ctx.createGain(); echoIn.gain.value = 1;
    const echoDelay = ctx.createDelay(1.0); echoDelay.delayTime.value = BEAT * .5;
    const echoLp = ctx.createBiquadFilter(); echoLp.type = 'lowpass'; echoLp.frequency.value = 1750; echoLp.Q.value = .4;
    const echoFb = ctx.createGain(); echoFb.gain.value = .25;
    echoIn.connect(echoDelay); echoDelay.connect(echoLp); echoLp.connect(echoFb); echoFb.connect(echoDelay);
    const echoOut = ctx.createGain(); echoOut.gain.value = .34; echoLp.connect(echoOut); echoOut.connect(fade);

    // ---- band-limited sine-series waves: mellow, never buzzy ----
    const waveCache = {};
    function makeWave(amps) {
      const key = amps.join(',');
      if (waveCache[key]) return waveCache[key];
      const real = new Float32Array(amps.length + 1), imag = new Float32Array(amps.length + 1);
      for (let i = 0; i < amps.length; i++) imag[i + 1] = amps[i];
      const w = ctx.createPeriodicWave(real, imag, { disableNormalization: false });
      waveCache[key] = w; return w;
    }
    const W_PAD = makeWave([1, .42, .2, .1, .05, .024, .012]);
    const W_BOW = makeWave([1, .5, .3, .18, .11, .065, .038, .022, .012]);
    const W_FLUTE = makeWave([1, .15, .07, .026, .01]);
    const W_HARP = makeWave([1, .5, .34, .23, .155, .105, .07, .047, .031, .02, .012, .008]);

    const live = [];
    function track(node, end) { live.push({ n: node, end }); return node; }
    function prune(before) { for (let i = live.length - 1; i >= 0; i--) if (live[i].end < before) live.splice(i, 1); }
    function stopAllSources() { for (const it of live) { try { it.n.stop(); } catch (_) {} } live.length = 0; }

    // route a node to the dry bus + reverb send (+ optional echo send), with stereo position
    function connectPan(node, pan = 0, wet = .3, dryAmt = 1, echoAmt = 0) {
      const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); node.connect(p);
      if (dryAmt > 0) { const g = ctx.createGain(); g.gain.value = dryAmt; p.connect(g); g.connect(dry); }
      if (wet > 0 && gains.wet > 0) { const g = ctx.createGain(); g.gain.value = wet * gains.wet; p.connect(g); g.connect(revIn); }
      if (echoAmt > 0 && gains.wet > 0) { const g = ctx.createGain(); g.gain.value = echoAmt * gains.wet; p.connect(g); g.connect(echoIn); }
      return p;
    }

    // warm chord bed: soft odd/even series, slow attack, very little high end
    function playPad(t, ev) {
      const dur = ev.durBeats * BEAT, notes = ev.notes;
      const atk = ev.short ? .62 : 1.05, rel = ev.short ? 1.15 : 1.7;
      const grp = ctx.createGain(), base = .94 * ev.level * gains.pad;
      grp.gain.setValueAtTime(0, t); grp.gain.linearRampToValueAtTime(base, t + atk);
      const hold = Math.max(t + atk, t + dur - .05);
      grp.gain.setValueAtTime(base, hold); grp.gain.setTargetAtTime(0, hold, rel / 3.4);
      const stopAt = hold + rel + .55;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 110; hp.Q.value = .4;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = .45;
      lp.frequency.setValueAtTime(620, t);
      lp.frequency.linearRampToValueAtTime(1040, t + Math.min(1.6, dur * .7));
      lp.frequency.linearRampToValueAtTime(840, t + dur);
      hp.connect(lp); lp.connect(grp); connectPan(grp, 0, .46, 1);
      notes.forEach((m, i) => {
        const f = mtof(m), voice = ctx.createGain(); voice.gain.value = .085; voice.connect(hp);
        for (const [det, w] of [[-4.2 + i * .5, .55], [4.0 - i * .4, .45]]) {
          const o = ctx.createOscillator(); o.setPeriodicWave(W_PAD); o.frequency.value = f; o.detune.value = det + (rnd() - .5) * 1.4;
          const og = ctx.createGain(); og.gain.value = w; o.connect(og); og.connect(voice); o.start(t); o.stop(stopAt); track(o, stopAt);
        }
      });
    }

    function playBass(t, ev) {
      const dur = ev.durBeats * BEAT, f = mtof(ev.midi);
      const grp = ctx.createGain(), peak = .118 * ev.level * gains.bass;
      grp.gain.setValueAtTime(0, t); grp.gain.linearRampToValueAtTime(peak, t + .24);
      const hold = t + Math.max(.3, dur - .2); grp.gain.setValueAtTime(peak, hold); grp.gain.setTargetAtTime(0, hold, .28);
      const stopAt = hold + 1.35;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 290; lp.Q.value = .4;
      const specs = [['sine', 1, .9], ['triangle', 1, .22], ['sine', 2, .045]];
      for (const [type, ratio, w] of specs) {
        const o = ctx.createOscillator(); o.type = type; o.frequency.value = f * ratio;
        const og = ctx.createGain(); og.gain.value = w; o.connect(og); og.connect(lp); o.start(t); o.stop(stopAt); track(o, stopAt);
      }
      lp.connect(grp); connectPan(grp, 0, .14, 1);
    }

    // plucked silk string — a pure periodic wave whose brightness blooms then settles
    function playHarp(t, ev) {
      const f = mtof(ev.midi), dur = 3.3;
      const peak = .265 * ev.vel * gains.harp * (ev.midi < 48 ? .80 : ev.midi < 56 ? .92 : 1);
      const grp = ctx.createGain(), stopAt = t + dur + .35;
      grp.gain.setValueAtTime(0, t); grp.gain.linearRampToValueAtTime(peak, t + .008);
      grp.gain.setTargetAtTime(peak * .30, t + .015, .20);
      grp.gain.setTargetAtTime(0, t + .38, ev.midi < 52 ? .95 : ev.midi < 66 ? .74 : .58);
      grp.gain.setTargetAtTime(0, stopAt - .34, .065);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = .55;
      const c0 = 760 + 1350 * ev.vel + Math.min(620, f * .42);
      lp.frequency.setValueAtTime(c0, t);
      lp.frequency.exponentialRampToValueAtTime(Math.max(430, 390 + ev.vel * 260), t + .44);
      for (const [w, det] of [[.76, 0], [.28, 3.4]]) {
        const o = ctx.createOscillator(); o.setPeriodicWave(W_HARP); o.frequency.value = f; o.detune.value = det;
        const og = ctx.createGain(); og.gain.value = w; o.connect(og); og.connect(lp); o.start(t); o.stop(stopAt); track(o, stopAt);
      }
      lp.connect(grp); connectPan(grp, ev.pan, .44, 1);
    }

    // bowed, horse-head-fiddle-like lead: mellow harmonic series, gentle portamento & vibrato
    function playBow(t, dur, ev, prevMidi) {
      const f = mtof(ev.midi), atk = .13, rel = .36;
      const startF = prevMidi ? mtof(prevMidi) : f * .994, glideT = prevMidi ? .10 : .07;
      const grp = ctx.createGain(), peak = .27 * ev.vel * gains.bow;
      grp.gain.setValueAtTime(0, t); grp.gain.linearRampToValueAtTime(peak, t + atk);
      const hold = t + Math.max(atk + .06, dur - .05); grp.gain.setValueAtTime(peak, hold); grp.gain.setTargetAtTime(0, hold, rel / 3.1);
      const stopAt = hold + rel + .65;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 140; hp.Q.value = .3;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = .5;
      const c1 = 1150 + 320 * ev.vel + Math.min(280, f * .22);
      lp.frequency.setValueAtTime(950, t);
      lp.frequency.linearRampToValueAtTime(c1, t + .32);
      lp.frequency.linearRampToValueAtTime(Math.max(850, c1 * .82), t + Math.min(Math.max(dur, .5), 1.5));
      hp.connect(lp); lp.connect(grp); connectPan(grp, -.16 + (rnd() - .5) * .05, .52, 1);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 5.0 + (rnd() - .5) * .5;
      const vg = ctx.createGain(); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(5.2, t + .45); vg.gain.setValueAtTime(5.2, hold); vg.gain.linearRampToValueAtTime(0, stopAt);
      lfo.connect(vg); lfo.start(t); lfo.stop(stopAt); track(lfo, stopAt);
      for (const [det, w] of [[-4.5, .56], [4.2, .44]]) {
        const o = ctx.createOscillator(); o.setPeriodicWave(W_BOW);
        o.frequency.setValueAtTime(startF, t); o.frequency.exponentialRampToValueAtTime(f, t + glideT);
        o.detune.value = det + (rnd() - .5) * .8; vg.connect(o.detune);
        const og = ctx.createGain(); og.gain.value = w; o.connect(og); og.connect(hp); o.start(t); o.stop(stopAt); track(o, stopAt);
      }
    }

    // bamboo flute: pure singing tone, soft grace-note bends, vibrato & valley echo — no air noise
    function playFlute(t, dur, ev) {
      const f = mtof(ev.midi + 12), atk = .065, rel = .22;
      const grp = ctx.createGain(), peak = .205 * ev.vel * gains.flute;
      grp.gain.setValueAtTime(0, t); grp.gain.linearRampToValueAtTime(peak, t + atk);
      const hold = t + Math.max(atk + .05, dur - .04); grp.gain.setValueAtTime(peak, hold); grp.gain.setTargetAtTime(0, hold, rel / 3.1);
      const stopAt = hold + rel + .6;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(5200, 2800 + f * .85); lp.Q.value = .35;
      lp.connect(grp); connectPan(grp, .15 + (rnd() - .5) * .06, .58, 1, .46);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 5.0 + (rnd() - .5) * .5;
      const vg = ctx.createGain(); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(6.2, t + .25); vg.gain.setValueAtTime(6.2, hold); vg.gain.linearRampToValueAtTime(0, stopAt);
      lfo.connect(vg); lfo.start(t); lfo.stop(stopAt); track(lfo, stopAt);
      for (const [w, det] of [[.82, 0], [.18, 3.2]]) {
        const o = ctx.createOscillator(); o.setPeriodicWave(W_FLUTE); o.frequency.setValueAtTime(f, t);
        if (w > .5) {
          if (ev.grace && dur > .65) {
            const gf = f * Math.pow(2, 2 / 12);
            o.frequency.setValueAtTime(gf, t); o.frequency.setValueAtTime(gf, t + .05); o.frequency.exponentialRampToValueAtTime(f, t + .105);
          } else {
            o.frequency.setValueAtTime(f * .977, t); o.frequency.exponentialRampToValueAtTime(f, t + .09);
          }
        }
        o.detune.value = det + (rnd() - .5) * 1.0; vg.connect(o.detune);
        const og = ctx.createGain(); og.gain.value = w; o.connect(og); og.connect(lp); o.start(t); o.stop(stopAt); track(o, stopAt);
      }
    }

    // one complete traversal of the score, beginning at `start`
    function scheduleCycle(start) {
      const jitter = (amt) => (rnd() - .5) * amt;
      for (const ev of SCORE.pads) playPad(Math.max(0, start + ev.beat * BEAT + Math.min(0, jitter(.03))), ev);
      for (const ev of SCORE.basses) playBass(Math.max(0, start + ev.beat * BEAT + jitter(.012)), ev);
      for (const ev of SCORE.harps) playHarp(Math.max(0, start + ev.beat * BEAT + jitter(.020)), ev);
      let prev = null;
      for (const ev of SCORE.bows) {
        const t = Math.max(0, start + ev.beat * BEAT + jitter(.024)), dur = ev.durBeats * BEAT;
        const legato = prev && (ev.beat - (prev.beat + prev.durBeats)) < .16 && (ev.beat - (prev.beat + prev.durBeats)) > -.3;
        playBow(t, dur, ev, legato ? prev.midi : null);
        prev = ev;
      }
      for (const ev of SCORE.flutes) {
        const t = Math.max(0, start + ev.beat * BEAT + jitter(.028)), dur = ev.durBeats * BEAT;
        playFlute(t, dur, ev);
      }
    }

    // one event from the flattened score (used by the real-time look-ahead scheduler)
    function playEvent(kind, t, ev, prevMidi) {
      if (kind === 'pad') playPad(t, ev);
      else if (kind === 'bass') playBass(t, ev);
      else if (kind === 'harp') playHarp(t, ev);
      else if (kind === 'bow') playBow(t, ev.durBeats * BEAT, ev, prevMidi || null);
      else if (kind === 'flute') playFlute(t, ev.durBeats * BEAT, ev);
    }

    function setMaster(value, now, time, fromNow = true) {
      const p = fade.gain; const cur = p.value;
      try { p.cancelScheduledValues(now); } catch (_) {}
      if (time <= 0) { p.setValueAtTime(value, now); return; }
      p.setValueAtTime(fromNow ? cur : 0, now); p.linearRampToValueAtTime(value, now + time);
    }
    function setVolume(v) { volume = clamp(v, 0, 1); outGain.gain.setTargetAtTime(volume, ctx.currentTime, .05); }
    function getLevel() {
      const arr = new Float32Array(analyser.fftSize); analyser.getFloatTimeDomainData(arr);
      let sum = 0, peak = 0; for (let i = 0; i < arr.length; i++) { const x = arr[i]; sum += x * x; if (Math.abs(x) > peak) peak = Math.abs(x); }
      return { rms: Math.sqrt(sum / arr.length), peak };
    }
    function snapshot() { return { live: live.length, wind: false, volume, ctxState: ctx.state, currentTime: ctx.currentTime, ksCount: 0, noiseFree: true }; }

    return { fade, outGain, dry, revIn, analyser, echoIn, scheduleCycle, playEvent, stopAllSources, prune, setMaster, setVolume, getLevel, snapshot, get volume() { return volume; } };
  }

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
