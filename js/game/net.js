/* ============================================================
   联机 · 点对点直连（WebRTC DataChannel）
   ------------------------------------------------------------
   为什么不走服务器：
   这个游戏是纯静态页面（GitHub Pages），没有后端。公网的免费
   WebSocket 中转在国内网络基本连不上，所以用 WebRTC：
   两个人各自在自己浏览器里生成一段"码"，互相贴一次就建起
   一条点对点数据通道，之后所有同步（走位、手里的鱼、给对面看鱼）
   都不经过任何服务器。STUN 只用来探明各自的公网地址。
   ------------------------------------------------------------
   说明：家庭宽带 / 校园网绝大多数能直连；如果两边都是"对称 NAT"
   （部分移动网络），握手会失败，面板上会明确提示。
   ============================================================ */
(function () {
  var N = WF.net = {};
  var U = WF.util;
  var $ = function (id) { return document.getElementById(id); };

  var ICE = [
    { urls: 'stun:stun.miwifi.com:3478' },
    { urls: 'stun:stun.chat.bilibili.com:3478' },
    { urls: 'stun:stun.l.google.com:19302' }
  ];

  var pc = null, dc = null;
  var role = null;                 // 'host' | 'guest'
  var open = false;
  var peer = null;                 // { name, pos, yaw, fishId, fishInfo, holding, region, inShop }
  var avatar = null;               // 对方的替身
  var myName = '钓友';
  var sendT = 0, hbT = 0;
  var showUntil = 0;
  var cardTimer = 0;

  N.connected = false;

  /* ---------------- 码的编解码 ---------------- */
  function enc(obj) {
    var s = JSON.stringify(obj);
    return btoa(unescape(encodeURIComponent(s)));
  }
  function dec(code) {
    var s = code.replace(/\s+/g, '');
    return JSON.parse(decodeURIComponent(escape(atob(s))));
  }

  function waitIce(p) {
    return new Promise(function (res) {
      if (p.iceGatheringState === 'complete') return res();
      var done = false;
      function finish() {
        if (done) return;
        done = true;
        clearTimeout(t);
        p.removeEventListener('icegatheringstatechange', onChange);
        res();
      }
      var t = setTimeout(finish, 3600);
      function onChange() { if (p.iceGatheringState === 'complete') finish(); }
      p.addEventListener('icegatheringstatechange', onChange);
    });
  }

  function newPc() {
    closePc();
    pc = new RTCPeerConnection({ iceServers: ICE, iceCandidatePoolSize: 2 });
    pc.onconnectionstatechange = function () {
      if (!pc) return;
      var st = pc.connectionState;
      if (st === 'connected') setOpen(true);
      else if (st === 'failed' || st === 'disconnected' || st === 'closed') setOpen(false);
      status();
    };
    pc.ondatachannel = function (e) { bindDc(e.channel); };
    return pc;
  }

  function bindDc(ch) {
    dc = ch;
    dc.onopen = function () { setOpen(true); status(); };
    dc.onclose = function () { setOpen(false); status(); };
    dc.onmessage = function (e) {
      var m = null;
      try { m = JSON.parse(e.data); } catch (err) { return; }
      onMsg(m);
    };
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

  function closePc() {
    try { if (dc) dc.close(); } catch (e) { }
    try { if (pc) pc.close(); } catch (e) { }
    dc = null; pc = null;
  }

  /* ---------------- 建房间 ---------------- */
  N.createInvite = function () {
    role = 'host';
    var p = newPc();
    var ch = p.createDataChannel('wf', { ordered: false, maxRetransmits: 0 });
    bindDc(ch);
    return p.createOffer()
      .then(function (o) { return p.setLocalDescription(o); })
      .then(function () { return waitIce(p); })
      .then(function () { return enc({ v: 1, t: 'o', n: myName, sdp: p.localDescription.sdp }); });
  };

  N.acceptInvite = function (code) {
    var d = dec(code);
    if (!d || !d.sdp) throw new Error('这段码不对');
    if (d.n) peer = { name: d.n };
    role = 'guest';
    var p = newPc();
    return p.setRemoteDescription({ type: 'offer', sdp: d.sdp })
      .then(function () {
        var ch = p.createDataChannel('wf', { ordered: false, maxRetransmits: 0 });
        bindDc(ch);
        return p.createAnswer();
      })
      .then(function (a) { return p.setLocalDescription(a); })
      .then(function () { return waitIce(p); })
      .then(function () { return enc({ v: 1, t: 'a', n: myName, sdp: p.localDescription.sdp }); });
  };

  N.finishInvite = function (code) {
    var d = dec(code);
    if (!d || !d.sdp) throw new Error('这段码不对');
    if (d.n) { if (!peer) peer = {}; peer.name = d.n; }
    return pc.setRemoteDescription({ type: 'answer', sdp: d.sdp });
  };

  N.leave = function () {
    send({ t: 'bye' });
    closePc();
    setOpen(false);
    peer = null;
    if (avatar) avatar.show(false);
    status();
  };

  /* ---------------- 消息 ---------------- */
  function send(obj) {
    if (!dc || dc.readyState !== 'open') return;
    try { dc.send(JSON.stringify(obj)); } catch (e) { }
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
        g.visible = !!(open && !p.inShop);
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
    if (open) { cls += ' on'; txt = '已连接 · ' + ((peer && peer.name) || '钓友'); }
    else if (pc && pc.connectionState === 'connecting') { txt = '正在打通线路…'; }
    else if (pc && (pc.connectionState === 'failed' || pc.connectionState === 'disconnected')) {
      cls += ' bad';
      txt = '没打通：两边可能都在"对称 NAT"后面，换个网络（手机热点）再试一次';
    } else { txt = '还没连上'; }
    el.className = cls;
    el.textContent = txt;
    var lv = $('netLeave');
    if (lv) lv.hidden = !(pc || open);
    $('holdShowBtn') && ($('holdShowBtn').hidden = !open);
  }

  function copyText(ta) {
    if (!ta) return;
    ta.removeAttribute('readonly');
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { }
    if (!ok && navigator.clipboard) navigator.clipboard.writeText(ta.value).catch(function () { });
    ta.setAttribute('readonly', 'readonly');
    WF.ui.toast(ok || navigator.clipboard ? '已复制，发给朋友就行' : '长按选全选，手动复制一下', 2400);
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
      N.createInvite().then(function (code) {
        $('netActions').hidden = true;
        $('netStep1').hidden = false;
        $('netStep2').hidden = true;
        $('netOffer').value = code;
        status();
      }).catch(function (e) {
        WF.ui.toast('生成邀请码失败：' + (e.message || e), 3000);
      }).then(function () { host.disabled = false; });
    };
    if (join) join.onclick = function () {
      WF.audio.click();
      $('netActions').hidden = true;
      $('netStep1').hidden = true;
      $('netStep2').hidden = false;
      status();
    };

    var co = $('netCopyOffer');
    if (co) co.onclick = function () { WF.audio.click(); copyText($('netOffer')); };
    var cm = $('netCopyMine');
    if (cm) cm.onclick = function () { WF.audio.click(); copyText($('netMine')); };

    var fin = $('netFinish');
    if (fin) fin.onclick = function () {
      var code = ($('netAnswer').value || '').trim();
      if (!code) { WF.ui.toast('先把回执码贴进来', 2000); return; }
      WF.audio.click();
      try {
        N.finishInvite(code).catch(function (e) { WF.ui.toast('连接失败：' + (e.message || e), 3000); });
      } catch (e) { WF.ui.toast('回执码不对：' + (e.message || e), 3000); }
    };

    var mk = $('netMakeAnswer');
    if (mk) mk.onclick = function () {
      var code = ($('netJoinCode').value || '').trim();
      if (!code) { WF.ui.toast('先把房主的邀请码贴进来', 2000); return; }
      WF.audio.click();
      mk.disabled = true;
      try {
        N.acceptInvite(code).then(function (ans) {
          $('netMine').hidden = false;
          $('netMine').value = ans;
          $('netCopyMine').hidden = false;
          status();
          WF.ui.toast('回执码好了，复制发回给房主', 2600);
        }).catch(function (e) {
          WF.ui.toast('生成回执码失败：' + (e.message || e), 3000);
        }).then(function () { mk.disabled = false; });
      } catch (e) {
        mk.disabled = false;
        WF.ui.toast('邀请码不对：' + (e.message || e), 3000);
      }
    };

    var lv = $('netLeave');
    if (lv) lv.onclick = function () { WF.audio.click(); N.leave(); };

    /* 返回上一步：把面板恢复成"创建 / 加入"两个按钮 */
    document.querySelectorAll('[data-netback]').forEach(function (b) {
      b.onclick = function () {
        WF.audio.click();
        closePc();
        setOpen(false);
        $('netActions').hidden = false;
        $('netStep1').hidden = true;
        $('netStep2').hidden = true;
        var o = $('netOffer'); if (o) o.value = '';
        var a = $('netAnswer'); if (a) a.value = '';
        var j = $('netJoinCode'); if (j) j.value = '';
        var m = $('netMine'); if (m) { m.value = ''; m.hidden = true; }
        var cm = $('netCopyMine'); if (cm) cm.hidden = true;
        status();
      };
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
