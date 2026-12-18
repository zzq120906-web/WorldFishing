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

  /* 把 PeerJS 的数据通道包成本文件里通用的"发/收"接口 */
  function bindConn(c) {
    conn = c;
    c.on('open', function () { setOpen(true); status(); });
    c.on('data', function (d) {
      var m = d;
      if (typeof d === 'string') { try { m = JSON.parse(d); } catch (e) { return; } }
      if (m && typeof m === 'object') onMsg(m);
    });
    c.on('close', function () { if (conn === c) conn = null; setOpen(false); status(); });
    c.on('error', function () { status(); });
    c.on('iceStateChanged', function () { status(); });
  }

  function destroyPeer() {
    try { if (conn) conn.close(); } catch (e) { }
    conn = null;
    try { if (peerObj) peerObj.destroy(); } catch (e) { }
    peerObj = null;
    roomCode = null;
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
    }
    if ($('holdShowBtn')) $('holdShowBtn').hidden = !open;
    status();
  }

  /* ---------------- 开房间 / 进房间 ---------------- */
  /* 房主：向信令服务器登记一个 5 位 id，等人来敲 */
  N.hostRoom = function () {
    N.leave(true);
    role = 'host';
    if (!hasPeerJs()) return Promise.reject(new Error('联机模块没加载出来，刷新一下页面'));
    return new Promise(function (res, rej) {
      var tries = 0, settled = false, p = null;
      function attempt() {
        tries++;
        var code = makeCode(5);
        p = new Peer(pidOf(code), peerOpts());
        var watchdog = setTimeout(function () {
          if (settled) return;
          settled = true;
          try { p.destroy(); } catch (e) { }
          rej(new Error('信令服务器没回应，换个网络再试'));
        }, 14000);

        p.on('error', function (e) {
          var ty = e && e.type;
          if (!settled) {
            /* id 撞了：换一个码接着开，不打扰用户 */
            if (ty === 'unavailable-id' && tries < 5) {
              try { p.destroy(); } catch (x) { }
              return attempt();
            }
            settled = true;
            clearTimeout(watchdog);
            try { p.destroy(); } catch (x) { }
            rej(e || new Error('开房间失败'));
            return;
          }
          /* 已经开好房之后的错：只是抖一下，不打断 */
          if (ty === 'network' || ty === 'disconnected') status();
        });

        p.on('open', function () {
          if (settled) return;
          settled = true;
          clearTimeout(watchdog);
          peerObj = p; roomCode = code;
          p.on('connection', function (c) {
            if (conn) { try { c.close(); } catch (e) { } return; }
            bindConn(c);
            status();
          });
          p.on('disconnected', function () {
            /* 信令断了不影响已有直连；若还没人进来，试着连回去继续等 */
            if (open) return;
            try { p.reconnect(); } catch (e) { }
          });
          res({ code: code });
        });
      }
      attempt();
    });
  };

  /* 客人：拿 5 位码去敲房主的门 */
  N.joinRoom = function (raw) {
    var code = cleanCode(raw);
    if (code.length !== 5) return Promise.reject(new Error('房间码是 5 位，比如 K7M2Q'));
    N.leave(true);
    role = 'guest';
    if (!hasPeerJs()) return Promise.reject(new Error('联机模块没加载出来，刷新一下页面'));
    return new Promise(function (res, rej) {
      var done = false;
      var p = new Peer(peerOpts());
      peerObj = p;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        try { p.destroy(); } catch (e) { }
        peerObj = null;
        rej(new Error('房间没找到：码对不对？房主是不是把房间关掉了？'));
      }, 24000);

      function fail(msg) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try { p.destroy(); } catch (e) { }
        peerObj = null;
        rej(new Error(msg));
      }

      p.on('error', function (e) {
        var ty = e && e.type;
        if (ty === 'peer-unavailable') return fail('没找到这个房间，检查一下 5 位码');
        if (ty === 'network') return fail('连不上信令服务器，换个网络再试');
        if (!done) status();
      });

      p.on('open', function () {
        if (done) return;
        var c = p.connect(pidOf(code), { reliable: true, serialization: 'json' });
        bindConn(c);
        c.on('open', function () {
          if (done) return;
          done = true;
          clearTimeout(timer);
          roomCode = code;
          res(code);
        });
        status();
      });
    });
  };

  N.leave = function (silent) {
    if (!silent && open) send({ t: 'bye' });
    destroyPeer();
    setOpen(false);
    peer = null;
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
      if (avatar) { avatar.setName(peer.name); avatar.raise(m.f, 9000); }
      return;
    }
    if (m.t === 'bye') {
      WF.ui.toast('钓友下线了', 2200);
      N.leave();
      if (N.resetPanel) N.resetPanel();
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

    var curFishId = null, curFishMesh = null, raiseUntil = 0;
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
      raise: function (f, ms) {
        raiseUntil = performance.now() + (ms || 8000);
        api.setFish(f);
        g.visible = true;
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
        mesh.rotation.y = Math.PI * 0.5;
        mesh.position.set(0, 0, 0.02);
        fishHolder.add(mesh);
        curFishMesh = mesh;
      },
      sync: function (p) {
        if (!p || !p.pos) return;
        g.position.set(p.pos[0], Math.max(0.05, p.pos[1]), p.pos[2]);
        g.rotation.y = p.yaw || 0;
        api.setFish(p.f || null);
        /* 手上的鱼：举起展示时抬高，平时挂在身前 */
        var raising = performance.now() < raiseUntil;
        fishHolder.position.set(0, raising ? 1.42 : 1.02, raising ? 0.36 : 0.30);
        fishHolder.rotation.x = raising ? -0.5 : 0;
        /* 只在他和我在同一片水域时才站得出来，避免出现"人在别的钓场却飘在眼前" */
        var myRegion = (WF.world && WF.world.region && WF.world.region.id) || '';
        var samePlace = !p.region || !myRegion || p.region === myRegion;
        g.visible = !!(open && !p.inShop && samePlace);
      },
      tick: function (t) {
        if (!g.visible) return;
        g.position.y += Math.sin(t * 1.6) * 0.0008;
        if (curFishMesh) WF.fishSwing && WF.fishSwing(curFishMesh, t * 1.2, 0.03, 0.006);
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
  function status() {
    var el = $('netStatus');
    if (!el) return;
    var cls = 'net-status';
    var txt;
    if (open) {
      cls += ' on';
      txt = '已连上 · ' + ((peer && peer.name) || '钓友') + ' 就在你旁边';
    } else if (role === 'host' && roomCode) {
      txt = '房间开着 · 房间码 ' + roomCode + ' · 等朋友进来…';
    } else if (role === 'guest' && peerObj) {
      txt = '正在敲他家的门…';
    } else {
      txt = '还没连上';
    }
    el.className = cls;
    el.textContent = txt;
    var lv = $('netLeave');
    if (lv) lv.hidden = !(peerObj || open);
    if ($('holdShowBtn')) $('holdShowBtn').hidden = !open;
    var cd = $('netCode');
    if (cd) cd.textContent = roomCode || '——';
  }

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
      N.joinRoom(val).then(function () {
        status();
      }).catch(function (e) {
        WF.ui.toast('没进去：' + (e.message || e), 3600);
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
    if (avatar) avatar.tick(t || 0);
    if (!open) return;
    sendT += dt;
    hbT += dt;
    if (sendT >= 0.12) { sendT = 0; pushState(); }
    /* 每 2 秒也说一句，防止对方以为掉线 */
    if (hbT >= 2) { hbT = 0; send({ t: 'hi', n: myName }); }
  };
})();
