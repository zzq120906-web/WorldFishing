/* ============================================================
   界面：HUD / 地图 / 商店 / 图鉴 / 收获 / 设置
   ============================================================ */
(function () {
  var U = WF.util;
  var ui = WF.ui = {};
  var $ = function (id) { return document.getElementById(id); };
  var el = {};
  var currentTab = 'rod';
  var currentRegionSel = null;
  var currentCodexSel = null;
  var codexFilter = { region: 'all', rarity: 'all' };
  var codexSort = { dir: 1 };          /* 1 = 正序（普通→传说），-1 = 倒序 */
  function sortLabel() { return codexSort.dir > 0 ? '正序 ↑' : '倒序 ↓'; }
  var mapRect = { x: 0, y: 0, w: 1, h: 1 };
  var toastTimer = null;

  ui.fishing = {};

  ui.init = function () {
    ['regionName', 'regionSub', 'hudCoins', 'hudLevel', 'hudCodex',
      'castHint', 'powerWrap', 'powerFill', 'strikeHint', 'fightPanel',
      'fightName', 'fightWt', 'tensionFill', 'progressFill',
      'gearRod', 'gearBait', 'gearFish', 'toast', 'intro',
      'mapScreen', 'mapCanvas', 'mapPins', 'regionDetail',
      'shopScreen', 'shopList', 'shopCoins', 'shopNote',
      'codexScreen', 'codexGrid', 'codexDetail', 'codexStat', 'codexFilters',
      'wareScreen', 'whList', 'whSide', 'marketScreen', 'mkList', 'mkTalk', 'mkCoins',
      'mkHoldN', 'mkHoldV', 'salvScreen', 'svCrates', 'svStage', 'svLog', 'svCoins',
      'svTickets', 'svRelics', 'svMods', 'svShelfBtn', 'svPity', 'actBar', 'btnLook', 'btnCancel',
      'catchScreen', 'catchArt', 'catchName', 'catchLatin', 'catchRank',
      'catchLen', 'catchWt', 'catchValue', 'catchTags', 'catchDesc',
      'setScreen', 'loading', 'netScreen', 'netBody'].forEach(function (id) { el[id] = $(id); });

    $('btnMap').onclick = function () { WF.audio.click(); ui.openMap(); };
    $('btnWare').onclick = function () { WF.audio.click(); if (WF.warehouse) WF.warehouse.open(); };
    $('btnMarket').onclick = function () {
      WF.audio.click();
      if (!WF.market) return;
      if (WF.stall && !WF.stall.here()) { WF.stall.hintFar(); return; }
      WF.market.open();
    };
    $('btnLook').onclick = function () {
      WF.audio.click();
      if (WF.handhold) WF.handhold.toggle();
    };
    $('btnCancel').onclick = function () {
      WF.audio.click();
      if (WF.fishing && WF.fishing.cancel) WF.fishing.cancel();
    };
    if (WF.warehouse) WF.warehouse.init();
    if (WF.market) WF.market.init();
    $('btnCodex').onclick = function () { WF.audio.click(); ui.openCodex(); };
    $('btnSet').onclick = function () { WF.audio.click(); ui.openSettings(); };
    $('catchOk').onclick = function () {
      WF.audio.click(); ui.hide('catchScreen');
      ui.caughtAt = performance.now();     /* 600ms 内不认"进店"这类误触 */
      if (WF.inspect) WF.inspect.detach();
      ui.syncActs(); ui.updateHud();
      /* 收获卡一关，鱼就"落到手上"：镜头没动，鱼已经在手里了 */
      if (WF.handhold) {
        setTimeout(function () {
          if (WF.handhold && !WF.handhold.active) WF.handhold.openLast();
        }, 160);
      }
    };
    document.querySelectorAll('[data-close]').forEach(function (b) {
      b.onclick = function () { WF.audio.click(); ui.closeAll(); };
    });
    document.querySelectorAll('#shopScreen .tab').forEach(function (t) {
      t.onclick = function () {
        document.querySelectorAll('#shopScreen .tab').forEach(function (x) { x.classList.remove('active'); });
        t.classList.add('active');
        currentTab = t.getAttribute('data-tab');
        ui.buildShop();
      };
    });
    $('btnReset').onclick = function () {
      if (confirm('确定清空存档？所有鱼获与金币都会消失。')) {
        WF.state.reset();
        location.reload();
      }
    };
    $('setVolume').oninput = function () {
      WF.audio.setVolume(this.value / 100);
      WF.state.data.settings.volume = this.value / 100;
      WF.state.save();
    };
    $('setScale').oninput = function () {
      var s = this.value / 100;
      WF.state.data.settings.scale = s;
      WF.state.save();
      if (WF.main) WF.main.setRenderScale(s);
    };
    $('setShadow').onchange = function () {
      WF.world.renderer.shadowMap.enabled = this.checked;
      WF.state.data.settings.shadows = this.checked;
      WF.state.save();
      WF.main.markDirty();
    };
    $('setReflect').onchange = function () {
      WF.main.setReflection(this.checked);
      WF.state.data.settings.reflect = this.checked;
      WF.state.save();
    };
    window.addEventListener('resize', function () {
      if (el.mapScreen.classList.contains('show')) ui.buildMap();
      if (WF.inspect) WF.inspect.resize();
    });
  };

  ui.show = function (id) { el[id].classList.add('show'); };
  ui.hide = function (id) { el[id].classList.remove('show'); };
  ui.closeAll = function () {
    /* 鱼市必须走 market.close()：它会把镜头从柜台前退回来、把竿放回手里。
       这里以前只把 market.active 抹成 false，结果 body.at-stall 留在身上、相机锁在摊位视角，
       面板关了人却动不了 —— 就是"进了鱼市退不出去卡那了"。 */
    if (WF.market && WF.market.active && WF.market.close) WF.market.close();
    else if (WF.market) WF.market.active = false;
    /* 打捞站同理：必须走 close()，否则定时器和 busy 状态留在那儿，下次点箱子没反应 */
    if (WF.salvage && WF.salvage.active && WF.salvage.close) WF.salvage.close();
    /* 船具店：人在店里按 ESC / 关面板，必须真的退出店，否则 shop.active 一直为真，
       回到岸上还会被当成"在店里"，捧鱼、走动、进别的门全都被它挡掉 */
    if (WF.shop && WF.shop.active && WF.shop.exit) WF.shop.exit();
    ['mapScreen', 'shopScreen', 'codexScreen', 'setScreen', 'wareScreen', 'marketScreen', 'salvScreen', 'netScreen']
      .forEach(function (id) { if (el[id]) el[id].classList.remove('show'); });
    if (WF.warehouse) WF.warehouse.active = false;
    /* 兜底：不管谁把 active 改乱了，摊位视角一律收回 */
    if (WF.stall && WF.stall.exitView) WF.stall.exitView();
    document.body.classList.remove('at-stall');
    ui.syncActs();
    if (WF.inspect) WF.inspect.detach();
    WF.main.setPaused(false);
  };

  ui.toast = function (msg, ms) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, ms || 2000);
  };

  /* 加载层：传 false 关掉；传数字就是"做到百分之多少了"，顺带说一句正在做什么。
     进度只往前走，不会因为某一步长得快就跳回去。 */
  var ldShown = -1;
  ui.loading = function (on, pct, label) {
    if (!el.loading) return;
    if (!on) {
      el.loading.classList.remove('show');
      document.body.classList.remove('loading-on');
      ldShown = -1;
      return;
    }
    el.loading.classList.add('show');
    document.body.classList.add('loading-on');
    if (typeof pct !== 'number') { ldShown = 0; pct = 0; }
    pct = Math.max(0, Math.min(100, Math.round(pct)));
    if (pct < ldShown) pct = ldShown;
    ldShown = pct;
    var fill = document.getElementById('ldFill');
    if (fill) fill.style.width = pct + '%';
    var num = document.getElementById('ldPct');
    if (num) num.textContent = pct + '%';
    if (label) {
      var st = document.getElementById('ldStep');
      if (st) st.textContent = label;
    }
  };

  /* ---------------- HUD ---------------- */
  ui.updateHud = function () {
    var s = WF.state;
    el.hudCoins.textContent = U.formatMoney(s.data.coins);
    el.hudLevel.textContent = s.level();
    el.hudCodex.textContent = s.codexCount() + '/' + WF.FISH.length;
    var r = WF.world.region;
    if (r) {
      el.regionName.textContent = r.name;
      el.regionSub.textContent = r.country + ' · ' + (r.salt ? '海水' : '淡水') + ' · ' + r.spots.length + ' 处钓点';
    }
    var rod = s.rodData();
    el.gearRod.querySelector('span').textContent = rod.name;
    var b = s.baitData();
    el.gearBait.querySelector('span').textContent = b.name + ' ×' + s.baitCount();
    var best = s.data.stats.bestWt, bestL = s.data.stats.bestLen || 0;
    el.gearFish.querySelector('span').textContent = best > 0
      ? ('最大 ' + best.toFixed(2) + ' kg / ' + bestL.toFixed(0) + ' cm')
      : '尚未开张';
    ui.syncActs();
  };

  /* 情境按钮：能看鱼时给"拿起来看"，正在钓能取消 */
  ui.syncActs = function () {
    if (!el.actBar) return;
    var modal = ui.isModalOpen();
    var shopOn = WF.shop && WF.shop.active;
    var st = WF.fishing ? WF.fishing.state : 'idle';
    var holding = WF.handhold && WF.handhold.active;
    el.actBar.classList.toggle('show', (!modal && !shopOn) || holding);
    if (el.btnLook) {
      /* 有鱼可看、并且不在忙的时候才亮；手里正捧着时变成"放下" */
      var has = WF.handhold && WF.handhold.hasFish && WF.handhold.hasFish();
      el.btnLook.classList.toggle('show', holding || (has && st === 'idle' && !modal && !shopOn));
      el.btnLook.classList.toggle('dim', !holding && st !== 'idle');
      var kb = el.btnLook.querySelector('b');
      if (kb) kb.textContent = 'V';
      el.btnLook.lastChild.textContent = holding ? '放下鱼' : '拿起来看';
    }
    if (el.btnCancel) {
      el.btnCancel.classList.toggle('show', !holding && !!(WF.fishing && WF.fishing.canCancel && WF.fishing.canCancel()));
    }
  };

  /* ---------------- 垂钓提示 ---------------- */
  function showHints(o) {
    if (WF.shop && WF.shop.active) return;   /* 在店里不显示钓鱼提示 */
    el.castHint.style.opacity = o.cast ? 1 : 0;
    el.strikeHint.style.opacity = o.strike ? 1 : 0;
    el.powerWrap.style.opacity = o.power ? 1 : 0;
    el.fightPanel.classList.toggle('show', !!o.fight);
    ui.syncActs();
  }

  ui.fishing.idle = function () {
    showHints({ cast: true });
    el.powerFill.style.width = '0%';
    ui.updateHud();
  };
  ui.fishing.charging = function (on) {
    showHints({ power: on });
    if (on) el.castHint.style.opacity = 0;
    else el.castHint.style.opacity = 1;
  };
  ui.fishing.power = function (p) {
    el.powerFill.style.width = (p * 100).toFixed(0) + '%';
  };
  ui.fishing.cast = function () {
    showHints({});
  };
  ui.fishing.waiting = function (fish) {
    showHints({});
  };
  ui.fishing.bite = function (fish) {
    showHints({ strike: true });
  };
  ui.fishing.hooked = function (fish, size, rod) {
    showHints({ fight: true });
    el.fightName.textContent = fish.name;
    el.fightWt.textContent = size.wt.toFixed(2) + ' kg / ' + size.len.toFixed(1) + ' cm';
    el.tensionFill.style.width = '0%';
    el.progressFill.style.width = '0%';
  };
  ui.fishing.fight = function (st) {
    el.tensionFill.style.width = Math.min(100, st.tension * 100).toFixed(1) + '%';
    el.progressFill.style.width = (st.progress * 100).toFixed(1) + '%';
    if (st.tension > 0.92) el.tensionFill.style.filter = 'brightness(1.6) saturate(1.4)';
    else el.tensionFill.style.filter = 'none';
  };
  ui.fishing.escape = function (reason) {
    showHints({});
    if (reason === 'snap') ui.toast('线断了！拉力超过竿子极限', 2400);
    else if (reason === 'miss') ui.toast('鱼跑了…提竿太慢', 1800);
    else ui.toast('鱼脱钩了', 1600);
  };
  ui.fishing.catch_ = function (fish, size, result, fg) {
    showHints({});
    var rk = WF.RARITY[fish.rarity];
    el.catchScreen.classList.add('show');
    var cv = el.catchArt;
    var ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cv.width, cv.height);
    var g = ctx.createRadialGradient(cv.width / 2, cv.height / 2, 10, cv.width / 2, cv.height / 2, cv.width * 0.55);
    g.addColorStop(0, hexA(rk.glow, 0.35));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cv.width, cv.height);
    WF.drawFishArt(ctx, fish, cv.width, cv.height);

    el.catchRank.textContent = rk.name;
    el.catchRank.style.color = rk.color;
    el.catchName.textContent = fish.name + (result.first ? '' : '');
    if (result.first) {
      var sp = document.createElement('span');
      sp.className = 'tag-new';
      sp.textContent = '新记录';
      el.catchName.appendChild(sp);
    }
    el.catchLatin.textContent = fish.en;
    el.catchLen.textContent = size.len.toFixed(1) + ' cm';
    el.catchWt.textContent = size.wt.toFixed(2) + ' kg';
    el.catchValue.textContent = '¥' + U.formatMoney(result.value || 0);
    el.catchValue.title = '只是估价，去鱼市卖掉才进钱';
    el.catchValue.style.color = '#d8b26a';
    var tags = [];
    if (result.newLen) tags.push('体长纪录');
    if (result.newWt) tags.push('体重纪录');
    if (result.levelUp) tags.push('等级提升至 ' + result.levelUp);
    tags.push('+' + result.xp + ' 经验');
    tags.push('已入鱼护 · 去鱼市卖');
    el.catchTags.innerHTML = tags.map(function (t) {
      return '<span class="chip">' + t + '</span>';
    }).join('');
    el.catchDesc.textContent = fish.desc;
    document.querySelector('.catch-glow').style.boxShadow = '0 0 90px 10px ' + hexA(rk.glow, 0.22) + ' inset';

    /* 3D 检视：真鱼模型转起来看，品质越高展台越华丽 */
    var inspBox = document.getElementById('catchInsp');
    var ok3d = false;
    if (inspBox && WF.inspect) ok3d = WF.inspect.attach(inspBox, fish, { rarity: fish.rarity });
    if (inspBox) inspBox.style.display = ok3d ? 'block' : 'none';
    el.catchArt.style.display = ok3d ? 'none' : 'block';
    ui.updateHud();
  };

  function hexA(hex, a) {
    var c = new THREE.Color(hex);
    return 'rgba(' + Math.round(c.r * 255) + ',' + Math.round(c.g * 255) + ',' + Math.round(c.b * 255) + ',' + a + ')';
  }

  /* ---------------- 世界地图 ---------------- */
  ui.openMap = function () {
    WF.main.setPaused(true);
    ui.show('mapScreen');
    ui.buildMap();
    currentRegionSel = WF.world.region ? WF.world.region.id : null;
    ui.showRegionDetail(currentRegionSel);
  };

  ui.buildMap = function () {
    var cv = el.mapCanvas;
    var wrap = cv.parentElement;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = wrap.clientWidth, h = wrap.clientHeight;
    cv.width = Math.floor(w * dpr); cv.height = Math.floor(h * dpr);
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    /* 保持 2:1 的世界矩形 */
    var pad = 24;
    var mw = w - pad * 2, mh = (w - pad * 2) / 2;
    if (mh > h - pad * 2) { mh = h - pad * 2; mw = mh * 2; }
    var mx = (w - mw) / 2, my = (h - mh) / 2;
    mapRect = { x: mx, y: my, w: mw, h: mh };

    /* 海洋 */
    var og = ctx.createLinearGradient(mx, my, mx, my + mh);
    og.addColorStop(0, '#0a1a26');
    og.addColorStop(0.5, '#08131d');
    og.addColorStop(1, '#0a1a26');
    ctx.fillStyle = og;
    ctx.fillRect(mx, my, mw, mh);

    /* 经纬网 */
    ctx.strokeStyle = 'rgba(120,160,190,.09)';
    ctx.lineWidth = 1;
    for (var lon = -180; lon <= 180; lon += 30) {
      var px = mx + (lon + 180) / 360 * mw;
      ctx.beginPath(); ctx.moveTo(px, my); ctx.lineTo(px, my + mh); ctx.stroke();
    }
    for (var lat = -60; lat <= 60; lat += 30) {
      var py = my + (90 - lat) / 180 * mh;
      ctx.beginPath(); ctx.moveTo(mx, py); ctx.lineTo(mx + mw, py); ctx.stroke();
    }
    /* 赤道 */
    ctx.strokeStyle = 'rgba(216,178,106,.16)';
    ctx.beginPath();
    ctx.moveTo(mx, my + mh / 2); ctx.lineTo(mx + mw, my + mh / 2); ctx.stroke();

    /* 陆地 */
    var land = WF.WORLD_LAND || [];
    var px2 = function (lon) { return mx + (lon + 180) / 360 * mw; };
    var py2 = function (lat) { return my + (90 - lat) / 180 * mh; };
    ctx.lineJoin = 'round';
    for (var i = 0; i < land.length; i++) {
      var ring = land[i];
      ctx.beginPath();
      ctx.moveTo(px2(ring[0][0]), py2(ring[0][1]));
      for (var j = 1; j < ring.length; j++) ctx.lineTo(px2(ring[j][0]), py2(ring[j][1]));
      ctx.closePath();
      var lg = ctx.createLinearGradient(0, my, 0, my + mh);
      lg.addColorStop(0, '#2b3b3a');
      lg.addColorStop(0.45, '#33443c');
      lg.addColorStop(0.62, '#3a4a3c');
      lg.addColorStop(1, '#2b3b3a');
      ctx.fillStyle = lg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(150,180,170,.22)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    /* 内陆水域（湖泊/大河）：让淡水钓场的图钉落在水面上，而不是"悬在陆地" */
    ctx.save();
    ctx.fillStyle = 'rgba(46,96,118,.85)';
    ctx.strokeStyle = 'rgba(150,200,215,.28)';
    ctx.lineWidth = 0.8;
    /* 维多利亚湖 */
    ctx.beginPath();
    ctx.ellipse(px2(33.0), py2(-1.0), mw / 360 * 1.75, mh / 180 * 1.55, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    /* 亚马逊主干（马瑙斯段） */
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(46,96,118,.9)';
    ctx.lineWidth = Math.max(2, mw / 360 * 1.1);
    ctx.beginPath();
    var river = [[-73.0, -4.6], [-68.0, -3.9], [-63.5, -3.2], [-60.0, -3.1], [-56.0, -2.6], [-52.0, -1.6], [-49.0, -0.3]];
    ctx.moveTo(px2(river[0][0]), py2(river[0][1]));
    for (var rv = 1; rv < river.length; rv++) ctx.lineTo(px2(river[rv][0]), py2(river[rv][1]));
    ctx.stroke();
    ctx.restore();

    /* 边框 */
    ctx.strokeStyle = 'rgba(216,178,106,.18)';
    ctx.lineWidth = 1;
    ctx.strokeRect(mx + 0.5, my + 0.5, mw - 1, mh - 1);

    /* 标注 */
    ctx.fillStyle = 'rgba(180,205,220,.28)';
    ctx.font = '10px "PingFang SC",sans-serif';
    ctx.fillText('PACIFIC', mx + mw * 0.72, my + mh * 0.44);
    ctx.fillText('ATLANTIC', mx + mw * 0.30, my + mh * 0.44);
    ctx.fillText('INDIAN', mx + mw * 0.60, my + mh * 0.66);

    /* pins */
    el.mapPins.innerHTML = '';
    WF.REGIONS.forEach(function (r) {
      var unlocked = WF.state.regionUnlocked(r.id);
      var p = document.createElement('div');
      p.className = 'pin' + (unlocked ? '' : ' locked') + (r.id === currentRegionSel ? ' active' : '')
        + (WF.world.region && WF.world.region.id === r.id ? ' here' : '');
      p.setAttribute('data-name', r.name.split(' · ')[0]);
      p.style.left = (mx + (r.lon + 180) / 360 * mw) + 'px';
      p.style.top = (my + (90 - r.lat) / 180 * mh) + 'px';
      /* 靠右边的图钉把标签放到左侧，避免溢出地图 */
      if ((r.lon + 180) / 360 > 0.74) p.classList.add('flip');
      p.onclick = function () {
        WF.audio.click();
        ui.showRegionDetail(r.id);
      };
      el.mapPins.appendChild(p);
    });
  };

  ui.showRegionDetail = function (id) {
    currentRegionSel = id;
    var r = WF.REGION_BY_ID[id];
    if (!r) return;
    document.querySelectorAll('.pin').forEach(function (p) { p.classList.remove('active'); });
    ui.buildMap();
    var unlocked = WF.state.regionUnlocked(id);
    var lv = WF.state.level();
    var locked = !unlocked;
    var needLv = r.level > lv;
    var pool = WF.FISH_BY_REGION[id] || [];
    var chips = pool.slice(0, 6).map(function (f) {
      return '<span class="chip" style="color:' + WF.RARITY[f.rarity].color + '">' + f.name + '</span>';
    }).join('') + '<span class="chip">等 ' + pool.length + ' 种</span>';
    var action = '';
    if (WF.world.region && WF.world.region.id === id) {
      action = '<button class="mini-btn primary" onclick="WF.ui.closeAll()">正在此处</button>';
    } else if (unlocked) {
      action = '<button class="mini-btn primary" onclick="WF.main.travelTo(\'' + id + '\')">前往钓场</button>';
    } else {
      action = '<button class="mini-btn primary" onclick="WF.ui.tryUnlock(\'' + id + '\')">解锁 ' +
        U.formatMoney(r.unlock) + ' 金币</button>';
      if (needLv) action = '<div style="font-size:11px;color:#e0564a;margin-bottom:8px">需要等级 ' + r.level + '</div>' + action;
    }
    el.regionDetail.innerHTML =
      '<div class="rd-main">' +
      '<div class="rd-info">' +
      '<div class="rd-title">' + r.name + '</div>' +
      '<div class="rd-desc">' + r.desc + '</div>' +
      '<div class="rd-meta">' +
      '<div>水域<b>' + (r.salt ? '海洋' : '淡水') + '</b></div>' +
      '<div>坐标<b>' + Math.abs(r.lat).toFixed(1) + '°' + (r.lat >= 0 ? 'N' : 'S') + ' ' +
        Math.abs(r.lon).toFixed(1) + '°' + (r.lon >= 0 ? 'E' : 'W') + '</b></div>' +
      '<div>建议等级<b>Lv.' + r.level + '</b></div>' +
      '<div>钓点<b>' + r.spots.length + ' 处</b></div>' +
      '<div>鱼种<b>' + pool.length + ' 种</b></div>' +
      '<div>状态<b style="color:' + (unlocked ? '#57c98b' : '#e0564a') + '">' + (unlocked ? '已解锁' : '未解锁') + '</b></div>' +
      '</div>' +
      '</div>' +
      '<div class="rd-act"><div class="rd-species">' + chips + '</div>' + action + '</div>' +
      '</div>';
  };

  ui.tryUnlock = function (id) {
    var r = WF.REGION_BY_ID[id];
    if (r.level > WF.state.level()) { ui.toast('等级不足，先去别处多钓几条'); return; }
    if (WF.state.data.coins < r.unlock) { ui.toast('金币不足'); return; }
    if (!confirm('支付 ' + r.unlock + ' 金币解锁「' + r.name + '」？')) return;
    if (WF.state.unlockRegion(id)) {
      WF.audio.caught(2);
      ui.toast('已解锁 ' + r.name);
      ui.showRegionDetail(id);
      ui.updateHud();
    }
  };

  /* ---------------- 商店 ---------------- */
  ui.openShop = function () {
    WF.main.setPaused(true);
    ui.show('shopScreen');
    ui.buildShop();
  };

  ui.buildShop = function () {
    el.shopCoins.textContent = U.formatMoney(WF.state.data.coins);
    var html = '';
    if (currentTab === 'rod') {
      WF.RODS.forEach(function (r) {
        var owned = WF.state.ownsRod(r.id);
        var equipped = WF.state.data.rod === r.id;
        var canBuy = WF.state.data.coins >= r.price;
        html += '<div class="card' + (owned ? ' owned' : '') + (equipped ? ' equipped' : '') + '">' +
          '<div class="card-top"><h3>' + r.name + '</h3>' +
          '<span class="price">' + (owned ? (equipped ? '已装备' : '已拥有') : U.formatMoney(r.price) + ' 金') + '</span></div>' +
          '<div class="desc">' + r.desc + '</div>' +
          '<div class="stats">' +
          '<div>抛投距离<b>' + r.cast + ' m</b></div>' +
          '<div>线拉力<b>' + r.line + ' kg</b></div>' +
          '<div>收线速度<b>×' + r.reel.toFixed(2) + '</b></div>' +
          '<div>稀有加成<b>+' + Math.round(r.rarityBoost * 100) + '%</b></div>' +
          '</div>' +
          '<div class="card-act">' +
          (owned
            ? '<button class="mini-btn ' + (equipped ? '' : 'primary') + '" ' + (equipped ? 'disabled' : '') +
            ' onclick="WF.ui.equipRod(\'' + r.id + '\')">' + (equipped ? '使用中' : '装备') + '</button>'
            : '<button class="mini-btn primary" ' + (canBuy ? '' : 'disabled') +
            ' onclick="WF.ui.buyRod(\'' + r.id + '\')">购买</button>') +
          '</div></div>';
      });
      el.shopNote.innerHTML = '鱼竿决定<b>抛投距离</b>、<b>线拉力</b>与<b>收线速度</b>。<br>线拉力低于鱼的挣扎力就会断线，钓巨物前先升级竿子。';
    } else {
      WF.BAITS.forEach(function (b) {
        var cnt = WF.state.baitCount(b.id);
        var canBuy = WF.state.data.coins >= b.price * 5;
        var eq = WF.state.data.bait === b.id;
        html += '<div class="card' + (eq ? ' equipped' : '') + '">' +
          '<div class="card-top"><h3>' + b.name + '</h3>' +
          '<span class="price">' + b.price + ' 金 / 个</span></div>' +
          '<div class="desc">' + b.desc + '</div>' +
          '<div class="stats">' +
          '<div>诱鱼速度<b>×' + b.attract.toFixed(2) + '</b></div>' +
          '<div>稀有加成<b>+' + Math.round(b.bias * 100) + '%</b></div>' +
          '<div>库存<b>' + cnt + '</b></div>' +
          '<div>偏好<b>' + b.tags.map(function (t) { return WF.TAGS[t] || t; }).join('/') + '</b></div>' +
          '</div>' +
          '<div class="card-act">' +
          '<button class="mini-btn" ' + (canBuy ? '' : 'disabled') + ' onclick="WF.ui.buyBait(\'' + b.id + '\',5)">买 5 个 · ' + (b.price * 5) + ' 金</button>' +
          '<button class="mini-btn ' + (cnt > 0 && !eq ? 'primary' : '') + '" ' + (cnt > 0 && !eq ? '' : 'disabled') +
          ' onclick="WF.ui.equipBait(\'' + b.id + '\')">' + (eq ? '已装钩' : '装钩') + '</button>' +
          '</div></div>';
      });
      el.shopNote.innerHTML = '每次抛竿消耗 1 个鱼饵。<br>鱼饵的<b>偏好标签</b>与鱼种匹配时，上钩概率大幅提高。';
    }
    el.shopList.innerHTML = html;
  };

  ui.buyRod = function (id) {
    if (WF.state.buyRod(id)) {
      WF.audio.caught(1);
      WF.state.equipRod(id);
      ui.buildShop(); ui.updateHud();
      ui.toast('已购买并装备 ' + WF.ROD_BY_ID[id].name);
    } else ui.toast('金币不足');
  };
  ui.equipRod = function (id) {
    WF.state.equipRod(id);
    WF.audio.click();
    ui.buildShop(); ui.updateHud();
  };
  ui.buyBait = function (id, n) {
    if (WF.state.buyBait(id, n)) {
      WF.audio.click();
      ui.buildShop(); ui.updateHud();
      ui.toast('已购买 ' + WF.BAIT_BY_ID[id].name + ' ×' + n);
    } else ui.toast('金币不足');
  };
  ui.equipBait = function (id) {
    WF.state.equipBait(id);
    WF.audio.click();
    ui.buildShop(); ui.updateHud();
  };

  /* ---------------- 图鉴 ---------------- */
  ui.openCodex = function () {
    WF.main.setPaused(true);
    ui.show('codexScreen');
    ui.buildCodexFilters();
    ui.buildCodex();
  };

  ui.buildCodexFilters = function () {
    var html = '<button class="f-btn active" data-r="all">全部水域</button>';
    WF.REGIONS.forEach(function (r) {
      html += '<button class="f-btn" data-r="' + r.id + '">' + r.name.split(' · ')[0] + '</button>';
    });
    html += '<button class="f-btn" data-r="__rar">按品质</button>';
    html += '<button class="f-btn' + (codexSort.dir < 0 ? ' active' : '') + '" data-r="__sort">' + sortLabel() + '</button>';
    el.codexFilters.innerHTML = html;
    el.codexFilters.querySelectorAll('.f-btn').forEach(function (b) {
      b.onclick = function () {
        var v = b.getAttribute('data-r');
        if (v === '__sort') {
          codexSort.dir *= -1;
          b.textContent = sortLabel();
          b.classList.toggle('active', codexSort.dir < 0);
          ui.buildCodex();
          return;
        }
        if (v === '__rar') {
          codexFilter.rarity = codexFilter.rarity === 'all' ? 1 : (codexFilter.rarity >= 4 ? 'all' : codexFilter.rarity + 1);
          b.textContent = codexFilter.rarity === 'all' ? '按品质' : WF.RARITY[codexFilter.rarity].name;
          b.classList.toggle('active', codexFilter.rarity !== 'all');
        } else {
          codexFilter.region = v;
          el.codexFilters.querySelectorAll('.f-btn').forEach(function (x) { x.classList.remove('active'); });
          b.classList.add('active');
        }
        ui.buildCodex();
      };
    });
  };

  ui.buildCodex = function () {
    var list = WF.FISH.filter(function (f) {
      if (codexFilter.region !== 'all' && f.region !== codexFilter.region) return false;
      if (codexFilter.rarity !== 'all' && f.rarity !== codexFilter.rarity) return false;
      return true;
    });
    /* 排序：先按品质（正/倒序），同品质按区域顺序、再按体长上限 */
    var regionOrder = {};
    WF.REGIONS.forEach(function (r, i) { regionOrder[r.id] = i; });
    list.sort(function (a, b) {
      var d = (a.rarity - b.rarity) * codexSort.dir;
      if (d) return d;
      var ra = (regionOrder[a.region] || 0) - (regionOrder[b.region] || 0);
      if (ra) return ra * codexSort.dir;
      return (a.len[1] - b.len[1]) * codexSort.dir;
    });
    var html = '';
    list.forEach(function (f) {
      var caught = WF.state.hasCaught(f.id);
      var rec = WF.state.codexOf(f.id);
      html += '<div class="cx' + (caught ? '' : ' locked') + '" data-id="' + f.id + '">' +
        '<canvas width="264" height="252"></canvas>' +
        '<span class="rk" style="color:' + WF.RARITY[f.rarity].color + '">' + WF.RARITY[f.rarity].name + '</span>' +
        '<span class="cnt">' + (caught ? '×' + ((rec && rec.n) || 1) : '未发现') + '</span>' +
        '<span class="nm">' + (caught ? f.name : '???') + '</span>' +
        '</div>';
    });
    el.codexGrid.innerHTML = html;
    el.codexGrid.querySelectorAll('.cx').forEach(function (node) {
      var id = node.getAttribute('data-id');
      var f = WF.FISH_BY_ID[id];
      var cv = node.querySelector('canvas');
      WF.drawFishArt(cv.getContext('2d'), f, cv.width, cv.height);
      node.onclick = function () {
        WF.audio.click();
        el.codexGrid.querySelectorAll('.cx').forEach(function (n) { n.classList.remove('sel'); });
        node.classList.add('sel');
        ui.showFishDetail(id);
      };
    });
    el.codexStat.textContent = '已收录 ' + WF.state.codexCount() + ' / ' + WF.FISH.length +
      ' · 当前显示 ' + list.length + ' 种 · ' + (codexSort.dir > 0 ? '品质正序' : '品质倒序');
    if (currentCodexSel && WF.FISH_BY_ID[currentCodexSel]) ui.showFishDetail(currentCodexSel);
  };

  ui.showFishDetail = function (id) {
    currentCodexSel = id;
    var f = WF.FISH_BY_ID[id];
    if (!f) return;
    var caught = WF.state.hasCaught(id);
    var rec = WF.state.codexOf(id) || { n: 0, len: 0, wt: 0 };
    /* 老存档里的图鉴记录可能只有次数没有长度/重量，这里统一兜成数字，别让整页崩掉 */
    var recN = (rec.n || 0), recLen = (rec.len != null ? rec.len : 0), recWt = (rec.wt != null ? rec.wt : 0);
    var rk = WF.RARITY[f.rarity];
    /* 收录过的鱼给 3D 检视（品质越高展台越华丽），没钓到只看标本插画 */
    var use3d = caught && WF.inspect && WF.inspect.ok;
    var head = use3d
      ? '<div class="insp-frame" id="codexInsp"></div>'
      : '<canvas width="420" height="210"></canvas>';
    el.codexDetail.innerHTML =
      head +
      '<div class="cod-name">' + (caught ? f.name : '未知鱼种') + '</div>' +
      '<div class="cod-latin">' + (caught ? f.en : '—') + '</div>' +
      '<span class="cod-rk" style="color:' + rk.color + '">' + rk.name + '</span>' +
      '<div class="cod-grid2">' +
      '<div>体长区间<b>' + f.len[0] + ' – ' + f.len[1] + ' cm</b></div>' +
      '<div>体重区间<b>' + f.wt[0] + ' – ' + f.wt[1] + ' kg</b></div>' +
      '<div>个人最重<b>' + (caught ? recWt.toFixed(2) + ' kg' : '—') + '</b></div>' +
      '<div>个人最长<b>' + (caught ? recLen.toFixed(1) + ' cm' : '—') + '</b></div>' +
      '<div>捕获次数<b>' + (caught ? recN : 0) + '</b></div>' +
      '<div>参考售价<b>' + U.formatMoney(Math.round((f.wt[0] + f.wt[1]) / 2 * 46 * rk.mul)) + '</b></div>' +
      '</div>' +
      '<div class="cod-tags">' + f.tags.map(function (t) {
        return '<span class="chip">' + (WF.TAGS[t] || t) + '</span>';
      }).join('') + '</div>' +
      '<div class="cod-desc">' + (caught ? f.desc : '尚未在' + WF.REGION_BY_ID[f.region].name.split(' · ')[0] + '钓到过这种鱼。') + '</div>';
    if (use3d) {
      var box = document.getElementById('codexInsp');
      var ok = WF.inspect.attach(box, f, { rarity: f.rarity });
      if (!ok) {
        el.codexDetail.innerHTML = el.codexDetail.innerHTML.replace(
          /<div class="insp-frame" id="codexInsp">[\s\S]*?<\/div>/,
          '<canvas width="420" height="210"></canvas>');
        var cv0 = el.codexDetail.querySelector('canvas');
        if (cv0) WF.drawFishArt(cv0.getContext('2d'), f, cv0.width, cv0.height);
      }
    } else {
      var cv = el.codexDetail.querySelector('canvas');
      if (cv) WF.drawFishArt(cv.getContext('2d'), f, cv.width, cv.height);
      if (WF.inspect) WF.inspect.detach();
    }
  };

  /* ---------------- 设置 ---------------- */
  ui.openSettings = function () {
    WF.main.setPaused(true);
    ui.show('setScreen');
    $('setVolume').value = Math.round((WF.state.data.settings.volume || 0.7) * 100);
    $('setScale').value = Math.round((WF.state.data.settings.scale || 1) * 100);
    $('setShadow').checked = WF.state.data.settings.shadows !== false;
    $('setReflect').checked = WF.state.data.settings.reflect !== false;
  };

  /* 键盘 */
  ui.isModalOpen = function () {
    return ['mapScreen', 'shopScreen', 'codexScreen', 'setScreen', 'catchScreen', 'intro',
      'wareScreen', 'marketScreen', 'salvScreen', 'netScreen']
      .some(function (id) { return el[id] && el[id].classList.contains('show'); });
  };
})();
