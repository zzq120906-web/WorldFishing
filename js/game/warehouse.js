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
  function buildHold(list) {
    var h = WF.state.holdList();
    if (!h.length) {
      list.innerHTML = '<div class="wh-empty">鱼护是空的。<br>钓到的鱼、潜下去摸到的杂物都会先放这儿，去鱼市卖掉才有钱。</div>';
      return;
    }
    list.innerHTML = h.map(function (it) {
      var rk = WF.RARITY[it.r] || WF.RARITY[0];
      var size = it.k === 'loot' ? '打捞物' : (it.len.toFixed(1) + ' cm · ' + it.wt.toFixed(2) + ' kg');
      return '<div class="wh-row">' +
        '<span class="wh-dot" style="background:' + rk.color + '"></span>' +
        '<b>' + it.name + '</b>' +
        '<span class="wh-row-sub">' + size + '</span>' +
        '<span class="wh-row-val">¥' + it.val + '</span>' +
        '</div>';
    }).join('');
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
      '</div>' +
      '<div class="wh-note">仓库只负责换装备：竿和饵点一下就能换上。卖东西要去<b>鱼市</b>，跟客人谈价才成交。</div>' +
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
  };
})();
