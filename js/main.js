/* ============================================================
   主循环与输入
   ============================================================ */
(function () {
  var U = WF.util;
  var main = WF.main = {};
  /* 版本口径：index.html 顶上的内联脚本会用这个值判断"是不是拿到了旧页面" */
  main.build = 'b29';
  var paused = false;
  var clock = null, running = false;
  var canvas = null;
  var travelLock = false;
  var travelGuard = 0;
  var renderScale = 1;
  /* 进钓场这件事不能再"一次点击决定生死"：
     页面一打开就在后台把舟山铺出来，开场图只是盖在上面的一层帘子。
     这样点按钮只会撤帘子，撤帘子不会失败。 */
  var worldReady = false, warmupStarted = false, wantEnter = false;

  main.init = function () {
    canvas = document.getElementById('game');
    WF.isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0;
    if (WF.isTouch) document.body.classList.add('touch');
    WF.state.load();
    WF.ui.init();
    WF.world.init(canvas);
    WF.world.post.setOptions({ exposure: 0.86, bloom: 0.6, vignette: 0.62 });

    var st = WF.state.data.settings;
    WF.audio.init();
    WF.audio.setVolume(st.volume !== undefined ? st.volume : 0.7);
    renderScale = st.scale || 1;
    /* 触屏不再偷偷降到 0.85：手机上真正生效的一直是 1.5（旧代码在 resize 里把它覆盖了），
       现在降到 0.85 只会让画面发虚，所以保持和以前一样的清晰度 */
    if (WF.isTouch && renderScale > 1) renderScale = 1;
    main.applyRenderScale();

    bindInput();
    applyTouchCopy();

    var started = false;
    var btnStart = document.getElementById('btnStart');

    function setBtn(txt) {
      if (!btnStart) return;
      btnStart.textContent = txt;
    }

    /* 真正的"开局"：只撤帘子、开声音、锁光标。世界早就在下面等着了。 */
    function enterLake() {
      if (started) return;
      if (!worldReady) { wantEnter = true; setBtn('海面还在铺…'); return; }
      started = true;
      try { WF.ui.hide('intro'); } catch (e) { }
      try {
        WF.audio.resume();
        WF.audio.startAmbient(WF.REGION_BY_ID.zhoushan);
      } catch (e) { console.warn('音频不可用，静音继续', e); }
      /* 进入钓场就试着锁鼠标：锁定后视角能无限转，不受屏幕边界限制 */
      setTimeout(function () { tryLockLook(); }, 700);
      setTimeout(function () {
        /* 触屏的抛竿说明一直贴在顶上，开机这条只说手机上最容易卡住的那一步 */
        WF.ui.toast(WF.isTouch
          ? '咬钩时轻点画面就能提竿，不用找按键'
          : '按住左键蓄力 · 移动鼠标转头 · 右键拖动也行 · Esc 解锁光标', WF.isTouch ? 3200 : 4200);
      }, 1800);
    }

    /* 后台预热：页面加载完就把第一片钓场铺出来，玩家点的按钮只负责开场 */
    function beginWarmup() {
      if (warmupStarted) return;
      warmupStarted = true;
      if (WF.world.region && !travelLock) { worldReady = true; return; }
      setBtn('正在铺开海面…');
      try { main.travelTo('zhoushan'); } catch (e) {
        console.error(e);
        setBtn('进入钓场');
        WF.ui.toast('海面没铺开：' + (e && e.message ? e.message : e), 5000);
        return;
      }
      var tries = 0;
      var iv = setInterval(function () {
        tries++;
        var ok = !!(WF.world.region && WF.world.region.id) && !travelLock;
        if (!ok && tries < 120) return;
        clearInterval(iv);
        if (ok) {
          worldReady = true;
          setBtn('进入钓场');
          var hint = document.querySelector('#intro .hint');
          if (hint) hint.textContent = '海面已经就绪 · 点这里开始';
          if (wantEnter) enterLake();
        } else {
          setBtn('进入钓场');
          WF.ui.toast('加载超时，点一下重试', 5000);
          warmupStarted = false;
        }
      }, 250);
    }

    document.getElementById('btnStart').onclick = enterLake;
    /* 手机上偶发"点了没反应"：按钮上再加一套指针事件兜底，
       整张开场图也能点进去，不必非戳中那颗按钮 */
    var introEl = document.getElementById('intro');
    if (introEl) {
      introEl.addEventListener('pointerup', function (e) {
        if (e.target && e.target.closest && e.target.closest('#btnStart')) return;
        if (e.target && e.target.tagName === 'A') return;
        enterLake();
      });
    }
    /* 最后一道保险：任何东西都不能把这次点击吃掉 */
    document.addEventListener('click', function (e) {
      if (started) return;
      var t = e.target;
      if (!t || !t.closest) return;
      if (!t.closest('#btnStart') && !t.closest('#intro') && !t.closest('#loading')) return;
      enterLake();
    }, true);

    setTimeout(beginWarmup, 80);
    /* 帘子一直没撤（比如手机上没点）也该把进度显示出来 */
    setTimeout(function () { if (!started) WF.ui.loading(false); }, 60000);

    /* 白屏/无反应最怕"什么都不说"：把最多两条运行期异常直接贴到屏幕上，
       玩家截图给我就能定位，不用再猜。 */
    var shown = 0;
    function surfaceErr(msg) {
      if (shown >= 2) return;
      shown++;
      try {
        if (WF.ui && WF.ui.toast) WF.ui.toast('出错了：' + msg, 6000);
        console.error('[WF]', msg);
      } catch (e) { }
    }
    window.addEventListener('error', function (e) {
      surfaceErr((e && e.message) || '脚本异常');
    });
    window.addEventListener('unhandledrejection', function (e) {
      var r = e && e.reason;
      surfaceErr((r && (r.message || r)) || '异步异常');
    });

    /* 手机上地址栏收放 / 软键盘弹出会连发几十个 resize，
       以前每个都整轮重排（渲染目标重建两遍），画面就一下一下地闪。
       现在合并成"一帧一次"，触屏再等 90ms 稳定后才真正重排。 */
    var resizeQueued = false, resizeForce = false, resizeTimer = 0;
    /* 底栏有多高由内容决定（手机上一行装备 + 一行按钮），
       把实测高度写进 --barh，摇杆/主键/情境键全部按它往上让，
       这样换机型、换字体、横竖屏都不用再猜像素 */
    function syncBarH() {
      var bar = document.getElementById('bottomBar');
      if (!bar) return;
      var h = Math.round(bar.offsetHeight || 0);
      if (h > 0) document.documentElement.style.setProperty('--barh', h + 'px');
      fixTouchLayout();
    }
    main.syncBarH = syncBarH;
    /* 键位兜底：CSS 已经把"跑"键挂在摇杆正上方（--stk-* 变量），
       但真机上还有分屏、系统字体放大、刘海屏安全区算歪这些情况。
       这里量一次真实矩形，只要跟摇杆沾上就把跑键挪到摇杆上沿之上。 */
    function fixTouchLayout() {
      if (!WF.isTouch || !document.body.classList.contains('touch')) return;
      var run = document.getElementById('btnRun');
      var st = document.getElementById('stick');
      var hud = document.getElementById('hud');
      if (!run || !st || !hud) return;
      /* 先清掉上一轮写的内联值，量到的才是 CSS 给的原始位置 */
      if (run.style.left || run.style.bottom) { run.style.left = ''; run.style.bottom = ''; }
      if (!st.offsetWidth || !run.offsetWidth) return;
      var r = run.getBoundingClientRect(), s = st.getBoundingClientRect();
      var pad = 6;
      var hit = r.right > s.left - pad && r.left < s.right + pad &&
        r.bottom > s.top - pad && r.top < s.bottom + pad;
      if (!hit) return;
      var hb = hud.getBoundingClientRect();
      run.style.left = Math.round(s.left - hb.left) + 'px';
      run.style.bottom = Math.round(hb.bottom - s.top + 12) + 'px';
    }
    main.fixTouchLayout = fixTouchLayout;
    function flushResize() {
      resizeQueued = false;
      resizeTimer = 0;
      try { WF.world.resize(resizeForce); } catch (e) { console.warn(e); }
      resizeForce = false;
      if (WF.shop && WF.shop.resize) WF.shop.resize();
      try { if (WF.salvage && WF.salvage.syncHint) WF.salvage.syncHint(); } catch (e) { }
      syncBarH();
    }
    function onResize(force) {
      if (force) resizeForce = true;
      if (resizeQueued) return;
      resizeQueued = true;
      requestAnimationFrame(function () {
        if (!resizeQueued) return;
        clearTimeout(resizeTimer);
        /* 触屏等手指/地址栏停下来；桌面立刻处理 */
        resizeTimer = setTimeout(flushResize, WF.isTouch ? 90 : 0);
      });
    }
    window.addEventListener('resize', function () { onResize(false); });
    window.addEventListener('orientationchange', function () {
      /* 转屏是"真换尺寸"，等系统把宽高定下来再排一次 */
      setTimeout(function () { onResize(true); }, 220);
      setTimeout(function () { onResize(true); }, 620);
    });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', function () {
        /* 只有可视区宽度或高度真的变了才算换尺寸，键盘弹起这类不动画面 */
        onResize(false);
      });
    }
    /* 底栏高度一变（换区域名长度、装备名换行、竖屏两行）就更新 --barh */
    (function () {
      var bar = document.getElementById('bottomBar');
      if (bar && window.ResizeObserver) {
        try { new ResizeObserver(syncBarH).observe(bar); } catch (e) { }
      }
      syncBarH();
    })();

    running = true;
    clock = new THREE.Clock();
    requestAnimationFrame(loop);
  };

  main.applyRenderScale = function () {
    /* 画质档位只在这里落一次：world.resize 负责按 pixelRatioK 算设备像素，
       两处都写 dpr 会让同一次 resize 重建两遍渲染目标 */
    WF.world.pixelRatioK = renderScale;
    WF.world.resize(true);
  };

  main.setRenderScale = function (s) {
    renderScale = s;
    main.applyRenderScale();
  };

  main.setReflection = function (on) { WF.world.reflectionEnabled = on; };

  main.markDirty = function () { WF.world.renderer.shadowMap.needsUpdate = true; };

  main.setPaused = function (p) {
    paused = p;
  };
  main.isPaused = function () { return paused; };

  main.travelTo = function (id) {
    if (travelLock) return;
    var r = WF.REGION_BY_ID[id];
    if (!r) return;
    if (!WF.state.regionUnlocked(id)) { WF.ui.toast('该水域尚未解锁'); return; }
    travelLock = true;
    /* 任何一步挂掉都不能把玩家锁死在加载层里 */
    try { WF.ui.closeAll(); } catch (e) { console.warn(e); }
    WF.ui.loading(true, 5, '收拾渔具，把旧钓场收起来');
    try { WF.fishing.reset(); WF.world.hideFish(); } catch (e) { }
    try { WF.audio.setAmbient(r); WF.audio.startAmbient(r); } catch (e) { }

    var steps = (WF.world.regionSteps || []).slice();
    var i = 0;

    function finish(ok, err) {
      if (ok) {
        try {
          WF.world.reflectionEnabled = WF.state.data.settings.reflect !== false;
          WF.world.post.setOptions({ exposure: r.id === 'reef' ? 0.94 : r.id === 'abyss' ? 0.8 : 0.86 });
          document.body.setAttribute('data-region', r.id);
          WF.ui.updateHud();
          WF.fishing.reset();
          main.setPaused(false);
        } catch (e) { console.error(e); }
        WF.ui.loading(true, 100, '水面已经就位，可以下竿了');
      } else {
        console.error(err);
        WF.ui.toast('加载失败：' + (err && err.message ? err.message : err), 4000);
        WF.ui.loading(false);
      }
      clearTimeout(travelGuard);
      travelLock = false;
      if (ok) setTimeout(function () { WF.ui.loading(false); }, 300);
    }

    /* 保底：十几秒还没铺完就放人，别让加载层变成新的"卡住" */
    clearTimeout(travelGuard);
    travelGuard = setTimeout(function () {
      if (!travelLock) return;
      travelLock = false;
      WF.ui.loading(false);
      WF.ui.toast('这次加载超时了，先放你进来', 3200);
    }, 14000);

    function next() {
      if (i >= steps.length) { finish(true); return; }
      var st = steps[i++];
      requestAnimationFrame(function () {
        try {
          st.run(r, 0);
        } catch (e) { finish(false, e); return; }
        WF.ui.loading(true, Math.round(st.p * 100), st.label);
        setTimeout(next, 26);
      });
    }
    setTimeout(next, 40);
  };

  /* ---------------- 输入 ---------------- */
  var keys = { w: 0, a: 0, s: 0, d: 0, up: 0, down: 0, left: 0, right: 0 };
  function syncMove() {
    var f = ((keys.w || keys.up) ? 1 : 0) - ((keys.s || keys.down) ? 1 : 0);
    var s = (keys.d ? 1 : 0) - (keys.a ? 1 : 0);
    WF.world.setMoveInput(f, s);
  }
  /* ← → 改成转头（不再当平移用）：键盘党也能转身看岸上 */
  var MOVE_KEY = {
    w: 'w', a: 'a', s: 's', d: 'd',
    arrowup: 'up', arrowdown: 'down'
  };
  var TURN_KEY = { arrowleft: 'left', arrowright: 'right' };

  function setAimFromPoint(cx, cy) {
    var nx = (cx / window.innerWidth) * 2 - 1;
    var ny = (cy / window.innerHeight) * 2 - 1;
    WF.world.setAim(nx, ny * 0.85);
  }

  /* 右键按住拖动 = 转头（可以转满一圈）；不按键时的鼠标位置只做小幅微瞄，
     这样既能转身看身后的岸、又保留"看哪儿抛哪儿"的精细瞄准 */
  var rDrag = false, rLastX = 0, rLastY = 0, rCurX = 0, rCurY = 0;
  /* 鼠标锁定：右键拖动受物理鼠标位置限制，拖到屏幕边就停（"转到一定角度卡住"就是这么来的）。
     锁定后改用 movementX/Y 累积，鼠标原地蹭也能一直转 */
  var lookLocked = false;
  /* 锁定状态下的"虚拟光标"：商店是自绘 canvas + 按坐标悬停/点击，
     万一锁定没被解掉，也不能让整间店变成死的 */
  var vcx = 0, vcy = 0;

  function tryLockLook() {
    if (lookLocked) return;
    if (paused || WF.ui.isModalOpen()) return;
    if (WF.shop && WF.shop.active) return;
    if (WF.handhold && WF.handhold.active) return;
    if (!canvas || !canvas.requestPointerLock) return;
    try {
      var pr = canvas.requestPointerLock();
      /* 新版 Chrome 返回 Promise，被拒（iframe / 无手势）时会 reject，
         不接住就是一条红色的未捕获错误 */
      if (pr && pr.catch) pr.catch(function () {});
    } catch (e) { /* 不给锁就退回右键拖动 + 边缘续转 */ }
  }

  function bindInput() {
    canvas.addEventListener('mousemove', function (e) {
      /* 锁定时光标被冻住，clientX/Y 不再变化：用 movement 攒出一个虚拟坐标，
         这样商店的悬停/点击、捧鱼拖动在锁定下也还是活的 */
      var px = e.clientX, py = e.clientY;
      if (lookLocked) {
        vcx = Math.max(0, Math.min(window.innerWidth, vcx + (e.movementX || 0)));
        vcy = Math.max(0, Math.min(window.innerHeight, vcy + (e.movementY || 0)));
        px = vcx; py = vcy;
      }
      var nx = (px / window.innerWidth) * 2 - 1;
      var ny = (py / window.innerHeight) * 2 - 1;
      rCurX = px; rCurY = py;
      if (WF.shop && WF.shop.active) {
        WF.shop.look(nx, ny);
        WF.shop.hover(px, py);
        return;
      }
      /* 锁定状态：用鼠标位移量转视角，不再受屏幕边界限制 */
      if (lookLocked) {
        var mx = e.movementX || 0, my = e.movementY || 0;
        WF.world.turn(-mx * 0.0027, -my * 0.0023);
        WF.world.setAim(0, 0);
        return;
      }
      if (rDrag && WF.world && WF.world.turn) {
        WF.world.turn(-(px - rLastX) * 0.0040, -(py - rLastY) * 0.0032);
        rLastX = px; rLastY = py;
      }
      WF.world.setAim(nx * 1.0, ny * 0.85);
    });

    document.addEventListener('pointerlockchange', function () {
      lookLocked = document.pointerLockElement === canvas;
      /* 重新锁上时把虚拟光标归到画面中心，免得它从上一次的位置接着跑 */
      if (lookLocked) { vcx = window.innerWidth / 2; vcy = window.innerHeight / 2; }
      document.body.classList.toggle('look-locked', lookLocked);
    });

    canvas.addEventListener('mousedown', function (e) {
      if (e.button === 2) {
        rDrag = true; rLastX = e.clientX; rLastY = e.clientY;
        e.preventDefault();
        if (!lookLocked) tryLockLook();
        return;
      }
      if (e.button !== 0) return;
      if (WF.dive && WF.dive.active) return;
      if (WF.handhold && WF.handhold.active) return;
      if (WF.shop && WF.shop.active) {
        WF.shop.click(lookLocked ? vcx : e.clientX, lookLocked ? vcy : e.clientY);
        return;
      }
      if (paused || WF.ui.isModalOpen()) return;
      if (!WF.world.region) return;
      WF.audio.resume();
      tryLockLook();
      var st = WF.fishing.state;
      if (st === 'bite') WF.fishing.strike();
      else if (st === 'idle') {
        if (WF.world.facingShore && WF.world.facingShore()) {
          WF.ui.toast('要朝着水面抛竿 —— 右键拖动可以转身', 2600);
        } else WF.fishing.tryCharge();
      }
      else if (st === 'hooked') WF.fishing.setReel(true);
    });

    window.addEventListener('mouseup', function (e) {
      if (e.button === 2) { rDrag = false; return; }
      if (e.button !== 0) return;
      if (WF.dive && WF.dive.active) return;
      if (WF.handhold && WF.handhold.active) return;
      if (WF.shop && WF.shop.active) return;
      var st = WF.fishing.state;
      if (st === 'charging') WF.fishing.release();
      else if (st === 'hooked') WF.fishing.setReel(false);
    });

    window.addEventListener('keydown', function (e) {
      if (e.repeat) return;
      var k = e.key.toLowerCase();
      if (k === 'escape') {
        /* 只有"退出后直接回到走动"的两个入口才顺手把光标收回去；
           面板类（图鉴/仓库/打捞）关掉后保持光标可见，玩家多半还要接着点 */
        if (WF.handhold && WF.handhold.active) { WF.handhold.close(); tryLockLook(); return; }
        if (WF.dive && WF.dive.active) { WF.dive.surface(); return; }
        if (WF.shop && WF.shop.active) { WF.shop.exit(); tryLockLook(); return; }
        if (WF.salvage && WF.salvage.active) { WF.salvage.close(); return; }
        WF.ui.closeAll(); WF.ui.hide('catchScreen'); return;
      }
      /* 手里捧着鱼：这时候只认 V（放下）和拖动，别让别的键插进来 */
      if (WF.handhold && WF.handhold.active) {
        if (k === 'v') { WF.handhold.close(); }
        return;
      }
      /* 潜水：走位和上浮都在 dive 里，这里不抢键 */
      if (WF.dive && WF.dive.active) {
        if (k === 'r') { WF.dive.surface(); return; }
        return;
      }
      if (WF.shop && WF.shop.active) {
        if (k === 'e' || k === 'x') { WF.shop.exit(); tryLockLook(); }
        return;
      }
      if (WF.ui.isModalOpen()) return;
      var mv = MOVE_KEY[k];
      if (mv) { keys[mv] = 1; syncMove(); e.preventDefault(); return; }
      var tk = TURN_KEY[k];
      if (tk) { keys[tk] = 1; e.preventDefault(); return; }
      if (e.code === 'Space') {
        e.preventDefault();
        var st = WF.fishing.state;
        if (st === 'bite') WF.fishing.strike();
        else if (st === 'hooked') WF.fishing.setReel(true);
        return;
      }
      if (k === 'm') { WF.audio.click(); WF.ui.openMap(); }
      else if (k === 'b') { WF.audio.click(); if (WF.warehouse) WF.warehouse.open(); }
      else if (k === 'f') {
        WF.audio.click();
        if (!WF.market) return;
        /* 鱼市是实体摊位：得走过去才能卖 */
        if (WF.stall && !WF.stall.here()) { WF.stall.hintFar(); return; }
        WF.market.open();
      }
      else if (k === 'e') {
        WF.audio.click();
        /* 站在哪儿，E 就是哪儿的门：鱼市摊 → 卖鱼；打捞站 → 开箱；否则进船具店 */
        if (WF.salvage && WF.salvage.here() && WF.salvage.open) WF.salvage.open();
        else if (WF.stall && WF.stall.here() && WF.market) WF.market.open();
        else WF.shop.enter();
      }
      else if (k === 'c') { WF.audio.click(); WF.ui.openCodex(); }
      else if (k === 'n') { WF.audio.click(); if (WF.net && WF.net.open) WF.net.open(); }
      else if (k === 'v') { WF.audio.click(); if (WF.handhold) WF.handhold.toggle(); }
      else if (k === 'r') { /* 潜水摸物已下线，R 不再绑定任何东西 */ }
      else if (k === 'x') {
        if (WF.fishing.cancel()) WF.audio.click();
      }
    });

    window.addEventListener('keyup', function (e) {
      var mv = MOVE_KEY[e.key.toLowerCase()];
      if (mv) { keys[mv] = 0; syncMove(); return; }
      var tk = TURN_KEY[e.key.toLowerCase()];
      if (tk) { keys[tk] = 0; return; }
      if (e.code === 'Space') {
        if (WF.fishing.state === 'hooked') WF.fishing.setReel(false);
      }
    });

    window.addEventListener('blur', function () {
      for (var kk in keys) keys[kk] = 0;
      syncMove();
      if (WF.fishing.state === 'hooked') WF.fishing.setReel(false);
    });

    /* ---------------- 触屏 ----------------
       手机上"拖动画面"只负责转头，抛竿/提竿/收线全交给右下那颗大按钮。
       旧版把三件事都压在单指上：想转个身就开始蓄力，一抬手竿就甩出去了——
       这才是"手机键位打架"的根。唯一保留的手势是"咬钩瞬间轻点画面"，
       那一下是拼反应的，点哪儿都该算数。 */
    var aimId = null, tLastX = 0, tLastY = 0;
    var tapX = 0, tapY = 0, tapT = 0, tapMove = 0;

    canvas.addEventListener('touchstart', function (e) {
      var t0 = e.changedTouches[0];
      if (WF.dive && WF.dive.active) return;
      if (WF.handhold && WF.handhold.active) return;
      if (WF.shop && WF.shop.active) {
        aimId = t0.identifier;
        WF.shop.look((t0.clientX / window.innerWidth) * 2 - 1, (t0.clientY / window.innerHeight) * 2 - 1);
        e.preventDefault();
        return;
      }
      if (paused || WF.ui.isModalOpen()) return;
      if (!WF.world.region) return;
      WF.audio.resume();
      aimId = t0.identifier;
      tLastX = tapX = t0.clientX;
      tLastY = tapY = t0.clientY;
      tapT = (window.performance || Date).now();
      tapMove = 0;
      /* 手指按下的位置不是准星：这里不再按落点偏转视线，
         视线始终跟着"手指往哪划"走（方向与桌面端右键拖动一致），准星留在屏幕正中 */
      WF.world.setAim(0, 0);
      /* 这里不再抛竿、不再收线，只转头 */
      e.preventDefault();
    }, { passive: false });

    canvas.addEventListener('touchmove', function (e) {
      if (WF.handhold && WF.handhold.active) return;
      if (aimId === null) return;
      var t = null;
      for (var i = 0; i < e.touches.length; i++) {
        if (e.touches[i].identifier === aimId) t = e.touches[i];
      }
      if (!t) return;
      if (WF.shop && WF.shop.active) {
        WF.shop.look((t.clientX / window.innerWidth) * 2 - 1, (t.clientY / window.innerHeight) * 2 - 1);
      } else {
        /* 手机上单指拖动 = 转头（累积），不再是"拖到屏幕边缘就只能转到边缘"。
           方向必须跟手指同向：手指往右划，视线就跟着往右转，
           符号与桌面端右键拖动（movementX 取负）保持一致，两头手感统一 */
        if (WF.world && WF.world.turn) {
          WF.world.turn(-(t.clientX - tLastX) * 0.0050, -(t.clientY - tLastY) * 0.0040);
        }
        tLastX = t.clientX; tLastY = t.clientY;
      }
      var mdx = t.clientX - tapX, mdy = t.clientY - tapY;
      tapMove = Math.max(tapMove, Math.sqrt(mdx * mdx + mdy * mdy));
      e.preventDefault();
    }, { passive: false });

    canvas.addEventListener('touchend', function (e) {
      if (WF.dive && WF.dive.active) return;
      if (WF.handhold && WF.handhold.active) return;
      var ended = false, t0 = null;
      for (var i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === aimId) { ended = true; t0 = e.changedTouches[i]; }
      }
      if (!ended) return;
      aimId = null;
      if (WF.shop && WF.shop.active) {
        if (t0) WF.shop.click(t0.clientX, t0.clientY);
        return;
      }
      /* 只有"位移小 + 时间短"才算轻点：拖过画面就是在转头，不该顺手把竿甩出去 */
      var quick = t0 && tapMove < 12 && ((window.performance || Date).now() - tapT) < 320;
      if (!quick) return;
      var st = WF.fishing.state;
      if (st === 'bite') WF.fishing.strike();
      else if (st === 'idle' && WF.world.facingShore && WF.world.facingShore()) {
        WF.ui.toast('先转身面向水面，再按右下「抛竿」', 2200);
      }
    });

    canvas.addEventListener('touchcancel', function () {
      aimId = null;
      if (WF.fishing.state === 'hooked') WF.fishing.setReel(false);
    });

    bindStick();
    bindTouchAct();
    bindStopHints();
    bindTouchDoors();
    if (WF.net && WF.net.init) WF.net.init();
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  /* 左下角虚拟摇杆：只负责沿岸走位，和右侧的抛投/收线互不抢手势 */
  var runHold = false;
  function bindStick() {
    var base = document.getElementById('stick');
    var knob = document.getElementById('stickKnob');
    if (!base || !knob) return;
    var active = false, pid = null, cx = 0, cy = 0, R = 46;

    function start(e) {
      active = true;
      pid = e.pointerId;
      var r = base.getBoundingClientRect();
      cx = r.left + r.width / 2;
      cy = r.top + r.height / 2;
      R = r.width * 0.42;
      base.classList.add('on');
      move(e);
      e.preventDefault();
    }
    function move(e) {
      if (!active || e.pointerId !== pid) return;
      var dx = (e.clientX - cx) / R, dy = (e.clientY - cy) / R;
      var raw = Math.sqrt(dx * dx + dy * dy);
      if (raw > 1) { dx /= raw; dy /= raw; }
      knob.style.transform = 'translate(' + (dx * R * 0.72) + 'px,' + (dy * R * 0.72) + 'px)';
      WF.world.setMoveInput(-dy, dx);
      /* 摇杆推到最外圈就是跑：手不用离开摇杆去够跑键 */
      if (WF.world.setSprint) WF.world.setSprint(raw > 0.92 || runHold);
      e.preventDefault();
    }
    function end(e) {
      if (e && e.pointerId !== pid) return;
      active = false; pid = null;
      knob.style.transform = 'translate(0,0)';
      base.classList.remove('on');
      WF.world.setMoveInput(0, 0);
      if (WF.world.setSprint) WF.world.setSprint(runHold);
    }
    base.addEventListener('pointerdown', start);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);

    /* 跑步键：按住就跑，松开就停（和摇杆推到外圈是一回事） */
    var rb = document.getElementById('btnRun');
    if (rb) {
      var runDown = function (e) {
        runHold = true;
        rb.classList.add('on');
        if (WF.world.setSprint) WF.world.setSprint(true);
        if (e && e.preventDefault) e.preventDefault();
        if (e && e.stopPropagation) e.stopPropagation();
      };
      var runUp = function (e) {
        runHold = false;
        rb.classList.remove('on');
        if (WF.world.setSprint) WF.world.setSprint(false);
        if (e && e.preventDefault) e.preventDefault();
        if (e && e.stopPropagation) e.stopPropagation();
      };
      rb.addEventListener('pointerdown', runDown);
      rb.addEventListener('pointerup', runUp);
      rb.addEventListener('pointercancel', runUp);
      rb.addEventListener('pointerleave', runUp);
      rb.addEventListener('touchstart', function (e) { e.preventDefault(); runDown(e); }, { passive: false });
      rb.addEventListener('touchend', function (e) { e.preventDefault(); runUp(e); }, { passive: false });
      rb.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      window.addEventListener('blur', function () { runHold = false; rb.classList.remove('on'); });
    }
  }

  /* ---------------- 触屏主操作键：一颗键，三种身份 ----------------
     idle = 抛竿（按住蓄力）／ bite = 提竿（点一下）／ hooked = 收线（按住） */
  var actHold = false, actPid = null;
  function touchActDown(e) {
    if (actHold) return;                       /* pointerdown 与 touchstart 会连着来，只认第一次 */
    if (document.body.classList.contains('ui-busy')) return;
    if (!WF.world.region) return;
    actHold = true;
    actPid = e && e.pointerId !== undefined ? e.pointerId : null;
    var btn = document.getElementById('btnTouchAct');
    if (btn) btn.classList.add('press');
    WF.audio.resume();
    var st = WF.fishing.state;
    if (st === 'bite') { WF.fishing.strike(); return; }
    if (st === 'idle') {
      if (WF.world.facingShore && WF.world.facingShore()) { WF.ui.toast('先转身面向水面再抛竿', 2000); return; }
      WF.fishing.tryCharge();
    } else if (st === 'hooked') {
      WF.fishing.setReel(true);
    }
    if (e && e.preventDefault) e.preventDefault();
  }
  function touchActUp(e) {
    if (e && actPid !== null && e.pointerId !== undefined && e.pointerId !== actPid) return;
    if (!actHold) return;
    actHold = false; actPid = null;
    var btn = document.getElementById('btnTouchAct');
    if (btn) btn.classList.remove('press');
    var st = WF.fishing.state;
    if (st === 'charging') WF.fishing.release();
    else if (st === 'hooked') WF.fishing.setReel(false);
    if (e && e.preventDefault) e.preventDefault();
  }
  function bindTouchAct() {
    var btn = document.getElementById('btnTouchAct');
    if (!btn) return;
    btn.addEventListener('pointerdown', touchActDown);
    btn.addEventListener('pointerup', touchActUp);
    btn.addEventListener('pointercancel', touchActUp);
    btn.addEventListener('pointerleave', touchActUp);
    /* 触屏上别让长按弹菜单、也别让页面跟着滚 */
    btn.addEventListener('touchstart', function (e) { e.preventDefault(); touchActDown(e); }, { passive: false });
    btn.addEventListener('touchend', function (e) { e.preventDefault(); touchActUp(e); }, { passive: false });
    btn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    window.addEventListener('blur', function () { touchActUp(null); });
  }

  /* 手机上的"门"全放在右下主键上方：走近船具店 / 鱼市摊位 / 打捞站，
     对应的圆键就冒出来，点了就进。屏幕中间那些提示条在触屏上一条都不留。 */
  function setDoor(id, on) {
    var b = document.getElementById(id);
    if (b) b.classList.toggle('show', !!on);
  }
  var doorTick = 0;
  function updateTouchDoors(dt) {
    if (!WF.isTouch) return;
    var box = document.getElementById('touchDoors');
    if (!box) return;
    doorTick += dt || 0;
    if (doorTick < 0.12) return;
    doorTick = 0;
    var busy = WF.ui.isModalOpen() || !!(WF.shop && WF.shop.active) ||
      !!(WF.handhold && WF.handhold.active) || !!(WF.stall && WF.stall.active) ||
      !!(WF.salvage && WF.salvage.active) || !!(WF.market && WF.market.active) ||
      !!(WF.dive && WF.dive.active);
    var fishing = WF.fishing && WF.fishing.state !== 'idle';
    var ok = !busy && !fishing;
    var s = ok && WF.shop && WF.shop.nearExterior && WF.shop.nearExterior();
    var t = ok && WF.stall && WF.stall.here && WF.stall.here();
    var v = ok && WF.salvage && WF.salvage.here && WF.salvage.here();
    /* 捧鱼：手里有鱼就能在手机上捧着看（桌面上是 V 键）。
       捧着的时候这颗键变成"放下"，不然手机上没法退出捧鱼视角。 */
    var holding = !!(WF.handhold && WF.handhold.active);
    var canLook = !!(WF.handhold && WF.handhold.hasFish && WF.handhold.hasFish()) && ok;
    var lk = document.getElementById('doorLook');
    if (lk) {
      lk.textContent = holding ? '放下鱼' : '捧着看';
      lk.setAttribute('data-mode', holding ? 'close' : 'open');
      setDoor('doorLook', holding || canLook);
    }
    setDoor('doorShop', s);
    setDoor('doorStall', t);
    setDoor('doorSalvage', v);
    box.classList.toggle('show', !!(s || t || v || holding || canLook));
  }
  function bindTouchDoors() {    var act = {
      doorShop: function () {
        if (WF.shop && WF.shop.nearExterior && WF.shop.nearExterior() && WF.shop.enter) WF.shop.enter();
      },
      doorStall: function () {
        if (WF.stall && WF.stall.here && WF.stall.here() && WF.market) WF.market.open();
      },
      doorSalvage: function () {
        if (WF.salvage && WF.salvage.here && WF.salvage.here() && WF.salvage.open) WF.salvage.open();
      },
      doorLook: function () {
        if (!WF.handhold) return;
        if (WF.handhold.active) { WF.handhold.close(); return; }
        if (!WF.handhold.openLast()) WF.ui.toast('鱼护里还没有鱼', 1600);
      }
    };
    for (var id in act) {
      (function (bid, fn) {
        var b = document.getElementById(bid);
        if (!b) return;
        /* 只吃点击，不吃拖动：手指从键上滑走不该误触 */
        b.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); });
        b.addEventListener('click', function (e) {
          e.preventDefault(); e.stopPropagation();
          if (!b.classList.contains('show')) return;
          WF.audio && WF.audio.click && WF.audio.click();
          fn();
        });
      })(id, act[id]);
    }
  }

  /* 手机上没法按 E：打捞站、鱼市摊位这两个提示条直接做成可点的门 */
  function bindStopHints() {
    var vh = document.getElementById('salvHint');
    if (vh) vh.addEventListener('click', function () {
      if (!(WF.salvage && WF.salvage.here && WF.salvage.here())) return;
      WF.audio.click();
      if (WF.salvage.open) WF.salvage.open();
    });
    var sh = document.getElementById('stallHint');
    if (sh) sh.addEventListener('click', function () {
      if (!(WF.stall && WF.stall.here && WF.stall.here())) return;
      WF.audio.click();
      if (WF.market) WF.market.open();
    });
  }

  /* 触屏设备把键鼠文案全换掉，别让手机玩家去找不存在的 E / 空格 */
  function applyTouchCopy() {
    if (!WF.isTouch) return;
    var c = document.getElementById('castHint');
    if (c) c.innerHTML = '按住右下 <b>抛竿</b> 蓄力，松手抛出 · 单指拖动转头 · 左下摇杆走位';
    var ft = document.querySelector('#fightPanel .fight-tip');
    if (ft) ft.innerHTML = '按住右下 <b>收线</b> 拉鱼 · 张力变红立刻松手';
    var sb = document.getElementById('strikeHint');
    if (sb) sb.innerHTML = '咬钩了！点画面或右下 <b>提竿</b>';
    var hh = document.querySelector('#holdHud .hh-tip');
    if (hh) hh.innerHTML = '单指拖动转鱼 · 双指缩放 · 点「放下鱼」收起';
    var th = document.getElementById('touchHint');
    if (th) th.textContent = '左下摇杆走位 · 拖动画面转头 · 右下按钮抛竿／收线';
    var so = document.getElementById('btnShopOut');
    if (so) so.textContent = '出门 · 离开';
    var sp = document.getElementById('shopHint');
    if (sp) sp.innerHTML = '点这里 · 走进船具店';
    var vh = document.getElementById('salvHint');
    if (vh) vh.innerHTML = '点这里 · 进打捞站';
    var sh = document.getElementById('stallHint');
    if (sh) sh.innerHTML = '点这里 · 摆摊卖鱼';
  }
  main.applyTouchCopy = applyTouchCopy;
  main.updateTouchDoors = function () { updateTouchDoors(1); };

  /* 面板/商店/捧鱼时收起摇杆和主操作键：它们在手机上会盖住面板内容 */
  var uiKey = '';
  function syncUiState() {
    var f = (WF.fishing && WF.fishing.state) || 'idle';
    var busy = paused || WF.ui.isModalOpen() ||
      !!(WF.shop && WF.shop.active) || !!(WF.handhold && WF.handhold.active) ||
      !!(WF.stall && WF.stall.active) || !!(WF.salvage && WF.salvage.active) ||
      !!(WF.market && WF.market.active) || !!(WF.dive && WF.dive.active);
    var key = (busy ? '1' : '0') + '|' + f;
    if (key === uiKey) return;
    uiKey = key;
    var cb = document.body.classList;
    cb.toggle('ui-busy', !!busy);
    cb.toggle('st-idle', f === 'idle');
    cb.toggle('st-bite', f === 'bite');
    cb.toggle('st-hooked', f === 'hooked');
    cb.toggle('st-charging', f === 'charging');
    updateTouchAct();
  }
  function updateTouchAct() {
    var btn = document.getElementById('btnTouchAct');
    if (!btn) return;
    var st = (WF.fishing && WF.fishing.state) || 'idle';
    var mode = st === 'bite' ? 'bite' : st === 'hooked' ? 'reel' : st === 'charging' ? 'charge' : st === 'idle' ? 'cast' : 'wait';
    if (btn.getAttribute('data-mode') === mode) return;
    btn.setAttribute('data-mode', mode);
    btn.className = 'tact ' + mode;
    var txt = document.getElementById('tactTxt'), sub = document.getElementById('tactSub');
    if (txt) txt.textContent = mode === 'bite' ? '提竿' : mode === 'reel' ? '收线' : mode === 'charge' ? '松开' : mode === 'cast' ? '抛竿' : '等咬钩';
    if (sub) sub.textContent = mode === 'bite' ? '快点' : (mode === 'reel' || mode === 'cast') ? '按住' : mode === 'charge' ? '抛出去' : '松手';
    btn.disabled = (mode === 'wait');
  }

  /* ---------------- 循环 ---------------- */
  var layoutTick = 0;
  function loop() {
    requestAnimationFrame(loop);
    if (!running) return;
    var dt = Math.min(0.05, clock.getDelta());
    /* 触屏键位每隔一秒复核一次（进区域、开面板、转屏后都可能被重新排版） */
    if (WF.isTouch && (++layoutTick % 60) === 0) { try { fixTouchLayout(); } catch (e) { } }
    if (!WF.world.ready || !WF.world.region) return;
    syncUiState();

    /* 任何"会吃掉鼠标"的界面一打开，第一件事就是把光标放出来。
       这一条必须放在商店短路之前：商店是自绘 canvas + 悬停/点击取坐标，
       光标被锁住时 clientX/Y 是冻结的，整个店就点不动了 */
    if (document.pointerLockElement && (
        WF.ui.isModalOpen() ||
        (WF.shop && WF.shop.active) ||
        (WF.handhold && WF.handhold.active) ||
        (WF.stall && WF.stall.active) ||
        (WF.salvage && WF.salvage.active) ||
        (WF.market && WF.market.active))) {
      document.exitPointerLock();
    }

    if (WF.shop && WF.shop.active) {
      WF.shop.update(dt);
      WF.shop.render();
      return;
    }

    /* ← → 匀速转头：键盘用户不看鼠标也能环顾 */
    var tn = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);
    if (tn && WF.world.turn && !WF.ui.isModalOpen()) WF.world.turn(tn * dt * 1.85, 0);

    /* 右键拖动时鼠标贴到屏幕边，就把"还想继续拖"的意图转成持续转动，
       否则拖到边缘就停住（这一步是右键拖动方案的兜底） */
    if (rDrag && !lookLocked && WF.world.turn) {
      var edge = 110, wW = window.innerWidth, wH = window.innerHeight;
      var kx = 0, ky = 0;
      if (rCurX < edge) kx = (1 - rCurX / edge);
      else if (rCurX > wW - edge) kx = -(1 - (wW - rCurX) / edge);
      if (rCurY < edge) ky = (1 - rCurY / edge) * 0.5;
      else if (rCurY > wH - edge) ky = -(1 - (wH - rCurY) / edge) * 0.5;
      if (kx || ky) WF.world.turn(kx * dt * 1.7, ky * dt * 0.9);
    }

    /* 兜底：万一上面那条没赶上（比如刚开面板那一帧），这里再解一次 */
    if (document.pointerLockElement && (WF.ui.isModalOpen() || (WF.shop && WF.shop.active) ||
        (WF.handhold && WF.handhold.active) || (WF.stall && WF.stall.active))) {
      document.exitPointerLock();
    }

    WF.world.update(dt);
    if (WF.net && WF.net.update) WF.net.update(dt, performance.now() / 1000);
    if (WF.handhold && WF.handhold.active) WF.handhold.update(dt);
    if (WF.stall) { WF.stall.update(dt); WF.stall.syncHint(); }
    if (WF.salvage) { WF.salvage.update(dt); WF.salvage.syncHint(); }
    if (WF.shop && WF.shop.syncHint) WF.shop.syncHint(dt);
    updateTouchDoors(dt);
    if (WF.dive && WF.dive.active) {
      if (!paused) WF.dive.update(dt);
    } else if (!paused) {
      WF.fishing.update(dt);
      WF.state.data.stats.playtime += dt;
    }
    WF.world.render(dt);
  }

  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    setTimeout(function () { main.init(); }, 0);
  } else {
    window.addEventListener('DOMContentLoaded', function () { main.init(); });
  }
})();
