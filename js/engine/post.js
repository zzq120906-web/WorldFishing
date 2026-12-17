/* ============================================================
   后期处理：HDR 场景缓冲 → Bloom → ACES → 暗角 / 色散 / 颗粒
   ============================================================ */
(function () {
  var QUAD_VERT = [
    'varying vec2 vUv;',
    'void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
  ].join('\n');

  var BRIGHT_FRAG = [
    'varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uThreshold;',
    'void main(){',
    '  vec3 c = texture2D(tDiffuse, vUv).rgb;',
    '  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));',
    '  float k = smoothstep(uThreshold, uThreshold + 0.55, l);',
    '  gl_FragColor = vec4(c * k, 1.0);',
    '}'
  ].join('\n');

  var BLUR_FRAG = [
    'varying vec2 vUv; uniform sampler2D tDiffuse; uniform vec2 uDir;',
    'void main(){',
    '  vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.227027;',
    '  vec2 o1 = uDir * 1.3846153846, o2 = uDir * 3.2307692308;',
    '  sum += texture2D(tDiffuse, vUv + o1).rgb * 0.3162162162;',
    '  sum += texture2D(tDiffuse, vUv - o1).rgb * 0.3162162162;',
    '  sum += texture2D(tDiffuse, vUv + o2).rgb * 0.0702702703;',
    '  sum += texture2D(tDiffuse, vUv - o2).rgb * 0.0702702703;',
    '  gl_FragColor = vec4(sum, 1.0);',
    '}'
  ].join('\n');

  var FINAL_FRAG = [
    'varying vec2 vUv;',
    'uniform sampler2D tDiffuse; uniform sampler2D tBloom;',
    'uniform float uBloom; uniform float uExposure; uniform float uTime; uniform float uVignette;',
    'vec3 aces(vec3 x){',
    '  float a=2.51, b=0.03, c=2.43, d=0.59, e=0.14;',
    '  return clamp((x*(a*x+b))/(x*(c*x+d)+e), 0.0, 1.0);',
    '}',
    'void main(){',
    '  vec2 uv = vUv;',
    '  vec2 d = uv - 0.5;',
    '  float r2 = dot(d, d);',
    '  float ca = r2 * 0.006;',
    '  vec3 base;',
    '  base.r = texture2D(tDiffuse, uv + d * ca).r;',
    '  base.g = texture2D(tDiffuse, uv).g;',
    '  base.b = texture2D(tDiffuse, uv - d * ca).b;',
    '  vec3 bloom = texture2D(tBloom, uv).rgb;',
    '  vec3 c = base + bloom * uBloom;',
    '  c *= uExposure;',
    '  c = aces(c);',
    '  c = mix(c, smoothstep(0.0, 1.0, c), 0.28);',
    '  float vig = smoothstep(1.02, 0.24, length(d) * 1.42);',
    '  c *= mix(1.0, vig, uVignette);',
    '  float g = fract(sin(dot(uv * vec2(1.0 + uTime * 0.0007, 1.0) + uTime * 0.0003, vec2(12.9898, 78.233))) * 43758.5453);',
    '  c += (g - 0.5) * 0.007 * smoothstep(0.02, 0.45, dot(c, vec3(0.33)));',
    '  c = pow(max(c, vec3(0.0)), vec3(1.0/2.2));',
    '  gl_FragColor = vec4(c, 1.0);',
    '}'
  ].join('\n');

  WF.createPost = function (renderer) {
    var size = new THREE.Vector2();
    renderer.getSize(size);
    var dpr = renderer.getPixelRatio();
    var W = Math.floor(size.x * dpr), H = Math.floor(size.y * dpr);

    var rtScene = new THREE.WebGLRenderTarget(W, H, {
      type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      depthBuffer: true, stencilBuffer: false, samples: 4
    });
    var bw = Math.max(1, Math.floor(W / 2)), bh = Math.max(1, Math.floor(H / 2));
    var rtBright = new THREE.WebGLRenderTarget(bw, bh, {
      type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false
    });
    var rtA = rtBright.clone();
    var rtB = rtBright.clone();

    var quadGeo = new THREE.PlaneGeometry(2, 2);
    var quad = new THREE.Mesh(quadGeo);
    quad.frustumCulled = false;
    var quadScene = new THREE.Scene();
    quadScene.add(quad);
    var quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    var brightMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: rtScene.texture }, uThreshold: { value: 1.15 } },
      vertexShader: QUAD_VERT, fragmentShader: BRIGHT_FRAG, depthTest: false, depthWrite: false
    });
    var blurMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2() } },
      vertexShader: QUAD_VERT, fragmentShader: BLUR_FRAG, depthTest: false, depthWrite: false
    });
    var finalMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: rtScene.texture }, tBloom: { value: rtA.texture },
        uBloom: { value: 0.30 }, uExposure: { value: 1.0 }, uTime: { value: 0 },
        uVignette: { value: 0.62 }
      },
      vertexShader: QUAD_VERT, fragmentShader: FINAL_FRAG, depthTest: false, depthWrite: false
    });

    function blit(mat, target) {
      quad.material = mat;
      renderer.setRenderTarget(target);
      renderer.render(quadScene, quadCam);
    }

    var api = {
      rtScene: rtScene,
      uniforms: finalMat.uniforms,
      get renderTarget() { return rtScene; },
      setSize: function (w, h) {
        W = Math.floor(w); H = Math.floor(h);
        rtScene.setSize(W, H);
        var nw = Math.max(1, Math.floor(W / 2)), nh = Math.max(1, Math.floor(H / 2));
        rtBright.setSize(nw, nh); rtA.setSize(nw, nh); rtB.setSize(nw, nh);
      },
      setOptions: function (o) {
        if (o.bloom !== undefined) finalMat.uniforms.uBloom.value = o.bloom;
        if (o.exposure !== undefined) finalMat.uniforms.uExposure.value = o.exposure;
        if (o.vignette !== undefined) finalMat.uniforms.uVignette.value = o.vignette;
      },
      render: function (scene, camera, time) {
        renderer.setRenderTarget(rtScene);
        renderer.clear();
        renderer.render(scene, camera);

        brightMat.uniforms.tDiffuse.value = rtScene.texture;
        blit(brightMat, rtBright);

        var src = rtBright;
        var strides = [[1.0, 1.0], [1.8, 1.8]];
        for (var i = 0; i < strides.length; i++) {
          var s = strides[i];
          blurMat.uniforms.tDiffuse.value = src.texture;
          blurMat.uniforms.uDir.value.set(s[0] / rtBright.width, 0);
          blit(blurMat, rtA);
          blurMat.uniforms.tDiffuse.value = rtA.texture;
          blurMat.uniforms.uDir.value.set(0, s[1] / rtBright.height);
          blit(blurMat, rtB);
          src = rtB;
        }

        finalMat.uniforms.tDiffuse.value = rtScene.texture;
        finalMat.uniforms.tBloom.value = rtB.texture;
        finalMat.uniforms.uTime.value = time;
        blit(finalMat, null);
      }
    };
    return api;
  };
})();
