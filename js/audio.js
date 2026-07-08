/* 音频模块：WebAudio 程序化生成音效与背景音乐（原创旋律，无外部素材） */
(() => {
  'use strict';

  let ac = null, master = null, musicGain = null;
  let muted = false;
  let musicOn = false, seqTimer = null, nextNoteTime = 0, seqPos = 0;

  const TEMPO = 164;
  const EIGHTH = 60 / TEMPO / 2;

  // 8 小节旋律（八分音符，0 = 休止），C 大调原创小曲
  const MELODY = [
    72, 0, 76, 0, 79, 0, 76, 0,
    69, 0, 72, 0, 76, 0, 72, 0,
    65, 0, 69, 0, 72, 0, 69, 0,
    67, 0, 71, 0, 74, 0, 71, 0,
    72, 72, 0, 76, 79, 79, 0, 81,
    79, 77, 76, 74, 76, 0, 72, 0,
    74, 0, 77, 0, 81, 79, 77, 76,
    76, 74, 72, 0, 67, 0, 72, 0,
  ];
  // 低音（四分音符）
  const BASS = [
    48, 43, 48, 43,
    45, 40, 45, 40,
    41, 36, 41, 36,
    43, 38, 43, 38,
    48, 43, 48, 43,
    48, 43, 45, 47,
    50, 45, 41, 43,
    48, 43, 36, 48,
  ];

  function ensure() {
    if (!ac) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ac = new AC();
        master = ac.createGain();
        master.gain.value = muted ? 0 : 1;
        master.connect(ac.destination);
        musicGain = ac.createGain();
        musicGain.gain.value = 0.5;
        musicGain.connect(master);
      } catch (e) { ac = null; }
    }
    if (ac && ac.state === 'suspended') ac.resume();
  }

  const f = m => 440 * Math.pow(2, (m - 69) / 12);

  function tone(freq, dur, opt = {}) {
    if (!ac || muted) return;
    const { type = 'square', vol = 0.22, at = 0, slide = 0, dest = master } = opt;
    try {
      const t0 = ac.currentTime + at;
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t0);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, slide), t0 + dur);
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      o.connect(g); g.connect(dest);
      o.start(t0); o.stop(t0 + dur + 0.03);
    } catch (e) { /* 忽略音频错误 */ }
  }

  function noise(dur = 0.15, vol = 0.25, at = 0) {
    if (!ac || muted) return;
    try {
      const n = Math.floor(ac.sampleRate * dur);
      const buf = ac.createBuffer(1, n, ac.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      const s = ac.createBufferSource(); s.buffer = buf;
      const g = ac.createGain();
      const t0 = ac.currentTime + at;
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      s.connect(g); g.connect(master);
      s.start(t0);
    } catch (e) { /* 忽略 */ }
  }

  function arp(notes, step, dur, vol, type) {
    notes.forEach((m, i) => tone(f(m), dur, { at: i * step, vol, type }));
  }

  const sfx = {
    jump()   { tone(260, 0.16, { slide: 620, vol: 0.18 }); },
    coin()   { tone(f(83), 0.06, { vol: 0.18 }); tone(f(88), 0.16, { at: 0.06, vol: 0.18 }); },
    stomp()  { noise(0.08, 0.25); tone(200, 0.1, { slide: 70, vol: 0.16 }); },
    bump()   { tone(95, 0.08, { type: 'triangle', vol: 0.3 }); },
    brick()  { noise(0.2, 0.28); tone(160, 0.12, { slide: 60, vol: 0.12 }); },
    sprout() { arp([60, 64, 67, 72], 0.05, 0.08, 0.16); },
    power()  { arp([60, 64, 67, 72, 76, 79, 84], 0.055, 0.08, 0.18); },
    shrink() { arp([79, 74, 69, 64], 0.07, 0.1, 0.18); },
    die()    { arp([76, 71, 67, 60, 55, 48], 0.1, 0.15, 0.2, 'triangle'); },
    oneup()  { arp([76, 79, 84, 88], 0.07, 0.1, 0.18); },
    flag()   { arp([67, 72, 76, 79, 84, 88], 0.08, 0.12, 0.18); },
    win()    { arp([72, 76, 79, 84, 79, 84, 88, 96], 0.11, 0.16, 0.2); },
    pause()  { tone(f(84), 0.06, { vol: 0.14 }); tone(f(72), 0.06, { at: 0.08, vol: 0.14 }); },
  };

  function schedule() {
    if (!ac || !musicOn) return;
    while (nextNoteTime < ac.currentTime + 0.3) {
      const i = seqPos % MELODY.length;
      const at = Math.max(0, nextNoteTime - ac.currentTime);
      const m = MELODY[i];
      if (m && !muted) tone(f(m), EIGHTH * 0.9, { at, vol: 0.11, dest: musicGain });
      if (i % 2 === 0) {
        const b = BASS[(i / 2) % BASS.length];
        if (b && !muted) tone(f(b), EIGHTH * 1.7, { at, vol: 0.2, type: 'triangle', dest: musicGain });
      }
      nextNoteTime += EIGHTH;
      seqPos++;
    }
  }

  window.GameAudio = {
    ensure,
    play(name) { ensure(); if (sfx[name]) sfx[name](); },
    startMusic() {
      ensure();
      if (!ac || musicOn) return;
      musicOn = true;
      seqPos = 0;
      nextNoteTime = ac.currentTime + 0.06;
      seqTimer = setInterval(schedule, 90);
    },
    stopMusic() {
      musicOn = false;
      if (seqTimer) { clearInterval(seqTimer); seqTimer = null; }
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 1;
      return muted;
    },
    get muted() { return muted; },
  };
})();
