/* ============================================================
   水面：实时平面反射 + 多向波 + 菲涅尔 + 太阳镜面 + 浅水透明 + 岸线浪花
   ============================================================ */
(function () {
  var U = WF.util;

  var VERT = [
    'uniform float uTime; uniform float uAmp; uniform float uSpeed;',
    'uniform mat4 uReflMatrix;',
    'uniform float c1; uniform float c2; uniform float c3; uniform float p1; uniform float p2; uniform float p3;',
    'varying vec4 vReflUv;',
    'varying vec3 vWorld; varying vec3 vNormal; varying float vH;',
    'void main(){',
    '  vec3 p = position;',
    '  float x = p.x, z = p.y;',   // 平面几何在 XY，旋转后映射
    '  float t = uTime;',
    '  float h = 0.0; vec2 dh = vec2(0.0);',
    '  vec4 waves[5];',
    '  waves[0] = vec4(0.82, 0.57, 0.115, 1.00);',
    '  waves[1] = vec4(-0.48, 0.88, 0.190, 0.54);',
    '  waves[2] = vec4(0.94, -0.34, 0.320, 0.30);',
    '  waves[3] = vec4(-0.18, -0.98, 0.560, 0.16);',
    '  waves[4] = vec4(0.35, 0.94, 1.050, 0.075);',
    '  for (int i = 0; i < 5; i++){',
    '    vec4 w = waves[i];',
    '    float ph = (w.x * x + w.y * z) * w.z + t * w.w * uSpeed;',
    '    h += w.w * sin(ph) * uAmp;',
    '    float c = w.w * cos(ph) * uAmp * w.z;',
    '    dh += vec2(w.x, w.y) * c;',
    '  }',
    /* 近岸把波压平：水面在岸线处必须是"平的"，否则一波涌上来就爬过沙滩，
       在沙面上盖出一条忽明忽暗的水带——那条水线就是这么来的 */
    '  float sz = c1 * sin(x * 0.0165 + p1) + c2 * sin(x * 0.041 + p2) + c3 * sin(x * 0.0092 + p3);',
    '  float dS = sz - z;',
    '  float wDamp = 1.0 - smoothstep(-16.0, 2.5, dS);',
    '  h *= wDamp; dh *= wDamp;',
    '  vec4 world = modelMatrix * vec4(x, h, z, 1.0);',
    '  vWorld = world.xyz;',
    '  vNormal = normalize(vec3(-dh.x, 1.0, -dh.y));',
    '  vH = h;',
    /* 反射贴图用投影坐标取：把每一个波动后的水面点投回镜像相机，
       这样倒影和真实几何在同一个世界位置上完全对得上（不会错位） */
    '  vReflUv = uReflMatrix * vec4(world.xyz, 1.0);',
    '  gl_Position = projectionMatrix * viewMatrix * world;',
    '}'
  ].join('\n');

  var FRAG = [
    'uniform sampler2D uReflection; uniform sampler2D uNormalTex; uniform sampler2D uNoiseTex;',
    'uniform samplerCube uSkyCube;',
    'uniform vec2 uResolution; uniform float uTime; uniform vec3 uSunDir; uniform vec3 uSunColor;',
    'uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uFoam; uniform vec3 uSkyCol;',
    'uniform float uAmp; uniform float uClarity; uniform float uReflDistort; uniform float uReflMix;',
    'uniform float c1; uniform float c2; uniform float c3; uniform float p1; uniform float p2; uniform float p3;',
    'uniform float shelf; uniform float maxDepth; uniform float uBeach;',
    'varying vec4 vReflUv;',
    'varying vec3 vWorld; varying vec3 vNormal; varying float vH;',

    'float shoreZ(float x){ return c1*sin(x*0.0165+p1) + c2*sin(x*0.041+p2) + c3*sin(x*0.0092+p3); }',

    'void main(){',
    '  vec3 V = normalize(cameraPosition - vWorld);',
    '  vec3 N = vNormal;',
    /* 细节法线：三层不同尺度的流动噪声（近处细碎波纹 / 中景涌浪 / 远处衰减） */
    '  float dist = length(cameraPosition - vWorld);',
    /* 细节法线衰减：以前 40 m 之外直接归零，近处"满是细波纹"、远处"一面镜子"，
       两者之间就在水面上拉出一条笔直的过渡带（玩家看到的那条分割线）。
       现在远处仍保留三成波纹，渐变拉到 700 m，界线彻底散掉。 */
    '  float detFade = mix(0.30, 1.0, smoothstep(700.0, 25.0, dist));',
    '  vec2 uv1 = vWorld.xz * 0.21 + vec2(uTime * 0.021, uTime * 0.013);',
    '  vec2 uv2 = vWorld.xz * 0.68 - vec2(uTime * 0.047, -uTime * 0.031);',
    '  vec2 uv3 = vWorld.xz * 2.35 + vec2(uTime * 0.115, uTime * 0.082);',
    '  vec3 n1 = texture2D(uNormalTex, uv1).xyz * 2.0 - 1.0;',
    '  vec3 n2 = texture2D(uNormalTex, uv2).xyz * 2.0 - 1.0;',
    '  vec3 n3 = texture2D(uNormalTex, uv3).xyz * 2.0 - 1.0;',
    '  vec2 det = (n1.xy * 0.55 + n2.xy * 0.34 + n3.xy * 0.20) * (0.60 + 0.55 * uAmp) * detFade;',
    '  N = normalize(vec3(N.x + det.x, N.y, N.z + det.y));',
    /* 大尺度涌浪：靠解析正弦算，不读贴图。远处细节贴图已经 mip 成一团平地，
       反射瞬间变成"一面灰镜子"，跟近处的波纹水面判若两样——那条视平线附近的横线就是这么来的。
       这套低频法线在几百米外依然稳定，把远处的水面打散成一条条长浪。 */
    '  float wf = mix(0.06, 0.50, smoothstep(35.0, 380.0, dist));',
    '  float bg1 = sin(vWorld.x * 0.075 + uTime * 0.55) * 0.58 + sin(vWorld.z * 0.061 - uTime * 0.42) * 0.46;',
    '  float bg2 = cos(vWorld.x * 0.048 - uTime * 0.37) * 0.52 + cos(vWorld.z * 0.083 + uTime * 0.60) * 0.48;',
    '  N = normalize(vec3(N.x + bg1 * wf, N.y, N.z + bg2 * wf));',

    /* 水深（解析岸线） */
    '  float shore = shoreZ(vWorld.x);',
    '  float d = shore - vWorld.z;',
    '  float depth = 0.0;',
    '  if (d < 0.0) {',
    '    float t = -d;',
    '    float sh = min(t * shelf, 3.6);',
    '    float dp = maxDepth * (1.0 - exp(-max(0.0, t - 12.0) / 52.0));',
    '    depth = sh + dp;',
    '  }',
    /* 水深里掺一点低频噪声：纯解析出来的 depth 等值线是一条笔直的斜线，
       屏幕上看着就像有人在水面上画了一道分割线。加了抖动以后浅滩边界变斑驳 */
    '  float dJit = texture2D(uNoiseTex, vWorld.xz * 0.0125).r - 0.5;',
    '  dJit += (texture2D(uNoiseTex, vWorld.xz * 0.045 + vec2(0.31, 0.67)).r - 0.5) * 0.55;',
    '  float thick = max(0.0, depth + vH * 0.55);',
    /* 只让"颜色"跟着抖动走，透明度仍用真实厚度，否则整片水会忽深忽浅发灰 */
    '  float thickC = max(0.0, thick + dJit * 0.55);',

    /* 反射：天空立方体按真实反射光线求值 + 平面反射按投影坐标取（严丝合缝对齐）
       注意两点，都是为了"倒影不像贴上去的方块"：
       1) 用真实法线做双尺度扰动（大摆动 + 细碎纹），把倒影边打散成水面波纹；
       2) 4 抽头 + 纵向拉长的模糊采样，让远处倒影散开，而不是保留一条硬边。 */
    '  vec2 ruv = vReflUv.xy / max(vReflUv.w, 0.0001);',
    '  float wScale = (1.0 / (1.0 + thick * 0.20)) * (1.0 / (1.0 + dist * 0.020));',
    '  vec2 wob = N.xz * uReflDistort * 1.3 * wScale + vec2(n3.x, n3.y) * 0.0022 * wScale;',
    '  vec2 suv0 = ruv + wob;',
    /* 反射贴图边界：以前只有 0.04 的过渡，倒影（山的影子）到贴图边缘时"啪"一下
       切开，水面上就多出一条斜的硬线。改成一大段柔和衰减，让倒影自然散掉。 */
    '  float eX = min(suv0.x, 1.0 - suv0.x);',
    '  float eY = min(suv0.y, 1.0 - suv0.y);',
    '  float edgeFade = smoothstep(0.0, 0.46, min(eX, eY));',
    '  vec2 tpx = vec2(1.0) / max(uResolution, vec2(1.0));',
    '  float blur = 0.7 + smoothstep(30.0, 420.0, dist) * 1.2;',
    '  vec2 px = tpx * blur;',
    '  vec3 refl = vec3(0.0);',
    '  refl += texture2D(uReflection, clamp(suv0 + vec2( px.x * 0.9,  px.y * 1.5), vec2(0.001), vec2(0.999))).rgb * 0.34;',
    '  refl += texture2D(uReflection, clamp(suv0 + vec2(-px.x * 0.8,  px.y * 2.6), vec2(0.001), vec2(0.999))).rgb * 0.26;',
    '  refl += texture2D(uReflection, clamp(suv0 + vec2( px.x * 0.4, -px.y * 1.1), vec2(0.001), vec2(0.999))).rgb * 0.22;',
    '  refl += texture2D(uReflection, clamp(suv0 + vec2(-px.x * 0.5,  px.y * 0.5), vec2(0.001), vec2(0.999))).rgb * 0.18;',
    '  vec3 R = reflect(-V, N);',
    '  R.y = abs(R.y) + 0.004;',
    /* 远景反射用更高 mip：平面反射贴图在远处会被拉成一道道条纹，
       模糊掉以后那条"水面上凭空出现的分割线"就没了 */
    '  float skyBias = mix(0.6, 3.4, smoothstep(20.0, 160.0, dist));',
    '  vec3 skyR = textureCube(uSkyCube, R, skyBias).rgb;',
    /* 倒影压暗并掺进水色：山体倒影原本又亮又糊，浮在水上像一块漂着的浅滩 */
    '  vec3 reflTone = mix(refl, uDeep * 1.10, 0.62) * 0.52;',
    '  reflTone = mix(reflTone, uDeep * 1.30, smoothstep(40.0, 320.0, dist) * 0.45);',
    /* 远处（贴地平线那一带）投影 UV 变化极快，反射贴图的边界会被压成一条硬线，
       所以按"离相机的距离"把远处反射缓缓收进天空色——这条过渡在屏幕上很宽，看不出来 */
    '  float distFadeR = smoothstep(28.0, 135.0, dist);',
    /* 远处收进的颜色不能直接用天顶天空色——那和近处的青绿是两套色，
       一收就出现一条横贯画面的色带。改成"深水色 + 一点天光"，跟水体同源 */
    '  vec3 farTone = mix(uDeep * 1.30, uSkyCol, 0.26);',
    '  vec3 skyRefl = mix(mix(skyR, reflTone, uReflMix * edgeFade), farTone, distFadeR * 0.80);',

    /* 水体颜色：浅→深的过渡必须拉得很宽。以前的分母只有 1.2+clarity*4（约 3 m），
       颜色在两三米内就跑完，掠射视角一压，浅滩边缘就成了水面上一条斜的硬线 */
    '  float tD = clamp(thickC / (3.4 + uClarity * 8.0), 0.0, 1.0);',
    /* 起点就给 34% 深水色：近岸不再一片亮青绿，和远处水体才连得成一片，
       否则掠射视角下"浅滩色 / 深水色"就是横在画面中间的一条带 */
    '  float tt = 0.34 + 0.66 * (tD * tD * (3.0 - 2.0 * tD));',
    '  vec3 body = mix(uShallow, uDeep, tt) * 0.82;',
    '  float crest = clamp((vH / max(uAmp, 0.001)) * 0.5 + 0.5, 0.0, 1.0);',
    '  body += uShallow * 0.22 * pow(crest, 4.0) * (0.2 + 0.3 * uClarity);',

    /* 菲涅尔 */
    '  float fres = 0.018 + 0.982 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);',
    '  fres = mix(fres, 0.62, smoothstep(45.0, 900.0, dist));',
    '  vec3 col = mix(body, skyRefl, clamp(fres, 0.0, 0.84));',

    /* 太阳镜面 + 碎光 */
    '  vec3 H = normalize(uSunDir + V);',
    '  float spec = pow(max(dot(N, H), 0.0), 620.0);',
    '  float glitter = pow(max(dot(N, H), 0.0), 2600.0);',
    '  col += uSunColor * (spec * 2.3 + glitter * 10.0) * clamp(dot(uSunDir, vec3(0.0,1.0,0.0)) + 0.42, 0.0, 1.0);',
    '  float sheen = pow(max(dot(N, normalize(uSunDir + vec3(0.0, 2.0, 0.0))), 0.0), 6.0) * 0.045;',
    '  col += uSunColor * sheen;',

    /* 浪花 */
    '  float fn = texture2D(uNoiseTex, vWorld.xz * 0.075 + vec2(uTime * 0.02, -uTime * 0.014)).r;',
    '  float fn2 = texture2D(uNoiseTex, vWorld.xz * 0.24 - vec2(uTime * 0.035, uTime * 0.02)).r;',
    /* 浪花：原来 edge 的宽度给到 0.55 m 水深，整片浅滩都被糊成白色，
       掠射视角看过去就是水面上一块惨白的硬边——那才是用户说的"分割线"。
       现在只留贴岸一两米的窄白沫，并且要求噪声成条才亮，中间留出透水的青绿 */
    '  float edge = smoothstep(0.20, 0.0, thickC) * smoothstep(-0.5, 0.2, vH + 0.4);',
    '  float band = smoothstep(0.52, 0.94, fn * 0.62 + fn2 * 0.5);',
    '  float foam = clamp(edge * (0.12 + 0.88 * band), 0.0, 1.0) * 0.50;',
    '  foam += smoothstep(0.80, 1.0, crest) * smoothstep(0.66, 0.98, fn2) * 0.18 * clamp(uAmp, 0.0, 1.4);',
    '  col = mix(col, uFoam, clamp(foam, 0.0, 0.62));',

    /* 透明：水是"略微透明"的介质 —— 浅水能看见河床/礁石/鱼，
       深水也留一点通透感（alpha 不封顶到 1），否则水下什么都看不到 */
    '  float alpha = mix(0.90, 0.965, smoothstep(0.0, 20.0, thick));',
    /* 远处再收一档：40 m 外的水几乎不透了，河床的起伏就不会在画面里拉成一条条色带 */
    '  alpha = mix(alpha, 0.975, smoothstep(35.0, 110.0, dist));',
    '  alpha = max(alpha, fres * 0.80);',
    '  alpha = max(alpha, foam * 0.90);',
    /* 陆地一侧：alpha 按"地形已经抬出水面多高"来淡出，跟地形走。
       以前的写法是让 alpha 从岸线往海侧 0.55 m 内淡到 0，
       结果近岸那一圈水凭空变透明、露出沙子，水里就多出一条硬邦邦的分界线。 */
    '  float hT = 0.0;',
    '  if (d > 0.0) {',
    '    hT = uBeach * d * (1.0 - exp(-d / 2.6)) + 0.26 * smoothstep(0.0, 1.0, d);',
    '  }',
    '  alpha *= 1.0 - smoothstep(0.008, 0.090, hT);',
    '  alpha = clamp(alpha, 0.0, 1.0);',
    '  gl_FragColor = vec4(col, alpha);',
    '}'
  ].join('\n');

  /* 程序化细节贴图 */
  function makeNoiseTexture(size) {
    var data = new Uint8Array(size * size * 4);
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var i = (y * size + x) * 4;
        var v = U.fbm(x / size * 9, y / size * 9, 4) * 255;
        data[i] = v; data[i + 1] = v; data[i + 2] = v; data[i + 3] = 255;
      }
    }
    var tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  function makeNormalTexture(size) {
    var data = new Uint8Array(size * size * 4);
    var h = function (x, y) { return U.fbm(x / size * 14 + 3, y / size * 14 + 7, 4); };
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var i = (y * size + x) * 4;
        var hl = h((x - 1 + size) % size, y), hr = h((x + 1) % size, y);
        var hd = h(x, (y - 1 + size) % size), hu = h(x, (y + 1) % size);
        var nx = (hl - hr) * 2.4, ny = (hd - hu) * 2.4;
        var nz = 1.0;
        var len = Math.sqrt(nx * nx + ny * ny + nz * nz);
        data[i] = Math.round((nx / len * 0.5 + 0.5) * 255);
        data[i + 1] = Math.round((ny / len * 0.5 + 0.5) * 255);
        data[i + 2] = Math.round((nz / len * 0.5 + 0.5) * 255);
        data[i + 3] = 255;
      }
    }
    var tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  WF.createWater = function (region, reflectionTexture, sizePx) {
    var N = 300, HALF = 900, P = 1.55;
    var count = (N + 1) * (N + 1);
    var pos = new Float32Array(count * 3);
    var uv = new Float32Array(count * 2);
    var idx = [];
    var map = function (u) { var s = u < 0 ? -1 : 1; return s * Math.pow(Math.abs(u), P) * HALF; };
    var k = 0;
    for (var j = 0; j <= N; j++) {
      var v = (j / N) * 2 - 1;
      for (var i = 0; i <= N; i++) {
        var u = (i / N) * 2 - 1;
        pos[k * 3] = map(u); pos[k * 3 + 1] = map(v); pos[k * 3 + 2] = 0;
        uv[k * 2] = i / N; uv[k * 2 + 1] = j / N;
        k++;
      }
    }
    for (var jj = 0; jj < N; jj++) {
      for (var ii = 0; ii < N; ii++) {
        var a = jj * (N + 1) + ii, b = a + 1, c = a + N + 1, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);

    var env = region.env;
    var p = U.terrainParams(region);

    var mat = new THREE.ShaderMaterial({
      uniforms: {
        uReflection: { value: reflectionTexture },
        uSkyCube: { value: null },
        uNormalTex: { value: makeNormalTexture(256) },
        uNoiseTex: { value: makeNoiseTexture(256) },
        uResolution: { value: new THREE.Vector2(sizePx.w, sizePx.h) },
        uTime: { value: 0 },
        uSunDir: { value: WF.sunDirection(env) },
        uSunColor: { value: new THREE.Color(env.sun.color).multiplyScalar(env.sun.intensity * 0.6) },
        uDeep: { value: new THREE.Color(env.water.deep) },
        uShallow: { value: new THREE.Color(env.water.shallow) },
        uFoam: { value: new THREE.Color(env.water.foam) },
        uSkyCol: { value: new THREE.Color(env.sky.horizon).lerp(new THREE.Color(env.sky.zenith), 0.35) },
        uAmp: { value: env.water.amp },
        uSpeed: { value: env.water.speed },
        uClarity: { value: env.water.clarity },
        uReflDistort: { value: 0.005 + env.water.chop * 0.011 },
        uReflMix: { value: 0.9 },
        uReflMatrix: { value: new THREE.Matrix4() },
        c1: { value: p.c1 }, c2: { value: p.c2 }, c3: { value: p.c3 },
        p1: { value: p.p1 }, p2: { value: p.p2 }, p3: { value: p.p3 },
        shelf: { value: p.shelf }, maxDepth: { value: p.maxDepth },
        uBeach: { value: p.beachSlope }
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    var mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 0;
    mesh.renderOrder = 2;
    mesh.frustumCulled = false;
    return mesh;
  };
})();
