/* ============================================================
   世界：区域加载 / 相机 / 鱼竿 / 鱼线 / 浮漂 / 实时平面反射
   ============================================================ */
(function () {
  var U = WF.util;
  var W = WF.world = {};

  W.renderer = null;
  W.scene = null;
  W.camera = null;
  W.region = null;
  W.ready = false;
  W.time = 0;
  W.reflectionEnabled = true;

  var reflectionRT = null, reflectCam = null;
  var water = null, sky = null, terrain = null, props = null, sun = null, hemi = null, sunDir = null;
  var rodGroup = null, rodTipObj = null, lineGeo = null, lineMesh = null;
  var floatGroup = null, ripples = [], fishGroup = null;
  var hookGroup = null, baitAtHook = null, rodBait = null, findSpotMesh = null, baitId = null;
  /* 反射通道裁剪面：只保留水面以上的物体（法线朝下 = 丢水面以下的几何） */
  var clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0.06);
  var aim = { x: 0, y: 0 }, aimTarget = { x: 0, y: 0 };
  var baseYaw = 0, basePitch = -0.16;
  /* 累积转头：右键拖动 / 触屏拖动 / 方向键都改这两个值，不再被 ±58° 卡住 */
  var lookYaw = 0, lookPitch = 0;
  var spotIndex = 0;
  var camBob = 0;
  /* 竖屏（手机竖握）时把竖直 fov 拉大一点，横向视野才不至于窄到看不见鱼竿 */
  var fovK = 1;
  var waterRes = new THREE.Vector2(1, 1);

  /* 鱼竿姿态：弹簧插值，避免"瞬间折竿"的僵硬感 */
  var rodBaseRot = { x: -1.16, y: 0.10, z: -0.14 };
  var rodAnim = { bend: 0.03, bendV: 0, pull: 0, pullV: 0, crank: 0, jerk: 0, jerkV: 0 };
  var camBase = new THREE.Vector3();
  var camKick = 0, camKickV = 0, camShake = 0, camFov = 56, camFovTarget = 56;
  var lastFState = 'idle';
  /* 沿岸走动状态 */
  var walk = { vx: 0, vz: 0, dist: 0, amp: 0 };
  var moveIn = { f: 0, s: 0 };
  var WALK_SPEED = 3.1;
  var SPRINT_MUL = 1.62;
  var sprint = false;
  var fovKick = 0;

  function spring(cur, vel, target, k, d, dt) {
    vel += (target - cur) * k * dt;
    vel *= Math.max(0, 1 - d * dt);
    return [cur + vel * dt, vel];
  }

  W.init = function (canvas) {
    var renderer = new THREE.WebGLRenderer({
      canvas: canvas, antialias: false, alpha: false, powerPreference: 'high-performance',
      stencil: false
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.LinearEncoding;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(0x000000, 1);
    W.renderer = renderer;

    W.scene = new THREE.Scene();
    W.camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.1, 4000);
    W.scene.add(W.camera);

    reflectCam = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.1, 4000);
    reflectionRT = new THREE.WebGLRenderTarget(
      Math.floor(window.innerWidth * 0.5), Math.floor(window.innerHeight * 0.5),
      { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true }
    );

    W.post = WF.createPost(renderer);
    buildRod();
    buildFloat();
    W.reflectCam = reflectCam;
    W.reflectionRT = reflectionRT;
    W.ready = true;
  };

  /* ---------------- 鱼竿 ---------------- */
  function buildRod() {
    rodGroup = new THREE.Group();
    var dark = new THREE.MeshStandardMaterial({ color: '#15181c', roughness: 0.55, metalness: 0.35 });
    var cork = new THREE.MeshStandardMaterial({ color: '#3a2c1e', roughness: 0.92, metalness: 0.0 });
    var metal = new THREE.MeshStandardMaterial({ color: '#6f767d', roughness: 0.34, metalness: 0.85 });
    var gun = new THREE.MeshStandardMaterial({ color: '#23272c', roughness: 0.42, metalness: 0.55 });
    var brass = new THREE.MeshStandardMaterial({ color: '#a8863f', roughness: 0.32, metalness: 0.95 });

    var handle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.44, 12), cork);
    handle.position.y = 0.22;
    rodGroup.add(handle);

    var reelBody = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.048, 20), gun);
    reelBody.rotation.z = Math.PI / 2;
    reelBody.position.set(0.055, 0.34, 0.0);
    rodGroup.add(reelBody);
    var spool = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.036, 18), brass);
    spool.rotation.z = Math.PI / 2;
    spool.position.set(0.078, 0.34, 0.0);
    rodGroup.add(spool);
    var crank = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.05, 0.012), metal);
    crank.position.set(0.10, 0.31, 0.03);
    rodGroup.add(crank);

    /* 竿身三节：两处枢轴，弯竿时能形成连续弧线而不是折成一段 */
    var blank1 = new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0195, 0.86, 12), dark);
    blank1.position.y = 0.86;
    rodGroup.add(blank1);

    var pivotA = new THREE.Group();
    pivotA.position.y = 1.29;
    rodGroup.add(pivotA);
    var blank2 = new THREE.Mesh(new THREE.CylinderGeometry(0.0092, 0.0145, 0.62, 10), dark);
    blank2.position.y = 0.31;
    pivotA.add(blank2);

    var pivotB = new THREE.Group();
    pivotB.position.y = 0.62;
    pivotA.add(pivotB);
    var blank3 = new THREE.Mesh(new THREE.CylinderGeometry(0.0034, 0.0092, 0.56, 8), dark);
    blank3.position.y = 0.28;
    pivotB.add(blank3);

    /* 导环 */
    var guidePos = [[pivotA, 0.20], [pivotA, 0.45], [pivotB, 0.17], [pivotB, 0.38]];
    for (var i = 0; i < guidePos.length; i++) {
      var g = guidePos[i][0];
      var ring = new THREE.Mesh(new THREE.TorusGeometry(0.0125 - i * 0.0022, 0.0016, 6, 12), metal);
      ring.position.set(0, guidePos[i][1], 0.011);
      ring.rotation.x = Math.PI / 2;
      g.add(ring);
    }
    /* 握把末端配重 */
    var butt = new THREE.Mesh(new THREE.CylinderGeometry(0.0335, 0.0305, 0.05, 14), gun);
    butt.position.y = 0.005;
    rodGroup.add(butt);

    var tipLight = new THREE.Object3D();
    tipLight.position.y = 0.565;
    pivotB.add(tipLight);

    rodGroup.userData.pivotA = pivotA;
    rodGroup.userData.pivotB = pivotB;
    rodGroup.userData.tipPivot = pivotB;
    rodGroup.userData.tip = tipLight;
    rodGroup.userData.crank = crank;
    rodBaseRot = { x: -1.24, y: 0.20, z: -0.26 };
    rodGroup.position.set(0.40, -0.46, -0.58);
    rodGroup.rotation.set(rodBaseRot.x, rodBaseRot.y, rodBaseRot.z);
    rodGroup.scale.setScalar(0.80);

    W.camera.add(rodGroup);
    rodTipObj = tipLight;
    W.rodGroup = rodGroup;
  }

  /* ---------------- 饵料外观 ----------------
     每种饵有自己的颜色与形状：蚯蚓是蜷曲的软管、玉米是颗粒、亮片是金属片、
     软虫是鱼形，深水发光饵自带一点自发光。 */
  var BAIT_LOOK = {
    worm:     { c: '#c98072', s: 'worm' },
    corn:     { c: '#e8c04a', s: 'round' },
    bread:    { c: '#e4d8bc', s: 'round' },
    shrimp:   { c: '#d1755f', s: 'worm' },
    sandworm: { c: '#b06a58', s: 'worm' },
    meat:     { c: '#8f3a2c', s: 'chunk' },
    spoon:    { c: '#cfd8de', s: 'blade', metal: 1 },
    minnow:   { c: '#9fb6c4', s: 'fish', metal: 0.3 },
    live:     { c: '#7f9fae', s: 'fish', metal: 0.2 },
    jig:      { c: '#c9d0bd', s: 'jig', metal: 0.5 },
    glow:     { c: '#8ff0cf', s: 'round', glow: 1 }
  };

  function makeBait(id) {
    var look = BAIT_LOOK[id] || BAIT_LOOK.worm;
    var g = new THREE.Group();
    var mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(look.c),
      roughness: look.metal ? 0.22 : 0.62,
      metalness: look.metal || 0.05,
      emissive: new THREE.Color(look.glow ? look.c : '#000000'),
      emissiveIntensity: look.glow ? 0.9 : 0
    });
    var m;
    if (look.s === 'worm') {
      m = new THREE.Mesh(new THREE.TorusGeometry(0.020, 0.0085, 8, 16, Math.PI * 1.5), mat);
      m.rotation.set(0.3, 0.6, 0.9);
      g.add(m);
      var m2 = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 8, 6), mat);
      m2.position.set(0.018, 0.006, 0);
      g.add(m2);
    } else if (look.s === 'round') {
      m = new THREE.Mesh(new THREE.SphereGeometry(0.017, 12, 10), mat);
      m.scale.set(1, 0.9, 1);
      g.add(m);
      var tip2 = new THREE.Mesh(new THREE.ConeGeometry(0.006, 0.012, 6), mat);
      tip2.position.set(0, 0.020, 0.004);
      g.add(tip2);
    } else if (look.s === 'chunk') {
      m = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.022, 0.020), mat);
      m.rotation.set(0.4, 0.5, 0.2);
      g.add(m);
    } else if (look.s === 'blade') {
      m = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.048, 0.017), mat);
      m.rotation.set(0.2, 0.35, 0.5);
      g.add(m);
    } else if (look.s === 'fish') {
      m = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), mat);
      m.scale.set(2.0, 0.85, 0.55);
      g.add(m);
      var tl2 = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.020, 6), mat);
      tl2.position.set(0.044, 0, 0);
      tl2.rotation.z = -Math.PI / 2;
      g.add(tl2);
      var eye = new THREE.Mesh(new THREE.SphereGeometry(0.005, 8, 6),
        new THREE.MeshStandardMaterial({ color: '#20262a', roughness: 0.25, metalness: 0.2 }));
      eye.position.set(-0.024, 0.008, 0.020);
      g.add(eye);
    } else if (look.s === 'jig') {
      var head = new THREE.Mesh(new THREE.SphereGeometry(0.017, 12, 10), mat);
      head.scale.set(1.1, 1, 1);
      head.position.y = 0.012;
      g.add(head);
      var skirt = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.045, 10, 1, true), mat);
      skirt.position.y = -0.026;
      g.add(skirt);
    } else {
      m = new THREE.Mesh(new THREE.SphereGeometry(0.016, 12, 10), mat);
      g.add(m);
    }
    return g;
  }

  /* 钩子（铅头钩造型，足够看明白"饵是挂在钩上的"） */
  function makeHook() {
    var g = new THREE.Group();
    var hm = new THREE.MeshStandardMaterial({ color: '#b8c2c8', roughness: 0.3, metalness: 0.9 });
    var bend = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.0042, 6, 14, Math.PI * 1.35), hm);
    bend.position.set(0.004, -0.022, 0);
    bend.rotation.set(Math.PI / 2, 0, -0.35);
    g.add(bend);
    var shank = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.05, 6), hm);
    shank.position.set(0, 0, 0);
    g.add(shank);
    var barb = new THREE.Mesh(new THREE.ConeGeometry(0.005, 0.012, 6), hm);
    barb.position.set(0.018, -0.043, 0);
    barb.rotation.z = 0.6;
    g.add(barb);
    return g;
  }

  /* ---------------- 浮漂 ---------------- */
  function buildFloat() {
    floatGroup = new THREE.Group();
    var bodyMat = new THREE.MeshStandardMaterial({ color: '#f7f8f6', roughness: 0.28, metalness: 0.05, emissive: '#3a4048', emissiveIntensity: 0.35 });
    var redMat = new THREE.MeshStandardMaterial({ color: '#ee3b22', roughness: 0.35, metalness: 0.05, emissive: '#5a0f04', emissiveIntensity: 0.5 });
    var b = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), bodyMat);
    b.scale.set(1, 1.75, 1);
    floatGroup.add(b);
    var top = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.026, 0.20, 12), redMat);
    top.position.y = 0.16;
    floatGroup.add(top);
    var ant = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.008, 0.14, 8), redMat);
    ant.position.y = 0.31;
    floatGroup.add(ant);
    /* 水下这段：前导线 + 钩 + 饵，挂在浮漂底下一起动 */
    hookGroup = new THREE.Group();
    hookGroup.position.set(0, -0.44, 0);
    var leader = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0020, 0.0020, 0.40, 5),
      new THREE.MeshBasicMaterial({ color: 0xdfe9ef, transparent: true, opacity: 0.55, depthWrite: false })
    );
    leader.position.y = 0.20;
    hookGroup.add(leader);
    var hook = makeHook();
    hook.position.y = -0.02;
    hookGroup.add(hook);
    baitAtHook = makeBait(WF.state ? WF.state.data.bait : 'worm');
    baitAtHook.position.set(0, -0.045, 0);
    hookGroup.add(baitAtHook);
    floatGroup.add(hookGroup);
    findSpotMesh = new THREE.Mesh(
      new THREE.CircleGeometry(0.30, 24),
      new THREE.MeshBasicMaterial({ color: 0x8fe0ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    findSpotMesh.rotation.x = -Math.PI / 2;
    findSpotMesh.visible = false;
    W.scene.add(findSpotMesh);

    floatGroup.visible = false;
    W.scene.add(floatGroup);
    W.floatGroup = floatGroup;

    lineGeo = new THREE.BufferGeometry();
    var pos = new Float32Array(24 * 3);
    lineGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    lineMesh = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({
      color: 0xdfe9ef, transparent: true, opacity: 0.75, depthWrite: false
    }));
    lineMesh.frustumCulled = false;
    W.scene.add(lineMesh);
    W.lineMesh = lineMesh;
  }

  /* ---------------- 空投点 / 涟漪 ---------------- */
  var rippleTex = null;
  function getRippleTex() {
    if (rippleTex) return rippleTex;
    var S = 128;
    var cv = document.createElement('canvas'); cv.width = cv.height = S;
    var g = cv.getContext('2d');
    var grd = g.createRadialGradient(S / 2, S / 2, S * 0.12, S / 2, S / 2, S * 0.5);
    grd.addColorStop(0, 'rgba(255,255,255,0)');
    grd.addColorStop(0.55, 'rgba(255,255,255,0.35)');
    grd.addColorStop(0.75, 'rgba(255,255,255,0.85)');
    grd.addColorStop(0.95, 'rgba(255,255,255,0.1)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, S, S);
    rippleTex = new THREE.CanvasTexture(cv);
    return rippleTex;
  }

  W.spawnRipple = function (x, z, strength) {
    var mat = new THREE.MeshBasicMaterial({
      map: getRippleTex(), transparent: true, opacity: 0.55 * (strength || 1),
      depthWrite: false, blending: THREE.AdditiveBlending
    });
    /* 用圆盘而不是方片：即便纹理边缘有一像素不透明，也不会在水面上露出方框 */
    var m = new THREE.Mesh(new THREE.CircleGeometry(0.5, 28), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.03, z);
    m.scale.setScalar(0.4);
    W.scene.add(m);
    ripples.push({ mesh: m, life: 0, max: 1.6, strength: strength || 1 });
    if (ripples.length > 14) {
      var old = ripples.shift();
      W.scene.remove(old.mesh);
      old.mesh.geometry.dispose(); old.mesh.material.dispose();
    }
  };

  /* ---------------- 区域加载 ---------------- */
  /* 分四步铺场景：天空与光 → 地形与道具 → 水面 → 相机与岸边建筑。
     main.travelTo 会在每一步之间让出一次帧，进度条才真的能走起来。 */
  function stepScene(region, spot) {
    W.region = region;
    spotIndex = spot || 0;
    var scene = new THREE.Scene();
    W.scene = scene;

    var env = region.env;
    scene.fog = new THREE.FogExp2(new THREE.Color(env.fog.color).getHex(), env.fog.density);

    /* 天空 */
    if (sky) sky.dispose();
    sky = WF.buildSky(region, W.renderer);
    scene.background = sky.background;
    scene.environment = sky.environment;

    /* 光 */
    sunDir = sky.sunDir;
    sun = new THREE.DirectionalLight(new THREE.Color(env.sun.color), env.sun.intensity);
    sun.position.copy(sunDir).multiplyScalar(160);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    var sc = sun.shadow.camera;
    sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 1; sc.far = 420;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.035;
    sc.updateProjectionMatrix();
    scene.add(sun);
    scene.add(sun.target);

    hemi = new THREE.HemisphereLight(
      new THREE.Color(env.sky.horizon), new THREE.Color(env.ground.rock), 0.34
    );
    scene.add(hemi);

  }

  function stepLand(region, spot) {
    var scene = W.scene;

    /* 建筑平台：先把三处建筑的位置算出来，让地形在它们脚下是平的。
       不然屋子按固定 y 放下去，在这片斜沙滩上必然一侧埋进沙里、一侧悬空 */
    var _sp0 = region.spots[spotIndex];
    U.terrainParams(region);                       // 确保 _p 已就绪，shoreZ 才能用
    var _sx0 = _sp0.x, _sz0 = U.shoreZ(region, _sx0) - 4.6;
    if (U.clearPads) U.clearPads();
    U.addPad(region, _sx0 - 7.0, _sz0 - 7.0, 3.5, 3.5, 0.78);    // 船具店
    U.addPad(region, _sx0 + 11.5, _sz0 + 1.6, 4.3, 3.3, 0.72);    // 鱼市摊
    U.addPad(region, _sx0 - 14.2, _sz0 + 3.4, 2.7, 2.7, 0.85);    // 打捞站

    /* 地形 + 道具 */
    terrain = WF.buildTerrain(region);
    scene.add(terrain);
    props = WF.buildProps(region);
    scene.add(props);
    var distant = WF.buildDistant(region);
    scene.add(distant);

  }

  function stepWater(region) {
    var scene = W.scene;

    /* 水面 */
    var fullW = Math.floor(window.innerWidth * W.renderer.getPixelRatio());
    var fullH = Math.floor(window.innerHeight * W.renderer.getPixelRatio());
    water = WF.createWater(region, reflectionRT.texture, { w: fullW, h: fullH });
    water.material.uniforms.uSkyCube.value = sky.background;
    scene.add(water);
    W.water = water;

  }

  function stepFinish(region, spot) {
    var scene = W.scene;

    /* 相机与鱼竿 */
    scene.add(W.camera);
    if (rodGroup) W.camera.add(rodGroup);
    scene.add(floatGroup);
    scene.add(lineMesh);

    /* 位置 */
    var s = region.spots[spotIndex];
    var sx = s.x;
    var sz = U.shoreZ(region, sx) - 4.6;
    var sy = U.heightAt(region, sx, sz);
    W.camera.position.set(sx, Math.max(sy, 0.4) + 2.0, sz);
    camBase.copy(W.camera.position);
    walk.vx = 0; walk.vz = 0; walk.amp = 0; walk.dist = 0;
    baseYaw = Math.PI;
    basePitch = -0.135;
    lookYaw = 0; lookPitch = 0;
    W.camera.rotation.order = 'YXZ';
    applyCamera();

    /* 阴影相机跟随 */
    sun.target.position.set(sx, 0, sz + 20);
    sun.position.copy(sunDir).multiplyScalar(150).add(new THREE.Vector3(sx, 0, sz + 20));

    /* 岸上的船具店（实体建筑，可走进去） */
    if (WF.shop && WF.shop.buildExterior) {
      try {
        var shopGrp = WF.shop.buildExterior(scene, region, W.camera.position);
        scene.add(shopGrp);
      } catch (e) { console.warn('shop exterior failed', e); }
    }

    /* 海边的鱼市摊位（实体场景，走近才能卖鱼） */
    if (WF.stall && WF.stall.build) {
      try {
        var stallGrp = WF.stall.build(region, W.camera.position);
        if (stallGrp) scene.add(stallGrp);
      } catch (e) { console.warn('stall build failed', e); }
    }

    /* 岸边的沉船打捞站（绞盘台，走近按 E 开箱） */
    if (WF.salvage && WF.salvage.buildExterior) {
      try {
        var salvGrp = WF.salvage.buildExterior(region, W.camera.position);
        if (salvGrp) scene.add(salvGrp);
      } catch (e) { console.warn('salvage station failed', e); }
    }

    /* 清理旧的 */
    if (fishGroup) { scene.remove(fishGroup); fishGroup = null; }
    ripples.forEach(function (r) { scene.remove(r.mesh); });
    ripples = [];

    W.time = 0;

    /* 新场景里鱼竿是新建的，竿尖上的饵要重挂一次 */
    W.equipBaitMesh();
    W.setRodBaitVisible(true);
  }

  /* 一次性铺完（原来的行为，给需要同步载入的地方用） */
  W.loadRegion = function (region, spot) {
    stepScene(region, spot);
    stepLand(region, spot);
    stepWater(region);
    stepFinish(region, spot);
  };

  /* 分步版：每一步都很重，中间必须让出帧，进度条才不会卡在 0% */
  W.regionSteps = [
    { p: 0.30, label: '铺开天空与日光', run: stepScene },
    { p: 0.58, label: '堆海岸、礁石和道具', run: stepLand },
    { p: 0.80, label: '注入海水与倒影', run: stepWater },
    { p: 0.96, label: '搭岸边的小木屋和摊位', run: stepFinish }
  ];

  function applyCamera() {
    if (W.freeCam) return;
    var t = W.time;
    /* 手持呼吸：两条不同频率的正弦叠加，避免机械感 */
    var n1 = Math.sin(t * 1.13) * 0.55 + Math.sin(t * 0.61 + 1.3) * 0.45;
    var n2 = Math.sin(t * 0.87 + 2.1) * 0.55 + Math.sin(t * 1.41) * 0.45;
    var sh = camShake;
    var shx = (Math.sin(t * 26.3) * 0.6 + Math.sin(t * 41.7 + 1.1) * 0.4) * sh;
    var shy = (Math.cos(t * 22.9) * 0.6 + Math.sin(t * 34.3 + 0.7) * 0.4) * sh;
    /* 视线 = 累积转头（lookYaw/lookPitch，可转满 360°）+ 一点绝对微瞄（aim）
       以前只有 aim 的 ±1.02 rad，人只能朝着海看、转身看不到身后的岸 —— 现在能整圈转 */
    var yaw = baseYaw + lookYaw - aim.x * 0.34 + n1 * 0.0045 + shx * 0.014;
    var pitch = basePitch + lookPitch - aim.y * 0.16 + n2 * 0.0035 + camKick + shy * 0.014;
    /* 走动时的步伐：一上一下 + 左右轻摆 + 一点身体侧倾 */
    var wa = walk.amp;
    var stepY = (Math.sin(walk.dist * 3.4) * 0.026 + Math.abs(Math.sin(walk.dist * 3.4)) * 0.010) * wa;
    var stepX = Math.cos(walk.dist * 1.7) * 0.012 * wa;
    var stepRoll = Math.sin(walk.dist * 1.7) * 0.013 * wa;
    /* 走快了视野略张一档：这一点点变化就是"在跑"和"在挪"的区别
       （真正的 fov 混合在 update 里统一做，别在这里抢着改投影矩阵） */
    var spd01 = Math.min(1, Math.sqrt(walk.vx * walk.vx + walk.vz * walk.vz) / WALK_SPEED);
    fovKick = spd01 * (sprint ? 6.5 : 2.6);
    W.camera.rotation.set(pitch, yaw, n1 * 0.007 + shx * 0.022 + stepRoll);
    W.camera.position.copy(camBase);
    W.camera.position.y += Math.sin(t * 1.15) * 0.008 + Math.sin(t * 0.43 + 0.8) * 0.005 + shy * 0.006 + stepY;
    W.camera.position.x += n2 * 0.006 + shx * 0.004 + stepX;
  }

  /* ---------------- 沿岸走动 ----------------
     只在"空手"时允许移动（抛投/等待/搏鱼一律锁住），并始终把相机夹在陆侧，
     这样不会走进水里、也不会和抛投落点算冲突。 */
  W.setMoveInput = function (f, s) {
    moveIn.f = U.clamp(f, -1, 1);
    moveIn.s = U.clamp(s, -1, 1);
  };
  W.isWalking = function () { return walk.amp > 0.02; };

  function updateWalk(dt) {
    if (!W.region || W.freeCam) return;
    var fs = WF.fishing ? WF.fishing.state : 'idle';
    var modal = WF.ui && WF.ui.isModalOpen && WF.ui.isModalOpen();
    var canWalk = !modal && (fs === 'idle' || fs === 'escaped' || fs === 'landed') &&
      !(WF.shop && WF.shop.active) && !(WF.dive && WF.dive.active) &&
      !(WF.handhold && WF.handhold.active) && !(WF.stall && WF.stall.active);
    if (!canWalk) { moveIn.f = 0; moveIn.s = 0; }

    var f = moveIn.f, s = moveIn.s;
    /* 以"转头后的朝向"为准：转了身再按 W 就往你看的方向走，
       不再永远朝海平移（以前的锅就是走动方向写死了 baseYaw） */
    var walkYaw = baseYaw + lookYaw;
    var fx = -Math.sin(walkYaw), fz = -Math.cos(walkYaw);
    var rx = Math.cos(walkYaw), rz = -Math.sin(walkYaw);
    var tx = fx * f + rx * s, tz = fz * f + rz * s;
    var len = Math.sqrt(tx * tx + tz * tz);
    if (len > 1) { tx /= len; tz /= len; }

    var spdMax = WALK_SPEED * (sprint ? SPRINT_MUL : 1);
    walk.vx += (tx * spdMax - walk.vx) * Math.min(1, dt * 12);
    walk.vz += (tz * spdMax - walk.vz) * Math.min(1, dt * 12);
    var sp = Math.sqrt(walk.vx * walk.vx + walk.vz * walk.vz);
    if (sp < 0.02) { walk.vx = 0; walk.vz = 0; sp = 0; }
    walk.amp += (Math.min(1, sp / WALK_SPEED) - walk.amp) * Math.min(1, dt * 8);

    if (sp > 0) {
      var nx = camBase.x + walk.vx * dt;
      var nz = camBase.z + walk.vz * dt;
      var spotX = W.region.spots[spotIndex].x;
      /* 以前只有 ±24 m 一条窄带，走两步就到头，看着像"原地挪"。
         现在沿岸能走出 ±55 m，内陆能走 30 m，树林和礁石都能到跟前 */
      nx = U.clamp(nx, spotX - 55, spotX + 55);
      var shore = U.shoreZ(W.region, nx);
      if (nz > shore - 2.0) { nz = shore - 2.0; walk.vz *= 0.2; }
      var back = shore - 30;
      if (nz < back) { nz = back; walk.vz *= 0.2; }
      /* 别穿进建筑里：木屋和鱼市各留一个圆形禁走区 */
      var hit = blockCircle(nx, nz);
      if (hit) { nx = hit.x; nz = hit.z; }
      camBase.x = nx;
      camBase.z = nz;
      camBase.y = Math.max(U.heightAt(W.region, nx, nz), 0.4) + 2.0;
      walk.dist += sp * dt;
    }
  }

  /* 建筑碰撞：把目标点推到圆外（只做平面圆，够用且不会卡死） */
  function blockCircle(x, z) {
    var pts = [];
    if (WF.shop && WF.shop.exterior && WF.shop.exterior.position) {
      var sp = WF.shop.exterior.position;
      pts.push({ x: sp.x, z: sp.z, r: 3.6 });
    }
    if (WF.stall && WF.stall._group) {
      var sg = null;
      try { sg = WF.stall._group(); } catch (e) { sg = null; }
      if (sg && sg.position) pts.push({ x: sg.position.x, z: sg.position.z, r: 3.9 });
    }
    if (WF.salvage && WF.salvage._group) {
      var vg = null;
      try { vg = WF.salvage._group(); } catch (e) { vg = null; }
      if (vg && vg.position) pts.push({ x: vg.position.x, z: vg.position.z, r: 2.2 });
    }
    for (var i = 0; i < pts.length; i++) {
      var d = pts[i], dx = x - d.x, dz = z - d.z;
      var dd = Math.sqrt(dx * dx + dz * dz);
      if (dd < d.r) {
        if (dd < 0.001) return { x: camBase.x, z: camBase.z };
        return { x: d.x + dx / dd * d.r, z: d.z + dz / dd * d.r };
      }
    }
    return null;
  }

  W.freeCam = false;

  /* Shift 加速跑：只在走动时生效，不打扰任何别的按键 */
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Shift') sprint = true;
  });
  window.addEventListener('keyup', function (e) {
    if (e.key === 'Shift') sprint = false;
  });
  window.addEventListener('blur', function () { sprint = false; });
  /* 手机上没有 Shift：摇杆推到底 / 按住"跑"键都走这里 */
  W.setSprint = function (on) {
    on = !!on;
    if (sprint === on) return;
    sprint = on;
    document.body.classList.toggle('sprinting', on);
  };
  W.isSprint = function () { return sprint; };

  W.setAim = function (nx, ny) {
    aimTarget.x = U.clamp(nx, -1, 1);
    aimTarget.y = U.clamp(ny, -1, 1);
  };

  /* 转头：右键拖动 / 触屏拖动 / ← → 都走这里。俯仰夹在 ±1.1 rad（抬头看天、低头看脚） */
  W.turn = function (dyaw, dpitch) {
    lookYaw += dyaw;
    if (lookYaw > Math.PI) lookYaw -= Math.PI * 2;
    if (lookYaw < -Math.PI) lookYaw += Math.PI * 2;
    lookPitch = U.clamp(lookPitch + (dpitch || 0), -1.10, 0.62);
  };
  W.resetLook = function () { lookYaw = 0; lookPitch = 0; };
  W.lookYaw = function () { return lookYaw; };
  /* 视线相对"面朝水面"偏了多少度：超过 80° 说明在看岸上，抛竿没意义 */
  W.facingShore = function () {
    return Math.abs(lookYaw) > 1.39;
  };

  /* 相机看向水面上的点：以"当前站位"为锚点裁剪射程，走动后落点跟着人走 */
  W.getAimPoint = function () {
    var dir = new THREE.Vector3(0, 0, -1).applyQuaternion(W.camera.quaternion);
    if (dir.y > -0.02) dir.y = -0.02;
    var dist = -W.camera.position.y / dir.y;
    var p = W.camera.position.clone().add(dir.multiplyScalar(dist));
    var r = W.region;
    var ax = camBase.x, az = U.shoreZ(r, ax);
    var maxR = (WF.state.rodData().cast + 6);
    var dx = p.x - ax, dz = p.z - az;
    var d = Math.sqrt(dx * dx + dz * dz);
    if (d > maxR) { p.x = ax + dx / d * maxR; p.z = az + dz / d * maxR; }
    return p;
  };

  W.setRodTip = function (vec) {
    rodTipObj.getWorldPosition(vec);
    return vec;
  };

  W.setFloatVisible = function (v) { floatGroup.visible = v; };

  /* 换上某种饵：浮漂下的钩饵 + 竿尖上的饵一起换 */
  W.equipBaitMesh = function (id) {
    baitId = id || (WF.state ? WF.state.data.bait : 'worm');
    if (hookGroup) {
      if (baitAtHook) { hookGroup.remove(baitAtHook); }
      baitAtHook = makeBait(baitId);
      baitAtHook.position.set(0, -0.045, 0);
      hookGroup.add(baitAtHook);
    }
    if (rodTipObj) {
      if (rodBait) rodTipObj.remove(rodBait);
      rodBait = makeBait(baitId);
      rodBait.scale.setScalar(1.15);
      rodBait.position.set(0, -0.03, 0);
      rodTipObj.add(rodBait);
    }
  };
  /* 竿尖上的饵：空手/蓄力时挂在竿上，抛出去之后就跟着浮漂走 */
  W.setRodBaitVisible = function (v) { if (rodBait) rodBait.visible = !!v; };
  /* 浮漂没入水面时在水下闪一下"鱼在找食"的亮点，纯视觉引导 */
  W.showFindSpot = function (v) { if (findSpotMesh) findSpotMesh.visible = !!v; };
  W.setFindSpot = function (x, z, op) {
    if (!findSpotMesh) return;
    findSpotMesh.position.set(x, 0.05, z);
    findSpotMesh.material.opacity = U.clamp(op || 0, 0, 1);
  };
  W.setFloatPos = function (x, y, z) { floatGroup.position.set(x, y, z); };
  W.setFloatRad = function (r) { floatGroup.rotation.set(0, 0, r); };
  W.setLineVisible = function (v) { lineMesh.visible = v; };

  /* 鱼线：从竿尖到浮漂，带垂度 */
  W.updateLine = function (sag) {
    if (!lineMesh.visible) return;
    var tip = new THREE.Vector3();
    W.setRodTip(tip);
    var f = floatGroup.position;
    var arr = lineGeo.attributes.position.array;
    var N = 24;
    for (var i = 0; i < N; i++) {
      var t = i / (N - 1);
      var x = U.lerp(tip.x, f.x, t);
      var y = U.lerp(tip.y, f.y, t) - Math.sin(Math.PI * t) * sag;
      var z = U.lerp(tip.z, f.z, t);
      arr[i * 3] = x; arr[i * 3 + 1] = y; arr[i * 3 + 2] = z;
    }
    lineGeo.attributes.position.needsUpdate = true;
    lineGeo.computeBoundingSphere();
  };

  /* 水下靠近的鱼 */
  W.showFish = function (fi, size) {
    if (fishGroup) { W.scene.remove(fishGroup); }
    fishGroup = WF.buildFishMesh(fi);
    /* 世界里的环境光很弱（半球光只有 0.34），鱼背光的那一面会黑成一团，
       而玩家恰恰只能从上面看水里的鱼。给它单独一套材质：用自发光贴图垫一层自己的固有色，
       相当于补了环境反射；鳍也跟上，否则鱼身亮了、鳍还是黑的。 */
    var bm = fishGroup.userData.bodyMesh;
    if (bm && bm.material) {
      var m2 = bm.material.clone();
      m2.envMapIntensity = 0.50;
      m2.emissiveMap = m2.map;
      m2.emissive = new THREE.Color(0xffffff);
      m2.emissiveIntensity = 0.72;
      bm.material = m2;
      var finMat2 = null;
      fishGroup.traverse(function (o) {
        /* 鳍是双面材质，眼睛不是 */
        if (!o.isMesh || o === bm || !o.material || o.material.side !== THREE.DoubleSide) return;
        if (!finMat2) {
          finMat2 = o.material.clone();
          finMat2.emissive = new THREE.Color(fi.fc);
          finMat2.emissiveIntensity = 0.55;
          finMat2.envMapIntensity = 0.45;
        }
        o.material = finMat2;
      });
    }
    var L = Math.max(0.18, (size.len / 100));
    fishGroup.userData.baseScale = L;
    fishGroup.scale.setScalar(L * 0.55);
    W.scene.add(fishGroup);
    return fishGroup;
  };
  /* 从远处、深处游过来时用：外形从 55% 长到正常大小，配合水深就不会"凭空出现" */
  W.setFishGrow = function (k) {
    if (!fishGroup) return;
    var b = fishGroup.userData.baseScale || 1;
    fishGroup.scale.setScalar(b * (0.55 + 0.45 * U.clamp(k, 0, 1)));
  };
  W.getFish = function () { return fishGroup; };
  W.hideFish = function () {
    if (fishGroup) { W.scene.remove(fishGroup); fishGroup = null; }
  };

  /* ---------------- 反射相机（斜裁剪 + 投影纹理矩阵） ---------------- */
  var reflTextureMatrix = new THREE.Matrix4();
  var _rNormal = new THREE.Vector3(0, 1, 0);
  var _rPlane = new THREE.Plane();
  var _rClip = new THREE.Vector4();
  var _rQ = new THREE.Vector4();
  var _rView = new THREE.Vector3();
  var _rTarget = new THREE.Vector3();
  var _rUp = new THREE.Vector3();
  var _rRot = new THREE.Matrix4();
  var _rLook = new THREE.Vector3();

  function updateReflectCam() {
    var cam = W.camera;
    var p = cam.position;

    /* 镜像位置 */
    _rView.set(p.x, -p.y, p.z);
    /* 镜像视线目标 */
    var dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    _rTarget.set(_rView.x + dir.x, _rView.y - dir.y, _rView.z + dir.z);
    /* 镜像 up */
    _rUp.set(0, 1, 0).applyQuaternion(cam.quaternion);
    _rUp.set(_rUp.x, -_rUp.y, _rUp.z);

    reflectCam.position.copy(_rView);
    reflectCam.up.copy(_rUp);
    reflectCam.lookAt(_rTarget);
    reflectCam.near = cam.near;
    reflectCam.far = cam.far;
    reflectCam.projectionMatrix.copy(cam.projectionMatrix);
    reflectCam.updateMatrixWorld();
    reflectCam.matrixWorldInverse.copy(reflectCam.matrixWorld).invert();

    /* 斜近裁剪面：让镜像相机把水面以下的几何直接裁掉（比全局裁剪面更稳，且不用重编译材质） */
    _rPlane.setFromNormalAndCoplanarPoint(_rNormal, new THREE.Vector3(0, 0, 0));
    _rPlane.applyMatrix4(reflectCam.matrixWorldInverse);
    _rClip.set(_rPlane.normal.x, _rPlane.normal.y, _rPlane.normal.z, _rPlane.constant);
    var pm = reflectCam.projectionMatrix;
    _rQ.x = (Math.sign(_rClip.x) + pm.elements[8]) / pm.elements[0];
    _rQ.y = (Math.sign(_rClip.y) + pm.elements[9]) / pm.elements[5];
    _rQ.z = -1.0;
    _rQ.w = (1.0 + pm.elements[10]) / pm.elements[14];
    _rClip.multiplyScalar(2.0 / _rClip.dot(_rQ));
    pm.elements[2] = _rClip.x;
    pm.elements[6] = _rClip.y;
    pm.elements[10] = _rClip.z + 1.0 - 0.003;
    pm.elements[14] = _rClip.w;
    reflectCam.projectionMatrixInverse.copy(pm).invert();

    /* 投影纹理矩阵：世界坐标 → 反射贴图 UV */
    reflTextureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    );
    reflTextureMatrix.multiply(reflectCam.projectionMatrix);
    reflTextureMatrix.multiply(reflectCam.matrixWorldInverse);
    if (water) water.material.uniforms.uReflMatrix.value.copy(reflTextureMatrix);
  }

  /* ---------------- 每帧 ---------------- */
  W.update = function (dt) {
    if (!W.region) return;
    W.time += dt;
    aim.x += (aimTarget.x - aim.x) * Math.min(1, dt * 9);
    aim.y += (aimTarget.y - aim.y) * Math.min(1, dt * 9);
    camBob += dt;
    /* 走动先更新站位，再摆相机，避免相机落后一帧 */
    updateWalk(dt);
    /* ---------- 相机手感 ---------- */
    var fs = WF.fishing ? WF.fishing.state : 'idle';
    var ten = (fs === 'hooked') ? (WF.fishing.tension || 0) : 0;

    /* 状态切换时的顿挫：抛竿后坐 / 咬钩点头 */
    if (fs !== lastFState) {
      if (fs === 'flying') { camKickV -= 0.9; camShake = Math.max(camShake, 0.0016); }
      if (fs === 'bite') { camKickV -= 0.35; camShake = Math.max(camShake, 0.0011); }
      if (fs === 'landed' || fs === 'escaped') { camFovTarget = 56; }
      lastFState = fs;
    }
    /* 顿挫用弹簧回到 0 */
    var ks = spring(camKick, camKickV, 0, 130, 12, dt);
    camKick = ks[0]; camKickV = ks[1];
    var shakeTarget = ten * 0.0022 + (fs === 'hooked' && WF.fishing.bursting ? 0.0016 : 0);
    camShake += (shakeTarget - camShake) * Math.min(1, dt * 7);

    camFovTarget = fs === 'charging' ? 51.5 : (fs === 'hooked' ? 54 + ten * 3.0 : 56);
    camFovTarget += fovKick;
    if (Math.abs(camFov - camFovTarget) > 0.01) {
      camFov += (camFovTarget - camFov) * Math.min(1, dt * 3.4);
      W.camera.fov = camFov * fovK;
      W.camera.updateProjectionMatrix();
    }
    applyCamera();

    if (water) water.material.uniforms.uTime.value = W.time;

    /* 岸边的海鸥：只是在原地慢慢摆头，一点点活气 */
    if (props && props.userData && props.userData.gulls) {
      var gl = props.userData.gulls;
      for (var gi = 0; gi < gl.length; gi++) {
        var gu = gl[gi];
        var gp = gu.userData.gullPhase || 0;
        gu.rotation.y += Math.sin(W.time * 0.55 + gp) * 0.0022;
      }
    }

    /* ---------- 鱼竿姿态 ---------- */
    if (rodGroup) {
      var p = (WF.fishing && WF.fishing.power) || 0;
      var bendTarget = 0.04, pullTarget = 0, jerkTarget = 0;

      if (fs === 'charging') {
        bendTarget = 0.10 + p * 0.20;
        pullTarget = 0.30 * p;                        /* 向后上方引竿 */
        jerkTarget = 0.004 + p * 0.012;               /* 越用力越抖 */
      } else if (fs === 'flying') {
        bendTarget = 0.62; pullTarget = -0.22;        /* 甩出去的一鞭 */
      } else if (fs === 'waiting') {
        bendTarget = 0.06; pullTarget = 0.015;
      } else if (fs === 'bite') {
        bendTarget = 0.40; pullTarget = -0.04;        /* 竿尖被拽下去 */
      } else if (fs === 'hooked') {
        bendTarget = 0.14 + ten * 0.78;
        pullTarget = -0.09 - ten * 0.05;
        jerkTarget = 0.006 + ten * 0.026;
      } else if (fs === 'landed') {
        bendTarget = 0.24; pullTarget = 0.05;         /* 提竿看鱼 */
      }
      /* 兼容旧通道：fishing.js 里的 rodBend 只作为上限保险 */
      bendTarget = Math.min(bendTarget, 1.02);

      var ba = spring(rodAnim.bend, rodAnim.bendV, bendTarget, 105, 13.5, dt);
      rodAnim.bend = ba[0]; rodAnim.bendV = ba[1];
      var pa = spring(rodAnim.pull, rodAnim.pullV, pullTarget, 120, 14, dt);
      rodAnim.pull = pa[0]; rodAnim.pullV = pa[1];
      var ja = spring(rodAnim.jerk, rodAnim.jerkV, jerkTarget, 60, 16, dt);
      rodAnim.jerk = ja[0]; rodAnim.jerkV = ja[1];

      /* 风与呼吸带来的基础摆动 */
      var sway = Math.sin(W.time * 0.83) * 0.012 + Math.sin(W.time * 1.77 + 0.6) * 0.005;
      var jit = Math.sin(W.time * 31.0) * rodAnim.jerk + Math.sin(W.time * 47.0 + 1.2) * rodAnim.jerk * 0.6;

      rodGroup.rotation.x = rodBaseRot.x + rodAnim.pull - jit * 0.5;
      rodGroup.rotation.y = rodBaseRot.y + sway * 0.7;
      rodGroup.rotation.z = rodBaseRot.z + sway + jit;

      var pA = rodGroup.userData.pivotA, pB = rodGroup.userData.pivotB;
      if (pA) pA.rotation.x = -rodAnim.bend * 0.42 - jit * 0.35;
      if (pB) pB.rotation.x = -rodAnim.bend * 0.58 + jit * 0.5;

      /* 收线时摇柄旋转 */
      var crank = rodGroup.userData.crank;
      if (crank) {
        var winding = fs === 'hooked' && WF.fishing.reelHold;
        rodAnim.crank += dt * (winding ? 11 : 0);
        crank.rotation.x = rodAnim.crank;
      }
    }
    /* 涟漪 */
    for (var i = ripples.length - 1; i >= 0; i--) {
      var r = ripples[i];
      r.life += dt;
      var t = r.life / r.max;
      if (t >= 1) {
        W.scene.remove(r.mesh);
        r.mesh.geometry.dispose(); r.mesh.material.dispose();
        ripples.splice(i, 1);
        continue;
      }
      var sc = 0.5 + t * 3.4 * r.strength;
      r.mesh.scale.set(sc, sc, 1);
      r.mesh.material.opacity = 0.55 * (1 - t) * r.strength;
    }
  };

  W.render = function (dt) {
    var renderer = W.renderer;
    /* 分帧建场景时，水面/鱼竿还没造出来这一帧就会轮到渲染，直接跳过 */
    if (!water || !rodGroup) return;
    updateReflectCam();

    /* 反射通道：裁剪水面以下 */
    var cam = W.camera;
    if (water) {
      /* 有平面反射时以它为准，关掉后回落到天空立方体 */
      water.material.uniforms.uReflMix.value = (W.reflectionEnabled !== false) ? 0.9 : 0.0;
    }
    if (W.reflectionEnabled !== false) {
      water.visible = false;
      var rodVis = rodGroup.visible; rodGroup.visible = false;
      var fVis = floatGroup.visible; floatGroup.visible = false;
      var lVis = lineMesh.visible; lineMesh.visible = false;
      var fishVis = fishGroup ? fishGroup.visible : false;
      if (fishGroup) fishGroup.visible = false;
      var ripVis = ripples.map(function (r) { return r.mesh.visible; });
      ripples.forEach(function (r) { r.mesh.visible = false; });

      renderer.setRenderTarget(reflectionRT);
      renderer.clear();
      renderer.render(W.scene, reflectCam);
      renderer.setRenderTarget(null);

      water.visible = true;
      rodGroup.visible = rodVis;
      floatGroup.visible = fVis;
      lineMesh.visible = lVis;
      if (fishGroup) fishGroup.visible = fishVis;
      ripples.forEach(function (r, i) { r.mesh.visible = ripVis[i]; });
    }

    W.post.render(W.scene, cam, W.time);
  };

  /* 潜水：进水后拉一层水下雾，上浮恢复 */
  W._fogHome = undefined;
  W.setUnderwater = function (on) {
    if (!W.scene) return;
    if (W._fogHome === undefined) W._fogHome = W.scene.fog || null;
    W.scene.fog = on ? new THREE.FogExp2(0x0b3340, 0.055) : W._fogHome;
  };

  /* 渲染比例：由 main.applyRenderScale 统一设定，这里不再自己算 dpr，
     否则两处各写一次，手机上一次 resize 会连做两遍全量重分配（画面闪一下）。 */
  W.pixelRatioK = 1;
  W._sizeKey = '';
  W.resize = function (force) {
    var w = window.innerWidth | 0, h = window.innerHeight | 0;
    if (w < 2 || h < 2) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5) * (W.pixelRatioK || 1);
    /* 尺寸没变就别碰渲染目标：重建 RT 的那一帧会黑一下，看着就是"闪" */
    var key = w + 'x' + h + '@' + dpr.toFixed(3);
    if (!force && key === W._sizeKey) return;
    W._sizeKey = key;
    W.renderer.setPixelRatio(dpr);
    W.renderer.setSize(w, h, false);
    /* 手机上地址栏收放时 100dvh 会逐帧变化，canvas 被反复拉伸；
       这里把 CSS 尺寸钉成像素，只有真正换尺寸时才改一次 */
    if (WF.isTouch) {
      var cs = W.renderer.domElement.style;
      cs.width = w + 'px';
      cs.height = h + 'px';
    }
    var aspect = w / h;
    W.camera.aspect = aspect;
    /* 竖屏 / 方屏：加大竖直 fov，并把鱼竿往里收，保证鱼竿和浮漂都在画面里 */
    fovK = aspect >= 1.25 ? 1 : U.clamp(1 + (1.25 - aspect) * 0.42, 1, 1.4);
    W.camera.fov = camFov * fovK;
    W.camera.updateProjectionMatrix();
    if (rodGroup) {
      var k = U.clamp((aspect - 0.42) / 0.85, 0, 1);
      rodGroup.position.set(0.40 * (0.25 + 0.75 * k), -0.46 + (1 - k) * 0.05, -0.58 + (1 - k) * 0.16);
      rodGroup.scale.setScalar(0.80 * (0.70 + 0.30 * k));
    }
    reflectionRT.setSize(Math.floor(w * dpr * 0.5), Math.floor(h * dpr * 0.5));
    W.post.setSize(w * dpr, h * dpr);
    if (water) water.material.uniforms.uResolution.value.set(Math.floor(w * dpr), Math.floor(h * dpr));
  };
})();
