/* ============================================================
   垂钓玩法状态机：抛投 → 等待 → 鱼讯 → 搏鱼 → 收获
   ============================================================ */
(function () {
  var U = WF.util;
  var F = WF.fishing = {};

  F.state = 'idle';
  F.power = 0;
  F.castT = 0;
  F.waitT = 0;
  F.biteT = 0;
  F.progress = 0;
  F.tension = 0;
  F.snapTimer = 0;
  F.reeling = false;
  F.fish = null;
  F.size = null;
  F.burstT = 0;
  F.bursting = false;
  F.nextBurst = 0;
  F.floatPos = new THREE.Vector3();
  F.rodBend = 0;
  F.hintDelay = 0;

  var flight = null, approach = null;

  function rod() { return WF.state.rodData(); }
  function bait() { return WF.state.baitData(); }

  F.reset = function () {
    F.state = 'idle';
    F.power = 0; F.progress = 0; F.tension = 0; F.snapTimer = 0;
    F.reeling = false; F.fish = null; F.size = null;
    F.rodBend = 0;
    F.approachSpawned = false;
    F.cruiseT = 0;
    F.struggleAng = 0;
    F.struggleT = 0;
    approach = null;
    flight = null;
    if (WF.world) {
      WF.world.setFloatVisible(false);
      WF.world.setLineVisible(false);
      WF.world.hideFish();
      WF.world.showFindSpot(false);
      WF.world.setRodBaitVisible(true);
      WF.world.rodBend = 0;
    }
    WF.audio.stopReel();
    if (WF.ui && WF.ui.fishing) WF.ui.fishing.idle();
  };

  /* ---------------- 取消这次钓鱼 ---------------- */
  F.canCancel = function () {
    return F.state === 'charging' || F.state === 'flying' || F.state === 'waiting' ||
      F.state === 'bite' || F.state === 'hooked';
  };
  F.cancel = function () {
    if (!F.canCancel()) return false;
    var was = F.state;
    /* 饵料在出手那一刻就已经扣掉了。收竿时只有一半概率能把它从钩上摘下来，
       另一半其实已经泡散了——这样"随手一抛再取消"不再是无成本的。 */
    var baitBack = false;
    if (was !== 'charging' && WF.state && WF.state.returnBait && Math.random() < 0.5) {
      baitBack = !!WF.state.returnBait();
    }
    F.reset();
    WF.audio.stopReel();
    if (was === 'hooked') WF.ui.toast('剪断线，放它走了', 1600);
    else if (was === 'charging') WF.ui.toast('把竿收了回来，饵还在钩上', 1500);
    else if (baitBack) WF.ui.toast('收竿 · 从钩上摘回一粒饵', 1700);
    else WF.ui.toast('收竿 · 这粒饵泡散了', 1500);
    return true;
  };

  /* ---------------- 抛投 ---------------- */
  F.tryCharge = function () {
    if (F.state !== 'idle') return;
    if (WF.state.baitCount() <= 0) {
      /* 防死锁：开局只给 3 粒玉米粒，万一全空钩又买不起最便宜的饵，
         玩家会卡在"没饵→没鱼→没钱→没饵"里出不来。
         这里给一次性的岸边拾取，三粒，够再试一轮，不影响经济平衡。 */
      var d = WF.state.data;
      /* 阈值跟着玉米粒单价走：店里按 5 份一包卖，凑不出一包就还给三粒，
         凑得出就让他自己去买——别把"买饵"这件正事替玩家做了。 */
      var cornUnit = (WF.BAIT_BY_ID.corn || {}).price || 6;
      if (d.coins < cornUnit * 5) {
        d.baits.corn = (d.baits.corn || 0) + 3;
        WF.state.save();
        WF.ui.toast('饵料见底了，在岸边石缝里翻出三粒玉米', 2400);
        return;
      }
      WF.ui.toast(WF.isTouch
        ? '鱼饵用完了，去船具店补一些（走近点一下招牌）'
        : '鱼饵用完了，去船具店补一些（E）');
      return;
    }
    F.state = 'charging';
    F.power = 0;
    WF.world.setRodBaitVisible(true);
    WF.ui.fishing.charging(true);
    /* 蓄力阶段鱼饵还在手上，浮漂和线先不出现 */
    WF.world.setFloatVisible(false);
    WF.world.setLineVisible(false);
  };

  F.release = function () {
    if (F.state !== 'charging') return;
    WF.audio.resume();
    WF.ui.fishing.charging(false);

    var p = F.power;
    var r = rod();
    var dist = 6 + p * (r.cast - 6);
    var aim = WF.world.getAimPoint();
    var cam = WF.world.camera.position;
    var dx = aim.x - cam.x, dz = aim.z - cam.z;
    var d = Math.sqrt(dx * dx + dz * dz) || 1;
    var tx = cam.x + dx / d * dist;
    var tz = cam.z + dz / d * dist;

    var region = WF.world.region;
    var shore = U.shoreZ(region, tx);
    if (tz < shore + 0.6) tz = shore + 0.6;

    var tip = new THREE.Vector3();
    WF.world.setRodTip(tip);

    flight = {
      t: 0,
      dur: 0.45 + p * 0.55,
      from: tip.clone(),
      to: new THREE.Vector3(tx, 0, tz),
      peak: 1.0 + p * 3.4
    };
    F.state = 'flying';
    F.power = 0;
    F.castT = 0;
    WF.state.data.stats.casts++;
    WF.state.save();
    WF.state.useBait();
    WF.audio.castWhoosh();
    WF.world.rodBend = -0.5;
    WF.world.setRodBaitVisible(false);
    WF.world.setFloatVisible(true);
    WF.world.setLineVisible(true);
    WF.ui.fishing.cast();
  };

  /* ---------------- 选鱼 ---------------- */
  function pickFish(region) {
    /* wreck:1 的鱼养在沉船鱼舱里，钓不到，只有打捞会出 */
    var pool = (WF.FISH_BY_REGION[region.id] || WF.FISH).filter(function (f) { return !f.wreck; });
    var b = bait(), r = rod();
    var weights = [], total = 0;
    var rarityW = [100, 32, 9.5, 2.2, 0.38];
    for (var i = 0; i < pool.length; i++) {
      var fi = pool[i];
      var w = rarityW[fi.rarity];
      w *= 1 + r.rarityBoost * (0.6 + fi.rarity * 0.5);
      w *= 1 + b.bias * (0.5 + fi.rarity * 0.7);
      var match = 0;
      for (var k = 0; k < fi.tags.length; k++) {
        if (b.tags.indexOf(fi.tags[k]) >= 0) { match = 1; break; }
      }
      if (match) w *= 2.4;
      weights.push(w);
      total += w;
    }
    var pick = Math.random() * total, acc = 0;
    for (var j = 0; j < pool.length; j++) {
      acc += weights[j];
      if (pick <= acc) return pool[j];
    }
    return pool[pool.length - 1];
  }

  /* ---------------- 落水 ---------------- */
  var camOff = { x: 0, z: -1 };
  function onLand() {
    /* 相机相对钓点的方向：鱼从相反的方向（外海、深水）游过来 */
    var cp = WF.world.camera.position;
    var ddx = cp.x - F.floatPos.x, ddz = cp.z - F.floatPos.z;
    var dl = Math.sqrt(ddx * ddx + ddz * ddz) || 1;
    camOff.x = -ddx / dl; camOff.z = -ddz / dl;
    var f = WF.world.floatGroup;
    F.floatPos.copy(f.position);
    WF.world.spawnRipple(F.floatPos.x, F.floatPos.z, 1.0);
    WF.audio.splash(0.55);
    F.state = 'waiting';
    var b = bait();
    var base = 3.4 + Math.random() * 4.6;
    F.waitT = base / Math.max(0.7, b.attract);
    F.fish = pickFish(WF.world.region);
    /* 稀有鱼更谨慎，等待更久 */
    F.waitT *= 1 + F.fish.rarity * 0.22;
    F.approachSpawned = false;
    F.cruiseT = 0;
    F.struggleAng = 0;
    WF.ui.fishing.waiting(F.fish);
    WF.world.rodBend = 0;
  }

  /* ---------------- 咬钩 ---------------- */
  function startBite() {
    F.state = 'bite';
    F.biteT = Math.max(0.62, 1.05 - F.fish.rarity * 0.07);
    WF.audio.bite();
    WF.world.spawnRipple(F.floatPos.x, F.floatPos.z, 1.6);
    WF.ui.fishing.bite(F.fish);
    F.dipT = 0;
  }

  F.strike = function () {
    if (F.state !== 'bite') {
      if (F.state === 'waiting') {
        WF.ui.toast('还没咬钩，别急');
      }
      return;
    }
    F.state = 'hooked';
    F.progress = 0;
    F.tension = 0.12;
    F.snapTimer = 0;
    F.burstT = 0;
    F.bursting = false;
    F.nextBurst = 0.8 + Math.random() * 0.8;
    F.struggleAng = Math.random() * 6.283;
    F.size = WF.rollSize(F.fish, rod().rarityBoost);
    F.reelHold = false;
    WF.audio.hook();
    WF.audio.splash(0.8);
    WF.world.spawnRipple(F.floatPos.x, F.floatPos.z, 2.2);
    WF.world.showFindSpot(false);
    WF.ui.fishing.hooked(F.fish, F.size, rod());
    WF.audio.startReel(rod().reel);
    WF.audio.stopReel();
  };

  /* ---------------- 收获 / 失败 ---------------- */
  function landFish() {
    F.state = 'landed';
    WF.audio.stopReel();
    WF.audio.splash(1.0);
    WF.audio.caught(F.fish.rarity);
    WF.world.spawnRipple(F.floatPos.x, F.floatPos.z, 2.6);
    var result = WF.state.recordCatch(F.fish, F.size);
    if (result.full) WF.ui.toast('鱼护满了！去鱼市先卖一些', 2600);
    /* 鱼身上挂着沉船上的铜片/绳索是常事：偶尔能从中读出一张沉船坐标 */
    if (WF.salvage && WF.salvage.tryTicketFromCatch) WF.salvage.tryTicketFromCatch(F.fish.rarity);
    var fg = WF.world.getFish();
    WF.ui.fishing.catch_(F.fish, F.size, result, fg);
    setTimeout(function () {
      WF.world.setFloatVisible(false);
      WF.world.setLineVisible(false);
      WF.world.hideFish();
      WF.world.setRodBaitVisible(true);
      F.state = 'idle';
      WF.ui.fishing.idle();
      WF.world.rodBend = 0;
    }, 1200);
  }

  function escape(reason) {
    F.state = 'escaped';
    WF.audio.stopReel();
    if (reason === 'snap') { WF.audio.snap(); WF.state.data.stats.snaps++; }
    else { WF.audio.escape(); WF.state.data.stats.escapes++; }
    WF.state.save();
    WF.ui.fishing.escape(reason);
    setTimeout(function () {
      F.state = 'idle';
      WF.world.setFloatVisible(false);
      WF.world.setLineVisible(false);
      WF.world.hideFish();
      WF.world.setRodBaitVisible(true);
      WF.ui.fishing.idle();
      WF.world.rodBend = 0;
    }, 1400);
  }

  /* ---------------- 每帧 ---------------- */
  F.update = function (dt) {
    var world = WF.world;
    if (!world.region) return;
    var t = world.time;
    var cfg = world.region.env.water;

    if (F.state === 'charging') {
      F.power = Math.min(1, F.power + dt / 0.92);
      world.rodBend = -0.15 - F.power * 0.62;
      WF.ui.fishing.power(F.power);
      var tip = new THREE.Vector3();
      world.setRodTip(tip);
      world.setFloatPos(tip.x, tip.y - 0.35, tip.z);
      world.updateLine(0.15);
      return;
    }

    if (F.state === 'flying') {
      F.castT += dt;
      var k = Math.min(1, F.castT / flight.dur);
      var x = U.lerp(flight.from.x, flight.to.x, k);
      var z = U.lerp(flight.from.z, flight.to.z, k);
      var baseY = U.lerp(flight.from.y, 0.0, k);
      var y = baseY + Math.sin(Math.PI * k) * flight.peak;
      world.setFloatPos(x, y, z);
      world.updateLine(0.35 + Math.sin(Math.PI * k) * 0.3);
      world.rodBend = -0.5 + k * 0.45;
      if (k >= 1) onLand();
      return;
    }

    if (F.state === 'waiting') {
      F.waitT -= dt;
      var wh = U.waveH(cfg, F.floatPos.x, F.floatPos.z, t);
      world.setFloatPos(F.floatPos.x, wh + 0.02, F.floatPos.z);
      world.setFloatRad(Math.sin(t * 1.7) * 0.06);
      world.updateLine(0.12);

      /* 鱼从七八米外的深水里游过来：先是一条影子，越游越清楚，
         这样就不会出现"水里突然多出来一条鱼"的穿帮 */
      if (!F.approachSpawned && F.waitT < 3.4) {
        F.approachSpawned = true;
        var away = Math.atan2(camOff.x, camOff.z) + (Math.random() - 0.5) * 1.4;
        var far = 7.2;
        approach = {
          t: 0,
          dur: 3.0,
          from: new THREE.Vector3(
            F.floatPos.x + Math.sin(away) * far,
            -3.2,
            F.floatPos.z + Math.cos(away) * far
          ),
          to: new THREE.Vector3(F.floatPos.x, -0.45, F.floatPos.z)
        };
        world.showFish(F.fish, WF.rollSize(F.fish, 0));
        world.setFishGrow(0);
      }
      /* 水面下的光点：提示鱼在靠近，玩家不会干等 */
      if (F.approachSpawned) {
        var ap = approach ? approach.t : 1;
        world.showFindSpot(true);
        world.setFindSpot(F.floatPos.x, F.floatPos.z, 0.10 + ap * 0.25 + Math.sin(t * 5.0) * 0.06);
      }
      if (approach) {
        var fg = world.getFish();
        if (fg && approach.t < 1) {
          approach.t = Math.min(1, approach.t + dt / approach.dur);
          var k2 = approach.t * approach.t * (3 - 2 * approach.t);
          var px = U.lerp(approach.from.x, approach.to.x, k2);
          var pz = U.lerp(approach.from.z, approach.to.z, k2);
          var py = U.lerp(approach.from.y, approach.to.y, k2) + Math.sin(t * 2.2) * 0.06;
          fg.position.set(px, py, pz);
          fg.rotation.y = Math.atan2(approach.to.z - approach.from.z, -(approach.to.x - approach.from.x));
          fg.rotation.z = Math.sin(t * 2.6) * 0.08 + Math.sin(k2 * 5.0) * 0.05;
          world.setFishGrow(k2);
          WF.animateFish(fg, t, 1.15);
        } else if (fg) {
          /* 到位之后绕着钩饵巡游，别像模型一样钉在水底 */
          F.cruiseT = (F.cruiseT || 0) + dt;
          var a = F.cruiseT * 0.62;
          var rx2 = 1.05, rz2 = 0.68;
          var cxp = F.floatPos.x + Math.cos(a) * rx2, czp = F.floatPos.z + Math.sin(a) * rz2;
          var cyp = -0.52 + Math.sin(a * 1.7) * 0.13 + Math.sin(t * 1.9) * 0.04;
          /* 浅滩上巡游同样会被海床吃掉，抬到海床之上 */
          try {
            var cb2 = U.heightAt(WF.world.region, cxp, czp);
            if (cyp < cb2 + 0.30) cyp = cb2 + 0.30;
          } catch (e) { }
          fg.position.set(cxp, cyp, czp);
          fg.rotation.y = Math.atan2(Math.cos(a) * rz2, Math.sin(a) * rx2);
          WF.animateFish(fg, t, 1.0);
        }
      }
      if (F.waitT <= 0) startBite();
      return;
    }

    if (F.state === 'bite') {
      F.biteT -= dt;
      F.dipT = (F.dipT || 0) + dt;
      var wh2 = U.waveH(cfg, F.floatPos.x, F.floatPos.z, t);
      var dip = Math.sin(Math.min(1, F.dipT * 6) * Math.PI) * 0.16;
      world.setFloatPos(F.floatPos.x, wh2 + 0.02 - dip + Math.sin(t * 22) * 0.012, F.floatPos.z);
      world.updateLine(0.06);
      world.rodBend = -0.08;
      /* 咬钩瞬间鱼就在饵边抢食，尾鳍打得水花乱晃 */
      var fgb = world.getFish();
      if (fgb) {
        fgb.position.set(F.floatPos.x + Math.sin(t * 17) * 0.06,
          -0.26 + Math.sin(t * 25) * 0.05,
          F.floatPos.z - 0.22);
        fgb.rotation.y = 0.5 + Math.sin(t * 6) * 0.12;
        WF.animateFish(fgb, t, 3.4);
      }
      if (F.biteT <= 0) escape('miss');
      return;
    }

    if (F.state === 'hooked') {
      var r = rod();
      /* 鱼的重量相对"线拉力"的比例：分母放宽到线值的 85%，让多数鱼落在 0.2~0.9 的舒适区，
         只有明显超过线拉力的巨物才会顶到 1.0 以上 */
      var wRatio = U.clamp(F.size.wt / Math.max(0.6, r.line * 0.85), 0, 1.25);
      F.nextBurst -= dt;
      if (F.nextBurst <= 0 && !F.bursting) {
        F.bursting = true;
        F.burstT = 0.55 + Math.random() * 0.6 + F.fish.rarity * 0.06;
        F.nextBurst = 1.2 + Math.random() * 1.6;
        WF.audio.splash(0.25 + F.fish.rarity * 0.1);
        world.spawnRipple(F.floatPos.x, F.floatPos.z, 1.1);
      }
      if (F.bursting) {
        F.burstT -= dt;
        if (F.burstT <= 0) F.bursting = false;
      }

      /* 张力曲线：基础值更平缓，收线附加张力减半，靠"爆发"制造紧张点 */
      var base = 0.10 + 0.50 * wRatio;
      var target = base * (F.bursting ? 1.42 : 1.0) + (F.reelHold ? 0.13 : 0.0);
      target *= (0.92 + Math.sin(t * 2.3) * 0.06);
      F.tension += (target - F.tension) * Math.min(1, dt * 6.0);
      if (F.tension > 1.0) F.snapTimer += dt * 1.5;
      else F.snapTimer = Math.max(0, F.snapTimer - dt * 2.2);

      /* 收线：基础增益提高，张力红区（>0.74）才开始明显变慢，不再一红就彻底卡死 */
      if (F.reelHold) {
        var gain = dt * 0.40 * r.reel * (1 - Math.max(0, F.tension - 0.74) * 1.5) / (1 + wRatio * 0.30);
        F.progress += Math.max(0, gain);
      } else {
        F.progress -= dt * (0.014 + 0.022 * wRatio) * (F.bursting ? 1.4 : 1.0);
      }
      F.progress = U.clamp(F.progress, 0, 1);

      world.rodBend = -0.1 - F.tension * 0.9;
      var wh3 = U.waveH(cfg, F.floatPos.x, F.floatPos.z, t);
      var jx = Math.sin(t * 9) * 0.06 * (F.bursting ? 2 : 1);
      var jz = Math.cos(t * 7) * 0.06 * (F.bursting ? 2 : 1);
      world.setFloatPos(F.floatPos.x + jx, wh3 + 0.02 - 0.05, F.floatPos.z + jz);
      world.updateLine(0.02);

      /* ---- 鱼在水里真的在挣扎：绕钩点画圈、甩尾、忽深忽浅，被收近时明显靠近 ---- */
      var fg = world.getFish();
      if (fg) {
        /* 鱼不是匀速转圈：平时慢慢横着巡，爆发时朝外猛冲、贴面打水，
           被拉到近处会在水面上翻侧身，这样才不像一个在绕圈的道具 */
        F.struggleT = (F.struggleT || 0) + dt;
        var near = 1 - F.progress;
        var angSpd = (F.bursting ? 2.35 : 0.42) * (0.75 + F.tension * 0.9);
        F.struggleAng = (F.struggleAng || 0) + dt * angSpd;
        var rad = 0.42 + near * 3.0;
        var dart = F.bursting ? (0.55 + 0.45 * Math.abs(Math.sin(t * 7.4))) : 1.0;
        var rx = rad * dart, rz = rad * 0.66 * dart;
        var ang = F.struggleAng;
        var bx = Math.cos(ang) * rx;
        var bz = Math.sin(ang) * rz;
        var fx = F.floatPos.x + bx, fz = F.floatPos.z + bz;
        /* 搏鱼时把它硬拖到水面：背脊和背鳍必须露出水线。
           藏在水下 0.5~0.8 m 时，十几米外的水面（菲涅尔反光 + 深度吸收）会把它整条吃掉，
           玩家只看见一个浮漂在抖，"在挣扎"等于没做 */
        var whF = 0;
        try { whF = U.waveH(cfg, fx, fz, t); } catch (e) { }
        var halfH = 0.155 * (fg.scale.x || 1);          // 体高的一半（世界单位）
        /* 露多少：平时背脊压在水线下一点点（有吃水的重量感），爆发时半个背翻出水面 */
        var outK = F.bursting ? 0.34 : -0.18;
        var fy = whF + halfH * outK + Math.sin(t * 3.1 + ang) * (0.035 + F.tension * 0.03);
        /* 别钻到海床里去：抛在浅滩上时，鱼会真的埋在沙子里，玩家什么都看不到 */
        try {
          var sb = U.heightAt(WF.world.region, fx, fz);
          if (fy < sb + 0.30) fy = sb + 0.30;
        } catch (e) { }
        fg.position.set(fx, fy, fz);
        /* 朝向：切线方向 + 爆发时朝水面外顶 */
        var vx = -Math.sin(ang) * rx, vz = Math.cos(ang) * rz;
        fg.rotation.y = Math.atan2(vz, -vx) + (F.bursting ? Math.sin(t * 11) * 0.25 : 0);
        /* 侧翻 + 甩头：这是"挣扎"最容易被看出来的两个动作。
           侧翻别太大，翻到肚皮朝天就只剩一团白，看不出是鱼 */
        var rollAmp = F.bursting ? 0.44 : 0.16;
        fg.rotation.z = Math.sin(t * (F.bursting ? 12.5 : 4.4) + ang) * rollAmp;
        fg.rotation.x = Math.sin(t * 5.1 + ang * 0.7) * 0.14;
        fg.position.y += Math.sin(t * 8.5 + ang) * (F.bursting ? 0.05 : 0.015);
        /* 打水花：鱼半截身子压在水线里左右乱翻，一直拖出尾迹，爆发时炸水 */
        F.wakeT = (F.wakeT || 0) + dt;
        if (F.wakeT > (F.bursting ? 0.10 : 0.22)) {
          F.wakeT = 0;
          world.spawnRipple(fg.position.x, fg.position.z, 0.32 + F.fish.rarity * 0.10 + (F.bursting ? 0.34 : 0));
        }
        WF.animateFish(fg, t, 1.2 + F.tension * 1.4 + (F.bursting ? 2.2 : 0));
      }

      WF.ui.fishing.fight({ progress: F.progress, tension: F.tension, bursting: F.bursting, snap: F.snapTimer });

      if (F.snapTimer >= 1) escape('snap');
      else if (F.progress >= 1) landFish();
      return;
    }
  };

  F.setReel = function (on) {
    if (F.state !== 'hooked') return;
    F.reelHold = on;
  };
})();
