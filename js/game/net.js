/* ============================================================
   联机 · 5 位房间码 + 点对点直连
   ------------------------------------------------------------
   这个游戏是纯静态页面（GitHub Pages），没有自己的后端。
   所以"把人凑到一起"这一步借用 PeerJS 公共信令云
   （0.peerjs.com，浏览器直连即可，国内外都通）：
   房主登记一个 5 位码 → 朋友输码 → 两边的浏览器被介绍到一起，
   之后走位、手里的鱼、互相看鱼，全部是两边浏览器直连，
   不经过任何服务器，也不要求在同一个 Wi-Fi 下。
   ICE 用几个能用的 STUN 探路，再用 openrelay 的 TURN 兜底，
   这样即使两边都躲在"对称 NAT"后面也能打通。
   ============================================================ */
(function () {
  var N = WF.net = {};
  var U = WF.util;
  var $ = function (id) { return document.getElementById(id); };

  var ICE = [
    { urls: 'stun:stun.miwifi.com:3478' },
    { urls: 'stun:stun.chat.bilibili.com:3478' },
    { urls: 'stun:stun.l.google.com:19302' },
    /* 兜底中继：两边都是对称 NAT 时，光靠 STUN 打不通，走这里转一手 */
    { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
    { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' }
  ];

  /* 信令走 PeerJS 公共云（0.peerjs.com）：它只负责把两边"介绍"到一起，
     介绍完之后走位同步、互相看鱼全是浏览器之间的直连，不过任何服务器。
     房间码只是 5 位，因为 PeerJS 允许我们自定义 id。 */
  var SIGNAL = { host: '0.peerjs.com', port: 443, path: '/', secure: true, key: 'peerjs' };
  var CODE_CH = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';   // 去掉 0/O/1/I，念出来不会听错

  var peerObj = null;              // PeerJS 的信令连接
  var conn = null;                 // 直连的数据通道
  var roomCode = null;
  var role = null;                 // 'host' | 'guest'
  var open = false;
  var peer = null;                 // { name, pos, yaw, fishId, fishInfo, holding, region, inShop }
  var avatar = null;               // 对方的替身
  var myName = '钓友';
  var sendT = 0, hbT = 0;
  var showUntil = 0;
  var cardTimer = 0;
  var whoT = 0;

  N.connected = false;

  /* ---------------- 房间码 ---------------- */
  function makeCode(n) {
    var s = '';
    for (var i = 0; i < (n || 5); i++) s += CODE_CH.charAt(Math.floor(Math.random() * CODE_CH.length));
    return s;
  }
  function pidOf(code) { return 'wfsh' + String(code || '').toUpperCase(); }
  function cleanCode(s) { return String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 5); }

  function hasPeerJs() { return typeof window.Peer === 'function'; }

  function peerOpts(extra) {
    var o = { debug: 0, host: SIGNAL.host, port: SIGNAL.port, path: SIGNAL.path, secure: SIGNAL.secure, key: SIGNAL.key,
      config: { iceServers: ICE }, pingInterval: 6000 };
    if (extra) for (var k in extra) o[k] = extra[k];
    return o;
  }

  /* ---------------- 两条信令通道 ----------------
     一条是 PeerJS 公共云（0.peerjs.com），一条是公共 MQTT 代理（EMQX）。
     国内网络有时会卡住其中一条，所以房主两条同时挂着等，客人先走 PeerJS，
     走不通就自动换 MQTT——玩家只需要记住那 5 位码，不用管底下走了哪条。 */
  var stage = '';                   // 面板上那行状态字用
  var mqHostState = null;           // 房主那条 MQTT 通道
  var mqGuest = null;               // 客人那条 MQTT 通道 + 它的 pc

  var MQTT_URL = 'wss://broker.emqx.io:8084/mqtt';

  /* ---- 极简 MQTT 3.1.1 over WebSocket（只会 connect/sub/pub/ping） ---- */
  function Mqtt(url, onMsg) {
    var self = { ready: false, closed: false, onReady: null };
    var ws = null, buf = new Uint8Array(0), pid = 1, ping = 0;
    var te = new TextEncoder(), td = new TextDecoder();

    function encStr(s) {
      var b = te.encode(s), out = new Uint8Array(b.length + 2);
      out[0] = (b.length >> 8) & 255; out[1] = b.length & 255;
      out.set(b, 2);
      return out;
    }
    function cat(list) {
      var n = 0, i;
      for (i = 0; i < list.length; i++) n += list[i].length;
      var out = new Uint8Array(n), o = 0;
      for (i = 0; i < list.length; i++) { out.set(list[i], o); o += list[i].length; }
      return out;
    }
    function pack(type, body) {
      var rl = [], x = body.length;
      do { var d = x % 128; x = Math.floor(x / 128); if (x > 0) d |= 128; rl.push(d); } while (x > 0);
      return cat([new Uint8Array([type].concat(rl)), body]);
    }
    function raw(b) { try { ws.send(b); } catch (e) { } }

    try { ws = new WebSocket(url, ['mqtt']); } catch (e) { self.closed = true; return self; }
    ws.binaryType = 'arraybuffer';

    ws.onopen = function () {
      /* CONNECT：协议名 MQTT / 级别 4 / clean session / keepalive 60 */
      var vh = new Uint8Array([0, 4, 77, 81, 84, 84, 4, 0x02, 0, 60]);
      raw(pack(0x10, cat([vh, encStr('wfm' + Math.random().toString(36).slice(2, 12))])));
    };
    ws.onerror = function () { self.closed = true; };
    ws.onclose = function () { self.ready = false; self.closed = true; if (self.onClose) self.onClose(); };
    ws.onmessage = function (ev) {
      buf = cat([buf, new Uint8Array(ev.data)]);
      while (buf.length >= 2) {
        var type = buf[0] >> 4;
        var i = 1, mult = 1, len = 0, b;
        do {
          if (i >= buf.length) return;
          b = buf[i++]; len += (b & 127) * mult; mult *= 128;
        } while (b & 128);
        if (buf.length < i + len) return;
        var body = buf.slice(i, i + len);
        buf = buf.slice(i + len);
        if (type === 2) {                        /* CONNACK */
          self.ready = true;
          ping = setInterval(function () { raw(new Uint8Array([0xC0, 0])); }, 30000);
          if (self.onReady) self.onReady();
        } else if (type === 3) {                 /* PUBLISH（QoS0） */
          var tl = (body[0] << 8) | body[1];
          var topic = td.decode(body.slice(2, 2 + tl));
          var txt = td.decode(body.slice(2 + tl));
          var obj = null;
          try { obj = JSON.parse(txt); } catch (e) { continue; }
          try { onMsg(topic, obj); } catch (e2) { }
        }
      }
    };

    self.sub = function (topic) {
      var b = cat([new Uint8Array([(pid >> 8) & 255, pid & 255]), encStr(topic), new Uint8Array([0])]);
      pid = (pid % 60000) + 1;
      raw(pack(0x82, b));
    };
    self.pub = function (topic, obj) {
      if (!self.ready) return;
      raw(pack(0x30, cat([encStr(topic), te.encode(JSON.stringify(obj))])));
    };
    self.close = function () {
      clearInterval(ping);
      self.ready = false; self.closed = true;
      try { ws.close(); } catch (e) { }
    };
    return self;
  }

  function newRtc() {
    return new RTCPeerConnection({ iceServers: ICE, iceCandidatePoolSize: 2 });
  }
  function candOf(ev) {
    var c = ev.candidate;
    if (!c) return null;
    return c.toJSON ? c.toJSON() : { candidate: c.candidate, sdpMid: c.sdpMid, sdpMLineIndex: c.sdpMLineIndex };
  }

  /* 把 PeerJS 的数据通道包成本文件通用的 发/收 接口 */
  function wrapPeerConn(c) {
    var h = {
      open: false,
      send: function (o) { try { c.send(o); } catch (e) { } },
      close: function () { try { c.close(); } catch (e) { } }
    };
    c.on('open', function () { h.open = true; c.open = true; adoptConn(h); });
    c.on('data', function (d) {
      var m = d;
      if (typeof d === 'string') { try { m = JSON.parse(d); } catch (e) { return; } }
      if (m && typeof m === 'object') onMsg(m);
    });
    c.on('close', function () {
      h.open = false;
      if (conn === h) { conn = null; setOpen(false); }
      status();
    });
    c.on('error', function () { status(); });
    return h;
  }

  /* 把原生 RTCDataChannel 包成同一套接口 */
  function wrapDc(ch) {
    var h = {
      open: false,
      send: function (o) { try { if (ch.readyState === 'open') ch.send(JSON.stringify(o)); } catch (e) { } },
      close: function () { try { ch.close(); } catch (e) { } }
    };
    ch.onopen = function () { h.open = true; adoptConn(h); };
    ch.onclose = function () {
      h.open = false;
      if (conn === h) { conn = null; setOpen(false); }
      status();
    };
    ch.onmessage = function (ev) {
      var m = null;
      try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m && typeof m === 'object') onMsg(m);
    };
    return h;
  }

  /* 谁先打通算谁的，后来的重复通道直接丢掉 */
  function adoptConn(h) {
    if (conn && conn !== h) { try { h.close(); } catch (e) { } return; }
    conn = h;
    setOpen(true);
    status();
  }

  /* ---------------- 房主的 MQTT 那条线 ---------------- */
  function startMqHost(code) {
    stopMqHost();
    var st = { code: code, ready: false, pc: null, dc: null, answered: false, early: [],
      phase: 'idle', sid: '', dialed: false, guestName: '' };
    mqHostState = st;
    var cli = Mqtt(MQTT_URL, function (topic, m) { onMqHost(cli, st, m); });
    st.cli = cli;
    cli.onReady = function () {
      st.ready = true;
      cli.sub('wf/' + code + '/h');
      status();
    };
    /* 代理偶尔会掉线：还没人进来就重连，房间码不变 */
    cli.onClose = function () {
      if (mqHostState !== st || open) return;
      setTimeout(function () {
        if (mqHostState === st && !open) startMqHost(code);
      }, 1500);
    };
  }
  function stopMqHost() {
    if (!mqHostState) return;
    try { mqHostState.cli.close(); } catch (e) { }
    try { mqHostState.pc && mqHostState.pc.close(); } catch (e) { }
    mqHostState = null;
  }
  function onMqHost(cli, st, m) {
    if (!m || !m.k) return;
    if (open || (conn && conn.open)) {
      /* 房里已经有人了：直接回一句"满员"，客人就不用傻等十几秒 */
      if (m.k === 'hello') cli.pub('wf/' + st.code + '/g', { k: 'busy', n: myName });
      return;
    }
    if (m.k === 'hello') {
      /* 关键修复：上一次没连成 / 上一个客人走了，st.pc 会留在那儿，
         以前这里只在 !st.pc 时才回话，于是第二次敲门房主一点反应都没有。
         现在只要不是"活着的那条连接"，就整个重建。 */
      var sid = m.sid || '';
      var dead = !st.pc || st.pc.connectionState === 'failed' ||
        st.pc.connectionState === 'closed' || st.pc.connectionState === 'disconnected' ||
        (st.sid && sid && sid !== st.sid);
      if (dead && st.pc) {
        try { st.dc && st.dc.close(); } catch (e) { }
        try { st.pc.close(); } catch (e) { }
        st.pc = null; st.dc = null; st.answered = false; st.early = []; st.phase = 'idle';
      }
      if (sid) st.sid = sid;
      /* 房主这边要看得见"有人在敲门"，不然玩家完全不知道对面在等 */
      if (st.phase !== 'knock' && st.phase !== 'offer-sent') {
        st.phase = 'knock';
        st.guestName = m.n || '钓友';
        status();
        WF.ui.toast('有人在敲你的房间 · ' + st.guestName, 2200);
        WF.audio && WF.audio.blip && WF.audio.blip(660, 0.16, 'sine', 0.05);
        setTimeout(function () { if (st.phase === 'knock') { st.phase = 'idle'; status(); } }, 4000);
      }
      /* 立刻回一声"房主在"，客人那边就不用干等 */
      cli.pub('wf/' + st.code + '/g', { k: 'hi', n: myName });
      /* 反向打洞：房主主动连客人。NAT 经常一边能出去另一边出不去，多一条路 */
      if (m.pid && peerObj && peerObj.open && !st.dialed) {
        st.dialed = true;
        try {
          var back = peerObj.connect(m.pid, { reliable: true, serialization: 'json' });
          wrapPeerConn(back);
        } catch (e) { }
      }
      if (!st.pc) {
        st.pc = newRtc();
        st.pc.onicecandidate = function (ev) {
          var c = candOf(ev);
          if (c) cli.pub('wf/' + st.code + '/g', { k: 'cand', c: c });
        };
        st.pc.onconnectionstatechange = function () {
          if (!st.pc) return;
          var cs = st.pc.connectionState;
          if (cs === 'failed' || cs === 'closed') { st.phase = 'idle'; status(); }
        };
        st.dc = wrapDc(st.pc.createDataChannel('wf', { ordered: true }));
        st.pc.createOffer()
          .then(function (o) { return st.pc.setLocalDescription(o); })
          .then(function () {
            st.phase = 'offer-sent';
            status();
            cli.pub('wf/' + st.code + '/g', { k: 'offer', sdp: st.pc.localDescription.sdp });
          })
          .catch(function () { st.phase = 'idle'; });
      } else if (st.pc.localDescription && !st.answered) {
        /* 客人那边可能没收到，再发一遍 offer */
        cli.pub('wf/' + st.code + '/g', { k: 'offer', sdp: st.pc.localDescription.sdp });
      }
      return;
    }
    if (m.k === 'answer' && st.pc && !st.answered) {
      st.answered = true;
      st.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }).then(function () {
        while (st.early.length) { try { st.pc.addIceCandidate(st.early.pop()); } catch (e) { } }
      }).catch(function () { });
      return;
    }
    if (m.k === 'cand' && m.c) {
      if (st.pc && st.pc.remoteDescription) { try { st.pc.addIceCandidate(m.c); } catch (e) { } }
      else if (st.pc) st.early.push(m.c);
    }
  }

  function stopMqGuest() {
    if (!mqGuest) return;
    try { mqGuest.cli.close(); } catch (e) { }
    try { mqGuest.pc && mqGuest.pc.close(); } catch (e) { }
    clearInterval(mqGuest.hello);
    clearInterval(mqGuest.watch);
    mqGuest = null;
  }

  function destroyPeer() {
    try { if (conn) conn.close(); } catch (e) { }
    conn = null;
    stopMqHost();
    stopMqGuest();
    try { if (peerObj) peerObj.destroy(); } catch (e) { }
    peerObj = null;
    roomCode = null;
  }

  /* 客人走了以后，房主那条 MQTT 的 pc 已经废了。以前的代码不回炉，
     下一个人敲门时房主一声不吭——这就是"朋友一直等房主应答"的真凶。 */
  function resetMqHostPc(st) {
    st = st || mqHostState;
    if (!st) return;
    try { st.dc && st.dc.close(); } catch (e) { }
    try { st.pc && st.pc.close(); } catch (e) { }
    st.pc = null; st.dc = null; st.answered = false;
    st.early = []; st.phase = 'idle'; st.sid = ''; st.dialed = false;
  }

  function setOpen(on) {
    if (open === !!on) return;
    open = !!on;
    N.connected = open;
    document.body.classList.toggle('net-on', open);
    if (open) {
      if (!peer) peer = { name: '钓友' };
      hello();
      WF.audio && WF.audio.blip && WF.audio.blip(880, 0.12, 'sine', 0.05);
      WF.ui.toast('连上了 · ' + (peer.name || '钓友') + ' 和你站在同一片水边', 2600);
      if (avatar) avatar.show(true);
    } else {
      if (avatar) avatar.show(false);
      showCardOff();
      /* 房主这边客人断了：把废掉的 pc 回炉，房间继续开着等下一个人 */
      if (role === 'host' && mqHostState) resetMqHostPc();
    }
    if ($('holdShowBtn')) $('holdShowBtn').hidden = !open;
    status();
  }

  /* ---------------- 开房间：PeerJS 与 MQTT 同时挂着 ---------------- */
  N.hostRoom = function () {
    N.leave(true);
    role = 'host';
    failMsg = ''; failUntil = 0;
    var tries = 0;
    return new Promise(function (res, rej) {
      function attempt() {
        tries++;
        var code = makeCode(5);
        var settled = false, mqWatch = 0, watchdog = 0, hp = null;

        roomCode = code;
        stage = 'host-open';
        status();

        function done(how) {
          if (settled) return;
          settled = true;
          clearTimeout(watchdog); clearInterval(mqWatch);
          stage = 'host-wait';
          res({ code: code, how: how });
        }
        function giveUp(e) {
          if (settled) return;
          settled = true;
          clearTimeout(watchdog); clearInterval(mqWatch);
          try { hp && hp.destroy(); } catch (x) { }
          if (peerObj === hp) peerObj = null;
          stopMqHost();
          roomCode = null;
          rej(e || new Error('开房间失败'));
        }

        /* 备用通道先挂上，就绪了也算房间开好 */
        startMqHost(code);
        mqWatch = setInterval(function () {
          if (settled) { clearInterval(mqWatch); return; }
          if (mqHostState && mqHostState.ready) done('mqtt');
        }, 350);

        watchdog = setTimeout(function () {
          giveUp(new Error('两条信令都没连上，检查一下网络再试'));
        }, 15000);

        if (!hasPeerJs()) { status(); return; }   /* 没 PeerJS 就只靠 MQTT */

        try { hp = new Peer(pidOf(code), peerOpts()); } catch (e) { hp = null; }
        if (!hp) { status(); return; }            /* 主通道起不来别拖垮整个房间 */
        peerObj = hp;
        hp.on('error', function (e) {
          var ty = e && e.type;
          if (settled) { if (ty === 'network' || ty === 'disconnected') status(); return; }
          if (ty === 'unavailable-id' && tries < 4) {
            settled = true;
            clearTimeout(watchdog); clearInterval(mqWatch);
            try { hp.destroy(); } catch (x) { }
            stopMqHost();
            return attempt();
          }
          /* PeerJS 这条路断了不要紧，MQTT 还挂着 */
          try { hp.destroy(); } catch (x) { }
          if (peerObj === hp) peerObj = null;
          status();
        });
        hp.on('open', function () {
          hp.on('connection', function (c) { wrapPeerConn(c); status(); });
          hp.on('disconnected', function () {
            if (open) return;
            try { hp.reconnect(); } catch (e) { }
          });
          done('peerjs');
        });
      }
      attempt();
    });
  };

  /* ---------------- 进房间：先 PeerJS，走不通自动换 MQTT ---------------- */
  N.joinRoom = function (raw) {
    var code = cleanCode(raw);
    if (code.length !== 5) return Promise.reject(new Error('房间码是 5 位，比如 K7M2Q'));
    N.leave(true);
    role = 'guest';
    roomCode = code;
    stage = 'race';
    status();
    /* 两条信令同时敲门，谁先开算谁的——不用玩家等一条超时再换来换去 */
    return new Promise(function (res, rej) {
      var done = false, pending = 2, last = null;
      function win(how) {
        if (done) return;
        done = true;
        if (!open) { lose(new Error('房主房里已经有人了 · 等他退出来你再进')); return; }
        /* 房主发现"房里已经有人"会直接把多余的那条通道关掉：留 800 ms 看清楚
           它到底是稳住了还是立刻断了，别让两边都以为连上 */
        setTimeout(function () {
          if (!conn || !open) {
            stage = 'failed'; roomCode = null; status();
            rej(new Error('房主房里已经有人了 · 等他退出来你再进'));
            return;
          }
          if (how === 'peerjs') {
            /* MQTT 那条只是信令，赢家不是它就收掉 */
            stopMqGuest();
          } else {
            try { if (peerObj) peerObj.destroy(); } catch (e) { }
            peerObj = null;
          }
          stage = 'open';
          res(code);
        }, 800);
      }
      function lose(e) {
        last = e;
        if (done) return;
        if (--pending <= 0) {
          stage = 'failed';
          roomCode = null;
          status();
          rej(last || new Error('没连上'));
        }
      }
      joinByPeer(code).then(function () { win('peerjs'); }, lose);
      joinByMqtt(code).then(function () { win('mqtt'); }, lose);
    });
  };

  function joinByPeer(code) {
    return new Promise(function (res, rej) {
      if (!hasPeerJs()) return rej(new Error('没有 PeerJS'));
      var settled = false, knocks = 0, p = null, timer = 0;

      function clear() { clearTimeout(timer); }
      function fail(msg) {
        if (settled) return;
        settled = true; clear();
        try { p && p.destroy(); } catch (e) { }
        if (peerObj === p) peerObj = null;
        rej(new Error(msg));
      }
      function knock() {
        if (settled) return;
        try { p = new Peer(peerOpts()); } catch (e) { p = null; }
        if (!p) { return fail('主通道起不来'); }
        peerObj = p;
        timer = setTimeout(function () { fail('信令超时'); }, 9000);
        p.on('error', function (e) {
          var ty = e && e.type;
          if (ty === 'peer-unavailable') {
            /* 房主那边可能刚开好还没登记完，隔一下再敲 */
            clear();
            try { p.destroy(); } catch (x) { }
            if (settled) return;
            if (knocks++ < 1) { setTimeout(knock, 1200); return; }
            return fail('房间没应答');
          }
          if (ty === 'network') return fail('信令不通');
        });
        p.on('open', function () {
          if (settled) return;
          /* 房主也可能反过来连我（双 NAT 时常有一个方向通），所以这边也要接 */
          p.on('connection', function (rc) {
            wrapPeerConn(rc);
            rc.on('open', function () {
              if (settled) return;
              settled = true; clear();
              stage = 'open';
              res(code);
            });
          });
          var c = p.connect(pidOf(code), { reliable: true, serialization: 'json' });
          wrapPeerConn(c);
          c.on('open', function () {
            if (settled) return;
            settled = true; clear();
            stage = 'open';
            res(code);
          });
        });
      }
      knock();
    });
  }

  function joinByMqtt(code) {
    return new Promise(function (res, rej) {
      var settled = false, pc = null, dcH = null, hello = 0, watch = 0, deadline = 0;
      var early = [];
      var st = { cli: null, pc: null, hello: 0, watch: 0 };
      mqGuest = st;

      var cli = Mqtt(MQTT_URL, function (topic, m) { onMqGuestMsg(m); });
      st.cli = cli;

      function finish(ok, msg) {
        if (settled) return;
        settled = true;
        clearInterval(hello); clearInterval(watch); clearTimeout(deadline);
        if (ok) { res(code); return; }
        stopMqGuest();
        rej(new Error(msg || '备用通道也没打通'));
      }

      function onMqGuestMsg(m) {
        if (!m || !m.k || settled) return;
        if (m.k === 'busy') {
          if (open) return;                 /* 已经打通了就别理这句 */
          finish(false, '房主房里已经有人了 · 等他退出来你再进');
          return;
        }
        if (m.k === 'hi') {
          /* 房主回话了：从"敲门"变成"打洞"，顺手把等的时间放宽 */
          if (stage !== 'mqtt-hole' && stage !== 'open') { stage = 'mqtt-hole'; status(); }
          clearTimeout(deadline);
          deadline = setTimeout(function () {
            finish(false, '房主在线但两边网络打不通，换个网络再试一次');
          }, 16000);
          return;
        }
        if (m.k === 'offer') {
          if (!pc) {
            clearInterval(hello);
            pc = newRtc(); st.pc = pc;
            stage = 'mqtt-hole'; status();
            pc.onicecandidate = function (ev) {
              var c = candOf(ev);
              if (c) cli.pub('wf/' + code + '/h', { k: 'cand', c: c });
            };
            pc.ondatachannel = function (ev) { dcH = wrapDc(ev.channel); };
            pc.onconnectionstatechange = function () {
              if (pc && pc.connectionState === 'failed') finish(false, '两边网络打不通');
            };
          }
          pc.setRemoteDescription({ type: 'offer', sdp: m.sdp }).then(function () {
            while (early.length) { try { pc.addIceCandidate(early.pop()); } catch (e) { } }
            return pc.createAnswer();
          }).then(function (a) {
            return pc.setLocalDescription(a);
          }).then(function () {
            cli.pub('wf/' + code + '/h', { k: 'answer', sdp: pc.localDescription.sdp });
          }).catch(function () { });
          return;
        }
        if (m.k === 'cand' && m.c) {
          if (pc && pc.remoteDescription) { try { pc.addIceCandidate(m.c); } catch (e) { } }
          else if (pc) early.push(m.c);
        }
      }

      cli.onReady = function () {
        cli.sub('wf/' + code + '/g');
        st.sid = Math.random().toString(36).slice(2, 8);
        pingHost();
        hello = setInterval(pingHost, 900);
      };
      /* 每条 hello 都带上自己的会话号 + PeerJS id：房主既能分清是不是同一个客人，
         也能反过来主动连我（很多家庭宽带只允许一个方向打洞） */
      function pingHost() {
        if (settled || !cli.ready) return;
        cli.pub('wf/' + code + '/h', {
          k: 'hello', sid: st.sid, n: myName,
          pid: (peerObj && peerObj.open && peerObj.id) ? peerObj.id : ''
        });
      }

      watch = setInterval(function () {
        if (settled) return;
        if (dcH && dcH.open) finish(true);
      }, 300);

      deadline = setTimeout(function () {
        finish(false, '房间没应答：码对不对？房主是不是关掉房间了？');
      }, 14000);
    });
  }

  N.leave = function (silent) {
    if (!silent && open) send({ t: 'bye' });
    destroyPeer();
    setOpen(false);
    peer = null;
    stage = '';
    if (avatar) avatar.show(false);
    status();
  };

  /* ---------------- 消息 ---------------- */
  function send(obj) {
    if (!conn || !conn.open) return;
    try { conn.send(obj); } catch (e) { }
  }

  function myFish() {
    if (!(WF.handhold && WF.handhold.active)) return null;
    var f = WF.handhold.current && WF.handhold.current();
    return f || null;
  }

  function hello() {
    send({ t: 'hi', n: myName });
    /* 一连上就把自己在哪儿、手里有什么告诉对方 */
    pushState(true);
  }

  function currentFish() {
    var hh = WF.handhold;
    if (!hh || !hh.active) return null;
    var c = hh.current ? hh.current() : null;
    if (!c || !c.fish) return null;
    return { id: c.fish.id, name: c.fish.name, len: c.info && c.info.len, wt: c.info && c.info.wt, r: c.fish.rarity };
  }

  function pushState(force) {
    var w = WF.world;
    if (!w || !w.camera) return;
    var c = w.camera.position;
    var f = currentFish();
    send({
      t: 's',
      n: myName,
      p: [+c.x.toFixed(2), +(c.y - 1.55).toFixed(2), +c.z.toFixed(2)],
      y: +(w.camera.rotation.y || 0).toFixed(3),
      g: (w.region && w.region.id) || '',
      sh: !!(WF.shop && WF.shop.active),
      f: f
    });
  }

  function onMsg(m) {
    if (!m || !m.t) return;
    if (m.t === 'hi') {
      if (!peer) peer = {};
      peer.name = m.n || '钓友';
      if (avatar) avatar.setName(peer.name);
      WF.ui.toast('钓友「' + peer.name + '」接上了', 2400);
      status();
      hello();
      return;
    }
    if (m.t === 's') {
      if (!peer) peer = {};
      peer.name = m.n || peer.name || '钓友';
      peer.pos = m.p;
      peer.yaw = m.y;
      peer.region = m.g;
      peer.inShop = !!m.sh;
      peer.fish = m.f || null;
      if (avatar) {
        avatar.setName(peer.name);
        avatar.sync(peer);
      }
      return;
    }
    if (m.t === 'show') {
      if (!peer) peer = {};
      peer.name = m.n || peer.name || '钓友';
      showCard(peer.name, m.f);
      if (avatar) { avatar.setName(peer.name); avatar.raise(m.f, 12000); }
      roster();
      return;
    }
    if (m.t === 'bye') {
      if (role === 'host' && roomCode) {
        /* 房主绝不能跟着掉房间，否则朋友再进来就是对着空气敲门 */
        conn = null;
        setOpen(false);
        if (mqHostState) {
          resetMqHostPc();
          if (!mqHostState.cli || mqHostState.cli.closed) startMqHost(roomCode);
        }
        if (peerObj && !peerObj.open && peerObj.disconnected) { try { peerObj.reconnect(); } catch (e) { } }
        WF.ui.toast('钓友下线了 · 房间还开着，' + roomCode + ' 等他回来', 2600);
        status();
      } else {
        WF.ui.toast('房主关掉了房间', 2200);
        N.leave();
        if (N.resetPanel) N.resetPanel();
      }
    }
  }

  /* 把自己手里这条鱼拿给对方看 */
  N.showToPeer = function () {
    var f = currentFish();
    if (!open) { WF.ui.toast('还没连上，先去「联机」开个房间', 2200); return false; }
    if (!f) { WF.ui.toast('手上没有鱼，先从鱼护里捧一条', 2200); return false; }
    send({ t: 'show', n: myName, f: f });
    WF.ui.toast('已经把「' + f.name + '」给对面看了', 2200);
    return true;
  };

  function showCard(who, f) {
    if (!f) return;
    var card = $('netShowCard');
    if (!card) return;
    var rk = (WF.RARITY && WF.RARITY[f.r]) || { color: '#cfd7de', name: '普通' };
    $('nsWho').textContent = who || '钓友';
    $('nsName').textContent = f.name || '鱼';
    var len = f.len ? f.len.toFixed(1) + ' cm' : '—';
    var wt = f.wt ? f.wt.toFixed(2) + ' kg' : '—';
    $('nsGeo').textContent = len + ' · ' + wt;
    $('nsRar').textContent = (rk.name || '普通');
    card.style.setProperty('--rar', rk.color);
    card.classList.add('show');
    clearTimeout(cardTimer);
    cardTimer = setTimeout(showCardOff, 8000);
    WF.audio && WF.audio.blip && WF.audio.blip(1046, 0.14, 'triangle', 0.05);
  }
  function showCardOff() {
    var card = $('netShowCard');
    if (card) card.classList.remove('show');
  }

  /* ============================================================
     对方的替身：雨衣 + 帽子 + 一根竿，戴名字牌
     （不做脸、不做手，避免"伪人"感）
     ============================================================ */
  function makeNameSprite(text) {
    var cv = document.createElement('canvas');
    cv.width = 256; cv.height = 64;
    var g = cv.getContext('2d');
    g.clearRect(0, 0, 256, 64);
    g.font = '600 30px "PingFang SC","Microsoft YaHei",sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = 'rgba(0,0,0,.45)';
    var w = Math.min(240, g.measureText(text).width + 26);
    g.fillRect(128 - w / 2, 12, w, 40);
    g.fillStyle = '#f4ead4';
    g.fillText(text, 128, 33);
    var tex = new THREE.CanvasTexture(cv);
    tex.minFilter = THREE.LinearFilter;
    var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sp.scale.set(1.05, 0.26, 1);
    sp.position.y = 2.05;
    return sp;
  }

  function buildAvatar() {
    var w = WF.world;
    if (!w || !w.scene) return null;
    var g = new THREE.Group();

    var coatMat = new THREE.MeshStandardMaterial({ color: 0x35525f, roughness: 0.86, metalness: 0.04 });
    var coat = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.29, 1.0, 14), coatMat);
    coat.position.y = 0.86; coat.castShadow = true; coat.receiveShadow = true;
    g.add(coat);

    var pantsMat = new THREE.MeshStandardMaterial({ color: 0x24343b, roughness: 0.9 });
    [-0.10, 0.10].forEach(function (x) {
      var leg = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.07, 0.72, 8), pantsMat);
      leg.position.set(x, 0.36, 0); leg.castShadow = true; g.add(leg);
    });
    /* 雨靴 */
    [-0.10, 0.10].forEach(function (x) {
      var boot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.24),
        new THREE.MeshStandardMaterial({ color: 0x1b262b, roughness: 0.7 }));
      boot.position.set(x, 0.06, 0.02); g.add(boot);
    });

    var headMat = new THREE.MeshStandardMaterial({ color: 0xc79a76, roughness: 0.75 });
    var head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 12), headMat);
    head.position.y = 1.50; head.castShadow = true; g.add(head);
    /* 帽子：帽檐压得很低，看不到脸 */
    var hatMat = new THREE.MeshStandardMaterial({ color: 0x2a3b42, roughness: 0.85 });
    var brim = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.035, 16), hatMat);
    brim.position.y = 1.585; g.add(brim);
    var crown = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.165, 0.12, 16), hatMat);
    crown.position.y = 1.65; g.add(crown);

    var armMat = coatMat;
    [-1, 1].forEach(function (s) {
      var arm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.62, 8), armMat);
      arm.position.set(s * 0.245, 0.98, 0.06);
      arm.rotation.z = s * 0.12; arm.rotation.x = -0.22;
      arm.castShadow = true; g.add(arm);
    });

    /* 鱼竿：斜插向前 */
    var rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.028, 2.1, 6),
      new THREE.MeshStandardMaterial({ color: 0x6b4b2c, roughness: 0.7 }));
    rod.position.set(0.18, 1.0, 0.42);
    rod.rotation.x = 0.72; rod.rotation.z = -0.10;
    g.add(rod);

    /* 手里的鱼（默认藏着） */
    var fishHolder = new THREE.Group();
    fishHolder.position.set(0, 1.06, 0.30);
    g.add(fishHolder);

    var tag = makeNameSprite('钓友');
    g.add(tag);

    g.visible = false;
    w.scene.add(g);

    var curFishId = null, curFishMesh = null, raiseUntil = 0, showFish = null;
    /* 位置/朝向做插值：8 Hz 的包直接贴上去会一顿一顿，按时间追才顺 */
    var tgPos = new THREE.Vector3(0, 0, 0), tgYaw = 0, gotFirst = false;
    var api = {
      group: g,
      fishHolder: fishHolder,
      show: function (on) { g.visible = !!on; },
      setName: function (n) {
        if (g.userData.lastName === n) return;
        g.userData.lastName = n;
        var old = g.getObjectByName('tag');
        if (old) g.remove(old);
        var sp = makeNameSprite(n || '钓友');
        sp.name = 'tag';
        g.add(sp);
      },
      isRaising: function () { return performance.now() < raiseUntil; },
      raise: function (f, ms) {
        raiseUntil = performance.now() + (ms || 10000);
        showFish = f || null;
        api.setFish(showFish);
        g.visible = true;
        if (!fishHolder.visible) fishHolder.visible = true;
      },
      setFish: function (f) {
        var id = f ? f.id : null;
        if (id === curFishId) return;
        curFishId = id;
        if (curFishMesh) { fishHolder.remove(curFishMesh); curFishMesh = null; }
        if (!f) return;
        var sp = findSpecies(f.id);
        if (!sp || !WF.buildFishMesh) return;
        var mesh = WF.buildFishMesh(sp);
        var L = Math.max(0.26, Math.min(0.62, (f.len || 30) / 100 * 0.55 + 0.16));
        mesh.scale.setScalar(L);
        /* 鱼横着捧在胸前：长轴朝左右，侧身对着别人，才看得清是什么鱼 */
        mesh.rotation.set(0, 0, 0);
        mesh.position.set(0, 0, 0.02);
        fishHolder.add(mesh);
        curFishMesh = mesh;
      },
      sync: function (p) {
        if (!p || !p.pos) return;
        tgPos.set(p.pos[0], Math.max(0.05, p.pos[1]), p.pos[2]);
        /* 相机 yaw 和"人"的朝向差半个圆：不加这一下，对方永远是背对着你的 */
        tgYaw = (p.yaw || 0) + Math.PI;
        if (!gotFirst) {
          gotFirst = true;
          g.position.copy(tgPos);
          g.rotation.y = tgYaw;
        }
        /* 正在给他看鱼的时候，别被这一帧的"空手"状态把鱼擦掉 */
        if (performance.now() < raiseUntil) api.setFish(showFish);
        else api.setFish(p.f || null);

        var raising = performance.now() < raiseUntil;
        fishHolder.position.set(0, raising ? 1.34 : 1.02, raising ? 0.40 : 0.30);
        fishHolder.rotation.set(raising ? -0.12 : 0, raising ? 0 : 0, raising ? 0.10 : 0);
        /* 只在他和我在同一片水域时才站得出来，避免出现"人在别的钓场却飘在眼前" */
        var myRegion = (WF.world && WF.world.region && WF.world.region.id) || '';
        var samePlace = !p.region || !myRegion || p.region === myRegion;
        g.visible = !!(open && !p.inShop && samePlace);
        if (g.visible) roster();
      },
      tick: function (dt, t) {
        if (!g.visible) return;
        /* 按帧时间追目标位置：远处一步跨完，近处慢慢贴，避免抖动 */
        var k = Math.min(1, (dt || 0.016) * 12);
        g.position.lerp(tgPos, k);
        var dy = tgYaw - g.rotation.y;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        g.rotation.y += dy * Math.min(1, (dt || 0.016) * 14);
        g.position.y += Math.sin(t * 1.6) * 0.0008;
        if (curFishMesh) {
          var raising = performance.now() < raiseUntil;
          WF.fishSwing && WF.fishSwing(curFishMesh, t * (raising ? 0.7 : 1.2), 0.03, 0.006);
          if (raising) {
            /* 举着鱼慢慢转个角度，让对面看清侧面和腹部 */
            var sw = Math.sin(t * 0.7) * 0.5;
            curFishMesh.rotation.y = sw;
            fishHolder.position.y = 1.34 + Math.sin(t * 1.1) * 0.012;
          }
        }
      }
    };
    return api;
  }

  function findSpecies(id) {
    var arr = WF.FISH || [];
    for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i];
    return null;
  }

  /* ---------------- 面板 ---------------- */
  var failMsg = '', failUntil = 0;

  /* 房间里都有谁：房主一行、钓友一行，谁手上举着鱼也写清楚 */
  var whoKey = '';
  function roster() {
    var box = $('netWho'), list = $('netWhoList');
    if (!box || !list) return;
    var on = !!(open || (role === 'host' && roomCode));
    if (!on) {
      if (!box.hidden) { box.hidden = true; whoKey = ''; }
      return;
    }
    var otherName = (peer && peer.name) || '钓友';
    var otherFish = (peer && peer.f && peer.f.name) || '';
    var mineFish = '';
    try {
      var c = currentFish();
      if (c) mineFish = c.name || '';
    } catch (e) { }
    var raising = !!(avatar && avatar.isRaising && avatar.isRaising());
    var rows = [];
    if (role === 'host') {
      rows.push({ me: true, tag: '房主', nm: myName, sub: mineFish ? '手上：' + mineFish : '岸边等着' });
      if (open) rows.push({ me: false, tag: '钓友', nm: otherName, sub: raising && otherFish ? '正在给你看：' + otherFish : (otherFish ? '手上：' + otherFish : '在你旁边') });
    } else {
      rows.push({ me: false, tag: '房主', nm: open ? otherName : '（等应答）', sub: raising && otherFish ? '正在给你看：' + otherFish : '就在这片水边' });
      rows.push({ me: true, tag: '我', nm: myName, sub: mineFish ? '手上：' + mineFish : '岸边等着' });
    }
    var key = JSON.stringify(rows);
    if (key === whoKey) { if (box.hidden) box.hidden = false; return; }
    whoKey = key;
    list.innerHTML = rows.map(function (r) {
      return '<div class="nw-row' + (r.me ? ' me' : '') + '">' +
        '<span class="nw-tag">' + r.tag + '</span>' +
        '<b class="nw-nm">' + (r.nm || '钓友') + '</b>' +
        '<i class="nw-sub">' + (r.sub || '') + '</i></div>';
    }).join('');
    box.hidden = false;
  }
  N.roster = roster;

  function status() {
    var el = $('netStatus');
    if (!el) return;
    var cls = 'net-status';
    var txt;
    if (!open && failMsg && Date.now() < failUntil) {
      cls += ' bad';
      txt = '没进去 · ' + failMsg;
      el.className = cls; el.textContent = txt;
      var lv0 = $('netLeave'); if (lv0) lv0.hidden = !(peerObj || open || stage);
      if ($('holdShowBtn')) $('holdShowBtn').hidden = !open;
      var cd0 = $('netCode'); if (cd0) cd0.textContent = roomCode || '——';
      roster();
      return;
    }
    if (open) {
      cls += ' on';
      txt = '已连上 · ' + ((peer && peer.name) || '钓友') + ' 就在你旁边';
    } else if (role === 'host' && roomCode) {
      var st = mqHostState;
      if (st && st.phase === 'knock') {
        cls += ' on';
        txt = '有人在敲门 · ' + (st.guestName || '钓友') + ' 正在进来…';
      } else if (st && st.phase === 'offer-sent') {
        cls += ' on';
        txt = '已给他开门 · 两边正在打洞…';
      } else {
        var mqOk = !!(st && st.ready && st.cli && !st.cli.closed);
        var peerOk = !!(peerObj && peerObj.open);
        if (mqOk && peerOk) txt = '房间开着 · ' + roomCode + ' · 两条通道都挂着，等朋友进来…';
        else if (mqOk || peerOk) txt = '房间开着 · ' + roomCode + ' · ' + (mqOk ? '备用通道' : '主通道') + '挂着，等朋友进来…';
        else {
          cls += ' bad';
          txt = '房间码 ' + roomCode + ' · 两条通道都在重连，等几秒…';
        }
      }
    } else if (stage === 'race') {
      txt = '两条通道同时在敲门，等房主应答…';
    } else if (stage === 'peer-signal') {
      txt = '正在连信令服务器…';
    } else if (stage === 'knock') {
      txt = '敲他家的门，等房主应答…';
    } else if (stage === 'mqtt') {
      txt = '主通道没通，改走备用通道…';
    } else if (stage === 'mqtt-knock') {
      txt = '备用通道：在喊房主…';
    } else if (stage === 'mqtt-hole') {
      txt = '两边在打洞，稍等一两秒…';
    } else if (stage === 'failed') {
      cls += ' bad';
      txt = '没连上：检查 5 位码，或让房主重开一次';
    } else {
      txt = '还没连上';
    }
    el.className = cls;
    el.textContent = txt;
    var lv = $('netLeave');
    if (lv) lv.hidden = !(peerObj || open || stage);
    if ($('holdShowBtn')) $('holdShowBtn').hidden = !open;
    var cd = $('netCode');
    if (cd) cd.textContent = roomCode || '——';
    roster();
  }

  /* 排查用：控制台里 WF.net.debug() 就能看到房主/客人各自的真实状态 */
  N.debug = function () {
    return {
      role: role, code: roomCode, open: open, stage: stage,
      peerOpen: !!(peerObj && peerObj.open),
      mqHost: mqHostState ? {
        ready: mqHostState.ready, phase: mqHostState.phase, sid: mqHostState.sid,
        answered: mqHostState.answered,
        pc: mqHostState.pc ? mqHostState.pc.connectionState : null,
        closed: mqHostState.cli ? mqHostState.cli.closed : null
      } : null,
      mqGuest: mqGuest ? { ready: mqGuest.cli && mqGuest.cli.ready } : null
    };
  };

  N.open = function () {
    WF.ui.show('netScreen');
    WF.main.setPaused(true);
    status();
  };
  N.close = function () {
    WF.ui.hide('netScreen');
    WF.main.setPaused(false);
  };

  N.init = function () {
    myName = (WF.state.data.netName || '').trim() || '钓友';
    /* 手机切到后台会把 WebSocket 掐掉，回来时房间看着还开着其实已经死了。
       回到前台就自查一遍，死了就地重建，房间码不变。 */
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState !== 'visible') return;
      if (role !== 'host' || !roomCode || open) return;
      if (!mqHostState || !mqHostState.cli || mqHostState.cli.closed) startMqHost(roomCode);
      else if (!mqHostState.cli.ready) { try { mqHostState.cli.close(); } catch (e) { } startMqHost(roomCode); }
      if (peerObj && peerObj.disconnected) { try { peerObj.reconnect(); } catch (e) { } }
      status();
    });
    var nm = $('netName');
    if (nm) {
      nm.value = myName;
      nm.addEventListener('change', function () {
        myName = (nm.value || '').trim().slice(0, 10) || '钓友';
        WF.state.data.netName = myName;
        WF.state.save();
        if (open) hello();
      });
    }

    var btnNet = $('btnNet');
    if (btnNet) btnNet.onclick = function () { WF.audio.click(); N.open(); };

    var host = $('netHost'), join = $('netJoin');
    if (host) host.onclick = function () {
      WF.audio.click();
      host.disabled = true;
      var st = $('netStatus');
      if (st) { st.className = 'net-status'; st.textContent = '正在开房间…'; }
      N.hostRoom().then(function (r) {
        $('netActions').hidden = true;
        $('netStep1').hidden = false;
        $('netStep2').hidden = true;
        var cd = $('netCode'); if (cd) cd.textContent = r.code;
        status();
        WF.ui.toast('房间开好了，把 ' + r.code + ' 发给朋友', 3000);
      }).catch(function (e) {
        WF.ui.toast('开房间失败：' + (e.message || e), 3400);
        status();
      }).then(function () { host.disabled = false; });
    };
    if (join) join.onclick = function () {
      WF.audio.click();
      $('netActions').hidden = true;
      $('netStep1').hidden = true;
      $('netStep2').hidden = false;
      var jc = $('netJoinCode');
      if (jc) { jc.value = ''; setTimeout(function () { try { jc.focus(); } catch (e) { } }, 60); }
      status();
    };

    var jcIn = $('netJoinCode');
    if (jcIn) {
      jcIn.addEventListener('input', function () {
        var v = cleanCode(jcIn.value);
        if (jcIn.value !== v) jcIn.value = v;
      });
      jcIn.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); $('netMakeAnswer') && $('netMakeAnswer').click(); }
      });
    }

    var co = $('netCopyOffer');
    if (co) co.onclick = function () {
      WF.audio.click();
      var code = roomCode || '';
      if (!code) return;
      var ok = false;
      if (navigator.clipboard) { navigator.clipboard.writeText(code).then(function () { }, function () { }); ok = true; }
      if (!ok) {
        var ta = document.createElement('textarea');
        ta.value = code; document.body.appendChild(ta); ta.select();
        try { ok = document.execCommand('copy'); } catch (e) { }
        document.body.removeChild(ta);
      }
      WF.ui.toast(ok ? ('已复制房间码 ' + code) : ('房间码是 ' + code + '，手动念给朋友'), 2600);
    };

    var fin = $('netFinish');
    if (fin) fin.onclick = function () { joinByCode(); };

    var mk = $('netMakeAnswer');
    if (mk) mk.onclick = function () { joinByCode(); };

    function joinByCode() {
      var val = cleanCode(($('netJoinCode') || {}).value || '');
      if (val.length !== 5) { WF.ui.toast('房间码是 5 位，比如 K7M2Q', 2400); return; }
      WF.audio.click();
      if (mk) mk.disabled = true;
      var st = $('netStatus');
      if (st) { st.className = 'net-status'; st.textContent = '正在敲他家的门…'; }
      failMsg = ''; failUntil = 0;
      N.joinRoom(val).then(function () {
        status();
      }).catch(function (e) {
        var why = (e && e.message) ? e.message : String(e);
        failMsg = why; failUntil = Date.now() + 12000;
        WF.ui.toast('没进去：' + why, 3600);
        status();
      }).then(function () { if (mk) mk.disabled = false; });
    }

    function resetPanel() {
      N.leave(true);
      $('netActions').hidden = false;
      $('netStep1').hidden = true;
      $('netStep2').hidden = true;
      var cd = $('netCode'); if (cd) cd.textContent = '——';
      var j = $('netJoinCode'); if (j) j.value = '';
      status();
    }
    N.resetPanel = resetPanel;

    var lv = $('netLeave');
    if (lv) lv.onclick = function () {
      WF.audio.click();
      WF.ui.toast('已断开，房间关掉了', 2000);
      resetPanel();
    };

    /* 返回上一步：把面板恢复成"创建 / 加入"两个按钮 */
    document.querySelectorAll('[data-netback]').forEach(function (b) {
      b.onclick = function () { WF.audio.click(); resetPanel(); };
    });

    var hs = $('holdShowBtn');
    if (hs) hs.onclick = function () { WF.audio.click(); N.showToPeer(); };
  };

  /* 每帧：发位置、刷新替身 */
  N.update = function (dt, t) {
    if (!avatar && WF.world && WF.world.scene) avatar = buildAvatar();
    if (avatar) avatar.tick(dt, t || 0);
    /* 房间成员那一栏：半秒刷一次就够，谁在看鱼也能跟上 */
    whoT += dt || 0;
    if (whoT >= 0.4) { whoT = 0; roster(); }
    if (!open) return;
    sendT += dt;
    hbT += dt;
    /* 20 Hz：以前 8 Hz，对方走起来像幻灯片；单包才一百多字节，这点带宽换手感值 */
    if (sendT >= 0.05) { sendT = 0; pushState(); }
    /* 每 2 秒也说一句，防止对方以为掉线 */
    if (hbT >= 2) { hbT = 0; send({ t: 'hi', n: myName }); }
  };
})();
