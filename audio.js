/* 橘团飞飞 · 声音
 * 全部由 Web Audio 实时合成：没有外部音频文件，离线也能发声。
 */
(function (root) {
  'use strict';

  var NOTE_BASE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  var SEMI = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };

  function noteFreq(name) {
    if (!name || name === '-') return 0;
    var m = /^([A-G]#?)(\d)$/.exec(name);
    if (!m) return 0;
    var midi = 12 * (parseInt(m[2], 10) + 1) + SEMI[m[1]];
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  // 64 个八分音符（约 15 秒）的轻快小调，C 大调五声音阶为主
  var MELODY = [
    'E5', 'G5', 'C6', 'G5', 'E5', 'G5', 'A5', 'G5',
    'F5', 'A5', 'C6', 'A5', 'F5', 'A5', 'G5', 'E5',
    'D5', 'F5', 'A5', 'F5', 'D5', 'F5', 'G5', 'B5',
    'C6', 'B5', 'A5', 'G5', 'E5', 'D5', 'C5', '-',
    'E5', 'G5', 'C6', 'E6', 'D6', 'C6', 'G5', 'E5',
    'F5', 'A5', 'C6', 'F6', 'E6', 'C6', 'A5', 'F5',
    'G5', 'B5', 'D6', 'G6', 'F6', 'D6', 'B5', 'G5',
    'C6', 'G5', 'E5', 'G5', 'C5', '-', 'G5', '-'
  ];
  var BASS = [
    'C3', 'G2', 'A2', 'F2', 'C3', 'G2', 'F2', 'G2',
    'C3', 'F2', 'G2', 'C3', 'A2', 'F2', 'G2', 'G2',
    'C3', 'G2', 'A2', 'F2', 'C3', 'G2', 'F2', 'G2',
    'C3', 'F2', 'A2', 'G2', 'F2', 'G2', 'C3', 'C3'
  ];

  function AudioEngine(enabled) {
    this.enabled = enabled !== false;
    this.ctx = null;
    this.master = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.noiseBuffer = null;
    this.musicOn = false;
    this.nextNoteTime = 0;
    this.step = 0;
    this.stepDur = 60 / 126 / 2; // 126 BPM，八分音符
  }

  AudioEngine.prototype.ensure = function () {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        try { this.ctx.resume().catch(function () {}); } catch (e) {}
      }
      return true;
    }
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return false;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.enabled ? 0.9 : 0;
      this.master.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.95;
      this.sfxGain.connect(this.master);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.44;
      this.musicGain.connect(this.master);

      this.noiseBuffer = this._makeNoiseBuffer();
      if (this.ctx.state === 'suspended') {
        try { this.ctx.resume().catch(function () {}); } catch (e) {}
      }
      return true;
    } catch (e) {
      this.ctx = null;
      return false;
    }
  };

  AudioEngine.prototype._makeNoiseBuffer = function () {
    var length = Math.floor(this.ctx.sampleRate * 0.8);
    var buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    var data = buffer.getChannelData(0);
    var last = 0;
    for (var i = 0; i < length; i++) {
      var white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = white * 0.55 + last * 2.2;
    }
    return buffer;
  };

  AudioEngine.prototype.setEnabled = function (on) {
    this.enabled = !!on;
    if (this.master && this.ctx) {
      try {
        this.master.gain.setTargetAtTime(this.enabled ? 0.9 : 0, this.ctx.currentTime, 0.02);
      } catch (e) {}
    }
    if (!this.enabled) this.musicOn = false;
    if (this.enabled) this.ensure();
  };

  AudioEngine.prototype.setMusic = function (on) {
    if (on) {
      if (!this.enabled) return;
      if (!this.ensure()) return;
      this.musicOn = true;
      this.step = 0;
      this.nextNoteTime = this.ctx.currentTime + 0.08;
    } else {
      this.musicOn = false;
    }
  };

  AudioEngine.prototype.updateMusic = function () {
    if (!this.musicOn || !this.enabled || !this.ctx) return;
    var now = this.ctx.currentTime;
    if (this.nextNoteTime < now - 0.25) this.nextNoteTime = now + 0.04;
    var guard = 0;
    while (this.nextNoteTime < now + 0.13 && guard < 8) {
      this._scheduleStep(this.step, this.nextNoteTime);
      this.step = (this.step + 1) % MELODY.length;
      this.nextNoteTime += this.stepDur;
      guard++;
    }
  };

  AudioEngine.prototype._scheduleStep = function (step, when) {
    var note = MELODY[step];
    if (note && note !== '-') {
      this._tone(noteFreq(note), 0.2, {
        type: 'triangle', vol: 0.085, when: when, channel: 'music', attack: 0.012
      });
      // 很轻的一层高八度，让主旋律更清亮
      this._tone(noteFreq(note) * 2, 0.12, {
        type: 'sine', vol: 0.018, when: when, channel: 'music', attack: 0.008
      });
    }
    if (step % 2 === 0) {
      var bass = BASS[(step / 2) % BASS.length];
      if (bass && bass !== '-') {
        this._tone(noteFreq(bass), 0.42, {
          type: 'sine', vol: 0.135, when: when, channel: 'music', attack: 0.02
        });
      }
    }
    if (step % 2 === 1) {
      this._noise(0.035, {
        vol: 0.018, when: when, channel: 'music', filterType: 'highpass', frequency: 5500
      });
    }
    if (step % 4 === 0) {
      this._noise(0.055, {
        vol: 0.026, when: when, channel: 'music', filterType: 'lowpass', frequency: 720
      });
    }
  };

  AudioEngine.prototype._tone = function (freq, dur, opts) {
    if (!this.ctx) return;
    opts = opts || {};
    var t0 = opts.when != null ? opts.when : this.ctx.currentTime + 0.004;
    var osc = this.ctx.createOscillator();
    var gain = this.ctx.createGain();
    var channel = opts.channel === 'music' ? this.musicGain : this.sfxGain;
    var peak = Math.max(0.0002, opts.vol || 0.1);
    var attack = Math.max(0.003, opts.attack || 0.008);
    osc.type = opts.type || 'sine';
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (opts.slide) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.slide), t0 + dur * (opts.slideAt || 0.85));
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(dur, attack + 0.02));
    osc.connect(gain);
    gain.connect(channel);
    osc.start(t0);
    osc.stop(t0 + dur + 0.04);
  };

  AudioEngine.prototype._noise = function (dur, opts) {
    if (!this.ctx || !this.noiseBuffer) return;
    opts = opts || {};
    var t0 = opts.when != null ? opts.when : this.ctx.currentTime + 0.004;
    var source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    var filter = this.ctx.createBiquadFilter();
    filter.type = opts.filterType || 'bandpass';
    filter.frequency.setValueAtTime(opts.frequency || 900, t0);
    if (opts.slideFrequency) {
      filter.frequency.exponentialRampToValueAtTime(opts.slideFrequency, t0 + dur);
    }
    filter.Q.value = opts.q != null ? opts.q : 0.8;
    var gain = this.ctx.createGain();
    var peak = Math.max(0.0002, opts.vol || 0.08);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(opts.channel === 'music' ? this.musicGain : this.sfxGain);
    var offset = Math.random() * 0.45;
    source.start(t0, offset, Math.min(dur + 0.03, 0.75));
    source.stop(t0 + dur + 0.04);
  };

  /* ---------------- 音效 ---------------- */

  AudioEngine.prototype.click = function () {
    if (!this.ensure()) return;
    this._tone(660, 0.06, { type: 'triangle', vol: 0.09, slide: 880 });
  };

  AudioEngine.prototype.start = function () {
    if (!this.ensure()) return;
    var t = this.ctx.currentTime + 0.01;
    var notes = [523.25, 659.25, 783.99, 1046.5];
    for (var i = 0; i < notes.length; i++) {
      this._tone(notes[i], 0.13, { type: 'triangle', vol: 0.12, when: t + i * 0.075 });
    }
    this._noise(0.25, { vol: 0.05, when: t, filterType: 'bandpass', frequency: 700, slideFrequency: 2400 });
  };

  AudioEngine.prototype.coin = function (streak) {
    if (!this.ctx || !this.enabled) return;
    var up = Math.min(10, Math.max(0, streak || 0));
    var base = 1046.5 * Math.pow(2, up / 12);
    var t = this.ctx.currentTime + 0.003;
    this._tone(base, 0.1, { type: 'triangle', vol: 0.095, when: t });
    this._tone(base * 1.5, 0.13, { type: 'sine', vol: 0.07, when: t + 0.045 });
  };

  AudioEngine.prototype.launch = function () {
    if (!this.ctx || !this.enabled) return;
    var t = this.ctx.currentTime + 0.003;
    this._tone(250, 0.28, { type: 'triangle', vol: 0.12, when: t, slide: 640, slideAt: 0.45 });
    this._tone(500, 0.22, { type: 'sine', vol: 0.055, when: t + 0.04, slide: 980 });
    this._noise(0.3, { vol: 0.075, when: t, filterType: 'bandpass', frequency: 500, slideFrequency: 2200, q: 1.2 });
  };

  AudioEngine.prototype.liftoff = function () {
    if (!this.ctx || !this.enabled) return;
    this._noise(0.16, { vol: 0.035, filterType: 'bandpass', frequency: 700, slideFrequency: 1500 });
  };

  AudioEngine.prototype.land = function (strong) {
    if (!this.ctx || !this.enabled) return;
    var t = this.ctx.currentTime + 0.003;
    this._tone(strong ? 150 : 120, 0.15, { type: 'sine', vol: 0.13, when: t, slide: 62 });
    this._noise(0.1, { vol: 0.055, when: t, filterType: 'lowpass', frequency: 420 });
    if (strong) {
      this._tone(784, 0.11, { type: 'triangle', vol: 0.07, when: t + 0.04 });
      this._tone(1046.5, 0.16, { type: 'triangle', vol: 0.075, when: t + 0.11 });
    }
  };

  AudioEngine.prototype.bomb = function () {
    if (!this.ctx || !this.enabled) return;
    var t = this.ctx.currentTime + 0.003;
    this._tone(420, 0.34, { type: 'sawtooth', vol: 0.09, when: t, slide: 115, slideAt: 0.75 });
    this._tone(220, 0.42, { type: 'sine', vol: 0.14, when: t + 0.05, slide: 60 });
    this._tone(300, 0.45, { type: 'triangle', vol: 0.07, when: t + 0.18, slide: 180 });
    this._noise(0.32, { vol: 0.09, when: t, filterType: 'lowpass', frequency: 900, slideFrequency: 240 });
  };

  AudioEngine.prototype.slowEnd = function () {
    if (!this.ctx || !this.enabled) return;
    var t = this.ctx.currentTime + 0.003;
    this._tone(440, 0.16, { type: 'sine', vol: 0.075, when: t, slide: 880 });
    this._tone(660, 0.2, { type: 'triangle', vol: 0.05, when: t + 0.1, slide: 1320 });
  };

  AudioEngine.prototype.tick = function () {
    if (!this.ctx || !this.enabled) return;
    this._tone(880, 0.06, { type: 'sine', vol: 0.065 });
  };

  AudioEngine.prototype.finish = function (newRecord) {
    if (!this.ensure()) return;
    var t = this.ctx.currentTime + 0.02;
    var notes = newRecord
      ? [523.25, 659.25, 783.99, 1046.5, 1318.51]
      : [523.25, 659.25, 783.99, 1046.5];
    for (var i = 0; i < notes.length; i++) {
      this._tone(notes[i], 0.22, { type: 'triangle', vol: 0.12, when: t + i * 0.11 });
      this._tone(notes[i] / 2, 0.3, { type: 'sine', vol: 0.06, when: t + i * 0.11 });
    }
    if (newRecord) {
      this._tone(1567.98, 0.5, { type: 'triangle', vol: 0.09, when: t + 0.55 });
      this._noise(0.5, { vol: 0.04, when: t + 0.5, filterType: 'highpass', frequency: 3000 });
    }
  };

  root.JutuanAudio = AudioEngine;
})(typeof window !== 'undefined' ? window : this);
