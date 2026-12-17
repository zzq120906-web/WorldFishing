/* ============================================================
   天空：程序化大气 + 云 + 太阳，烘焙成立方体贴图（作为背景与环境光）
   ============================================================ */
(function () {
  var U = WF.util;

  var VERT = [
    'varying vec3 vDir;',
    'void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }'
  ].join('\n');

  var FRAG = [
    'varying vec3 vDir;',
    'uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uSunColor;',
    'uniform vec3 uSunDir; uniform float uHaze; uniform float uCloud;',
    'float hash21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }',
    'float vnoise(vec2 p){',
    '  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);',
    '  float a = hash21(i), b = hash21(i+vec2(1.0,0.0)), c = hash21(i+vec2(0.0,1.0)), d = hash21(i+vec2(1.0,1.0));',
    '  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);',
    '}',
    'float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<5;i++){ s+=a*vnoise(p); p*=2.03; a*=0.5; } return s; }',
    'void main(){',
    '  vec3 dir = normalize(vDir);',
    '  float h = dir.y;',
    /* 地平线色随方位变化：朝阳一侧暖金，背阳一侧蓝灰 —— 真实大气散射的关键 */
    '  float sd = max(dot(dir, uSunDir), 0.0);',
    '  vec2 daz = normalize(dir.xz + 1e-5), saz = normalize(uSunDir.xz + 1e-5);',
    '  float az = clamp(dot(daz, saz) * 0.5 + 0.5, 0.0, 1.0);',
    '  vec3 horCool = uZenith * 1.55 + uHorizon * 0.11;',
    '  vec3 hor = mix(horCool, uHorizon, pow(az, 2.8));',
    '  hor = mix(hor, horCool * 1.06, smoothstep(0.42, 0.0, h));',
    '  vec3 sky = mix(hor, uZenith, pow(clamp(h,0.0,1.0), 0.62));',
    '  sky = mix(hor * 0.86, sky, smoothstep(-0.16, 0.05, h));',
    '  sky += uSunColor * pow(sd, 6.0) * 0.26 * uHaze;',
    '  sky += uSunColor * pow(sd, 60.0) * 0.5;',
    '  if (h > -0.02) {',
    '    vec2 cuv = dir.xz / max(0.10, h + 0.32) * 0.55;',
    '    float c = fbm(cuv * 1.15 + vec2(3.1, -1.7));',
    '    float c2 = fbm(cuv * 2.9 + vec2(-8.0, 5.0));',
    '    float mask = smoothstep(1.0 - uCloud, 1.0 - uCloud + 0.28, c * 0.72 + c2 * 0.28);',
    '    mask *= smoothstep(-0.01, 0.20, h);',
    '    float lit = clamp(0.35 + pow(sd, 3.0) * 1.5, 0.0, 1.6);',
    '    vec3 cloudCol = mix(hor * 0.70, uSunColor * 0.92 + hor * 0.28, lit * 0.8);',
    '    sky = mix(sky, cloudCol, mask * 0.94);',
    '  }',
    '  sky += uSunColor * smoothstep(0.99955, 0.99986, sd) * 9.0;',
    '  gl_FragColor = vec4(sky, 1.0);',
    '}'
  ].join('\n');

  WF.sunDirection = function (env) {
    var el = env.sun.elev * Math.PI / 180;
    var az = env.sun.azim * Math.PI / 180;
    return new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize();
  };

  WF.buildSky = function (region, renderer) {
    var env = region.env;
    var sunDir = WF.sunDirection(env);
    var mat = new THREE.ShaderMaterial({
      uniforms: {
        uZenith: { value: new THREE.Color(env.sky.zenith) },
        uHorizon: { value: new THREE.Color(env.sky.horizon) },
        uSunColor: { value: new THREE.Color(env.sky.sun) },
        uSunDir: { value: sunDir },
        uHaze: { value: env.sky.haze },
        uCloud: { value: env.sky.cloud }
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.BackSide,
      depthWrite: false
    });

    var skyScene = new THREE.Scene();
    var dome = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), mat);
    skyScene.add(dome);

    var rt = new THREE.WebGLCubeRenderTarget(512, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter
    });
    var cam = new THREE.CubeCamera(0.1, 200, rt);
    cam.update(renderer, skyScene);

    var pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileCubemapShader();
    var envRT = pmrem.fromCubemap(rt.texture);

    return {
      background: rt.texture,
      environment: envRT.texture,
      sunDir: sunDir,
      dispose: function () {
        rt.dispose(); envRT.dispose(); pmrem.dispose();
        dome.geometry.dispose(); mat.dispose();
      }
    };
  };
})();
