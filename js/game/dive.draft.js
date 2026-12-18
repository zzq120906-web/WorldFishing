/* ============================================================
   潜水摸物
   从岸边下水，沿着海床摸东西：珍珠贝、沉船铜件、海胆……
   氧气用完会自动上浮，摸到的东西进鱼护，一样要去鱼市卖。
   ============================================================ */
(function () {
  var D = WF.dive = {};
  D.active = false;
  var U = WF.util;
  var $ = function (id) { return document.getElementById(id); };

  var AIR = 46;             // 秒
  var air = AIR;
  var grp = null;           // 水下这一摊（海床 + 石头 + 战利品）
  var loot = [];
  var home = new THREE.Vector3();
  var yaw = 0, pitch = -0.32;
  var mv = { f: 0, s: 0 };
  var drag = false, lastX = 0, lastY = 0, pid = null, dragDist = 0;
  var t = 0;
  var ray = new THREE.Raycaster();
  var ndc = new THREE.Vector2();
  var bubbleT = 0;

  /* ---------------- 摸得到的东西 ---------------- */
  var KINDS = [
    { id: 'shell', name: '珍珠贝', val: 130, c: '#e6dcc4' },
    { id: 'urchin', name: '海胆', val: 55, c: '#4a3b58' },
    { id: 'bronze', name: '沉船铜件', val: 210, c: '#5f8f74' },
    { id: 'cucumber', name: '海参', val: 85, c: '#3f4a3a' },
    { id: 'bottle', name: '老玻璃瓶', val: 70, c: '#6f9f8f' },
    { id: 'chain', name: '旧锚链', val: 95, c: '#5b5a52' },
    { id: 'coin', name: '锈银币', val: 160, c: '#8a7a55' }
  ];

  function glowTex() {
    var S = 64, cv = document.createElement('canvas');
    cv.width = cv.height = S;
    var g = cv.getContext('2d');
    var rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    rg.addColorStop(0, 'rgba(255,255,255,0.85)');
    rg.addColorStop(0.35, 'rgba(190,235,255,0.35)');
    rg.addColorStop(1, 'rgba(120,200,230,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, S, S);
    return new THREE.CanvasTexture(cv);
  }
  var glowMap = null;

  function makeLoot(kind) {
    var g = new THREE.Group();
    var mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(kind.c), roughness: 0.62, metalness: 0.18 });
    var m;
    if (kind.id === 'shell') {
      var a = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), mat);
      a.scale.set(1.2, 0.55, 1);
      g.add(a);
      var b = a.clone(); b.rotation.x = Math.PI * 0.92; b.position.y = -0.02; g.add(b);
    } else if (kind.id === 'urchin') {
      m = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), mat);
      g.add(m);
      for (var i = 0; i < 9; i++) {
        var sp = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.14, 5), mat);
        sp.position.set(Math.cos(i) * 0.08, Math.sin(i * 1.7) * 0.05, Math.sin(i) * 0.08);
        sp.rotation.set(Math.sin(i) * 0.9, i, Math.cos(i) * 0.9);
        g.add(sp);
      }
    } else if (kind.id === 'bronze') {
      m = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.13, 0.22, 12), mat);
      m.rotation.z = 0.4;
      g.add(m);
      var rim = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.018, 6, 14), mat);
      rim.position.y = 0.11; rim.rotation.x = Math.PI / 2; g.add(rim);
    } else if (kind.id === 'cucumber') {
      m = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), mat);
      m.scale.set(2.2, 0.75, 0.85);
      g.add(m);
    } else if (kind.id === 'bottle') {
      var body = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.26, 12), mat);
      g.add(body);
      var neck = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.05, 0.12, 10), mat);
      neck.position.y = 0.17; g.add(neck);
    } else if (kind.id === 'chain') {
      for (var k = 0; k < 4; k++) {
        var lk = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.018, 6, 12), mat);
        lk.position.set(k * 0.085, 0, 0);
        lk.rotation.set(0, k % 2 ? Math.PI / 2 : 0, 0);
        g.add(lk);
      }
    } else {
      m = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.022, 18), mat);
      m.rotation.x = 0.3;
      g.add(m);
    }
    g.rotation.y = Math.random() * 6.28;

    if (!glowMap) glowMap = glowTex();
    var halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowMap, color: 0xbdf0ff, transparent: true, opacity: 0.8,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    halo.scale.setScalar(0.95);
    halo.position.y = 0.12;
    g.add(halo);
    g.userData.halo = halo;
    return g;
  }

  /* ---------------- 海床 ---------------- */
  function buildFloor(region) {
    var g = new THREE.Group();
    var sandC = region && region.salt ? '#6c6252' : '#6d6a52';
    var floor = new THREE.Mesh(
      new THREE.PlaneGeometry(70, 70, 1, 1),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(sandC), roughness: 0.95, metalness: 0.02 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.45;
    g.add(floor);

    /* 石头 / 水草：给距离感，不然水下就是一张空平面 */
    var rockMat = new THREE.MeshStandardMaterial({ color: '#4b4a44', roughness: 0.9, metalness: 0.02 });
    for (var i = 0; i < 30; i++) {
      var r = 0.25 + Math.random() * 0.75;
      var rock = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), rockMat);
      var a = Math.random() * 6.28, d = 3.2 + Math.random() * 15;
      rock.position.set(home.x + Math.cos(a) * d, -2.45 + r * 0.35, home.z + Math.sin(a) * d);
      rock.rotation.set(Math.random(), Math.random(), Math.random());
      g.add(rock);
    }
    var weedMat = new THREE.MeshStandardMaterial({ color: '#2f4b34', roughness: 0.85, metalness: 0.02, side: THREE.DoubleSide });
    for (var j = 0; j < 26; j++) {
      var h = 0.8 + Math.random() * 1.6;
      var weed = new THREE.Mesh(new THREE.PlaneGeometry(0.22, h, 1, 3), weedMat);
      var aa = Math.random() * 6.28, dd = 2.8 + Math.random() * 16;
      weed.position.set(home.x + Math.cos(aa) * dd, -2.45 + h / 2, home.z + Math.sin(aa) * dd);
      weed.rotation.y = Math.random() * 3.14;
      g.add(weed);
    }

    /* 战利品：撒在 6~22 m 的海床上 */
    loot = [];
    var kinds = KINDS.slice();
    for (var n = 0; n < 14; n++) {
      var kind = kinds[Math.floor(Math.random() * kinds.length)];
      var obj = makeLoot(kind);
      var ang = Math.random() * 6.28, dist = 3.4 + Math.random() * 12;
      obj.position.set(home.x + Math.cos(ang) * dist, -2.38, home.z + Math.sin(ang) * dist);
      obj.userData.kind = kind;
      g.add(obj);
      loot.push(obj);
    }
    /* 一小群游鱼：给水下一点生气 */
    var fMat = new THREE.MeshStandardMaterial({ color: '#9fb6bd', roughness: 0.55, metalness: 0.12 });
    for (var q = 0; q < 26; q++) {
      var fg = new THREE.Group();
      var body = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), fMat);
      body.scale.set(2.4, 0.85, 0.5);
      fg.add(body);
      var tf = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.11, 6), fMat);
      tf.rotation.z = -Math.PI / 2; tf.position.x = -0.20;
      fg.add(tf);
      var rad = 4 + Math.random() * 13;
      var ph = Math.random() * 6.28;
      fg.position.set(home.x + Math.cos(ph) * rad, -2.20 + Math.random() * 0.9, home.z + Math.sin(ph) * rad);
      fg.userData.swim = { rad: rad, ph: ph, spd: 0.12 + Math.random() * 0.18, yb: fg.position.y, dir: Math.random() < 0.5 ? 1 : -1 };
      g.add(fg);
    }
    return g;
  }

  function clearFloor() {
    if (!grp) return;
    WF.world.scene.remove(grp);
    grp.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      if (o.material) { if (o.material.map && o.material.map !== glowMap) o.material.map.dispose(); o.material.dispose(); }
    });
    grp = null;
    loot = [];
  }

  /* ---------------- 进出水 ---------------- */
  D.enter = function () {
    if (D.active) return;
    if (!WF.world || !WF.world.region) return;
    if (WF.ui.isModalOpen()) return;
    if (WF.fishing.state !== 'idle') { WF.ui.toast('先把竿收了才能下水（X 取消钓鱼）', 2000); return; }
    if (WF.shop && WF.shop.active) return;

    var cam = WF.world.camera;
    home.copy(cam.position);
    home.y = -1.62;
    /* 下水点留在离岸 5 m 的水里 */
    var shore = U.shoreZ(WF.world.region, home.x);
    if (home.z < shore + 5) home.z = shore + 5;

    cam.position.copy(home);
    yaw = Math.PI;            // 朝外海
    pitch = -0.30;
    cam.rotation.order = 'YXZ';
    cam.rotation.set(pitch, yaw, 0);

    WF.world.freeCam = true;
    WF.world.setUnderwater(true);
    if (WF.world.rodGroup) WF.world.rodGroup.visible = false;
    WF.world.setFloatVisible(false);
    WF.world.setLineVisible(false);

    grp = buildFloor(WF.world.region);
    WF.world.scene.add(grp);

    air = AIR;
    D.active = true;
    mv.f = 0; mv.s = 0;
    t = 0;
    bubbleT = 0;
    var hud = $('diveHud');
    if (hud) hud.classList.add('show');
    var veil = $('diveVeil');
    if (veil) veil.classList.add('show');
    document.body.classList.add('diving');
    if (WF.ui && WF.ui.syncActs) WF.ui.syncActs();
    WF.state.data.stats.dives = (WF.state.data.stats.dives || 0) + 1;
    WF.state.save();
    WF.ui.toast('下水了：拖动看四周，点一下就能捞', 2600);
    WF.audio.splash && WF.audio.splash(0.9);
  };

  D.surface = function () {
    if (!D.active) return;
    D.active = false;
    clearFloor();
    WF.world.freeCam = false;
    WF.world.setUnderwater(false);
    if (WF.world.rodGroup) WF.world.rodGroup.visible = true;
    var hud = $('diveHud');
    if (hud) hud.classList.remove('show');
    var veil = $('diveVeil');
    if (veil) veil.classList.remove('show');
    document.body.classList.remove('diving');
    if (WF.ui && WF.ui.syncActs) WF.ui.syncActs();
    WF.audio.splash && WF.audio.splash(0.7);
    WF.ui.updateHud();
    WF.ui.toast('上浮回岸边', 1600);
  };

  /* ---------------- 拾取 ---------------- */
  function tryGrab(cx, cy) {
    if (!D.active || !loot.length) return;
    var cam = WF.world.camera;
    ndc.x = (cx / window.innerWidth) * 2 - 1;
    ndc.y = -(cy / window.innerHeight) * 2 + 1;
    ray.setFromCamera(ndc, cam);
    var hits = ray.intersectObjects(loot, true);
    if (!hits.length) return;
    var obj = hits[0].object;
    while (obj && !obj.userData.kind && obj.parent) obj = obj.parent;
    if (!obj || !obj.userData.kind) return;
    var d = obj.position.distanceTo(cam.position);
    if (d > 5.2) { WF.ui.toast('太远了，游近一点', 1400); return; }
    var kind = obj.userData.kind;
    var it = WF.state.addHold({ k: 'loot', name: kind.name, val: Math.round(kind.val * (0.85 + Math.random() * 0.4)), r: 1 });
    if (!it) { WF.ui.toast('鱼护满了，先去鱼市卖货', 2000); return; }
    WF.audio.caught && WF.audio.caught(1);
    WF.ui.toast('捞到 ' + kind.name + '（估价 ¥' + it.val + '）', 2200);
    var idx = loot.indexOf(obj);
    if (idx >= 0) loot.splice(idx, 1);
    if (grp) grp.remove(obj);
    obj.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
    WF.world.spawnRipple(cam.position.x, cam.position.z, 0.5);
  }

  /* ---------------- 输入 ---------------- */
  function bind() {
    var canvas = document.getElementById('game');
    if (!canvas) return;
    canvas.addEventListener('pointerdown', function (e) {
      if (!D.active) return;
      drag = true; pid = e.pointerId; dragDist = 0;
      lastX = e.clientX; lastY = e.clientY;
      e.preventDefault();
    });
    window.addEventListener('pointermove', function (e) {
      if (!D.active || !drag || e.pointerId !== pid) return;
      var dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      dragDist += Math.abs(dx) + Math.abs(dy);
      yaw -= dx * 0.0032;
      pitch = U.clamp(pitch - dy * 0.0026, -1.15, 0.85);
    });
    window.addEventListener('pointerup', function (e) {
      if (!D.active) return;
      if (drag && e.pointerId === pid) {
        drag = false;
        /* 轻点 = 捞，拖动 = 看 */
        if (dragDist < 10) tryGrab(e.clientX, e.clientY);
      }
      pid = null;
    });
    window.addEventListener('keydown', function (e) {
      if (!D.active) return;
      var k = e.key.toLowerCase();
      if (k === 'w' || k === 'arrowup') mv.f = 1;
      else if (k === 's' || k === 'arrowdown') mv.f = -1;
      else if (k === 'a' || k === 'arrowleft') mv.s = -1;
      else if (k === 'd' || k === 'arrowright') mv.s = 1;
      /* R 由 main.js 统一处理（下水/上浮），这里不重复响应，否则会上浮后立刻又下水 */
    });
    window.addEventListener('keyup', function (e) {
      if (!D.active) return;
      var k = e.key.toLowerCase();
      if (k === 'w' || k === 'arrowup' || k === 's' || k === 'arrowdown') mv.f = 0;
      if (k === 'a' || k === 'arrowleft' || k === 'd' || k === 'arrowright') mv.s = 0;
    });
    var up = $('btnSurface');
    if (up) up.onclick = function () { WF.audio.click(); D.surface(); };
  }

  /* ---------------- 每帧 ---------------- */
  D.update = function (dt) {
    if (!D.active) return;
    t += dt;
    var cam = WF.world.camera;
    var spd = 3.1;
    var fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    var rx = Math.cos(yaw), rz = -Math.sin(yaw);
    var nx = cam.position.x + (fx * mv.f + rx * mv.s) * spd * dt;
    var nz = cam.position.z + (fz * mv.f + rz * mv.s) * spd * dt;
    /* 不许游到岸上去，也不许离下水点太远 */
    var shore = U.shoreZ(WF.world.region, nx);
    if (nz < shore + 1.6) nz = shore + 1.6;
    var dd = Math.sqrt((nx - home.x) * (nx - home.x) + (nz - home.z) * (nz - home.z));
    if (dd > 24) {
      nx = home.x + (nx - home.x) / dd * 24;
      nz = home.z + (nz - home.z) / dd * 24;
    }
    cam.position.x += (nx - cam.position.x) * Math.min(1, dt * 8);
    cam.position.z += (nz - cam.position.z) * Math.min(1, dt * 8);
    cam.position.y = -1.62 + Math.sin(t * 0.9) * 0.045;
    cam.rotation.set(pitch, yaw, Math.sin(t * 0.7) * 0.012);

    /* 氧气 */
    air -= dt;
    if (air <= 0) { WF.ui.toast('氧气见底，被水推回岸边', 2400); D.surface(); return; }
    var pct = Math.max(0, air / AIR);
    var fill = $('diveAirFill'), txt = $('diveAirTxt');
    if (fill) {
      fill.style.width = (pct * 100).toFixed(1) + '%';
      fill.style.background = pct > 0.35 ? 'linear-gradient(90deg,#5fd6c6,#a8f0d0)' : 'linear-gradient(90deg,#ff8a5b,#ffd36a)';
    }
    if (txt) txt.textContent = Math.ceil(air) + 's';
    var dep = $('diveDepth');
    if (dep) dep.textContent = '水深 ' + Math.abs(cam.position.y).toFixed(1) + ' m · 离海床 ' + Math.abs(-2.45 - cam.position.y).toFixed(1) + ' m';

    /* 战利品呼吸光 + 上浮气泡 */
    for (var i = 0; i < loot.length; i++) {
      var o = loot[i];
      var hl = o.userData.halo;
      if (hl) {
        hl.material.opacity = 0.55 + Math.sin(t * 2.2 + i) * 0.20;
        hl.scale.setScalar(1.0 + Math.sin(t * 1.7 + i) * 0.14);
      }
      o.position.y = -2.38 + Math.sin(t * 1.1 + i * 0.7) * 0.02;
    }
    if (grp) {
      for (var fi = 0; fi < grp.children.length; fi++) {
        var fc = grp.children[fi];
        if (!fc.userData || !fc.userData.swim) continue;
        var sw = fc.userData.swim;
        sw.ph += sw.spd * dt * sw.dir;
        fc.position.x = home.x + Math.cos(sw.ph) * sw.rad;
        fc.position.z = home.z + Math.sin(sw.ph) * sw.rad;
        fc.position.y = sw.yb + Math.sin(t * 1.4 + sw.rad) * 0.10;
        fc.rotation.y = -sw.ph + (sw.dir > 0 ? 0 : Math.PI);
        fc.rotation.z = Math.sin(t * 3.0 + sw.rad) * 0.10;
      }
    }
    bubbleT -= dt;
    if (bubbleT <= 0) {
      bubbleT = 0.55;
      WF.world.spawnRipple(cam.position.x + (Math.random() - 0.5) * 2, cam.position.z + (Math.random() - 0.5) * 2, 0.35);
    }
  };

  D.init = bind;
})();
