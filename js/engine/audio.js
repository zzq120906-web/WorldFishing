/* ============================================================
   程序化音效（WebAudio，无外部素材）
   ============================================================ */
(function () {
  var A = WF.audio = {};
  var ctx = null, master = null, ambientGain = null, noiseBuf = null, started = false;
  /* 音频是最容易"整块挂掉"的一环：iOS 上一个页面能开的 AudioContext 有上限，
     刷新几次之后 new AudioContext() 会直接抛异常。以前这行没兜住，
     异常会顺着"点进入钓场"的事件处理函数往上冒，结果按钮点了像没点一样。
     这里把整个音频模块做成"挂了就静音"，绝不拖累游戏本身。 */
  var dead = false;

  function makeNoise(sec) {
    var n = ctx.sampleRate * sec;
    var b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (var ch = 0; ch < 2; ch++) {
      var d = b.getChannelData(ch);
      for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    }
    return b;
  }

  A.init = function () {
    if (ctx || dead) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { dead = true; return; }
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.7;
      master.connect(ctx.destination);
      noiseBuf = makeNoise(3);
    } catch (e) {
      dead = true;
      ctx = null; master = null; noiseBuf = null;
      if (window.console) console.warn('音频不可用，游戏静音继续', e && e.message);
    }
  };

  A.resume = function () {
    try {
      A.init();
      if (ctx && ctx.state === 'suspended') ctx.resume();
    } catch (e) { dead = true; }
  };

  A.setVolume = function (v) { if (master) master.gain.value = v; };

  /* 环境：海浪 */
  A.startAmbient = function (region) {
    try {
      A.init();
      if (!ctx || started) { if (ambientGain) A.setAmbient(region); return; }
      started = true;
      var src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 620;
      var hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 90;
      ambientGain = ctx.createGain();
      ambientGain.gain.value = 0.0;
      src.connect(hp); hp.connect(lp); lp.connect(ambientGain); ambientGain.connect(master);
      src.start(0);
      /* 缓慢起伏 */
      var lfo = ctx.createOscillator();
      lfo.frequency.value = 0.11;
      var lg = ctx.createGain();
      lg.gain.value = 0.05;
      lfo.connect(lg); lg.connect(ambientGain.gain);
      lfo.start(0);
      A.setAmbient(region);
    } catch (e) {
      dead = true;
      started = false;
      ambientGain = null;
    }
  };

  A.setAmbient = function (region) {
    if (!ambientGain || !ctx) return;
    var wet = region && region.salt ? 0.17 : 0.11;
    if (region && region.id === 'abyss') wet = 0.24;
    if (region && region.id === 'amazon') wet = 0.08;
    ambientGain.gain.cancelScheduledValues(ctx.currentTime);
    ambientGain.gain.linearRampToValueAtTime(wet, ctx.currentTime + 1.5);
  };

  function env(g, t0, a, d, peak) {
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
  }

  A.blip = function (freq, dur, type, vol) {
    A.init(); if (!ctx) return;
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.value = freq;
    o.connect(g); g.connect(master);
    var t = ctx.currentTime;
    env(g, t, 0.008, dur, vol || 0.12);
    o.start(t); o.stop(t + dur + 0.05);
  };

  A.splash = function (strength) {
    A.init(); if (!ctx) return;
    var s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 900 + Math.random() * 500;
    bp.Q.value = 0.9;
    var g = ctx.createGain();
    s.connect(bp); bp.connect(g); g.connect(master);
    var t = ctx.currentTime;
    var peak = 0.12 + (strength || 0.3) * 0.4;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    bp.frequency.setValueAtTime(1800, t);
    bp.frequency.exponentialRampToValueAtTime(420, t + 0.4);
    s.start(t); s.stop(t + 0.5);
  };

  A.castWhoosh = function () {
    A.init(); if (!ctx) return;
    var s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.Q.value = 1.4;
    var g = ctx.createGain();
    s.connect(bp); bp.connect(g); g.connect(master);
    var t = ctx.currentTime;
    bp.frequency.setValueAtTime(400, t);
    bp.frequency.exponentialRampToValueAtTime(2600, t + 0.22);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.09, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    s.start(t); s.stop(t + 0.35);
  };

  A.bite = function () {
    A.init(); if (!ctx) return;
    A.blip(520, 0.09, 'sine', 0.16);
    setTimeout(function () { A.splash(0.22); }, 40);
  };

  A.hook = function () {
    A.init(); if (!ctx) return;
    A.blip(180, 0.12, 'triangle', 0.2);
    A.blip(320, 0.16, 'sine', 0.12);
  };

  A.escape = function () {
    A.init(); if (!ctx) return;
    A.blip(240, 0.18, 'sawtooth', 0.08);
    setTimeout(function () { A.blip(150, 0.3, 'sawtooth', 0.07); }, 90);
  };

  A.snap = function () {
    A.init(); if (!ctx) return;
    A.blip(1200, 0.05, 'square', 0.13);
    setTimeout(function () { A.blip(500, 0.14, 'square', 0.08); }, 30);
    A.splash(0.5);
  };

  A.caught = function (rarity) {
    A.init(); if (!ctx) return;
    var notes = [523, 659, 784, 1046];
    var n = Math.min(4, 2 + rarity);
    for (var i = 0; i < n; i++) {
      (function (i) {
        setTimeout(function () { A.blip(notes[i] * (1 + rarity * 0.03), 0.28, 'sine', 0.11); }, i * 90);
      })(i);
    }
  };

  A.click = function () { A.blip(760, 0.03, 'sine', 0.05); };

  /* 收线棘轮（节拍器式短音） */
  var reelTimer = null, reelOn = false;
  A.startReel = function (rate) {
    A.init(); if (!ctx || reelOn) return;
    reelOn = true;
    var iv = Math.max(38, 110 - (rate || 1) * 40);
    reelTimer = setInterval(function () {
      if (!reelOn) return;
      var s = ctx.createBufferSource();
      s.buffer = noiseBuf;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 3;
      var g = ctx.createGain();
      s.connect(bp); bp.connect(g); g.connect(master);
      var t = ctx.currentTime;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.05, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
      s.start(t); s.stop(t + 0.05);
    }, iv);
  };
  A.stopReel = function () {
    reelOn = false;
    if (reelTimer) clearInterval(reelTimer);
    reelTimer = null;
  };
})();
