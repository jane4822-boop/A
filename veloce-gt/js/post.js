/* VELOCE GT — post pipeline: HDR bloom, radial speed blur, streaks, ACES, grade */
(function () {
  const VG = window.VG;

  const quadVert = `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

  const brightFrag = `
    uniform sampler2D tDiffuse; uniform float uThreshold; uniform float uKnee; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      // peak-channel mask: saturated red/blue LEDs never reach a luminance threshold
      float peak = max(c.r, max(c.g, c.b));
      float k = smoothstep(uThreshold, uThreshold + uKnee, peak);
      gl_FragColor = vec4(c * k, 1.0);
    }`;

  const blurFrag = `
    uniform sampler2D tDiffuse; uniform vec2 uDir; uniform vec2 uTexel; varying vec2 vUv;
    void main(){
      vec3 sum = vec3(0.0);
      float w[5];
      w[0]=0.227027; w[1]=0.1945946; w[2]=0.1216216; w[3]=0.054054; w[4]=0.016216;
      sum += texture2D(tDiffuse, vUv).rgb * w[0];
      for(int i=1;i<5;i++){
        vec2 off = uTexel * uDir * float(i) * 1.6;
        sum += texture2D(tDiffuse, vUv + off).rgb * w[i];
        sum += texture2D(tDiffuse, vUv - off).rgb * w[i];
      }
      gl_FragColor = vec4(sum, 1.0);
    }`;

  const compFrag = `
    uniform sampler2D tScene; uniform sampler2D tBloom;
    uniform float uTime, uBlur, uStreak, uExposure, uBloom, uVignette, uPerfect, uShake, uFlash, uMenu;
    uniform vec2 uRes;
    varying vec2 vUv;

    vec3 aces(vec3 x){
      const float a=2.51, b=0.03, c=2.43, d=0.59, e=0.14;
      return clamp((x*(a*x+b))/(x*(c*x+d)+e), 0.0, 1.0);
    }
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

    void main(){
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      float r = length(c);
      float ca = (0.0006 + uBlur * 0.0022) * r;

      // radial speed blur
      vec3 col = vec3(0.0);
      float wsum = 0.0;
      float amt = uBlur * 0.07;
      for (int i = 0; i < 8; i++) {
        float t = float(i) / 7.0;
        vec2 off = c * amt * t * (0.35 + r * 1.4);
        vec3 s;
        s.r = texture2D(tScene, uv - off + vec2(ca, 0.0)).r;
        s.g = texture2D(tScene, uv - off).g;
        s.b = texture2D(tScene, uv - off - vec2(ca, 0.0)).b;
        float w = 1.0 - t * 0.62;
        col += s * w; wsum += w;
      }
      col /= wsum;

      // radial speed streaks
      if (uStreak > 0.001) {
        float ang = atan(c.y, c.x);
        float ray = sin(ang * 38.0 + uTime * 7.0) * 0.5 + 0.5;
        ray = pow(ray, 9.0);
        float band = smoothstep(0.52, 0.78, r) * (1.0 - smoothstep(0.78, 1.05, r));
        col += uStreak * ray * band * vec3(0.55, 0.78, 1.0) * 0.55;
        float ray2 = sin(ang * 21.0 - uTime * 4.0) * 0.5 + 0.5;
        col += uStreak * pow(ray2, 11.0) * band * vec3(1.0, 0.6, 0.9) * 0.35;
      }

      // bloom
      vec3 bloom = texture2D(tBloom, uv).rgb;
      col += bloom * uBloom * mix(vec3(1.0), vec3(1.12, 0.98, 1.16), uPerfect);

      // nitro tint
      col = mix(col, col * vec3(0.72, 0.92, 1.35) + vec3(0.0, 0.02, 0.09), uBlur * 0.34);
      col += vec3(0.10, 0.02, 0.16) * uPerfect * (0.25 + r);

      // flash (takedown / explosion)
      col += uFlash * vec3(1.0, 0.85, 0.6);

      // exposure + tone map
      col = aces(col * uExposure);

      // grade: teal shadows / warm highs
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(col, col * vec3(0.92, 1.02, 1.12), (1.0 - l) * 0.35);
      col = mix(col, col * vec3(1.06, 1.0, 0.95), l * 0.28);
      col = mix(vec3(l), col, 1.08);

      // vignette
      float vig = smoothstep(0.95, 0.22, r);
      col *= mix(1.0, vig, uVignette);

      // gamma
      col = pow(max(col, 0.0), vec3(1.0/2.2));

      // film grain
      float g = hash(uv * uRes + uTime * 37.0);
      col += (g - 0.5) * 0.022;

      gl_FragColor = vec4(col, 1.0);
    }`;

  VG.Post = function (renderer, opts) {
    opts = opts || {};
    const samples = opts.samples === undefined ? 4 : opts.samples;
    const sceneRT = new THREE.WebGLRenderTarget(2, 2, {
      type: THREE.HalfFloatType, samples, depthBuffer: true,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter
    });
    const brightRT = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false });
    const blurA = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false });
    const blurB = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false });

    const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quadGeo = new THREE.PlaneGeometry(2, 2);
    const quadScene = new THREE.Scene();
    const quad = new THREE.Mesh(quadGeo, null);
    quad.frustumCulled = false;
    quadScene.add(quad);

    const brightMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: sceneRT.texture }, uThreshold: { value: 1.35 }, uKnee: { value: 0.25 } },
      vertexShader: quadVert, fragmentShader: brightFrag, depthTest: false, depthWrite: false
    });
    const blurMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: brightRT.texture }, uDir: { value: new THREE.Vector2(1, 0) }, uTexel: { value: new THREE.Vector2(1, 1) } },
      vertexShader: quadVert, fragmentShader: blurFrag, depthTest: false, depthWrite: false
    });
    const compMat = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: sceneRT.texture },
        tBloom: { value: blurB.texture },
        uTime: { value: 0 },
        uBlur: { value: 0 },
        uStreak: { value: 0 },
        uExposure: { value: 1.22 },
        uBloom: { value: 0.30 },
        uVignette: { value: 0.62 },
        uPerfect: { value: 0 },
        uShake: { value: 0 },
        uFlash: { value: 0 },
        uMenu: { value: 0 },
        uRes: { value: new THREE.Vector2(1, 1) }
      },
      vertexShader: quadVert, fragmentShader: compFrag, depthTest: false, depthWrite: false
    });

    let W = 2, H = 2;
    const api = {
      sceneRT,
      setSize(w, h, pr) {
        W = Math.floor(w * pr); H = Math.floor(h * pr);
        sceneRT.setSize(W, H);
        brightRT.setSize(Math.max(2, Math.floor(W / 2)), Math.max(2, Math.floor(H / 2)));
        blurA.setSize(Math.max(2, Math.floor(W / 2)), Math.max(2, Math.floor(H / 2)));
        blurB.setSize(Math.max(2, Math.floor(W / 2)), Math.max(2, Math.floor(H / 2)));
        compMat.uniforms.uRes.value.set(W, H);
        const hw = Math.max(2, Math.floor(W / 2)), hh = Math.max(2, Math.floor(H / 2));
        blurMat.uniforms.uTexel.value.set(1 / hw, 1 / hh);
      },
      render(scene, camera, params) {
        params = params || {};
        const u = compMat.uniforms;
        u.uTime.value = params.time || 0;
        u.uBlur.value = params.blur || 0;
        u.uStreak.value = params.streak || 0;
        u.uPerfect.value = params.perfect || 0;
        u.uFlash.value = params.flash || 0;
        u.uExposure.value = params.exposure !== undefined ? params.exposure : 1.05;
        u.uBloom.value = params.bloom !== undefined ? params.bloom : 0.55;
        u.uVignette.value = params.vignette !== undefined ? params.vignette : 0.9;

        renderer.setRenderTarget(sceneRT);
        renderer.clear();
        renderer.render(scene, camera);

        // bright
        quad.material = brightMat;
        brightMat.uniforms.tDiffuse.value = sceneRT.texture;
        renderer.setRenderTarget(brightRT);
        renderer.clear();
        renderer.render(quadScene, quadCam);

        // blur H -> A
        quad.material = blurMat;
        blurMat.uniforms.tDiffuse.value = brightRT.texture;
        blurMat.uniforms.uDir.value.set(1, 0);
        renderer.setRenderTarget(blurA);
        renderer.clear();
        renderer.render(quadScene, quadCam);

        // blur V -> B
        blurMat.uniforms.tDiffuse.value = blurA.texture;
        blurMat.uniforms.uDir.value.set(0, 1);
        renderer.setRenderTarget(blurB);
        renderer.clear();
        renderer.render(quadScene, quadCam);

        // composite
        quad.material = compMat;
        renderer.setRenderTarget(null);
        renderer.clear();
        renderer.render(quadScene, quadCam);
      }
    };
    return api;
  };
})();
