/* ============================================================
   鱼市 · 卖鱼
   钓上来的鱼不给钱，只有在这里卖掉才算收入。
   玩法：点左边一条鱼摊上柜台 → 跟他磨价（抬价 / 让价）→ 价钱合适点卖出。
   客人的耐心有限：还价次数用完，他就只肯给最后那口价。
   让一步价能换好感，之后抬价成功率更高。
   ============================================================ */
(function () {
  var M = WF.market = {};
  M.active = false;
  var U = WF.util;
  var $ = function (id) { return document.getElementById(id); };

  var sel = null;          // 摊在柜台上的那条
  var quotes = {};         // 每条货的当日报价 { price, start, pat, patMax, mood, used, down, opened }

  function money(n) { return '¥' + WF.util.formatMoney(n); }
  function rkOf(r) { return (WF.RARITY && WF.RARITY[r]) || { name: '普通', color: '#cfd7de', stars: 1 }; }

  /* 一条货今日的报价：参考价的 8 折上下浮动，品质越高越好谈 */
  function quoteOf(it) {
    var q = quotes[it.u];
    if (!q) {
      var lo = 0.76 + (it.r || 0) * 0.022;
      var f = lo + Math.random() * 0.14;
      var pat = 3 + Math.round(Math.random() * 2) + ((it.r || 0) >= 3 ? 1 : 0);
      q = quotes[it.u] = {
        price: Math.max(1, Math.round(it.val * Math.min(0.94, f))),
        start: 0,
        pat: pat, patMax: pat,       // 客人的耐心：还几次价就走
        mood: 0.5,                   // 好感：让过价会涨，抬崩了会掉
        used: false, down: false,
        opened: false                // 开场白说过没有
      };
      q.start = q.price;
    }
    return q;
  }

  M.open = function () {
    if (M.active) return;
    if (WF.dive && WF.dive.active) WF.dive.surface();
    if (WF.fishing && WF.fishing.state !== 'idle') {
      WF.ui.toast('先把竿收了再来卖鱼（X 取消钓鱼）', 2000);
      return;
    }
    M.active = true;
    sel = null;
    clearTimers();
    if (WF.stall && WF.stall.enterView) WF.stall.enterView();
    WF.main.setPaused(true);
    WF.ui.show('marketScreen');
    M.build();
  };

  M.close = function () {
    M.active = false;
    sel = null;
    clearTimers();
    WF.ui.hide('marketScreen');
    if (WF.stall && WF.stall.exitView) WF.stall.exitView();
    WF.main.setPaused(false);
  };

  M.build = function () {
    var list = $('mkList');
    if (!list) return;
    var h = WF.state.holdList();
    var c = $('mkCoins'); if (c) c.textContent = money(WF.state.data.coins);
    var hn = $('mkHoldN'); if (hn) hn.textContent = h.length;
    var hv = $('mkHoldV'); if (hv) hv.textContent = money(WF.state.holdTotal());

    if (!h.length) {
      list.innerHTML = '<div class="mk-empty">鱼护空的。<br>去水边钓几条，再回来卖。</div>';
      sayIdle();
      return;
    }
    list.innerHTML = h.map(function (it) {
      var rk = rkOf(it.r);
      var q = quoteOf(it);
      var sub = it.k === 'loot' ? '打捞物' : (it.len.toFixed(1) + ' cm · ' + it.wt.toFixed(2) + ' kg');
      return '<div class="mk-item' + (sel && sel.u === it.u ? ' on' : '') + '" data-u="' + it.u + '">' +
        '<span class="mk-dot" style="background:' + rk.color + '"></span>' +
        '<div class="mk-item-main"><b>' + it.name + '</b><span>' + sub + '</span></div>' +
        '<div class="mk-item-val"><b>' + money(q.price) + '</b><i style="color:' + rk.color + '">' + rk.name + '</i></div>' +
        '</div>';
    }).join('');

    list.querySelectorAll('[data-u]').forEach(function (row) {
      row.onclick = function () {
        var uid = row.getAttribute('data-u');
        var it = null;
        WF.state.holdList().forEach(function (x) { if (x.u === uid) it = x; });
        if (!it) return;
        if (WF.audio && WF.audio.click) WF.audio.click();
        sel = it;
        quoteOf(it);
        M.build();
      };
    });
    say();
  };

  function sayIdle() {
    var t = $('mkTalk');
    if (!t) return;
    t.removeAttribute('data-for');
    t.innerHTML =
      '<div class="mk-cust"><div class="mk-sil"><i></i><u></u></div>' +
      '<div class="mk-bubble">老板，今天有什么好货？</div></div>' +
      '<div class="mk-steps">' +
      '<div class="mk-step"><em>1</em>点左边一条鱼，摊到柜台上</div>' +
      '<div class="mk-step"><em>2</em>跟他磨价：抬价、让价，都行</div>' +
      '<div class="mk-step"><em>3</em>价钱合适了点「卖出」拿钱</div>' +
      '</div>' +
      '<div class="mk-note">客人的耐心看上面那条：还价次数用完，他就只肯给最后那口价了。' +
      '让一步价能换他的好感，之后抬价更容易成。</div>';
  }

  /* ---------------- 客人的台词库 ----------------
     多写几句，是为了让"磨价"这件事有来回：同一个动作他每次说的不一样，
     贵的鱼和普通鱼的口吻也分开。 */
  var LINE = {
    open: [
      '这鱼刚出水的吧？鳞还带着光。',
      '拎过来我掂掂……个体不小啊。',
      '今天码头上人不多，我给的价不算低。',
      '你这一筐我看了，就这条最像样。',
      '这鱼在水里得养了几年吧。',
      '我看看鳃，还红着，够新鲜。',
      '你要是不急着走，咱慢慢说价。',
      '早上刚开秤，图个开门红，你先开个口。',
      '放这儿吧，别蹭掉了鳞，掉了鳞要折价的。',
      '这鱼腥气正，不是捂过的货。'
    ],
    openRare: [
      '哎哟，这条可不常见。你在哪儿弄上来的？',
      '这品相……我一年也碰不上几条。',
      '这鱼我要是收下来，得先想好卖给谁。',
      '你先别开价，让我把眼睛看清。',
      '这种货我一般不还价，今天破个例。'
    ],
    pushOk: [
      '行，就按你说的数，我认了。',
      '……算了，今天缺货，依你。',
      '你倒是会算账。成，加你一点。',
      '这价我没什么赚头，全当交个朋友。',
      '别跟隔壁说这个价，我这是破例。',
      '你说得在理，鱼是好鱼，钱我加。',
      '我掂过了，值这个数。',
      '再抬我可就不干了——这次给你。',
      '你这个嘴，比我还硬。拿去。',
      '好，我加这一口，不能再多了。'
    ],
    pushNo: [
      '太高了，这个数我出手就亏。',
      '你当这是菜市场砍白菜？',
      '我收鱼二十年，你这开口有点悬。',
      '要不再去别家问问，我这儿只能给这些。',
      '价我先压回去，愿意就这个数。',
      '这条鱼的毛病你看不见，我看得见。',
      '别拿个体说事，价是价。',
      '我再让，今天这摊就白摆了。',
      '你这价，我拉回去喂猫都嫌贵。',
      '差不多得了，我也有本钱。'
    ],
    drop: [
      '这就对了，做买卖得留一口给别人。',
      '你爽快，我也不亏待你。',
      '行，我记着你这人，下回好说。',
      '早这样多好，磨这半天。',
      '你让一步，我也让一步。',
      '嗯，这个态度我就愿意多给点。',
      '会做买卖。你这人我记住了。'
    ],
    out: [
      '不谈了，我这儿还等着卸货。',
      '就这个价，爱卖不卖。',
      '你再磨，我可要收摊了。',
      '最后一口价，别再还了。',
      '我耐心有限，后面还有人排队。'
    ],
    deal: [
      '成交。钱点好了，你收着。',
      '爽快。下回有好货还拿来。',
      '拿走吧，这条我留给自己吃。',
      '行了，装筐。',
      '数对了，两清。',
      '好鱼配好价，走吧。'
    ]
  };
  var lastSaid = '';
  function pickLine(arr, name) {
    if (!arr || !arr.length) return '';
    var s = arr[Math.floor(Math.random() * arr.length)];
    if (s === lastSaid && arr.length > 1) return pickLine(arr, name);
    lastSaid = s;
    return name ? s.replace(/\{n\}/g, name) : s;
  }

  /* ---------------- 说话：思考 → 逐字打出 → 放开按钮 ----------------
     以前点一下抬价，价格瞬间就变了，像在跟机器交易。
     现在他先沉默一两秒（气泡里三个点），再一个字一个字说，
     说完按钮才回来——磨价这件事才有时间感。 */
  var busy = false, thinking = false, typing = 0, typeText = '', typeRaf = 0;
  var timers = [];
  function clearTimers() {
    for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]);
    timers.length = 0;
    if (typeRaf) { cancelAnimationFrame(typeRaf); typeRaf = 0; }
    busy = false; thinking = false; typing = 0; typeText = '';
  }
  function later(fn, ms) {
    var id = setTimeout(function () {
      for (var i = 0; i < timers.length; i++) if (timers[i] === id) { timers.splice(i, 1); break; }
      fn();
    }, ms);
    timers.push(id);
    return id;
  }

  /* 逐字上屏：只改气泡里的文本，不重建 DOM（重建会打断动画） */
  function typeOut(text, done) {
    var b = $('mkBubble');
    if (!b) { if (done) done(); return; }
    typeText = text;
    typing = 0;
    var per = 34;      // 每字 34ms，一句二十来个字 ≈ 0.8 秒，加上思考正好两三秒
    var t0 = 0, lastN = 0;
    function step(now) {
      if (!t0) t0 = now;
      var n = Math.min(text.length, Math.floor((now - t0) / per));
      if (n !== lastN) {
        lastN = n;
        typing = n;
        b.textContent = text.slice(0, n);
        b.classList.remove('thinking');
        b.classList.toggle('talking', n < text.length);
      }
      if (n < text.length) {
        typeRaf = requestAnimationFrame(step);
      } else {
        typeRaf = 0;
        b.classList.remove('talking');
        typing = text.length;
        if (done) done();
      }
    }
    typeRaf = requestAnimationFrame(step);
  }

  function speak(text, done, faster) {
    busy = true;
    thinking = true;
    typeText = '';
    renderTalk();
    later(function () {
      thinking = false;
      renderTalk();
      typeOut(text, function () {
        busy = false;
        renderTalk();
        if (done) done();
      });
    }, faster ? 520 : 900 + Math.random() * 700);
  }

  /* 选中一条鱼：骨架只在换鱼时重建，台词/价格/耐心都走 renderTalk 局部更新，
     否则每说一句就重建一次，打字动画会被打断 */
  function say() {
    var t = $('mkTalk');
    if (!t) return;
    if (!sel) { sayIdle(); return; }
    var rk = rkOf(sel.r);
    if (t.getAttribute('data-for') !== sel.u) {
      clearTimers();
      t.setAttribute('data-for', sel.u);
      t.innerHTML =
        '<div class="mk-cust"><div class="mk-sil"><i></i><u></u></div>' +
        '<div class="mk-bubble" id="mkBubble"></div></div>' +
        '<div class="mk-itemhold">' +
        '<div class="mk-holdname" id="mkHn" style="color:' + rk.color + '"></div>' +
        '<div class="mk-holdsub" id="mkHs"></div>' +
        '</div>' +
        '<div class="mk-price"><span>客人现在给</span><b id="mkPb">—</b><i id="mkPref"></i></div>' +
        '<div class="mk-mood"><span>客人耐心</span>' +
        '<div class="mk-mood-bar"><div class="fill" id="mkMoodFill"></div></div>' +
        '<em id="mkMoodTxt"></em></div>' +
        '<div class="mk-btns">' +
        '<button class="mk-btn go" data-act="deal" id="mkDeal"></button>' +
        '<button class="mk-btn" data-act="push" id="mkPush"></button>' +
        '<button class="mk-btn" data-act="drop" id="mkDrop"></button>' +
        '<button class="mk-btn ghost" data-act="no" id="mkNo">换一条</button>' +
        '</div>' +
        '<div class="mk-note" id="mkNote"></div>';
      t.querySelectorAll('[data-act]').forEach(function (b) {
        b.onclick = function () { act(b.getAttribute('data-act')); };
      });
      var q0 = quoteOf(sel);
      if (!q0.opened) {
        q0.opened = true;
        var nm = sel.name;
        var head = pickLine((sel.r || 0) >= 3 ? LINE.openRare : LINE.open, nm);
        speak(head + ' 这条' + nm + '，我先给 ' + money(q0.price) + '。');
      }
    }
    renderTalk();
  }

  function dropPct() { return 7; }

  function renderTalk() {
    if (!sel) return;
    var q = quoteOf(sel);
    var rk = rkOf(sel.r);

    var hn = $('mkHn');
    if (hn) { hn.textContent = sel.name; hn.style.color = rk.color; }
    var hs = $('mkHs');
    if (hs) hs.textContent = sel.k === 'loot' ? '打捞物' : (sel.len.toFixed(1) + ' cm · ' + sel.wt.toFixed(2) + ' kg');
    var pb = $('mkPb');
    if (pb) pb.textContent = money(q.price);
    var pref = $('mkPref');
    if (pref) pref.textContent = '开价 ' + money(q.start) + ' · 参考 ' + money(sel.val);

    var fill = $('mkMoodFill');
    if (fill) fill.style.width = Math.round(U.clamp(q.pat / Math.max(1, q.patMax), 0, 1) * 100) + '%';
    var mt = $('mkMoodTxt');
    if (mt) mt.textContent = q.pat > 0 ? (q.pat + ' / ' + q.patMax) : '不肯让了';

    var deal = $('mkDeal');
    if (deal) { deal.textContent = '卖出 · ' + money(q.price); deal.disabled = busy; }
    var push = $('mkPush');
    if (push) {
      push.textContent = q.pat > 0 ? ('抬价 · 再试一试（还能还 ' + q.pat + ' 次）') : '他不肯再让价了';
      push.disabled = busy || q.pat <= 0;
    }
    var drop = $('mkDrop');
    if (drop) { drop.textContent = '让一步价 · −' + dropPct() + '%（换好感）'; drop.disabled = busy; }
    var no = $('mkNo');
    if (no) no.disabled = busy;

    var b = $('mkBubble');
    if (b) {
      b.classList.toggle('thinking', thinking);
      b.classList.toggle('talking', !thinking && typing > 0 && typing < typeText.length);
      if (thinking) b.textContent = '';
      else if (typeText) b.textContent = typeText.slice(0, typing || typeText.length);
    }

    var note = $('mkNote');
    if (note) {
      note.textContent = q.pat <= 0
        ? '他不再让了。这个价能接受，就点「卖出」。'
        : '抬价有风险：成了多一到两成，崩了他会压回来。让一步价换他的好感，下次抬价更容易成。';
    }
  }

  function act(kind) {
    if (!sel || busy) return;
    var q = quoteOf(sel);
    var nm = sel.name;

    if (kind === 'no') {
      if (WF.audio && WF.audio.click) WF.audio.click();
      clearTimers();
      sel = null;
      M.build();
      return;
    }

    if (kind === 'deal') {
      if (WF.audio && WF.audio.click) WF.audio.click();
      var got = WF.state.sellHold(sel.u, q.price);
      if (WF.audio && WF.audio.coins) WF.audio.coins();
      WF.ui.toast('卖出 ' + money(got) + '（' + nm + '）', 2200);
      delete quotes[sel.u];
      clearTimers();
      sel = null;
      M.build();
      return;
    }

    if (kind === 'drop') {
      /* 让价：主动降一点，换他的好感——之后抬价成功率会明显变高 */
      var before = q.price;
      q.price = Math.max(1, Math.round(q.price * (1 - dropPct() / 100)));
      q.mood = U.clamp(q.mood + 0.30, 0, 1);
      q.down = true;
      if (WF.audio && WF.audio.click) WF.audio.click(0.4);
      speak(pickLine(LINE.drop, nm) + ' ' + money(before) + '，我给你到 ' + money(q.price) + '。');
      return;
    }

    if (kind === 'push') {
      if (q.pat <= 0) {
        speak(pickLine(LINE.out, nm), null, true);
        return;
      }
      q.pat--;
      q.used = true;
      /* 成功率：好感越高越容易谈，品质高的鱼本身也硬气 */
      var p = U.clamp(0.40 + q.mood * 0.34 + (sel.r || 0) * 0.02, 0.18, 0.86);
      var ok = Math.random() < p;
      var after = function () {
        if (q.pat <= 0) later(function () { speak(pickLine(LINE.out, nm), null, true); }, 240);
      };
      if (ok) {
        var add = 0.12 + Math.random() * 0.12;
        q.price = Math.round(q.price * (1 + add));
        q.mood = U.clamp(q.mood - 0.12, 0, 1);
        WF.ui.toast('抬价成功：' + money(q.price), 1500);
        speak(pickLine(LINE.pushOk, nm) + ' ' + money(q.price) + '，不能再高了。', after);
      } else {
        var sub = 0.06 + Math.random() * 0.06;
        q.price = Math.max(1, Math.round(q.price * (1 - sub)));
        q.mood = U.clamp(q.mood - 0.20, 0, 1);
        WF.ui.toast('他压回去了：' + money(q.price), 1500);
        speak(pickLine(LINE.pushNo, nm) + ' 最多 ' + money(q.price) + '。', after);
      }
    }
  }

  /* 一键全卖：参考价的 85%，省事但不讲价 */
  M.dumpAll = function () {
    var h = WF.state.holdList();
    if (!h.length) { WF.ui.toast('鱼护是空的', 1400); return; }
    var total = 0, n = 0;
    for (var i = 0; i < h.length; i++) {
      var it = h[i];
      var p = Math.max(1, Math.round(it.val * 0.85));
      WF.state.sellHold(it.u, p);
      delete quotes[it.u];
      total += p; n++;
    }
    if (WF.audio && WF.audio.coins) WF.audio.coins();
    WF.ui.toast('全部卖出 ' + n + ' 件，进账 ' + money(total), 2600);
    sel = null;
    M.build();
  };

  M.init = function () {
    var d = $('mkDump');
    if (d) d.onclick = function () { if (WF.audio && WF.audio.click) WF.audio.click(); M.dumpAll(); };
  };
})();
