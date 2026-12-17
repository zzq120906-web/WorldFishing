/* ============================================================
   通用工具：噪声 / 数学 / 地形函数 / 海浪（JS 侧）
   ============================================================ */
window.WF = window.WF || {};
(function () {

  var U = WF.util = {};

  U.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  U.lerp = function (a, b, t) { return a + (b - a) * t; };
  U.smoothstep = function (e0, e1, x) {
    var t = U.clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };
  U.mix = function (a, b, t) { return a + (b - a) * t; };

  U.rng = function (seed) {
    var s = seed >>> 0 || 1;
    return function () {
      s ^= s << 13; s >>>= 0;
      s ^= s >> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  };

  function hash2(x, y) {
    var n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  }
  U.hash2 = hash2;

  U.noise2 = function (x, y) {
    var ix = Math.floor(x), iy = Math.floor(y);
    var fx = x - ix, fy = y - iy;
    var ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    var a = hash2(ix, iy), b = hash2(ix + 1, iy);
    var c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
    return U.lerp(U.lerp(a, b, ux), U.lerp(c, d, ux), uy);
  };

  U.fbm = function (x, y, oct) {
    oct = oct || 4;
    var s = 0, a = 0.5, f = 1, norm = 0;
    for (var i = 0; i < oct; i++) {
      s += a * U.noise2(x * f, y * f);
      norm += a; a *= 0.5; f *= 2.03;
    }
    return s / norm;
  };

  /* ---------- 海岸线 ---------- */
  U.shoreZ = function (r, x) {
    var p = r._p;
    return p.c1 * Math.sin(x * 0.0165 + p.p1) +
      p.c2 * Math.sin(x * 0.041 + p.p2) +
      p.c3 * Math.sin(x * 0.0092 + p.p3);
  };

  /* 每个区域的地形参数（由区域 id 稳定生成） */
  U.terrainParams = function (region) {
    if (region._p) return region._p;
    var seed = 0;
    for (var i = 0; i < region.id.length; i++) seed = (seed * 31 + region.id.charCodeAt(i)) >>> 0;
    var rnd = U.rng(seed);
    var pk = { reef: 1, alaska: 1, amazon: 1 };
    var p = {
      seed: seed,
      c1: region.id === 'reef' ? 12 : 16 + rnd() * 10,
      c2: region.id === 'reef' ? 5 : 7 + rnd() * 6,
      c3: region.id === 'reef' ? 2 : 3 + rnd() * 4,
      p1: rnd() * 6.28, p2: rnd() * 6.28, p3: rnd() * 6.28,
      beachSlope: region.id === 'reef' ? 0.085 : region.id === 'alaska' ? 0.22 : 0.17,
      shelf: region.id === 'reef' ? 0.32 : 0.30,
      maxDepth: region.id === 'reef' ? 11 : region.id === 'amazon' ? 16 : 38,
      hillH: region.id === 'reef' ? 4 : region.id === 'alaska' ? 26 : 15,
      rockAmp: region.id === 'zhoushan' || region.id === 'abyss' ? 2.6 : 0.9,
      veg: region.id === 'amazon' ? 1 : region.id === 'reef' ? 0 : region.id === 'victoria' ? 0.9 : 0.5
    };
    region._p = p;
    return p;
  };

  /* 地形高度：>0 陆地，<0 水下 */
  U.heightRaw = function (region, x, z) {
    var p = U.terrainParams(region);
    var s = U.shoreZ(region, x);
    var d = s - z;                       // d>0 陆地方向
    var nBig = U.fbm(x * 0.012 + 10, z * 0.012 + 4, 4) - 0.5;
    var nMid = U.fbm(x * 0.057, z * 0.057, 3) - 0.5;
    var nFin = U.fbm(x * 0.21, z * 0.21, 2) - 0.5;
    var h;

    if (d >= 0) {
      /* 岸线处立刻抬出水面，岸带不会摊成一大片贴着 y=0 的平沙。
         抬升速率要和 water.js 里的 hT 一致，水面才能严丝合缝地收在沙滩里 */
      var beach = p.beachSlope * d * (1 - Math.exp(-d / 2.6)) + 0.26 * U.smoothstep(0, 1.0, d);
      var hill = p.hillH * U.smoothstep(10, 95, d) * (0.55 + 1.05 * (nBig + 0.5));
      var rock = p.rockAmp * Math.pow(U.smoothstep(2, 22, d), 1.4) * Math.max(0, nMid * 2.2) * (region.id === 'zhoushan' || region.id === 'abyss' ? 1 : 0.4);
      h = beach + hill + rock;
      h += nMid * 0.6 * U.smoothstep(0, 5, d);
      h += nFin * 0.12;
    } else {
      var t = -d;
      var sh = Math.min(t * p.shelf, region.id === 'reef' ? 2.4 : 3.6);
      var dp = p.maxDepth * (1 - Math.exp(-Math.max(0, t - 12) / 52));
      h = -(0.14 + sh + dp);
      /* 水下起伏：原来靠岸也满幅摆动，会在浅滩上堆出一块块"沙洲"，
         水一透明，那些边缘就是水面上一条条硬线。近岸压平，往深处再慢慢起伏 */
      h -= nMid * 0.95 * Math.exp(-t / 40) * (nMid > 0 ? 1 : -1) * U.smoothstep(3, 20, t);
      h += nFin * 0.09 * Math.exp(-t / 12);
      // 水下礁石：离开岸线一定距离后才出现，避免在近岸堆出水面
      if (region.id === 'reef' || region.id === 'zhoushan' || region.id === 'abyss') {
        h += Math.max(0, (U.fbm(x * 0.08 + 30, z * 0.08, 3) - 0.70)) * 9 *
          U.smoothstep(18, 62, t) * Math.exp(-t / 110);
      }
      /* 安全网：把近岸床面压到水面以下，杜绝沙地穿出水面变成硬边方块 */
      var ceil = -0.05 - Math.min(t, 4) * 0.24;
      if (h > ceil) h = ceil;
    }
    return h;
  };

  /* ---------- 建筑平台（把某块地的起伏压平） ----------
     岸边的木屋、鱼市摊、打捞站都得立在沙滩上，但沙滩本身是斜的：
     一块 4~5 m 见方的地基上高差能到 1 m 多，房子要么一半埋沙、要么一半悬空。
     与其挨个算裙板，不如直接把那块地铲平（建筑该做的事）。
     pad 必须在 buildTerrain 之前注册，这样网格顶点和玩家踩的高度用同一份数据。 */
  U.PADS = [];
  U.clearPads = function (rid) {
    if (!rid) { U.PADS = []; return; }      // 不传区域就全清（切区域时用）
    var out = [];
    for (var i = 0; i < U.PADS.length; i++) {
      if (U.PADS[i].rid !== rid) out.push(U.PADS[i]);
    }
    U.PADS = out;
  };
  /* x,z 中心；rx,rz 半宽（应略大于建筑占地）；f 是往外再扩的羽化比例 */
  U.addPad = function (region, x, z, rx, rz, feather, hOpt) {
    var h = (hOpt === undefined || hOpt === null) ? U.heightRaw(region, x, z) : hOpt;
    U.PADS.push({ rid: region.id, x: x, z: z, rx: rx, rz: rz, f: feather === undefined ? 0.7 : feather, h: h });
    return h;
  };

  U.heightAt = function (region, x, z) {
    var h = U.heightRaw(region, x, z);
    var P = U.PADS;
    if (P && P.length) {
      for (var i = 0; i < P.length; i++) {
        var pd = P[i];
        if (pd.rid !== region.id) continue;
        var dx = Math.abs(x - pd.x) / pd.rx, dz = Math.abs(z - pd.z) / pd.rz;
        var d = dx > dz ? dx : dz;              // 方形平台
        if (d < 1 + pd.f) {
          h += (pd.h - h) * (1 - U.smoothstep(1, 1 + pd.f, d));
        }
      }
    }
    return h;
  };

  /* ---------- 海浪 ---------- */
  U.WAVES = [
    { dx: 0.82, dz: 0.57, k: 0.115, a: 1.00, w: 1.00 },
    { dx: -0.48, dz: 0.88, k: 0.190, a: 0.54, w: 1.32 },
    { dx: 0.94, dz: -0.34, k: 0.320, a: 0.30, w: 1.66 },
    { dx: -0.18, dz: -0.98, k: 0.560, a: 0.16, w: 2.10 },
    { dx: 0.35, dz: 0.94, k: 1.05, a: 0.075, w: 2.7 }
  ];

  U.waveH = function (cfg, x, z, t) {
    var h = 0;
    for (var i = 0; i < U.WAVES.length; i++) {
      var w = U.WAVES[i];
      h += w.a * Math.sin((w.dx * x + w.dz * z) * w.k + t * w.w * cfg.speed) * cfg.amp;
    }
    return h;
  };

  /* 把非索引几何体焊接成索引几何体，让 computeVertexNormals 得到平滑法线 */
  U.weld = function (geo) {
    var pos = geo.attributes.position;
    var col = geo.attributes.color;
    var buckets = {}, newPos = [], newCol = [], idx = [];
    var prec = 1e4;
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      var key = Math.round(x * prec) + '|' + Math.round(y * prec) + '|' + Math.round(z * prec);
      var id = buckets[key];
      if (id === undefined) {
        id = newPos.length / 3;
        buckets[key] = id;
        newPos.push(x, y, z);
        if (col) newCol.push(col.getX(i), col.getY(i), col.getZ(i));
      }
      idx.push(id);
    }
    var out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(newPos, 3));
    if (col) out.setAttribute('color', new THREE.Float32BufferAttribute(newCol, 3));
    out.setIndex(idx);
    out.computeVertexNormals();
    return out;
  };

  U.formatMoney = function (n) {
    n = Math.round(n);
    return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  };
})();
