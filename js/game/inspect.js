/* ============================================================
   鱼类检视 —— "摸金出货 · 拿在手里"式
   不是悬空展台，也不是黑石转盘：两只手把鱼捧在掌心，
   镜头贴到眼前，鱼慢慢转，两盏边缘光绕着鱼体走，
   品质越高背后那团光越浓、扫光越亮、浮尘越多。
   ============================================================ */
(function () {
  var U = WF.util;
  var I = WF.inspect = {};
  I.ok = true;

  var renderer = null, scene = null, cam = null, root = null;
  var canvasEl = null, holder = null;

  var hold = null, fishPivot = null, fishMesh = null, curFish = null, curRarity = 0;
  var handL = null, handR = null;
  var glowBack = null, motes = null, sweepHard = null, sweepSoft = null;
  var keyLight = null, rimA = null, rimB = null, fill = null, glowLight = null, bounce = null;

  var t = 0, last = 0, raf = 0, running = false;
  var yawBase = -0.52, yawT = -0.52, yaw = -0.52;
  var pitchBase = 0.08, pitchT = 0.08, pitch = 0.08;
  var roll = -0.13;
  var zoom = 1, zoomT = 1, scaleBase = 1.80;
  var intro = 0, ready = false, dragging = 0;

  var MOTE_N = 34;
  var SWEEP_GAP = 2.8, SWEEP_DUR = 0.85;
  var finMats = [];      // 检视时单独改过的鳍材质副本
  var HM = null, HC = null, HB = null, HN = null;  // 皮肤/袖口/指甲/指甲根
  /* 双手静止姿态：掌心朝上托住鱼腹，手指从近侧卷上来 */
  var hbL = { x: -0.30, y: -0.20, z: -0.44 };
  var hbR = { x: -0.30, y: 0.20, z: 0.44 };
  /* 手在"鱼体局部坐标"里的位置和大小，渲染时再乘上鱼的显示缩放 */
  var handLocalL = { x: -0.30, y: -0.16, z: 0.11 };
  var handLocalR = { x: 0.28, y: -0.15, z: 0.11 };
  var handSc = 1.4;
  var noHands = true;     // 图鉴 / 收获卡里只摆鱼，不摆手（手留给第一人称手持检视）

  /* ---------------- 渐变贴图 ---------------- */
  /* 注意：alphaMap 只读绿色通道，渐变必须写进 RGB，alpha 恒 255 */
  function sweepTex(power) {
    var W = 128, d = new Uint8Array(W * 4);
    for (var i = 0; i < W; i++) {
      var v = i / (W - 1);
      var a = Math.pow(Math.sin(Math.PI * v), power);
      var g = Math.max(0, Math.min(255, Math.round(a * 255)));
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = g;
      d[i * 4 + 3] = 255;
    }
    var tex = new THREE.DataTexture(d, W, 1, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  }
  function radialTex(size, power) {
    var d = new Uint8Array(size * size * 4);
    var c = (size - 1) / 2;
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var dx = (x - c) / c, dy = (y - c) / c;
        var r = Math.sqrt(dx * dx + dy * dy);
        var a = Math.pow(Math.max(0, 1 - r), power);
        var i = (y * size + x) * 4;
        var g = Math.max(0, Math.min(255, Math.round(a * 255)));
        d[i] = d[i + 1] = d[i + 2] = g;
        d[i + 3] = 255;
      }
    }
    var tex = new THREE.DataTexture(d, size, size, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  }

  /* ---------------- 手 ---------------- */
  /* 手套的微观表面：细橡胶颗粒 + 几道折痕，凑近看才不像塑料管 */
  var gloveNormal = null;
  function makeGloveNormal() {
    var S = 256;
    var hgt = new Float32Array(S * S);
    for (var y = 0; y < S; y++) {
      for (var x = 0; x < S; x++) {
        var u = x / S, v = y / S;
        /* 颗粒：几个不同频率的三角函数叠起来，比随机噪声更连续 */
        var g = Math.sin(u * 143.0) * Math.sin(v * 127.0) * 0.42
              + Math.sin((u + v) * 91.0 + 1.3) * 0.24
              + Math.sin((u - v) * 210.0) * 0.12;
        /* 折痕：几条断续的斜线，手套折出来的褶子 */
        var cr = Math.sin(v * 26.0 + Math.sin(u * 7.0) * 2.2);
        var crease = cr > 0.86 ? -0.55 * (cr - 0.86) / 0.14 : 0;
        hgt[y * S + x] = g * 0.5 + crease;
      }
    }
    var data = new Uint8Array(S * S * 4);
    var str = 1.5;
    for (var y2 = 0; y2 < S; y2++) {
      for (var x2 = 0; x2 < S; x2++) {
        var xl = (x2 - 1 + S) % S, xr = (x2 + 1) % S;
        var yt = (y2 - 1 + S) % S, yb = (y2 + 1) % S;
        var gx = (hgt[y2 * S + xr] - hgt[y2 * S + xl]) * str;
        var gy = (hgt[yb * S + x2] - hgt[yt * S + x2]) * str;
        var nx = -gx, ny = -gy, nz = 1;
        var len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        var i = (y2 * S + x2) * 4;
        data[i] = Math.round((nx / len * 0.5 + 0.5) * 255);
        data[i + 1] = Math.round((ny / len * 0.5 + 0.5) * 255);
        data[i + 2] = Math.round((nz / len * 0.5 + 0.5) * 255);
        data[i + 3] = 255;
      }
    }
    var tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    tex.needsUpdate = true;
    return tex;
  }

  /* ---- 皮肤贴图：这双手是裸手（真人手），不是黑手套 ----
     底色是手背的暖褐黄，靠掌根/指节处偏红；再压一层毛孔、细皮纹、
     极淡的血管，近景才不是一块塑料。UV 只是当噪声用，不追求解剖对位。 */
  var skinTex = null, skinNormal = null, clothNormal = null;
  function makeSkinTex() {
    var S = 512;
    var cv = document.createElement('canvas');
    cv.width = cv.height = S;
    var g = cv.getContext('2d');
    var rnd = U.rng(9137);

    var gr = g.createLinearGradient(0, 0, S, S);
    gr.addColorStop(0.00, '#c08a6e');
    gr.addColorStop(0.35, '#c9957a');
    gr.addColorStop(0.62, '#bd8168');
    gr.addColorStop(1.00, '#b47a62');
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);

    /* 大块斑驳：手背的色差，掌心偏红、指背偏黄 */
    for (var i = 0; i < 90; i++) {
      var x = rnd() * S, y = rnd() * S, r = 24 + rnd() * 90;
      var rg = g.createRadialGradient(x, y, 0, x, y, r);
      var warm = rnd() > 0.45;
      rg.addColorStop(0, warm ? 'rgba(196,120,96,0.16)' : 'rgba(214,176,132,0.15)');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }

    /* 极淡的青色血管：只在极少地方露出来一点，多了就像尸斑 */
    for (var v = 0; v < 9; v++) {
      g.strokeStyle = 'rgba(96,116,132,' + (0.035 + rnd() * 0.045) + ')';
      g.lineWidth = 1.2 + rnd() * 2.4;
      g.beginPath();
      var vx = rnd() * S, vy = rnd() * S;
      g.moveTo(vx, vy);
      for (var k = 0; k < 5; k++) {
        vx += (rnd() - 0.5) * 130; vy += (rnd() - 0.5) * 130;
        g.quadraticCurveTo(vx + (rnd() - 0.5) * 40, vy + (rnd() - 0.5) * 40, vx, vy);
      }
      g.stroke();
    }

    /* 细皮纹：短、浅、方向随机的细线，手背上的纹路 */
    g.lineCap = 'round';
    for (var s = 0; s < 1400; s++) {
      var px = rnd() * S, py = rnd() * S;
      var a0 = rnd() * 6.283, ln = 3 + rnd() * 11;
      g.strokeStyle = 'rgba(120,74,58,' + (0.05 + rnd() * 0.10) + ')';
      g.lineWidth = 0.7 + rnd() * 0.8;
      g.beginPath();
      g.moveTo(px, py);
      g.quadraticCurveTo(
        px + Math.cos(a0 + 0.4) * ln * 0.6, py + Math.sin(a0 + 0.4) * ln * 0.6,
        px + Math.cos(a0) * ln, py + Math.sin(a0) * ln);
      g.stroke();
    }

    /* 毛孔 */
    for (var p = 0; p < 5200; p++) {
      g.globalAlpha = 0.05 + rnd() * 0.09;
      g.fillStyle = rnd() > 0.35 ? '#7b4a38' : '#e0b39a';
      var pr = 0.6 + rnd() * 1.15;
      g.beginPath(); g.arc(rnd() * S, rnd() * S, pr, 0, 6.283); g.fill();
    }
    g.globalAlpha = 1;

    /* 指节褶：几道横过来的淡红压痕，让关节处不是一整片肉 */
    for (var j = 0; j < 12; j++) {
      var jy = (j + 0.5) / 12 * S;
      g.strokeStyle = 'rgba(150,86,66,' + (0.05 + rnd() * 0.06) + ')';
      g.lineWidth = 1.6 + rnd() * 2.2;
      g.beginPath();
      g.moveTo(0, jy);
      for (var q = 0; q <= 8; q++) g.lineTo(q / 8 * S, jy + Math.sin(q * 1.3 + j) * 3.4);
      g.stroke();
    }

    var tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  }

  /* 皮肤法线：比手套细一档，只要一点点凹凸（毛孔 + 皮纹），
     给多了整只手会像砂纸 */
  function makeSkinNormal() {
    var S = 256;
    var hgt = new Float32Array(S * S);
    for (var y = 0; y < S; y++) {
      for (var x = 0; x < S; x++) {
        var u = x / S, v = y / S;
        var g = Math.sin(u * 311.0) * Math.sin(v * 279.0) * 0.20
              + Math.sin((u * 2.0 - v) * 173.0 + 0.7) * 0.11
              + Math.sin((u + v * 1.7) * 431.0) * 0.06;
        hgt[y * S + x] = g;
      }
    }
    var data = new Uint8Array(S * S * 4);
    for (var y2 = 0; y2 < S; y2++) {
      for (var x2 = 0; x2 < S; x2++) {
        var xl = (x2 - 1 + S) % S, xr = (x2 + 1) % S;
        var yt = (y2 - 1 + S) % S, yb = (y2 + 1) % S;
        var gx = (hgt[y2 * S + xr] - hgt[y2 * S + xl]) * 1.1;
        var gy = (hgt[yb * S + x2] - hgt[yt * S + x2]) * 1.1;
        var nx = -gx, ny = -gy, nz = 1;
        var ln = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        var i = (y2 * S + x2) * 4;
        data[i] = Math.round((nx / ln * 0.5 + 0.5) * 255);
        data[i + 1] = Math.round((ny / ln * 0.5 + 0.5) * 255);
        data[i + 2] = Math.round((nz / ln * 0.5 + 0.5) * 255);
        data[i + 3] = 255;
      }
    }
    var tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    tex.needsUpdate = true;
    return tex;
  }

  function handMats() {
    if (HM) return;
    if (!skinTex) skinTex = makeSkinTex();
    if (!skinNormal) skinNormal = makeSkinNormal();
    if (!gloveNormal) gloveNormal = makeGloveNormal();
    /* 手：裸手肤色。sheen 一点点模拟皮下散射，clearcoat 一点点汗水。
       底色不能给纯白 —— 纯白 + clearcoat 在正午光下就是一双塑料手，
       要压一点冷灰、留一点血色，指节和指尖才不会像假肢 */
    HM = new THREE.MeshPhysicalMaterial({
      map: skinTex, color: 0xdcb7a3, roughness: 0.74, metalness: 0.0,
      envMapIntensity: 0.30, normalMap: skinNormal,
      normalScale: new THREE.Vector2(0.30, 0.30),
      sheen: 0.05, sheenColor: new THREE.Color('#e3b1a0'), sheenRoughness: 0.92,
      clearcoat: 0.02, clearcoatRoughness: 0.86
    });
    /* 袖口：防水夹克的藏青灰布，不能再用黑——黑袖口会让整只手显成一团 */
    HC = new THREE.MeshStandardMaterial({
      color: '#46535e', roughness: 0.80, metalness: 0.03, envMapIntensity: 0.34,
      normalMap: gloveNormal, normalScale: new THREE.Vector2(0.28, 0.28)
    });
    /* 指甲：半透明的角质，不是一块铜片 */
    HB = new THREE.MeshPhysicalMaterial({
      color: '#d9a891', roughness: 0.34, metalness: 0.0,
      clearcoat: 0.32, clearcoatRoughness: 0.30,
      transparent: true, opacity: 0.92
    });
    /* 指甲根那圈浅沟：肤色再暗一档。以前错用了袖口材质，指尖底下
       一圈灰蓝，远看像五颗蓝白药片 */
    HN = new THREE.MeshStandardMaterial({
      color: '#a9705a', roughness: 0.74, metalness: 0.0, envMapIntensity: 0.28
    });
  }

  /* ============================================================
     手：连续曲面 + 变半径曲线管
     之前是"几个压扁的球 + 一节节胶囊"，指节接缝处一圈黑边、指头像插在掌上的管子，
     远看就是两只机械手。这里整只手重做：

       · 手掌 —— 沿 y 放样的超椭圆截面，一块连续曲面，从腕到指根宽度、厚度都是弧线收放
       · 手指 —— 一条折线加变半径的管（平行传输建标架），指节处半径微鼓，指尖收成圆顶
       · 拇指 —— 从掌侧长出来的一条弯管
       · 腕 / 袖口 —— 继续是独立的锥体与针织棱，但接缝藏在袖口里

     截面用超椭圆（sq > 2）而不是椭圆：真手的横断面是"圆角方"，纯椭圆会像香肠。
     ============================================================ */

  /* 一圈超椭圆截面点：sq 越大越"方" */
  function ringPts(rx, rz, segs, sq, ox, oz) {
    var out = [];
    for (var i = 0; i < segs; i++) {
      var a = i / segs * Math.PI * 2;
      var c = Math.cos(a), s = Math.sin(a);
      var px = (c < 0 ? -1 : 1) * Math.pow(Math.abs(c), 2 / sq);
      var pz = (s < 0 ? -1 : 1) * Math.pow(Math.abs(s), 2 / sq);
      out.push([ox + px * rx, oz + pz * rz]);
    }
    return out;
  }

  /* 统一收尾：算好法线再用"面朝外"的检查兜一次绕序（y 轴放样很容易反） */
  function finalize(geo, cx, cy, cz) {
    geo.computeVertexNormals();
    var n = geo.attributes.normal, p = geo.attributes.position;
    var score = 0, m = Math.min(p.count, 80);
    for (var i = 0; i < m; i++) {
      score += n.getX(i) * (p.getX(i) - (cx || 0)) +
               n.getY(i) * (p.getY(i) - (cy || 0)) +
               n.getZ(i) * (p.getZ(i) - (cz || 0));
    }
    if (score < 0) {
      var arr = geo.index.array;
      for (var k = 0; k < arr.length; k += 3) {
        var t = arr[k + 1]; arr[k + 1] = arr[k + 2]; arr[k + 2] = t;
      }
      geo.index.needsUpdate = true;
      geo.computeVertexNormals();
    }
    geo.computeBoundingSphere();
    return geo;
  }

  /* 沿 y 放样一块连续的肉：sections = [{y, rx, rz, cz, sq}] */
  function loft(sections, segs, capTop, capBottom) {
    var pos = [], uv = [], idx = [];
    var n = sections.length, i, r;
    for (r = 0; r < n; r++) {
      var s = sections[r];
      var ring = ringPts(s.rx, s.rz, segs, s.sq || 2.3, 0, s.cz || 0);
      for (i = 0; i < segs; i++) {
        pos.push(ring[i][0], s.y, ring[i][1]);
        uv.push(i / segs, r / (n - 1));
      }
    }
    for (r = 0; r < n - 1; r++) {
      for (i = 0; i < segs; i++) {
        var a0 = r * segs + i, b0 = r * segs + (i + 1) % segs;
        var c0 = (r + 1) * segs + i, d0 = (r + 1) * segs + (i + 1) % segs;
        idx.push(a0, b0, c0, b0, d0, c0);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);

    /* 端头：收一个小圆顶，别留一个能看到内壁的洞 */
    function capAt(sIdx, dir) {
      var s2 = sections[sIdx];
      var k0 = Math.min(s2.rx, s2.rz) * 0.45;
      var startV = pos.length / 3;
      var STEPS = 4, k, i2;
      for (k = 1; k <= STEPS; k++) {
        var th = k / STEPS * Math.PI / 2;
        var f = Math.cos(th);
        var yy = s2.y + dir * k0 * Math.sin(th);
        var rr = ringPts(s2.rx * f, s2.rz * f, segs, s2.sq || 2.3, 0, s2.cz || 0);
        for (i2 = 0; i2 < segs; i2++) {
          pos.push(rr[i2][0], yy, rr[i2][1]);
          uv.push(i2 / segs, dir > 0 ? 1 : 0);
        }
      }
      var baseRing = sIdx * segs;
      for (i2 = 0; i2 < segs; i2++) {
        idx.push(baseRing + i2, startV + i2, baseRing + (i2 + 1) % segs);
        idx.push(baseRing + (i2 + 1) % segs, startV + i2, startV + (i2 + 1) % segs);
      }
      for (k = 1; k < STEPS; k++) {
        var o0 = startV + (k - 1) * segs, o1 = startV + k * segs;
        for (i2 = 0; i2 < segs; i2++) {
          var p0 = o0 + i2, p1 = o0 + (i2 + 1) % segs;
          var q0 = o1 + i2, q1 = o1 + (i2 + 1) % segs;
          idx.push(p0, q0, p1, p1, q0, q1);
        }
      }
      var pole = pos.length / 3;
      pos.push(0, s2.y + dir * k0, s2.cz || 0);
      uv.push(0.5, 0.5);
      var last = startV + (STEPS - 1) * segs;
      for (i2 = 0; i2 < segs; i2++) idx.push(last + i2, pole, last + (i2 + 1) % segs);
    }
    if (capTop) capAt(sections.length - 1, 1);
    if (capBottom) capAt(0, -1);

    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    return finalize(geo, 0, (sections[0].y + sections[sections.length - 1].y) * 0.5, 0.004);
  }

  /* 沿折线生成变半径管（平行传输标架，不会扭） */
  function tube(pts, radii, segs) {
    var n = pts.length, i, s;
    var tan = [], nor = [];
    for (i = 0; i < n; i++) {
      var p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(n - 1, i + 1)];
      var t = new THREE.Vector3().subVectors(p1, p0);
      if (t.lengthSq() < 1e-10) t.set(0, 1, 0);
      tan.push(t.normalize());
    }
    var ref = new THREE.Vector3(1, 0, 0);
    if (Math.abs(tan[0].dot(ref)) > 0.9) ref.set(0, 0, 1);
    var nm = ref.clone().sub(tan[0].clone().multiplyScalar(tan[0].dot(ref))).normalize();
    for (i = 0; i < n; i++) {
      if (i > 0) nm = nm.clone().sub(tan[i].clone().multiplyScalar(tan[i].dot(nm))).normalize();
      nor.push(nm.clone());
    }

    /* 指尖：沿切线再走几环，半径按 cos 收成圆顶 */
    var lastP = pts[n - 1].clone(), lastT = tan[n - 1].clone(), lastR = radii[n - 1];
    var CAP = 5;
    for (var c = 1; c <= CAP; c++) {
      var th = c / CAP * Math.PI / 2;
      pts.push(lastP.clone().addScaledVector(lastT, lastR * Math.sin(th)));
      radii.push(lastR * Math.cos(th));
      tan.push(lastT.clone());
      nor.push(nor[n - 1].clone());
    }
    n = pts.length;

    var pos = [], uv = [], idx = [];
    for (i = 0; i < n; i++) {
      var T = tan[i], U = nor[i];
      var V = new THREE.Vector3().crossVectors(T, U).normalize();
      for (s = 0; s < segs; s++) {
        var a = s / segs * Math.PI * 2;
        var ca = Math.cos(a), sa = Math.sin(a), r = radii[i];
        pos.push(pts[i].x + U.x * ca * r + V.x * sa * r,
                 pts[i].y + U.y * ca * r + V.y * sa * r,
                 pts[i].z + U.z * ca * r + V.z * sa * r);
        uv.push(s / segs, i / (n - 1));
      }
    }
    for (i = 0; i < n - 1; i++) {
      for (s = 0; s < segs; s++) {
        var a0 = i * segs + s, b0 = i * segs + (s + 1) % segs;
        var c0 = (i + 1) * segs + s, d0 = (i + 1) * segs + (s + 1) % segs;
        idx.push(a0, b0, c0, b0, d0, c0);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    var mid = pts[Math.floor(n * 0.5)];
    return finalize(geo, mid.x, mid.y, mid.z);
  }

  /* 一只手套：掌心在原点，指头朝 +y，指尖向 -z 卷回来（抱住鱼腹/鱼身） */
  function buildHand(isRight) {
    handMats();
    var g = new THREE.Group();
    var sx = isRight ? -1 : 1;   // 镜像：拇指在内侧

    /* ---- 手掌：一块连续的曲面，腕粗 → 掌最宽 → 指根收 ----
       截面在 y 上再二分一次（9 → 17 段），环向 30 → 44 边：
       近景时手背的转折不再是"几段直棱拼出来的折面" */
    var palmBase = [
      { y: -0.062, rx: 0.0300, rz: 0.0185, cz: 0.0022, sq: 2.15 },
      { y: -0.048, rx: 0.0398, rz: 0.0193, cz: 0.0014, sq: 2.30 },
      { y: -0.030, rx: 0.0458, rz: 0.0194, cz: 0.0012, sq: 2.45 },
      { y: -0.008, rx: 0.0492, rz: 0.0187, cz: 0.0016, sq: 2.55 },
      { y: 0.014, rx: 0.0498, rz: 0.0173, cz: 0.0020, sq: 2.55 },
      { y: 0.036, rx: 0.0482, rz: 0.0151, cz: 0.0018, sq: 2.45 },
      { y: 0.052, rx: 0.0452, rz: 0.0128, cz: 0.0004, sq: 2.30 },
      { y: 0.064, rx: 0.0400, rz: 0.0106, cz: -0.0004, sq: 2.15 },
      { y: 0.073, rx: 0.0324, rz: 0.0079, cz: -0.0008, sq: 2.00 }
    ];
    var palmSections = [];
    for (var pi = 0; pi < palmBase.length; pi++) {
      palmSections.push(palmBase[pi]);
      if (pi < palmBase.length - 1) {
        var pa = palmBase[pi], pb = palmBase[pi + 1];
        palmSections.push({
          y: (pa.y + pb.y) * 0.5,
          rx: (pa.rx + pb.rx) * 0.5, rz: (pa.rz + pb.rz) * 0.5,
          cz: (pa.cz + pb.cz) * 0.5, sq: (pa.sq + pb.sq) * 0.5
        });
      }
    }
    var palmMesh = new THREE.Mesh(loft(palmSections, 44, true, true), HM);
    palmMesh.castShadow = false;
    g.add(palmMesh);

    /* ---- 大鱼际 / 小鱼际：真人手掌最好认的两块肉垫 ----
       没有这两块，手心永远是一块平板，"塑料感"就是从这儿来的。
       掌面朝 -z，所以两块垫子从 -z 侧微微鼓出来，一半埋进掌里当过渡 */
    var thenar = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 16), HM);
    thenar.scale.set(0.0168, 0.0290, 0.0150);
    thenar.position.set(sx * 0.0292, -0.0125, -0.0042);
    thenar.rotation.set(0, sx * 0.30, sx * -0.14);
    g.add(thenar);
    var hypo = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), HM);
    hypo.scale.set(0.0108, 0.0245, 0.0132);
    hypo.position.set(-sx * 0.0372, -0.0180, -0.0038);
    hypo.rotation.set(0, -sx * 0.22, sx * 0.10);
    g.add(hypo);

    /* ---- 四根手指：一条折线 + 变半径，指节处鼓一点，指尖收圆 ---- */
    var fSpec = [
      { x: -0.0330, splay: -0.034, lens: [0.037, 0.028, 0.021], r: 0.0132 },
      { x: -0.0110, splay: -0.010, lens: [0.040, 0.031, 0.023], r: 0.0138 },
      { x: 0.0114, splay: 0.012, lens: [0.037, 0.029, 0.021], r: 0.0132 },
      { x: 0.0338, splay: 0.040, lens: [0.030, 0.023, 0.017], r: 0.0118 }
    ];
    fSpec.forEach(function (fp) {
      var baseY = 0.046, yy = baseY - 0.018, zz = 0.0036;
      /* ang 是"这一段相对掌心法线往上抬多少"：0 = 直冲掌心外，π/2 = 顺掌面平伸。
         以前从 0.10 起、越往后越大，手指等于先竖起来再往回勾，远看就是一只
         五指朝天的"僵尸手"。真手是从指根平着伸出去、到末节才卷起来包住东西，
         所以这里从 1.30 起、逐段递减：平伸 → 上弯 → 扣住。 */
      var ang = 1.30;
      var pts = [new THREE.Vector3(fp.x, yy, zz)];
      var radii = [fp.r * 1.04];
      var total = 0;
      for (var j = 0; j < 3; j++) {
        /* 四指并拢、整根手指只是一道缓弧：弯太狠就是"握拳"，指尖一球一球并排
           朝镜头，看着像五颗珠子 */
        if (j > 0) ang -= 0.36;
        if (j === 2) ang -= 0.42;
        var seg = 8, len = fp.lens[j], step = len / seg;
        for (var k = 0; k < seg; k++) {
          yy += Math.cos(ang) * step;
          zz -= Math.sin(ang) * step;
          total += step;
          var kk = (j + k / seg) / 3;
          /* 越往指尖越细，两道关节处各鼓一点（不是一串珠子） */
          var rr = fp.r * (1 - 0.34 * kk);
          var jb = Math.exp(-Math.pow((total / (fp.lens[0] + fp.lens[1] + fp.lens[2]) - 0.34) / 0.055, 2)) * 0.095
                 + Math.exp(-Math.pow((total / (fp.lens[0] + fp.lens[1] + fp.lens[2]) - 0.67) / 0.055, 2)) * 0.075;
          radii.push(rr * (1 + jb));
          pts.push(new THREE.Vector3(fp.x + Math.sin(fp.splay) * (yy - baseY), yy, zz));
        }
      }
      /* 指甲要按"指尖还没封顶"的位置放，所以先把末端记下来 */
      var tipRaw = pts[pts.length - 1].clone();
      var tipR = radii[radii.length - 1];
      var fm = new THREE.Mesh(tube(pts, radii, 22), HM);
      fm.castShadow = false;
      g.add(fm);

      /* 指甲：扣在指背（+z 侧）的一小片角质，真人手指近看最认的就是它。
         以前整只手是黑手套，没有指甲，所以怎么加细节都像"机械手"。
         尺寸只到指宽的六成——做成整片盖住指尖，远看就是五颗白药片 */
      var nr = fp.r * 0.92;
      var nail = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), HB);
      nail.scale.set(nr * 0.58, nr * 0.86, nr * 0.20);
      nail.position.set(tipRaw.x + fp.splay * 0.004, tipRaw.y + nr * 0.26, tipRaw.z + tipR * 0.46);
      nail.rotation.x = 0.34;
      g.add(nail);
      /* 指甲根那道浅沟：一块更暗的小片垫在指甲后面 */
      var nroot = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), HN);
      nroot.scale.set(nr * 0.56, nr * 0.22, nr * 0.11);
      nroot.position.set(tipRaw.x + fp.splay * 0.004, tipRaw.y - nr * 0.58, tipRaw.z + tipR * 0.40);
      g.add(nroot);
    });

    /* 手背的四道指伸肌腱：只靠一块光滑的皮，手背永远像个馒头 */
    [-0.0300, -0.0100, 0.0110, 0.0300].forEach(function (tx) {
      var tpn = [
        new THREE.Vector3(tx * 0.52, -0.046, -0.0206),
        new THREE.Vector3(tx * 0.84, -0.008, -0.0212),
        new THREE.Vector3(tx, 0.030, -0.0184),
        new THREE.Vector3(tx, 0.050, -0.0126)
      ];
      var tmesh = new THREE.Mesh(tube(tpn, [0.0024, 0.0027, 0.0025, 0.0020], 10), HM);
      tmesh.castShadow = false;
      g.add(tmesh);
    });

    /* ---- 拇指：从掌侧根部斜着长出来，指尖朝掌心那一侧（-z）卷 ----
       以前拇指整根偏在 +z（手背侧），掌心朝上的时候拇指就朝下翘，
       远看像"手的正反面装反了"——这才是伪人感最重的地方 */
    var tp = [
      new THREE.Vector3(sx * 0.0270, -0.0300, 0.0020),
      new THREE.Vector3(sx * 0.0390, -0.0140, -0.0055),
      new THREE.Vector3(sx * 0.0470, 0.0020, -0.0130),
      new THREE.Vector3(sx * 0.0480, 0.0160, -0.0182),
      new THREE.Vector3(sx * 0.0442, 0.0252, -0.0150)
    ];
    var tr = [0.0168, 0.0152, 0.0132, 0.0116, 0.0100];
    var thumbMesh = new THREE.Mesh(tube(tp, tr, 22), HM);
    g.add(thumbMesh);
    /* 拇指指甲：朝掌心这一侧的上表面（拇指卷起来时指甲朝镜头） */
    var tn = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), HB);
    tn.scale.set(0.0090, 0.0118, 0.0026);
    tn.position.set(sx * 0.0448, 0.0250, -0.0240);
    tn.rotation.set(-0.42, 0, 0);
    g.add(tn);

    /* ---- 腕：从掌根往下伸，接进袖口 ---- */
    var wristSections = [
      { y: -0.148, rx: 0.0330, rz: 0.0288, cz: 0.0034, sq: 2.1 },
      { y: -0.112, rx: 0.0318, rz: 0.0262, cz: 0.0030, sq: 2.1 },
      { y: -0.082, rx: 0.0302, rz: 0.0238, cz: 0.0026, sq: 2.15 },
      { y: -0.062, rx: 0.0298, rz: 0.0216, cz: 0.0022, sq: 2.2 }
    ];
    var wristMesh = new THREE.Mesh(loft(wristSections, 32, false, true), HM);
    wristMesh.rotation.x = 0.05;
    g.add(wristMesh);

    /* 腕骨那两处小凸起（尺骨端 / 桡骨端） */
    var ulna = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), HM);
    ulna.scale.set(0.0118, 0.0180, 0.0122);
    ulna.position.set(-sx * 0.0225, -0.0700, 0.0035);
    g.add(ulna);

    /* ---- 袖口：锥形 + 四道针织棱 + 收紧带 + 金属扣 + 一圈缝线 ---- */
    var cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.0378, 0.0422, 0.032, 28, 1), HC);
    cuff.position.set(0, -0.062, 0.003);
    g.add(cuff);
    for (var ci = 0; ci < 4; ci++) {
      var ring = new THREE.Mesh(new THREE.TorusGeometry(0.0398 + ci * 0.0011, 0.0013, 8, 28), HC);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, -0.050 - ci * 0.008, 0.003);
      g.add(ring);
    }
    var strap = new THREE.Mesh(new THREE.TorusGeometry(0.0416, 0.0022, 8, 28), HC);
    strap.rotation.x = Math.PI / 2;
    strap.position.set(0, -0.077, 0.003);
    g.add(strap);
    /* 金属扣 / 缝线用独立材质：不能借用指甲那块角质，否则扣子像块肉 */
    var metal = new THREE.MeshStandardMaterial({ color: '#9aa4ac', roughness: 0.34, metalness: 0.85 });
    var thread = new THREE.MeshStandardMaterial({ color: '#7d8891', roughness: 0.88, metalness: 0.0 });
    var buckle = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.009, 0.005), metal);
    buckle.position.set(sx * 0.015, -0.077, 0.0405);
    g.add(buckle);
    for (var st = 0; st < 7; st++) {
      var dot = new THREE.Mesh(new THREE.SphereGeometry(0.0010, 8, 6), thread);
      var sa = st / 7 * Math.PI * 1.2 - 0.35;
      dot.position.set(Math.cos(sa) * 0.0414, -0.088, Math.sin(sa) * 0.0414 + 0.003);
      g.add(dot);
    }

    /* ---- 袖筒：一路接到画面外，别让腕部断面露出来（那断面看着像断肢） ---- */
    var sleeveMat = new THREE.MeshStandardMaterial({
      color: '#39434e', roughness: 0.94, metalness: 0.0,
      /* 布纹法线：纯色圆柱在近景就是一根 PVC 管，加了织物颗粒才像袖子 */
      normalMap: gloveNormal, normalScale: new THREE.Vector2(0.55, 0.55)
    });
    var sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.0408, 0.0472, 0.190, 28, 1, true), sleeveMat);
    sleeve.position.set(0, -0.174, 0.004);
    g.add(sleeve);
    /* 三道自然褶皱：手臂弯曲处堆起来的布 */
    for (var sf = 0; sf < 3; sf++) {
      var fold = new THREE.Mesh(new THREE.TorusGeometry(0.0424 + sf * 0.0016, 0.0016, 6, 26), sleeveMat);
      fold.rotation.x = Math.PI / 2;
      fold.position.set(0, -0.118 - sf * 0.045, 0.004);
      g.add(fold);
    }
    var sleeveCap = new THREE.Mesh(new THREE.CircleGeometry(0.0472, 24),
      new THREE.MeshBasicMaterial({ color: '#12161b' }));
    sleeveCap.position.set(0, -0.269, 0.004);
    sleeveCap.rotation.x = -Math.PI / 2;
    g.add(sleeveCap);

    return g;
  }


  /* ---------------- 初始化 ---------------- */
  function ensure() {
    if (ready) return true;
    if (!I.ok) return false;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch (e) {
      I.ok = false;
      return false;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputEncoding = THREE.sRGBEncoding;
    /* 高光压一下：点光很近，不压就是一片惨白 */
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.88;
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = false;
    canvasEl = renderer.domElement;
    canvasEl.className = 'insp-canvas';

    scene = new THREE.Scene();
    /* 镜头贴脸：鱼几乎顶满画幅，才像"端在手里看" */
    cam = new THREE.PerspectiveCamera(30, 2, 0.05, 40);
    cam.position.set(0, 0.10, 2.95);
    cam.lookAt(0, -0.03, 0);

    root = new THREE.Group();
    scene.add(root);

    /* 手里这一坨：鱼 + 两只手，整体轻微浮动 */
    hold = new THREE.Group();
    hold.position.set(0, 0, 0);
    root.add(hold);

    fishPivot = new THREE.Group();
    hold.add(fishPivot);

    handL = buildHand(false);
    handR = buildHand(true);
    handL.traverse(function (o) { o.layers.set(1); });
    handR.traverse(function (o) { o.layers.set(1); });
    hold.add(handL);
    hold.add(handR);
    cam.layers.enable(1);

    /* 只照手的灯：让手套在暗部里有一点轮廓，不抢鱼 */
    var handWarm = new THREE.PointLight(0xffd0a0, 0.16, 3.0, 2.0);
    handWarm.position.set(1.1, -1.15, 1.5);
    handWarm.layers.set(1);
    scene.add(handWarm);
    var handRim = new THREE.PointLight(0x9fd2e8, 0.15, 3.6, 2.0);
    handRim.position.set(-1.3, -0.75, -0.6);
    handRim.layers.set(1);
    scene.add(handRim);

    /* 背后那团光：不是台面，是"出货"时从暗处透出来的一团 */
    glowBack = new THREE.Mesh(
      new THREE.PlaneGeometry(4.2, 2.6),
      new THREE.MeshBasicMaterial({
        color: '#8fa0ad', transparent: true, opacity: 0.10,
        blending: THREE.AdditiveBlending, depthWrite: false,
        alphaMap: radialTex(64, 2.2), side: THREE.DoubleSide
      })
    );
    glowBack.position.set(0, 0.02, -1.7);
    root.add(glowBack);

    /* 光 */
    keyLight = new THREE.DirectionalLight(0xfff1dc, 1.05);
    keyLight.position.set(1.15, 1.95, 2.35);   // 从相机这一侧上方打，手背才有型
    keyLight.castShadow = false;
    scene.add(keyLight);
    scene.add(keyLight.target);

    rimA = new THREE.PointLight(0xffc978, 0.34, 6.5, 1.9);   // 暖金，顺时针
    rimA.position.set(2.1, 0.9, 1.3);
    scene.add(rimA);
    rimB = new THREE.PointLight(0x8fd6e8, 0.30, 6.5, 1.9);   // 冷青，逆时针
    rimB.position.set(-2.0, 0.5, -1.1);
    scene.add(rimB);

    scene.add(new THREE.HemisphereLight(0x9dc2dd, 0x2a241c, 0.20));

    glowLight = new THREE.PointLight(0xffd8a2, 0.0, 5.0, 2);
    glowLight.position.set(0, 0.55, 0.85);
    scene.add(glowLight);

    fill = new THREE.PointLight(0xdfe8f2, 0.30, 5.4, 2.0);
    fill.position.set(-0.7, 0.30, 2.45);
    scene.add(fill);

    /* 肚子下面的一点暖反弹光：托着鱼的手不至于糊成黑块 */
    bounce = new THREE.PointLight(0xffcf9a, 0.17, 3.4, 2.0);
    bounce.position.set(0.05, -0.85, 1.5);
    scene.add(bounce);

    /* 浮尘（史诗起） */
    var mp = new Float32Array(MOTE_N * 3);
    var seed = [];
    for (var i = 0; i < MOTE_N; i++) {
      mp[i * 3] = (Math.random() - 0.5) * 2.4;
      mp[i * 3 + 1] = (Math.random() - 0.5) * 1.5;
      mp[i * 3 + 2] = 0.4 + Math.random() * 0.9;
      seed.push({ y0: mp[i * 3 + 1], sp: 0.10 + Math.random() * 0.24, ph: Math.random() * 6.28 });
    }
    var mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
    motes = new THREE.Points(mg, new THREE.PointsMaterial({
      color: '#ffe0a8', size: 0.03, transparent: true, opacity: 0.0,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
    }));
    motes.userData.seed = seed;
    motes.visible = false;
    root.add(motes);

    /* 扫光带：一道硬边细带 + 一道柔光，从左掠到右 */
    function mkSweep(w, op, power, z) {
      var m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, 3.2),
        new THREE.MeshBasicMaterial({
          color: '#ffffff', transparent: true, opacity: op,
          blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false,
          alphaMap: sweepTex(power), side: THREE.DoubleSide
        })
      );
      m.rotation.z = 0.26;
      m.position.set(-2.2, 0.02, z);
      m.renderOrder = 20;
      m.visible = false;
      root.add(m);
      return m;
    }
    sweepSoft = mkSweep(1.15, 0.13, 1.2, 1.5);
    sweepHard = mkSweep(0.15, 0.26, 2.2, 1.52);

    /* ---------------- 交互 ---------------- */
    canvasEl.style.touchAction = 'none';
    var pinch0 = 0, zoom0 = 1;
    canvasEl.addEventListener('pointerdown', function (e) {
      dragging = 1;
      lastX = e.clientX; lastY = e.clientY;
      canvasEl.setPointerCapture && canvasEl.setPointerCapture(e.pointerId);
      e.stopPropagation();
    });
    var lastX = 0, lastY = 0;
    canvasEl.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      yawT = U.clamp(yawT + dx * 0.010, yawBase - 0.85, yawBase + 0.95);
      pitchT = U.clamp(pitchT + dy * 0.008, pitchBase - 0.45, pitchBase + 0.45);
      e.stopPropagation();
    });
    function up() { dragging = 0; }
    canvasEl.addEventListener('pointerup', up);
    canvasEl.addEventListener('pointercancel', up);
    window.addEventListener('pointerup', up);

    canvasEl.addEventListener('wheel', function (e) {
      zoomT = U.clamp(zoomT * (1 - e.deltaY * 0.0010), 0.88, 1.42);
      e.preventDefault();
      e.stopPropagation();
    }, { passive: false });

    canvasEl.addEventListener('dblclick', function () {
      yawT = yawBase; pitchT = pitchBase; zoomT = 1;
    });

    canvasEl.addEventListener('touchstart', function (e) {
      if (e.touches.length === 2) {
        var dx = e.touches[0].clientX - e.touches[1].clientX;
        var dy = e.touches[0].clientY - e.touches[1].clientY;
        pinch0 = Math.sqrt(dx * dx + dy * dy);
        zoom0 = zoomT;
      }
    }, { passive: true });
    canvasEl.addEventListener('touchmove', function (e) {
      if (e.touches.length === 2 && pinch0 > 0) {
        var dx = e.touches[0].clientX - e.touches[1].clientX;
        var dy = e.touches[0].clientY - e.touches[1].clientY;
        var d = Math.sqrt(dx * dx + dy * dy);
        zoomT = U.clamp(zoom0 * (d / pinch0), 0.88, 1.42);
        e.stopPropagation();
      }
    }, { passive: true });
    canvasEl.addEventListener('touchend', function () { pinch0 = 0; }, { passive: true });

    ready = true;
    return true;
  }

  /* ---------------- 装鱼 ---------------- */
  function disposeFish() {
    for (var i = 0; i < finMats.length; i++) finMats[i].dispose();
    finMats.length = 0;
    if (fishPivot) {
      for (var j = fishPivot.children.length - 1; j >= 0; j--) fishPivot.remove(fishPivot.children[j]);
    }
    fishMesh = null;
  }

  /* 手要按鱼的体型找位置：贴着鱼腹，别悬空也别插进肉里 */
  function placeHands(fish) {
    var bh = (fish.body && fish.body.h ? fish.body.h : 0.24) * 0.5;
    var bw = (fish.body && fish.body.w ? fish.body.w : 0.20) * 0.5;
    /* 手掌大小跟着鱼身粗壮程度走：小鱼用小手，巨物用手掌只能包住一段 */
    handSc = U.clamp(bh / 0.082, 0.80, 1.06);
    handLocalL.x = -0.300;
    handLocalL.y = -bh * 1.14;
    handLocalL.z = bw * 1.08;
    handLocalR.x = 0.300;
    handLocalR.y = -bh * 1.06;
    handLocalR.z = bw * 1.05;
    handL.rotation.set(hbL.x, hbL.y, hbL.z);
    handR.rotation.set(hbR.x, hbR.y, hbR.z);
    handL.visible = handR.visible = !noHands;
  }

  function applyRarity(r) {
    curRarity = r;
    var tint = ['#8fa4b5', '#a9c2d2', '#d0a54c', '#c98fe0', '#ffd76a'][r] || '#d0a54c';

    glowBack.material.color = new THREE.Color(tint);
    motes.material.color = new THREE.Color(tint);
    glowLight.color = new THREE.Color(tint);
    sweepHard.material.color = new THREE.Color(r >= 4 ? '#fff0c4' : '#ffffff');

    motes.visible = r >= 3;
    glowLight.intensity = r >= 2 ? (0.32 + r * 0.20) : 0;
    glowBack.material.opacity = 0.035 + r * 0.030;

    keyLight.intensity = 0.76 + r * 0.04;
    rimA.intensity = 0.32 + r * 0.05;
    rimB.intensity = 0.28 + r * 0.04;
    SWEEP_GAP = [3.2, 3.0, 2.8, 2.5, 2.2][r] || 2.8;
  }

  I.attach = function (container, fish, opts) {
    if (!container || !fish || !I.ok) return false;
    if (!ensure()) return false;
    opts = opts || {};
    /* 默认只摆鱼：图鉴、收获卡都不要手，手只在第一人称手持检视里出现 */
    noHands = opts.hands !== true;
    handL.visible = handR.visible = !noHands;
    holder = container;
    if (canvasEl.parentNode !== container) {
      container.innerHTML = '';
      container.appendChild(canvasEl);
      var hint = document.createElement('span');
      hint.className = 'insp-hint';
      hint.textContent = '拖动转鱼 · 滚轮/双指缩放';
      container.appendChild(hint);
    }
    if (WF.world && WF.world.scene && WF.world.scene.environment) {
      scene.environment = WF.world.scene.environment;
    }

    disposeFish();
    var mesh = WF.buildFishMesh(fish);
    /* 近景下鳍不能再半透明，否则会透出另一侧鳍，看着像鱼皮破洞 */
    mesh.traverse(function (o) {
      if (!o.isMesh || !o.material) return;
      var m = o.material;
      if (m.transparent && !m.map) {
        var nm = m.clone();
        nm.transparent = false;
        nm.opacity = 1;
        nm.depthWrite = true;
        nm.color.lerp(new THREE.Color('#ffffff'), 0.20);
        nm.roughness = 0.62;
        nm.metalness = 0.05;
        o.material = nm;
        o.renderOrder = 0;
        finMats.push(nm);
      }
    });
    fishPivot.add(mesh);
    mesh.rotation.set(0, 0, 0);
    fishMesh = mesh;
    curFish = fish;

    placeHands(fish);
    applyRarity(opts.rarity !== undefined ? opts.rarity : (fish.rarity || 0));

    yaw = yawBase; yawT = yawBase;
    pitch = pitchBase; pitchT = pitchBase;
    zoom = zoomT = 1;
    intro = 0;
    t = 0; last = 0;
    if (sweepHard) { sweepHard.visible = false; sweepSoft.visible = false; }
    resize();
    start();
    return true;
  };

  I.detach = function () {
    stop();
    disposeFish();
    holder = null;
    curFish = null;
    if (canvasEl && canvasEl.parentNode) canvasEl.parentNode.removeChild(canvasEl);
  };

  I.resize = function () { resize(); };

  /* 调试用：把内部 scene 交出去，方便在控制台里查是哪块几何在画面上留了个方块 */
  I._scene = function () { return scene; };
  /* 调试用：跳过入场动画（低帧率环境里拍图不方便等） */
  I._settle = function () { intro = 1; };

  /* 外面（第一人称手持检视）要复用这只手套：同一个模型、同一套材质 */
  WF.buildGloveHand = buildHand;

  I._debug = function () {
    if (!scene || !renderer) return null;
    var info = renderer.info.render;
    return {
      running: running, t: +t.toFixed(2), intro: +intro.toFixed(2), mode: 'hand',
      parent: canvasEl && canvasEl.parentNode ? canvasEl.parentNode.id : null,
      canvas: canvasEl ? [canvasEl.width, canvasEl.height] : null,
      aspect: +cam.aspect.toFixed(3),
      children: scene.children.length, fish: !!fishMesh,
      hands: !!(handL && handR),
      scale: fishPivot ? +fishPivot.scale.x.toFixed(2) : 0,
      tris: info.triangles, calls: info.calls
    };
  };

  var lastW = 0, lastH = 0;
  function resize() {
    if (!holder || !renderer) return;
    var w = holder.clientWidth || 320;
    var h = holder.clientHeight || Math.round(w * 0.5);
    if (w < 2 || h < 2) return;
    lastW = w; lastH = h;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    canvasEl.style.width = '100%';
    canvasEl.style.height = '100%';
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  }

  function start() {
    if (running) return;
    running = true;
    last = 0;
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    if (holder) {
      var cw = holder.clientWidth, ch = holder.clientHeight;
      if (cw > 2 && ch > 2 && (cw !== lastW || ch !== lastH)) resize();
    }
    if (!last) last = now;
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    t += dt;
    intro = Math.min(1, intro + dt / 0.55);
    var e = intro * intro * (3 - 2 * intro);

    /* 松手后慢慢回正，像自己把手里的鱼转回来给人看 */
    if (!dragging) {
      yawT += (yawBase - yawT) * Math.min(1, dt * 0.5);
      pitchT += (pitchBase - pitchT) * Math.min(1, dt * 0.5);
    }
    yaw += (yawT - yaw) * Math.min(1, dt * 7);
    pitch += (pitchT - pitch) * Math.min(1, dt * 7);
    zoom += (zoomT - zoom) * Math.min(1, dt * 8);

    /* 窄屏（手机竖屏）里鱼不能爆框 */
    var aspectFit = U.clamp(cam.aspect / 2.05, 0.62, 1.10);

    if (fishPivot) {
      var sc = scaleBase * zoom * aspectFit * (0.62 + 0.38 * e) * (noHands ? 1.16 : 1);
      fishPivot.scale.setScalar(sc);
      fishPivot.position.set(noHands ? 0 : -0.05, (noHands ? 0.0 : 0.11) - 0.32 * (1 - e), 0);
      fishPivot.rotation.set(pitch, yaw, roll + Math.sin(t * 0.9) * 0.012);
    }
    /* 手跟着鱼一起动（转鱼 = 转手里的东西），但幅度小一半，避免像风车 */
    if (!noHands && handL && handR) {
      var hy = (yaw - yawBase) * 0.55;
      var hp = (pitch - pitchBase) * 0.45;
      /* 手跟着鱼的显示缩放走，否则大鱼边上是两只小手 */
      var hs = sc * handSc;
      handL.scale.setScalar(hs);
      handR.scale.setScalar(hs);
      handL.position.set(handLocalL.x * sc, handLocalL.y * sc, handLocalL.z * sc);
      handR.position.set(handLocalR.x * sc, handLocalR.y * sc, handLocalR.z * sc);
      handL.rotation.set(hbL.x + hp, hbL.y + hy, hbL.z);
      handR.rotation.set(hbR.x + hp, hbR.y + hy, hbR.z);
      var bob = Math.sin(t * 1.05) * 0.012 + Math.sin(t * 1.7 + 1.2) * 0.006;
      hold.position.y = -0.135 + bob - 0.06 * (1 - e);
      hold.rotation.z = 0.115 + Math.sin(t * 0.72) * 0.010;
    } else if (hold) {
      /* 只有鱼：居中对齐，鱼自己轻轻飘，像浮在水里被端详 */
      hold.position.y = Math.sin(t * 1.05) * 0.006 - 0.05 * (1 - e);
      hold.rotation.z = 0.055 + Math.sin(t * 0.72) * 0.008;
    }

    if (fishMesh) {
      /* 手里的鱼也在慢慢摆身体（骨骼波），不然像个标本 */
      if (WF.fishSwing) WF.fishSwing(fishMesh, t * 1.55, 0.046 + curRarity * 0.004, 0.010);
      var tl = fishMesh.userData && fishMesh.userData.tail;
      if (tl) {
        tl.rotation.y = Math.sin(t * 1.95) * 0.16;
        tl.rotation.z = Math.sin(t * 0.95) * 0.045;
      }
      fishMesh.rotation.z = Math.sin(t * 1.45) * 0.018;
    }

    /* 边缘光绕圈：高光沿鳞片流动，这是"出货"最关键的味道 */
    if (rimA) rimA.position.set(Math.cos(t * 0.52) * 2.2, 0.85 + Math.sin(t * 0.85) * 0.45, 1.15 + Math.sin(t * 0.52) * 0.9);
    if (rimB) rimB.position.set(Math.cos(-t * 0.40 + 2.1) * 2.1, 0.40 + Math.sin(t * 0.68 + 1.0) * 0.4, -1.0 + Math.sin(-t * 0.40 + 2.1) * 0.9);
    if (keyLight) keyLight.intensity = (1.02 + curRarity * 0.06) * (0.35 + 0.65 * e);

    if (glowBack) glowBack.material.opacity = (0.035 + curRarity * 0.030) * (0.8 + Math.sin(t * 1.7) * 0.2) * e;

    if (motes && motes.visible) {
      motes.material.opacity = (0.45 + Math.sin(t * 2.0) * 0.12) * e;
      var arr = motes.geometry.attributes.position.array;
      var sd = motes.userData.seed;
      for (var i = 0; i < MOTE_N; i++) {
        var o = sd[i];
        arr[i * 3 + 1] = -0.75 + ((o.y0 + o.ph + t * o.sp) % 1.5);
        arr[i * 3] += Math.sin(t * 0.6 + o.ph) * 0.0016;
      }
      motes.geometry.attributes.position.needsUpdate = true;
    }

    /* 扫光：一个周期扫一次，像摸金出货那道过光 */
    var cyc = t % SWEEP_GAP;
    if (sweepHard && t > 0.4) {
      if (cyc < SWEEP_DUR) {
        var k = cyc / SWEEP_DUR;
        var x = -2.0 + k * 4.0;
        var a = Math.pow(Math.sin(Math.PI * k), 0.55);
        sweepHard.visible = sweepSoft.visible = true;
        sweepHard.position.x = x;
        sweepSoft.position.x = x - 0.05;
        sweepHard.material.opacity = (0.12 + curRarity * 0.022) * a * e;
        sweepSoft.material.opacity = (0.07 + curRarity * 0.012) * a * e;
      } else {
        sweepHard.visible = sweepSoft.visible = false;
      }
    }

    if (fill) fill.intensity = 0.30 * (0.3 + 0.7 * e);
    if (bounce) bounce.intensity = 0.17 * (0.3 + 0.7 * e);
    if (glowLight) glowLight.intensity = (0.32 + curRarity * 0.20) * (0.9 + Math.sin(t * 2.3) * 0.1) * e;

    renderer.render(scene, cam);
  }
})();
