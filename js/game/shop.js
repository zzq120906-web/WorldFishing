/* ============================================================
   实体船具店：岸上的木屋 + 可以走进去的店内场景
   - 世界里有一座立在桩上的木屋（外景）
   - 按 E / 点「进店」→ 短过渡 → 店内 3D 场景
   - 店内货架上的鱼竿、鱼饵都是实物，可点击购买
   ============================================================ */
(function () {
  var U = WF.util;
  var S = WF.shop = {};

  S.active = false;
  S.walking = false;

  var scene = null, cam = null, raycaster = null, pointer = new THREE.Vector2(0, 0);
  var pickables = [];
  var hovered = null;
  var region = null;
  var lampLight = null;
  var anim = { t: 0, yaw: 0, pitch: 0, yawT: 0, pitchT: 0, fov: 58, fovT: 58 };
  var mixers = [];

  /* ---------------- 材质工具 ---------------- */
  function grainTexture(w, h, base, dark, planks, plankDir) {
    var cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    var g = cv.getContext('2d');
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    /* 木纹 */
    for (var i = 0; i < 260; i++) {
      var y = Math.random() * h;
      var alpha = 0.03 + Math.random() * 0.07;
      g.strokeStyle = 'rgba(' + dark + ',' + alpha.toFixed(3) + ')';
      g.lineWidth = 0.6 + Math.random() * 1.6;
      g.beginPath();
      var x0 = Math.random() * w;
      g.moveTo(x0, y);
      var amp = 2 + Math.random() * 6;
      for (var x = 0; x < w * 0.55; x += 18) {
        g.lineTo(x0 + x, y + Math.sin(x * 0.05 + i) * amp * 0.25);
      }
      g.stroke();
    }
    /* 板缝 */
    g.strokeStyle = 'rgba(' + dark + ',.55)';
    g.lineWidth = 2;
    for (var p = 0; p <= planks; p++) {
      var t = p / planks;
      g.beginPath();
      if (plankDir === 'v') { g.moveTo(t * w, 0); g.lineTo(t * w, h); }
      else { g.moveTo(0, t * h); g.lineTo(w, t * h); }
      g.stroke();
    }
    var tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function std(color, rough, metal) {
    return new THREE.MeshStandardMaterial({
      color: color, roughness: rough === undefined ? 0.82 : rough,
      metalness: metal === undefined ? 0.02 : metal
    });
  }

  /* ---------------- 外景：岸边的木屋 ---------------- */
  S.buildExterior = function (parent, reg, camPos) {
    /* 进店前 region 还是 null，栈桥坡道要靠地形算落点，这里先把区域补齐 */
    region = reg || region || WF.world.region;
    var grp = new THREE.Group();
    var dark = std('#3d2f21', 0.9);
    var wood = std('#7a6047', 0.86);
    var wood2 = std('#5d4833', 0.9);
    var roof = std('#3f444a', 0.72, 0.18);
    var stone = std('#8b8172', 0.94);
    /* 给木材一点自发光底子，避免背光面糊成纯黑 */
    wood.emissive = new THREE.Color('#241a12');
    wood2.emissive = new THREE.Color('#1b1409');
    dark.emissive = new THREE.Color('#150f09');
    /* 门窗的"屋里透出来的光"：底色不能给亮米色，否则正午阳光直射变成一块纯白，
       改成暗木底 + 暖自发光，白天看是透光窗、阴面看是屋里点着灯 */
    var win = new THREE.MeshStandardMaterial({
      color: '#6d5638', emissive: '#f0a35c', emissiveIntensity: 0.52, roughness: 0.62
    });

    /* 位置：玩家左前方，立在沙滩上的高脚木屋（z 比玩家更靠内陆，
       原来给的是 +16，那是海里，整栋屋子泡在水上、坡道也接不到岸） */
    var bx = camPos.x - 7.0, bz = camPos.z - 7.0;
    /* 这一带沙滩往内陆爬得很陡：屋基覆盖的 4.6 m 进深里地面从 1.9 m 抬到 3.0 m。
       以前固定 y=0，整栋屋子就被沙埋掉半截（截图里只剩屋顶）。
       现在按覆盖范围最高点对齐，再补一圈深色基座裙板把坡吃掉，成为真正的吊脚楼 */
    var hMaxG = 0, hMinG = 99;
    for (var gz = -2.4; gz <= 2.401; gz += 0.8) {
      for (var gx = -2.1; gx <= 2.101; gx += 1.05) {
        var gh = U.heightAt(region, bx + gx, bz + gz);
        if (gh > hMaxG) hMaxG = gh;
        if (gh < hMinG) hMinG = gh;
      }
    }
    grp.position.set(bx, hMaxG - 1.20, bz);

    /* 屋体单独一层，旋转成门朝玩家（门朝 -z，玩家在 -z 方向） */
    var bldg = new THREE.Group();
    bldg.rotation.y = 0;
    grp.add(bldg);

    /* 台面下的基座：只做屋后一排短桩，正面不放，免得玩家走向门口被柱子挡住视线 */
    for (var i = 0; i < 4; i++) {
      var pile = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 1.0, 8), dark);
      pile.position.set(-1.5 + i * 1.0, -0.18, -1.05);
      bldg.add(pile);
    }
    /* 石砌台基：坡上地面高低差近 1.1 m，等长裙板在低侧必然悬空，
       所以底面直接压到本片地形最低点以下 1.2 m，四周再外扩 0.12 m，
       低侧看上去是一圈微微外挑的石台，高侧被沙掩住，两头都不会露缝 */
    var skirtTopW = hMaxG - 0.34;
    var skirtBotW = hMinG - 1.20;
    var skirtH = Math.max(0.6, skirtTopW - skirtBotW);
    var skirt = new THREE.Mesh(new THREE.BoxGeometry(4.12, skirtH, 4.82), stone);
    skirt.position.set(0, (skirtTopW + skirtBotW) / 2 - (hMaxG - 1.20), 0);
    skirt.castShadow = skirt.receiveShadow = true;
    bldg.add(skirt);
    // 台基压边：一圈比石台略深的横木，把屋体与石基分层
    var cap = new THREE.Mesh(new THREE.BoxGeometry(4.18, 0.16, 4.88), dark);
    cap.position.set(0, skirtTopW - (hMaxG - 1.20) + 0.02, 0);
    cap.castShadow = true;
    bldg.add(cap);
    var deck = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.16, 4.6), wood2);
    deck.position.set(0, 1.28, 0);
    deck.castShadow = deck.receiveShadow = true;
    bldg.add(deck);

    /* 门前落脚板：地形已经在这块地上铲平了，台面只比沙面高一点（约 0.16 m），
       不需要做一长串台阶 —— 一块半埋进沙里的旧木板就够了，走上去也不会绊一下 */
    var plank = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.10, 0.78), wood2);
    plank.position.set(0.25, 1.24, 2.62);
    plank.rotation.x = -0.06;
    plank.castShadow = plank.receiveShadow = true;
    bldg.add(plank);

    /* 屋体 */
    var body = new THREE.Mesh(new THREE.BoxGeometry(3.5, 2.1, 3.6), wood);
    body.position.set(0, 2.42, -0.25);
    body.castShadow = body.receiveShadow = true;
    bldg.add(body);

    /* 屋顶：两片斜面 */
    var roofL = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.12, 4.1), roof);
    roofL.position.set(-0.92, 3.75, -0.25);
    roofL.rotation.z = 0.55;
    roofL.castShadow = true;
    bldg.add(roofL);
    var roofR = roofL.clone();
    roofR.position.x = 0.92;
    roofR.rotation.z = -0.55;
    bldg.add(roofR);

    /* 门（暖光） */
    var door = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.95, 0.08), dark);
    door.position.set(0.55, 2.3, 1.53);
    bldg.add(door);
    var lit = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 1.88), win);
    lit.position.set(0.55, 2.3, 1.58);
    bldg.add(lit);

    /* 窗 */
    var w1 = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.78), win);
    w1.position.set(-0.85, 2.75, 1.56);
    bldg.add(w1);

    /* 招牌 */
    var signBoard = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, 0.07), wood2);
    signBoard.position.set(0, 3.06, 1.6);
    bldg.add(signBoard);
    var sign = makeTextPlane('船具店', 512, 144, '#d8b26a', '#1d150e');
    sign.position.set(0, 3.06, 1.65);
    sign.scale.set(1.42, 0.36, 1);
    bldg.add(sign);

    /* 挑出来的灯 */
    var arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.5), dark);
    arm.position.set(-1.3, 3.0, 1.6);
    bldg.add(arm);
    var lampShade = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.22, 12, 1, true), dark);
    lampShade.position.set(-1.3, 2.86, 1.86);
    lampShade.rotation.x = Math.PI;
    bldg.add(lampShade);
    var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), win);
    bulb.position.set(-1.3, 2.78, 1.86);
    bldg.add(bulb);
    var pl = new THREE.PointLight(0xffb469, 1.5, 9, 2);
    pl.position.set(-1.3, 2.86, 2.1);
    bldg.add(pl);
    /* 门口补光原来给到 6.0/9m，整面墙加沙滩被照成一团白 —— 白天场景只需要
       一点点暖光把门内从死黑里提起来 */
    var doorGlow = new THREE.PointLight(0xffc286, 1.4, 5.5, 2);
    doorGlow.position.set(0.55, 2.0, 2.4);
    bldg.add(doorGlow);

    /* 从岸边通向木屋的旧栈桥（沿 -z 往沙滩方向）+ 收尾的上岸坡道。
       屋子本来是按"高脚屋立在 1.28 m 平台上"建的，后来整体搬上沙滩，
       那一段栈桥和坡道就成了悬在沙面上方的空板 —— 全删掉，改成屋前一排踏步。 */
    grp.userData.doorPos = new THREE.Vector3(bx + 1.5, 2.2, bz);
    grp.userData.center = new THREE.Vector3(bx, 2.6, bz);
    S.exterior = grp;
    return grp;
  };

  /* 文字贴图（招牌/账本用） */
  function makeTextPlane(text, w, h, fg, bg) {
    var cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    var g = cv.getContext('2d');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(216,178,106,.75)';
    g.lineWidth = 6;
    g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = fg;
    g.font = '700 ' + Math.round(h * 0.52) + 'px "Songti SC",Georgia,serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 2);
    var t = new THREE.CanvasTexture(cv);
    t.encoding = THREE.sRGBEncoding;
    return new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, emissive: '#3a2a12', emissiveIntensity: 0.25 })
    );
  }

  /* ---------------- 店内场景 ---------------- */
  function buildInterior() {
    var sc = new THREE.Scene();
    var env = region.env;

    /* 窗外天色（用区域天空色，进不同店看到的窗外不一样） */
    var skyCol = new THREE.Color(env.sky.horizon);
    var zen = new THREE.Color(env.sky.zenith);
    sc.background = new THREE.Color('#0a0906');
    sc.fog = new THREE.FogExp2(new THREE.Color('#120d08').getHex(), 0.028);

    var floorTex = grainTexture(512, 512, '#4a3826', '22,14,8', 7, 'h');
    floorTex.repeat.set(3, 2.4);
    var wallTex = grainTexture(512, 512, '#3a2c1e', '18,12,7', 6, 'v');
    wallTex.repeat.set(3, 1.4);

    var floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.78, metalness: 0.03 });
    var wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.9, metalness: 0.02 });
    var darkWood = std('#241a11', 0.85);
    var counterMat = std('#6b5033', 0.55, 0.05);
    counterMat.emissive = new THREE.Color('#1d140b');
    counterMat.emissiveIntensity = 1;
    var brass = std('#a8863f', 0.32, 0.92);
    var iron = std('#20242a', 0.45, 0.7);

    var W2 = 3.8, D2 = 3.0, H2 = 2.9;

    var floor = new THREE.Mesh(new THREE.PlaneGeometry(W2 * 2, D2 * 2), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    sc.add(floor);

    var ceil = new THREE.Mesh(new THREE.PlaneGeometry(W2 * 2, D2 * 2), std('#2a1f15', 0.95));
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = H2;
    sc.add(ceil);

    /* 墙 */
    function wall(w, h, x, y, z, ry) {
      var m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      m.receiveShadow = true;
      sc.add(m);
      return m;
    }
    wall(W2 * 2, H2, 0, H2 / 2, -D2, 0);                 /* 后墙 */
    wall(W2 * 2, H2, 0, H2 / 2, D2, Math.PI);            /* 前墙 */
    wall(D2 * 2, H2, -W2, H2 / 2, 0, Math.PI / 2);       /* 左墙 */
    wall(D2 * 2, H2, W2, H2 / 2, 0, -Math.PI / 2);       /* 右墙 */

    /* 梁 */
    for (var b = 0; b < 4; b++) {
      var beam = new THREE.Mesh(new THREE.BoxGeometry(W2 * 2, 0.14, 0.16), darkWood);
      beam.position.set(0, H2 - 0.1, -D2 + 0.6 + b * 1.6);
      sc.add(beam);
    }

    /* 窗（左墙）：一块发光的天色 + 一条水面 */
    var wz = -1.75;
    var winGrp = new THREE.Group();
    var skyPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.15),
      new THREE.MeshBasicMaterial({ color: skyCol.clone().lerp(zen, 0.30) }));
    skyPlane.rotation.y = Math.PI / 2;
    skyPlane.position.set(-W2 + 0.02, 1.86, wz);
    winGrp.add(skyPlane);
    var waterBand = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.34),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(env.water.shallow).multiplyScalar(0.9) }));
    waterBand.rotation.y = Math.PI / 2;
    waterBand.position.set(-W2 + 0.03, 1.34, wz);
    winGrp.add(waterBand);
    /* 窗框 */
    var frameMat = darkWood;
    var fTop = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 2.02), frameMat);
    fTop.position.set(-W2 + 0.06, 2.45, wz);
    winGrp.add(fTop);
    var fBot = fTop.clone(); fBot.position.y = 1.28; winGrp.add(fBot);
    var fL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.2, 0.07), frameMat);
    fL.position.set(-W2 + 0.06, 1.86, wz - 1.01);
    winGrp.add(fL);
    var fR = fL.clone(); fR.position.z = wz + 1.01; winGrp.add(fR);
    var fMid = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 2.0), frameMat);
    fMid.position.set(-W2 + 0.07, 1.86, wz);
    winGrp.add(fMid);
    sc.add(winGrp);

    /* 窗外光（冷光从窗口斜射进来） */
    var winLight = new THREE.DirectionalLight(new THREE.Color(env.sky.horizon), 2.6);
    winLight.position.set(-6, 4.6, wz);
    winLight.target.position.set(0.6, 0.2, -0.6);
    winLight.castShadow = true;
    winLight.shadow.mapSize.set(1024, 1024);
    winLight.shadow.camera.left = -5; winLight.shadow.camera.right = 5;
    winLight.shadow.camera.top = 5; winLight.shadow.camera.bottom = -5;
    winLight.shadow.camera.near = 0.5; winLight.shadow.camera.far = 16;
    winLight.shadow.bias = -0.0012;
    sc.add(winLight);
    sc.add(winLight.target);

    /* 环境半球光 */
    sc.add(new THREE.HemisphereLight(new THREE.Color('#c9b394'), new THREE.Color('#1b130c'), 0.30));

    /* 柜台 */
    var counter = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.92, 0.72), counterMat);
    counter.position.set(0, 0.46, -1.35);
    counter.castShadow = counter.receiveShadow = true;
    sc.add(counter);
    var top = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.09, 0.86), std('#6b5033', 0.42, 0.06));
    top.position.set(0, 0.965, -1.35);
    top.castShadow = top.receiveShadow = true;
    sc.add(top);
    /* 柜台面板压条 */
    for (var q = 0; q < 5; q++) {
      var strip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.8, 0.02), darkWood);
      strip.position.set(-1.5 + q * 0.75, 0.46, -0.985);
      sc.add(strip);
    }

    /* 后墙货架 */
    function shelf(y) {
      var s2 = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.07, 0.34), darkWood);
      s2.position.set(0, y, -D2 + 0.2);
      s2.castShadow = s2.receiveShadow = true;
      sc.add(s2);
      var bkt1 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.3), iron);
      bkt1.position.set(-1.5, y - 0.14, -D2 + 0.2);
      sc.add(bkt1);
      var bkt2 = bkt1.clone(); bkt2.position.x = 1.5; sc.add(bkt2);
    }
    shelf(1.42);
    shelf(1.98);

    /* 吊灯 */
    var lampGrp = new THREE.Group();
    var cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.9, 6), iron);
    cord.position.y = 0.45;
    lampGrp.add(cord);
    var shade = new THREE.Mesh(new THREE.ConeGeometry(0.20, 0.24, 16, 1, true), std('#463829', 0.55, 0.5));
    shade.position.y = -0.1;
    shade.rotation.x = Math.PI;
    lampGrp.add(shade);
    var glow = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10),
      new THREE.MeshBasicMaterial({ color: '#ffd79a' }));
    glow.position.y = -0.16;
    lampGrp.add(glow);
    lampGrp.position.set(0.05, H2 - 0.42, -1.30);
    sc.add(lampGrp);

    lampLight = new THREE.PointLight(0xffbe7a, 6.4, 12, 2);
    lampLight.position.set(0.05, H2 - 0.64, -1.30);
    lampLight.castShadow = true;
    lampLight.shadow.mapSize.set(1024, 1024);
    lampLight.shadow.bias = -0.004;
    sc.add(lampLight);

    /* 柜台前的一盏低灯，把柜台立面从死黑里拉回来 */
    var fill = new THREE.PointLight(0xffc98f, 1.8, 7, 2);
    fill.position.set(0, 1.15, 0.4);
    sc.add(fill);

    /* 修竿工作台（掌柜的位置改成一张台子：台钳、半成品竿身、线圈） */
    var bench = new THREE.Group();
    var benchTop = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.09, 0.62), darkWood);
    benchTop.position.set(0, 0.98, -0.08);
    benchTop.castShadow = benchTop.receiveShadow = true;
    bench.add(benchTop);
    for (var bl = 0; bl < 4; bl++) {
      var leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.98, 0.08), darkWood);
      leg.position.set(bl < 2 ? -0.86 : 0.86, 0.49, bl % 2 ? 0.16 : -0.32);
      leg.castShadow = true;
      bench.add(leg);
    }
    var vise = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.15, 0.2), iron);
    vise.position.set(-0.62, 1.10, -0.08);
    vise.castShadow = true;
    bench.add(vise);
    var blankRod = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.026, 1.5, 8), std('#1c2024', 0.5, 0.3));
    blankRod.rotation.z = Math.PI / 2;
    blankRod.position.set(0.12, 1.10, -0.08);
    blankRod.castShadow = true;
    bench.add(blankRod);
    for (var sp2 = 0; sp2 < 3; sp2++) {
      var spool = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 16),
        std(['#c9b07a', '#7fb0a0', '#c98a6a'][sp2], 0.62, 0.12));
      spool.rotation.x = Math.PI / 2;
      spool.position.set(0.60 + sp2 * 0.15, 1.10, -0.02 + (sp2 % 2) * 0.12);
      bench.add(spool);
    }
    bench.position.set(0.52, 0, -2.34);
    sc.add(bench);

    /* 后墙标本：三种本地鱼的鱼拓（品质最高的三条） */
    var plaqueMat = std('#3a2a1a', 0.74);
    var trophies = (WF.FISH_BY_REGION[region.id] || WF.FISH).slice()
      .sort(function (a, b) { return b.rarity - a.rarity; }).slice(0, 3);
    for (var ti = 0; ti < trophies.length; ti++) {
      var tfi = trophies[ti];
      var plaque = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.34, 0.045), plaqueMat);
      plaque.position.set(-0.92 + ti * 0.92, 2.44, -D2 + 0.04);
      plaque.castShadow = true;
      sc.add(plaque);
      var tfish = WF.buildFishMesh(tfi);
      tfish.scale.setScalar(0.42);
      tfish.position.set(-0.92 + ti * 0.92, 2.44, -D2 + 0.10);
      tfish.rotation.y = 0.06;
      sc.add(tfish);
      var namePlate = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.035, 0.012), brass);
      namePlate.position.set(-0.92 + ti * 0.92, 2.26, -D2 + 0.05);
      sc.add(namePlate);
    }

    /* 柜台小物：铜铃、账本、油灯 */
    var bell = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), brass);
    bell.position.set(-1.15, 1.06, -1.3);
    bell.castShadow = true;
    sc.add(bell);
    var book = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.045, 0.22), std('#4a3a26', 0.8));
    book.position.set(0.42, 1.03, -1.2);
    book.rotation.y = 0.22;
    sc.add(book);

    /* ---- 货品：鱼竿（右墙挂架 + 深色展示板） ---- */
    var boardMat = new THREE.MeshStandardMaterial({
      map: grainTexture(256, 512, '#33261a', '12,8,5', 5, 'v'), roughness: 0.9
    });
    var board = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.25, 3.5), boardMat);
    board.position.set(W2 - 0.06, 1.55, -0.85);
    board.receiveShadow = true;
    sc.add(board);
    var brassRail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 3.42), brass);
    brassRail.position.set(W2 - 0.13, 2.62, -0.85);
    sc.add(brassRail);

    WF.RODS.forEach(function (r, idx) {
      var z = -2.28 + idx * 0.42;
      var holder = new THREE.Group();
      var blank = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.022, 2.05, 8),
        std(r.color || '#2e3338', 0.62, 0.12));
      blank.position.y = 2.05 / 2;
      blank.castShadow = true;
      holder.add(blank);
      var grip = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.3, 8), std('#3a2c1e', 0.9));
      grip.position.y = 0.16;
      holder.add(grip);
      var reel = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.045, 14), iron);
      reel.rotation.z = Math.PI / 2;
      reel.position.set(0.06, 0.34, 0);
      holder.add(reel);
      /* 挂架夹 */
      var clip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.12), iron);
      clip.position.set(0, 1.5, 0.02);
      holder.add(clip);
      holder.position.set(W2 - 0.16, 0.44, z);
      holder.rotation.y = -Math.PI / 2;
      holder.rotation.z = 0.03;
      sc.add(holder);

      var proxy = new THREE.Mesh(new THREE.SphereGeometry(0.40, 10, 8),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
      proxy.position.set(W2 - 0.2, 1.5, z);
      proxy.userData.pick = { kind: 'rod', id: r.id };
      sc.add(proxy);
      pickables.push(proxy);
      proxy.userData.hlTarget = holder;
    });

    /* ---- 货品：鱼饵（后墙两层货架） ---- */
    /* 沉船饵不在店里卖：它们是打捞站开箱开出来的，摆上货架反而能白拿 */
    var shopBaits = WF.BAITS.filter(function (b) { return !b.salvage; });
    shopBaits.forEach(function (bt, idx) {
      var row = idx < 6 ? 0 : 1;
      var col = row === 0 ? idx : idx - 6;
      var n = row === 0 ? 6 : 5;
      var x = (col - (n - 1) / 2) * 0.55;
      var y = row === 0 ? 1.42 : 1.98;
      var jar = new THREE.Group();
      var glass = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.17, 14, 1, true),
        new THREE.MeshStandardMaterial({
          color: '#b9d4de', roughness: 0.28, metalness: 0.0, transparent: true, opacity: 0.30
        }));
      glass.position.y = 0.085;
      jar.add(glass);
      var content = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.105, 12),
        new THREE.MeshStandardMaterial({
          color: bt.color || '#c9a86a', roughness: 0.8,
          emissive: bt.id === 'glow' ? '#2a6f9c' : '#000000', emissiveIntensity: 0.9
        }));
      content.position.y = 0.056;
      jar.add(content);
      /* 罐身纸质标签，带鱼饵本色的色带 */
      var label = new THREE.Mesh(new THREE.PlaneGeometry(0.075, 0.055),
        std('#e8ddc2', 0.9));
      label.position.set(0, 0.09, 0.056);
      jar.add(label);
      var band = new THREE.Mesh(new THREE.PlaneGeometry(0.075, 0.016),
        new THREE.MeshStandardMaterial({ color: bt.color || '#c9a86a', roughness: 0.7 }));
      band.position.set(0, 0.10, 0.057);
      jar.add(band);
      var cap = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.028, 12), std('#7a5730', 0.8));
      cap.position.y = 0.185;
      jar.add(cap);
      jar.position.set(x, y + 0.035, -D2 + 0.2);
      jar.children.forEach(function (ch) { ch.castShadow = true; });
      sc.add(jar);

      var proxy2 = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
      proxy2.position.set(x, y + 0.1, -D2 + 0.3);
      proxy2.userData.pick = { kind: 'bait', id: bt.id };
      proxy2.userData.hlTarget = jar;
      sc.add(proxy2);
      pickables.push(proxy2);
    });

    /* 柜台上的小立牌（提示可点击） */
    var hintSign = makeTextPlane('点击货品购买', 512, 128, '#e8dcc4', '#2a1f15');
    hintSign.position.set(-1.35, 1.09, -1.02);
    hintSign.rotation.set(-0.42, 0.16, 0);
    hintSign.scale.set(0.62, 0.16, 1);
    sc.add(hintSign);

    return sc;
  }

  /* ---------------- 进入 / 离开 ---------------- */
  function fade(on, cb) {
    var el = document.getElementById('fade');
    if (!el) { if (cb) cb(); return; }
    el.style.pointerEvents = on ? 'auto' : 'none';
    el.style.opacity = on ? '1' : '0';
    setTimeout(function () { if (cb) cb(); }, on ? 260 : 40);
  }

  /* 进店时把钓鱼 HUD 压掉（走内联样式，避免样式表优先级问题） */
  var CHROME_IDS = ['hud', 'bottomBar', 'reticle', 'castHint', 'powerWrap', 'strikeHint', 'fightPanel', 'shopHint'];
  /* 店内常驻钱包。进店会隐藏 HUD，玩家就再也看不到金币——
     买东西的时候连"我还剩多少钱"都不知道，这是最难受的一种。
     所以底部条右侧挂一个常驻数字，进店、买完、开卡都刷一次。 */
  function syncWallet(flash) {
    var el = document.getElementById('shopWallet');
    if (!el) return;
    var n = WF.state.data.coins;
    var b = el.querySelector('b');
    if (b) b.textContent = U.formatMoney(n);
    /* 连一包玉米粒都买不起时转红：该去鱼市卖鱼了 */
    var unit = (WF.BAIT_BY_ID.corn || {}).price || 6;
    el.classList.toggle('poor', n < unit * 5);
    if (flash) {
      el.classList.remove('flash');
      void el.offsetWidth;
      el.classList.add('flash');
    }
    /* 钱变了，清单上的"付得起/付不起"和"已买下"要跟着变 */
    if (shelfOpen()) shelfBuild();
  }
  function setChrome(hidden) {
    for (var i = 0; i < CHROME_IDS.length; i++) {
      var el = document.getElementById(CHROME_IDS[i]);
      if (!el) continue;
      el.style.transition = 'none';
      el.style.opacity = hidden ? '0' : '';
      el.style.pointerEvents = hidden ? 'none' : '';
      el.style.display = hidden ? 'none' : '';
    }
  }

  S.enter = function () {
    if (S.active || S.walking) return;
    if (!WF.world.region) return;
    /* 刚关掉收获卡/正在捧鱼看的时候，手指还在屏幕上乱戳，别让这一下顺手把人拖进店里 */
    if (WF.handhold && WF.handhold.active) return;
    if (WF.ui && WF.ui.isModalOpen && WF.ui.isModalOpen()) return;
    if (performance.now() - (WF.ui && WF.ui.caughtAt || 0) < 600) return;
    S.walking = true;
    WF.audio.resume();
    WF.audio.click();
    if (WF.fishing.state === 'charging') WF.fishing.release();
    WF.fishing.reset();

    fade(true, function () {
      region = WF.world.region;
      scene = buildInterior();
      if (!cam) {
        cam = new THREE.PerspectiveCamera(63, window.innerWidth / window.innerHeight, 0.05, 80);
        cam.rotation.order = 'YXZ';
      }
      cam.aspect = window.innerWidth / window.innerHeight;
      cam.position.set(0.28, 1.70, 2.18);
      cam.updateProjectionMatrix();
      if (!raycaster) raycaster = new THREE.Raycaster();
      anim.yaw = anim.yawT = 0;
      anim.pitch = anim.pitchT = -0.10;
      S.active = true;
    document.body.classList.add('inshop');
      S.walking = false;
      WF.ui.hide('shopScreen');
      var body = document.body;
      body.classList.add('in-shop');
      if (WF.ui && WF.ui.updateHud) WF.ui.updateHud();
      setChrome(true);
      syncWallet();
      /* 触屏用户最快买到东西的路：进店直接把货架摊开，别让人对着 3D 货架戳 */
      if (WF.isTouch) { try { S.openShelf(); } catch (e) { console.warn(e); } }
      fade(false);
      WF.audio.shopEnter && WF.audio.shopEnter();
    });
  };

  S.exit = function () {
    if (!S.active) return;
    S.walking = true;
    fade(true, function () {
      S.active = false;
    document.body.classList.remove('inshop');
      S.walking = false;
      hideCard();
      S.closeShelf();
      document.body.classList.remove('in-shop');
      setChrome(false);
      var tip = document.getElementById('shopTip');
      if (tip) tip.classList.remove('show');
      fade(false);
      if (WF.fishing) WF.fishing.reset();
    });
  };

  /* ---------------- 交互 ---------------- */
  S.look = function (nx, ny) {
    if (shelfOpen()) return;   /* 手指在清单上划是在翻货，不该顺手把镜头也转了 */
    anim.yawT = -nx * 0.55;
    anim.pitchT = -0.10 - ny * 0.26;
  };

  var shopTip = null;
  function showTip(text, x, y) {
    if (!shopTip) shopTip = document.getElementById('shopTip');
    if (!shopTip) return;
    if (!text) { shopTip.classList.remove('show'); return; }
    shopTip.textContent = text;
    shopTip.style.left = Math.min(window.innerWidth - 190, x + 18) + 'px';
    shopTip.style.top = Math.max(70, y - 34) + 'px';
    shopTip.classList.add('show');
  }

  function pickAt(clientX, clientY) {
    if (!raycaster || !scene) return null;
    var r = cam;
    pointer.x = (clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointer, r);
    var hits = raycaster.intersectObjects(pickables, false);
    return hits.length ? hits[0].object : null;
  }

  S.hover = function (clientX, clientY) {
    if (!S.active) return;
    if (shelfOpen()) return;
    var hit = pickAt(clientX, clientY);
    if (hit === hovered) {
      if (hit) {
        var it = hit.userData.pick, d = itemData(it);
        showTip(d.name + (it.kind === 'bait' ? ' ×5' : '') + ' · ' + stars(d.tier) + ' · ' + d.priceText, clientX, clientY);
      }
      return;
    }
    if (hovered && hovered.userData.hlTarget) hovered.userData.hlTarget.scale.setScalar(1);
    hovered = hit;
    if (hovered) {
      if (hovered.userData.hlTarget) hovered.userData.hlTarget.scale.setScalar(1.06);
      var it2 = hovered.userData.pick, d2 = itemData(it2);
      showTip(d2.name + (it2.kind === 'bait' ? ' ×5' : '') + ' · ' + stars(d2.tier) + ' · ' + d2.priceText, clientX, clientY);
      document.body.style.cursor = 'pointer';
    } else {
      showTip(null);
      document.body.style.cursor = '';
    }
  };

  /* 品质档：按价格区间归一，一眼看出"多少钱的东西" */
  var TIER_NAME = ['', '入门', '日用', '进阶', '专业', '旗舰'];
  function tierOf(list, price) {
    var lo = Infinity, hi = -Infinity;
    list.forEach(function (x) { if (x.price < lo) lo = x.price; if (x.price > hi) hi = x.price; });
    if (!(hi > lo)) return 2;
    /* 价格跨度从 0 到 24 万，必须用对数分段，否则几乎全场都是 1 星 */
    var a = Math.log((Math.max(price, 0) + 1) / (lo + 1));
    var b = Math.log((hi + 1) / (lo + 1));
    var k = b > 0 ? a / b : 0.5;
    return Math.max(1, Math.min(5, 1 + Math.round(k * 4)));
  }
  function stars(n) {
    var s = '';
    for (var i = 0; i < 5; i++) s += (i < n ? '★' : '☆');
    return s;
  }
  /* 货架上的星用两段色：亮的实星、暗的空位，小字号也一眼看出几档 */
  function starHtml(n) {
    var s = '';
    for (var i = 0; i < 5; i++) s += (i < n ? '<b>★</b>' : '<i>☆</i>');
    return s;
  }
  function dlt(cur, next, digits, unit) {
    var d = next - cur;
    if (Math.abs(d) < Math.pow(10, -digits) / 2) return '<i class="dl">持平</i>';
    var t = (d > 0 ? '+' : '') + d.toFixed(digits) + (unit || '');
    return '<i class="dl ' + (d > 0 ? 'up' : 'down') + '">' + t + '</i>';
  }
  /* 本水域鱼种对某款鱼饵的适配度（按标签命中比例） */
  function baitFit(b) {
    var pool = WF.FISH_BY_REGION[(WF.world.region || {}).id] || WF.FISH;
    var hit = 0;
    pool.forEach(function (f) {
      for (var i = 0; i < f.tags.length; i++) {
        if (b.tags.indexOf(f.tags[i]) >= 0) { hit++; break; }
      }
    });
    return pool.length ? hit / pool.length : 0;
  }
  function bestBaitHere() {
    var best = null, bs = -1;
    WF.BAITS.forEach(function (b) {
      var s = baitFit(b) * b.attract;
      if (s > bs) { bs = s; best = b; }
    });
    return best;
  }

  function itemData(pick) {
    if (pick.kind === 'rod') {
      var r = WF.ROD_BY_ID[pick.id];
      var owned = WF.state.ownsRod(r.id);
      return {
        raw: r, kind: 'rod', name: r.name, tier: tierOf(WF.RODS, r.price),
        priceText: owned ? '已拥有' : U.formatMoney(r.price),
        owned: owned, price: r.price
      };
    }
    var b = WF.BAIT_BY_ID[pick.id];
    return {
      raw: b, kind: 'bait', name: b.name, tier: tierOf(WF.BAITS, b.price),
      priceText: U.formatMoney(b.price * 5),
      owned: (WF.state.data.baits[b.id] || 0) > 0, price: b.price * 5
    };
  }

  S.click = function (clientX, clientY) {
    if (!S.active) return;
    var hit = pickAt(clientX, clientY);
    if (!hit) { hideCard(); return; }
    WF.audio.click();
    showCard(hit.userData.pick, clientX, clientY);
  };

  /* ---------------- 购买卡片 ---------------- */
  var cardEl = null;
  function hideCard() {
    cardEl = cardEl || document.getElementById('shopCard');
    if (cardEl) cardEl.classList.remove('show');
  }
  S.hideCard = hideCard;

  function rodScore(x) {
    return x.cast * 1.0 + x.line * 2.4 + x.reel * 30 + x.rarityBoost * 200;
  }

  function showCard(pick, cx, cy, fromShelf) {
    cardEl = cardEl || document.getElementById('shopCard');
    if (!cardEl) return;
    var d = itemData(pick);
    var coins = WF.state.data.coins;
    var html = '';
    var row = function (label, val, delta) {
      return '<div class="sc-row"><span>' + label + '</span><b>' + val + '</b>' + (delta || '') + '</div>';
    };

    if (pick.kind === 'rod') {
      var r = d.raw;
      var cur = WF.state.rodData();
      var equipped = WF.state.data.rod === r.id;
      var better = rodScore(r) > rodScore(cur) + 1;
      var rec;
      if (equipped) rec = '<div class="sc-rec on">这根就在你手上</div>';
      else if (d.owned) rec = '<div class="sc-rec on">已买下 · 可以直接换上</div>';
      else if (!better) rec = '<div class="sc-rec off">比你手上的弱，不必买</div>';
      else if (coins < r.price) rec = '<div class="sc-rec warn">确实更强 · 还差 ' + U.formatMoney(r.price - coins) + ' 金币</div>';
      else rec = '<div class="sc-rec hot">推荐升级 · 现在就付得起</div>';

      html =
        '<div class="sc-kind">鱼竿 <span class="sc-tier">' + stars(d.tier) + '<em>' + TIER_NAME[d.tier] + '</em></span></div>' +
        '<h3>' + r.name + '</h3>' +
        '<div class="sc-have">现在用：<b>' + cur.name + '</b></div>' +
        '<div class="sc-table">' +
        row('抛投距离', r.cast + ' m', equipped ? '' : dlt(cur.cast, r.cast, 0, ' m')) +
        row('线拉力', r.line + ' kg', equipped ? '' : dlt(cur.line, r.line, 0, ' kg')) +
        row('收线速度', '×' + r.reel.toFixed(2), equipped ? '' : dlt(cur.reel, r.reel, 2)) +
        row('稀有加成', '+' + Math.round(r.rarityBoost * 100) + '%', equipped ? '' : dlt(cur.rarityBoost * 100, r.rarityBoost * 100, 0, '%')) +
        '</div>' + rec +
        '<div class="sc-desc">' + (r.desc || '') + '</div>' +
        (d.owned
          ? '<button class="sc-buy' + (equipped ? ' dim' : '') + '" data-act="equip">' +
            (equipped ? '已装备' : '换上这根') + '</button>'
          : '<button class="sc-buy' + (coins < r.price ? ' dim' : '') + '" data-act="buy">付 ' +
            U.formatMoney(r.price) + ' 金币</button>');
    } else {
      var b = d.raw;
      var cb = WF.state.baitData();
      var same = cb.id === b.id;
      var fit = baitFit(b);
      var best = bestBaitHere();
      var fitNote = '';
      if (best && best.id !== b.id && baitFit(best) > fit + 0.001) {
        fitNote = '<div class="sc-rec">本水域更对口：<b>' + best.name + '</b>（覆盖 ' +
          Math.round(baitFit(best) * 100) + '% 鱼种）</div>';
      } else if (best && best.id === b.id) {
        fitNote = '<div class="sc-rec hot">本水域最对口的饵</div>';
      }
      html =
        '<div class="sc-kind">鱼饵 · 5 份 <span class="sc-tier">' + stars(d.tier) + '<em>' + TIER_NAME[d.tier] + '</em></span></div>' +
        '<h3>' + b.name + '</h3>' +
        '<div class="sc-have">现在用：<b>' + cb.name + ' ×' + WF.state.baitCount() + ' 份</b></div>' +
        '<div class="sc-table">' +
        row('诱鱼速度', '×' + b.attract.toFixed(2), same ? '' : dlt(cb.attract, b.attract, 2)) +
        row('稀有倾向', '+' + Math.round(b.bias * 100) + '%', same ? '' : dlt(cb.bias * 100, b.bias * 100, 0, '%')) +
        row('本地适配', Math.round(fit * 100) + '%', '') +
        row('现有份数', (WF.state.data.baits[b.id] || 0) + ' 份', '') +
        row('单价', U.formatMoney(b.price), '') +
        '</div>' +
        '<div class="sc-fitbar"><i style="width:' + Math.round(fit * 100) + '%"></i></div>' +
        fitNote +
        '<div class="sc-desc">' + (b.desc || '') + '</div>' +
        '<button class="sc-buy' + (coins < b.price * 5 ? ' dim' : '') + '" data-act="buybait">付 ' +
        U.formatMoney(b.price * 5) + ' 金币 · 买 5 份</button>';
    }
    cardEl.innerHTML = html +
      '<div class="sc-wallet">身上 ' + U.formatMoney(WF.state.data.coins) + ' 金币</div>' +
      '<button class="sc-close" data-act="close">放回货架</button>';
    cardEl.classList.add('show');
    var narrow = window.innerWidth <= 700;
    var vw = window.innerWidth, vh = window.innerHeight;
    var w = Math.min(334, vw - 32);
    var left = Math.min(vw - w - 16, Math.max(12, cx + 26));
    cardEl.style.width = w + 'px';
    cardEl.style.left = Math.max(12, left) + 'px';
    /* 关键：先按真实高度量一遍再定位。以前写死 innerHeight-340，
       横屏手机上卡片比这个高，底部"付钱"就被顶到屏幕外了 */
    var ch = cardEl.offsetHeight;
    var topv = Math.max(10, Math.min(vh - ch - 10, cy - 150));
    if (narrow || vh <= 620) {
      /* 小屏 / 矮屏走"贴底纸条"或"贴右边"，交给 CSS 定位，这里只兜个上限 */
      cardEl.style.top = '';
      if (narrow) { cardEl.style.left = ''; cardEl.style.width = ''; }
      else { cardEl.style.left = ''; }
    } else {
      cardEl.style.top = topv + 'px';
    }
    cardEl.scrollTop = 0;

    cardEl.querySelectorAll('button').forEach(function (btn) {
      btn.onclick = function () {
        var act = btn.getAttribute('data-act');
        if (act === 'close') {
          hideCard();
          if (fromShelf) S.openShelf();
          return;
        }
        if (act === 'buy') {
          if (WF.state.buyRod(d.raw.id)) {
            WF.audio.caught && WF.audio.caught(1);
            WF.ui.toast('买下 ' + d.raw.name + '，已放进竿袋');
            WF.state.equipRod(d.raw.id);
            showCard(pick, cx, cy, fromShelf);
            syncWallet(true);
            WF.ui.updateHud();
          } else {
            WF.ui.toast('金币不够，先去多钓几条');
          }
        } else if (act === 'equip') {
          WF.state.equipRod(d.raw.id);
          WF.ui.toast('换上 ' + d.raw.name);
          showCard(pick, cx, cy, fromShelf);
          WF.ui.updateHud();
        } else if (act === 'buybait') {
          if (WF.state.buyBait(d.raw.id, 5)) {
            WF.audio.caught && WF.audio.caught(1);
            WF.ui.toast('补了 5 份 ' + d.raw.name);
            showCard(pick, cx, cy, fromShelf);
            syncWallet(true);
            WF.ui.updateHud();
          } else {
            WF.ui.toast('金币不够');
          }
        }
      };
    });
  }

  /* ---------------- 货架清单（手机靠它买货，桌面也能用） ---------------- */
  var shelfEl = null, shelfListEl = null, shelfTab = 'rod';

  function shelfNode() {
    if (!shelfEl) {
      shelfEl = document.getElementById('shopShelf');
      shelfListEl = document.getElementById('shopShelfList');
    }
  }
  function shelfOpen() { return !!(shelfEl && shelfEl.classList.contains('show')); }

  function shelfPickOf(kind, id) { return { kind: kind, id: id }; }

  function shelfRows() {
    var list = [];
    if (shelfTab === 'rod') {
      WF.RODS.slice().sort(function (a, b) { return a.price - b.price; }).forEach(function (r) {
        list.push({ kind: 'rod', id: r.id, price: r.price });
      });
    } else {
      WF.BAITS.filter(function (b) { return !b.salvage; })
        .slice().sort(function (a, b) { return a.price - b.price; })
        .forEach(function (b) { list.push({ kind: 'bait', id: b.id, price: b.price * 5 }); });
    }
    return list;
  }

  function shelfBuild() {
    shelfNode();
    if (!shelfListEl) return;
    var cur = WF.state.rodData();
    var best = bestBaitHere();
    var coins = WF.state.data.coins;
    var rows = shelfRows();
    var html = '';
    rows.forEach(function (it) {
      var d = itemData(it);
      var tag = '', cls = '';
      if (it.kind === 'rod') {
        if (WF.state.data.rod === d.raw.id) { tag = '手上这根'; cls = ' cur'; }
        else if (d.owned) { tag = '已买下'; cls = ' own'; }
        else if (rodScore(d.raw) > rodScore(cur) + 1) { tag = '更强'; cls = ' up'; }
      } else {
        var have = WF.state.data.baits[d.raw.id] || 0;
        var fitPct = Math.round(baitFit(d.raw) * 100);
        if (best && best.id === d.raw.id) { tag = '最对口 · 覆盖 ' + fitPct + '%'; cls = ' up'; }
        else if (have > 0) { tag = '存 ' + have + ' 份 · 覆盖 ' + fitPct + '%'; cls = ' own'; }
        else { tag = '覆盖 ' + fitPct + '% 鱼种'; }
      }
      var poor = !d.owned && coins < d.price;
      var priceTxt = it.kind === 'bait' ? d.priceText + '<span class="sf-per">/5份</span>' : d.priceText;
      html += '<button type="button" class="sf-row' + cls + (poor ? ' poor' : '') +
        '" data-kind="' + it.kind + '" data-id="' + it.id + '">' +
        '<span class="sf-name">' + d.name + '<em>' + starHtml(d.tier) + '</em></span>' +
        '<span class="sf-tag">' + (tag || TIER_NAME[d.tier]) + '</span>' +
        '<span class="sf-price">' + priceTxt + '</span>' +
        '</button>';
    });
    shelfListEl.innerHTML = html;
    shelfListEl.querySelectorAll('.sf-row').forEach(function (row) {
      row.onclick = function () {
        WF.audio.click();
        var pick = shelfPickOf(row.getAttribute('data-kind'), row.getAttribute('data-id'));
        var narrow = window.innerWidth <= 760;
        if (narrow) S.closeShelf();          /* 小屏一屏放不下，先让开给详情卡 */
        var r = row.getBoundingClientRect();
        var cx = narrow ? window.innerWidth * 0.5 - 170 : Math.min(window.innerWidth - 380, r.right + 14);
        var cy = narrow ? window.innerHeight * 0.36 : r.top;
        showCard(pick, cx, cy, true);
      };
    });
    shelfSyncFoot();
  }

  /* 清单底下还有货时，页脚直接告诉玩家"往上滑"，别让人以为货就这几件 */
  function shelfSyncFoot() {
    shelfNode();
    if (!shelfListEl) return;
    var foot = shelfEl && shelfEl.querySelector('.sf-foot');
    if (!foot) return;
    if (!foot.dataset.base) foot.dataset.base = foot.textContent;
    var gap = shelfListEl.scrollHeight - shelfListEl.clientHeight;
    if (gap < 6) { foot.textContent = foot.dataset.base; return; }
    if (shelfListEl.scrollTop >= gap - 6) { foot.textContent = '已经到底了 · 点一行看详情'; return; }
    /* 数一数还有几行压在下沿外面：用屏幕坐标算，别跟 offsetParent 较劲 */
    var listRect = shelfListEl.getBoundingClientRect();
    var hidden = 0;
    for (var i = 0; i < shelfListEl.children.length; i++) {
      if (shelfListEl.children[i].getBoundingClientRect().top >= listRect.bottom - 2) hidden++;
    }
    foot.textContent = '▼ 下面还有 ' + Math.max(1, hidden) + ' 件 · 往上滑';
  }
  /* 有些安卓 WebView / 内嵌浏览器在 overflow 容器里滚不动，
     手指上下拖自己接管，保证"一定能滑" */
  function hookShelfDrag() {
    shelfNode();
    if (!shelfListEl || shelfListEl.__dragHooked) return;
    shelfListEl.__dragHooked = true;
    var y0 = 0, x0 = 0, top0 = 0, dragging = false, decided = false;
    shelfListEl.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) { dragging = false; return; }
      y0 = e.touches[0].clientY; x0 = e.touches[0].clientX;
      top0 = shelfListEl.scrollTop; dragging = true; decided = false;
    }, { passive: true });
    shelfListEl.addEventListener('touchmove', function (e) {
      if (!dragging || e.touches.length !== 1) return;
      var dy = e.touches[0].clientY - y0, dx = e.touches[0].clientX - x0;
      if (!decided) {
        if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
        if (Math.abs(dx) > Math.abs(dy)) { dragging = false; return; }  /* 横着划不管 */
        decided = true;
      }
      if (shelfListEl.scrollHeight <= shelfListEl.clientHeight + 2) return;
      e.preventDefault();                       /* 关掉原生滚动，改成自己算，避免抖成两倍速 */
      shelfListEl.scrollTop = top0 - dy;
      shelfSyncFoot();
    }, { passive: false });
    shelfListEl.addEventListener('touchend', function () { dragging = false; }, { passive: true });
    shelfListEl.addEventListener('touchcancel', function () { dragging = false; }, { passive: true });
    shelfListEl.addEventListener('scroll', shelfSyncFoot, { passive: true });
    /* 桌面滚轮：滚轮事件落在行按钮上时也照样滚 */
    shelfListEl.addEventListener('wheel', function (e) {
      if (shelfListEl.scrollHeight <= shelfListEl.clientHeight + 2) return;
      shelfListEl.scrollTop += e.deltaY;
      e.preventDefault();
      shelfSyncFoot();
    }, { passive: false });
  }

  S.openShelf = function () {
    shelfNode();
    if (!shelfEl) return;
    hideCard();
    shelfBuild();
    hookShelfDrag();
    shelfEl.classList.add('show');
    document.body.classList.add('shelf-on');
    /* 面板刚 show 时列表还没有高度，等一帧再算"下面还有几件" */
    setTimeout(function () {
      if (shelfEl.classList.contains('show')) { shelfListEl.scrollTop = 0; shelfSyncFoot(); }
    }, 30);
  };
  S.closeShelf = function () {
    shelfNode();
    if (shelfEl) shelfEl.classList.remove('show');
    document.body.classList.remove('shelf-on');
  };
  S.toggleShelf = function () {
    shelfNode();
    if (shelfOpen()) S.closeShelf(); else S.openShelf();
  };

  /* ---------------- 每帧 ---------------- */
  S.update = function (dt) {
    if (!S.active) return;
    anim.t += dt;
    anim.yaw += (anim.yawT - anim.yaw) * Math.min(1, dt * 5.5);
    anim.pitch += (anim.pitchT - anim.pitch) * Math.min(1, dt * 5.5);
    /* 呼吸感：一点点起伏，避免像静态贴图 */
    var bob = Math.sin(anim.t * 1.25) * 0.006 + Math.sin(anim.t * 0.47) * 0.004;
    cam.position.y = 1.62 + bob;
    cam.rotation.set(anim.pitch + Math.sin(anim.t * 0.9) * 0.004, anim.yaw + Math.sin(anim.t * 0.6) * 0.006, 0);
    if (lampLight) {
      lampLight.intensity = 8.6 + Math.sin(anim.t * 7.3) * 0.25 + Math.sin(anim.t * 3.1) * 0.18;
    }
  };

  S.render = function () {
    if (!S.active || !scene) return;
    if (WF.world.post && WF.world.post.setOptions) {
      WF.world.post.setOptions({ exposure: 0.88, bloom: 0.36, vignette: 0.74 });
    }
    WF.world.post.render(scene, cam, anim.t);
  };

  S.resize = function () {
    if (!cam) return;
    cam.aspect = window.innerWidth / window.innerHeight;
    cam.updateProjectionMatrix();
  };

  /* 兼容旧入口：B 键与按钮都走这里 */
  S.toggle = function () { if (S.active) S.exit(); else S.enter(); };

  /* 离木屋门口多远才算"走到店门口" */
  S.nearExterior = function () {
    if (!S.exterior || !WF.world || !WF.world.camera) return false;
    var p = S.exterior.position;
    var c = WF.world.camera.position;
    var dx = c.x - p.x, dz = c.z - p.z;
    return Math.sqrt(dx * dx + dz * dz) < 6.4;
  };
  var hintTick = 0;
  S.syncHint = function (dt) {
    hintTick += dt || 0;
    if (hintTick < 0.12) return;
    hintTick = 0;
    var hint = document.getElementById('shopHint');
    if (!hint) return;
    var show = S.nearExterior() && !S.active && !(WF.market && WF.market.active) &&
      !(WF.salvage && WF.salvage.active) && !(WF.stall && WF.stall.active) &&
      !(WF.handhold && WF.handhold.active) &&
      !(WF.ui && WF.ui.isModalOpen && WF.ui.isModalOpen());
    hint.classList.toggle('show', !!show);
    document.body.classList.toggle('near-shop', !!show);
  };

  /* DOM 绑定 */
  (function bindDom() {
    var out = document.getElementById('btnShopOut');
    if (out) out.onclick = function () { WF.audio.click(); S.exit(); };
    var hint = document.getElementById('shopHint');
    if (hint) {
      /* 只在走近木屋时才提示，否则开局底栏一直挂着"E 走进船具店"，跟玩家没关系 */
      hint.onclick = function () {
        if (!S.nearExterior()) return;
        WF.audio.click(); S.enter();
      };
    }
    var shelfBtn = document.getElementById('btnShelf');
    if (shelfBtn) shelfBtn.onclick = function () { WF.audio.click(); S.toggleShelf(); };
    var shelfCls = document.getElementById('btnShelfClose');
    if (shelfCls) shelfCls.onclick = function () { WF.audio.click(); S.closeShelf(); };
    var tabs = document.querySelectorAll('#shopShelf .sf-tab');
    for (var ti = 0; ti < tabs.length; ti++) {
      tabs[ti].onclick = function (e) {
        var t = e.currentTarget || e.target;
        shelfTab = t.getAttribute('data-tab') || 'rod';
        for (var j = 0; j < tabs.length; j++) tabs[j].classList.toggle('on', tabs[j] === t);
        shelfBuild();
      };
    }
    /* F 键开合清单：手柄式操作，桌面顺手 */
    document.addEventListener('keydown', function (e) {
      if (!S.active) return;
      if (!e.key || e.key.toLowerCase() !== 'f' || e.ctrlKey || e.metaKey || e.altKey) return;
      WF.audio.click();
      S.toggleShelf();
    });
  })();
})();
