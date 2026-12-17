/* ============================================================
   每条鱼自己的检视表演（5–10 秒一段，循环）
   ------------------------------------------------------------
   不是"所有鱼都摆同一个尾巴"：长条鱼会缠、扁鱼会翻过来给你看腹面、
   掠食鱼会甩头、旗鱼会张帆、深水鱼会亮起来、巨物会慢慢张嘴吸气。
   动作由体型（体高/体宽）、鳍型、习性标签和品质共同决定，
   再用鱼 id 的哈希给每条鱼不同的相位、幅度、方向，所以 70 条鱼
   没有两条的表演是一样的。

   本模块只负责"算姿态"和"动鱼身上的零件"：
     · 输出给 handhold 的 pivot 偏移（yaw / pitch / roll / 位移）
     · 直接驱动骨骼（S 形摆动）、尾鳍、背鳍、臀鳍、胸鳍、嘴、鳃盖
   手与鱼是同一套旋转，所以鱼怎么翻都不会和手穿插。
   ============================================================ */
(function () {
  var U = WF.util;
  var FS = WF.fishShow = {};

  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = (h * 16777619) >>> 0;
    }
    return h >>> 0;
  }
  function env(k) {
    k = U.clamp(k, 0, 1);
    return Math.pow(Math.sin(Math.PI * k), 1.15);
  }

  /* ---------------- 动作原语 ----------------
     每个动作只往 pose 上叠一点东西，段与段之间用 env() 自然起落，
     所以任意拼接都不会有硬跳。 */
  var ACT = {
    /* 静置：什么都不做，让鱼自己轻轻摆 */
    hold: function () {},

    /* 水平转向：把侧面转给玩家 */
    turn: function (p, k, S) {
      p.yaw += 0.50 * S.dir * env(k);
    },

    /* 侧翻：扁鱼翻过来看腹面，其他鱼侧一侧看体侧 */
    roll: function (p, k, S) {
      var big = S.flat ? 1.30 : 0.42;
      p.roll += big * S.dir * env(k);
    },

    /* 甩头：掠食鱼被拎起来那种连续扭动 */
    thrash: function (p, k, S) {
      var w = env(k);
      p.thrash += w * (0.9 + 0.5 * S.jit);
      p.roll += Math.sin(k * 21 + S.ph) * 0.07 * w;
      p.pitch += Math.sin(k * 13 + S.ph) * 0.05 * w;
    },

    /* 张嘴：吸水 / 威吓。张两次，不是一直张着 */
    gulp: function (p, k, S) {
      var w = env(k);
      p.mouth += Math.abs(Math.sin(k * Math.PI * 2)) * w * (0.8 + 0.4 * S.jit);
      p.pitch += 0.05 * w;
    },

    /* 张鳍：背鳍立起来、胸鳍张开 */
    flare: function (p, k, S) {
      p.flare += env(k) * (0.85 + 0.35 * S.jit);
      p.pitch -= 0.04 * env(k);
    },

    /* 爆发：尾巴猛抽两下、整条鱼往前一冲 */
    burst: function (p, k, S) {
      var w = Math.pow(env(k), 0.55);
      p.thrash += w * 1.35;
      p.dz -= 0.016 * w;
      p.pitch += 0.06 * w;
    },

    /* 缠绕：长条鱼的大 S 波，慢、幅度大 */
    coil: function (p, k, S) {
      p.coil += env(k) * (0.9 + 0.4 * S.jit);
      p.roll += Math.sin(k * Math.PI * 2 + S.ph) * 0.10 * env(k);
    },

    /* 下垂：长条鱼被拎起来以后那种软塌塌的摆 */
    dangle: function (p, k, S) {
      var w = env(k);
      p.dangle += w;
      p.pitch += 0.22 * w;
      p.dy -= 0.012 * w;
    },

    /* 发抖：甩水，高频小幅 */
    shake: function (p, k, S) {
      p.shake += env(k) * 1.1;
    },

    /* 发光：深水鱼的发光器一亮一暗 */
    glow: function (p, k, S) {
      p.glow += env(k) * (0.85 + 0.3 * S.jit);
      p.pitch += 0.03 * env(k);
    },

    /* 展示：慢慢转一圈（只转 100°，转过头鱼就背对玩家了） */
    present: function (p, k, S) {
      p.yaw += Math.sin(k * Math.PI) * 0.86 * S.dir;
      p.flare += 0.35 * env(k);
    },

    /* 凑近看头：镜头/鱼体往前送一点 */
    closeup: function (p, k, S) {
      var w = env(k);
      p.dz += 0.030 * w;
      p.pitch += 0.10 * w;
    }
  };

  /* ---------------- 手工指定的招牌鱼 ----------------
     这几条是玩家最可能截图发出去的，单独排段。 */
  var SPECIAL = {
    /* 龙趸：礁盘之王——慢慢张嘴吸一口，再沉一下 */
    longdun: [{ k: 'hold', d: 1.0 }, { k: 'gulp', d: 2.6 }, { k: 'closeup', d: 1.8 }, { k: 'present', d: 2.4 }],
    kunshilan: [{ k: 'hold', d: 0.9 }, { k: 'gulp', d: 2.4 }, { k: 'thrash', d: 1.8 }, { k: 'present', d: 2.2 }],
    sulubin: [{ k: 'hold', d: 1.0 }, { k: 'coil', d: 2.8 }, { k: 'gulp', d: 1.6 }, { k: 'dangle', d: 2.0 }],
    jugu: [{ k: 'hold', d: 0.9 }, { k: 'gulp', d: 2.0 }, { k: 'thrash', d: 2.0 }, { k: 'present', d: 2.2 }],

    /* 远洋快鱼：一直在动，尾巴没停过 */
    lanqiang: [{ k: 'burst', d: 1.5 }, { k: 'flare', d: 2.0 }, { k: 'thrash', d: 2.0 }, { k: 'present', d: 2.2 }],
    qiyu: [{ k: 'flare', d: 2.6 }, { k: 'burst', d: 1.6 }, { k: 'thrash', d: 1.8 }, { k: 'closeup', d: 1.4 }],
    lanqi_jinqiang: [{ k: 'burst', d: 1.8 }, { k: 'thrash', d: 2.2 }, { k: 'turn', d: 1.6 }, { k: 'present', d: 2.0 }],
    huangqi: [{ k: 'burst', d: 1.6 }, { k: 'turn', d: 1.8 }, { k: 'thrash', d: 2.0 }, { k: 'closeup', d: 1.4 }],

    /* 深海怪客：僵硬、缓慢、会亮 */
    huangdaiyu: [{ k: 'hold', d: 1.2 }, { k: 'coil', d: 3.2 }, { k: 'glow', d: 2.0 }, { k: 'dangle', d: 2.0 }],
    kuiyu: [{ k: 'glow', d: 2.4 }, { k: 'hold', d: 1.2 }, { k: 'gulp', d: 1.6 }, { k: 'burst', d: 1.6 }],
    dianman: [{ k: 'hold', d: 0.9 }, { k: 'shake', d: 1.5 }, { k: 'coil', d: 2.2 }, { k: 'shake', d: 1.2 }],
    fanxiyu: [{ k: 'hold', d: 1.2 }, { k: 'coil', d: 2.6 }, { k: 'flare', d: 1.8 }, { k: 'dangle', d: 1.6 }],

    /* 礁区明星 */
    shiziyu: [{ k: 'flare', d: 2.6 }, { k: 'turn', d: 1.8 }, { k: 'flare', d: 2.0 }, { k: 'closeup', d: 1.3 }],
    hongyu: [{ k: 'roll', d: 2.8 }, { k: 'hold', d: 1.0 }, { k: 'roll', d: 2.4 }, { k: 'turn', d: 1.6 }],
    yinban: [{ k: 'turn', d: 2.0 }, { k: 'roll', d: 2.2 }, { k: 'flare', d: 1.6 }, { k: 'turn', d: 1.6 }],
    banjiyu: [{ k: 'thrash', d: 2.2 }, { k: 'flare', d: 1.8 }, { k: 'gulp', d: 1.6 }, { k: 'present', d: 1.8 }],

    /* 淡水猛鱼 */
    dayao: [{ k: 'gulp', d: 2.2 }, { k: 'thrash', d: 2.0 }, { k: 'closeup', d: 1.6 }, { k: 'present', d: 2.0 }],
    mogui: [{ k: 'thrash', d: 2.4 }, { k: 'gulp', d: 1.8 }, { k: 'burst', d: 1.6 }, { k: 'turn', d: 1.6 }],
    shiren_yu: [{ k: 'gulp', d: 1.8 }, { k: 'shake', d: 1.4 }, { k: 'thrash', d: 2.0 }, { k: 'turn', d: 1.6 }],
    xiangbiyu: [{ k: 'closeup', d: 2.0 }, { k: 'gulp', d: 1.8 }, { k: 'turn', d: 1.8 }, { k: 'hold', d: 1.0 }]
  };

  /* ---------------- 按体型 / 鳍型 / 习性排段 ---------------- */
  function planFor(fi, rnd) {
    if (SPECIAL[fi.id]) return SPECIAL[fi.id];

    var h = (fi.body && fi.body.h) || 0.24;
    var w = (fi.body && fi.body.w) || 0.14;
    var tags = fi.tags || [];
    var long = h <= 0.17;                                  // 带鱼 / 皇带鱼 / 电鳗 / 蝰鱼 / 帆蜥鱼
    var flat = w >= 0.35;                                  // 魟：整片摊开
    var tall = h >= 0.42;                                  // 银板 / 蝴蝶鱼 / 比目鱼：侧扁高身
    var spiny = fi.dorsal === 'sail' || fi.fin === 'flag'; // 帆鳍、旗鳍
    var fast = tags.indexOf('pelagic') >= 0 || fi.fin === 'lunate';
    var deep = tags.indexOf('deep') >= 0 || fi.pattern === 'glow';
    var pred = tags.indexOf('predator') >= 0;
    var out;

    if (long) out = [{ k: 'turn', d: 1.2 }, { k: 'coil', d: 3.0 }, { k: 'dangle', d: 1.6 }, { k: 'coil', d: 2.2 }];
    else if (flat) out = [{ k: 'roll', d: 2.4 }, { k: 'hold', d: 0.8 }, { k: 'roll', d: 2.2 }, { k: 'turn', d: 1.8 }];
    else if (deep) out = [{ k: 'hold', d: 1.4 }, { k: 'glow', d: 2.4 }, { k: 'turn', d: 1.4 }, { k: 'gulp', d: 1.6 }];
    else if (spiny) out = [{ k: 'flare', d: 2.0 }, { k: 'thrash', d: 1.6 }, { k: 'turn', d: 1.6 }, { k: 'flare', d: 1.2 }];
    else if (fast) out = [{ k: 'burst', d: 1.4 }, { k: 'thrash', d: 1.8 }, { k: 'turn', d: 1.6 }, { k: 'burst', d: 1.2 }];
    else if (pred) out = [{ k: 'thrash', d: 2.0 }, { k: 'gulp', d: 1.4 }, { k: 'turn', d: 1.8 }, { k: 'flare', d: 1.2 }];
    else if (tall) out = [{ k: 'turn', d: 2.0 }, { k: 'roll', d: 1.4 }, { k: 'flare', d: 1.4 }, { k: 'gulp', d: 1.2 }];
    else out = [{ k: 'turn', d: 1.8 }, { k: 'gulp', d: 1.4 }, { k: 'flare', d: 1.4 }, { k: 'turn', d: 1.6 }];

    /* 传说 / 史诗鱼开场先来一段"展示"，普通鱼直接上手 */
    if (fi.rarity >= 3) out.splice(1, 0, { k: 'present', d: 2.0 });

    /* 每条鱼的段长都不一样：0.84–1.2 倍，总时长落在 5–10 秒 */
    var total = 0;
    for (var i = 0; i < out.length; i++) {
      out[i].d = Math.round(out[i].d * (0.84 + rnd() * 0.36) * 10) / 10;
      total += out[i].d;
    }
    if (total > 9.8) {
      var f = 9.8 / total;
      for (var j = 0; j < out.length; j++) out[j].d = Math.round(out[j].d * f * 10) / 10;
    }
    return out;
  }

  /* ---------------- 建一条鱼的表演 ---------------- */
  FS.build = function (fi) {
    if (!fi) return null;
    var rnd = U.rng(hash(fi.id) % 100000 + fi.rarity * 977 + 13);
    var segs = planFor(fi, rnd);
    var dur = 0;
    for (var i = 0; i < segs.length; i++) {
      segs[i].t0 = dur;
      dur += segs[i].d;
    }
    var S = {
      dir: rnd() > 0.5 ? 1 : -1,
      ph: rnd() * 6.28,
      jit: rnd(),
      flat: ((fi.body && fi.body.w) || 0.14) >= 0.35,
      ampK: 0.85 + rnd() * 0.35
    };

    var pose = { yaw: 0, pitch: 0, roll: 0, dx: 0, dy: 0, dz: 0,
                 thrash: 0, coil: 0, shake: 0, dangle: 0, mouth: 0, flare: 0, glow: 0 };
    var p0 = null;      // 嘴的静止位置
    var glowBase = -1;  // 鱼体 emissive 的底子

    return {
      fish: fi,
      dur: dur,
      segs: segs,

      /* t: 秒（handhold 的累计时间）；mesh: 鱼；out: 交给 handhold 的姿态偏移 */
      tick: function (t, mesh, out) {
        var tt = dur > 0 ? (t % dur) : 0;
        var cur = segs[0], i;
        for (i = 0; i < segs.length; i++) {
          if (tt >= segs[i].t0 && tt < segs[i].t0 + segs[i].d) { cur = segs[i]; break; }
        }
        var k = U.clamp((tt - cur.t0) / Math.max(0.001, cur.d), 0, 1);

        pose.yaw = pose.pitch = pose.roll = 0;
        pose.dx = pose.dy = pose.dz = 0;
        pose.thrash = pose.coil = pose.shake = pose.dangle = 0;
        pose.mouth = pose.flare = pose.glow = 0;

        /* 同一段里两个动作叠一下更耐看（比如张嘴时顺带张鳍） */
        var fn = ACT[cur.k];
        if (fn) fn(pose, k, S);

        if (!mesh || !mesh.userData) return;

        /* ---- 身体：按体长方向摆一道 S 形波 ---- */
        var amp = 0.060 + pose.thrash * 0.30 + pose.coil * 0.42 + pose.shake * 0.06;
        var freq = 1.55 + pose.thrash * 6.2 + pose.shake * 11.0 - pose.coil * 0.95;
        var ph = t * freq + S.ph;
        WF.fishSwing(mesh, ph, amp * S.ampK, 0.010 + pose.dangle * 0.05 + pose.thrash * 0.03);

        var tail = mesh.userData.tail;
        if (tail) {
          tail.rotation.y = Math.sin(ph - 2.2) * (0.10 + pose.thrash * 0.20 + pose.coil * 0.16);
          tail.rotation.z = Math.sin(ph * 0.5 + 1.1) * 0.05 * (1 + pose.dangle);
        }

        /* ---- 嘴：上下唇分开、口裂张开，前移一点像在吸水 ---- */
        var mg = mesh.userData.mouth;
        if (mg) {
          if (!p0) p0 = mg.position.clone();
          var mo = U.clamp(pose.mouth, 0, 1.2);
          mg.scale.set(1 + mo * 0.10, 1 + mo * 0.62, 1 + mo * 1.05);
          mg.position.z = p0.z;
          mg.position.y = p0.y - mo * 0.004;
        }
        /* ---- 鳃盖：张嘴时跟着扇一下 ---- */
        var gs = mesh.userData.gills;
        if (gs) {
          for (var gi = 0; gi < gs.length; gi++) {
            var r0 = gs[gi].userData.rot0;
            if (!r0) continue;
            gs[gi].rotation.z = r0.z + pose.mouth * 0.16 * (gi === 1 ? 1 : -1);
          }
        }

        /* ---- 鳍：背鳍立起、胸鳍张开 ---- */
        var fl = U.clamp(pose.flare, 0, 1.3);
        var dor = mesh.userData.dorsal;
        if (dor && dor.userData.rot0) {
          dor.rotation.x = dor.userData.rot0.x - fl * 0.30;
          dor.scale.y = 1 + fl * 0.22;
        }
        var an = mesh.userData.anal;
        if (an && an.userData.rot0) {
          an.rotation.x = an.userData.rot0.x + fl * 0.24;
          an.scale.y = 1 + fl * 0.16;
        }
        var pcs = mesh.userData.pecs;
        if (pcs) {
          for (var pi = 0; pi < pcs.length; pi++) {
            var pm = pcs[pi], rp = pm.userData.rot0;
            if (!rp) continue;
            var sg = pm.userData.sgn || 1;
            pm.rotation.z = rp.z + fl * 0.55 * sg;
            pm.rotation.y = rp.y + fl * 0.22 * sg;
          }
        }

        /* ---- 深水鱼的发光：只改检视这一条的材质（handhold 里已 clone 过） ---- */
        var bm = mesh.userData.bodyMesh;
        if (bm && bm.material) {
          var mm = bm.material;
          if (glowBase < 0) glowBase = mm.emissiveIntensity || 0;
          if (pose.glow > 0.02) {
            mm.emissiveIntensity = glowBase + (0.55 + 0.45 * Math.sin(t * 7.0)) * pose.glow;
          } else if (glowBase >= 0) {
            mm.emissiveIntensity = glowBase;
          }
        }

        if (out) {
          out.yaw = pose.yaw;
          out.pitch = pose.pitch;
          out.roll = pose.roll;
          out.dx = pose.dx;
          out.dy = pose.dy;
          out.dz = pose.dz;
        }
      }
    };
  };

  /* 调试：看这条鱼排了什么段、多长 */
  FS.plan = function (fi) {
    var rnd = U.rng(hash(fi.id) % 100000 + fi.rarity * 977 + 13);
    var segs = planFor(fi, rnd);
    var out = [], dur = 0;
    for (var i = 0; i < segs.length; i++) {
      out.push(segs[i].k + ':' + segs[i].d.toFixed(1));
      dur += segs[i].d;
    }
    return { id: fi.id, dur: +dur.toFixed(1), segs: out };
  };
})();
