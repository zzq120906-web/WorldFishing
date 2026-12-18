/* ============================================================
   存档与进度
   ============================================================ */
(function () {
  var KEY = 'worldfishing_save_v1';

  var DEF = {
    coins: 180,
    xp: 0,
    rod: 'bamboo',
    ownedRods: { bamboo: 1 },
    bait: 'corn',
    /* 开局口袋里只有三粒玉米粒 —— 三粒，不是三种。
       为什么这么抠：饵是唯一能"消耗掉钱"的东西，开局给多了，"买饵"这件事就没有分量了。
       三粒刚好够你摸清抛竿/收线/搏鱼，钓上两三条普通鱼换回二十几粒，经济才转得起来。 */
    baits: { corn: 3 },
    unlocked: { zhoushan: 1 },
    codex: {},
    /* 鱼护：钓上来的鱼先放这儿，去鱼市卖掉才算钱。k='fish' 是鱼，k='loot' 是潜水摸到的杂物 */
    hold: [],
    /* 收藏室：从鱼护里挑出来"摆着不卖"的鱼。不占鱼护位置、卖不掉，
       唯一的用处就是随时捧起来看、在联机时拿给对面看 */
    collection: [],
    /* 沉船打捞：坐标是"免费开一箱"的券，靠钓鱼随机掉落；badges 是船徽收藏 */
    salvageTickets: 0,
    salvagePity: 0,
    salvageCount: 0,
    badges: {},
    /* 打捞三种全新收藏：
       relics 遗物 —— id → 品相（0 残损 / 1 完好）；卖掉就从这里删掉，将来还能再捞到
       mods   改装件 —— id → 1，永久生效
       pages  航海日志 —— id → 1 */
    relics: {},
    mods: {},
    pages: {},
    charts: {},      /* 藏宝图残片 id → 1，集齐能在打捞站开暗舱 */
    letters: {},     /* 船员的信 id → 1，集齐给遗物完好率加成 */
    salvageLog: [],
    stats: { casts: 0, catches: 0, escapes: 0, snaps: 0, bestWt: 0, bestLen: 0, playtime: 0, sold: 0, earned: 0, dives: 0 },
    settings: { quality: 'high', volume: 0.7, shadows: true }
  };

  var S = WF.state = {};

  function deepish(dst, src) {
    for (var k in src) {
      if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k])) {
        dst[k] = dst[k] && typeof dst[k] === 'object' ? dst[k] : {};
        deepish(dst[k], src[k]);
      } else if (Array.isArray(src[k])) {
        if (!Array.isArray(dst[k])) dst[k] = src[k].slice();
      } else if (dst[k] === undefined) {
        dst[k] = src[k];
      }
    }
    return dst;
  }

  S.data = JSON.parse(JSON.stringify(DEF));

  S.load = function () {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) S.data = deepish(JSON.parse(raw), JSON.parse(JSON.stringify(DEF)));
    } catch (e) { console.warn('存档读取失败', e); }
    return S.data;
  };

  S.save = function () {
    try { localStorage.setItem(KEY, JSON.stringify(S.data)); } catch (e) { }
  };

  S.reset = function () {
    S.data = JSON.parse(JSON.stringify(DEF));
    S.save();
  };

  S.rodData = function () { return WF.ROD_BY_ID[S.data.rod] || WF.RODS[0]; };
  S.baitData = function () { return WF.BAIT_BY_ID[S.data.bait] || WF.BAITS[0]; };
  S.baitCount = function (id) { return S.data.baits[id || S.data.bait] || 0; };

  S.coins = function () { return S.data.coins; };
  S.addCoins = function (n) { S.data.coins = Math.max(0, Math.round(S.data.coins + n)); S.save(); };
  S.spend = function (n) {
    if (S.data.coins < n) return false;
    S.data.coins -= n; S.save(); return true;
  };

  S.buyRod = function (id) {
    var r = WF.ROD_BY_ID[id];
    if (!r || S.data.ownedRods[id]) return false;
    if (!S.spend(r.price)) return false;
    S.data.ownedRods[id] = 1;
    S.save();
    return true;
  };
  S.ownsRod = function (id) { return !!S.data.ownedRods[id]; };
  S.equipRod = function (id) {
    if (!S.data.ownedRods[id]) return false;
    S.data.rod = id; S.save(); return true;
  };

  S.buyBait = function (id, n) {
    var b = WF.BAIT_BY_ID[id];
    if (!b) return false;
    n = n || 1;
    if (!S.spend(b.price * n)) return false;
    S.data.baits[id] = (S.data.baits[id] || 0) + n;
    S.save();
    return true;
  };
  S.equipBait = function (id) {
    if (!S.data.baits[id]) return false;
    S.data.bait = id; S.save(); return true;
  };
  S.useBait = function () {
    var id = S.data.bait;
    if (!S.data.baits[id]) return false;
    S.data.baits[id]--;
    S.save();
    return true;
  };
  /* 收竿时把这一粒饵"捡回来"（只有一半概率能捡到，见 fishing.cancel） */
  S.returnBait = function (id) {
    id = id || S.data.bait;
    S.data.baits[id] = (S.data.baits[id] || 0) + 1;
    S.save();
    return true;
  };

  /* 等级 */
  S.xpForLevel = function (lv) { return Math.round(120 * Math.pow(lv - 1, 1.85)); };
  S.level = function () {
    var lv = 1;
    while (lv < 40 && S.data.xp >= S.xpForLevel(lv + 1)) lv++;
    return lv;
  };
  S.levelInfo = function () {
    var lv = S.level();
    var cur = S.xpForLevel(lv), nxt = S.xpForLevel(lv + 1);
    return { level: lv, cur: S.data.xp - cur, need: Math.max(1, nxt - cur), pct: (S.data.xp - cur) / Math.max(1, nxt - cur) };
  };
  S.addXp = function (n) {
    var before = S.level();
    S.data.xp += n;
    S.save();
    return S.level() > before ? S.level() : 0;
  };

  /* 图鉴 */
  S.codexOf = function (id) { return S.data.codex[id]; };
  S.hasCaught = function (id) { return !!S.data.codex[id]; };
  S.codexCount = function () { return Object.keys(S.data.codex).length; };

  S.recordCatch = function (fi, size) {
    var rec = S.data.codex[fi.id];
    /* 老存档里图鉴是 { id: true } 的布尔表，读进来不是对象：
       直接当新记录重写，否则 n++ / len 赋值全都落空，图鉴里永远是 0 */
    var first = !rec || typeof rec !== 'object';
    if (first) rec = S.data.codex[fi.id] = { n: 0, len: 0, wt: 0 };
    rec.n++;
    var newLen = size.len > rec.len, newWt = size.wt > rec.wt;
    rec.len = Math.max(rec.len, size.len);
    rec.wt = Math.max(rec.wt, size.wt);
    S.data.stats.catches++;
    S.data.stats.bestWt = Math.max(S.data.stats.bestWt, size.wt);
    S.data.stats.bestLen = Math.max(S.data.stats.bestLen, size.len);
    var val = WF.fishValue(fi, size);
    var xp = Math.round(9 + fi.rarity * 16 + Math.sqrt(size.wt) * 3.2);
    var lvUp = S.addXp(xp);
    /* 钓到不直接给钱：鱼先进鱼护，去鱼市跟客人谈价卖掉才算收入 */
    var item = S.addHold({
      k: 'fish', id: fi.id, name: fi.name, r: fi.rarity,
      len: size.len, wt: size.wt, val: val
    });
    /* 记下"最近一条"，退出收获卡后要拿在手里看（第一人称检视用） */
    S.data.lastCatch = { id: fi.id, name: fi.name, r: fi.rarity, len: size.len, wt: size.wt, u: item ? item.u : '' };
    S.save();
    return {
      first: first, newLen: newLen, newWt: newWt, coins: 0, value: val, xp: xp,
      levelUp: lvUp, best: rec, item: item, full: !item
    };
  };

  /* 图鉴里有没有这一种（有记录即算，老存档的 true 也算） */
  S.codexHas = function (id) { return !!S.data.codex[id]; };

  /* ---------- 鱼护 ---------- */  S.HOLD_MAX = 40;
  S.addHold = function (o) {
    if (!S.data.hold) S.data.hold = [];
    if (S.data.hold.length >= S.HOLD_MAX) return null;
    var it = {
      u: 'h' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36),
      k: o.k || 'fish', id: o.id || '', name: o.name || '鱼', r: o.r || 0,
      len: o.len || 0, wt: o.wt || 0, val: Math.max(0, Math.round(o.val || 0)),
      ts: Date.now()
    };
    S.data.hold.push(it);
    S.save();
    return it;
  };
  S.holdList = function () { return (S.data.hold || []).slice(); };
  S.holdCount = function () { return (S.data.hold || []).length; };
  S.holdTotal = function () {
    var h = S.data.hold || [], v = 0;
    for (var i = 0; i < h.length; i++) v += h[i].val;
    return v;
  };
  S.removeHold = function (uid) {
    var h = S.data.hold || [];
    for (var i = 0; i < h.length; i++) if (h[i].u === uid) { h.splice(i, 1); S.save(); return true; }
    return false;
  };
  S.sellHold = function (uid, price) {
    var h = S.data.hold || [];
    for (var i = 0; i < h.length; i++) {
      if (h[i].u !== uid) continue;
      var p = Math.max(0, Math.round(price));
      h.splice(i, 1);
      S.data.coins += p;
      S.data.stats.sold = (S.data.stats.sold || 0) + 1;
      S.data.stats.earned = (S.data.stats.earned || 0) + p;
      S.save();
      return p;
    }
    return 0;
  };

  /* ---------------- 收藏室 ---------------- */
  var COL_MAX = 24;
  S.collectionList = function () { return (S.data.collection || []).slice(); };
  S.collectionCount = function () { return (S.data.collection || []).length; };
  /* 从鱼护里挑一条鱼进收藏室：原件离开鱼护，不能再卖钱 */
  S.collectFromHold = function (uid) {
    var d = S.data, h = d.hold || [];
    if (!Array.isArray(d.collection)) d.collection = [];
    if (d.collection.length >= COL_MAX) return { ok: false, why: 'full' };
    for (var i = 0; i < h.length; i++) {
      if (h[i].u !== uid || h[i].k !== 'fish') continue;
      var it = h.splice(i, 1)[0];
      it.collectedAt = Date.now();
      d.collection.push(it);
      S.save();
      return { ok: true, item: it };
    }
    return { ok: false, why: 'missing' };
  };
  S.uncollect = function (uid) {
    var d = S.data, c = d.collection || [];
    for (var i = 0; i < c.length; i++) {
      if (c[i].u !== uid) continue;
      var it = c.splice(i, 1)[0];
      if (!Array.isArray(d.hold)) d.hold = [];
      d.hold.push(it);
      S.save();
      return it;
    }
    return null;
  };

  /* 区域 */
  S.regionUnlocked = function (id) { return !!S.data.unlocked[id]; };
  S.unlockRegion = function (id) {
    var r = WF.REGION_BY_ID[id];
    if (!r) return false;
    if (S.regionUnlocked(id)) return true;
    if (!S.spend(r.unlock)) return false;
    S.data.unlocked[id] = 1;
    S.save();
    return true;
  };

  S.sellAllBaitValue = function () { return 0; };

  /* ---------------- 沉船打捞 ---------------- */
  S.addTicket = function (n) {
    S.data.salvageTickets = Math.max(0, (S.data.salvageTickets || 0) + (n || 1));
    S.save();
    return S.data.salvageTickets;
  };
  S.takeTicket = function () {
    if (!(S.data.salvageTickets > 0)) return false;
    S.data.salvageTickets--;
    S.save();
    return true;
  };
  S.hasBadge = function (id) { return !!S.data.badges[id]; };
  S.addBadge = function (id) {
    if (S.data.badges[id]) return false;
    S.data.badges[id] = 1;
    S.save();
    return true;
  };
  S.badgeCount = function () { return Object.keys(S.data.badges || {}).length; };

  /* ---------------- 打捞收藏：遗物 / 改装 / 日志 ---------------- */
  /* 品相：-1 没有，0 残损，1 完好。已经是完好时再给完好就算重复。 */
  S.relicQ = function (id) {
    var r = S.data.relics || {};
    return r[id] === undefined ? -1 : r[id];
  };
  S.setRelic = function (id, q) {
    if (!S.data.relics) S.data.relics = {};
    var cur = S.relicQ(id);
    if (cur >= q) return 'dup';
    S.data.relics[id] = q;
    S.save();
    return cur < 0 ? 'new' : 'better';
  };
  S.sellRelic = function (id) {
    var q = S.relicQ(id);
    if (q < 0) return 0;
    var def = WF.RELIC_BY_ID[id];
    if (!def) return 0;
    var v = q >= 1 ? def.good : def.bad;
    delete S.data.relics[id];
    S.addCoins(v);
    return v;
  };
  S.relicCount = function () { return Object.keys(S.data.relics || {}).length; };
  S.relicFull = function () {
    return S.relicCount() >= WF.RELICS.length;
  };

  S.modOwned = function (id) { return !!(S.data.mods || {})[id]; };
  S.addMod = function (id) {
    if (!S.data.mods) S.data.mods = {};
    if (S.data.mods[id]) return false;
    S.data.mods[id] = 1;
    S.save();
    return true;
  };
  S.modCount = function () { return Object.keys(S.data.mods || {}).length; };

  S.hasPage = function (id) { return !!(S.data.pages || {})[id]; };
  S.addPage = function (id) {
    if (!S.data.pages) S.data.pages = {};
    if (S.data.pages[id]) return false;
    S.data.pages[id] = 1;
    S.save();
    return true;
  };
  S.pageCount = function () { return Object.keys(S.data.pages || {}).length; };

  /* 藏宝图残片 / 船员的信：两张新收集品，打捞站里集齐能开暗舱、能长线读故事 */
  S.hasChart = function (id) { return !!(S.data.charts || {})[id]; };
  S.addChart = function (id) {
    if (!S.data.charts) S.data.charts = {};
    if (S.data.charts[id]) return false;
    S.data.charts[id] = 1;
    S.save();
    return true;
  };
  S.chartCount = function () { return Object.keys(S.data.charts || {}).length; };
  S.chartFull = function () { return S.chartCount() >= (WF.CHARTS || []).length; };
  /* 按图进暗舱会一次性用掉整套残片：图是"钥匙"，用完要重新捞 */
  S.consumeCharts = function () {
    S.data.charts = {};
    S.save();
  };

  S.hasLetter = function (id) { return !!(S.data.letters || {})[id]; };
  S.addLetter = function (id) {
    if (!S.data.letters) S.data.letters = {};
    if (S.data.letters[id]) return false;
    S.data.letters[id] = 1;
    S.save();
    return true;
  };
  S.letterCount = function () { return Object.keys(S.data.letters || {}).length; };
  /* 集齐所有信：以后捞到的遗物更容易是完好品相（+8% 判定） */
  S.letterLuck = function () {
    var all = (WF.LETTERS || []).length || 1;
    return S.letterCount() >= all ? 0.08 : 0;
  };

  S.pushSalvageLog = function (o) {
    if (!S.data.salvageLog) S.data.salvageLog = [];
    S.data.salvageLog.unshift(o);
    if (S.data.salvageLog.length > 24) S.data.salvageLog.length = 24;
    S.save();
  };
})();
