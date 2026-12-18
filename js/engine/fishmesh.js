/* ============================================================
   鱼类：程序化 3D 模型 + 皮肤贴图 + 图鉴插画
   ============================================================ */
(function () {
  var U = WF.util;
  var texCache = {}, meshCache = {};

  /* 鱼体纵向半径曲线。
     hr = 头长占体长的比例（鱼数据里的 body.head，0.14~0.34）。
     这个数以前被完全忽略，所有鱼共用一个固定长度的圆头 —— 鳗鲡和黑鲷的头一模一样，
     侧面看就是"香肠上插了个球"。现在按真鱼的三段走：
       吻端 22% → 头盖 70% → 鳃盖 100% → 躯干最粗 → 尾柄 13%
     头的长度、收窄的起点都由 hr 决定：尖头的鲹、长吻的鲟、短厚头的鲷会真的不一样。 */
  function prof(t, hr) {
    t = U.clamp(t, 0, 1);
    hr = U.clamp(hr || 0.27, 0.13, 0.36);
    var noseEnd = hr * 0.34;
    var headEnd = hr * 1.10;
    var peakT = Math.min(0.52, headEnd + 0.10);
    /* 0.72 次幂：从吻端冲上来很快，但起点不是 0 而是 22%，正前方看仍是圆钝的吻，不是针尖 */
    var a = U.smoothstep(0, noseEnd, t);
    var b = U.smoothstep(noseEnd, headEnd, t);
    var p = 0.25 + 0.75 * (0.62 * Math.pow(a, 0.72) + 0.38 * Math.pow(b, 1.12));
    /* 躯干最粗处：真鱼不是一下到顶再直线下落，鳃盖后还有一小段"肩"。
       幅度从 0.030 收到 0.018 —— 0.030 在背鳍前顶出一个驼峰，像驼背 */
    if (t > headEnd && t < peakT) {
      p += 0.018 * Math.sin(Math.PI * (t - headEnd) / (peakT - headEnd));
    }
    /* 尾柄：收到 13%。指数略大于 1，收得比圆弧更"直"，像一根被掐细的柄而不是喇叭口 */
    var tail = U.smoothstep(peakT, 1.0, t);
    p *= 1 - 0.87 * Math.pow(tail, 1.10);
    /* 吻端封口：前 2.6% 必须收到接近 0。
       不收的话第一圈网格是一个敞口的圆环，从正面能直接看进鱼体内壁（黑窟窿），
       上一版靠 0.62 次幂把整个头压细来"假装"封口，代价是头变成了圆头香肠 */
    if (t < 0.026) {
      var capK = 1 - t / 0.026;
      p *= 1 - 0.94 * Math.pow(capK, 0.82);
    }
    return Math.max(0.006, p);
  }

  /* ---------- 皮肤贴图 ---------- */
  function makeSkin(fi) {
    /* 512 → 640 → 768：检视时鱼头能占半个屏幕，640 下鳞弧已经能看出像素台阶 */
    var S = 768;
    var cv = document.createElement('canvas');
    cv.width = S; cv.height = S;
    var g = cv.getContext('2d');

    var c1 = fi.c1, c2 = fi.c2, ac = fi.fc;
    var grad = g.createLinearGradient(0, 0, 0, S);
    /* 背深腹浅的分布：背脊最暗（背光看几乎是黑的），体侧过渡到银，腹部近白。
       这是"鱼"和"鱼雷"的分界，渐变做不好整条鱼就是一根喷了漆的管子 */
    grad.addColorStop(0.00, shade(c1, 0.70));
    grad.addColorStop(0.05, shade(c1, 0.86));
    grad.addColorStop(0.13, shade(c1, 0.98));
    grad.addColorStop(0.23, shade(c1, 0.87));
    grad.addColorStop(0.33, mix(c1, c2, 0.44));
    grad.addColorStop(0.42, mix(c2, '#ffffff', 0.10));
    grad.addColorStop(0.50, mix(c2, '#ffffff', 0.22));
    grad.addColorStop(0.58, mix(c2, '#ffffff', 0.10));
    grad.addColorStop(0.67, mix(c1, c2, 0.42));
    grad.addColorStop(0.77, shade(c1, 0.88));
    grad.addColorStop(0.87, shade(c1, 0.98));
    grad.addColorStop(0.95, shade(c1, 0.84));
    grad.addColorStop(1.00, shade(c1, 0.70));
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);

    /* 鳞片：交错排列的半圆，每片深浅不一、大小不一。
       密度必须和 makeScaleNormal 的 152 列 × 48 行对齐：uv 里 u 走体长、
       v 走整圈周长（≈ 体长的 0.31），所以纵横向的"片/单位"要比 1 : 0.31，
       否则环向会比纵向密三倍，远看就是一层横向百叶窗纹 */
    var srnd = U.rng(fi.id.length * 3 + 17);
    for (var yy2 = -8; yy2 < S + 14; yy2 += 22.6) {
      var rowI = Math.round(yy2 / 22.6);
      for (var xx2 = -8; xx2 < S + 10; xx2 += 8.0) {
        var oxx = xx2 + (rowI % 2) * 4.0 + (srnd() - 0.5) * 3.4;
        var oyy = yy2 + (srnd() - 0.5) * 2.8;
        g.globalAlpha = 0.030 + srnd() * 0.072;
        g.strokeStyle = srnd() > 0.46 ? shade(c1, 1.42) : shade(c1, 0.58);
        g.lineWidth = 0.7 + srnd() * 0.6;
        var rr0 = 3.6 + srnd() * 1.5;
        g.beginPath();
        g.arc(oxx, oyy, rr0, 0.08 * Math.PI, 0.92 * Math.PI);
        g.stroke();
      }
    }
    g.globalAlpha = 1;

    /* 颗粒感：让大片体色不是一块死色（真鱼皮近看全是细碎光点） */
    for (var kk = 0; kk < 16000; kk++) {
      g.globalAlpha = 0.020 + srnd() * 0.048;
      g.fillStyle = srnd() > 0.5 ? '#ffffff' : '#000000';
      g.fillRect(srnd() * S, srnd() * S, 1.3, 1.3);
    }
    g.globalAlpha = 1;

    /* 鳃盖后缘的软阴影：拉出"头 / 身"的层次 */
    var gsg = g.createLinearGradient(S * 0.155, 0, S * 0.250, 0);
    gsg.addColorStop(0, 'rgba(0,0,0,0.26)');
    gsg.addColorStop(0.42, 'rgba(0,0,0,0.07)');
    gsg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gsg;
    g.fillRect(S * 0.155, 0, S * 0.10, S);

    var pat = fi.pattern;
    var rnd = U.rng(fi.id.length * 7919 + fi.rarity * 131);

    if (pat === 'stripes' || pat === 'bars') {
      var n = pat === 'bars' ? 6 : 11;
      var bAlpha = pat === 'bars' ? 0.42 : 0.28;
      var bc = shade(ac, 0.75);
      for (var i = 0; i < n; i++) {
        var bx = (i + 0.62) / n * S;
        var bw = S / n * (pat === 'bars' ? 0.42 : 0.30);
        /* 真实鱼的暗带不是一根直上直下的矩形：
           它斜着绕体一周，在背缘和腹缘都淡掉，边界是糊的。
           上一版是 6 个 `fillRect`，整条鱼看着像斑马，头尾都被一刀切 */
        var bg = g.createLinearGradient(0, 0, 0, S);
        bg.addColorStop(0.00, 'rgba(0,0,0,0)');
        bg.addColorStop(0.20, bc);
        bg.addColorStop(0.76, bc);
        bg.addColorStop(1.00, 'rgba(0,0,0,0)');
        g.save();
        g.translate(bx, 0);
        g.transform(1, 0, -0.12, 1, 0, 0);          /* 斜 7° */
        g.fillStyle = bg;
        g.globalAlpha = bAlpha;                      /* 柔边：先铺一圈更宽的淡影 */
        g.fillRect(-bw * 0.92, 0, bw * 1.84, S);
        g.globalAlpha = bAlpha;                      /* 芯部 */
        g.fillRect(-bw * 0.46, 0, bw * 0.92, S);
        g.restore();
      }
      g.globalAlpha = 1;
    } else if (pat === 'spots') {
      /* 大小两档点：大点带羽化边，小点压在底下当底纹。
         原来 130 个同尺寸实心圆，看着像撒了把芝麻 */
      for (var s = 0; s < 90; s++) {
        var sx = rnd() * S, sy = rnd() * S;
        var rr2 = 5 + rnd() * 11;
        var sg2 = g.createRadialGradient(sx, sy, rr2 * 0.55, sx, sy, rr2);
        var scol = rnd() > 0.42 ? shade(ac, 0.72) : shade(c1, 0.5);
        sg2.addColorStop(0, scol);
        sg2.addColorStop(0.72, scol);
        sg2.addColorStop(1, 'rgba(0,0,0,0)');
        g.globalAlpha = 0.30 + rnd() * 0.34;
        g.fillStyle = sg2;
        g.fillRect(sx - rr2, sy - rr2, rr2 * 2, rr2 * 2);
      }
      for (var s2 = 0; s2 < 180; s2++) {
        g.globalAlpha = 0.10 + rnd() * 0.22;
        g.fillStyle = rnd() > 0.4 ? shade(ac, 0.82) : shade(c1, 0.6);
        g.beginPath(); g.arc(rnd() * S, rnd() * S, 1.4 + rnd() * 3.2, 0, 6.283); g.fill();
      }
      g.globalAlpha = 1;
    } else if (pat === 'mottle') {
      for (var m = 0; m < 46; m++) {
        /* 斑块以深色为主，浅色只做少量点缀：原来一大半是浅色块，整条鱼发白发灰 */
        var dark = rnd() > 0.28;
        g.globalAlpha = dark ? 0.16 + rnd() * 0.30 : 0.07 + rnd() * 0.10;
        g.fillStyle = dark ? shade(c1, 0.58 + rnd() * 0.18) : shade(c2, 0.92);
        g.beginPath();
        var mx = rnd() * S, my = rnd() * S, mr = 8 + rnd() * 28;
        for (var a = 0; a < 7; a++) {
          var ang = a / 7 * 6.283;
          var rr = mr * (0.6 + rnd() * 0.7);
          var px = mx + Math.cos(ang) * rr, py = my + Math.sin(ang) * rr;
          a === 0 ? g.moveTo(px, py) : g.lineTo(px, py);
        }
        g.closePath(); g.fill();
      }
      g.globalAlpha = 1;
    } else if (pat === 'glow') {
      for (var q = 0; q < 40; q++) {
        var gx = rnd() * S, gy = rnd() * S;
        var gr = g.createRadialGradient(gx, gy, 0, gx, gy, 10 + rnd() * 12);
        gr.addColorStop(0, 'rgba(90,255,240,0.75)');
        gr.addColorStop(1, 'rgba(90,255,240,0)');
        g.fillStyle = gr;
        g.fillRect(gx - 24, gy - 24, 48, 48);
      }
    }
    if (pat === 'silver') {
      g.globalAlpha = 0.22;
      var sg = g.createLinearGradient(0, 0, S, 0);
      sg.addColorStop(0, 'rgba(255,255,255,0)');
      sg.addColorStop(0.4, 'rgba(255,255,255,0.85)');
      sg.addColorStop(0.6, 'rgba(255,255,255,0.2)');
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = sg;
      g.fillRect(0, 0, S, S);
      g.globalAlpha = 1;
    }

    /* ---- 鳃盖：先一层软阴影，再两道弧线（主弧 + 后缘），
       侧面才有"头是头、身是身"的转折。以前只有一条硬线，像用铅笔画了一下 ---- */
    var gsx = S * 0.185;
    var gsGrad = g.createLinearGradient(gsx - S * 0.02, 0, gsx + S * 0.055, 0);
    gsGrad.addColorStop(0, 'rgba(0,0,0,0)');
    gsGrad.addColorStop(0.45, 'rgba(0,0,0,0.20)');
    gsGrad.addColorStop(0.72, 'rgba(0,0,0,0.30)');
    gsGrad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gsGrad;
    g.fillRect(gsx - S * 0.02, 0, S * 0.075, S);

    [-1, 1].forEach(function (sgn) {
      g.strokeStyle = 'rgba(0,0,0,0.34)';
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(S * 0.205, 0);
      g.bezierCurveTo(S * 0.272, S * 0.20, S * 0.272, S * 0.80, S * 0.205, S);
      g.stroke();
      /* 鳃盖上的细纹：几条顺着弧线的浅褶 */
      for (var gg2 = 0; gg2 < 5; gg2++) {
        g.strokeStyle = 'rgba(0,0,0,' + (0.05 + gg2 * 0.012) + ')';
        g.lineWidth = 1.1;
        g.beginPath();
        g.moveTo(S * (0.10 + gg2 * 0.012), 0);
        g.bezierCurveTo(S * (0.17 + gg2 * 0.012), S * 0.20, S * (0.17 + gg2 * 0.012), S * 0.80, S * (0.10 + gg2 * 0.012), S);
        g.stroke();
      }
    });

    /* ---- 侧线：主侧线 + 一排小孔（真鱼的侧线是孔列，不是一条白线） ---- */
    [-1, 1].forEach(function (sgn) {
      var lv = 0.30 + (sgn > 0 ? 0.40 : 0);
      g.strokeStyle = 'rgba(255,255,255,0.20)';
      g.lineWidth = 2.2;
      g.beginPath();
      g.moveTo(S * 0.17, S * lv);
      g.bezierCurveTo(S * 0.48, S * (lv - 0.055), S * 0.76, S * (lv - 0.03), S * 0.965, S * (lv - 0.012));
      g.stroke();
      g.strokeStyle = 'rgba(0,0,0,0.20)';
      g.lineWidth = 1.1;
      g.beginPath();
      g.moveTo(S * 0.17, S * (lv + 0.012));
      g.bezierCurveTo(S * 0.48, S * (lv - 0.043), S * 0.76, S * (lv - 0.018), S * 0.965, S * lv);
      g.stroke();
      for (var lp = 0; lp < 34; lp++) {
        var lu = 0.19 + lp / 34 * 0.77;
        var lvv = lv - 0.05 * Math.sin((lu - 0.17) / 0.8 * 2.1);
        g.globalAlpha = 0.10 + rnd() * 0.10;
        g.fillStyle = '#000000';
        g.beginPath();
        g.ellipse(S * lu, S * lvv, 1.5, 1.0, 0, 0, 6.283);
        g.fill();
      }
      g.globalAlpha = 1;
    });

    /* ---- 头部的感觉孔：吻端和眼下的一排小凹点，近景特写全靠它们撑细节 ---- */
    for (var ph = 0; ph < 26; ph++) {
      var hu = 0.035 + rnd() * 0.15;
      var hv = rnd() > 0.5 ? 0.315 + rnd() * 0.075 : 0.685 - rnd() * 0.075;
      g.globalAlpha = 0.12 + rnd() * 0.16;
      g.fillStyle = '#20140f';
      g.beginPath(); g.arc(S * hu, S * hv, 1.0 + rnd() * 1.5, 0, 6.283); g.fill();
    }
    g.globalAlpha = 1;

    /* ---- 虹彩细点：体侧那层随角度变的青紫碎光，是"真鳞"和"贴图"最明显的区别 ---- */
    var irid = ['rgba(120,200,225,', 'rgba(160,150,230,', 'rgba(210,225,255,'];
    for (var ip = 0; ip < 900; ip++) {
      var iu = 0.14 + rnd() * 0.84;
      var iv = rnd() > 0.5 ? 0.13 + rnd() * 0.27 : 0.60 + rnd() * 0.27;
      var ic = irid[Math.floor(rnd() * 3)];
      g.globalAlpha = 0.018 + rnd() * 0.045;
      g.fillStyle = ic + '1)';
      var ir2 = 1.2 + rnd() * 3.4;
      g.beginPath(); g.arc(S * iu, S * iv, ir2, 0, 6.283); g.fill();
    }
    g.globalAlpha = 1;

    /* ---- 腹面的一点柔光：腹部本来就该比体侧更透亮 ---- */
    var belly = g.createLinearGradient(0, S * 0.40, 0, S * 0.60);
    belly.addColorStop(0, 'rgba(255,255,255,0)');
    belly.addColorStop(0.5, 'rgba(255,255,255,0.09)');
    belly.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = belly;
    g.fillRect(0, S * 0.40, S, S * 0.20);

    var tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    tex.wrapS = THREE.RepeatWrapping;
    return tex;
  }

  function shade(hex, k) {
    var c = new THREE.Color(hex);
    c.multiplyScalar(k);
    return '#' + c.getHexString();
  }
  function mix(a, b, t) {
    var ca = new THREE.Color(a), cb = new THREE.Color(b);
    return '#' + ca.lerp(cb, t).getHexString();
  }
  WF.shadeColor = shade;

  /* ---------- 鳞片法线贴图 ----------
     皮肤贴图只画了颜色，凑近看是"光滑塑料"；补一张法线，鳞片才有起伏。
     注意：r140 里 uvTransform 取的是 map 那张图，往 normalMap 上设 repeat 不生效，
     所以把 18×7 排鳞片直接烘进贴图，UV 本来就是整条鱼 0~1。 */
  var scaleNormalTex = null, scaleRoughTex = null;
  function makeScaleNormal() {
    /* 鳞片密度：96 列 × 34 行。之前 152×54 在 1.1 米的鱼身上等于每片 6 毫米，
       屏幕上只有 4 个像素，近景就叠成一层"搓板"横纹。真鲹类的鳞是 1 厘米上下的，
       所以宁可少而清楚，也不要密到糊 */
    var W = 896, H = 448, COLS = 96, ROWS = 34;
    var hgt = new Float32Array(W * H);
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var tu = x / W;
        var u = tu * COLS, v = y / H * ROWS;
        var row = Math.floor(v), fy = v - row;
        u += (row % 2) * 0.5;
        var col = Math.floor(u), fx = u - col;
        var dx = (fx - 0.5) * 0.88, dy = (fy - 0.60) * 0.92;
        var d = Math.sqrt(dx * dx + dy * dy * 1.30);
        var h = Math.pow(Math.max(0, 1 - d / 0.70), 0.60);      // 鳞心圆顶
        h -= Math.max(0, 1 - Math.abs(d - 0.62) * 9) * 0.40;    // 鳞缘那道沟
        /* 头、尾柄是光滑的：鳞片只长在躯干上。以前整条鱼从头到尾铺满等距鳞，
           远看像裹了层铁网 —— 这是"建模不够细"里最扎眼的一条 */
        var mask = U.smoothstep(0.238, 0.315, tu) * (1 - U.smoothstep(0.895, 0.982, tu));
        hgt[y * W + x] = h * mask;
      }
    }
    var data = new Uint8Array(W * H * 4);
    var str = 0.92;
    for (var y2 = 0; y2 < H; y2++) {
      for (var x2 = 0; x2 < W; x2++) {
        var xl = (x2 - 1 + W) % W, xr = (x2 + 1) % W;
        var yt = (y2 - 1 + H) % H, yb = (y2 + 1) % H;
        var gx = (hgt[y2 * W + xr] - hgt[y2 * W + xl]) * str;
        var gy = (hgt[yb * W + x2] - hgt[yt * W + x2]) * str;
        var nx = -gx, ny = -gy, nz = 1;
        var len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        var i = (y2 * W + x2) * 4;
        data[i] = Math.round((nx / len * 0.5 + 0.5) * 255);
        data[i + 1] = Math.round((ny / len * 0.5 + 0.5) * 255);
        data[i + 2] = Math.round((nz / len * 0.5 + 0.5) * 255);
        data[i + 3] = 255;
      }
    }
    var tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;

    /* 粗糙度贴图：鳞心被水膜磨得发亮（粗糙度低），鳞缝里是哑的。
       只有法线没有粗糙度的话，整条鱼反光均匀，近看还是一块湿塑料 */
    var rdata = new Uint8Array(W * H * 4);
    for (var ry = 0; ry < H; ry++) {
      for (var rx = 0; rx < W; rx++) {
        var hv2 = hgt[ry * W + rx];
        var rv = Math.round(U.clamp(0.86 - hv2 * 0.24, 0.05, 1) * 255);
        var ri = (ry * W + rx) * 4;
        rdata[ri] = rdata[ri + 1] = rdata[ri + 2] = rv;
        rdata[ri + 3] = 255;
      }
    }
    scaleRoughTex = new THREE.DataTexture(rdata, W, H, THREE.RGBAFormat);
    scaleRoughTex.magFilter = THREE.LinearFilter;
    scaleRoughTex.minFilter = THREE.LinearMipmapLinearFilter;
    scaleRoughTex.generateMipmaps = true;
    scaleRoughTex.wrapS = scaleRoughTex.wrapT = THREE.RepeatWrapping;
    scaleRoughTex.needsUpdate = true;
    return tex;
  }

  /* ---------- 虹膜纹理：鱼眼不是一颗纯色玻璃珠 ---------- */
  var irisTex = null;
  function makeIrisTex() {
    var S = 128;
    var cv = document.createElement('canvas');
    cv.width = cv.height = S;
    var g = cv.getContext('2d');
    var c = S / 2;
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, S, S);
    /* 放射纤维 */
    for (var i = 0; i < 96; i++) {
      var a = i / 96 * Math.PI * 2;
      g.strokeStyle = 'rgba(90,82,74,' + (0.10 + (i % 3) * 0.05) + ')';
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(c + Math.cos(a) * S * 0.16, c + Math.sin(a) * S * 0.16);
      g.lineTo(c + Math.cos(a) * S * 0.47, c + Math.sin(a) * S * 0.47);
      g.stroke();
    }
    /* 外圈更暗、内圈一道亮的环 */
    var rg = g.createRadialGradient(c, c, S * 0.18, c, c, S * 0.5);
    rg.addColorStop(0.00, 'rgba(30,26,24,0.42)');
    rg.addColorStop(0.26, 'rgba(255,246,232,0.55)');
    rg.addColorStop(0.62, 'rgba(60,52,46,0.20)');
    rg.addColorStop(0.92, 'rgba(24,20,18,0.55)');
    rg.addColorStop(1.00, 'rgba(20,16,14,0.65)');
    g.fillStyle = rg;
    g.fillRect(0, 0, S, S);
    var t = new THREE.CanvasTexture(cv);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  /* ---------- 鳍条纹理：鳍面上那一道道细棱 ----------
     上一版画的是 66 条竖线，贴在按外接矩形归一化的 UV 上，
     映射出来是"横跨鳍面的横纹"，方向正好和鳍条相反。
     这里改成从基部（u=0）向右放射的扇形线：这才是鳍条从根部摊向鳍缘的样子。 */
  var finTex = null;
  function makeFinTex() {
    var W = 256, H = 256;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var g = cv.getContext('2d');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, W, H);

    /* 鳍膜：基部略暗（贴肉），边缘略透（薄） */
    var mg = g.createLinearGradient(0, 0, W, 0);
    mg.addColorStop(0.00, 'rgba(60,52,48,0.20)');
    mg.addColorStop(0.22, 'rgba(60,52,48,0.05)');
    mg.addColorStop(0.72, 'rgba(255,255,255,0.10)');
    mg.addColorStop(1.00, 'rgba(255,255,255,0.34)');
    g.fillStyle = mg;
    g.fillRect(0, 0, W, H);

    var rnd = U.rng(5521);
    var N = 74;
    for (var i = 0; i < N; i++) {
      var a = (i / (N - 1) - 0.5) * 1.62;
      var x1 = W, y1 = H * 0.5 + Math.tan(a) * W;
      /* 暗棱 + 紧挨着的一道亮线：鳍条本身是硬的，两侧有反光 */
      g.strokeStyle = 'rgba(58,50,46,' + (0.12 + rnd() * 0.10) + ')';
      g.lineWidth = 1.1;
      g.beginPath(); g.moveTo(-4, H * 0.5 + Math.tan(a) * -4); g.lineTo(x1, y1); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,' + (0.10 + rnd() * 0.10) + ')';
      g.lineWidth = 0.9;
      g.beginPath(); g.moveTo(-4, H * 0.5 + Math.tan(a) * -4 + 1.6); g.lineTo(x1, y1 + 1.9); g.stroke();
    }
    /* 鳍面横向的细褶：鳍是软的，光一斜就有横纹 */
    for (var k = 0; k < 26; k++) {
      var yy = k / 26 * H + rnd() * 4;
      g.strokeStyle = 'rgba(70,60,54,' + (0.03 + rnd() * 0.05) + ')';
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(0, yy);
      g.quadraticCurveTo(W * 0.5, yy + (rnd() - 0.5) * 6, W, yy + (rnd() - 0.5) * 4);
      g.stroke();
    }

    var t = new THREE.CanvasTexture(cv);
    t.encoding = THREE.sRGBEncoding;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  }

  /* ---------- 鳍片（竖直平面多边形） ---------- */
  function finGeo(points, rotateUV) {
    var shape = new THREE.Shape();
    shape.moveTo(points[0][0], points[0][1]);
    var mids = [];
    for (var i = 1; i < points.length; i++) mids.push(new THREE.Vector2(points[i][0], points[i][1]));
    /* 用样条穿过去：鳍缘是软的弧线，不是多边形硬边 */
    shape.splineThru(mids);
    shape.closePath();
    /* 鳍膜厚度 8.5 mm → 5.0 mm。一米长的鱼长着一片 8 mm 厚的"塑料板"，
       侧光一打就露馅；真鱼鳍膜 1~2 mm，这里留一点厚度只为避开 z-fighting */
    var geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.0050, bevelEnabled: true, bevelThickness: 0.0022, bevelSize: 0.0018,
      bevelSegments: 2, curveSegments: 14, steps: 1
    });
    geo.translate(0, 0, -0.0014);
    /* 鳍面不要死平：沿长度方向轻微弓一下，光才有过渡 */
    var pos = geo.attributes.position;
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, i, vx;
    for (i = 0; i < pos.count; i++) {
      vx = pos.getX(i);
      if (vx < minX) minX = vx;
      if (vx > maxX) maxX = vx;
      var vy = pos.getY(i);
      if (vy < minY) minY = vy;
      if (vy > maxY) maxY = vy;
    }
    var span = Math.max(1e-4, maxX - minX);
    var spanY = Math.max(1e-4, maxY - minY);
    for (i = 0; i < pos.count; i++) {
      vx = (pos.getX(i) - minX) / span;
      pos.setZ(i, pos.getZ(i) + 0.012 * vx * vx);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    /* ExtrudeGeometry 自带的 UV 是形状坐标，直接贴图会乱；按外接矩形归一化一次。
       注意方向：纹里的鳍条是沿纹理 x 方向放射的。
       尾鳍、胸鳍的"长边"就是体轴方向，u 跟着 x 走正好；
       背鳍、臀鳍的长边是横的（沿体轴排开），鳍条得竖着长，所以传 rotateUV 把 u/v 换过来。
       以前没换，背鳍上是一排横纹，看着像贴了块纱窗。 */
    var uv = geo.attributes.uv;
    for (i = 0; i < uv.count; i++) {
      var uu = (pos.getX(i) - minX) / span, vv = (pos.getY(i) - minY) / spanY;
      if (rotateUV) uv.setXY(i, vv, uu);
      else uv.setXY(i, uu, vv);
    }
    uv.needsUpdate = true;
    return geo;
  }

  /* ---------- 3D 模型 ----------
     脊柱骨链 + 蒙皮：身体网格每点带 skinIndex/skinWeight（相邻两根骨头混合），
     八节骨头从吻端排到尾柄；鳍和眼睛挂在对应的骨头上，身体一摆它们跟着走。
     游动和挣扎都是骨头摆出的 S 形，不再靠整条鱼刚性旋转。 */
  var rigCache = {};
  /* 104×48 → 136×64：检视时鱼会贴到眼前十几厘米，原来的环距在近景能看出
     "一圈一圈的棱"，尤其是腹部高光和背脊转弯处。加密度后每条约 8.7k 顶点，
     只在真正显示时才建网格，同屏最多两三条，帧率没有可见变化 */
  var RINGS = 168, SEG = 80, NBONE = 8;

  function boneFromT(t) {
    var i = Math.round(t * (NBONE - 1));
    return i < 0 ? 0 : (i > NBONE - 1 ? NBONE - 1 : i);
  }

  /* 与实例无关的部分（几何 / 贴图 / 材质）只做一次 */
  function rigAssets(fi) {
    if (rigCache[fi.id]) return rigCache[fi.id];

    var L = 1.0;
    var H = fi.body.h * 0.5, W = fi.body.w * 0.5;
    /* 头长 / 鳃盖位置 / 眼位 / 胸鳍根，全部从 body.head 推出来。
       以前这几处都是写死的比例（鳃盖 0.255、眼 -0.345L、胸鳍 -0.26L），
       结果是一条 14% 短头的小鱼和一条 34% 长头的鲟，五官长在同一个位置上。 */
    var HR = U.clamp(fi.body.head || 0.27, 0.13, 0.36);
    var headEnd = HR * 1.10;                      /* 鳃盖后缘 */
    var pecT = Math.min(0.64, headEnd + 0.05);    /* 胸鳍根：紧贴鳃盖后面 */
    var eyeT = HR * 0.52;                         /* 眼心：吻端到鳃盖的中间偏前 */

    /* 体轴的纵向偏移：吻端下倾 3%、背脊微拱、尾柄上抬 3%。
       这是整条鱼的"骨架线"，挂在体轴上的每一件东西（背鳍/臀鳍/尾鳍/胸鳍/腹鳍/
       眼睛/鳃盖/嘴）都必须用它，不能各算各的。
       以前只有身体网格用了这条曲线，鳍和眼全按 y=0 挂——
       尾柄已经抬到 +0.030L，尾鳍还钉在 0 上，看起来就是"后鳍整体下沉、和尾柄错开"。 */
    function yOffT(u) {
      return -0.030 * Math.pow(1 - u, 2) + 0.030 * Math.pow(u, 3) + 0.016 * Math.sin(Math.PI * u);
    }

    var verts = [], uvs = [], idxs = [], tArr = [];

    for (var r = 0; r <= RINGS; r++) {
      var t = r / RINGS;
      var p = prof(t, HR);
      var hh = H * p, hw = W * p;
      /* 尾柄竖扁：真鱼靠近尾巴的横断面不是正椭圆，是一把竖着的刀。
         起点从 0.70 提前到 0.64（真鱼尾柄在体长后 1/3 就开始转扁），
         宽度收 30%，高度只收 4% —— 收高会变成"扁嘴鸭"，收宽才是尾柄 */
      var flat = U.smoothstep(0.64, 1.0, t);
      hw *= 1 - 0.30 * flat;
      hh *= 1 - 0.04 * flat;
      var x = (t - 0.5) * L;
      /* 体轴：吻端略下倾、背脊微拱、尾柄上抬（原来是一条直线加一点弯，鱼像根管子） */
      var yOff = yOffT(t);
      /* 鳃盖：整个头比躯干细一档，鳃盖本身再鼓出一块，后缘是道硬台阶。
         只做"头细身粗"的话，头就是个圆筒，侧看没有任何结构。
         区间跟着 headEnd 走，短头鱼和长头鱼的鳃盖才会长在对的地方 */
      var gill = 1;
      if (t < headEnd + 0.02) {
        /* 台阶从 6% 收到 3.8%，区间从 0.30HR 放宽到 0.42HR：
           6% + 窄区间在侧面是一条能看出来的斜折线，鱼头像被套了个壳 */
        var g0 = headEnd - HR * 0.42, g1 = headEnd;
        gill = 0.962 + 0.038 * U.smoothstep(g0, g1, t);
        gill += 0.030 * U.smoothstep(0.02, HR * 0.42, t) * (1 - U.smoothstep(g0 - 0.02, g0 + 0.04, t));
      }
      for (var s = 0; s <= SEG; s++) {
        var a = s / SEG * Math.PI * 2;
        var cy = Math.cos(a), sy = Math.sin(a);
        /* 断面调制：只用平滑的小幅度扰动。
           这里以前写成 pow(|cos|, 0.86)（超椭圆），在 a=90°/270° 处斜率突变，
           相邻环的三角形被翻面剔除，鱼身侧腹就变成"玻璃"，能直接看穿到海面 ——
           所以这里改回椭圆基底 + 多项式微调：背脊略压、腹部略圆、两胁略鼓 */
        var yv = (cy * (1 - 0.075 * cy)) * hh * gill;
        /* 背棱 / 腹棱：真鱼背顶是一道窄脊（V 形），腹部是圆鼓的。
           用高次幂把影响压在顶/底 10° 以内，过渡是光滑的，不会像超椭圆那样翻面 */
        var cyb = Math.max(0, cy), cya = Math.max(0, -cy);
        yv *= 1 + 0.050 * Math.pow(cyb, 18) - 0.016 * Math.pow(cya, 14);
        var zv = (sy * (1 + 0.055 * Math.abs(sy))) * hw * gill;
        /* 两胁的侧棱：很多鱼体侧中线有一道折，光打上去才不是一整块肥皂 */
        zv *= 1 + 0.020 * Math.pow(Math.abs(sy), 24);
        verts.push(x, yOff + yv, zv);
        uvs.push(t, s / SEG);
        tArr.push(t);
      }
    }
    for (var rr = 0; rr < RINGS; rr++) {
      for (var ss = 0; ss < SEG; ss++) {
        var a0 = rr * (SEG + 1) + ss, b0 = a0 + 1, c0 = a0 + SEG + 1, d0 = c0 + 1;
        /* 绕序必须朝外：反了的话正面被剔掉，看到的是鱼体内壁，又平又白，鳍还会透出来 */
        idxs.push(a0, b0, c0, b0, d0, c0);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idxs);
    geo.computeVertexNormals();

    /* 蒙皮权重：沿体轴把每个点绑到相邻两根骨头上 */
    var si = [], sw = [];
    for (var v = 0; v < tArr.length; v++) {
      var u = tArr[v] * (NBONE - 1);
      var i0 = Math.floor(u);
      if (i0 < 0) i0 = 0;
      if (i0 > NBONE - 2) i0 = NBONE - 2;
      var f = u - i0;
      si.push(i0, i0 + 1, 0, 0);
      sw.push(1 - f, f, 0, 0);
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    geo.computeBoundingSphere();

    var skin = texCache[fi.id] || (texCache[fi.id] = makeSkin(fi));
    if (!scaleNormalTex) scaleNormalTex = makeScaleNormal();
    if (!finTex) finTex = makeFinTex();
    /* 湿鱼身：clearcoat 给一层水膜，配合鳞片粗糙度贴图才有"湿亮"的层次；
       清漆层也挂法线，鳞片的起伏在反光里才看得出来 */
    var mat = new THREE.MeshPhysicalMaterial({
      map: skin, color: 0xffffff,
      roughness: 1.0, roughnessMap: scaleRoughTex,
      metalness: 0.04, envMapIntensity: 0.40,
      normalMap: scaleNormalTex, normalScale: new THREE.Vector2(0.19, 0.19),
      clearcoat: 0.26, clearcoatRoughness: 0.50,
      clearcoatNormalMap: scaleNormalTex,
      clearcoatNormalScale: new THREE.Vector2(0.24, 0.24)
    });
    /* 虹彩 + 丝绒：鳞片在斜光下泛的那层青紫、以及鳞缘的柔光。
       r140 有这两个参数；万一某个环境没有，赋值也不会抛错 */
    try {
      mat.iridescence = 0.12;
      mat.iridescenceIOR = 1.22;
      mat.sheen = 0.22;
      mat.sheenRoughness = 0.74;
      mat.sheenColor = new THREE.Color(fi.c2 || '#dfe6ea').lerp(new THREE.Color('#ffffff'), 0.42);
    } catch (e) {}
    /* 鳍以前是半透明的：贴到身体上会透出另一侧的鳍，看起来像鱼皮是玻璃。现在不透明 */
    var finMat = new THREE.MeshPhysicalMaterial({
      /* 鳍色往体色靠：只用 fc 的话，深色的鱼会长出一对发白的塑料鳍 */
      color: new THREE.Color(fi.fc).lerp(new THREE.Color(fi.c1), 0.42).multiplyScalar(0.86),
      map: finTex,
      roughness: 0.42, metalness: 0.02,
      clearcoat: 0.16, clearcoatRoughness: 0.55,
      side: THREE.DoubleSide, transparent: false, opacity: 1, envMapIntensity: 0.46
    });

    /* 尾鳍：按 fin 类型分四种轮廓 */
    var tailH = Math.max(0.046, H * 0.56);
    var tLen = 0.20 * (1 + H * 0.9);
    /* 尾鳍根部收窄到 ±2 cm：以前根部是 ±6.5 cm 的竖直切口，
       贴到 2.6 cm 半径的尾柄上，接缝处像被锯断过 */
    var pts;
    if (fi.fin === 'lunate') {
      pts = [[0, 0.020], [tLen * 0.55, tailH * 0.85], [tLen * 1.02, tailH * 1.12], [tLen * 0.72, tailH * 0.42],
             [tLen * 0.58, 0], [tLen * 0.72, -tailH * 0.42], [tLen * 1.02, -tailH * 1.12], [tLen * 0.55, -tailH * 0.85], [0, -0.020]];
    } else if (fi.fin === 'forked') {
      pts = [[0, 0.022], [tLen * 0.50, tailH * 0.72], [tLen * 0.92, tailH * 0.96], [tLen * 0.58, tailH * 0.30],
             [tLen * 0.46, 0], [tLen * 0.58, -tailH * 0.30], [tLen * 0.92, -tailH * 0.96], [tLen * 0.50, -tailH * 0.72], [0, -0.022]];
    } else if (fi.fin === 'flag') {
      pts = [[0, 0.018], [tLen * 0.70, tailH * 0.55], [tLen * 1.38, tailH * 0.35], [tLen * 1.20, -tailH * 0.15],
             [tLen * 0.80, -tailH * 0.52], [0, -0.018]];
    } else {
      pts = [[0, 0.024], [tLen * 0.45, tailH * 0.82], [tLen * 0.86, tailH * 0.72], [tLen * 1.0, tailH * 0.20],
             [tLen * 1.0, -tailH * 0.20], [tLen * 0.86, -tailH * 0.72], [tLen * 0.45, -tailH * 0.82], [0, -0.024]];
    }
    /* 鳍的 x 坐标按"体长的比例"给，换算成以身体中心为原点的坐标 */
    function fx(u) { return (u - 0.5) * L; }

    /* 鳍的基部必须长在体表上，不能给绝对 y ——
       体高的鱼（黑鲷 H=0.2）背高就在 y=0.2，背鳍基点给 0.5H 等于把整片鳍埋进身体，
       侧面只剩一个尖露在外面。dy / dyL 用同一套 prof 算出背缘 / 腹缘，
       lift / drop 是"在体表之上再垫多高"，单位是半高 H。
       再加上体轴 yOffT(u)：不加的话，越靠后的鳍越"往下掉" —— 尾柄抬了 3% 体长，
       背鳍/臀鳍还按 y=0 算，整排鳍就跟身体错开一条缝。 */
    function dy(u, lift) { return yOffT(u) + H * prof(u, HR) + H * lift; }
    function dyL(u, drop) { return yOffT(u) - (H * prof(u, HR) + H * drop); }

    /* 背鳍：起点跟着鳃盖走（真鱼背鳍不会长在头顶上）。
       点集必须"先走上缘、再沿体表折回"，closePath 才不会把整片鳍拉成一个三角。
       上一版只给了上缘几个点，闭合后就是一片三角形贴在背上 —— 侧看像鲨鱼鳍 */
    var d0 = Math.max(0.20, headEnd + 0.035);
    var dl = Math.min(0.50, 0.86 - d0);            /* 背鳍能铺多长 */
    var dorsalPts = null;
    if (fi.dorsal === 'sail') {
      dorsalPts = [
        [fx(d0), dy(d0, 0.02)],
        [fx(d0 + dl * 0.12), dy(d0 + dl * 0.12, 1.55)],
        [fx(d0 + dl * 0.30), dy(d0 + dl * 0.30, 1.70)],
        [fx(d0 + dl * 0.56), dy(d0 + dl * 0.56, 0.85)],
        [fx(d0 + dl * 0.64), dy(d0 + dl * 0.64, 0.04)]
      ];
    } else if (fi.dorsal === 'long') {
      dorsalPts = [
        [fx(d0), dy(d0, 0.02)],
        [fx(d0 + dl * 0.06), dy(d0 + dl * 0.06, 0.34)],
        [fx(d0 + dl * 0.34), dy(d0 + dl * 0.34, 0.42)],
        [fx(d0 + dl * 0.66), dy(d0 + dl * 0.66, 0.32)],
        [fx(d0 + dl * 0.92), dy(d0 + dl * 0.92, 0.06)],
        [fx(d0 + dl * 0.70), dy(d0 + dl * 0.70, -0.01)],
        [fx(d0 + dl * 0.36), dy(d0 + dl * 0.36, -0.01)],
        [fx(d0 + dl * 0.10), dy(d0 + dl * 0.10, -0.01)]
      ];
    } else if (fi.dorsal === 'comb') {
      /* 鲈形目的"两段背鳍"：前段硬棘高耸，中段凹下去，后段软条再抬一次。
         高度给足：上一版中后段只垫 0.10~0.12H，等于贴着背在走，侧看根本看不出有鳍 */
      dorsalPts = [
        [fx(d0), dy(d0, 0.02)],
        [fx(d0 + dl * 0.10), dy(d0 + dl * 0.10, 0.46)],
        [fx(d0 + dl * 0.30), dy(d0 + dl * 0.30, 0.26)],
        [fx(d0 + dl * 0.48), dy(d0 + dl * 0.48, 0.36)],
        [fx(d0 + dl * 0.74), dy(d0 + dl * 0.74, 0.28)],
        [fx(d0 + dl * 0.88), dy(d0 + dl * 0.88, 0.06)],
        [fx(d0 + dl * 0.70), dy(d0 + dl * 0.70, -0.01)],
        [fx(d0 + dl * 0.40), dy(d0 + dl * 0.40, -0.01)],
        [fx(d0 + dl * 0.14), dy(d0 + dl * 0.14, -0.01)]
      ];
    } else if (fi.dorsal === 'none') {
      dorsalPts = null;
    } else {
      dorsalPts = [
        [fx(d0), dy(d0, 0.02)],
        [fx(d0 + dl * 0.14), dy(d0 + dl * 0.14, 0.40)],
        [fx(d0 + dl * 0.32), dy(d0 + dl * 0.32, 0.30)],
        [fx(d0 + dl * 0.44), dy(d0 + dl * 0.44, 0.06)],
        [fx(d0 + dl * 0.28), dy(d0 + dl * 0.28, -0.01)]
      ];
    }
    /* 臀鳍：真鱼在尾柄腹侧，很小一片，不是从肚子中间长出来的三角。
       同样要给"上缘 + 折回"两组点 */
    var a0 = 0.72;
    var analPts = [
      [fx(a0), dyL(a0, 0.02)],
      [fx(a0 + 0.045), dyL(a0 + 0.045, 0.26)],
      [fx(a0 + 0.13), dyL(a0 + 0.13, 0.20)],
      [fx(a0 + 0.17), dyL(a0 + 0.17, 0.03)],
      [fx(a0 + 0.13), dyL(a0 + 0.13, -0.01)],
      [fx(a0 + 0.05), dyL(a0 + 0.05, -0.01)]
    ];

    function midT(list, fallback) {
      if (!list) return fallback;
      var sx = 0;
      for (var i = 0; i < list.length; i++) sx += list[i][0];
      return (sx / list.length) / L + 0.5;
    }

    rigCache[fi.id] = {
      geo: geo, mat: mat, finMat: finMat, L: L, H: H, W: W,
      HR: HR, headEnd: headEnd, pecT: pecT, eyeT: eyeT,
      /* 挂件要用体轴：把曲线本身带出去，尾巴/胸鳍/腹鳍/眼睛直接查表 */
      yAt: yOffT, yTail: yOffT(1),
      tailGeo: finGeo(pts),
      /* 背鳍、臀鳍的长边是横的，UV 要转 90°，鳍条才是竖着长的 */
      dorsalGeo: dorsalPts ? finGeo(dorsalPts, true) : null,
      dorsalT: midT(dorsalPts, 0.44),
      analGeo: finGeo(analPts, true), analT: midT(analPts, 0.78),
      /* 胸鳍：镰刀形（前缘长、后缘内凹），不是一块三角板 */
      pecGeo: finGeo([[0, 0], [0.072, 0.046], [0.142, 0.010], [0.108, -0.020], [0.034, -0.017]])
    };
    return rigCache[fi.id];
  }

  WF.buildFishMesh = function (fi, opts) {
    var A = rigAssets(fi);
    var L = A.L, H = A.H, W = A.W;

    var g = new THREE.Group();
    var segLen = L / (NBONE - 1);
    var bones = [];
    for (var i = 0; i < NBONE; i++) {
      var b = new THREE.Bone();
      b.name = 'fishBone' + i;
      b.position.x = (i === 0 ? -L * 0.5 : segLen);
      if (i > 0) bones[i - 1].add(b);
      bones.push(b);
    }
    g.add(bones[0]);
    g.updateMatrixWorld(true);

    var skel = new THREE.Skeleton(bones);
    var bodyMesh = new THREE.SkinnedMesh(A.geo, A.mat);
    bodyMesh.name = 'fishBody';
    bodyMesh.castShadow = true;
    /* 蒙皮后的包围体不再可信，关掉视锥剔除，免得贴脸的鱼被整条剔掉 */
    bodyMesh.frustumCulled = false;
    g.add(bodyMesh);
    bodyMesh.updateMatrixWorld(true);
    bodyMesh.bind(skel);

    /* 骨头的静止位置在体轴的固定比例上：挂件按比例换算成相对骨头的偏移 */
    function boneX(idx) { return -L * 0.5 + idx * segLen; }
    function pin(obj, t) {
      var idx = boneFromT(t);
      obj.position.x -= boneX(idx);
      bones[idx].add(obj);
      return obj;
    }

    /* 尾鳍挂在最后一节骨头上：身体摆到哪，尾巴跟到哪。
       尾柄收细之后根部的缝会变大，所以起点从 -0.012 提到 -0.006，让尾鳍长进尾柄里 */
    var tail = new THREE.Group();
    /* y 必须落在尾柄中心上（体轴在 t=1 处抬到 +0.030L），不能给 0：
       给 0 就是尾鳍比尾柄低 3% 体长，上面漏一条缝、下面压进肉里 */
    tail.position.set(L * 0.5 - 0.006, A.yTail, 0);
    var tm = new THREE.Mesh(A.tailGeo, A.finMat);
    tm.name = 'tailFin';
    tm.castShadow = true;
    tail.add(tm);
    pin(tail, 1.0);

    var dorsalMesh = null, analMesh = null, pecs = [];
    if (A.dorsalGeo) {
      dorsalMesh = new THREE.Mesh(A.dorsalGeo, A.finMat);
      dorsalMesh.castShadow = true;
      pin(dorsalMesh, A.dorsalT);
      /* 记下静止旋转：检视动画是在这个基准上叠角度，不能凭空设 */
      dorsalMesh.userData.rot0 = { x: dorsalMesh.rotation.x, y: dorsalMesh.rotation.y, z: dorsalMesh.rotation.z };
    }

    analMesh = new THREE.Mesh(A.analGeo, A.finMat);
    pin(analMesh, A.analT);
    analMesh.userData.rot0 = { x: analMesh.rotation.x, y: analMesh.rotation.y, z: analMesh.rotation.z };

    /* 胸鳍（左右，贴在体表外侧）。位置按鳃盖后缘算：真鱼的胸鳍就长在鳃盖正后方，
       不是体长 26% 处随便挑一个点；角度从 -0.30 收到 -0.14，是"平贴体侧略后掠"，
       原来那副 17° 下垂的样子像企鹅的鳍 */
    var pT0 = A.pecT;
    [-1, 1].forEach(function (sgn) {
      var pm = new THREE.Mesh(A.pecGeo, A.finMat);
      pm.position.set(-L * 0.5 + L * pT0, A.yAt(pT0) - H * prof(pT0, A.HR) * 0.16, sgn * (W * prof(pT0, A.HR) * 0.96));
      pm.rotation.y = sgn * 0.92;
      pm.rotation.z = -0.14;
      pm.userData.sgn = sgn;
      pm.userData.rot0 = { x: 0, y: sgn * 0.92, z: -0.14 };
      pm.userData.pos0 = pm.position.clone();
      pecs.push(pm);
      pin(pm, pT0);
    });

    /* 腹鳍：胸鳍后下方的一对小鳍，几乎每条真鱼都有，以前整条鱼肚子是光的。
       位置贴腹侧（y = -0.72 半高）、往中线收（z = ±0.42 半宽），朝后下方张开 */
    var pvT = Math.min(0.74, pT0 + 0.11);
    var pelvis = [];
    [-1, 1].forEach(function (sgn) {
      var vm = new THREE.Mesh(A.pecGeo, A.finMat);
      vm.scale.set(0.60, 0.50, 1);
      vm.position.set(-L * 0.5 + L * pvT, A.yAt(pvT) - H * prof(pvT, A.HR) * 0.74, sgn * W * prof(pvT, A.HR) * 0.40);
      vm.rotation.y = sgn * 0.52;
      vm.rotation.z = 0.52;
      vm.userData.sgn = sgn;
      vm.userData.rot0 = { x: 0, y: sgn * 0.52, z: 0.52 };
      vm.userData.pos0 = vm.position.clone();
      pelvis.push(vm);
      pin(vm, pvT);
    });

    /* 嘴：吻端一圈口裂 + 上下唇。贴着看的时候，这块决定它是"鱼"还是"鱼雷" */
    var lipMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(fi.c1).multiplyScalar(0.64), roughness: 0.5, metalness: 0.04
    });
    var mouthMat = new THREE.MeshStandardMaterial({ color: '#160c09', roughness: 0.94, metalness: 0 });
    var mX = -L * 0.5 + L * 0.010;
    /* 嘴跟着新体轴走：吻端中心在 yOff(0) = -0.030L 上，不跟就会浮在头顶 */
    var mY = A.yAt(0.01) + H * 0.028;
    /* 头部剖面重做之后吻端细了一圈，嘴不能再按原比例缩：
       取 1.45 倍并留 0.40 的下限，近景才看得出"上下两片唇" */
    var p0 = Math.max(prof(0.014, A.HR) * 1.45, 0.40);
    /* 嘴整组挂在一个 pivot 上：检视动画里"张嘴"要放缩/前移这一整块，
       没有父节点就只能张上唇不动下唇，看着像抽筋 */
    var mouthGrp = new THREE.Group();
    /* 组的原点就放在嘴心：动画里缩放/前移都以嘴为轴，整块嘴才不会往鱼身里缩 */
    mouthGrp.position.set(mX - L * 0.004, mY, 0);
    pin(mouthGrp, 0.02);
    var lips = [];
    function lip(sy, sz, dy, mat) {
      var m = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 14), mat);
      m.scale.set(L * 0.022, sy, sz);
      m.position.set(0, dy, 0);
      mouthGrp.add(m);
      lips.push(m);
      return m;
    }
    /* 注意：所有尺寸都要比该处的体表大一圈（×1.4 以上）。
       之前按 1.0 给，嘴整个埋在吻端的球面里，鱼头看着就是个圆筒 */
    /* 第 26 轮：去掉了吻端那圈"甜甜圈"口环（torus）——正面看是两道厚嘴唇套着，
       近景特别假。改成真实鱼嘴的三件套：两片薄唇 + 一道横向暗缝 + 里面的口腔。 */
    var lipUp = lip(H * p0 * 0.19, W * p0 * 1.26, H * p0 * 0.24, lipMat);
    var lipDn = lip(H * p0 * 0.16, W * p0 * 1.20, -H * p0 * 0.22, lipMat);
    /* 口裂：很薄的一层，宽而扁，正面看是一条横向的"眼形"暗缝 */
    var gape = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), mouthMat);
    gape.scale.set(L * 0.014, H * p0 * 0.15, W * p0 * 1.15);
    gape.position.set(L * 0.002, 0, 0);
    mouthGrp.add(gape);
    /* 口腔内壁：一张嘴就能看见里面那点暗红，比一个黑洞真实 */
    var gullet = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshStandardMaterial({
      color: '#4a1a17', roughness: 0.86, metalness: 0.0
    }));
    gullet.scale.set(L * 0.020, H * p0 * 0.24, W * p0 * 1.02);
    gullet.position.set(-L * 0.006, 0, 0);
    mouthGrp.add(gullet);
    /* 唇缘后面补一小块"吻端肉"：把唇和头连起来，不然两片唇像贴上去的 */
    var snoutPad = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(fi.c1).multiplyScalar(0.86),
        roughness: 0.62, metalness: 0.02
      }));
    snoutPad.scale.set(L * 0.020, H * p0 * 0.42, W * p0 * 1.22);
    snoutPad.position.set(-L * 0.012, 0, 0);
    mouthGrp.add(snoutPad);

    /* 鳃盖后缘：一道道暗缝，侧面才分得清"头"。
       位置改成跟着 headEnd 走 —— 头长的鲟和头短的石斑，鳃盖不能长在同一个坐标上 */
    var gillMat = new THREE.MeshStandardMaterial({ color: '#1d1512', roughness: 0.8, metalness: 0.02 });
    var gT = A.headEnd * 0.97;
    var gh = H * prof(gT, A.HR) * 0.86, gw = W * prof(gT, A.HR);
    var gillArcs = [];
    [-1, 1].forEach(function (sgn) {
      var arc = new THREE.Mesh(new THREE.TorusGeometry(gh * 0.62, Math.max(0.0016, H * 0.012), 6, 20, 1.9), gillMat);
      arc.position.set(-L * 0.5 + L * gT, A.yAt(gT) - 0.004, sgn * gw * 0.55);
      arc.rotation.y = sgn * Math.PI * 0.5;
      arc.rotation.z = -0.55;
      arc.userData.rot0 = { x: arc.rotation.x, y: arc.rotation.y, z: arc.rotation.z };
      gillArcs.push(arc);
      pin(arc, gT);
    });

    /* 眼睛：深色巩膜 + 虹膜 + 瞳孔 + 一点角膜高光。
       巩膜不能用白的——真实鱼眼是暗的，白色球在近景里像贴了两颗塑料珠子 */
    var eyeWhite = new THREE.MeshStandardMaterial({ color: '#332a24', roughness: 0.44, metalness: 0.06 });
    if (!irisTex) irisTex = makeIrisTex();
    var eyeIris = new THREE.MeshStandardMaterial({
      color: new THREE.Color(fi.fc || '#c9a35a').multiplyScalar(0.68),
      map: irisTex, roughness: 0.34, metalness: 0.10
    });
    var eyeDark = new THREE.MeshStandardMaterial({ color: '#050506', roughness: 0.12, metalness: 0.02 });
    var cornea = new THREE.MeshStandardMaterial({
      color: '#ffffff', roughness: 0.03, metalness: 0.0, transparent: true, opacity: 0.20,
      envMapIntensity: 1.2
    });
    /* 眼径：真鱼的眼睛约占体高 6~9%，而且大鱼的眼相对更小。
       以前 H*0.086 不设上限，一条 30 cm 的鲷能长出 3 cm 的圆眼，像卡通角色 */
    var er = U.clamp(H * 0.072, 0.009, 0.026);
    var socketMat = new THREE.MeshStandardMaterial({ color: '#241c17', roughness: 0.72, metalness: 0.02 });
    var eyes = [];
    [-1, 1].forEach(function (sgn) {
      /* 眼位：吻端到鳃盖的中间偏前，紧贴体侧。
         以前写死 -0.345L / prof(0.20)，短头鱼的眼会跑到鳃盖后面去 */
      var eT0 = A.eyeT;
      var ep = prof(eT0, A.HR);
      var ex = -L * 0.5 + L * eT0, ey = A.yAt(eT0) + H * ep * 0.30, ez = sgn * W * ep * 0.92;
      /* 眼窝：一圈略凹的暗环，眼睛才"长"在肉里而不是吸在表面 */
      var sock = new THREE.Mesh(new THREE.TorusGeometry(er * 1.10, er * 0.30, 8, 20), socketMat);
      sock.position.set(ex, ey, ez);
      sock.scale.set(1.0, 1.0, 0.55);
      pin(sock, eT0);
      var e = new THREE.Mesh(new THREE.SphereGeometry(er, 22, 16), eyeWhite);
      e.position.set(ex, ey, ez);
      e.scale.z = 0.66;
      pin(e, eT0);
      eyes.push(e);
      var iris = new THREE.Mesh(new THREE.CircleGeometry(er * 0.86, 26), eyeIris);
      iris.position.set(ex, ey, ez + sgn * er * 0.50);
      iris.rotation.y = sgn > 0 ? 0 : Math.PI;
      pin(iris, eT0);
      var p2 = new THREE.Mesh(new THREE.SphereGeometry(er * 0.46, 16, 12), eyeDark);
      p2.position.set(ex, ey, ez + sgn * er * 0.60);
      p2.scale.z = 0.42;
      pin(p2, eT0);
      var gl = new THREE.Mesh(new THREE.SphereGeometry(er * 0.16, 10, 8), cornea);
      gl.position.set(ex - er * 0.26, ey + er * 0.28, ez + sgn * er * 0.64);
      pin(gl, eT0);
    });

    g.userData.tail = tail;
    g.userData.bodyMesh = bodyMesh;
    g.userData.bones = bones;
    g.userData.skeleton = skel;
    /* 检视动画要用的零件：嘴 / 唇 / 眼 / 鳃盖 / 背鳍 / 臀鳍 / 胸鳍 */
    g.userData.mouth = mouthGrp;
    g.userData.lips = lips;
    g.userData.eyes = eyes;
    g.userData.gills = gillArcs;
    g.userData.dorsal = dorsalMesh;
    g.userData.anal = analMesh;
    g.userData.pecs = pecs;
    g.userData.pelvic = pelvis;
    g.userData.bodyH = H;
    g.userData.bodyW = W;
    g.userData.bodyL = L;
    /* 用名字标记，外部按名字找回 */
    tail.name = 'fishTail';
    return g;
  };

  /* 沿身体的游动波：i=0 是头（不动），往后每一节累加摆角。
     amp 是**尾巴处的总摆角**（弧度），不是单节摆幅——
     先把"每一节的累计角度"定成一条正弦，再取差分成骨头的局部旋转，
     这样整条鱼是一个大 S，而不是七节碎抖。vert 同理控制上下摆。 */
  WF.fishSwing = function (group, phase, amp, vert) {
    var b = group && group.userData && group.userData.bones;
    if (!b) return;
    var n = b.length;
    var prevY = 0, prevZ = 0;
    for (var i = 1; i < n; i++) {
      var k = i / (n - 1);
      /* 越靠尾越大：头颈几乎不动，尾柄甩得最狠 */
      var env = 0.18 + 0.82 * k * k;
      var thY = amp * Math.sin(phase - k * 2.0) * env;
      var thZ = (vert || 0) * Math.sin(phase * 0.62 - k * 1.5) * env;
      b[i].rotation.y = thY - prevY;
      b[i].rotation.z = thZ - prevZ;
      prevY = thY; prevZ = thZ;
    }
  };

  /* 游动姿态：身体走波 + 尾鳍跟一点滞后 */
  WF.animateFish = function (group, t, speed) {
    var sp = speed || 1;
    var w = 4.4 * sp;
    /* 普通巡游尾巴摆 ~7°，全速逃窜 / 搏鱼爆发能甩到 30° 以上 */
    var amp = Math.min(0.62, 0.10 + 0.17 * sp);
    WF.fishSwing(group, t * w, amp, Math.min(0.22, 0.05 + 0.07 * sp));
    var tail = group.userData.tail;
    if (tail) {
      tail.rotation.y = Math.sin(t * w - 2.3) * 0.16;
      tail.rotation.z = Math.sin(t * w * 0.5) * 0.05;
    }
    /* 整体侧倾交给调用方（搏鱼那里要按张力甩），这里不再覆盖 group.rotation */
  };

  /* ============================================================
     图鉴插画（侧视标本风格，按鱼种体型/鳍型/花纹分别绘制）
     ============================================================ */
  function crSpline(pts, seg) {
    /* Catmull-Rom：把 (u,v) 控制点插值成平滑轮廓 */
    var out = [];
    var P = pts.slice();
    P.unshift(pts[0]);
    P.push(pts[pts.length - 1]);
    for (var i = 1; i < P.length - 2; i++) {
      var p0 = P[i - 1], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2];
      for (var s = 0; s < seg; s++) {
        var t = s / seg, t2 = t * t, t3 = t2 * t;
        out.push([
          0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
          0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
        ]);
      }
    }
    out.push([pts[pts.length - 1][0], pts[pts.length - 1][1]]);
    return out;
  }
  function sampleU(curve, u) {
    for (var i = 0; i < curve.length - 1; i++) {
      if (curve[i][0] <= u && curve[i + 1][0] >= u) {
        var k = (u - curve[i][0]) / Math.max(1e-6, curve[i + 1][0] - curve[i][0]);
        return U.lerp(curve[i][1], curve[i + 1][1], k);
      }
    }
    return curve[curve.length - 1][1];
  }

  WF.drawFishArt = function (ctx, fi, W, Hh) {
    ctx.save();
    ctx.clearRect(0, 0, W, Hh);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    var bh = fi.body.h || 0.3;
    var head = fi.body.head || 0.26;
    var totalW = W * 0.86;
    var tailW = totalW * (fi.fin === 'lunate' ? 0.20 : fi.fin === 'flag' ? 0.18 : 0.15);
    var Lb = totalW - tailW;
    /* H 是轮廓的纵向单位（v∈[-1,1]），鱼体实际高度约 2H，留出鳍与留白 */
    var H = Math.min(Lb * bh * 0.55, Hh * 0.29);
    if (H < 8) H = 8;
    var x0 = (W - totalW) / 2;
    var cy = Hh * 0.50;

    /* 体型轮廓：吻端 0 → 尾柄 1（归一化后乘 H / Lb） */
    var tall = bh > 0.34;                 /* 高背鱼（鲷、鲳） */
    var eel = bh < 0.18;                  /* 带鱼、鳗类 */
    var topCtrl = [
      [0, -0.08],
      [head * 0.55, tall ? -0.66 : -0.44],
      [head * 1.02, tall ? -0.96 : -0.62],
      [tall ? 0.40 : 0.46, tall ? -1.0 : -0.78],
      [0.66, tall ? -0.80 : -0.64],
      [0.86, -0.40],
      [0.95, -0.20],
      [1, -0.16]
    ];
    var botCtrl = [
      [0, 0.10],
      [head * 0.6, tall ? 0.54 : 0.36],
      [head * 1.05, tall ? 0.82 : 0.52],
      [tall ? 0.44 : 0.50, tall ? 0.96 : 0.74],
      [0.70, tall ? 0.74 : 0.60],
      [0.88, 0.36],
      [0.96, 0.18],
      [1, 0.14]
    ];
    if (eel) {
      topCtrl = [[0, -0.55], [0.08, -0.85], [0.3, -0.95], [0.6, -0.80], [0.85, -0.45], [0.96, -0.20], [1, -0.14]];
      botCtrl = [[0, 0.10], [0.1, 0.45], [0.34, 0.72], [0.62, 0.70], [0.86, 0.40], [0.96, 0.18], [1, 0.12]];
    }
    var topCurve = crSpline(topCtrl, 8);
    var botCurve = crSpline(botCtrl, 8);

    function px(u) { return x0 + u * Lb; }
    function py(v) { return cy + v * H; }

    /* 背鳍 / 臀鳍 / 尾鳍先画在身体后面 */
    var fc = fi.fc || fi.c1;
    var finGrad = ctx.createLinearGradient(0, cy - H, 0, cy + H);
    finGrad.addColorStop(0, shade(fc, 1.0));
    finGrad.addColorStop(1, mix(fc, fi.c2, 0.35));

    function finPoly(pts, alpha) {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      var g = ctx.createLinearGradient(0, cy - H, 0, cy + H);
      g.addColorStop(0, shade(fc, 1.14));
      g.addColorStop(1, shade(fc, 0.70));
      ctx.fillStyle = g;
      ctx.globalAlpha = alpha === undefined ? 1 : alpha;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.26)';
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    /* 鳍条纹理 */
    function finRays(pts, n) {
      if (H < 46) return;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      ctx.clip();
      ctx.strokeStyle = 'rgba(0,0,0,0.13)';
      ctx.lineWidth = 0.8;
      var x1 = pts[0][0], x2 = pts[pts.length - 1][0];
      for (var r = 1; r < n; r++) {
        ctx.beginPath();
        ctx.moveTo(U.lerp(x1, x2, r / n), pts[0][1]);
        ctx.lineTo(U.lerp(x1, x2, r / n), pts[0][1] + H * 1.8);
        ctx.stroke();
      }
      ctx.restore();
    }

    /* 尾鳍 */
    var tx = px(1), tH = H * 0.18;
    var tl = tailW * 0.92;
    if (fi.fin === 'lunate') {
      finPoly([[tx, cy - tH], [tx + tl, cy - H * 1.15], [tx + tl * 0.62, cy], [tx + tl, cy + H * 1.15], [tx, cy + tH]]);
    } else if (fi.fin === 'forked') {
      finPoly([[tx, cy - tH], [tx + tl * 0.92, cy - H * 0.95], [tx + tl * 0.58, cy], [tx + tl * 0.92, cy + H * 0.95], [tx, cy + tH]]);
    } else if (fi.fin === 'wedge') {
      finPoly([[tx, cy - tH], [tx + tl, cy - H * 0.75], [tx + tl * 1.1, cy], [tx + tl, cy + H * 0.70], [tx, cy + tH]]);
    } else if (fi.fin === 'flag') {
      finPoly([[tx, cy - tH * 0.9], [tx + tl * 0.8, cy - H * 0.55], [tx + tl * 1.25, cy - H * 0.10], [tx + tl * 0.95, cy + H * 0.75], [tx, cy + tH]]);
    } else {
      finPoly([[tx, cy - tH], [tx + tl * 0.85, cy - H * 0.62], [tx + tl * 0.95, cy], [tx + tl * 0.85, cy + H * 0.62], [tx, cy + tH]]);
    }

    /* 背鳍：贴着背线生长 */
    var dTop = fi.dorsal === 'none' ? null : (fi.dorsal || 'short');
    if (dTop) {
      var u1 = fi.dorsal === 'sail' ? 0.16 : 0.22;
      var u2 = fi.dorsal === 'long' ? 0.82 : 0.74;
      var ptsD = [];
      var steps = 12;
      for (var i2 = 0; i2 <= steps; i2++) {
        var uu = U.lerp(u1, u2, i2 / steps);
        ptsD.push([px(uu), py(sampleU(topCurve, uu)) + 2]);
      }
      var peak = fi.dorsal === 'sail' ? 1.5 : fi.dorsal === 'long' ? 0.55 : fi.dorsal === 'comb' ? 0.52 : 0.34;
      for (var j2 = steps; j2 >= 0; j2--) {
        var uu2 = U.lerp(u1, u2, j2 / steps);
        var mid = Math.sin((j2 / steps) * Math.PI);
        var spike = fi.dorsal === 'comb' ? (0.72 + 0.28 * Math.cos(j2 * 1.9)) : 1;
        ptsD.push([px(uu2), py(sampleU(topCurve, uu2)) - H * peak * (0.55 + 0.45 * mid) * spike]);
      }
      finPoly(ptsD, 0.92);
      finRays(ptsD, 9);
    }

    /* 臀鳍 */
    var a1 = 0.58, a2 = 0.80;
    var ptsA = [];
    for (var i3 = 0; i3 <= 6; i3++) {
      var ua = U.lerp(a1, a2, i3 / 6);
      ptsA.push([px(ua), py(sampleU(botCurve, ua)) - 1]);
    }
    for (var j3 = 6; j3 >= 0; j3--) {
      var ub = U.lerp(a1, a2, j3 / 6);
      ptsA.push([px(ub), py(sampleU(botCurve, ub)) + H * (0.12 + 0.26 * Math.sin((j3 / 6) * Math.PI))]);
    }
    finPoly(ptsA, 0.86);
    finRays(ptsA.slice().reverse(), 6);

    /* 身体 */
    ctx.beginPath();
    for (var a = 0; a < topCurve.length; a++) {
      var p = topCurve[a];
      a === 0 ? ctx.moveTo(px(p[0]), py(p[1])) : ctx.lineTo(px(p[0]), py(p[1]));
    }
    for (var b = botCurve.length - 1; b >= 0; b--) {
      var q = botCurve[b];
      ctx.lineTo(px(q[0]), py(q[1]));
    }
    ctx.closePath();

    var g2 = ctx.createLinearGradient(0, cy - H, 0, cy + H);
    g2.addColorStop(0, shade(fi.c1, 0.72));
    g2.addColorStop(0.28, fi.c1);
    g2.addColorStop(0.58, mix(fi.c1, fi.c2, 0.62));
    g2.addColorStop(0.82, fi.c2);
    g2.addColorStop(1, mix(fi.c2, '#ffffff', 0.35));
    ctx.fillStyle = g2;
    ctx.fill();

    /* 花纹（裁剪在体内） */
    ctx.save();
    ctx.clip();
    var rnd = U.rng(4211 + fi.rarity * 131 + fi.id.length * 17);
    if (fi.pattern === 'bars' || fi.pattern === 'stripes') {
      var nb = fi.pattern === 'bars' ? 7 : 13;
      ctx.globalAlpha = fi.pattern === 'bars' ? 0.42 : 0.26;
      ctx.fillStyle = shade(fi.c1, 0.45);
      for (var s3 = 0; s3 < nb; s3++) {
        var bx = x0 + Lb * (0.10 + s3 / nb * 0.92);
        ctx.beginPath();
        ctx.moveTo(bx, cy - H * 1.2);
        ctx.lineTo(bx + Lb / nb * 0.30, cy - H * 1.2);
        ctx.lineTo(bx + Lb / nb * 0.30 - Lb * 0.03, cy + H * 1.2);
        ctx.lineTo(bx - Lb * 0.03, cy + H * 1.2);
        ctx.closePath(); ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (fi.pattern === 'spots') {
      for (var sp = 0; sp < 90; sp++) {
        var sx = x0 + rnd() * Lb, sy = cy + (rnd() - 0.42) * H * 1.5;
        ctx.globalAlpha = 0.16 + rnd() * 0.4;
        ctx.fillStyle = rnd() > 0.45 ? shade(fc, 0.9) : shade(fi.c1, 0.5);
        ctx.beginPath(); ctx.arc(sx, sy, Math.max(0.8, H * (0.012 + rnd() * 0.03)), 0, 6.283); ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (fi.pattern === 'mottle') {
      for (var m3 = 0; m3 < 40; m3++) {
        ctx.globalAlpha = 0.10 + rnd() * 0.26;
        ctx.fillStyle = rnd() > 0.5 ? shade(fi.c1, 0.55) : shade(fi.c2, 0.9);
        ctx.beginPath();
        var mx3 = x0 + rnd() * Lb, my3 = cy + (rnd() - 0.5) * H * 1.3;
        ctx.ellipse(mx3, my3, H * (0.05 + rnd() * 0.14), H * (0.03 + rnd() * 0.07), rnd() * 3, 0, 6.283);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (fi.pattern === 'glow') {
      for (var q3 = 0; q3 < 30; q3++) {
        var gx3 = x0 + rnd() * Lb, gy3 = cy + (rnd() - 0.5) * H;
        var rg = ctx.createRadialGradient(gx3, gy3, 0, gx3, gy3, Math.max(3, H * 0.1));
        rg.addColorStop(0, 'rgba(120,255,235,0.9)');
        rg.addColorStop(1, 'rgba(120,255,235,0)');
        ctx.fillStyle = rg;
        ctx.beginPath(); ctx.arc(gx3, gy3, Math.max(3, H * 0.1), 0, 6.283); ctx.fill();
      }
    }
    if (fi.pattern === 'silver' || fi.rarity >= 2) {
      var sh = ctx.createLinearGradient(0, cy - H * 0.9, 0, cy + H * 0.5);
      sh.addColorStop(0, 'rgba(255,255,255,0.30)');
      sh.addColorStop(0.4, 'rgba(255,255,255,0.05)');
      sh.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sh;
      ctx.fillRect(x0, cy - H * 1.6, Lb, H * 3);
    }
    /* 立体感：背脊受光 + 腹部反光 + 尾部压暗 */
    var hiG = ctx.createRadialGradient(x0 + Lb * 0.30, cy - H * 0.62, H * 0.02,
      x0 + Lb * 0.30, cy - H * 0.62, Lb * 0.52);
    hiG.addColorStop(0, 'rgba(255,255,255,0.34)');
    hiG.addColorStop(0.45, 'rgba(255,255,255,0.10)');
    hiG.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hiG;
    ctx.fillRect(x0, cy - H * 1.6, Lb, H * 3);
    var beG = ctx.createLinearGradient(0, cy + H * 0.10, 0, cy + H * 1.05);
    beG.addColorStop(0, 'rgba(255,255,255,0)');
    beG.addColorStop(0.55, 'rgba(255,255,255,0.10)');
    beG.addColorStop(1, 'rgba(255,255,255,0.26)');
    ctx.fillStyle = beG;
    ctx.fillRect(x0, cy, Lb, H * 1.1);
    var taG = ctx.createLinearGradient(x0 + Lb * 0.62, 0, x0 + Lb * 1.02, 0);
    taG.addColorStop(0, 'rgba(0,0,0,0)');
    taG.addColorStop(1, 'rgba(0,0,0,0.16)');
    ctx.fillStyle = taG;
    ctx.fillRect(x0, cy - H * 1.6, Lb, H * 3);
    /* 鳞片质感（细密、极淡） */
    ctx.globalAlpha = 0.055;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 0.5;
    var sy2 = cy - H * 0.85;
    var rowIdx = 0;
    while (sy2 < cy + H * 0.95) {
      for (var sx2 = x0 + (rowIdx % 2) * 6; sx2 < x0 + Lb; sx2 += 12) {
        ctx.beginPath();
        ctx.arc(sx2, sy2, Math.max(2.6, H * 0.045), Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      }
      sy2 += Math.max(3.4, H * 0.062);
      rowIdx++;
    }
    ctx.globalAlpha = 1;

    /* 鳃盖 + 侧线 */
    var gx = px(head * 1.08);
    ctx.strokeStyle = 'rgba(0,0,0,0.24)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(gx, py(sampleU(topCurve, head * 1.08)) + 2);
    ctx.bezierCurveTo(gx + Lb * 0.05, cy - H * 0.2, gx + Lb * 0.05, cy + H * 0.25, gx - Lb * 0.01, py(sampleU(botCurve, head * 1.05)) - 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.10)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    var lx = px(head * 1.12), ly = cy - H * 0.30;
    ctx.moveTo(lx, ly);
    ctx.bezierCurveTo(px(0.45), cy - H * 0.36, px(0.7), cy - H * 0.20, px(0.96), cy - H * 0.06);
    ctx.stroke();
    ctx.restore();

    /* 体表轮廓 */
    ctx.beginPath();
    for (var a2 = 0; a2 < topCurve.length; a2++) {
      var p2 = topCurve[a2];
      a2 === 0 ? ctx.moveTo(px(p2[0]), py(p2[1])) : ctx.lineTo(px(p2[0]), py(p2[1]));
    }
    for (var b2 = botCurve.length - 1; b2 >= 0; b2--) {
      var q2 = botCurve[b2];
      ctx.lineTo(px(q2[0]), py(q2[1]));
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(0,0,0,0.34)';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    /* 胸鳍（在身体之上） */
    var pfx = px(head * 1.16), pfy = cy + H * 0.06;
    ctx.save();
    ctx.translate(pfx, pfy);
    ctx.rotate(0.42);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(Lb * 0.10, -H * 0.16, Lb * 0.19, -H * 0.08, Lb * 0.21, H * 0.02);
    ctx.bezierCurveTo(Lb * 0.16, H * 0.10, Lb * 0.05, H * 0.09, 0, 0);
    ctx.closePath();
    ctx.fillStyle = shade(fc, 0.92);
    ctx.globalAlpha = 1;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.2)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();

    /* 腹鳍 */
    ctx.save();
    ctx.translate(px(0.42), py(sampleU(botCurve, 0.42)) - 1);
    ctx.rotate(0.9);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Lb * 0.035, H * 0.09);
    ctx.lineTo(Lb * 0.055, H * 0.19);
    ctx.lineTo(Lb * 0.012, H * 0.05);
    ctx.closePath();
    ctx.fillStyle = shade(fc, 0.9);
    ctx.globalAlpha = 1;
    ctx.fill();
    ctx.restore();

    /* 眼睛 */
    var ex = px(head * 0.52), ey = cy - H * 0.26;
    var er = Math.max(2.2, H * 0.088);
    ctx.beginPath(); ctx.arc(ex, ey, er * 1.32, 0, 6.283);
    ctx.fillStyle = shade(fi.c1, 0.62); ctx.fill();
    ctx.beginPath(); ctx.arc(ex, ey, er, 0, 6.283);
    ctx.fillStyle = '#d9d2c2'; ctx.fill();
    ctx.beginPath(); ctx.arc(ex, ey, er * 0.78, 0, 6.283);
    ctx.fillStyle = '#101216'; ctx.fill();
    ctx.beginPath(); ctx.arc(ex - er * 0.26, ey - er * 0.30, er * 0.24, 0, 6.283);
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill();

    /* 嘴线 */
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(px(0.015), cy + H * 0.04);
    ctx.lineTo(px(head * 0.20), cy + H * 0.02);
    ctx.stroke();

    /* 落影 */
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(x0 + Lb * 0.5, cy + H * 0.95, Lb * 0.36, Math.max(2, H * 0.055), 0, 0, 6.283);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.restore();
  };

  WF.getSkinTexture = function (fi) {
    return texCache[fi.id] || (texCache[fi.id] = makeSkin(fi));
  };

  /* ============================================================
     3D 头像：用同一套鱼模型离屏渲染，供图鉴 / 收获卡使用
     （比 2D 矢量插画更接近实拍，且与游戏内模型一致）
     ============================================================ */
  var _pt = null;
  function portraitRig() {
    if (_pt) return _pt;
    var cv = document.createElement('canvas');
    var r = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(1);
    r.setSize(600, 340, false);
    r.setClearColor(0x000000, 0);
    r.outputEncoding = THREE.sRGBEncoding;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    var scene = new THREE.Scene();
    var cam = new THREE.PerspectiveCamera(24, 600 / 340, 0.02, 40);
    cam.position.set(0.04, 0.20, 2.9);
    cam.lookAt(0, -0.02, 0);
    scene.add(new THREE.HemisphereLight(0xe8f2ff, 0x22262c, 1.15));
    var key = new THREE.DirectionalLight(0xfff4e2, 3.4); key.position.set(-2.4, 3.2, 2.6); scene.add(key);
    var fill = new THREE.DirectionalLight(0xa8c4e8, 0.85); fill.position.set(2.6, -0.8, 1.6); scene.add(fill);
    var rim = new THREE.DirectionalLight(0xffffff, 2.2); rim.position.set(1.4, 1.6, -2.8); scene.add(rim);
    var holder = new THREE.Group();
    scene.add(holder);
    _pt = { r: r, scene: scene, cam: cam, cv: cv, holder: holder };
    return _pt;
  }

  WF.fishPortraitCanvas = function (fi) {
    var p = portraitRig();
    try {
      p.scene.environment = (WF.world && WF.world.scene && WF.world.scene.environment) || null;
    } catch (e) { }
    while (p.holder.children.length) p.holder.remove(p.holder.children[0]);
    var m = WF.buildFishMesh(fi);
    var box = new THREE.Box3().setFromObject(m);
    var size = new THREE.Vector3(), ctr = new THREE.Vector3();
    box.getSize(size); box.getCenter(ctr);
    m.position.sub(ctr);
    var s = 1.28 / Math.max(size.x, 1e-4);
    m.scale.multiplyScalar(s);
    m.rotation.y = -0.30;
    m.rotation.z = 0.05;
    p.holder.add(m);
    p.r.render(p.scene, p.cam);
    return p.cv;
  };

  /* 把 3D 头像按比例贴合到任意画布尺寸，带一点落影 */
  WF.paintFishPortrait = function (ctx, fi, W, Hh) {
    var src;
    try { src = WF.fishPortraitCanvas(fi); } catch (e) { src = null; }
    if (!src) { WF.drawFishArt(ctx, fi, W, Hh); return; }
    var ar = src.width / src.height;
    var dw = W * 0.98, dh = dw / ar;
    if (dh > Hh * 0.92) { dh = Hh * 0.92; dw = dh * ar; }
    var dx = (W - dw) / 2, dy = (Hh - dh) / 2;
    /* 落影 */
    ctx.save();
    var sg = ctx.createRadialGradient(W / 2, dy + dh * 0.90, Math.min(W, Hh) * 0.02, W / 2, dy + dh * 0.90, dw * 0.42);
    sg.addColorStop(0, 'rgba(0,0,0,0.42)');
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.ellipse(W / 2, dy + dh * 0.905, dw * 0.38, dh * 0.075, 0, 0, 6.283);
    ctx.fill();
    ctx.restore();
    ctx.drawImage(src, dx, dy, dw, dh);
  };
})();
