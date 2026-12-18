/* ============================================================
   沉船打捞 · 打捞站
   金币的唯一大去处，也是"钓鱼—卖鱼—再投资—钓更好的鱼"这条闭环的加速器。

   玩法：
   · 岸边有一台真的绞盘，走近按 E 进站
   · 五档沉船货箱，档位越高越贵，出的东西越好
   · 开出来四类东西：沉船饵（拉高出货率）、鱼竿（还没买的那档）、金币、船徽（收藏）
   · 钓鱼时偶尔会钓上"沉船坐标"，一张坐标 = 免费绞一箱

   保底：连着开九次都是普通金币，第十次必出真东西。
   ============================================================ */
(function () {
  var U = WF.util;
  var S = WF.salvage = {};
  S.active = false;

  var $ = function (id) { return document.getElementById(id); };
  var grp = null;                // 岸上的打捞站
  var front = new THREE.Vector3();   // 站前站位
  var NEAR = 5.2;
  var winch = null;              // 绞盘卷筒（会转）
  var busy = false;
  var timers = [];
  var lastDrop = null;

  function money(n) { return '¥' + U.formatMoney(n); }
  function rkOf(r) { return (WF.RARITY && WF.RARITY[r]) || { name: '普通', color: '#cfd7de', stars: 1 }; }

  function std(color, rough, metal) {
    return new THREE.MeshStandardMaterial({
      color: color, roughness: rough === undefined ? 0.86 : rough,
      metalness: metal === undefined ? 0.02 : metal
    });
  }
  function later(ms, fn) {
    var id = setTimeout(function () {
      var k = timers.indexOf(id); if (k >= 0) timers.splice(k, 1);
      fn();
    }, ms);
    timers.push(id);
    return id;
  }
  function clearTimers() {
    for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]);
    timers.length = 0;
  }

  /* ---------------- 岸上的打捞站 ---------------- */
  S.buildExterior = function (reg, camPos) {
    var root = new THREE.Group();     // 世界里的落点（位置 / 朝向）
    var g = new THREE.Group();        // 站体本体，整体压低一点贴着沙滩
    g.position.y = -0.66;
    root.add(g);
    var region = reg || WF.world.region;

    var wood = std('#6e5640', 0.88);
    var woodDark = std('#4a3626', 0.92);
    var wood2 = std('#87694a', 0.84);
    var iron = std('#3a3f44', 0.55, 0.72);
    var rust = std('#7a4a30', 0.86, 0.24);
    var rope = std('#8d7a52', 0.96);
    wood.emissive = new THREE.Color('#1d150e');
    wood2.emissive = new THREE.Color('#221a11');
    woodDark.emissive = new THREE.Color('#140f09');

    var bx = camPos.x - 14.2, bz = camPos.z + 3.4;
    /* 四点取地形高的最大值当基准，桩脚才不会有一半悬在水里 */
    var gy = -1e9;
    for (var pi = 0; pi < 2; pi++) {
      for (var pj = 0; pj < 2; pj++) {
        var wx = bx + (-1.35 + pi * 2.7), wz = bz + (-0.95 + pj * 1.9);
        gy = Math.max(gy, U.heightAt(region, wx, wz));
      }
    }
    gy += 0.06;
    root.position.set(bx, gy, bz);
    root.rotation.y = Math.PI * 0.62;      // 斜对着岸，玩家从钓点回头就能看见

    /* 平台：四条桩 + 厚木台面 */
    for (var i = 0; i < 2; i++) {
      for (var j = 0; j < 2; j++) {
        var pile = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 2.4, 8), woodDark);
        pile.position.set(-1.35 + i * 2.7, 0.30, -0.95 + j * 1.9);
        pile.castShadow = pile.receiveShadow = true;
        g.add(pile);
      }
    }
    var deck = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.16, 2.5), wood2);
    deck.position.set(0, 1.40, 0);
    deck.castShadow = deck.receiveShadow = true;
    g.add(deck);
    /* 上台的踏步：没有它这平台就像个高脚凳 */
    for (var st = 0; st < 4; st++) {
      var sy = 0.30 + st * 0.34;
      var sz = -1.32 - (3 - st) * 0.36;
      var stp = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.12, 0.38), wood2);
      stp.position.set(0, sy, sz);
      stp.castShadow = stp.receiveShadow = true;
      g.add(stp);
      [-0.50, 0.50].forEach(function (lx) {
        var stpLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, sy, 6), woodDark);
        stpLeg.position.set(lx, sy / 2, sz + 0.12);
        stpLeg.castShadow = true;
        g.add(stpLeg);
      });
    }
    /* 台面横纹压条 */
    for (var b = 0; b < 4; b++) {
      var bat = new THREE.Mesh(new THREE.BoxGeometry(3.24, 0.035, 0.07), woodDark);
      bat.position.set(0, 1.49, -0.95 + b * 0.62);
      bat.receiveShadow = true;
      g.add(bat);
    }
    /* 两侧矮栏 */
    [-1.60, 1.60].forEach(function (sx) {
      var rail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 2.4), woodDark);
      rail.position.set(sx, 1.94, 0);
      rail.castShadow = true;
      g.add(rail);
      for (var r = 0; r < 3; r++) {
        var post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.56, 0.08), woodDark);
        post.position.set(sx, 1.66, -0.9 + r * 0.9);
        g.add(post);
      }
    });

    /* 绞盘：底座 + 两侧支架 + 卷筒 + 摇柄 */
    var base = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.22, 0.62), woodDark);
    base.position.set(0, 1.58, -0.62);
    base.castShadow = base.receiveShadow = true;
    g.add(base);
    [-0.34, 0.34].forEach(function (sx) {
      var cheek = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.62, 0.5), wood);
      cheek.position.set(sx, 1.95, -0.62);
      cheek.castShadow = true;
      g.add(cheek);
    });
    winch = new THREE.Group();
    var drum = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.58, 16), iron);
    drum.rotation.z = Math.PI / 2;
    drum.castShadow = true;
    winch.add(drum);
    /* 卷筒上缠的绳子 */
    for (var wc = 0; wc < 5; wc++) {
      var coil = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.026, 8, 20), rope);
      coil.rotation.y = Math.PI / 2;
      coil.position.x = -0.20 + wc * 0.10;
      winch.add(coil);
    }
    /* 摇柄 */
    var crankArm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.44, 0.05), iron);
    crankArm.position.set(0.40, 0.22, 0);
    winch.add(crankArm);
    var knob = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.14, 10), wood2);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(0.40, 0.44, 0.09);
    winch.add(knob);
    winch.position.set(0, 1.95, -0.62);
    g.add(winch);

    /* 从卷筒伸到台边、再垂进水里的缆绳 */
    var cable1 = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.5, 6), rope);
    cable1.rotation.x = Math.PI / 2;
    cable1.position.set(0, 2.02, 0.32);
    g.add(cable1);
    var cable2 = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.6, 6), rope);
    cable2.position.set(0, 0.9, 1.06);
    g.add(cable2);
    var hook = new THREE.Mesh(new THREE.TorusGeometry(0.10, 0.022, 8, 14, Math.PI * 1.4), iron);
    hook.position.set(0, -0.42, 1.06);
    hook.rotation.y = Math.PI / 2;
    g.add(hook);

    /* 堆在台上的货箱：两只立着、一只斜开盖 */
    function crate(x, y, z, ry, open, sc) {
      var cg = new THREE.Group();
      sc = sc || 1;
      var body = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.62, 0.66), wood);
      body.position.y = 0.31;
      body.castShadow = body.receiveShadow = true;
      cg.add(body);
      /* 铁箍 */
      [-0.28, 0.28].forEach(function (zz) {
        var band = new THREE.Mesh(new THREE.BoxGeometry(0.90, 0.075, 0.70), rust);
        band.position.set(0, 0.31 + zz, 0);
        cg.add(band);
      });
      /* 盖 */
      var lid = new THREE.Group();
      var lidMesh = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.09, 0.68), wood2);
      lidMesh.position.set(0, 0.03, 0.34);
      lidMesh.castShadow = true;
      lid.add(lidMesh);
      var hingeY = 0.62;
      if (open) { lid.position.set(0, hingeY, -0.33); lid.rotation.x = -1.15; }
      else { lid.position.set(0, hingeY + 0.02, -0.02); lid.rotation.x = 0.04; }
      cg.add(lid);
      /* 箱内一点暗底，开盖时不至于看穿 */
      var inner = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.06, 0.58), std('#221a13', 0.98));
      inner.position.y = 0.56;
      cg.add(inner);
      cg.position.set(x, y, z);
      cg.rotation.y = ry;
      cg.scale.setScalar(sc);
      g.add(cg);
      return cg;
    }
    crate(1.00, 1.48, 0.42, 0.24, false, 1.0);
    crate(1.02, 2.10, 0.46, -0.16, false, 0.72);
    crate(-1.05, 1.48, 0.58, -0.30, false, 0.88);

    /* 靠栏的旧铁锚 */
    var shank = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.05, 8), rust);
    shank.rotation.z = 0.32;
    shank.position.set(1.34, 1.98, -0.72);
    shank.castShadow = true;
    g.add(shank);
    var armL = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.05, 8, 14, Math.PI), rust);
    armL.position.set(1.18, 1.52, -0.72);
    armL.rotation.z = Math.PI;
    g.add(armL);
    var stock = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.055, 0.055), rust);
    stock.position.set(1.44, 2.46, -0.72);
    stock.rotation.z = 0.32;
    g.add(stock);

    /* 招牌：木牌 + 铁链吊在两根柱子上 */
    [-1.54, 1.54].forEach(function (sx) {
      var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.085, 2.5, 8), woodDark);
      pole.position.set(sx, 2.55, -1.15);
      pole.castShadow = true;
      g.add(pole);
    });
    var beam = new THREE.Mesh(new THREE.BoxGeometry(3.34, 0.14, 0.16), woodDark);
    beam.position.set(0, 3.72, -1.15);
    beam.castShadow = true;
    g.add(beam);
    /* 招牌：一块刷了漆的木板，字直接画在贴图上——
       以前用「木板 + 透明文字平面」两片叠，透明片比板宽四倍，字直接飘到板外面去了 */
    var signMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.94, 0.60),
      new THREE.MeshBasicMaterial({ map: makeSignBoard('沉船打捞'), transparent: true }));
    signMesh.position.set(0, 3.14, -1.066);
    g.add(signMesh);
    /* 牌背（从背面看也是块板，不是一张纸） */
    var signBack = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.62, 0.05), woodDark);
    signBack.position.set(0, 3.14, -1.10);
    g.add(signBack);

    /* 两盏马灯（暖光，是这一带唯一的亮处） */
    var glassMat = new THREE.MeshStandardMaterial({
      color: '#ffd8a0', emissive: '#ff9b3d', emissiveIntensity: 1.15, roughness: 0.35
    });
    [-1.30, 1.30].forEach(function (sx) {
      var cage = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.24, 10, 1, true), iron);
      cage.position.set(sx, 2.72, -0.92);
      g.add(cage);
      var gl = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), glassMat);
      gl.position.set(sx, 2.72, -0.92);
      g.add(gl);
      var cap = new THREE.Mesh(new THREE.ConeGeometry(0.10, 0.09, 10), iron);
      cap.position.set(sx, 2.87, -0.92);
      g.add(cap);
      var pl = new THREE.PointLight(0xffac66, 7.0, 11, 2);
      pl.position.set(sx, 2.70, -0.80);
      g.add(pl);
    });

    /* 地上散落的浮球和木屑 */
    for (var f = 0; f < 5; f++) {
      var ball = new THREE.Mesh(new THREE.SphereGeometry(0.13 + Math.random() * 0.05, 10, 8),
        std(['#c4553c', '#d8b04a', '#4a7a86'][f % 3], 0.8));
      ball.position.set(-1.9 + Math.random() * 3.8, 0.14, 1.5 + Math.random() * 1.4);
      ball.castShadow = true;
      g.add(ball);
    }

    front.set(bx + Math.sin(Math.PI * 0.62) * 2.6, 0, bz + Math.cos(Math.PI * 0.62) * 2.6);

    grp = root;
    return root;
  };

  /* 招牌贴图：木底 + 深色描边 + 手写感的大字，一次画进一张图 */
  function makeSignBoard(text) {
    var w = 768, h = 238;
    var cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    var g = cv.getContext('2d');
    var grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#c6a374');
    grad.addColorStop(0.5, '#b08a58');
    grad.addColorStop(1, '#8d6a3f');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    /* 木纹 */
    for (var i = 0; i < 90; i++) {
      var y = Math.random() * h;
      g.strokeStyle = 'rgba(90,60,30,' + (0.04 + Math.random() * 0.10).toFixed(3) + ')';
      g.lineWidth = 0.8 + Math.random() * 2.6;
      g.beginPath();
      g.moveTo(0, y);
      for (var x = 0; x < w; x += 24) g.lineTo(x, y + Math.sin(x * 0.02 + i) * 3);
      g.stroke();
    }
    /* 边框 */
    g.strokeStyle = 'rgba(52,32,14,.85)';
    g.lineWidth = 7;
    g.strokeRect(9, 9, w - 18, h - 18);
    g.strokeStyle = 'rgba(255,236,196,.20)';
    g.lineWidth = 2;
    g.strokeRect(17, 17, w - 34, h - 34);
    /* 字：手动排版，字间距拉大一点 */
    var chars = text.split('');
    var fs = 128;
    g.font = 'bold ' + fs + 'px "Noto Serif SC", "Songti SC", "STSong", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    var gap = 26;
    var total = 0;
    chars.forEach(function (c) { total += g.measureText(c).width + gap; });
    total -= gap;
    var cx = (w - total) / 2;
    chars.forEach(function (c) {
      var cw = g.measureText(c).width;
      g.fillStyle = 'rgba(20,12,4,.55)';
      g.fillText(c, cx + cw / 2 + 3, h / 2 + 6);
      g.fillStyle = '#26180a';
      g.fillText(c, cx + cw / 2, h / 2 + 2);
      cx += cw + gap;
    });
    var tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    return tex;
  }

  function makeTextPlane(text, w, h, color, bg) {
    var cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    var ctx = cv.getContext('2d');
    ctx.fillStyle = bg || 'rgba(0,0,0,0)';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = color || '#fff';
    ctx.font = 'bold ' + Math.round(h * 0.62) + 'px "Noto Serif SC", "Songti SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + 2);
    var tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    var m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    return new THREE.Mesh(new THREE.PlaneGeometry(w / h, 1), m);
  }

  S._group = function () { return grp; };
  S.near = function () {
    if (!grp || !WF.world || !WF.world.camera) return 999;
    var c = WF.world.camera.position;
    var dx = c.x - front.x, dz = c.z - front.z;
    return Math.sqrt(dx * dx + dz * dz);
  };
  S.here = function () { return S.near() < NEAR; };
  S.hintFar = function () {
    if (!grp) return;
    var d = S.near();
    WF.ui.toast('打捞站在' + (d > 40 ? '岸边靠里的平台上，往回走一段' : '左手边那个亮着马灯的木台') + '（剩 ' + Math.round(d) + ' m）', 2600);
  };

  /* ---------------- 掉落 ---------------- */
  /* 给钓鱼逻辑调：钓上鱼的时候有概率捞到一张沉船坐标 */
  S.ticket = function (n) {
    WF.state.addTicket(n || 1);
    if (S.active) render();
    return true;
  };
  S.tryTicketFromCatch = function (rarity) {
    var p = 0.055 + (rarity || 0) * 0.028;
    if (Math.random() > p) return false;
    S.ticket(1);
    /* 延后一点再提示：收获卡还在屏幕上，太早弹 toast 会被盖掉 */
    later(1400, function () { WF.ui.toast('捞到一张沉船坐标 · 打捞站可以免费绞一箱', 3200); });
    if (WF.audio && WF.audio.coin) WF.audio.coin();
    return true;
  };

  /* ---------- 掉落池：只出"沉船里才有"的东西 ----------
     一分钱、一粒饵都不给：打捞花的钱要靠卖鱼、卖遗物赚回来，
     而箱子里给的是进度（改装 / 日志 / 图鉴）和一次性的大件（遗物）。 */
  function relicPool(c) {
    return WF.RELICS.filter(function (r) {
      return r.tier <= c.tier && WF.state.relicQ(r.id) < 1;
    });
  }
  function modPool(c) {
    return WF.SALVAGE_MODS.filter(function (m) {
      return m.tier <= c.tier && !WF.state.modOwned(m.id);
    });
  }
  function pagePool() {
    return WF.LOG_PAGES.filter(function (p) { return !WF.state.hasPage(p.id); });
  }
  function abyssPool() {
    return WF.FISH.filter(function (f) { return f.wreck; });
  }
  function chartPool() {
    return (WF.CHARTS || []).filter(function (c) { return !WF.state.hasChart(c.id); });
  }
  function letterPool() {
    return (WF.LETTERS || []).filter(function (l) { return !WF.state.hasLetter(l.id); });
  }

  /* 已装上的改装件，合成一组作业参数修正 */
  function mods() {
    var m = { half: 0, band: 0, snap: 0, blip: 0, need: 0 };
    (WF.SALVAGE_MODS || []).forEach(function (x) {
      if (!WF.state.modOwned(x.id)) return;
      var e = x.eff || {};
      if (e.half) m.half = Math.max(m.half, e.half);
      if (e.band) m.band = Math.max(m.band, e.band);
      if (e.snap) m.snap = Math.max(m.snap, e.snap);
      if (e.blip) m.blip = Math.max(m.blip, e.blip);
      if (e.need) m.need = Math.min(m.need, e.need);
    });
    return m;
  }

  /* 一箱掉一样，种类按箱子权重抽 */
  S.roll = function (c, opt) {
    opt = opt || {};
    var d = WF.state.data;

    /* 暗舱：用整套藏宝图 + 潜水费开的门。里面没有随机性 —— 必出一件高档遗物
       （残损品相）+ 一页日志。图会在开完以后消失，所以这是"攒四张换一件定向收藏"的兑现口。 */
    if (opt.chartHome) {
      var cp = WF.RELICS.filter(function (r) { return r.tier >= 3 && WF.state.relicQ(r.id) < 0; });
      if (!cp.length) cp = WF.RELICS.filter(function (r) { return r.tier >= 3 && WF.state.relicQ(r.id) < 1; });
      if (!cp.length) cp = WF.RELICS.filter(function (r) { return r.tier >= 3; });
      var cr = cp[Math.floor(Math.random() * cp.length)];
      var stC = WF.state.setRelic(cr.id, 0);
      var outC = { kind: 'relic', crate: c.id, tier: 4, integ: 1, relic: cr.id,
        relicName: cr.name, q: 0, value: cr.bad, chartHome: true,
        dup: (stC === 'dup') };
      var pp = pagePool();
      if (pp.length) { WF.state.addPage(pp[0].id); outC.extraPage = pp[0]; }
      d.salvagePity = 0;
      d.salvageCount = (d.salvageCount || 0) + 1;
      WF.state.pushSalvageLog({ crate: c.id, name: '暗舱', kind: 'relic',
        text: cr.name + ' · 残损（按图进舱）', ts: Date.now() });
      WF.state.save();
      return outC;
    }

    var pools = {
      relic: relicPool(c), mod: modPool(c), page: pagePool(), abyss: abyssPool(),
      chart: chartPool(), letter: letterPool()
    };
    var w = c.odds || {};
    var keys = ['relic', 'mod', 'page', 'abyss', 'chart', 'letter'];
    var pity = d.salvagePity || 0;
    var ww = [], tot = 0;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var wv = pools[k].length ? (w[k] || 0) : 0;
      /* 保底生效时先不给"已经见过"的鱼获，把机会让给还没集齐的几类 */
      if (k === 'abyss' && pity >= (WF.SALVAGE_PITY || 4) &&
        (pools.relic.length || pools.mod.length || pools.page.length)) wv = 0;
      /* 连捞暗舱：遗物与藏宝图的权重抬一截，改装件往后站 */
      if (opt.deep) {
        if (k === 'relic') wv *= 1.55;
        else if (k === 'chart') wv *= 1.4;
        else if (k === 'mod') wv *= 0.6;
      }
      ww.push(wv); tot += wv;
    }
    if (!tot) {
      /* 这条船的舱已经摸空了（连捞时可能遇上）：
         给一兜能论斤卖的破铜烂铁，按箱价的两成半折算，绝不让人白花一笔 */
      var sc = Math.max(40, Math.round(c.price * 0.25 / 10) * 10);
      WF.state.addCoins(sc);
      d.salvageCount = (d.salvageCount || 0) + 1;
      WF.state.pushSalvageLog({ crate: c.id, name: '空舱', kind: 'scrap',
        text: '沉船残件 · 论斤卖了 ' + money(sc), ts: Date.now() });
      WF.state.save();
      return { kind: 'scrap', crate: c.id, tier: c.tier, scrap: sc };
    }

    var r = Math.random() * tot, acc = 0, kind = keys[0];
    for (var j = 0; j < keys.length; j++) {
      acc += ww[j];
      if (r <= acc) { kind = keys[j]; break; }
    }
    var pool = pools[kind];
    var pick = pool[Math.floor(Math.random() * pool.length)];
    var integ = opt.integ == null ? 1 : opt.integ;
    var out = { kind: kind, crate: c.id, tier: c.tier, integ: integ, deep: opt.deep || 0 };
    var isNew = false;

    if (kind === 'relic') {
      /* 品相由"打得多漂亮"决定：三段全绿必出完好，打得糙多半是残损。
         集齐五封信以后，完好判定再加 8%（信件加成）。 */
      var lk = opt.luck || 1;
      var q = (integ >= 0.995 ||
        Math.random() < 0.10 + 0.78 * integ * lk + WF.state.letterLuck()) ? 1 : 0;
      var st = WF.state.setRelic(pick.id, q);
      out.relic = pick.id; out.relicName = pick.name; out.q = q;
      out.dup = (st === 'dup'); out.upgrade = (st === 'better');
      out.value = q >= 1 ? pick.good : pick.bad;
      isNew = (st !== 'dup');
    } else if (kind === 'mod') {
      WF.state.addMod(pick.id);
      out.mod = pick.id; out.modName = pick.name; out.modKind = pick.kind; out.modDesc = pick.desc;
      isNew = true;
    } else if (kind === 'page') {
      WF.state.addPage(pick.id);
      out.page = pick.id; out.pageN = pick.n; out.pageName = pick.title; out.pageText = pick.text;
      isNew = true;
    } else if (kind === 'chart') {
      WF.state.addChart(pick.id);
      out.chart = pick.id; out.chartN = pick.n; out.chartName = pick.name; out.chartText = pick.text;
      isNew = true;
      if (WF.state.chartFull()) later(600, function () {
        WF.ui.toast('四张图拼齐了 · 打捞站可以「按图进暗舱」了', 3600);
      });
    } else if (kind === 'letter') {
      WF.state.addLetter(pick.id);
      out.letter = pick.id; out.letterN = pick.n; out.letterFrom = pick.from; out.letterTo = pick.to;
      out.letterText = pick.text;
      isNew = true;
    } else {
      var size = WF.rollSize(pick, 0.15);
      var res = WF.state.recordCatch(pick, size);
      out.fish = pick.id; out.fishName = pick.name; out.len = size.len; out.wt = size.wt;
      out.value = res.value; out.full = res.full; out.firstFish = res.first;
      isNew = res.first;
    }

    if (isNew) d.salvagePity = 0;
    else d.salvagePity = (d.salvagePity || 0) + 1;
    d.salvageCount = (d.salvageCount || 0) + 1;

    var dc = WF.CRATE_BY_ID[c.id];
    WF.state.pushSalvageLog({
      crate: c.id, name: dc ? dc.name : '', kind: out.kind,
      text: dropText(out).t, ts: Date.now()
    });
    WF.state.save();
    return out;
  };

  /* 日志条上的一行字 */
  function dropText(out) {
    if (out.kind === 'relic') return { t: out.relicName + (out.q >= 1 ? ' · 完好' : ' · 残损') };
    if (out.kind === 'mod') return { t: out.modName };
    if (out.kind === 'page') return { t: '日志 第' + out.pageN + ' 页' };
    if (out.kind === 'chart') return { t: '藏宝图 · 第' + out.chartN + ' 角' };
    if (out.kind === 'letter') return { t: '船员的信 · 第' + out.letterN + ' 封' };
    if (out.kind === 'abyss') return { t: out.fishName + ' ' + out.len + ' cm' };
    if (out.kind === 'scrap') return { t: '残件 · 论斤 ' + money(out.scrap) };
    return { t: '空舱' };
  }

  /* 遗物图标：手写的线描，铜色描边，跟 UI 版画的调子一致 */
  var RELIC_ART = {
    bell: '<path d="M12 3v3M12 3a1 1 0 0 0 0 0"/><path d="M6.2 15.5c0-4.2 2.2-7.2 5.8-7.2s5.8 3 5.8 7.2c0 .7-.5 1.1-1.1 1.1H7.3c-.6 0-1.1-.4-1.1-1.1z"/><path d="M5 16.6h14"/><circle cx="12" cy="19" r="1.5"/>',
    bottle: '<path d="M10.2 3h3.6v3.4l2.1 2.6v11.2a1.2 1.2 0 0 1-1.2 1.2H9.3a1.2 1.2 0 0 1-1.2-1.2V9l2.1-2.6z"/><path d="M8.6 13.2h6.8"/>',
    compass: '<circle cx="12" cy="12" r="8.2"/><circle cx="12" cy="12" r="1.1"/><path d="M12 12l4.2-4.2M12 12l-3 4.4"/>',
    plate: '<circle cx="12" cy="12" r="8.4"/><circle cx="12" cy="12" r="5.2"/>',
    watch: '<circle cx="12" cy="13.4" r="7"/><path d="M10.6 4h2.8v2.6h-2.8z"/><path d="M12 13.4v-3.4M12 13.4l2.6 1.6"/>',
    spyglass: '<path d="M3.4 10.2l4.2-2.2 12 3.2-1.6 4.6-12-3.2z"/><path d="M7.6 8l1.2 5.2"/>',
    sextant: '<path d="M4.4 17.6a10 10 0 0 1 15.2 0"/><path d="M12 17.6L19.6 7.4"/><path d="M9.4 12.4h4.4"/>',
    figurehead: '<path d="M3.6 12.2c3.2-4.4 8.6-4.6 11.4-1.4l4 1.4-4 1.4c-2.8 3.2-8.2 3-11.4-1.4z"/><circle cx="6.6" cy="11.6" r=".8"/><path d="M15 12.2l3 3.4"/>',
    lamp: '<path d="M8.6 7.4h6.8l1.4 3.2v7.2a1.4 1.4 0 0 1-1.4 1.4H8.6a1.4 1.4 0 0 1-1.4-1.4v-7.2z"/><path d="M9.4 7.4V5.6h5.2v1.8"/><path d="M12 4V2.6"/><path d="M12 10.4v4.6"/>',
    whistle: '<path d="M4.2 12.6a6 6 0 0 1 6-6h3.2l1.4 3h4.2v3.4h-4.4a6 6 0 0 1-6 4.2 6 6 0 0 1-4.4-4.6z"/><circle cx="9.4" cy="12.6" r="1.7"/><path d="M14.6 16.2c1.6 1 3.4 1 4.6.4"/>',
    doll: '<circle cx="12" cy="6.6" r="3"/><path d="M9 10.2h6l1.4 5.4-1.8 5.2h-5.2l-1.8-5.2z"/><path d="M9 11.4l-2.2 3.4M15 11.4l2.4 1.2"/>',
    photo: '<rect x="3.6" y="5.4" width="16.8" height="13.2" rx="1.2"/><path d="M6.4 15.8l3.2-3.6 2.6 2.6 2-2.2 3.4 3.2"/><circle cx="9" cy="9.4" r="1.1"/>',
    medal: '<circle cx="12" cy="14.6" r="4.6"/><path d="M9.2 10.2L7 3.2h3l2 4.2 2-4.2h3l-2.2 7"/><path d="M12 12.6v4"/>',
    eye: '<path d="M2.8 12c3-4.6 6-6.6 9.2-6.6s6.2 2 9.2 6.6c-3 4.6-6 6.6-9.2 6.6S5.8 16.6 2.8 12z"/><circle cx="12" cy="12" r="3.4"/><circle cx="12" cy="12" r=".9"/>'
  };
  function relicArt(key) {
    var p = RELIC_ART[key] || RELIC_ART.bell;
    return '<svg class="sv-relic-art" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';
  }

  function lootTag(o) {
    if (o.kind === 'relic') return '遗物';
    if (o.kind === 'mod') return '改装件';
    if (o.kind === 'page') return '航海日志';
    if (o.kind === 'chart') return '藏宝图残片';
    if (o.kind === 'letter') return '船员的信';
    if (o.kind === 'abyss') return '沉船鱼获';
    if (o.kind === 'scrap') return '沉船残件';
    return '空舱';
  }

  function lootBody(o, c) {
    if (o.kind === 'relic') {
      var r = WF.RELIC_BY_ID[o.relic] || {};
      return '<div class="sv-relic">' + relicArt(r.icon) +
        '<div class="sv-relic-txt"><b>' + o.relicName + '</b>' +
        '<span class="q' + (o.q >= 1 ? ' good' : '') + '">' + (o.q >= 1 ? '完好' : '残损') + '</span>' +
        '<i>估价 ' + money(o.value) + (o.dup ? ' · 已有同品相' : '') + '</i></div></div>' +
        '<div class="sv-loot-sub">' + (r.desc || '') + '</div>' +
        '<div class="sv-loot-hint">去处：收进藏品柜，在柜子里能当场卖给收藏家。</div>';
    }
    if (o.kind === 'mod') {
      return '<div class="sv-loot-main" style="color:#8fd0c0">' + o.modName + '</div>' +
        '<div class="sv-loot-sub">' + (o.modDesc || '') + '</div>' +
        '<div class="sv-loot-hint">已装到绞盘台上，下次打捞直接生效。</div>';
    }
    if (o.kind === 'page') {
      return '<div class="sv-loot-main" style="color:#d8e0e8">第 ' + o.pageN + ' 页 · ' + o.pageName + '</div>' +
        '<div class="sv-page">' + o.pageText + '</div>' +
        '<div class="sv-loot-hint">六页里有 ' + WF.state.pageCount() + ' 页，在藏品柜里按顺序读是一段完整的航程。</div>';
    }
    if (o.kind === 'chart') {
      var cn = WF.state.chartCount(), ct = (WF.CHARTS || []).length;
      return '<div class="sv-loot-main" style="color:#e8d2a0">' + o.chartName + '</div>' +
        '<div class="sv-page">' + o.chartText + '</div>' +
        '<div class="sv-loot-hint">' + cn + '/' + ct + ' 张拼在一起是一张完整的图 ——' +
        (cn >= ct ? '已经拼齐，回到绞盘就能「按图进暗舱」。' : '还差 ' + (ct - cn) + ' 张。') + '</div>';
    }
    if (o.kind === 'letter') {
      var ln = WF.state.letterCount(), lt = (WF.LETTERS || []).length;
      return '<div class="sv-loot-main" style="color:#cfd8e2">第 ' + o.letterN + ' 封 · ' + o.letterFrom + '</div>' +
        '<div class="sv-page">' + o.letterText + '</div>' +
        '<div class="sv-loot-hint">写给：' + o.letterTo + '　·　已集 ' + ln + '/' + lt +
        ' 封' + (ln >= lt ? '，今后捞上的遗物更容易是完好品相。' : '。') + '</div>';
    }
    if (o.kind === 'abyss') {
      var fi = WF.FISH_BY_ID[o.fish] || {};
      var rk = (WF.RARITY && WF.RARITY[fi.rarity]) || { name: '普通', color: '#cfd7de' };
      return '<div class="sv-loot-main" style="color:#a8c8e8">' + o.fishName + '</div>' +
        '<div class="sv-metrics"><span>' + o.len + ' cm</span><span>' + o.wt + ' kg</span>' +
        '<span style="color:' + rk.color + '">' + rk.name + '</span></div>' +
        '<div class="sv-loot-sub">养在沉船鱼舱里的鱼，钓不到。' + (o.firstFish ? '图鉴已收录。' : '已在图鉴里。') + '</div>' +
        '<div class="sv-loot-hint">' + (o.full ? '鱼护满了，这条只能记进图鉴。' : '鱼护里多了一条，去鱼市卖给客人。') + '</div>';
    }
    if (o.kind === 'scrap') {
      return '<div class="sv-loot-main" style="color:#b8a888">沉船残件</div>' +
        '<div class="sv-loot-sub">铜环、铁钉、泡烂的皮带 —— 装了一兜，拿回岸上论斤卖了。</div>' +
        '<div class="sv-metrics"><span style="color:#e8cf98">+' + money(o.scrap) + '</span></div>' +
        '<div class="sv-loot-hint">这艘船能捞的都捞过了，剩下的只有这些。</div>';
    }
    return '<div class="sv-loot-sub">这艘船已经被搜干净了，没有别的东西可捞。</div>';
  }

  /* 旧版 S.roll（金币 / 沉船饵 / 鱼竿 / 船徽 五选一）已整段删除，
     见上面的新 S.roll：只出遗物 / 改装件 / 航海日志 / 沉船鱼获。 */

  /* ---------------- 面板 ---------------- */
  S.open = function () {
    if (S.active) return;
    if (WF.fishing && WF.fishing.state !== 'idle') {
      WF.ui.toast('先把竿收了再打捞（X 取消钓鱼）', 2000);
      return;
    }
    S.active = true;
    clearTimers();
    stopRaf();
    busy = false;
    phase = null;
    lastDrop = null;
    WF.main.setPaused(true);
    WF.ui.show('salvScreen');
    render();
    drawStageIdle();
    var sb = $('svShelfBtn');
    if (sb) sb.onclick = function () { WF.audio.click(); S.shelf(); };
  };

  S.close = function () {
    S.active = false;
    clearTimers();
    stopRaf();
    busy = false;
    phase = null;
    shelfOpen = false;
    var scr3 = document.getElementById('salvScreen');
    if (scr3) scr3.classList.remove('shelf-open');
    WF.ui.hide('salvScreen');
    WF.main.setPaused(false);
  };

  function render() {
    var d = WF.state.data;
    var cEl = $('svCoins'); if (cEl) cEl.textContent = money(d.coins);
    var tEl = $('svTickets'); if (tEl) tEl.textContent = d.salvageTickets || 0;
    var rEl = $('svRelics'); if (rEl) rEl.textContent = WF.state.relicCount() + '/' + WF.RELICS.length;
    var mEl = $('svMods'); if (mEl) mEl.textContent = WF.state.modCount() + '/' + WF.SALVAGE_MODS.length;
    var pEl = $('svPity'); if (pEl) pEl.textContent = Math.max(0, (WF.SALVAGE_PITY || 4) - (d.salvagePity || 0) + 1);
    renderCrates();
    renderLog();
    if (shelfOpen) renderShelf();
  }

  /* 舱单：这艘船载的是什么，箱子里就出什么。
     摆在卡片上，玩家选箱子就不是纯看价格——缺改装件就挑载着装备的船。 */
  function cargoTags(c) {
    var o = c.odds || {}, arr = [];
    if (o.relic > 0) {
      var r = WF.RELIC_BY_ID[c.relic];
      arr.push({ w: o.relic, t: '遗物' + (r ? '·' + r.name : '') });
    }
    if (o.mod > 0) arr.push({ w: o.mod, t: '改装件' });
    if (o.abyss > 0) arr.push({ w: o.abyss, t: '沉船鱼获' });
    if (o.page > 0) arr.push({ w: o.page, t: '航海日志' });
    if (o.chart > 0) arr.push({ w: o.chart, t: '藏宝图残片' });
    if (o.letter > 0) arr.push({ w: o.letter, t: '船员的信' });
    arr.sort(function (a, b) { return b.w - a.w; });
    return arr.map(function (x) { return x.t; }).join(' · ');
  }

  function renderCrates() {
    var box = $('svCrates');
    if (!box) return;
    var d = WF.state.data;
    var hasTicket = (d.salvageTickets || 0) > 0;
    box.innerHTML = WF.SALVAGE_CRATES.map(function (c, i) {
      var rk = rkOf(Math.min(4, c.tier));
      var afford = hasTicket || d.coins >= c.price;
      var empty = !hasContent(c);
      return '<button class="sv-card t' + c.tier + (afford && !empty ? '' : ' no') +
        (empty ? ' done' : '') + '" data-crate="' + i + '">' +
        '<span class="sv-card-ship">' + c.ship.split('·')[0] + '</span>' +
        '<b class="sv-card-name">' + c.name + '</b>' +
        '<span class="sv-card-desc">' + c.desc + '</span>' +
        '<span class="sv-card-cargo">舱单　' + (empty ? '已捞空' : cargoTags(c)) + '</span>' +
        '<span class="sv-card-foot">' +
        (empty ? '<em>已捞空</em>' : hasTicket ? '<em class="sv-tk">用 1 张坐标</em>' : '<em>' + money(c.price) + '</em>') +
        '<i style="color:' + rk.color + '">' + rk.name + '</i>' +
        '</span>' +
        '</button>';
    }).join('');
    box.querySelectorAll('[data-crate]').forEach(function (el) {
      el.onclick = function () { begin(+el.getAttribute('data-crate')); };
    });
  }

  /* ---------------- 藏品柜 ----------------
     遗物 / 改装件 / 航海日志 三类收藏都在这儿看。
     遗物可以当场卖给收藏家（卖完从柜子里消失，将来还能再捞到）。 */
  var shelfOpen = false;

  function relicValue(id) {
    var q = WF.state.relicQ(id), r = WF.RELIC_BY_ID[id];
    if (!r || q < 0) return 0;
    return q >= 1 ? r.good : r.bad;
  }

  function renderShelf() {
    var st = $('svStage');
    if (!st) return;
    /* 窄屏上藏品柜要独占面板：藏掉箱单列，给柜子腾高度 */
    var scr = document.getElementById('salvScreen');
    if (scr) scr.classList.add('shelf-open');
    var rc = WF.state.relicCount(), mc = WF.state.modCount(), pc = WF.state.pageCount();
    var chc = WF.state.chartCount(), ltc = WF.state.letterCount();
    var html = '<div class="sv-shelf">' +
      '<div class="sh-head"><b>藏品柜</b>' +
      '<span>遗物 ' + rc + '/' + WF.RELICS.length +
      ' · 改装 ' + mc + '/' + WF.SALVAGE_MODS.length +
      ' · 日志 ' + pc + '/' + WF.LOG_PAGES.length +
      ' · 图 ' + chc + '/' + (WF.CHARTS || []).length +
      ' · 信 ' + ltc + '/' + (WF.LETTERS || []).length + '</span>' +
      '<button class="sh-x" id="shClose">返回绞盘</button></div>' +
      '<div class="sh-sec">遗物 <i>卖掉就没了，同一件还能再捞到</i></div><div class="sh-grid">';

    WF.RELICS.forEach(function (r) {
      var q = WF.state.relicQ(r.id);
      var own = q >= 0;
      html += '<div class="sh-item' + (own ? '' : ' off') + '">' +
        '<i class="sh-art">' + relicArt(r.icon) + '</i>' +
        '<div class="sh-txt"><b>' + (own ? r.name : '？？？') + '</b>' +
        '<span class="sh-sub">' + (own ? (q >= 1 ? '完好 · ' : '残损 · ') + r.ship : '「' + r.ship + '」的舱里可能还有') + '</span></div>' +
        (own ? '<button class="sh-sell" data-sell="' + r.id + '">' + money(relicValue(r.id)) + '</button>' : '') +
        '</div>';
    });
    html += '</div><div class="sh-sec">改装件 <i>装上永久生效，直接改三段作业</i></div><div class="sh-grid mods">';
    WF.SALVAGE_MODS.forEach(function (m) {
      var own = WF.state.modOwned(m.id);
      html += '<div class="sh-item' + (own ? '' : ' off') + '">' +
        '<div class="sh-txt"><b>' + m.name + '</b><span class="sh-sub">' + m.desc + '</span></div>' +
        '<span class="sh-tag' + (own ? ' on' : '') + '">' + (own ? '已装' : '未获得') + '</span>' +
        '</div>';
    });
    html += '</div><div class="sh-sec">航海日志 <i>按页序读，是一段完整的航程</i></div><div class="sh-grid pages">';
    WF.LOG_PAGES.forEach(function (p) {
      var own = WF.state.hasPage(p.id);
      html += '<div class="sh-item page' + (own ? '' : ' off') + '">' +
        '<b>' + (own ? p.title : '第 ' + p.n + ' 页 · 未发现') + '</b>' +
        (own ? '<span class="sh-text">' + p.text + '</span>' : '') +
        '</div>';
    });
    html += '</div><div class="sh-sec">藏宝图残片 <i>四张拼齐能在绞盘开暗舱，用掉就没了</i></div><div class="sh-grid charts">';
    (WF.CHARTS || []).forEach(function (c) {
      var own = WF.state.hasChart(c.id);
      html += '<div class="sh-item chart' + (own ? '' : ' off') + '">' +
        '<i class="sh-chart-n">' + c.n + '</i>' +
        '<div class="sh-txt"><b>' + (own ? c.name : '残片 · 未发现') + '</b>' +
        (own ? '<span class="sh-sub">' + c.mark + '</span>' : '') + '</div>' +
        '</div>';
    });
    html += '</div><div class="sh-sec">船员的信 <i>集齐五封，遗物更容易是完好品相</i></div><div class="sh-grid pages">';
    (WF.LETTERS || []).forEach(function (l) {
      var own = WF.state.hasLetter(l.id);
      html += '<div class="sh-item page' + (own ? '' : ' off') + '">' +
        '<b>' + (own ? '第 ' + l.n + ' 封 · ' + l.from : '第 ' + l.n + ' 封 · 未发现') + '</b>' +
        (own ? '<span class="sh-text">' + l.text + '</span>' : '') +
        '</div>';
    });
    html += '</div></div>';
    st.innerHTML = html;
    var x = $('shClose');
    if (x) x.onclick = function () {
      shelfOpen = false;
      var scr2 = document.getElementById('salvScreen');
      if (scr2) scr2.classList.remove('shelf-open');
      drawStageIdle();
    };
    st.querySelectorAll('[data-sell]').forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-sell');
        var v = WF.state.sellRelic(id);
        if (v) {
          WF.ui.toast('卖掉了 ' + (WF.RELIC_BY_ID[id] || {}).name + ' · ' + money(v), 2200);
          if (WF.audio && WF.audio.coin) WF.audio.coin();
        }
        renderShelf();
        render();
      };
    });
  }

  S.shelf = function () {
    if (busy || phase) { WF.ui.toast('先把这一箱收上来', 1600); return; }
    shelfOpen = true;
    renderShelf();
  };

  function renderLog() {
    var box = $('svLog');
    if (!box) return;
    var log = WF.state.data.salvageLog || [];
    if (!log.length) {
      box.innerHTML = '<div class="sv-log-empty">还没有打捞记录。第一只箱子的运气，通常是最好的一次。</div>';
      return;
    }
    box.innerHTML = '<div class="sv-log-h">最近打捞</div>' +
      log.slice(0, 8).map(function (l) {
        return '<div class="sv-log-row"><span>' + (l.name || '') + '</span><b>' + (l.text || '') + '</b></div>';
      }).join('');
  }

  /* 舞台：空态 / 开箱过程 */
  function drawStageIdle() {
    var st = $('svStage');
    if (!st) return;
    var cc = WF.state.chartCount(), ct = (WF.CHARTS || []).length;
    st.innerHTML =
      '<div class="sv-idle">' +
      '<div class="sv-hook-art"><i></i></div>' +
      '<b>把货箱绞上来</b>' +
      '<span>左边选一档沉船，投入金币或一张坐标。<br>' +
      '箱里只有沉船里才有的东西：<em>遗物 · 改装件 · 航海日志 · 沉船鱼获 · 藏宝图 · 船员的信</em>。<br>' +
      '捞完别急着上浮 —— 舱壁后面还能再摸一间（越深越容易塌方）。</span>' +
      '<div class="sv-chart-row">' +
      '<span class="sv-chart-t">藏宝图 ' + cc + '/' + ct + '</span>' +
      '<button class="sv-dark' + (cc >= ct ? ' on' : '') + '" id="svDark">' +
      (cc >= ct ? '按图进暗舱 · ' + money(S.DARK_FEE) : '还差 ' + (ct - cc) + ' 张残片') + '</button>' +
      '</div>' +
      '</div>';
    var dk = $('svDark');
    if (dk) dk.onclick = function () { WF.audio.click(); S.darkCabin(); };
  }

  var BOX_ART = '<div class="sv-boxwrap">' +
    '<div class="sv-beam"></div>' +
    '<div class="sv-box">' +
    '<div class="sv-box-lid"><i></i></div>' +
    '<div class="sv-box-body"><span class="sv-band"></span><span class="sv-band b2"></span><em></em></div>' +
    '<div class="sv-box-strap"></div>' +
    '</div>' +
    '<div class="sv-rope"></div>' +
    '<div class="sv-prog"><i></i><em>下潜…</em></div>' +
    '</div>';

  /* ---------------- 打捞作业：三段 ----------------
     以前是"点一下箱子 → 2.6 秒动画 → 看运气"，三秒里玩家一个决定都不用做，本质是老虎机。
     现在拆成三段，每段都有判断和手上的功夫：
       ① 声呐选点：六个回波，越大越值钱也越沉，选大了起吊更吃力
       ② 下钩时机：游标扫过窗口，卡得准箱子才挂得稳
       ③ 收绳张力：按住升、松手落，把指针压在绿带里攒够时间，压爆红线就断绳
     三段的结果合成"完整度"，直接乘在掉落上；三段全绿额外奖励一张坐标。 */
  var phase = null;       // null | 'sonar' | 'hook' | 'drag'
  var job = null;         // 本次作业的数据
  var rafId = 0;
  var lastTs = 0;

  /* 连捞：一箱捞完不急着走，舱壁后面还有一间。
     每深一层，费用是箱价的 45%，遗物权重更高，但塌方概率往上涨。 */
  var deep = 0;
  var DEEP_MAX = 3;
  function deepCost(c) { return Math.round(c.price * 0.45 / 10) * 10; }
  function deepRisk(lv) { return Math.min(0.34, 0.07 + 0.055 * lv); }
  S._deep = function () { return deep; };

  function stopRaf() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    lastTs = 0;
  }
  /* 面板是 DOM 覆盖层，主循环在暂停里也可能不跑，所以自己算时间 */
  function loop(fn) {
    stopRaf();
    function step(ts) {
      if (!phase) return;
      var dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;
      fn(dt);
      if (phase) rafId = requestAnimationFrame(step);
    }
    rafId = requestAnimationFrame(step);
  }

  function echoName(size) {
    return size < 1.25 ? '微弱回波' : size < 1.55 ? '清晰回波' : size < 1.95 ? '大型金属回波' : '异常巨型回波';
  }

  /* 难度按箱子档位走：浅水的渔船宽容，六十米的宝船苛刻。
     speed 游标速度 / hw 绿窗系数 / band 张力绿带 / need 要多压几秒 / snap 红线 */
  var TIER = [
    { speed: 0.56, hw: 1.00, band: [40, 84], need: 1.7, snap: 93 },
    { speed: 0.62, hw: 0.94, band: [41, 82], need: 1.9, snap: 91 },
    { speed: 0.68, hw: 0.88, band: [42, 80], need: 2.1, snap: 89 },
    { speed: 0.74, hw: 0.81, band: [43, 78], need: 2.3, snap: 87 },
    { speed: 0.80, hw: 0.73, band: [44, 76], need: 2.6, snap: 85 }
  ];

  /* ① 声呐 */
  function startSonar(c, meta) {
    meta = meta || {};
    phase = 'sonar';
    var M = mods();
    job = { c: c, echo: null, integrity: 1, load: 1, tier: c.tier,
      idx: meta.idx == null ? 0 : meta.idx, chartHome: !!meta.chartHome,
      paid: Math.max(0, meta.paid || 0) };
    var st = $('svStage');
    if (!st) return;
    var n = 6 + (M.blip || 0);
    var sizes = [1, 1.2, 1.45, 1.7, 2.0, 2.3, 2.55, 2.8].slice(0, n);
    for (var i = sizes.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t0 = sizes[i]; sizes[i] = sizes[j]; sizes[j] = t0;
    }
    /* 深处沉船本身就重，大回波出现得更靠前 */
    if (c.tier >= 3) sizes[0] = Math.max(sizes[0], 2.3);
    if (M.blip) sizes[0] = Math.max(sizes[0], 2.55);
    var html = '<div class="sv-sonar"><div class="sv-sonar-sea"></div><div class="sv-sweep"></div>';
    for (var k = 0; k < n; k++) {
      var sz = sizes[k];
      var x = n <= 1 ? 0.5 : 0.11 + (0.725 * k) / (n - 1);
      var y = 26 + Math.random() * 42;
      html += '<button class="sv-blip" data-k="' + k + '" ' +
        'style="left:' + (x * 100).toFixed(1) + '%;top:' + y.toFixed(1) + '%;--s:' + sz.toFixed(2) + '">' +
        '<i></i><i></i><i></i><b>' + echoName(sz) + '</b></button>';
    }
    html += '<div class="sv-sonar-tip">声呐扫到 ' + n + ' 个回波。' +
      (M.blip ? '侧扫已经装上了，回波比默认多 ' + M.blip + ' 个。' : '') +
      '<b>越大越值钱，也越沉</b> —— 沉的东西起吊时更难压住。</div></div>';
    st.innerHTML = html;
    st.querySelectorAll('[data-k]').forEach(function (el) {
      var sz2 = sizes[+el.getAttribute('data-k')];
      el.onclick = function () {
        if (phase !== 'sonar') return;
        startHook(c, sz2);
      };
    });
  }

  /* ② 下钩时机 */
  function startHook(c, size) {
    phase = 'hook';
    var T = TIER[c.tier] || TIER[0];
    var M = mods();
    job.echo = { size: size, q: 0.78 + 0.20 * size };
    job.load = 0.74 + 0.15 * size + 0.02 * c.tier;
    /* 箱子越深、绿窗越窄；改装钩能把窗口补回来 */
    var half = Math.max(0.050, (0.118 - 0.022 * (size - 1)) * T.hw + M.half);
    job.half = half;
    job.sweep = { t: 0, dir: 1, speed: T.speed + 0.11 * size };
    var st = $('svStage');
    if (!st) return;
    st.innerHTML = '<div class="sv-act-box">' +
      '<div class="sv-act-head"><b>下钩</b><span>游标扫到绿窗时按下，钩得越正，箱子挂得越稳</span></div>' +
      '<div class="sv-hookbar"><i class="z" style="left:' + ((0.5 - half) * 100).toFixed(1) + '%;width:' + (half * 200).toFixed(1) + '%"></i>' +
      '<i class="m"></i></div>' +
      '<button class="sv-act" id="svHookBtn">下 钩</button>' +
      '<div class="sv-act-note">回波：<b>' + echoName(size) + '</b>' +
      (M.half ? ' · 加长钩 +' + Math.round(M.half * 200) + '% 窗口' : '') + '</div></div>';
    var mk = st.querySelector('.sv-hookbar .m');
    loop(function (dt) {
      var s = job.sweep;
      s.t += s.dir * s.speed * dt;
      if (s.t > 1) { s.t = 1; s.dir = -1; }
      if (s.t < 0) { s.t = 0; s.dir = 1; }
      mk.style.left = (s.t * 100).toFixed(2) + '%';
    });
    var btn = $('svHookBtn');
    if (btn) btn.onclick = function () {
      if (phase !== 'hook') return;
      var d = Math.abs(job.sweep.t - 0.5);
      var q, txt;
      if (d <= half * 0.55) { q = 1; txt = '钩得漂亮'; }
      else if (d <= half + 0.06) { q = 0.86; txt = '挂住了'; }
      else { q = 0.62; txt = '钩偏了，箱子斜着上来'; }
      job.integrity = q;
      stopRaf();
      startDrag(txt);
    };
  }

  /* ③ 收绳张力 */
  function startDrag(hookTxt) {
    phase = 'drag';
    var d = job;
    var T = TIER[d.tier] || TIER[0];
    var M = mods();
    d.v = 20; d.hold = false; d.good = 0; d.red = 0;
    d.need = Math.max(1.1, T.need + M.need);
    d.snap = Math.min(99, T.snap + M.snap);
    d.redAt = d.snap - 6;
    var band = [T.band[0], Math.min(T.band[1] + M.band, d.redAt - 4)];
    d.band = band;
    var st = $('svStage');
    if (!st) return;
    st.innerHTML = '<div class="sv-act-box">' +
      '<div class="sv-act-head"><b>收绳</b><span>按住「绞盘」抬张力，松手就落。把指针压在绿带里</span></div>' +
      '<div class="sv-gauge">' +
      '<i class="band" style="bottom:' + band[0] + '%;height:' + (band[1] - band[0]) + '%"></i>' +
      '<i class="red" style="bottom:' + d.redAt + '%"></i><b class="nd"></b>' +
      '<span class="lab hi">断绳</span><span class="lab lo">松</span>' +
      '</div>' +
      '<button class="sv-act hold" id="svHold">按 住 绞 盘</button>' +
      '<div class="sv-act-foot"><span>绿带累计 <b id="svGood">0%</b></span>' +
      '<i class="sv-mini"><b id="svMini"></b></i></div>' +
      '<div class="sv-act-note">' + hookTxt + ' · 回波 <b>' + echoName(d.echo.size) + '</b>' +
      ' · 需压 <b>' + d.need.toFixed(1) + ' 秒</b>' +
      (M.need ? '（绞盘已减负）' : '') + '</div></div>';
    var nd = st.querySelector('.sv-gauge .nd');
    var goodEl = $('svGood'), miniEl = $('svMini');
    var holdBtn = $('svHold');
    function press(on) {
      if (phase !== 'drag') return;
      d.hold = on;
      if (holdBtn) holdBtn.classList.toggle('on', on);
    }
    if (holdBtn) {
      holdBtn.addEventListener('pointerdown', function (e) { e.preventDefault(); press(true); });
      holdBtn.addEventListener('pointerup', function () { press(false); });
      holdBtn.addEventListener('pointerleave', function () { press(false); });
      holdBtn.addEventListener('pointercancel', function () { press(false); });
    }
    loop(function (dt) {
      if (d.hold) d.v += 57 * d.load * dt;
      else d.v -= 45 * dt;
      /* 一点晃动：真实绞盘不会给你一条直线 */
      d.v += Math.sin(performance.now() * 0.0021) * 10 * dt;
      d.v = Math.max(0, Math.min(100, d.v));
      if (d.v >= band[0] && d.v <= band[1]) d.good += dt;
      if (d.v > d.redAt) d.red += dt; else d.red = Math.max(0, d.red - dt * 1.8);
      if (nd) nd.style.bottom = d.v.toFixed(1) + '%';
      if (goodEl) goodEl.textContent = Math.round(Math.min(1, d.good / d.need) * 100) + '%';
      if (miniEl) miniEl.style.width = Math.min(100, d.good / d.need * 100).toFixed(1) + '%';
      if (d.red > 0.6 || d.v >= d.snap) { d.hold = false; finish('snap'); return; }
      if (d.good >= d.need) { d.hold = false; finish('ok'); return; }
    });
  }

  /* 结算：完整度 → 倍率 */
  function finish(reason) {
    var d = job;
    stopRaf();
    var integ = d.integrity;
    if (reason === 'snap') integ = Math.min(integ, 0.45);
    var mul = 0.45 + 0.55 * integ;
    var luck = Math.min(1.65, 0.75 + 0.55 * integ * (d.echo ? d.echo.q : 1));
    var perfect = (reason === 'ok' && d.integrity >= 0.999);
    phase = null;
    /* 连捞越深，舱壁越不结实：塌了就只剩一把锈泥，投入的钱不退 */
    var doomed = deep > 0 && reason !== 'snap' ? Math.random() < deepRisk(deep) : false;
    hoist(d.c, {
      mul: mul, luck: luck, integ: integ, reason: reason,
      perfect: perfect, echo: d.echo ? d.echo.size : 1,
      deep: deep, collapse: doomed, chartHome: !!d.chartHome, idx: d.idx,
      free: !!d.free, paid: d.paid || 0
    });
  }

  /* 起吊动画 + 出结果 */
  function hoist(c, opt) {
    var st = $('svStage');
    if (!st) return;
    st.innerHTML = BOX_ART;
    var wrap = st.querySelector('.sv-boxwrap');
    var prog = st.querySelector('.sv-prog i');
    var progTxt = st.querySelector('.sv-prog em');
    wrap.className = 'sv-boxwrap t' + c.tier + (opt.reason === 'snap' ? ' snap' : '');
    prog.style.transition = 'width 1.05s cubic-bezier(.4,.1,.3,1)';
    progTxt.textContent = opt.reason === 'snap' ? '绳子绷断了…' : '起吊 ' + c.ship.split('·')[0].replace(/[「」]/g, '') + '…';
    requestAnimationFrame(function () { prog.style.width = '100%'; });
    /* 箱子的三个状态要靠类名驱动（.hooked 挂钩、.lift 起吊、.open 开盖），
       少给一个箱子就一直是透明壳，画面上只剩一道光和一张卡片 */
    later(260, function () { wrap.classList.add('hooked'); });
    later(760, function () {
      wrap.classList.add('lift');
      if (winch) winch.userData.spin = true;
    });

    later(1100, function () {
      var drop = opt.collapse
        ? { kind: 'none', crate: c.id, tier: c.tier, collapsed: true }
        : S.roll(c, opt);
      lastDrop = drop;
      wrap.classList.add('open');
      var grade = opt.collapse
        ? '暗舱塌方 · 只带回一把锈泥'
        : opt.reason === 'snap'
          ? '断绳 · 只捞回一部分'
          : opt.integ === 1 ? '完整度 100% · 一网到底'
            : opt.integ >= 0.85 ? '完整度 86% · 略带磕碰'
              : '完整度 62% · 箱子进了水';
      var idx = opt.idx == null ? 0 : opt.idx;
      var hasMore = hasContent(c);
      var canDeep = !opt.chartHome && deep < DEEP_MAX && !!hasMore;
      var dc = deepCost(c);
      /* 满绿的奖励只按"这一箱真花了多少钱"折算：
         用坐标开的免费箱、白拿的箱一律不返钱 —— 否则"免票开箱 → 满绿再返票"能无限刷钱 */
      var paid = Math.max(0, opt.paid || 0);
      var refund = opt.perfect && paid > 0 ? Math.round(paid * 0.15 / 10) * 10 : 0;
      if (refund > 0) WF.state.addCoins(refund);
      var card = document.createElement('div');
      card.className = 'sv-loot t' + c.tier + ' k-' + drop.kind;
      card.innerHTML =
        '<div class="sv-loot-tag">' + (opt.chartHome ? '按图进舱' : lootTag(drop)) + '</div>' +
        (opt.collapse
          ? '<div class="sv-loot-sub">舱壁在你身后垮了下来。这一趟下去的钱和工夫都留在水里了 —— 别贪，也别一次贪两层。</div>'
          : lootBody(drop, c)) +
        (drop.extraPage ? '<div class="sv-loot-sub" style="margin-top:6px">舱里还压着一页日志：<b>' +
          drop.extraPage.title + '</b></div>' : '') +
        '<div class="sv-grade' + (opt.reason === 'snap' || opt.collapse ? ' bad' : '') + '">' + grade + '</div>' +
        (refund > 0
          ? '<div class="sv-bonus">三段全绿 · 船老大退你 ' + money(refund) + ' 工钱</div>'
          : opt.perfect ? '<div class="sv-bonus">三段全绿 · 一分力气没白花</div>' : '') +
        (deep > 0 ? '<div class="sv-bonus">暗舱第 ' + deep + ' 间</div>' : '') +
        '<div class="sv-loot-btns">' +
        '<button class="sv-take" id="svTake">' + (canDeep ? '收工上浮' : '收下') + '</button>' +
        (canDeep ? '<button class="sv-deep" id="svDeep">再摸一间 <i>' + money(dc) + '</i>' +
          '<em>塌方 ' + Math.round(deepRisk(deep + 1) * 100) + '%</em></button>' : '') +
        '</div>';
      wrap.appendChild(card);
      requestAnimationFrame(function () { card.classList.add('in'); });
      if (WF.audio) {
        if (drop.kind === 'relic' || drop.kind === 'abyss') {
          if (WF.audio.caught) WF.audio.caught(3);
        } else if (WF.audio.coin) WF.audio.coin();
      }
      render();
      later(260, function () {
        var tk = $('svTake');
        if (tk) tk.onclick = function () {
          busy = false;
          phase = null;
          deep = 0;
          drawStageIdle();
          render();
        };
        var dk2 = $('svDeep');
        if (dk2) dk2.onclick = function () {
          var st = WF.state.data;
          var usedCash = 0;
          if ((st.salvageTickets || 0) > 0) WF.state.takeTicket();
          else if (st.coins >= dc) { WF.state.spend(dc); usedCash = dc; }
          else { WF.ui.toast('金币不够：再摸一间要 ' + money(dc), 2200); return; }
          busy = false;
          phase = null;
          begin(idx, { free: true, deep: true, paid: usedCash });
        };
      });
    });
  }

  /* 这条船还有没有值得下水的理由：六类收藏还缺什么，或者沉船鱼还没进图鉴 */
  function hasContent(c) {
    if (relicPool(c).length || modPool(c).length || pagePool().length ||
      chartPool().length || letterPool().length) return true;
    return abyssPool().some(function (f) { return !WF.state.codexHas(f.id); });
  }
  S.hasContent = function (i) { var c = WF.SALVAGE_CRATES[i]; return !!c && hasContent(c); };

  function begin(idx, opt) {
    opt = opt || {};
    if (busy) return;
    var c = WF.SALVAGE_CRATES[idx];
    if (!c) return;
    /* 这档船能出的东西都集齐了就别再收费开箱（连捞不受这条限制） */
    if (!opt.free && !hasContent(c)) {
      WF.ui.toast('这艘船能捞的都捞完了，换一档更深的下水', 2600);
      return;
    }
    var d = WF.state.data;
    var paid = 0;
    if (!opt.free) {
      var useTicket = (d.salvageTickets || 0) > 0;
      if (!useTicket) {
        if (d.coins < c.price) {
          WF.ui.toast('金币不够：' + c.name + ' 要 ' + money(c.price), 2400);
          return;
        }
        WF.state.spend(c.price);
        paid = c.price;
      } else {
        WF.state.takeTicket();
      }
    } else {
      paid = Math.max(0, opt.paid || 0);
    }
    deep = opt.deep ? Math.min(DEEP_MAX, deep + 1) : 0;
    busy = true;
    lastDrop = null;
    shelfOpen = false;
    render();
    startSonar(c, { idx: idx, paid: paid });
  }

  /* 按图进暗舱：消耗整套藏宝图 + 一笔潜水费，定向拿一件高档遗物（残损）+ 一页日志。
     图会被用掉，所以要再攒一轮 —— 这是四张小奖兑现成一次定向收获的出口，
     但绝不白给：残损品相的卖价（4.2k~12k）压得比潜水费低，指望它赚钱不如老实开箱。 */
  S.DARK_FEE = 12000;
  S.darkCabin = function () {
    if (busy || phase) { WF.ui.toast('先把这一箱收上来', 1600); return; }
    if (!WF.state.chartFull()) {
      WF.ui.toast('藏宝图还差 ' + ((WF.CHARTS || []).length - WF.state.chartCount()) + ' 张', 2200);
      return;
    }
    var st = WF.state.data;
    if (st.coins < S.DARK_FEE) {
      WF.ui.toast('进暗舱要 ' + money(S.DARK_FEE) + '，金币不够', 2400);
      return;
    }
    var c = WF.SALVAGE_CRATES[4];
    WF.state.spend(S.DARK_FEE);
    WF.state.consumeCharts();
    deep = 0;
    busy = true;
    lastDrop = null;
    render();
    startSonar(c, { idx: 4, chartHome: true, paid: S.DARK_FEE });
  };

  S.update = function (dt) {
    if (winch && winch.userData.spin) {
      winch.rotation.x += dt * 5.2;
      if (winch.rotation.x > Math.PI * 6) { winch.userData.spin = false; winch.rotation.x = 0; }
    }
  };

  /* ---------------- 提示条 ---------------- */
  var hintBound = false;
  S.syncHint = function () {
    var h = document.getElementById('salvHint');
    if (!h) return;
    /* 手机上没有 E 键：这条提示本身就是入口 */
    if (!hintBound) {
      hintBound = true;
      h.onclick = function () { if (S.here()) { WF.audio.click(); S.open(); } };
    }
    var show = !!grp && WF.world && WF.world.region && !S.active && !(WF.market && WF.market.active) &&
      !(WF.shop && WF.shop.active) && !(WF.stall && WF.stall.active) &&
      !(WF.handhold && WF.handhold.active) && S.here();
    h.classList.toggle('show', show);
    document.body.classList.toggle('near-salv', !!show);
  };

  S.begin = begin;
  S.render = render;
  /* 调试口：无头环境下 rAF 只有一两帧，三段作业跑不完，留个直接出结果的入口 */
  S._hoist = hoist;
  S._deepRisk = deepRisk;
})();
