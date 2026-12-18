/* ============================================================
   世界海钓 · 区域 / 鱼竿 / 鱼饵
   ============================================================ */
window.WF = window.WF || {};

WF.REGIONS = [
  {
    id: 'zhoushan', name: '舟山外海 · 礁石岬', country: '中国 · 东海', salt: true,
    lon: 122.2, lat: 30.0, unlock: 0, level: 1,
    desc: '上午的礁石岬，涌浪一层层拍上黑礁。这里能钓到东海最经典的礁栖鱼。',
    env: {
      sun: { elev: 42, azim: -34, color: '#fff4e2', intensity: 3.05 },
      sky: { zenith: '#1a4b86', horizon: '#dfeaf2', sun: '#fff8ec', haze: 0.72, cloud: 0.38 },
      fog: { color: '#cfdde7', density: 0.0009 },
      water: { deep: '#0a2b3f', shallow: '#2f8c8c', foam: '#f2f7f6', amp: 0.62, speed: 1.0, chop: 0.8, clarity: 0.9 },
      ground: { sand: '#c9b58c', wet: '#8a7a5c', rock: '#4a4640', veg: '#4f6440' },
      props: 'rocky'
    },
    spots: [{ x: 0, z: 0, name: '黑礁平台' }, { x: 26, z: -2, name: '断浪石' }]
  },
  {
    id: 'amazon', name: '亚马逊 · 黑水河湾', country: '巴西 · 内格罗河', salt: false,
    lon: -62.8, lat: -3.1, unlock: 400, level: 2,
    desc: '闷热的雨林河湾，水色像浓茶。树根和落叶下藏着淡水巨兽。',
    env: {
      sun: { elev: 58, azim: 12, color: '#fff2cc', intensity: 1.95 },
      sky: { zenith: '#5f8a80', horizon: '#d6d0a4', sun: '#fff8e0', haze: 1.5, cloud: 0.62 },
      fog: { color: '#93a271', density: 0.0105 },
      water: { deep: '#16180e', shallow: '#4a3e1c', foam: '#cdbf95', amp: 0.16, speed: 0.7, chop: 0.35, clarity: 0.35 },
      ground: { sand: '#6d5c3e', wet: '#463625', rock: '#372f24', veg: '#2c4720' },
      props: 'jungle'
    },
    spots: [{ x: 0, z: 0, name: '倒木浅滩' }, { x: -24, z: 3, name: '树根湾' }]
  },
  {
    id: 'norway', name: '挪威 · 峡湾深水', country: '挪威 · 罗弗敦', salt: true,
    lon: 14.7, lat: 67.6, unlock: 1400, level: 4,
    desc: '阴云压着千米峭壁，水面是极冷的墨蓝。越往深处，鱼越老。',
    env: {
      sun: { elev: 24, azim: 28, color: '#d8e6f2', intensity: 1.35 },
      sky: { zenith: '#33496a', horizon: '#a4b8c8', sun: '#eef6ff', haze: 1.3, cloud: 0.86 },
      fog: { color: '#8ea3b4', density: 0.0075 },
      water: { deep: '#061420', shallow: '#1c4c5c', foam: '#e6eff4', amp: 0.52, speed: 0.9, chop: 0.7, clarity: 0.95 },
      ground: { sand: '#7c7c70', wet: '#565a58', rock: '#464e56', veg: '#3c4a3c' },
      props: 'fjord'
    },
    spots: [{ x: 0, z: 0, name: '峭壁深水' }, { x: 30, z: -4, name: '雪岩阶梯' }]
  },
  {
    id: 'reef', name: '大堡礁 · 珊瑚浅滩', country: '澳大利亚 · 昆士兰', salt: true,
    lon: 147.7, lat: -18.3, unlock: 4200, level: 6,
    desc: '正午的白沙与珊瑚塔，水下能见度超过二十米，鱼群像玻璃里的彩纸。',
    env: {
      sun: { elev: 62, azim: -22, color: '#fffaf0', intensity: 2.0 },
      sky: { zenith: '#1f6ec0', horizon: '#b8e0f4', sun: '#ffffff', haze: 0.9, cloud: 0.28 },
      fog: { color: '#a8dcf0', density: 0.0042 },
      water: { deep: '#0a5f92', shallow: '#2ed6c8', foam: '#ffffff', amp: 0.28, speed: 0.85, chop: 0.4, clarity: 1.6 },
      ground: { sand: '#f0e2c0', wet: '#dccaa0', rock: '#6b5a48', veg: '#e08a72' },
      props: 'coral'
    },
    spots: [{ x: 0, z: 0, name: '珊瑚台地' }, { x: 22, z: 2, name: '白沙缺口' }]
  },
  {
    id: 'alaska', name: '阿拉斯加 · 冰川溪', country: '美国 · 基奈半岛', salt: false,
    lon: -150.6, lat: 59.9, unlock: 8000, level: 8,
    desc: '清晨的冰川河，浮冰贴着岸边漂。水是乳蓝色的，冷得刺骨。',
    env: {
      sun: { elev: 16, azim: 20, color: '#ffe8cc', intensity: 1.6 },
      sky: { zenith: '#3f648f', horizon: '#dbe8f0', sun: '#fff6e8', haze: 1.1, cloud: 0.5 },
      fog: { color: '#c4d6e4', density: 0.0086 },
      water: { deep: '#0b2530', shallow: '#3f8a92', foam: '#f2f8fa', amp: 0.34, speed: 1.25, chop: 0.55, clarity: 1.15 },
      ground: { sand: '#8c9092', wet: '#6a7072', rock: '#525c66', veg: '#dfe8ee' },
      props: 'glacier'
    },
    spots: [{ x: 0, z: 0, name: '冰川砾滩' }, { x: -20, z: 4, name: '浮冰浅水' }]
  },
  {
    id: 'victoria', name: '维多利亚湖 · 芦苇荡', country: '乌干达 · 恩德培', salt: false,
    lon: 32.5, lat: -0.2, unlock: 15000, level: 10,
    desc: '日落时整片湖面被染成铜色，芦苇在风里互相摩擦，沙沙作响。',
    env: {
      sun: { elev: 7, azim: -14, color: '#ffb066', intensity: 1.75 },
      sky: { zenith: '#2c3f72', horizon: '#ffb066', sun: '#ffe0b0', haze: 1.35, cloud: 0.4 },
      fog: { color: '#dc9c6e', density: 0.0072 },
      water: { deep: '#1d2018', shallow: '#5b4a26', foam: '#e0cfae', amp: 0.22, speed: 0.6, chop: 0.4, clarity: 0.55 },
      ground: { sand: '#a89070', wet: '#7a6648', rock: '#4c4436', veg: '#6f6a38' },
      props: 'savanna'
    },
    spots: [{ x: 0, z: 0, name: '芦苇浅湾' }, { x: 24, z: -3, name: '老木栈桥' }]
  },
  {
    id: 'abyss', name: '太平洋 · 海沟断崖', country: '马里亚纳外海', salt: true,
    lon: 146.0, lat: 15.0, unlock: 26000, level: 12,
    desc: '断崖之外就是六千米的黑暗。风暴将至，涌浪一层高过一层，这里只有真正的远洋巨物。',
    env: {
      sun: { elev: 34, azim: 18, color: '#c8d8e8', intensity: 1.45 },
      sky: { zenith: '#141f30', horizon: '#4a5c70', sun: '#b8c8d8', haze: 1.6, cloud: 0.9 },
      fog: { color: '#46586c', density: 0.0105 },
      water: { deep: '#04080f', shallow: '#0e2c42', foam: '#dbe8ee', amp: 1.05, speed: 1.35, chop: 1.25, clarity: 1.0 },
      ground: { sand: '#5a5a52', wet: '#3a3a34', rock: '#2e3238', veg: '#394034' },
      props: 'cliff'
    },
    spots: [{ x: 0, z: 0, name: '断崖礁台' }, { x: 28, z: -6, name: '外海基岩' }]
  }
];

WF.REGION_BY_ID = {};
WF.REGIONS.forEach(function (r) { WF.REGION_BY_ID[r.id] = r; });

/* ---------------- 鱼竿 ---------------- */
WF.RODS = [
  { id: 'bamboo', name: '竹制溪流竿', price: 0, cast: 14, line: 4, reel: 1.00, rarityBoost: 0.00, color: '#b98e4a',
    desc: '外公留下的老竹竿，轻，但拉不住大鱼。' },
  { id: 'carbon', name: '碳素路亚竿', price: 400, cast: 26, line: 9, reel: 1.12, rarityBoost: 0.02, color: '#2f3338',
    desc: '轻量化碳布，抛投顺畅，适合近岸快攻。' },
  { id: 'iso', name: '矶钓长竿', price: 1600, cast: 42, line: 16, reel: 1.08, rarityBoost: 0.05, color: '#d9dde0',
    desc: '五米三的矶竿，能越过礁带把饵送到深水。' },
  { id: 'surf', name: '远投海竿', price: 5000, cast: 72, line: 32, reel: 1.05, rarityBoost: 0.08, color: '#1f2a35',
    desc: '三节远投，配大号纺车轮，能压住涌浪。' },
  { id: 'jigging', name: '铁板船竿', price: 14000, cast: 88, line: 55, reel: 1.18, rarityBoost: 0.11, color: '#3a2a1f',
    desc: '短而硬，专门对付垂直下坠的深水猛物。' },
  { id: 'trolling', name: '重型拖钓竿', price: 38000, cast: 110, line: 95, reel: 1.12, rarityBoost: 0.15, color: '#0f1a24',
    desc: '滚轮导环，长时间的拉锯战里不会磨伤主线。' },
  { id: 'abyss', name: '深渊巨物竿', price: 92000, cast: 140, line: 180, reel: 1.20, rarityBoost: 0.19, color: '#171512',
    desc: '为六米级的对手准备，竿身能弯成一张弓还不炸。' },
  { id: 'sky', name: '传说 · 天穹之竿', price: 240000, cast: 185, line: 350, reel: 1.32, rarityBoost: 0.26, color: '#c9a24a',
    desc: '没人知道是谁做的。握上去，整片海都安静了一瞬。' }
];
WF.ROD_BY_ID = {};
WF.RODS.forEach(function (r) { WF.ROD_BY_ID[r.id] = r; });

/* ---------------- 鱼饵 ---------------- */
/* ---------------- 饵料 ----------------
   价格锚点仍然是"一条普通鱼的卖价"（¥8~¥120，中位 ¥19），但整体抬了一档：
   饵是这游戏唯一的持续开销，价格太低等于没有经济压力，钓一整天也不用回店。
   · 玉米粒 ¥6、蚯蚓 ¥10、面包饵 ¥14 —— 一条小杂鱼换 1~3 粒，摔得起
   · 南极虾 ¥24 → 生肉块 ¥36 —— 一条中号鱼才抵回来一包的五分之一
   · 亮片 ¥50 → 活饵 ¥110 —— 认真"用鱼换饵"，空一竿会心疼
   · 铁板 ¥155、夜光 ¥230 —— 只有罕见以上才划得来，等于深渊区的门票
   注意：店里按 5 份一包卖，所以货架价签是单价 ×5。 */
WF.BAITS = [
  { id: 'worm', name: '蚯蚓', price: 10, tags: ['bottom', 'fruit'], attract: 1.00, bias: 0.00, color: '#a8654a',
    desc: '万能基础饵，什么鱼都愿意咬一口。' },
  { id: 'corn', name: '玉米粒', price: 6, tags: ['fruit', 'school'], attract: 0.92, bias: 0.00, color: '#e8c840',
    desc: '便宜、耐泡，钓小鱼和杂食性鱼很稳。开局口袋里就只有三粒。' },
  { id: 'bread', name: '面包饵', price: 14, tags: ['school', 'fruit'], attract: 1.05, bias: 0.00, color: '#e0d8c0',
    desc: '入水即散，能把整群小鱼引到钓点。' },
  { id: 'shrimp', name: '南极虾', price: 24, tags: ['shrimp', 'reef'], attract: 1.14, bias: 0.01, color: '#e88a72',
    desc: '腥味浓，礁栖鱼和鲷类几乎无法拒绝。' },
  { id: 'sandworm', name: '沙蚕', price: 30, tags: ['crab', 'bottom'], attract: 1.16, bias: 0.01, color: '#c06a5a',
    desc: '会扭动的活饵，底栖鱼的老朋友。' },
  { id: 'meat', name: '生肉块', price: 36, tags: ['meat', 'bottom'], attract: 1.10, bias: 0.02, color: '#b04a42',
    desc: '血水散开就是信号，鲶鱼和掠食者都吃这套。' },
  { id: 'spoon', name: '亮片假饵', price: 50, tags: ['spoon', 'predator'], attract: 1.08, bias: 0.03, color: '#d8dde2',
    desc: '靠反光和震动刺激攻击本能，专挑凶的。' },
  { id: 'minnow', name: '米诺假饵', price: 70, tags: ['minnow', 'predator'], attract: 1.12, bias: 0.04, color: '#7fc0d8',
    desc: '模拟受伤小鱼，泳姿一摆，掠食鱼就上来了。' },
  { id: 'live', name: '活饵小鱼', price: 110, tags: ['fish', 'predator'], attract: 1.22, bias: 0.06, color: '#8a9aa8',
    desc: '最贵的常规饵，也是巨物最认的一口。' },
  { id: 'jig', name: '铁板假饵', price: 155, tags: ['deep', 'spoon'], attract: 1.20, bias: 0.07, color: '#c0c8d0',
    desc: '几十米深水里也能保持动作，深场必备。' },
  { id: 'glow', name: '深海夜光饵', price: 230, tags: ['deep', 'meat'], attract: 1.30, bias: 0.10, color: '#4ae0d0',
    desc: '在完全没有光的深度里自己发亮，只吸引真正深渊的东西。' }
];
WF.BAIT_BY_ID = {};
WF.BAITS.forEach(function (b) { WF.BAIT_BY_ID[b.id] = b; });

/* ---------------- 沉船饵 ----------------
   只能在沉船打捞站开箱开出来，船具店的货架上不出售。
   bias 明显高于常规饵：这是"花钱换出货率"的那条线，也是金币唯一的正经去处。 */
WF.SALVAGE_BAITS = [
  { id: 'scrap', name: '沉船残渣', price: 0, salvage: true, tags: ['bottom', 'crab'],
    attract: 1.18, bias: 0.13, color: '#8a7550',
    desc: '从腐烂船舱里刮下来的一撮东西。气味说不清，底栖鱼闻着就往这边挪。' },
  { id: 'rust', name: '锈铁碎片', price: 0, salvage: true, tags: ['spoon', 'deep'],
    attract: 1.22, bias: 0.16, color: '#a85a3a',
    desc: '锈穿的船板碎屑，在水里翻转时会闪，深水的掠食者会当成一条受伤的饵鱼。' },
  { id: 'shipworm', name: '船蛆', price: 0, salvage: true, tags: ['meat', 'deep', 'bottom'],
    attract: 1.28, bias: 0.19, color: '#c8b090',
    desc: '在沉船木料里啃了一辈子的软体虫。蠕动时的腥味能穿过整片浑浊水层。' },
  { id: 'krill', name: '深海磷虾团', price: 0, salvage: true, tags: ['deep', 'shrimp'],
    attract: 1.34, bias: 0.23, color: '#e0705a',
    desc: '压成团的高浓度磷虾，一入水就散出猩红的雾。深渊里的东西是循着味上来的。' },
  { id: 'goldlure', name: '宝船金钩', price: 0, salvage: true, tags: ['deep', 'predator', 'spoon'],
    attract: 1.44, bias: 0.28, color: '#e8c75a',
    desc: '从宝船残骸里捞出的金制假饵，没人知道是谁的手艺。它自己在水里就会亮。' }
];
WF.SALVAGE_BAITS.forEach(function (b) { WF.BAITS.push(b); WF.BAIT_BY_ID[b.id] = b; });

/* ---------------- 船徽：纯收藏，集齐给称号 ---------------- */
WF.BADGES = [
  { id: 'b1', name: '福顺号船徽', tier: 0, color: '#c8b08a', desc: '黄铜片，边缘被海水啃出一圈麻点。' },
  { id: 'b2', name: '海昌号船牌', tier: 0, color: '#b8a078', desc: '刻着船名的铜牌，字口里还塞着沙。' },
  { id: 'b3', name: '船长的钥匙', tier: 1, color: '#c9a24a', desc: '一把开不了任何门的铜钥匙，握把磨得发亮。' },
  { id: 'b4', name: '罗经残片', tier: 1, color: '#a8bcc0', desc: '罗盘碎成三块，指针还固执地指着北。' },
  { id: 'b5', name: '铜质舷窗', tier: 2, color: '#b98e4a', desc: '厚玻璃里封着一小片六十年前的海水。' },
  { id: 'b6', name: '三等舱餐牌', tier: 2, color: '#c0c8d0', desc: '锡制餐牌，编号 214。它的主人没上岸。' },
  { id: 'b7', name: '信号灯罩', tier: 2, color: '#7fc0d8', desc: '红玻璃灯罩，对着光看会亮起一小片晚霞。' },
  { id: 'b8', name: '炮弹引信', tier: 3, color: '#8a9aa8', desc: '已经拆空了，只剩壳体，沉甸甸的。' },
  { id: 'b9', name: '水兵身份牌', tier: 3, color: '#d9dde0', desc: '两片铝牌，编号还能认出来。' },
  { id: 'b10', name: '舰钟残件', tier: 3, color: '#a08850', desc: '钟舌断了，敲上去只剩一声闷响。' },
  { id: 'b11', name: '金鳞号徽记', tier: 4, color: '#e8c75a', desc: '纯金打的一条鱼，眼睛是两颗黑曜石。' },
  { id: 'b12', name: '无名船长的印章', tier: 4, color: '#e0d8c0', desc: '印面磨平了，谁也查不出这是谁的船。' }
];
WF.BADGE_BY_ID = {};
WF.BADGES.forEach(function (b) { WF.BADGE_BY_ID[b.id] = b; });

/* ---------------- 沉船打捞：全新冠章 ----------------
   以前打捞掉的是金币 / 沉船饵 / 鱼竿 / 船徽 —— 全是"能直接用钱衡量"的东西，
   于是打捞就成了印钞机：花钱开箱，箱里又蹦出钱，越开越多，玩家没有理由再钓鱼。
   现在掉落池里一分钱、一粒饵都没有，只出四种"只有从沉船里才拿得到"的东西：

   · 遗物  relic ：8 件专属古董，完好 / 残损两档品相。唯一能变现的一类，但要自己拿去鱼市卖。
   · 改装  mod   ：8 件打捞装备升级，直接改三段作业的手感（窗口更宽、指针更慢、绞盘更快）。
   · 鱼获  abyss ：5 条只养在沉船鱼舱里的深海鱼，直接进图鉴，也能照常卖。
   · 日志  page  ：6 页航海日志，拼出一艘船沉没前最后几天的航程。

   打捞花钱，回报是"进度 + 一次性大额"，不是"再给你一笔钱"。 */

WF.RELICS = [
  { id: 'bell', name: '福顺号船钟', icon: 'bell', tier: 0, ship: '福顺号',
    bad: 220, good: 780,
    desc: '铜钟，钟舌还挂在里面，只是锈死在一个角度上。钟身铸着「福顺」两个字，下面一行小字磨平了。' },
  { id: 'bottle', name: '未开封的朗姆酒', icon: 'bottle', tier: 1, ship: '海昌号',
    bad: 700, good: 2600,
    desc: '瓶口蜡封还在，酒标泡成了半透明的纸。晃一晃，里面还有液体，颜色像很淡的茶。' },
  { id: 'compass', name: '黄铜罗盘', icon: 'compass', tier: 1, ship: '海昌号',
    bad: 900, good: 3200,
    desc: '玻璃裂了一道，指针卡在北偏西。盘面刻着二十四方位，字口里塞满了细沙。' },
  { id: 'plate', name: '头等舱银餐盘', icon: 'plate', tier: 2, ship: '晨星号',
    bad: 1600, good: 6800,
    desc: '盘底压着船公司的纹章和一只海兽。边缘有一道刀痕，是那天晚餐切到一半留下的。' },
  { id: 'watch', name: '船长的怀表', icon: 'watch', tier: 2, ship: '晨星号',
    bad: 1900, good: 7600,
    desc: '表壳合着，机芯进了水，指针停在四点十七分。表盖内壁刻着一个名字和一个日期。' },
  { id: 'spyglass', name: '舰用单筒望远镜', icon: 'spyglass', tier: 3, ship: '铁锚号',
    bad: 4200, good: 17000,
    desc: '铜管三段可抽，镜片里有一层雾。镜筒上敲着钢印的编号和一个小小的军徽。' },
  { id: 'sextant', name: '六分仪', icon: 'sextant', tier: 4, ship: '金鳞号',
    bad: 9000, good: 36000,
    desc: '象牙刻度尺，黄铜弧架。它测过的最后一个纬度，离这里只有几海里。' },
  { id: 'figurehead', name: '金鳞号船首像', icon: 'figurehead', tier: 4, ship: '金鳞号',
    bad: 11000, good: 42000,
    desc: '一条鎏金的鱼，半截尾巴断了。抱着它上浮的时候，你会觉得它比看上去要沉。' },

  /* 第 26 轮新增六件：低档补日常小物，高档补"整船唯一"的一件 */
  { id: 'lamp', name: '水手马灯', icon: 'lamp', tier: 0, ship: '福顺号',
    bad: 240, good: 880,
    desc: '铁皮灯罩锈穿了一个洞，玻璃还整块在。灯芯烧到最后半寸，说明熄灭的时候还有人提着它。' },
  { id: 'whistle', name: '水手铜哨', icon: 'whistle', tier: 0, ship: '海昌号',
    bad: 300, good: 1080,
    desc: '哨嘴压扁了，含一口还有咸味。系绳是用牙咬断的，断口很毛。' },
  { id: 'doll', name: '瓷娃娃', icon: 'doll', tier: 1, ship: '海昌号',
    bad: 820, good: 3100,
    desc: '巴掌大，蓝裙子上的釉开成细密的网。左臂断了，断口被人用线仔细缠过。' },
  { id: 'photo', name: '银版合影', icon: 'photo', tier: 2, ship: '晨星号',
    bad: 2200, good: 8600,
    desc: '锡框里七个人站成一排，脸都被海水吃成一片雾。中间那个手里举着一条鱼。' },
  { id: 'medal', name: '铁锚号军功章', icon: 'medal', tier: 3, ship: '铁锚号',
    bad: 4600, good: 18500,
    desc: '绶带烂光了，章面还亮。背面刻着编号和一串日期，最后那天就在沉船的日子上。' },
  { id: 'eye', name: '船首像的黑曜石眼', icon: 'eye', tier: 4, ship: '金鳞号',
    bad: 12000, good: 46000,
    desc: '一颗拇指大的黑石头，怎么转都只有一线光。日志里写"这条鱼的眼睛不能漆"——原来它一直被人收在舱里。' }
];
WF.RELIC_BY_ID = {};
WF.RELICS.forEach(function (r) { WF.RELIC_BY_ID[r.id] = r; });

/* 改装件：装上就生效，永久。同一类两级是升级关系（有了 lv2 就不该再吃 lv1 的掉落） */
WF.SALVAGE_MODS = [
  { id: 'hook1', kind: 'hook', lv: 1, name: '加长铁钩', tier: 0,
    desc: '钩臂加长半尺，绿窗宽一点。', eff: { half: 0.018 } },
  { id: 'hook2', kind: 'hook', lv: 2, name: '三爪锚钩', tier: 2,
    desc: '三只爪同时咬住箱角，绿窗再宽一截。', eff: { half: 0.038 } },
  { id: 'rope1', kind: 'rope', lv: 1, name: '尼龙编织绳', tier: 0,
    desc: '延展性好，张力绿带更宽，也更耐拉。', eff: { band: 2, snap: 3 } },
  { id: 'rope2', kind: 'rope', lv: 2, name: '钢丝绞绳', tier: 2,
    desc: '几乎不伸长，绿带又宽一截，红线往上抬。', eff: { band: 4, snap: 5 } },
  { id: 'sonar1', kind: 'sonar', lv: 1, name: '窄波束声呐', tier: 0,
    desc: '波束收窄，海底图上多扫出一个回波。', eff: { blip: 1 } },
  { id: 'sonar2', kind: 'sonar', lv: 2, name: '侧扫声呐', tier: 2,
    desc: '两侧同时扫，多出两个回波，选点的余地更大。', eff: { blip: 2 } },
  { id: 'winch1', kind: 'winch', lv: 1, name: '双速绞盘', tier: 0,
    desc: '换挡更顺，收满一整箱少花三成力气。', eff: { need: -0.35 } },
  { id: 'winch2', kind: 'winch', lv: 2, name: '液压绞盘', tier: 2,
    desc: '液压顶推，起吊几乎不费手。', eff: { need: -0.70 } }
];
WF.MOD_BY_ID = {};
WF.SALVAGE_MODS.forEach(function (m) { WF.MOD_BY_ID[m.id] = m; });

/* 航海日志：六页，按 1~6 的顺序读，讲同一艘船沉没前的最后几天 */
WF.LOG_PAGES = [
  { id: 'p1', n: 1, title: '第一天 · 出港',
    text: '三月十一，晴。四点起锚，压舱石换成了新采的一批货。船首像重新上了金漆，老陈说这条鱼的眼睛不能漆，漆了就瞎了。' },
  { id: 'p2', n: 2, title: '第二天 · 风向变了',
    text: '三月十二。风向从东南转到西北，气压掉得比预报快。船长老周在驾驶台上站了一夜，没让任何人动帆。' },
  { id: 'p3', n: 3, title: '第三天 · 第一条裂缝',
    text: '三月十三。三号舱进水，抽了六个钟头才见底。木匠说龙骨有一道老裂，从船台那会儿就有，补过，又开了。' },
  { id: 'p4', n: 4, title: '第四天 · 减载',
    text: '三月十四。扔了两吨货。老周说扔货不扔人。有人不肯松手，被他一脚踹开。那天晚上没人吃饭。' },
  { id: 'p5', n: 5, title: '第五天 · 灯灭了',
    text: '三月十五。机舱进水，发电机停了。全船只剩两盏马灯。有人在货舱里哭，声音传不上来。' },
  { id: 'p6', n: 6, title: '最后一页 · 四点十七分',
    text: '三月十六，四点十七。船首先沉。我把这本子塞进铜筒的时候，看见船首像的金漆全掉了——那条鱼的眼睛，真的是空的。' }
];
WF.LOG_PAGE_BY_ID = {};
WF.LOG_PAGES.forEach(function (p) { WF.LOG_PAGE_BY_ID[p.id] = p; });

/* ---------------- 藏宝图残片：四张拼成一张 ----------------
   这不是又一件摆着看的收藏：集齐四张，打捞站会多出一个"暗舱"入口，
   开一次必出高档遗物 + 两页日志，等于把四张小奖兑现成一次大奖。 */
WF.CHARTS = [
  { id: 'ch1', n: 1, name: '藏宝图 · 左上', mark: '礁带外侧，水深约十八寻',
    text: '羊皮纸的左上一角，画着三块排成一线的礁石。背面有一行铅笔字：从这里向南量四十步。' },
  { id: 'ch2', n: 2, name: '藏宝图 · 右上', mark: '舱口偏东，压着一条缆',
    text: '右上一角，是船体的半个剖面：两个舱室，东边那个被反复圈了三道。' },
  { id: 'ch3', n: 3, name: '藏宝图 · 左下', mark: '沙脊下陷处，有压舱石',
    text: '左下一角只有等高线和一处标注「压舱」。纸角被油浸透了，按上去还是软的。' },
  { id: 'ch4', n: 4, name: '藏宝图 · 右下', mark: '暗舱门，铁闩，向内开',
    text: '右下一角是暗舱门的样子，连铁闩的方向都画了。最下面一行：门朝里开，别硬拉。' }
];
WF.CHART_BY_ID = {};
WF.CHARTS.forEach(function (c) { WF.CHART_BY_ID[c.id] = c; });

/* ---------------- 船员的信：五封，按顺序读 ----------------
   和航海日志（船长的视角）互为对照：这是船上普通人的视角。
   集齐五封不只是收藏——以后捞上来的遗物更容易是完好品相。 */
WF.LETTERS = [
  { id: 'l1', n: 1, from: '厨子 老陈', to: '给岸上的妹妹',
    text: '船上的饭越来越难吃，不是我的错，是货舱里的东西一直在渗水。你别担心，这条船跑了十一年，什么风浪没见过。等这趟回去，我给你带一块真正的白糖。' },
  { id: 'l2', n: 2, from: '三副 阿良', to: '给母亲',
    text: '娘，风从昨晚就没停过，帆收了两层还是鼓得像要裂。船长不让说，可我觉得这船比看上去要老。我攒的工钱在铁盒里，钥匙缝在棉袄下摆。' },
  { id: 'l3', n: 3, from: '水手 小武', to: '没写完的一页',
    text: '今天把两吨货扔下海了。有一箱是瓷器，砸在水面上碎了，声音像有人在下面敲钟。灯只剩两盏，写字的这只手一直在抖。' },
  { id: 'l4', n: 4, from: '轮机 老周', to: '给船厂的老同事',
    text: '龙骨那道裂缝又开了，我拿木板和麻丝塞了三次。要是这次能靠岸，我第一个下船，再也不上来了。你替我记着：这船的水密门，有一半是关不上的。' },
  { id: 'l5', n: 5, from: '无名', to: '塞在铜筒最底下一张',
    text: '如果有人捞到这些纸：船先在四点十七分沉。我们互相喊着名字，喊到第三个就听不见了。别去找那条鎏金的鱼，它比我们所有人都重。' }
];
WF.LETTER_BY_ID = {};
WF.LETTERS.forEach(function (l) { WF.LETTER_BY_ID[l.id] = l; });

/* ---------------- 沉船货箱：五档 ----------------
   收的钱一分不少，但箱子里不再有钱和饵 —— 只有遗物 / 改装 / 鱼获 / 日志 / 藏宝图 / 信。
   第 26 轮重排爆率：六类物品各有各的位置，
     · 低档箱是"改装 + 日志"的天下，遗物只给入门小件；
     · 高档箱把权重压向遗物与沉船鱼获，改装件反而变少（到那会儿也该装齐了）；
     · 藏宝图残片、船员的信每一档都有，高档箱更容易凑齐。 */
WF.SALVAGE_CRATES = [
  { id: 'c1', name: '近岸渔船舱', price: 400, tier: 0,
    ship: '「福顺号」· 1987 年搁浅于近岸沙脊',
    relic: 'bell', odds: { relic: 26, mod: 32, page: 20, abyss: 0, chart: 13, letter: 9 },
    desc: '水只有四米深，退潮时桅杆还露在外面。船舱里泡了三十多年的渔网和铁罐。' },
  { id: 'c2', name: '商船货舱', price: 1800, tier: 1,
    ship: '「海昌号」· 1994 年触礁于礁带外侧',
    relic: 'compass', odds: { relic: 27, mod: 27, page: 17, abyss: 9, chart: 12, letter: 8 },
    desc: '货舱口朝天敞开，一箱箱货物散在淤泥里。酒和瓷器当初是绑在一起的，现在散得到处都是。' },
  { id: 'c3', name: '远洋邮轮', price: 5600, tier: 2,
    ship: '「晨星号」· 1961 年沉于外海沟槽',
    relic: 'watch', odds: { relic: 29, mod: 21, page: 14, abyss: 16, chart: 12, letter: 8 },
    desc: '二十五米深，走廊一眼望不到头。餐厅的银器还在桌上，椅子全是倒的。' },
  { id: 'c4', name: '军舰弹药舱', price: 15000, tier: 3,
    ship: '「铁锚号」· 1945 年战沉于深水区',
    relic: 'spyglass', odds: { relic: 32, mod: 16, page: 11, abyss: 19, chart: 14, letter: 8 },
    desc: '舱门锈死了，得用撬棍。里面整整齐齐码着的箱子，一半已经塌了。' },
  { id: 'c5', name: '深海宝船', price: 40000, tier: 4,
    ship: '「金鳞号」· 沉没年代不可考，深度 62 米',
    relic: 'figurehead', odds: { relic: 36, mod: 11, page: 8, abyss: 22, chart: 15, letter: 8 },
    desc: '只有老渔民的口述里才有这条船。舱里堆的东西，没人见过完整的清单。' }
];
WF.CRATE_BY_ID = {};
WF.SALVAGE_CRATES.forEach(function (c) { WF.CRATE_BY_ID[c.id] = c; });

/* 保底：连续这么多次没捞到新收藏（全是重复件），下一次必出没见过的 */
WF.SALVAGE_PITY = 4;

/* ---------------- 鱼价：以"饵"为锚 ----------------
   定价的参照物不是金币，而是饵。一个饵 = 一次抛竿的全部本钱，
   所以"这条鱼值几粒玉米粒"才是玩家真正能理解的单位。

   上一版（len*2.6 + wt^0.6*40）的问题是整体偏高：一条 55 cm 的小黄鱼卖 ¥217，
   等于 54 粒玉米粒，钓三条就能把中档竿买下来。金币涨得太快，打完第一小时就没事干了。
   改成两种体型各开 1.55 / 0.90 次幂、系数压到 0.045 / 5.0：
   · 体型差被放大（小鱼更不值钱），但绝对数值整体下沉到"饵的十几倍"这个量级。

   实测算下来（每条鱼取体长体重中点）：
   · 灯笼鱼  19 cm /  0.1 kg / 普通 → ¥8      ≈ 2 粒玉米粒
   · 小黄鱼  55 cm /  2.8 kg / 普通 → ¥35     ≈ 9 粒
   · 巨鲹   110 cm / 32   kg / 罕见 → ¥605    ≈ 7 个铁板假饵
   · 巨口鲨 470 cm / 590  kg / 史诗 → ¥1.35 万
   · 格陵兰鲨 350 cm / 540 kg / 传说 → ¥2.2 万  ← 全图最贵，约等于最贵那支竿的六成
   顶级鱼一只就能把中档装备一口气推上去，普通鱼得攒几十条 —— 这是故意的落差。
   每档品质另有底价 floor（8 / 30 / 90 / 400 / 2500），保证"稀有"卖出稀有的价。 */
WF.VALUE_FLOOR = [8, 30, 90, 400, 2500];
WF.fishValue = function (fi, size) {
  var L = Math.max(1, size.len), W = Math.max(0.01, size.wt);
  var base = Math.pow(L, 1.55) * 0.045 + Math.pow(W, 0.90) * 5.0;
  var v = Math.round(base * WF.RARITY[fi.rarity].mul);
  /* 每档品质有自己的底价：否则 17 cm 的银斧鱼算出来跟 15 cm 的慈鲷一个价，
     图鉴上写着"稀有"却卖不过一条小杂鱼，品质这件东西就废了。 */
  return Math.max(WF.VALUE_FLOOR[fi.rarity] || 8, v);
};
