/* ============================================================
   鱼市 · 海边的实体摊位
   钓鱼不给钱，只有把鱼拿到这个摊上卖掉才算收入。
   - 世界里有实物：木台、条纹帆布棚、冰台、挂灯、旧秤、价目板
   - 走近才亮"E 摆摊卖鱼"，远处按 F 会告诉你摊在哪
   - 进摊时把相机推到柜台前（自由相机接管），界面还是原来那套讲价逻辑
   ============================================================ */
(function () {
  var U = WF.util;
  var S = WF.stall = {};
  S.active = false;

  var group = null;
  var front = new THREE.Vector3();     // 摊前站位（玩家脚下）
  var viewPos = new THREE.Vector3();   // 进摊后的相机位置
  var lookAt = new THREE.Vector3();    // 看向柜台上的鱼
  var saved = null;
  var bulbs = [];
  var glowLights = [];
  var t = 0;
  var region = null;
  var signMesh = null;

  var NEAR = 6.4;

  /* ---------------- 材质 ---------------- */
  function std(color, rough, metal) {
    return new THREE.MeshStandardMaterial({
      color: color, roughness: rough === undefined ? 0.85 : rough,
      metalness: metal === undefined ? 0.03 : metal
    });
  }

  function plankTex(w, h, base, dark, planks, dir) {
    var cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    var g = cv.getContext('2d');
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    for (var i = 0; i < 320; i++) {
      var y = Math.random() * h;
      g.strokeStyle = 'rgba(' + dark + ',' + (0.03 + Math.random() * 0.08).toFixed(3) + ')';
      g.lineWidth = 0.6 + Math.random() * 1.8;
      g.beginPath();
      var x0 = Math.random() * w;
      g.moveTo(x0, y);
      for (var x = 0; x < w * 0.5; x += 16) {
        g.lineTo(x0 + x, y + Math.sin(x * 0.055 + i) * (2 + Math.random() * 4) * 0.3);
      }
      g.stroke();
    }
    g.strokeStyle = 'rgba(' + dark + ',.6)';
    g.lineWidth = 2.2;
    for (var p = 0; p <= planks; p++) {
      var q = p / planks;
      g.beginPath();
      if (dir === 'v') { g.moveTo(q * w, 0); g.lineTo(q * w, h); }
      else { g.moveTo(0, q * h); g.lineTo(w, q * h); }
      g.stroke();
    }
    var tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  /* 帆布条纹：红白条纹，越靠边越脏，像海边用了很久 */
  function canvasTex() {
    var w = 256, h = 64;
    var cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    var g = cv.getContext('2d');
    g.fillStyle = '#e8dfcc';
    g.fillRect(0, 0, w, h);
    for (var i = 0; i < 8; i++) {
      if (i % 2) continue;
      g.fillStyle = '#9d3a2f';
      g.fillRect(i * (w / 8), 0, w / 8, h);
    }
    /* 织纹 + 污渍 */
    for (var k = 0; k < 900; k++) {
      g.fillStyle = 'rgba(50,36,24,' + (Math.random() * 0.06).toFixed(3) + ')';
      g.fillRect(Math.random() * w, Math.random() * h, 2, 1);
    }
    var rg = g.createLinearGradient(0, 0, 0, h);
    rg.addColorStop(0, 'rgba(30,20,12,0.18)');
    rg.addColorStop(0.5, 'rgba(30,20,12,0)');
    rg.addColorStop(1, 'rgba(30,20,12,0.22)');
    g.fillStyle = rg;
    g.fillRect(0, 0, w, h);
    var tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function textPlane(lines, w, h, fg, bg, font) {
    var cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    var g = cv.getContext('2d');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    /* 黑板四边压暗，中间有点擦痕 */
    var vg = g.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, h * 0.8);
    vg.addColorStop(0, 'rgba(255,255,255,0.05)');
    vg.addColorStop(1, 'rgba(0,0,0,0.35)');
    g.fillStyle = vg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    var arr = lines || [];
    var step = h / (arr.length + 0.8);
    for (var i = 0; i < arr.length; i++) {
      var sz = Math.round(step * (i === 0 ? 0.62 : 0.46));
      g.font = '700 ' + sz + 'px ' + (font || '"Songti SC",Georgia,serif');
      g.fillText(arr[i], w / 2, step * (i + 0.6));
    }
    var tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    return new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshStandardMaterial({
        map: tex, roughness: 0.7, metalness: 0.02,
        emissive: new THREE.Color(fg), emissiveMap: tex, emissiveIntensity: 0.42
      })
    );
  }

  /* ---------------- 建摊 ---------------- */
  S.build = function (reg, camPos) {
    region = reg;
    if (group) { if (group.parent) group.parent.remove(group); group = null; }
    bulbs.length = 0; glowLights.length = 0;

    group = new THREE.Group();
    var bx = camPos.x + 11.5;
    var bz = camPos.z + 1.6;
    group.position.set(bx, 0, bz);
    /* 摊位是按"柜台朝 +z"搭的，整体转 180° 让柜台朝着岸上的玩家 */
    group.rotation.y = Math.PI;

    var woodDark = std('#33271a', 0.92);
    var woodMid = std('#55412d', 0.9);
    var woodLight = std('#6a5540', 0.88);
    var iron = std('#33383c', 0.55, 0.55);
    var iceMat = new THREE.MeshStandardMaterial({
      color: '#cfe6ee', roughness: 0.32, metalness: 0.02,
      emissive: '#9fc6d6', emissiveIntensity: 0.18
    });

    var deckTex = plankTex(512, 512, '#5d4832', '26,17,9', 8, 'h');
    deckTex.repeat.set(2.2, 1.6);
    var deckMat = new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.9, metalness: 0.02 });

    /* 木台：立在桩上，抬到水面之上 */
    var deck = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.18, 3.6), deckMat);
    deck.position.set(0, 1.30, 0);
    deck.castShadow = deck.receiveShadow = true;
    group.add(deck);

    for (var i = 0; i < 4; i++) {
      for (var j = 0; j < 2; j++) {
        var pile = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 3.4, 8), woodDark);
        pile.position.set(-2.0 + i * 1.34, -0.42, -1.3 + j * 2.6);
        pile.castShadow = true;
        group.add(pile);
      }
    }
    /* 桩上的横撑 */
    for (var b = 0; b < 2; b++) {
      var beam = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.12, 0.12), woodDark);
      beam.position.set(0, 0.55, -1.3 + b * 2.6);
      group.add(beam);
    }

    /* 柜台：一块厚板，前沿挑出来一点 */
    var counter = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.12, 0.92), woodLight);
    counter.position.set(0, 1.98, -1.06);
    counter.castShadow = counter.receiveShadow = true;
    group.add(counter);
    var skirt = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.62, 0.86), woodMid);
    skirt.position.set(0, 1.62, -1.10);
    skirt.castShadow = true;
    group.add(skirt);
    /* 柜台前沿的压条，给个高光边 */
    var edge = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.05, 0.06), std('#9c8163', 0.7, 0.05));
    edge.position.set(0, 2.03, -0.62);
    group.add(edge);

    /* 冰台：柜台上一浅槽碎冰 */
    var ice = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.10, 0.66), iceMat);
    ice.position.set(-0.72, 2.06, -1.06);
    ice.receiveShadow = true;
    group.add(ice);

    /* 冰上摆几条鱼（用真实鱼模型，缩到摊上的尺寸） */
    var show = [];
    for (var s0 = 0; s0 < WF.FISH.length; s0++) {
      var fd = WF.FISH[s0];
      if (reg && fd.region !== reg.id) continue;
      if (fd.rarity > 2) continue;            // 传说鱼不会随便摊在冰上
      show.push(fd);
      if (show.length >= 3) break;
    }
    for (var si = 0; si < show.length; si++) {
      try {
        var fm = WF.buildFishMesh(show[si]);
        var bb = new THREE.Box3().setFromObject(fm);
        var sz = new THREE.Vector3();
        bb.getSize(sz);
        var k = (0.56 + (si % 2) * 0.16) / Math.max(sz.x, 0.001);
        fm.scale.setScalar(k);
        fm.position.set(-1.45 + si * 0.78, 2.15 + (si % 2) * 0.02, -1.04 + (si % 2 ? 0.1 : -0.08));
        fm.rotation.y = (si % 2 ? 0.55 : -0.48);
        fm.rotation.x = Math.PI * 0.5 * 0.86;   // 绕身体长轴翻倒，斜躺在冰上，能看见侧面
        fm.rotation.z = (si % 2 ? 0.05 : -0.04);
        fm.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
        group.add(fm);
      } catch (e) { /* 模型失败不影响摊位 */ }
    }

    /* 立起来的价目黑板：卖给谁、怎么算钱 */
    var board = new THREE.Group();
    board.position.set(-2.02, 2.05, -1.02);
    board.rotation.y = 0.5;
    var boardBack = new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.06, 0.05), woodDark);
    boardBack.position.y = 0.5;
    boardBack.castShadow = true;
    board.add(boardBack);
    var face = textPlane(['今日鱼价', '现钞结算', '好鱼才收', '按斤论价'], 512, 640, '#e9e2d0', '#20261f');
    face.scale.set(0.78, 0.98, 1);
    face.position.set(0, 0.5, 0.031);
    board.add(face);
    group.add(board);
    signMesh = face;

    /* 后墙 + 棚架：四根立柱 + 条纹帆布顶 */
    var postMat = woodMid;
    var posts = [[-2.28, -1.72], [2.28, -1.72], [-2.28, 1.28], [2.28, 1.28]];
    for (var p2 = 0; p2 < posts.length; p2++) {
      var post = new THREE.Mesh(new THREE.BoxGeometry(0.13, 2.35, 0.13), postMat);
      post.position.set(posts[p2][0], 1.3 + 1.17, posts[p2][1]);
      post.castShadow = true;
      group.add(post);
    }
    var ctex = canvasTex();
    ctex.repeat.set(2, 1);
    var canvasMat = new THREE.MeshStandardMaterial({
      map: ctex, roughness: 0.96, metalness: 0.0, side: THREE.DoubleSide
    });
    /* 前高后低的两片棚顶 */
    var awnF = new THREE.Mesh(new THREE.PlaneGeometry(4.9, 1.95, 6, 4), canvasMat);
    awnF.position.set(0, 3.24, 0.20);
    awnF.rotation.x = Math.PI * 0.5 - 0.30;
    awnF.castShadow = true;
    group.add(awnF);
    var awnB = new THREE.Mesh(new THREE.PlaneGeometry(4.9, 1.3, 6, 3), canvasMat);
    awnB.position.set(0, 3.42, -1.30);
    awnB.rotation.x = Math.PI * 0.5 + 0.16;
    group.add(awnB);
    /* 后墙：一块挂满绳网和木牌的挡板 */
    var backMat = std('#5b4530', 0.92);
    backMat.emissive = new THREE.Color('#1a120a');
    var backWall = new THREE.Mesh(new THREE.BoxGeometry(4.7, 2.2, 0.09), backMat);
    backWall.position.set(0, 2.35, -1.78);
    backWall.castShadow = backWall.receiveShadow = true;
    group.add(backWall);

    /* 挂灯：三盏，暖黄，是摊位在傍晚最显眼的东西 */
    for (var L = 0; L < 3; L++) {
      var lx = -1.05 + L * 1.55;
      var cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.42, 5), iron);
      cord.position.set(lx, 3.02, -0.42);
      group.add(cord);
      var shade = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.17, 12, 1, true), std('#2f3438', 0.6, 0.4));
      shade.position.set(lx, 2.82, -0.42);
      shade.rotation.x = Math.PI;
      group.add(shade);
      var bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.045, 10, 8),
        new THREE.MeshStandardMaterial({ color: '#ffe3a8', emissive: '#ffb055', emissiveIntensity: 2.4, roughness: 0.4 })
      );
      bulb.position.set(lx, 2.75, -0.42);
      group.add(bulb);
      bulbs.push(bulb);
      var gl = new THREE.PointLight(0xffb066, 2.5, 7.0, 2);
      gl.position.set(lx, 2.72, -0.36);
      group.add(gl);
      glowLights.push(gl);
    }

    /* 台面上的零碎：旧秤、木桶、绳圈 */
    var scaleBase = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.07, 16), iron);
    scaleBase.position.set(1.42, 2.10, -1.18);
    group.add(scaleBase);
    var dial = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.05, 18), std('#d9d2c2', 0.5, 0.15));
    dial.rotation.x = Math.PI * 0.5;
    dial.position.set(1.42, 2.20, -1.18);
    group.add(dial);
    var hookBar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.30, 0.05), iron);
    hookBar.position.set(1.42, 2.26, -1.18);
    group.add(hookBar);

    var bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.18, 0.40, 14, 1, true), std('#4b5359', 0.7, 0.3));
    bucket.position.set(-2.02, 1.51, -0.62);
    bucket.material.side = THREE.DoubleSide;
    group.add(bucket);

    var rope = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.035, 6, 18), std('#b9a67f', 0.95));
    rope.rotation.x = Math.PI * 0.5;
    rope.position.set(2.02, 1.44, -0.30);
    group.add(rope);

    /* 两个木箱，堆在台子边上 */
    for (var c = 0; c < 2; c++) {
      var crate = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.38, 0.52), woodMid);
      crate.position.set(-2.35 + c * 0.05, 1.4 + c * 0.39, 0.72 - c * 0.02);
      crate.rotation.y = c * 0.22;
      crate.castShadow = crate.receiveShadow = true;
      group.add(crate);
    }

    /* 招牌 "鱼市"：正对岸边，远处也能认出来 */
    var signPost = new THREE.Mesh(new THREE.BoxGeometry(0.10, 1.35, 0.10), woodDark);
    signPost.position.set(2.98, 1.3 + 1.4, 0.95);
    group.add(signPost);
    var signBoard = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.48, 0.06), woodDark);
    signBoard.position.set(2.98, 3.02, 0.95);
    signBoard.rotation.y = -0.55;
    group.add(signBoard);
    var sign = textPlane(['鱼市'], 512, 160, '#f0d49a', '#241a10');
    /* textPlane 的几何是 (w/h, 1)，这里按目标宽度反算，不然字会飘到牌子外面 */
    sign.scale.set(1.42 / (512 / 160), 0.40, 1);
    sign.position.set(2.98 + Math.sin(-0.55) * 0.06, 3.02, 0.95 + Math.cos(-0.55) * 0.06);
    sign.rotation.y = -0.55;
    group.add(sign);
    /* 背面也贴一张，免得从侧后走过去只看见一块黑板 */
    var signBackPlane = sign.clone();
    signBackPlane.rotation.y = -0.55 + Math.PI;
    signBackPlane.position.set(
      2.98 - Math.sin(-0.55) * 0.06, 3.02, 0.95 - Math.cos(-0.55) * 0.06);
    group.add(signBackPlane);

    /* 从岸边伸过来的跳板，让摊位看起来"能走上去"（本地 +z 是摊位正前方，转 180° 后就是岸边） */
    var plank = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.12, 2.6), deckMat);
    plank.position.set(0, 1.32, 2.3);
    plank.castShadow = plank.receiveShadow = true;
    group.add(plank);
    for (var pp = 0; pp < 2; pp++) {
      var leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.4, 7), woodDark);
      leg.position.set(-0.5 + pp * 1.0, 0.12, 3.3);
      group.add(leg);
    }

    /* 上岸坡道：台面 1.30 高，岸上沙面才 0.6 上下，中间原来什么都没有，
       板子就那么悬着。跳板在局部 +z，转 180° 后正对岸边，坡道就接着跳板往外铺 */
    var rampStart = 3.50;                                   // 跳板末端（局部 +z）
    var rampLenS = 2.6;
    var landWorldZ = bz - (rampStart + rampLenS);            // 旋转 180° 后局部 +z 指向世界 -z
    /* 沙滩是起伏的，沿线取最高点当落点，坡道才不会从沙里穿过去 */
    var hMaxS = 0;
    for (var hz = 0; hz <= 1.001; hz += 0.2) {
      hMaxS = Math.max(hMaxS, U.heightAt(region, bx, bz - (rampStart + rampLenS * hz)));
    }
    var yEndS = Math.min(1.10, Math.max(0.24, hMaxS + 0.16));
    var rampS = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.13, rampLenS), deckMat);
    rampS.position.set(0, (1.26 + yEndS) / 2, rampStart + rampLenS / 2);
    rampS.rotation.x = Math.atan2(1.26 - yEndS, rampLenS);
    rampS.castShadow = rampS.receiveShadow = true;
    group.add(rampS);
    for (var rs = 0; rs < 2; rs++) {
      var kerbS = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.17, rampLenS), woodDark);
      kerbS.position.set(rs ? 0.62 : -0.62, (1.26 + yEndS) / 2 + 0.09, rampStart + rampLenS / 2);
      kerbS.rotation.x = rampS.rotation.x;
      group.add(kerbS);
    }
    /* 末端两根立腿落地，坡道就不会空悬 */
    [-0.58, 0.58].forEach(function (lx) {
      var rleg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.4, 7), woodDark);
      rleg.position.set(lx, yEndS - 0.62, rampStart + rampLenS - 0.14);
      group.add(rleg);
    });
    var apronS = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.10, 1.6), deckMat);
    apronS.position.set(0, yEndS - 0.06, rampStart + rampLenS + 0.66);
    apronS.receiveShadow = true;
    group.add(apronS);

    /* 站位与视点（世界坐标：摊位中心在 bz，柜台被转到 +z 那一侧之后，
       正好在玩家的正前方，所以视点定在 bz-3.3 的位置往里看） */
    front.set(bx, 1.36, bz - 3.2);
    viewPos.set(bx - 0.05, 2.68, bz - 4.35);
    lookAt.set(bx + 0.20, 2.18, bz + 0.95);

    return group;
  };

  S.near = function () {
    if (!group || !WF.world || !WF.world.camera) return 999;
    var c = WF.world.camera.position;
    var dx = c.x - front.x, dz = c.z - front.z;
    return Math.sqrt(dx * dx + dz * dz);
  };

  S.here = function () { return S.near() < NEAR; };

  /* ---------------- 进摊：把视角推到柜台前 ---------------- */
  var tw = null;

  function quatLook(from, to) {
    var m = new THREE.Matrix4();
    m.lookAt(from, to, new THREE.Vector3(0, 1, 0));
    return new THREE.Quaternion().setFromRotationMatrix(m);
  }

  function rigTo(pos, target, dur) {
    var cam = WF.world.camera;
    tw = {
      t: 0, dur: Math.max(0.08, dur || 0.55),
      p0: cam.position.clone(), p1: pos.clone(),
      q0: cam.quaternion.clone(), q1: quatLook(pos, target)
    };
  }

  S.enterView = function () {
    if (!group || S.active) return;
    var cam = WF.world.camera;
    saved = {
      pos: cam.position.clone(),
      quat: cam.quaternion.clone(),
      free: WF.world.freeCam
    };
    WF.world.freeCam = true;
    document.body.classList.add('at-stall');
    S.active = true;
    /* 站在柜台前卖鱼时把竿收起来，不然一根竿横穿整个摊位 */
    if (WF.world.rodGroup && WF.world.rodGroup.visible) {
      S.rodWas = true;
      WF.world.rodGroup.visible = false;
    }
    rigTo(viewPos, lookAt, 0.62);
  };

  S.exitView = function () {
    /* 只要还存着进摊前的位姿就退回来，别因为 active 被别处改过就卡在柜台前 */
    if (!S.active && !saved) return;
    S.active = false;
    document.body.classList.remove('at-stall');
    if (S.rodWas && WF.world.rodGroup) { WF.world.rodGroup.visible = true; S.rodWas = false; }
    if (!saved) { WF.world.freeCam = false; return; }
    var cam = WF.world.camera;
    var dir = new THREE.Vector3(0, 0, -1).applyQuaternion(saved.quat);
    var tgt = saved.pos.clone().add(dir.multiplyScalar(10));
    rigTo(saved.pos, tgt, 0.5);
    tw.freeAfter = saved.free;
    tw.restore = true;
    saved = null;
  };

  /* 远处按 F：告诉玩家摊在哪 */
  S.hintFar = function () {
    if (!group) return;
    var d = S.near();
    WF.ui.toast('鱼市在' + (d > 40 ? '岸边摊位上，往回走一段' : '右手边那个条纹棚子，走近了再卖') + '（剩 ' + Math.round(d) + ' m）', 2600);
  };

  S.update = function (dt) {
    t += dt;
    /* 相机推进/退回：一次平滑过渡，别硬切 */
    if (tw) {
      tw.t += dt;
      var k = Math.min(1, tw.t / tw.dur);
      k = k * k * (3 - 2 * k);
      var cam = WF.world.camera;
      cam.position.lerpVectors(tw.p0, tw.p1, k);
      cam.quaternion.copy(tw.q0).slerp(tw.q1, k);
      if (k >= 1) {
        if (tw.restore) WF.world.freeCam = tw.freeAfter;
        tw = null;
      }
    }
    for (var i = 0; i < bulbs.length; i++) {
      var b = bulbs[i];
      var f = 1 + Math.sin(t * 3.1 + i * 2.1) * 0.05 + Math.sin(t * 7.3 + i) * 0.03;
      b.material.emissiveIntensity = 2.4 * f;
      if (glowLights[i]) glowLights[i].intensity = 3.4 * f;
    }
    if (signMesh && S.active) {
      /* 进摊时黑板轻微反光，别像贴纸 */
      signMesh.material.emissiveIntensity = 0.22 + Math.sin(t * 1.3) * 0.03;
    }
  };

  /* ---------------- 提示条 ---------------- */
  S.syncHint = function () {
    var h = document.getElementById('stallHint');
    if (!h) return;
    var show = !!group && WF.world && WF.world.region && !S.active && !(WF.market && WF.market.active) &&
      !(WF.shop && WF.shop.active) && !(WF.handhold && WF.handhold.active) && S.here();
    h.classList.toggle('show', show);
    document.body.classList.toggle('near-stall', !!show);
  };

  S._group = function () { return group; };
  S._front = function () { return front; };
})();
