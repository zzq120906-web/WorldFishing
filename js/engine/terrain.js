/* ============================================================
   地形与场景道具（程序化生成，按区域风格）
   ============================================================ */
(function () {
  var U = WF.util;

  function lerpColor(c1, c2, t) { return c1.clone().lerp(c2, t); }

  /* 程序化地表细节纹理（沙砾 / 岩石颗粒），以世界坐标平铺 */
  function makeGroundTex() {
    var S = 256;
    var data = new Uint8Array(S * S * 4);
    for (var y = 0; y < S; y++) {
      for (var x = 0; x < S; x++) {
        var i = (y * S + x) * 4;
        var n = U.fbm(x / S * 7, y / S * 7, 4) * 0.55 + U.fbm(x / S * 26, y / S * 26, 3) * 0.45;
        var v = 190 + (n - 0.5) * 130;
        data[i] = data[i + 1] = data[i + 2] = Math.max(60, Math.min(255, v));
        data[i + 3] = 255;
      }
    }
    var tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(320, 320);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  /* ---------- 地形网格 ---------- */
  WF.buildTerrain = function (region) {
    var N = 384, HALF = 420, POWER = 2.0;
    var count = (N + 1) * (N + 1);
    var pos = new Float32Array(count * 3);
    var col = new Float32Array(count * 3);
    var uvs = new Float32Array(count * 2);
    var idx = [];
    var map = function (u) {
      var s = u < 0 ? -1 : 1;
      return s * Math.pow(Math.abs(u), POWER) * HALF;
    };

    var g = region.env.ground;
    var cSand = new THREE.Color(g.sand);
    var cWet = new THREE.Color(g.wet);
    var cRock = new THREE.Color(g.rock);
    var cVeg = new THREE.Color(g.veg);
    var cDeep = new THREE.Color(g.rock).multiplyScalar(0.55);

    var k = 0;
    for (var j = 0; j <= N; j++) {
      var v = (j / N) * 2 - 1;
      for (var i = 0; i <= N; i++) {
        var u = (i / N) * 2 - 1;
        var x = map(u), z = map(v);
        var y = U.heightAt(region, x, z);
        pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
        uvs[k * 2] = x / HALF * 0.5 + 0.5; uvs[k * 2 + 1] = z / HALF * 0.5 + 0.5;
        k++;
      }
    }
    for (var jj = 0; jj < N; jj++) {
      for (var ii = 0; ii < N; ii++) {
        var a = jj * (N + 1) + ii, b = a + 1, c = a + N + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();

    var nrm = geo.attributes.normal.array;
    var tmp = new THREE.Color();
    for (var p = 0; p < count; p++) {
      var y = pos[p * 3 + 1], nx = nrm[p * 3], ny = nrm[p * 3 + 1];
      var slope = 1 - ny;
      var x = pos[p * 3], z = pos[p * 3 + 2];
      var n = U.fbm(x * 0.05, z * 0.05, 3);
      var n2 = U.fbm(x * 0.31, z * 0.31, 2);

      /* 连续色带：深水岩 → 湿沙 → 干沙 → 植被 → 岩/雪。
         这里刻意不用 if/else 硬分支 —— 硬分支会在 y=-0.35 处留下一条等高线，
         水变透明以后就在水面下显出一道硬边色块（看着像"水上的方块"）。 */
      var tWet = U.smoothstep(-3.4, -0.10, y);
      var tSand = U.smoothstep(-0.85, 1.70, y);
      var tVeg = U.clamp((y - 1.4) / 7 + (n - 0.5) * 1.4, 0, 1) * (1 - slope * 0.9);

      tmp.copy(cDeep);
      tmp.lerp(cWet, tWet);
      tmp.lerp(cRock, U.clamp(slope * 0.85, 0, 1) * (1 - tWet * 0.45));
      tmp.lerp(cSand, tSand * 0.96);
      tmp.lerp(cVeg, tVeg);
      tmp.lerp(cRock, U.clamp(slope * 2.1 - 0.25, 0, 1));
      if (g.veg === '#dfe8ee') tmp.lerp(new THREE.Color('#eef4f8'), U.clamp((y - 6) / 10, 0, 0.85));
      if (y > 22) tmp.lerp(new THREE.Color('#e8eef2'), U.clamp((y - 22) / 14, 0, 0.8));
      var shade = 0.95 + n2 * 0.10;
      tmp.multiplyScalar(shade);
      col[p * 3] = tmp.r; col[p * 3 + 1] = tmp.g; col[p * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));

    var mat = new THREE.MeshStandardMaterial({
      vertexColors: true, map: makeGroundTex(), roughness: 0.95, metalness: 0.02,
      side: THREE.DoubleSide, dithering: true
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.name = 'terrain';
    return mesh;
  };

  /* ---------- 岩石 ---------- */
  function makeRock(rnd, size, color, roughness) {
    var geo = new THREE.IcosahedronGeometry(1, 3);
    var pa = geo.attributes.position;
    var v = new THREE.Vector3();
    var sx = 0.85 + rnd() * 0.5, sy = 0.55 + rnd() * 0.45, sz = 0.85 + rnd() * 0.5;
    for (var i = 0; i < pa.count; i++) {
      v.fromBufferAttribute(pa, i);
      var d = 1 + (U.noise2(v.x * 2.4 + 3.1, v.z * 2.4 + 7.7) - 0.5) * 0.42
                + (U.noise2(v.x * 6.1 + 1.3, v.y * 6.1 + 5.2) - 0.5) * 0.16;
      v.multiplyScalar(d);
      v.x *= sx; v.y *= sy; v.z *= sz;
      pa.setXYZ(i, v.x, v.y, v.z);
    }
    var smooth = U.weld(geo);
    geo.dispose();
    var mat = new THREE.MeshStandardMaterial({ color: color, roughness: roughness, metalness: 0.03 });
    var m = new THREE.Mesh(smooth, mat);
    m.scale.setScalar(size);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }

  /* ---------- 树 ---------- */
  function makeTree(rnd, style, colors) {
    var g = new THREE.Group();
    var h = 4 + rnd() * 5;
    var trunkH = style === 'palm' ? h * 1.15 : h * 0.62;
    var trunkGeo = new THREE.CylinderGeometry(0.10 + rnd() * 0.06, 0.20 + rnd() * 0.10, trunkH, 7, 1);
    var trunkMat = new THREE.MeshStandardMaterial({ color: '#3a3128', roughness: 0.95 });
    var trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = trunkH / 2;
    trunk.castShadow = true;
    if (style === 'palm') {
      trunk.rotation.z = (rnd() - 0.5) * 0.35;
    }
    g.add(trunk);

    if (style === 'acacia') {
      var g2 = new THREE.SphereGeometry(1, 8, 6);
      var mm = new THREE.MeshStandardMaterial({ color: colors.veg, roughness: 0.9 });
      for (var i = 0; i < 3; i++) {
        var s = new THREE.Mesh(g2, mm);
        s.scale.set(2.6 + rnd() * 1.4, 0.55 + rnd() * 0.3, 2.6 + rnd() * 1.4);
        s.position.set((rnd() - 0.5) * 2.2, trunkH + 0.5 + rnd() * 0.5, (rnd() - 0.5) * 2.2);
        s.castShadow = true; s.receiveShadow = true;
        g.add(s);
      }
    } else if (style === 'palm') {
      var leafMat = new THREE.MeshStandardMaterial({ color: colors.veg, roughness: 0.8, side: THREE.DoubleSide });
      for (var f = 0; f < 8; f++) {
        var pl = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 3.4, 1, 4), leafMat);
        pl.position.y = trunkH;
        pl.rotation.y = (f / 8) * Math.PI * 2 + rnd() * 0.3;
        pl.rotation.x = -0.95 - rnd() * 0.5;
        pl.position.x += Math.sin(f) * 0.7;
        pl.castShadow = true;
        g.add(pl);
      }
    } else {
      var crownMat = new THREE.MeshStandardMaterial({ color: colors.veg, roughness: 0.88 });
      var n = style === 'pine' ? 3 : 5;
      for (var c = 0; c < n; c++) {
        var sph = new THREE.Mesh(new THREE.SphereGeometry(1, 9, 7), crownMat);
        var t = c / n;
        sph.scale.set(
          (1.7 - t * 0.5) * (0.8 + rnd() * 0.5),
          (1.5 - t * 0.35) * (0.75 + rnd() * 0.5),
          (1.7 - t * 0.5) * (0.8 + rnd() * 0.5)
        );
        sph.position.set((rnd() - 0.5) * 1.6, trunkH + 0.4 + t * (style === 'pine' ? 3.4 : 2.0), (rnd() - 0.5) * 1.6);
        sph.castShadow = true; sph.receiveShadow = true;
        g.add(sph);
      }
    }
    return g;
  }

  /* ---------- 芦苇 ---------- */
  function makeReeds(rnd, color) {
    var g = new THREE.Group();
    var mat = new THREE.MeshStandardMaterial({ color: color, roughness: 0.85, side: THREE.DoubleSide });
    var n = 9 + Math.floor(rnd() * 8);
    for (var i = 0; i < n; i++) {
      var hh = 0.55 + rnd() * 0.85;
      var blade = new THREE.Mesh(new THREE.ConeGeometry(0.028, hh, 3, 1), mat);
      blade.position.set((rnd() - 0.5) * 2.1, hh / 2, (rnd() - 0.5) * 2.1);
      blade.rotation.z = (rnd() - 0.5) * 0.35;
      blade.rotation.x = (rnd() - 0.5) * 0.35;
      blade.castShadow = true;
      g.add(blade);
    }
    return g;
  }

  /* ---------- 珊瑚 ---------- */
  function makeCoral(rnd, color) {
    var g = new THREE.Group();
    var mat = new THREE.MeshStandardMaterial({ color: color, roughness: 0.72, metalness: 0.0 });
    var n = 3 + Math.floor(rnd() * 4);
    for (var i = 0; i < n; i++) {
      var geo = new THREE.IcosahedronGeometry(0.5 + rnd() * 0.55, 2);
      var pa = geo.attributes.position, v = new THREE.Vector3();
      for (var k = 0; k < pa.count; k++) {
        v.fromBufferAttribute(pa, k);
        v.multiplyScalar(1 + (U.noise2(v.x * 5 + i, v.z * 5) - 0.5) * 0.7);
        pa.setXYZ(k, v.x, v.y, v.z);
      }
      var coralGeo = U.weld(geo);
      geo.dispose();
      var m = new THREE.Mesh(coralGeo, mat);
      m.position.set((rnd() - 0.5) * 2.4, rnd() * 0.5, (rnd() - 0.5) * 2.4);
      m.castShadow = true; m.receiveShadow = true;
      g.add(m);
    }
    return g;
  }

  /* ---------- 冰块 ---------- */
  function makeIce(rnd) {
    var geo = new THREE.IcosahedronGeometry(1, 2);
    var pa = geo.attributes.position, v = new THREE.Vector3();
    for (var k = 0; k < pa.count; k++) {
      v.fromBufferAttribute(pa, k);
      v.multiplyScalar(1 + (U.noise2(v.x * 3.1 + 2, v.z * 3.1 + 6) - 0.5) * 0.38);
      if (v.y < -0.1) v.y = -0.1 + (v.y + 0.1) * 0.35;  /* 水下部分压扁，像浮冰 */
      pa.setXYZ(k, v.x, v.y, v.z);
    }
    var smoothIce = U.weld(geo);
    geo.dispose();
    var mat = new THREE.MeshStandardMaterial({
      color: '#e8f6fb', roughness: 0.16, metalness: 0.0, transparent: true, opacity: 0.94,
      envMapIntensity: 1.5
    });
    var m = new THREE.Mesh(smoothIce, mat);
    m.scale.set(0.9 + rnd() * 1.4, 0.55 + rnd() * 0.95, 0.9 + rnd() * 1.4);
    m.rotation.y = rnd() * 6.28;
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }

  /* ---------- 岸边小物：系船桩 / 木箱 / 晾网架 / 海鸥 ----------
     岸上空荡荡是这类场景最明显的"半成品感"，一堆小东西就能把尺度撑起来 */
  function makeBollard(rnd, woodC, ropeC) {
    var g = new THREE.Group();
    var mat = new THREE.MeshStandardMaterial({ color: woodC, roughness: 0.86 });
    var post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 1.05, 9), mat);
    post.position.y = 0.52; post.castShadow = true; post.receiveShadow = true;
    g.add(post);
    var cap = new THREE.Mesh(new THREE.SphereGeometry(0.135, 9, 7), mat);
    cap.position.y = 1.06; cap.castShadow = true;
    g.add(cap);
    var ropeMat = new THREE.MeshStandardMaterial({ color: ropeC, roughness: 0.95 });
    var turns = 2 + Math.floor(rnd() * 2);
    for (var i = 0; i < turns; i++) {
      var ring = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.024, 6, 14), ropeMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.72 + i * 0.075;
      g.add(ring);
    }
    return g;
  }

  function makeCrate(rnd, woodC) {
    var g = new THREE.Group();
    var mat = new THREE.MeshStandardMaterial({ color: woodC, roughness: 0.9 });
    var w = 0.46 + rnd() * 0.26, h = 0.34 + rnd() * 0.22, d = 0.46 + rnd() * 0.26;
    var box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    box.position.y = h / 2;
    box.castShadow = box.receiveShadow = true;
    g.add(box);
    var slat = new THREE.MeshStandardMaterial({ color: woodC, roughness: 0.75, metalness: 0.1 });
    for (var i = 0; i < 2; i++) {
      var band = new THREE.Mesh(new THREE.BoxGeometry(w * 1.02, 0.035, d * 1.02), slat);
      band.position.y = h * (0.28 + i * 0.44);
      g.add(band);
    }
    /* 有时候上面还压一个更小的 */
    if (rnd() > 0.55) {
      var s2 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.6, h * 0.55, d * 0.6), mat);
      s2.position.set(0.07, h + h * 0.28, -0.05);
      s2.rotation.y = rnd() * 0.6;
      s2.castShadow = true;
      g.add(s2);
    }
    return g;
  }

  function makeNetRack(rnd, woodC, netC) {
    var g = new THREE.Group();
    var mat = new THREE.MeshStandardMaterial({ color: woodC, roughness: 0.88 });
    var h = 1.7 + rnd() * 0.5;
    for (var i = 0; i < 2; i++) {
      var post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, h, 7), mat);
      post.position.set(i ? 0.95 : -0.95, h / 2, 0);
      post.castShadow = true;
      g.add(post);
    }
    var top = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.0, 6), mat);
    top.rotation.z = Math.PI / 2;
    top.position.y = h - 0.05;
    g.add(top);
    /* 网面 */
    var net = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, h * 0.72, 6, 5),
      new THREE.MeshStandardMaterial({ color: netC, roughness: 0.92, transparent: true, opacity: 0.72, side: THREE.DoubleSide, wireframe: true })
    );
    net.position.y = h * 0.56;
    g.add(net);
    return g;
  }

  function makeGull(rnd, bodyC, wingC) {
    var g = new THREE.Group();
    var body = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: bodyC, roughness: 0.62 }));
    body.scale.set(0.17, 0.145, 0.33);
    body.position.y = 0.34;
    body.castShadow = true;
    g.add(body);
    var head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 9, 7), body.material);
    head.position.set(0, 0.44, 0.22);
    g.add(head);
    var beak = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.16, 6), new THREE.MeshStandardMaterial({ color: '#e0a83c', roughness: 0.5 }));
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.435, 0.36);
    g.add(beak);
    var wingMat = new THREE.MeshStandardMaterial({ color: wingC, roughness: 0.7, side: THREE.DoubleSide });
    for (var i = 0; i < 2; i++) {
      var w = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.2, 3, 1), wingMat);
      w.position.set(i ? -0.24 : 0.24, 0.38, 0.02);
      w.rotation.set(-0.15, i ? -0.5 : 0.5, i ? -0.35 : 0.35);
      w.castShadow = true;
      g.add(w);
    }
    var tail = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.22), wingMat);
    tail.rotation.x = -Math.PI / 2;
    tail.position.set(0, 0.35, -0.32);
    g.add(tail);
    for (var l = 0; l < 2; l++) {
      var leg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 5), new THREE.MeshStandardMaterial({ color: '#d8935a', roughness: 0.6 }));
      leg.position.set(l ? -0.05 : 0.05, 0.15, 0.03);
      g.add(leg);
    }
    return g;
  }

  /* ---------- 道具布置 ---------- */
  WF.buildProps = function (region) {
    var g = new THREE.Group();
    g.name = 'props';
    var rnd = U.rng(U.terrainParams(region).seed ^ 0x9e3779b9);
    var env = region.env, kind = env.props;
    var sand = new THREE.Color(env.ground.sand);
    var rockC = new THREE.Color(env.ground.rock);
    var veg = new THREE.Color(env.ground.veg);

    /* 玩家脚下留出空地，避免道具糊在镜头上 */
    var spot0 = region.spots[0];
    var pz0 = U.shoreZ(region, spot0.x) - 4.6;
    function nearPlayer(x, z, r) {
      var dx = x - spot0.x, dz = z - pz0;
      return dx * dx + dz * dz < (r || 4.2) * (r || 4.2);
    }

    function place(obj, x, z, yOff) {
      if (nearPlayer(x, z, 3.6)) return null;
      var y = U.heightAt(region, x, z);
      obj.position.set(x, y + (yOff || 0), z);
      obj.rotation.y = rnd() * 6.28;
      g.add(obj);
      return obj;
    }

    /* 岸边与水中岩石 */
    var rockCount = kind === 'cliff' ? 34 : kind === 'rocky' ? 30 : kind === 'fjord' ? 26 : 16;
    for (var i = 0; i < rockCount; i++) {
      var x = (rnd() - 0.5) * 190;
      var shore = U.shoreZ(region, x);
      var z = shore + (rnd() - 0.42) * 34;
      var y = U.heightAt(region, x, z);
      if (y < -3.2) continue;
      var rr = makeRock(rnd, 0.8 + rnd() * 2.8, rockC.clone().multiplyScalar(0.75 + rnd() * 0.5), 0.9);
      place(rr, x, z, -0.6);
    }

    /* 植被 */
    var treeStyle = { jungle: 'broad', savanna: 'acacia', fjord: 'pine', glacier: 'pine', cliff: 'pine', rocky: 'broad', coral: 'palm' }[kind];
    var treeCount = { jungle: 34, savanna: 12, fjord: 16, glacier: 10, cliff: 5, rocky: 8, coral: 6 }[kind] || 0;
    for (var t = 0; t < treeCount; t++) {
      var tx = (rnd() - 0.5) * 210;
      var ts = U.shoreZ(region, tx);
      var tz = ts - 6 - rnd() * 60;   // 陆地一侧
      var ty = U.heightAt(region, tx, tz);
      if (ty < 1.0) continue;
      var tr = makeTree(rnd, treeStyle, { veg: veg });
      tr.position.set(tx, ty, tz);
      tr.rotation.y = rnd() * 6.28;
      tr.scale.setScalar(0.8 + rnd() * 0.7);
      g.add(tr);
    }

    /* 芦苇 / 水草 */
    if (kind === 'savanna' || kind === 'jungle' || region.id === 'amazon') {
      for (var r = 0; r < 40; r++) {
        var rx = (rnd() - 0.5) * 150;
        var rs = U.shoreZ(region, rx);
        var rz = rs + (rnd() - 0.55) * 12;
        var ry = U.heightAt(region, rx, rz);
        if (ry < -0.25 || ry > 2.4) continue;
        place(makeReeds(rnd, veg.clone().lerp(sand, 0.35)), rx, rz, 0);
      }
    }

    /* 珊瑚 */
    if (kind === 'coral') {
      var coralCols = ['#e0785f', '#d95f8a', '#c98ad8', '#e0a95a', '#5fb0c8', '#c8d45a'];
      for (var c = 0; c < 42; c++) {
        var cx = (rnd() - 0.5) * 130;
        var cs = U.shoreZ(region, cx);
        var cz = cs + 6 + rnd() * 40;
        var cy = U.heightAt(region, cx, cz);
        if (cy > -2.6 || cy < -9) continue;
        var co = makeCoral(rnd, coralCols[Math.floor(rnd() * coralCols.length)]);
        co.position.set(cx, cy + 0.55, cz);
        co.rotation.y = rnd() * 6.28;
        co.scale.setScalar(0.55 + rnd() * 1.0);
        g.add(co);
      }
    }

    /* 浮冰 */
    if (kind === 'glacier') {
      for (var ic = 0; ic < 22; ic++) {
        var ix = (rnd() - 0.5) * 120;
        var is = U.shoreZ(region, ix);
        var iz = is + rnd() * 30;
        var iy = U.heightAt(region, ix, iz);
        if (iy < -5) continue;
        var im = makeIce(rnd);
        im.position.set(ix, Math.max(iy, -0.1) + 0.1, iz);
        im.rotation.y = rnd() * 6.28;
        g.add(im);
      }
    }

    /* 断崖巨岩 */
    if (kind === 'cliff') {
      for (var b = 0; b < 14; b++) {
        var bx = (rnd() - 0.5) * 70;
        var bs = U.shoreZ(region, bx);
        var bz = bs - 3 - rnd() * 18;
        var by = U.heightAt(region, bx, bz);
        if (by < 0) continue;
        var bm = makeRock(rnd, 3.5 + rnd() * 5, rockC.clone().multiplyScalar(0.6 + rnd() * 0.4), 0.95);
        bm.position.set(bx, by + 1.2, bz);
        bm.rotation.set(0, rnd() * 6.28, rnd() * 0.4 - 0.2);
        g.add(bm);
      }
    }

    /* ---- 岸边小物：把"空沙滩"填出人活动的痕迹 ---- */
    var woodProp = env.ground.rock ? new THREE.Color(env.ground.rock).lerp(new THREE.Color('#6b5236'), 0.55).getStyle() : '#6b5236';
    var ropeC = new THREE.Color(env.ground.sand).lerp(new THREE.Color('#c9b18a'), 0.5).getStyle();
    var netC = new THREE.Color(env.ground.veg || '#5a6b4a').lerp(new THREE.Color('#8a9482'), 0.45).getStyle();

    /* 玩家出生点周围 8m 保持空旷：随机撒的木头柱子一旦落在出生点正前方，
       就会变成一根贴脸的挡视线大柱（第一人称最难受的那种） */
    var spawnZ2 = U.shoreZ(region, 0) - 4.6;
    function nearSpawn(x, z) {
      var dx = x, dz = z - spawnZ2;
      return dx * dx + dz * dz < 64;
    }

    var bollards = 10;
    for (var bo = 0; bo < bollards; bo++) {
      var bx2 = (rnd() - 0.5) * 150;
      var bs2 = U.shoreZ(region, bx2);
      /* 系船桩贴着水线站，别散到沙滩中间 —— 散开了就会在商店门口、钓位前面
         戳出一根挡视线的柱子 */
      var bz2 = bs2 - 0.25 - rnd() * 1.15;
      var by2 = U.heightAt(region, bx2, bz2);
      if (by2 < 0.05) continue;
      if (Math.abs(bx2) < 5.5) continue;           // 别正对出生点戳一根
      place(makeBollard(rnd, woodProp, ropeC), bx2, bz2, -0.05);
    }

    for (var cr = 0; cr < 16; cr++) {
      var cx2 = (rnd() - 0.5) * 150;
      var cs2 = U.shoreZ(region, cx2);
      var cz2 = cs2 - 1.6 - rnd() * 12;
      var cy2 = U.heightAt(region, cx2, cz2);
      if (cy2 < 0.08) continue;
      if (nearSpawn(cx2, cz2)) continue;
      place(makeCrate(rnd, woodProp), cx2, cz2, 0);
    }

    for (var nr = 0; nr < 5; nr++) {
      var nx2 = (rnd() - 0.5) * 120;
      var ns2 = U.shoreZ(region, nx2);
      var nz2 = ns2 - 5 - rnd() * 10;
      var ny2 = U.heightAt(region, nx2, nz2);
      if (ny2 < 0.3) continue;
      if (nearSpawn(nx2, nz2)) continue;
      place(makeNetRack(rnd, woodProp, netC), nx2, nz2, 0);
    }

    /* 海鸥：停在岸头、箱子上，几只是活的（会摆头） */
    var gullList = [];
    for (var gu = 0; gu < 7; gu++) {
      var gx = (rnd() - 0.5) * 120;
      var gs = U.shoreZ(region, gx);
      var gz = gs - 1.0 - rnd() * 6;
      var gy = U.heightAt(region, gx, gz);
      if (gy < 0.05) continue;
      var gull = makeGull(rnd, '#eceae4', '#b9c0c6');
      var pl2 = place(gull, gx, gz, 0.02);
      if (pl2) {
        pl2.userData.gullPhase = rnd() * 6.28;
        gullList.push(pl2);
      }
    }

    g.userData.gulls = gullList;
    return g;
  };

  /* ---------- 远处岛礁 / 海蚀柱（提供地平线层次与水面反射主体） ---------- */
  WF.buildDistant = function (region) {
    var g = new THREE.Group();
    g.name = 'distant';
    var rnd = U.rng((U.terrainParams(region).seed ^ 0x5bd1e995) >>> 0);
    var origin = region.spots[0];
    var z0 = U.shoreZ(region, origin.x);
    var kind = region.env.props;
    var sand = new THREE.Color(region.env.ground.sand);
    var rock = new THREE.Color(region.env.ground.rock);
    var veg = new THREE.Color(region.env.ground.veg);

    function makeIsland(rad, hgt, craggy) {
      var geo = new THREE.SphereGeometry(1, 56, 34);
      var pa = geo.attributes.position;
      var v = new THREE.Vector3();
      var col = [];
      for (var i = 0; i < pa.count; i++) {
        v.fromBufferAttribute(pa, i);
        var n = U.noise2(v.x * 3.1 + 4, v.z * 3.1 + 9) * 0.5 + U.noise2(v.x * 7.3, v.z * 7.3) * 0.28;
        var k = 1 + (n - 0.35) * craggy;
        v.multiplyScalar(k);
        v.x *= rad; v.z *= rad; v.y *= hgt;
        /* 顶部收窄，像岛不是球 */
        var shrink = 1 - Math.max(0, v.y / (hgt * 1.1)) * 0.35;
        v.x *= shrink; v.z *= shrink;
        pa.setXYZ(i, v.x, v.y, v.z);
        var t = U.clamp((v.y / hgt) * 0.9 + 0.15, 0, 1);
        var c = rock.clone().lerp(veg, U.clamp(t * 1.25 - 0.15, 0, 1));
        if (t > 0.78) c.lerp(sand.clone().multiplyScalar(0.9), 0.35);
        col.push(c.r, c.g, c.b);
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.computeVertexNormals();
      var mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.02 });
      return new THREE.Mesh(geo, mat);
    }

    var count = kind === 'coral' ? 4 : 3;
    for (var i = 0; i < count; i++) {
      var ang = (-0.46 + (i + 0.5) * (0.92 / count)) + (rnd() - 0.5) * 0.14;
      var dist = 165 + rnd() * 150;
      var x = origin.x + Math.sin(ang) * dist;
      var z = z0 + Math.cos(ang) * dist;
      var hgt = 8 + rnd() * 26;
      var rad = 22 + rnd() * 44;
      if (kind === 'coral') { hgt = 3 + rnd() * 5; rad = 14 + rnd() * 22; }
      var isl = makeIsland(rad, hgt, 0.55 + rnd() * 0.5);
      isl.position.set(x, -hgt * 0.42, z);
      isl.rotation.y = rnd() * 6.28;
      g.add(isl);
    }

    /* 更远的一层山脊剪影 */
    if (kind === 'fjord' || kind === 'cliff' || kind === 'rocky') {
      for (var k = 0; k < 2; k++) {
        var a2 = -0.5 + k * 0.95 + (rnd() - 0.5) * 0.2;
        var d2 = 360 + rnd() * 160;
        var ridge = makeIsland(110 + rnd() * 90, 42 + rnd() * 40, 0.75);
        ridge.position.set(origin.x + Math.sin(a2) * d2, -26, z0 + Math.cos(a2) * d2);
        ridge.rotation.y = rnd() * 6.28;
        g.add(ridge);
      }
    }

    g.matrixAutoUpdate = false;
    g.updateMatrix();
    return g;
  };
})();
