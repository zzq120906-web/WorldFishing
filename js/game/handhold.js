/* ============================================================
   第一人称手持检视
   钓完关掉收获卡，鱼就在手里：视角还是玩家自己的视角，
   但两只手把鱼端在镜头前，可以拖着重看、滚轮拉近——
   就是摸金游戏"出货"那一套：手里捧着、慢慢转、边缘光扫过去。

   实现方式：rig 直接挂在 world.camera 下面（相机是 scene 的子节点），
   所以不需要单独的 renderer，主场景照常渲染。
   ============================================================ */
(function () {
  var H = WF.handhold = {};
  var U = WF.util;
  var $ = function (id) { return document.getElementById(id); };

  H.active = false;

  var rig = null, holdGrp = null, handRoot = null, fishPivot = null, fishMesh = null;
  var handL = null, handR = null;
  /* 手组在 holdGrp 里的原始位置：每帧要在这个基准上叠加鱼的摆动位移，
     不然鱼往上一摆就从掌心穿过去、往下一沉就穿出手背 */
  var handBase = null;
  var keyL = null, rimL = null, fillL = null;
  var curFish = null, curInfo = null;
  var show = null;                       // 这条鱼自己的 5–10 秒检视表演
  var poseTmp = { yaw: 0, pitch: 0, roll: 0, dx: 0, dy: 0, dz: 0 };

  var yaw = -0.42, pitch = 0.11, yawT = -0.42, pitchT = 0.11;
  var zoom = 1, zoomT = 1, t = 0, intro = 0;
  var handSc = 0.95;
  var handUnit = 0.30;
  var rigScale = 1;
  /* 手的捧姿：掌心朝上、指尖朝斜上前方（见 mount 里的 qPalm） */
  var qPalm = null;
  var drag = false, lx = 0, ly = 0, pid = null, pinch0 = 0, dragMoved = 0;
  var rodWas = true;
  var built = false;

  /* ---- 出货特效：背光光晕 / 光柱 / 浮尘 / 扫光 / 开场爆闪 ---- */
  var fx = null;                  // { glow, ring, ray, sweep, motes, flash }
  var fxR = 0, fxT = 0, fxCol = null;
  var fxLen = 0.4, fxBody = 0.1;
  var moteSeed = null;

  function radialTex(inner, mid, size) {
    var cv = document.createElement('canvas');
    cv.width = cv.height = size || 128;
    var g = cv.getContext('2d');
    var h = cv.width / 2;
    var gd = g.createRadialGradient(h, h, 0, h, h, h);
    gd.addColorStop(0, inner);
    gd.addColorStop(0.42, mid);
    gd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gd;
    g.fillRect(0, 0, cv.width, cv.height);
    var t2 = new THREE.CanvasTexture(cv);
    t2.needsUpdate = true;
    return t2;
  }
  function sweepTex() {
    var cv = document.createElement('canvas');
    cv.width = 64; cv.height = 8;
    var g = cv.getContext('2d');
    var gd = g.createLinearGradient(0, 0, 64, 0);
    gd.addColorStop(0, 'rgba(255,255,255,0)');
    gd.addColorStop(0.5, 'rgba(255,255,255,1)');
    gd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gd; g.fillRect(0, 0, 64, 8);
    var t3 = new THREE.CanvasTexture(cv);
    t3.needsUpdate = true;
    return t3;
  }
  function rayTex() {
    var cv = document.createElement('canvas');
    cv.width = 128; cv.height = 128;
    var g = cv.getContext('2d');
    var gd = g.createLinearGradient(0, 128, 0, 0);
    gd.addColorStop(0, 'rgba(255,255,255,0)');
    gd.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    gd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gd;
    /* 一道窄光柱：中间亮，两侧淡出 */
    for (var i = 0; i < 128; i++) {
      var a = 1 - Math.abs(i - 64) / 64;
      if (a <= 0) continue;
      g.globalAlpha = Math.pow(a, 2.2) * 0.9;
      g.fillRect(i, 0, 1, 128);
    }
    var t4 = new THREE.CanvasTexture(cv);
    t4.needsUpdate = true;
    return t4;
  }

  function buildFx() {
    var glowT = radialTex('rgba(255,255,255,0.95)', 'rgba(255,255,255,0.34)', 128);
    var fxm = function (map, color, opacity) {
      return new THREE.MeshBasicMaterial({
        map: map, color: new THREE.Color(color || '#ffffff'),
        transparent: true, opacity: opacity === undefined ? 1 : opacity,
        blending: THREE.AdditiveBlending, depthWrite: false,
        side: THREE.DoubleSide, fog: false
      });
    };

    var G = new THREE.Group();
    G.name = 'holdfx';
    holdGrp.add(G);

    /* 背后的光晕：鱼一进画面，后面先亮一团 */
    var glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowT, color: 0xffffff, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, fog: false
    }));
    G.add(glow);

    /* 光柱：从鱼背后往上打的窄光，稀有鱼才有 */
    var ray = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fxm(rayTex(), '#ffffff', 0));
    ray.visible = false;
    G.add(ray);

    /* 品质环：绕着鱼的一道细光晕圈 */
    var ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 64, 1), fxm(glowT, '#ffffff', 0));
    ring.visible = false;
    G.add(ring);

    /* 扫光：一道竖着的柔光横着扫过鱼身（摸金箱子那道光） */
    var sweep = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fxm(sweepTex(), '#fff6d8', 0));
    sweep.visible = false;
    G.add(sweep);

    /* 浮尘：慢慢往上飘的小光点，越好的鱼越多 */
    var N = 160;
    moteSeed = new Float32Array(N * 4);
    for (var i = 0; i < N; i++) {
      moteSeed[i * 4] = Math.random() * 2 - 1;
      moteSeed[i * 4 + 1] = Math.random();
      moteSeed[i * 4 + 2] = Math.random() * 2 - 1;
      moteSeed[i * 4 + 3] = 0.35 + Math.random() * 0.9;
    }
    var mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    var motes = new THREE.Points(mg, new THREE.PointsMaterial({
      map: glowT, color: 0xfff2cc, size: 0.02, sizeAttenuation: true,
      transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
      depthWrite: false, depthTest: true, fog: false
    }));
    motes.frustumCulled = false;
    G.add(motes);

    /* 开场爆闪：贴脸一张柔光，前 0.3 秒压上来再退掉 */
    var flash = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.9), fxm(glowT, '#ffffff', 0));
    flash.position.set(0, 0, 0.16);
    G.add(flash);

    fx = { group: G, glow: glow, ray: ray, ring: ring, sweep: sweep, motes: motes, flash: flash, n: N };
    return fx;
  }

  /* 按鱼的尺寸和品质摆特效 */
  function fxSetup(lenM, bodyW, fish) {
    if (!fx) return;
    fxLen = lenM; fxBody = bodyW || lenM * 0.16;
    fxR = (fish && fish.rarity) || 0;
    var rk = (WF.RARITY && WF.RARITY[fxR]) || { color: '#cfd7de' };
    fxCol = new THREE.Color(rk.color);
    fxT = 0;

    var g = fx.group;
    g.position.set(0, 0, 0);
    g.scale.setScalar(1);

    /* 光晕放在鱼背后：越稀越大越亮 */
    var gs = lenM * (0.80 + fxR * 0.10);
    fx.glow.scale.set(gs, gs * 0.70, 1);
    fx.glow.position.set(0, -lenM * 0.02, -lenM * 0.30);
    fx.glow.material.color.set('#ffffff');
    fx.glow.material.opacity = 0;

    fx.ray.visible = false;
    fx.ray.scale.set(lenM * 0.95, lenM * 1.9, 1);
    fx.ray.position.set(0, lenM * 0.30, -lenM * 0.46);
    fx.ray.material.color.copy(fxCol);
    fx.ray.material.opacity = 0;

    fx.ring.visible = fxR >= 2;
    fx.ring.scale.setScalar(lenM * 1.35);
    fx.ring.position.set(0, 0, -lenM * 0.40);
    fx.ring.material.color.copy(fxCol);
    fx.ring.material.opacity = 0;

    fx.sweep.visible = true;
    fx.sweep.scale.set(lenM * 0.16, lenM * 1.5, 1);
    fx.sweep.position.set(-lenM * 0.9, 0, fxBody * 0.86);
    fx.sweep.material.color.set(fxR >= 3 ? '#fff6dc' : '#fff2d6');
    fx.sweep.material.opacity = 0;

    fx.motes.material.color.copy(fxCol).lerp(new THREE.Color('#ffffff'), 0.45);
    fx.motes.material.size = U.clamp(lenM * 0.008, 0.004, 0.016);
    fx.motes.material.opacity = 0;

    fx.flash.scale.set(2.6, 1.9, 1);
    fx.flash.material.color.set(fxR >= 3 ? rk.color : '#ffffff');
    fx.flash.material.opacity = 0;
  }

  /* ---------------- 搭 rig ---------------- */
  function build() {
    if (built) return true;
    if (!WF.world || !WF.world.camera || !WF.buildGloveHand) return false;
    rig = new THREE.Group();
    rig.name = 'handhold';
    /* 稍低、稍远：鱼在画面偏下，抬头还能看见海和天，才像"站在岸边看鱼" */
    rig.position.set(0.02, -0.032, -0.60);
    WF.world.camera.add(rig);

    holdGrp = new THREE.Group();
    rig.add(holdGrp);
    fishPivot = new THREE.Group();
    holdGrp.add(fishPivot);
    /* 手挂在同一个原点上的 handRoot：跟鱼用同一套旋转，
       手和鱼的相对位置就永远不变 —— 玩家怎么转鱼都不会转出穿模 */
    handRoot = new THREE.Group();
    if (WITH_HANDS) {
      holdGrp.add(handRoot);
      handL = WF.buildGloveHand(false);
      handR = WF.buildGloveHand(true);
      /* inspect 里把手的 layer 设成 1 了，搬过来必须放回 0，否则整只手隐身 */
      handL.traverse(function (o) { o.layers.set(0); });
      handR.traverse(function (o) { o.layers.set(0); });
      handRoot.add(handL);
      handRoot.add(handR);
      /* 量一下手套模型本身多大：手要按"真实的十几厘米"摆，
         不能按模型单位乱给缩放，否则小鱼的手会大得像戴了拳套 */
      handUnit = 0.30;
      try {
        handL.scale.setScalar(1);
        handL.updateMatrixWorld(true);
        var hb = new THREE.Box3().setFromObject(handL);
        var hsz = new THREE.Vector3();
        hb.getSize(hsz);
        var hm = Math.max(hsz.x, hsz.y, hsz.z);
        if (hm > 0.001) handUnit = hm;
      } catch (e) {}
    }

    /* 近景补光：白天太阳够亮，但手套内侧和鱼腹全是暗的，得给一点 */
    keyL = new THREE.PointLight(0xffe8c8, 2.6, 1.8, 2);
    keyL.position.set(0.26, 0.34, 0.26);
    rig.add(keyL);
    rimL = new THREE.PointLight(0xffb877, 2.4, 1.7, 2);
    rimL.position.set(-0.30, 0.26, -0.40);
    rig.add(rimL);
    fillL = new THREE.PointLight(0xbfd8ee, 0.85, 1.5, 2);
    fillL.position.set(-0.36, -0.10, 0.26);
    rig.add(fillL);

    buildFx();

    rig.visible = false;
    built = true;
    return true;
  }

  /* ---------------- 手贴在鱼腹上，但不能插进鱼里 ----------------
     以前手位是"体高乘个系数"猜的：细长的带鱼没问题，扁圆的魟或者鼓肚子
     的龙趸，手掌和指根就整块埋进鱼身，近景一看就是穿模。
     这里改成拿手上真实的顶点去和鱼体截面比：哪个点在鱼体里，就把整只手
     往外、往下推，推到只剩贴着体表为止（留 6% 的接触余量）。 */
  var handVertsL = null, handVertsR = null;

  function collectHandVerts(hand) {
    var out = [];
    hand.updateMatrixWorld(true);
    var inv = new THREE.Matrix4().copy(hand.matrixWorld).invert();
    var tmp = new THREE.Matrix4();
    var v = new THREE.Vector3();
    hand.traverse(function (o) {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
      var pos = o.geometry.attributes.position;
      tmp.multiplyMatrices(inv, o.matrixWorld);
      var step = Math.max(1, Math.floor(pos.count / 460));
      for (var i = 0; i < pos.count; i += step) {
        v.fromBufferAttribute(pos, i).applyMatrix4(tmp);
        out.push(v.clone());
      }
    });
    return out;
  }

  /* 和 fishmesh 里那条纵向半径曲线一致，用来算"这里鱼有多粗" */
  function bodyProf(t) {
    t = U.clamp(t, 0, 1);
    var head = 0.62 + 0.38 * Math.sqrt(U.clamp(t / 0.32, 0, 1));
    var peak = 1 + 0.045 * Math.sin(Math.PI * U.clamp((t - 0.30) / 0.30, 0, 1));
    var tail = 1 - 0.76 * Math.pow(U.smoothstep(0.56, 1.0, t), 1.15);
    var nose = 1;
    if (t < 0.13) {
      var k = (0.13 - t) / 0.13;
      nose = Math.pow(Math.max(0, 1 - k * k), 0.62);
    }
    return Math.max(0.01, head * peak * tail * nose);
  }

  /* 手和鱼不穿模：只守一条硬线——手的最高点不许越过鱼腹中线太多。
     但下移必须限幅：以前是"推到不穿为止"，手指一高就整只手往下沉，
     最后手离鱼腹一大截、指尖朝着镜头举着，看着像两只假手在托空气。
     手指贴着鱼腹、甚至插进去一两毫米，本来就会被鱼挡住看不见。 */
  /* ---------- 要不要摆手 ----------
     第 12 轮起关掉：这双手是纯代码拼的（loft 手掌 + 管道手指），
     比例、指节、袖口都做到了，但离"扫描级真人手"还差一档，
     近景怎么调都带着塑料味。与其一直修，不如把片子交给鱼——
     摸金游戏里出货本来也是物品自己悬着转，不需要一只手。 */
  var WITH_HANDS = false;

  function fitHands(lenM, bodyH, bodyW) {
    if (!handVertsL) handVertsL = collectHandVerts(handL);
    if (!handVertsR) handVertsR = collectHandVerts(handR);
    var topLimit = -bodyH * 0.56;
    var maxPush = bodyH * 0.22;
    var q = new THREE.Vector3();

    function solve(hand, verts) {
      hand.updateMatrix();
      var m = hand.matrix, top = -Infinity;
      for (var i = 0; i < verts.length; i++) {
        q.copy(verts[i]).applyMatrix4(m);
        if (q.y > top) top = q.y;
      }
      var over = top - topLimit;
      if (over > 0) hand.position.y -= Math.min(over * 1.02, maxPush);
      hand.updateMatrix();
    }

    solve(handL, handVertsL);
    solve(handR, handVertsR);
  }

  function clearFish() {
    if (!fishPivot) return;
    for (var i = fishPivot.children.length - 1; i >= 0; i--) fishPivot.remove(fishPivot.children[i]);
    fishMesh = null;
    show = null;
  }

  function mount(fish, info) {
    if (!fish || !built) return false;
    clearFish();
    var mesh = WF.buildFishMesh(fish);
    /* 近景不要半透明鳍，否则会穿帮成"鱼皮破洞"（和图鉴里同一个处理） */
    mesh.traverse(function (o) {
      if (!o.isMesh || !o.material) return;
      var m = o.material;
      if (m.transparent && !m.map) {
        var nm = m.clone();
        nm.transparent = false;
        nm.opacity = 1;
        nm.depthWrite = true;
        nm.color.lerp(new THREE.Color('#ffffff'), 0.16);
        nm.roughness = 0.62;
        nm.metalness = 0.05;
        o.material = nm;
      } else if (m.map) {
        /* 岸边光线是从侧后打来的，鱼身正面全是暗的：给一点自发光底子，
           保住鳞片的纹理和色相（和第 6 轮水下补光同一个思路） */
        var bm = m.clone();
        bm.emissive = new THREE.Color('#ffffff');
        bm.emissiveMap = m.map;
        bm.emissiveIntensity = 0.12;
        bm.envMapIntensity = Math.max(0.35, bm.envMapIntensity || 0.3);
        bm.roughness = Math.min(0.62, bm.roughness === undefined ? 0.62 : bm.roughness);
        o.material = bm;
      }
      o.frustumCulled = false;
      /* 眼球是高金属低粗糙度的镜面球，近景补光一打就成个小灯泡；
         压一压反射，眼睛才不会像开了车灯 */
      if (m.metalness > 0.35 && m.roughness < 0.25) {
        var em = m.clone();
        em.metalness = 0.08;
        em.roughness = 0.55;
        o.material = em;
      }
    });
    fishMesh = mesh;

    /* 量尺寸必须在"还没挂到 pivot 上"的时候做：
       一旦 parent 进了场景，setFromObject 给的是世界包围盒，
       拿它的中心当偏移就会把鱼甩到几十米外的海里（上一版就是这么瞎的）。 */
    fishPivot.scale.setScalar(1);
    fishPivot.position.set(0, 0, 0);
    if (rig) rig.scale.setScalar(1);
    mesh.position.set(0, 0, 0);
    mesh.rotation.set(0, 0, 0);
    mesh.scale.setScalar(1);
    mesh.updateMatrixWorld(true);
    var box = new THREE.Box3().setFromObject(mesh);
    var size = new THREE.Vector3();
    box.getSize(size);
    var c = new THREE.Vector3();
    box.getCenter(c);
    /* 鱼按真实体长（米）缩放，再靠 rig 的整体缩放把画面框住 */
    var long = Math.max(size.x, 0.001);
    var lenM = U.clamp((info && info.len ? info.len : 40) / 100, 0.14, 2.8);
    var sc = lenM / long;
    mesh.position.set(-c.x, -c.y, -c.z);
    fishPivot.add(mesh);
    fishPivot.scale.setScalar(sc);
    fishPivot.position.set(0, 0, 0);

    /* rig 缩放：小鱼放大到镜头前，大鱼也不会一屏塞不下。
       用对数让它随体长"温和"变大：38 cm 的黑鲷占画面约 0.42，2.2 m 的龙趸约 0.58 */
    var sizeU = U.clamp(0.26 + 0.16 * (Math.log(1 + lenM / 0.4) / Math.LN2), 0.26, 0.58);
    rigScale = sizeU / lenM;
    if (rig) rig.scale.setScalar(rigScale);

    var bodyH = (fish.body && fish.body.h ? fish.body.h : 0.24) * lenM;
    var bodyW = (fish.body && fish.body.w ? fish.body.w : 0.20) * lenM;
    /* 下面这一整块（手的大小 / 姿态 / 摆位 / 穿透求解）只在 WITH_HANDS 打开时跑 */
    if (WITH_HANDS && handL && handR) {
    /* 手套大小按"鱼体高"定标：手掌宽度约合体高的 0.78 倍，
       大鱼的手就大、小鱼的手就小。以前按体长算，62 cm 的黄鱼配一双
       只有 7 cm 宽的小手，怎么摆都像在托空气 */
    var wantPalmW = Math.max(bodyH * 0.60, lenM * 0.070);
    var hs = wantPalmW / 0.10;                        // 模型掌宽就是 0.10
    handSc = hs;
    handL.scale.setScalar(hs);
    handR.scale.setScalar(hs);

    /* 手的姿态：掌心朝上、手指水平伸向鱼腹的远侧（-Z），腕子从画面下方伸进来。
       以前还额外抬了 38°，指尖几乎竖起来、掌心正对镜头，像两只手拍在玻璃上。
       现在只留 9° 微抬，手指是"从下兜过去"的，看到的才是手背和指节。 */
    if (!qPalm) {
      /* 基变换：指(+y) → -Z（前方），手背(+z) → -Y（朝下），手心就朝上了 */
      qPalm = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
        new THREE.Vector3(-1, 0, 0),
        new THREE.Vector3(0, 0, -1),
        new THREE.Vector3(0, -1, 0)
      ));
      qPalm.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.10));
    }
    handL.quaternion.copy(qPalm);
    handR.quaternion.copy(qPalm);
    /* 两只手各往内扣、并让手掌绕"指头轴"侧倾一点：
       掌面完全正对鱼腹的时候，从正面只看得到一条扁边，像两块板；
       侧倾 30° 之后露出来的是手指的外缘和拇指，才有"抓住"的体积感 */
    handL.rotateY(-0.32);
    handL.rotateZ(0.10);
    handL.rotateX(-0.07);
    handR.rotateY(0.30);
    handR.rotateZ(-0.09);
    handR.rotateX(0.05);

    /* 手位：掌根落在鱼腹下缘靠镜头这一侧，手指越过腹侧被鱼挡住一部分——
       这是"真的抓住了"的关键；手一离开鱼身，再精细都像假手 */
    var palmT = 0.022 * hs;
    var underY = -(bodyH * 0.38 + palmT * 0.55);
    handL.position.set(-lenM * 0.20, underY - bodyH * 0.05, bodyW * 0.40);
    handR.position.set(lenM * 0.175, underY - bodyH * 0.08, bodyW * 0.37);
    /* 记下基准位：update 里要叠鱼的摆动位移 */
    if (handRoot) handBase = handRoot.position.clone();
    /* 求解时 handRoot 必须是零姿态，否则顶点位置对不上 */
    if (handRoot) handRoot.rotation.set(0, 0, 0);
    fitHands(lenM, bodyH, bodyW);
    }

    fxSetup(lenM, bodyW, fish);
    /* 稀有鱼的边缘光染上品质色：金色鱼出来连手上都是暖的（只染一点点，别糊成粉） */
    if (rimL) {
      var rk2 = (WF.RARITY && WF.RARITY[(fish && fish.rarity) || 0]) || null;
      var rr = (fish && fish.rarity) || 0;
      if (rr >= 2 && rk2) rimL.color.set(rk2.color).lerp(new THREE.Color('#ffffff'), 0.45);
      else rimL.color.set('#ffb877');
      rimL.intensity = 2.30 + rr * 0.10;
    }

    curFish = fish;
    curInfo = info || {};
    /* 这条鱼的专属表演：时长 5–10 秒，内容由体型/鳍型/习性决定 */
    show = (WF.fishShow ? WF.fishShow.build(fish) : null);
    paintHud(fish, curInfo);
    return true;
  }

  /* ---------------- 左上角信息条 ---------------- */
  function paintHud(fish, info) {
    var r = (info && info.r) !== undefined ? info.r : (fish.rarity || 0);
    var rk = (WF.RARITY && WF.RARITY[r]) || { name: '', color: '#cfd7de', stars: 1 };
    var box = $('holdHud');
    if (!box) return;
    var host = $('holdName');
    if (host) host.textContent = fish.name;
    var rar = $('holdRar');
    if (rar) {
      rar.textContent = rk.name;
      rar.style.color = rk.color;
      rar.style.borderColor = rk.color;
    }
    var stars = $('holdStars');
    if (stars) {
      var s = '';
      for (var i = 0; i < 5; i++) s += (i < (rk.stars || 1) ? '★' : '☆');
      stars.textContent = s;
      stars.style.color = rk.color;
    }
    var geo = $('holdGeo');
    if (geo) {
      var len = info && info.len ? info.len.toFixed(1) + ' cm' : '—';
      var wt = info && info.wt ? info.wt.toFixed(2) + ' kg' : '—';
      geo.textContent = len + ' · ' + wt;
    }
    var val = $('holdVal');
    if (val) {
      val.textContent = info && info.val ? '¥' + U.formatMoney(info.val) : '';
    }
    var en = $('holdEn');
    if (en) en.textContent = fish.en || '';
    box.style.setProperty('--rar', rk.color);
  }

  /* ---------------- 取"要捧的那条鱼" ----------------
     只能在"自己手上的鱼"里选：鱼护里的鱼，或者收藏室里陈列的那几条。
     卖掉的鱼就不再出现在手里——以前用 lastCatch 兜底，卖完了还能凭空捧出来，那是错的。 */
  function lastFish() {
    var d = WF.state && WF.state.data;
    if (!d) return null;
    var h = (WF.state.holdList ? WF.state.holdList() : []);
    for (var i = h.length - 1; i >= 0; i--) {
      if (h[i].k === 'fish') {
        var f2 = findFish(h[i].id);
        if (f2) return { fish: f2, info: { len: h[i].len, wt: h[i].wt, r: h[i].r, val: h[i].val, name: h[i].name } };
      }
    }
    /* 鱼护空了，再看收藏室：收藏是"摆着不卖"的标本，永远能拿起来看 */
    var col = d.collection || [];
    for (var j = col.length - 1; j >= 0; j--) {
      var f3 = findFish(col[j].id);
      if (f3) return { fish: f3, info: { len: col[j].len, wt: col[j].wt, r: col[j].r, val: col[j].val, name: col[j].name }, collected: true };
    }
    return null;
  }

  function findFish(id) {
    var arr = WF.FISH || [];
    for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i];
    return null;
  }
  H.findFish = findFish;

  /* ---------------- 开 / 关 ---------------- */
  H.open = function (fish, info) {
    if (!build()) { if (WF.ui) WF.ui.toast('鱼还没准备好', 1400); return false; }
    if (H.active) return true;
    if (WF.shop && WF.shop.active) return false;
    if (WF.main && WF.main.isPaused && WF.main.isPaused()) return false;
    if (WF.fishing && WF.fishing.state !== 'idle') {
      WF.ui.toast('先把竿收了再看鱼（X 取消钓鱼）', 1800);
      return false;
    }
    if (!fish) {
      var pick = lastFish();
      if (!pick) { WF.ui.toast('鱼护里还没有鱼', 1600); return false; }
      fish = pick.fish;
      info = pick.info;
    }
    if (!mount(fish, info)) return false;

    H.active = true;
    t = 0; intro = 0;
    yaw = yawT = -0.42; pitch = pitchT = 0.11; zoom = zoomT = 1;
    rig.visible = true;
    /* 双手捧鱼，右手就不能再拿着竿 */
    if (WF.world.rodGroup) { rodWas = WF.world.rodGroup.visible; WF.world.rodGroup.visible = false; }
    var hud = $('holdHud');
    if (hud) hud.classList.add('show');
    document.body.classList.add('holding');
    if (WF.ui && WF.ui.syncActs) WF.ui.syncActs();
    WF.audio && WF.audio.click && WF.audio.click(0.4);
    /* 好鱼出场配一小段上行音：不用看字也知道这条不一般 */
    var rr0 = (curInfo && curInfo.r) || (fish && fish.rarity) || 0;
    if (rr0 >= 2 && WF.audio && WF.audio.blip) {
      var notes = [880, 1174, 1568, 2093];
      for (var ni = 0; ni <= Math.min(3, rr0 - 1); ni++) {
        (function (f, d) {
          setTimeout(function () { WF.audio.blip(f, 0.16, 'triangle', 0.055); }, d);
        })(notes[ni], 70 * ni);
      }
    }
    return true;
  };

  H.close = function (silent) {
    if (!H.active) return;
    H.active = false;
    if (rig) rig.visible = false;
    clearFish();
    if (WF.world.rodGroup) WF.world.rodGroup.visible = rodWas;
    var hud = $('holdHud');
    if (hud) hud.classList.remove('show');
    document.body.classList.remove('holding');
    drag = false;
    if (WF.ui && WF.ui.syncActs) WF.ui.syncActs();
    if (!silent) WF.audio && WF.audio.click && WF.audio.click(0.3);
  };

  H.toggle = function () { if (H.active) H.close(); else H.open(); };
  /* 现在捧在手里的这条（联机同步 / 展示给对方看要用） */
  H.current = function () {
    if (!H.active || !curFish) return null;
    return { fish: curFish, info: curInfo };
  };
  /* 外部（收获卡关闭时）调用：拿着刚钓上来的那条 */
  H.openLast = function () {
    var pick = lastFish();
    if (!pick) return false;
    return H.open(pick.fish, pick.info);
  };
  H.hasFish = function () { return !!lastFish(); };

  /* ---------------- 每帧 ---------------- */
  H.update = function (dt) {
    if (!H.active) return;
    t += dt;
    intro = Math.min(1, intro + dt / 0.42);
    var e = intro * intro * (3 - 2 * intro);

    if (!drag) {
      /* 不摆手之后，鱼是自己悬在空中的：给它一点极慢的自转（±11°），
         玩家不动也能看到侧面、斜前、腹面，像展台上的展品那样转 */
      yawT += (-0.42 + Math.sin(t * 0.22) * 0.20 - yawT) * Math.min(1, dt * 0.35);
      pitchT += (0.11 - pitchT) * Math.min(1, dt * 0.35);
    }
    yaw += (yawT - yaw) * Math.min(1, dt * 8);
    pitch += (pitchT - pitch) * Math.min(1, dt * 8);
    zoom += (zoomT - zoom) * Math.min(1, dt * 8);

    /* 手端在镜头前，有点呼吸和轻微晃动，不是三脚架 */
    var bob = Math.sin(t * 0.95) * 0.006 + Math.sin(t * 1.63 + 1.1) * 0.003;
    var sway = Math.sin(t * 0.61) * 0.004;
    holdGrp.position.set(sway * 0.5, -0.012 + bob - 0.045 * (1 - e), 0.02 * (1 - e));
    holdGrp.rotation.z = 0.06 + Math.sin(t * 0.72) * 0.012;
    holdGrp.rotation.y = 0.02 * Math.sin(t * 0.5);

    var baseSc = fishPivot.scale.x || 1;
    /* 这条鱼的表演在这里推进：骨骼摆动、鳍、嘴、鳃盖都由它驱动，
       返回的姿态偏移叠在玩家的拖动角度上（拖动永远优先，玩家想怎么看就怎么看） */
    poseTmp.yaw = poseTmp.pitch = poseTmp.roll = 0;
    poseTmp.dx = poseTmp.dy = poseTmp.dz = 0;
    if (show && fishMesh) show.tick(t, fishMesh, poseTmp);
    fishPivot.rotation.set(pitch + 0.04 + poseTmp.pitch, yaw + poseTmp.yaw,
                           -0.10 + Math.sin(t * 0.9) * 0.010 + poseTmp.roll);
    fishPivot.position.set(poseTmp.dx, poseTmp.dy, poseTmp.dz);
    void baseSc;
    /* 缩放只动相机上的 rig，不重算模型 */
    var zs = 1 / U.clamp(zoom, 0.62, 1.9);
    /* 竖屏手机横向视野窄：把鱼推远，别让脑袋和尾巴被裁掉 */
    var asp = (WF.world.camera && WF.world.camera.aspect) || 1.76;
    var fit = U.clamp(0.86 / asp, 1, 1.95);
    /* 没手之后鱼要往画面中心走一点，下方留出海面和沙滩，才不像"贴"在水上 */
    rig.position.set(0.02, (WITH_HANDS ? -0.032 : 0.018) * (1 + (fit - 1) * 0.20), -0.60 * fit * zs);

    if (fishMesh) {
      /* 兜底：没有表演（比如鱼种数据缺失）时也让尾巴轻轻动，别僵成标本 */
      if (!show && WF.fishSwing) {
        WF.fishSwing(fishMesh, t * 1.35, 0.042 + (curFish && curFish.rarity ? curFish.rarity : 0) * 0.004, 0.009);
        var tl = fishMesh.userData && fishMesh.userData.tail;
        if (tl) {
          tl.rotation.y = Math.sin(t * 1.7) * 0.14;
          tl.rotation.z = Math.sin(t * 0.85) * 0.04;
        }
      }
    }
    /* 手和鱼同一个原点、同一套旋转：整块"手里这一坨"一起翻，
       不会再出现"鱼转过来、手还在原地，指头从鱼肚子里穿出来" */
    if (handRoot) handRoot.rotation.copy(fishPivot.rotation);
    /* 位置也要跟：表演里鱼会有几厘米的位移（喘息、翻身、甩尾），
       手原地不动的话鱼一摆就穿进掌心。跟 85% 留一点"手在稳住它"的迟滞感 */
    if (handRoot && handBase) {
      handRoot.position.set(
        handBase.x + fishPivot.position.x * 0.85,
        handBase.y + fishPivot.position.y * 0.85,
        handBase.z + fishPivot.position.z * 0.85
      );
    }
    /* 边缘光慢慢晃：好看，也能提醒"这是活的" */
    if (rimL) rimL.position.set(-0.30 + Math.cos(t * 0.55) * 0.09, 0.26 + Math.sin(t * 0.85) * 0.05, -0.36);
    if (keyL) keyL.intensity = 2.55 + Math.sin(t * 1.6) * 0.08;

    fxTick(e);
  };

  /* 出货特效的每帧动画：全部按 t 算，不存状态，切鱼不会残留 */
  function fxTick(e) {
    if (!fx) return;
    fxT += 0.016;
    var r = fxR, L = fxLen, inE = e;

    /* 1) 开场爆闪：先把画面压一下，再退回环境光 —— 出货那一下的"炸亮" */
    var flash = fx.flash.material;
    var fl = Math.max(0, 1 - intro * 1.25);
    flash.opacity = (r >= 3 ? 0.72 : 0.40) * fl * fl;
    fx.flash.visible = flash.opacity > 0.002;

    /* 2) 背后光晕：这层加性的白面片会被场景 bloom 放大成一团雾，
       罩在鱼和手上像玻璃蒙了水汽（之前"鱼发白、手发白"就是它），直接关掉，
       出货感交给品质环、扫光和浮尘 */
    fx.glow.visible = false;
    fx.glow.material.opacity = 0;
    fx.glow.position.y = -L * 0.03 + Math.sin(t * 0.8) * L * 0.006;

    /* 3) 光柱：稀有鱼才有，缓缓闪 */
    if (fx.ray.visible) {
      fx.ray.material.opacity = (0.016 + r * 0.006) * inE * (0.65 + 0.35 * Math.sin(t * 0.9 + 0.4));
      fx.ray.rotation.z = Math.sin(t * 0.33) * 0.05;
    }

    /* 4) 品质环：一圈一圈往外扩，扩到边就消失。
       加性的光环在 bloom 里会把整条鱼糊成一片白，所以只留极淡的一层 */
    if (fx.ring.visible) {
      var gap = 2.9 - r * 0.35;
      var p = (t % gap) / gap;
      fx.ring.scale.setScalar(L * (1.05 + p * 1.15));
      fx.ring.material.opacity = (1 - p) * (0.040 + r * 0.016) * inE;
      fx.ring.rotation.z = Math.sin(t * 0.25) * 0.4;
    }

    /* 5) 扫光：隔一会儿从鱼头扫到鱼尾，越好的鱼扫得越勤 */
    var sgap = 4.8 - r * 0.62;
    var sp = (t % sgap) / sgap;
    var spOn = sp < 0.22;
    fx.sweep.visible = spOn && inE > 0.6;
    if (spOn) {
      var sp2 = sp / 0.22;
      fx.sweep.position.x = -L * 0.95 + sp2 * L * 1.9;
      fx.sweep.material.opacity = Math.sin(sp2 * Math.PI) * (0.045 + r * 0.012) * inE;
      fx.sweep.rotation.z = 0.16;
    }

    /* 6) 浮尘：往上飘，飘到顶回到底，越稀越多 */
    var mt = fx.motes;
    var N = fx.n;
    var show = Math.min(N, 30 + r * 34);
    mt.geometry.setDrawRange(0, show);
    var arr = mt.geometry.attributes.position.array;
    for (var i = 0; i < show; i++) {
      var sx = moteSeed[i * 4], sy = moteSeed[i * 4 + 1], sz = moteSeed[i * 4 + 2], spd = moteSeed[i * 4 + 3];
      arr[i * 3] = sx * L * (0.55 + 0.35 * Math.sin(t * 0.2 + i)) + Math.sin(t * 0.7 + i * 2.1) * L * 0.02;
      arr[i * 3 + 1] = (sy + t * 0.045 * spd) % 1;
      arr[i * 3 + 1] = (arr[i * 3 + 1] - 0.5) * L * 0.9;
      arr[i * 3 + 2] = sz * L * 0.35 + Math.cos(t * 0.6 + i * 1.7) * L * 0.02;
    }
    mt.geometry.attributes.position.needsUpdate = true;
    mt.material.opacity = (0.06 + r * 0.018) * inE;
  }

  /* ---------------- 输入 ---------------- */
  function beginDrag(x, y) { drag = true; lx = x; ly = y; dragMoved = 0; }
  function moveDrag(x, y) {
    if (!drag) return;
    var dx = x - lx, dy = y - ly;
    lx = x; ly = y;
    dragMoved += Math.abs(dx) + Math.abs(dy);
    yawT = U.clamp(yawT + dx * 0.0075, -1.5, 1.0);
    pitchT = U.clamp(pitchT + dy * 0.006, -0.42, 0.52);
  }

  (function bind() {
    var canvas = document.getElementById('game');
    if (!canvas) return;

    /* 捕获阶段先拦：手持检视时不能把鼠标事件漏给"抛竿/收线" */
    window.addEventListener('mousedown', function (e) {
      if (!H.active) return;
      if (e.button !== 0) return;
      beginDrag(e.clientX, e.clientY);
      e.stopPropagation(); e.preventDefault();
    }, true);
    window.addEventListener('mousemove', function (e) {
      if (!H.active) return;
      moveDrag(e.clientX, e.clientY);
      e.stopPropagation();
    }, true);
    window.addEventListener('mouseup', function (e) {
      if (!H.active) return;
      drag = false;
      e.stopPropagation(); e.preventDefault();
    }, true);
    window.addEventListener('wheel', function (e) {
      if (!H.active) return;
      zoomT = U.clamp(zoomT - e.deltaY * 0.0012, 0.62, 1.9);
      e.stopPropagation(); e.preventDefault();
    }, { capture: true, passive: false });

    canvas.addEventListener('touchstart', function (e) {
      if (!H.active) return;
      var t0 = e.changedTouches[0];
      pid = t0.identifier;
      beginDrag(t0.clientX, t0.clientY);
      if (e.touches.length > 1) {
        var a = e.touches[0], b = e.touches[1];
        pinch0 = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      }
      e.stopPropagation(); e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchmove', function (e) {
      if (!H.active) return;
      if (e.touches.length > 1) {
        var a = e.touches[0], b = e.touches[1];
        var d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        if (pinch0 > 0) zoomT = U.clamp(zoomT * (1 + (pinch0 - d) * 0.004), 0.62, 1.9);
        pinch0 = d;
        e.stopPropagation(); e.preventDefault();
        return;
      }
      var t0 = null;
      for (var i = 0; i < e.touches.length; i++) if (e.touches[i].identifier === pid) t0 = e.touches[i];
      if (t0) moveDrag(t0.clientX, t0.clientY);
      e.stopPropagation(); e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchend', function (e) {
      if (!H.active) return;
      drag = false; pid = null; pinch0 = 0;
      e.stopPropagation();
    }, { capture: true });

    /* 手机上双击放下鱼 */
    canvas.addEventListener('dblclick', function () { if (H.active) H.close(); });
  })();

  /* 调试 */
  H._rig = function () { return rig; };
  H._yaw = function (v) { if (v !== undefined) yaw = yawT = v; return yaw; };
  H._pitch = function (v) { if (v !== undefined) pitch = pitchT = v; return pitch; };
  H._settle = function () { intro = 1; };
})();
