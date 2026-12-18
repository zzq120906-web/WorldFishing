/* ============================================================
   仓库 · 装备台
   自己的东西都在这里：换鱼竿、换鱼饵、翻鱼护。
   买卖不在这里做，钱的事一律去鱼市。
   ============================================================ */
(function () {
  var W = WF.warehouse = {};
  W.active = false;
  var tab = 'rod';
  var $ = function (id) { return document.getElementById(id); };

  function stars(n) {
    var s = '';
    for (var i = 0; i < 5; i++) s += i < n ? '★' : '☆';
    return s;
  }
  function tierOf(price) {
    var t = [0, 400, 1600, 5000, 14000, 38000, 92000, 240000];
    for (var i = t.length - 1; i >= 0; i--) if (price >= t[i]) return Math.min(5, i + 1);
    return 1;
  }

  W.open = function (t) {
    if (WF.dive && WF.dive.active) WF.dive.surface();
    if (WF.fishing && WF.fishing.state !== 'idle') {
      WF.ui.toast('先把竿收了再看仓库（X 取消钓鱼）', 2000);
      return;
    }
    tab = t || (W.lastTab || 'rod');
    W.active = true;
    WF.main.setPaused(true);
    WF.ui.show('wareScreen');
    document.querySelectorAll('#wareScreen .tab').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-wtab') === tab);
    });
    W.build();
  };

  W.close = function () {
    W.active = false;
    WF.ui.hide('wareScreen');
    WF.main.setPaused(false);
  };

  W.build = function () {
    W.lastTab = tab;
    var list = $('whList');
    if (!list) return;
    var s = WF.state;
    if (tab === 'hold') buildHold(list);
    else if (tab === 'col') buildCol(list);
    else if (tab === 'bait') buildBaits(list);
    else buildRods(list);
    buildSide();
  };

  /* ---------------- 鱼竿 ---------------- */
  function buildRods(list) {
    var s = WF.state;
    var rods = WF.RODS.slice().sort(function (a, b) { return a.price - b.price; });
    list.innerHTML = rods.map(function (r) {
      var owned = s.ownsRod(r.id), on = s.data.rod === r.id;
      var tier = tierOf(r.price);
      return '<div class="wh-card' + (on ? ' on' : '') + (owned ? '' : ' lock') + '" data-rod="' + r.id + '">' +
        '<div class="wh-card-top"><b>' + r.name + '</b><span class="wh-tier t' + tier + '">' + stars(tier) + '</span></div>' +
        '<div class="wh-stats">' +
        '<span>抛投 <b>' + r.cast + ' m</b></span>' +
        '<span>线拉力 <b>' + r.line + ' kg</b></span>' +
        '<span>收线 <b>' + r.reel.toFixed(2) + '</b></span>' +
        '</div>' +
        '<div class="wh-tags">稀有鱼诱因 +' + Math.round(r.rarityBoost * 100) + '%' +
        (r.price ? ' · 售价 ¥' + r.price : ' · 初始装备') + '</div>' +
        '<div class="wh-act">' + (on ? '正在使用' : (owned ? '点击换上' : '未拥有 · 去船具店买')) + '</div>' +
        '</div>';
    }).join('');

    list.querySelectorAll('[data-rod]').forEach(function (c) {
      c.onclick = function () {
        var id = c.getAttribute('data-rod');
        if (!WF.state.ownsRod(id)) { WF.audio.click(); WF.ui.toast(WF.isTouch ? '这根竿还没买，去船具店（走近点招牌）' : '这根竿还没买，去船具店（E 进门）', 2200); return; }
        if (WF.state.data.rod === id) return;
        WF.audio.click();
        WF.state.equipRod(id);
        WF.world.equipBaitMesh();
        WF.ui.updateHud();
        W.build();
        WF.ui.toast('换上 ' + WF.ROD_BY_ID[id].name, 1400);
      };
    });
  }

  /* ---------------- 鱼饵 ---------------- */
  function buildBaits(list) {
    var s = WF.state;
    var baits = WF.BAITS.slice().sort(function (a, b) { return a.price - b.price; });
    list.innerHTML = baits.map(function (b) {
      var n = s.data.baits[b.id] || 0, on = s.data.bait === b.id;
      var tier = tierOf(b.price);
      return '<div class="wh-card' + (on ? ' on' : '') + (n ? '' : ' lock') + '" data-bait="' + b.id + '">' +
        '<div class="wh-card-top"><b>' + b.name + '</b><span class="wh-tier t' + tier + '">' + stars(tier) + '</span></div>' +
        '<div class="wh-body-line">' + (b.desc || '') + '</div>' +
        '<div class="wh-stats">' +
        '<span>诱鱼 <b>' + (b.attract || 1).toFixed(2) + '</b></span>' +
        '<span>稀有加成 <b>+' + Math.round((b.bias || 0) * 100) + '%</b></span>' +
        '<span>库存 <b>' + n + '</b></span>' +
        '</div>' +
        '<div class="wh-tags">对口：' + (b.tags || []).map(function (t) { return WF.TAGS[t] || t; }).join(' / ') + '</div>' +
        '<div class="wh-act">' + (on ? '正在使用' : (n ? '点击换上' : '没货了 · 去船具店买')) + '</div>' +
        '</div>';
    }).join('');

    list.querySelectorAll('[data-bait]').forEach(function (c) {
      c.onclick = function () {
        var id = c.getAttribute('data-bait');
        if (!(WF.state.data.baits[id] > 0)) { WF.audio.click(); WF.ui.toast('这种饵没货了', 1600); return; }
        if (WF.state.data.bait === id) return;
        WF.audio.click();
        WF.state.equipBait(id);
        WF.world.equipBaitMesh(id);
        WF.ui.updateHud();
        W.build();
        WF.ui.toast('换上 ' + WF.BAIT_BY_ID[id].name, 1400);
      };
    });
  }

  /* ---------------- 鱼护 ---------------- */
  /* 旧存档 / 打捞物可能没有 name、len 这些字段，统一在这里兜一层，
     免得仓库里出现 "undefined 52.4 cm" 这种半截信息 */
  function rowName(it) {
    if (it && it.name) return it.name;
    var arr = WF.FISH || [];
    for (var i = 0; i < arr.length; i++) if (it && arr[i].id === it.id) return arr[i].name;
    return (it && it.k === 'loot') ? '打捞物' : '鱼';
  }
  function num(v, d) { v = parseFloat(v); return isFinite(v) ? v : (d || 0); }
  function rowSize(it) {
    if (it && it.k === 'loot') return '打捞物';
    return num(it && it.len).toFixed(1) + ' cm · ' + num(it && it.wt).toFixed(2) + ' kg';
  }

  function buildHold(list) {
    var h = WF.state.holdList();
    if (!h.length) {
      list.innerHTML = '<div class="wh-empty">鱼护是空的。<br>钓到的鱼、潜下去摸到的杂物都会先放这儿，去鱼市卖掉才有钱。</div>';
      return;
    }
    list.innerHTML = h.map(function (it) {
      var rk = WF.RARITY[it.r] || WF.RARITY[0];
      var size = rowSize(it);
      var act = it.k === 'fish'
        ? '<span class="wh-row-acts">' +
            '<button class="wh-row-btn" data-act="look" data-u="' + it.u + '">捧起来看</button>' +
            '<button class="wh-row-btn ghost" data-act="keep" data-u="' + it.u + '">收进收藏室</button>' +
          '</span>'
        : '';
      return '<div class="wh-row">' +
        '<span class="wh-dot" style="background:' + rk.color + '"></span>' +
        '<b>' + rowName(it) + '</b>' +
        '<span class="wh-row-sub">' + size + '</span>' +
        '<span class="wh-row-val">¥' + it.val + '</span>' +
        act +
        '</div>';
    }).join('');
  }

  /* ---------------- 收藏室 ---------------- */
  function buildCol(list) {
    var c = WF.state.collectionList ? WF.state.collectionList() : [];
    if (!c.length) {
      list.innerHTML = '<div class="wh-empty">收藏室是空的。<br>在鱼护里挑一条舍不得卖的鱼，点「收进收藏室」，' +
        '它就一直摆在架子上——随时能捧起来看，联机时还能拿给对面看。</div>';
      return;
    }
    list.innerHTML = c.map(function (it) {
      var rk = WF.RARITY[it.r] || WF.RARITY[0];
      var size = rowSize(it);
      return '<div class="wh-row">' +
        '<span class="wh-dot" style="background:' + rk.color + '"></span>' +
        '<b>' + rowName(it) + '</b>' +
        '<span class="wh-row-sub">' + size + '</span>' +
        '<span class="wh-row-val">¥' + it.val + '</span>' +
        '<span class="wh-row-acts">' +
        '<button class="wh-row-btn" data-act="look" data-u="' + it.u + '">捧起来看</button>' +
        '<button class="wh-row-btn ghost" data-act="take" data-u="' + it.u + '">拿回鱼护</button>' +
        '</span>' +
        '</div>';
    }).join('');
  }

  /* 行内按钮：捧起来看会先关掉仓库，再进捧鱼视角 */
  function holdRowFish(uid) {
    var it = null, all = (WF.state.holdList() || []).concat(WF.state.collectionList ? WF.state.collectionList() : []);
    for (var i = 0; i < all.length; i++) if (all[i] && all[i].u === uid) it = all[i];
    if (!it) return;
    var fi = WF.handhold && WF.handhold.findFish ? WF.handhold.findFish(it.id) : null;
    if (!fi) return;
    W.close();
    setTimeout(function () {
      WF.handhold.open(fi, { len: it.len, wt: it.wt, r: it.r, val: it.val, name: it.name });
    }, 140);
  }

  /* ---------------- 右侧摘要 ---------------- */
  function buildSide() {
    var side = $('whSide');
    if (!side) return;
    var s = WF.state;
    var rod = s.rodData(), bait = s.baitData();
    side.innerHTML =
      '<div class="wh-now">' +
      '<div class="wh-now-row"><i>竿</i><b>' + rod.name + '</b></div>' +
      '<div class="wh-now-row"><i>饵</i><b>' + bait.name + ' ×' + s.baitCount() + '</b></div>' +
      '<div class="wh-now-row"><i>护</i><b>' + s.holdCount() + ' 件 · 估价 ¥' + WF.util.formatMoney(s.holdTotal()) + '</b></div>' +
      '<div class="wh-now-row"><i>藏</i><b>' + (s.collectionCount ? s.collectionCount() : 0) + ' 件 · 摆着不卖</b></div>' +
      '</div>' +
      '<div class="wh-note">仓库只负责换装备：竿和饵点一下就能换上。卖东西要去<b>鱼市</b>，跟客人谈价才成交。' +
      '舍不得卖的鱼可以点「收进<b>收藏室</b>」，它就一直能捧起来看。</div>' +
      '<button class="wh-go" id="whGoMarket">去鱼市卖货 →</button>';
    var go = $('whGoMarket');
    if (go) go.onclick = function () { WF.audio.click(); W.close(); if (WF.market) WF.market.open(); };
  }

  W.init = function () {
    document.querySelectorAll('#wareScreen .tab').forEach(function (b) {
      b.onclick = function () {
        WF.audio.click();
        tab = b.getAttribute('data-wtab');
        document.querySelectorAll('#wareScreen .tab').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active');
        W.build();
      };
    });
    /* 行内按钮：捧起来看 / 收进收藏室 / 拿回鱼护 */
    var list = $('whList');
    if (list) list.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.wh-row-btn') : null;
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      var uid = b.getAttribute('data-u'), act = b.getAttribute('data-act');
      if (act === 'look') { WF.audio.click(); holdRowFish(uid); return; }
      if (act === 'keep') {
        var r = WF.state.collectFromHold(uid);
        WF.audio.click();
        if (!r.ok) { WF.ui.toast(r.why === 'full' ? '收藏室满了（24 条），先拿回鱼护放几条' : '这条鱼不在鱼护里了', 2000); return; }
        WF.ui.toast('收进收藏室了 · 这条不再出售', 2000);
        W.build();
        return;
      }
      if (act === 'take') {
        var it = WF.state.uncollect(uid);
        WF.audio.click();
        if (it) { WF.ui.toast('拿回鱼护，可以拿去鱼市卖了', 2000); W.build(); }
        return;
      }
    });
  };
})();
