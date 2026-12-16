/* VELOCE GT — particles, skidmarks, debris, explosion rings, light trails */
(function () {
  const VG = window.VG;
  const V3 = THREE.Vector3;

  const pointFrag = `
    varying vec3 vColor; varying float vAlpha;
    void main(){
      vec2 d = gl_PointCoord - vec2(0.5);
      float r = length(d);
      float a = smoothstep(0.5, 0.06, r) * vAlpha;
      if (a < 0.01) discard;
      gl_FragColor = vec4(vColor, a);
    }`;
  const pointVert = `
    attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
    varying vec3 vColor; varying float vAlpha;
    void main(){
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = min(aSize * (320.0 / max(1.0, -mv.z)), 96.0);
      vColor = aColor; vAlpha = aAlpha;
    }`;

  function makePointPool(scene, max, additive) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(max * 3);
    const size = new Float32Array(max);
    const alpha = new Float32Array(max);
    const color = new Float32Array(max * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(color, 3));
    const mat = new THREE.ShaderMaterial({
      vertexShader: pointVert, fragmentShader: pointFrag,
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    scene.add(pts);
    const parts = new Array(max);
    for (let i = 0; i < max; i++) parts[i] = { alive: false };
    return { geo, pos, size, alpha, color, parts, cursor: 0, max, pts };
  }

  class Trail {
    constructor(scene, color, segs) {
      this.segs = segs || 18;
      this.color = new THREE.Color(color);
      const geo = new THREE.BufferGeometry();
      this.pos = new Float32Array(this.segs * 2 * 3);
      const col = new Float32Array(this.segs * 2 * 3);
      this.colAttr = new THREE.BufferAttribute(col, 3);
      geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
      geo.setAttribute('color', this.colAttr);
      const idx = [];
      for (let i = 0; i < this.segs - 1; i++) {
        const a = i * 2, b = i * 2 + 1, c = (i + 1) * 2, d = (i + 1) * 2 + 1;
        idx.push(a, c, b, b, c, d);
      }
      geo.setIndex(idx);
      this.mat = new THREE.MeshBasicMaterial({
        vertexColors: true, transparent: true, blending: THREE.AdditiveBlending,
        depthWrite: false, side: THREE.DoubleSide, opacity: 0.9
      });
      this.mesh = new THREE.Mesh(geo, this.mat);
      this.mesh.frustumCulled = false;
      scene.add(this.mesh);
      this.hist = [];
      this.histB = [];
      for (let i = 0; i < this.segs; i++) { this.hist.push(null); this.histB.push(null); }
      this.filled = 0;
    }
    push(a, b) {
      for (let i = this.segs - 1; i > 0; i--) {
        this.hist[i] = this.hist[i - 1];
        this.histB[i] = this.histB[i - 1];
      }
      this.hist[0] = a.clone();
      this.histB[0] = b.clone();
      if (this.filled === 0) {
        for (let i = 1; i < this.segs; i++) { this.hist[i] = a.clone(); this.histB[i] = b.clone(); }
      }
      this.filled = Math.min(this.segs, this.filled + 1);
    }
    update(active) {
      const col = this.colAttr.array;
      for (let i = 0; i < this.segs; i++) {
        const i3 = i * 6;
        const A = this.hist[i] || { x: 0, y: -50, z: 0 };
        const B = this.histB[i] || A;
        this.pos[i3] = A.x; this.pos[i3 + 1] = A.y; this.pos[i3 + 2] = A.z;
        this.pos[i3 + 3] = B.x; this.pos[i3 + 4] = B.y; this.pos[i3 + 5] = B.z;
        const alive = active && i < this.filled;
        const f = alive ? VG.clamp(1 - i / this.segs, 0, 1) : 0;
        const fade = f * f * 0.30;
        col[i3] = this.color.r * fade; col[i3 + 1] = this.color.g * fade; col[i3 + 2] = this.color.b * fade;
        col[i3 + 3] = this.color.r * fade; col[i3 + 4] = this.color.g * fade; col[i3 + 5] = this.color.b * fade;
      }
      this.mesh.geometry.attributes.position.needsUpdate = true;
      this.colAttr.needsUpdate = true;
      if (!active) this.filled = Math.max(0, this.filled - 2);
    }
  }

  VG.Effects = function (scene, opts) {
    opts = opts || {};
    const MAX_SMOKE = 520, MAX_SPARK = 420, MAX_DUST = 260;
    const smoke = makePointPool(scene, MAX_SMOKE, false);
    const spark = makePointPool(scene, MAX_SPARK, true);
    const dust = makePointPool(scene, MAX_DUST, false);

    // skid marks: ring buffer of quads
    const MAXQ = 900;
    const skidGeo = new THREE.BufferGeometry();
    const skidPos = new Float32Array(MAXQ * 4 * 3);
    const skidAlpha = new Float32Array(MAXQ * 4);
    const skidIdx = [];
    for (let q = 0; q < MAXQ; q++) {
      const b = q * 4;
      skidIdx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
    skidGeo.setAttribute('position', new THREE.BufferAttribute(skidPos, 3));
    skidGeo.setAttribute('aAlpha', new THREE.BufferAttribute(skidAlpha, 1));
    skidGeo.setIndex(skidIdx);
    const skidMat = new THREE.ShaderMaterial({
      vertexShader: `attribute float aAlpha; varying float vAlpha;
        void main(){ vAlpha=aAlpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);} `,
      fragmentShader: `varying float vAlpha; void main(){ if(vAlpha<0.01) discard; gl_FragColor=vec4(0.02,0.02,0.03,vAlpha*0.85);} `,
      transparent: true, depthWrite: false
    });
    const skids = new THREE.Mesh(skidGeo, skidMat);
    skids.frustumCulled = false;
    scene.add(skids);
    let skidCursor = 0;
    const skidAge = new Float32Array(MAXQ).fill(1e9);

    // debris
    const MAXF = 340;
    const fragGeo = new THREE.BoxGeometry(1, 1, 1);
    const fragMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.5, vertexColors: false });
    const frags = new THREE.InstancedMesh(fragGeo, fragMat, MAXF);
    frags.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    frags.count = MAXF;
    frags.frustumCulled = false;
    scene.add(frags);
    const fState = [];
    for (let i = 0; i < MAXF; i++) fState.push({ alive: false, p: new V3(), v: new V3(), r: new V3(), w: new V3(), s: 1, life: 0, max: 1, color: new THREE.Color() });
    const dummy = new THREE.Object3D();
    for (let i = 0; i < MAXF; i++) {
      dummy.position.set(0, -999, 0); dummy.updateMatrix();
      frags.setMatrixAt(i, dummy.matrix);
      frags.setColorAt(i, new THREE.Color(1, 1, 1));
    }
    frags.instanceMatrix.needsUpdate = true;
    let fCursor = 0;

    // rings
    const rings = [];
    const ringGeo = new THREE.RingGeometry(0.6, 1.0, 40);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide, depthWrite: false
      }));
      m.visible = false;
      m.rotation.x = -Math.PI / 2;
      scene.add(m);
      rings.push({ mesh: m, life: 0, max: 1, scale: 1 });
    }
    let ringCursor = 0;

    // flash lights
    const lights = [];
    for (let i = 0; i < 4; i++) {
      const L = new THREE.PointLight(0xffaa66, 0, 60, 2);
      scene.add(L);
      lights.push({ light: L, life: 0, max: 1, peak: 0 });
    }
    let lightCursor = 0;

    const trails = [];
    for (let i = 0; i < 10; i++) trails.push(new Trail(scene, 0xff2244, 7));

    const groundFn = opts.ground || (() => 0);

    function alloc(pool, count) {
      const out = [];
      for (let k = 0; k < count; k++) {
        const i = pool.cursor;
        pool.cursor = (pool.cursor + 1) % pool.max;
        out.push(i);
      }
      return out;
    }

    return {
      /* tire smoke */
      emitSmoke(pos, vel, opts2) {
        const o = opts2 || {};
        const n = o.count || 1;
        const ids = alloc(smoke, n);
        for (const i of ids) {
          const p = smoke.parts[i];
          p.alive = true; p.life = 0; p.max = o.life || 1.1;
          p.vel = p.vel || new V3();
          p.vel.copy(vel);
          p.vel.x += (Math.random() - 0.5) * 1.6;
          p.vel.y = 0.6 + Math.random() * 1.4;
          p.vel.z += (Math.random() - 0.5) * 1.6;
          p.size = o.size || 1.1;
          p.grow = o.grow || 1.5;
          p.color = o.color || [0.72, 0.74, 0.8];
          p.x = pos.x; p.y = pos.y; p.z = pos.z;
          p.fade = o.fade || 0.55;
        }
      },
      emitDust(pos, count, color) {
        const ids = alloc(dust, count || 6);
        for (const i of ids) {
          const p = dust.parts[i];
          p.alive = true; p.life = 0; p.max = 0.8 + Math.random() * 0.5;
          p.vel = p.vel || new V3();
          p.vel.set((Math.random() - 0.5) * 5, 1 + Math.random() * 2.5, (Math.random() - 0.5) * 5);
          p.size = 1.0 + Math.random() * 0.9;
          p.grow = 1.4;
          p.color = color || [0.55, 0.5, 0.45];
          p.x = pos.x; p.y = pos.y; p.z = pos.z;
        }
      },
      emitSparks(pos, count, opts2) {
        const o = opts2 || {};
        const ids = alloc(spark, count || 10);
        for (const i of ids) {
          const p = spark.parts[i];
          p.alive = true; p.life = 0; p.max = 0.25 + Math.random() * 0.45;
          p.vel = p.vel || new V3();
          const sp = (o.speed || 12) * (0.4 + Math.random());
          p.vel.set((Math.random() - 0.5) * sp, Math.random() * sp * 0.8, (Math.random() - 0.5) * sp);
          p.size = 0.22 + Math.random() * 0.22;
          p.color = o.color || [1.0, 0.72, 0.25];
          p.x = pos.x; p.y = pos.y; p.z = pos.z;
        }
      },
      emitFragments(pos, count, color, power) {
        for (let k = 0; k < (count || 12); k++) {
          const i = fCursor; fCursor = (fCursor + 1) % MAXF;
          const f = fState[i];
          f.alive = true; f.life = 0; f.max = 2.4 + Math.random() * 1.8;
          f.p.copy(pos);
          f.p.x += (Math.random() - 0.5) * 1.2;
          f.p.y += Math.random() * 0.9;
          f.p.z += (Math.random() - 0.5) * 1.2;
          const sp = (power || 10) * (0.3 + Math.random());
          f.v.set((Math.random() - 0.5) * sp, Math.random() * sp * 1.1 + 2, (Math.random() - 0.5) * sp);
          f.r.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);
          f.w.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
          f.s = 0.22 + Math.random() * 0.55;
          f.color.set(color === undefined ? 0xdddddd : color);
          f.color.offsetHSL(0, 0, (Math.random() - 0.5) * 0.2);
          frags.setColorAt(i, f.color);
        }
        frags.instanceColor.needsUpdate = true;
      },
      ring(pos, color, size) {
        const r = rings[ringCursor]; ringCursor = (ringCursor + 1) % rings.length;
        r.life = 0; r.max = 0.5; r.scale = size || 6;
        r.mesh.position.copy(pos); r.mesh.position.y += 0.3;
        r.mesh.material.color.set(color === undefined ? 0xffaa44 : color);
        r.mesh.visible = true;
      },
      flash(pos, color, intensity, dist) {
        const L = lights[lightCursor]; lightCursor = (lightCursor + 1) % lights.length;
        L.life = 0; L.max = 0.42; L.peak = intensity || 60;
        L.light.position.copy(pos);
        L.light.color.set(color === undefined ? 0xff8844 : color);
        L.light.distance = dist || 70;
      },
      trail(index) { return trails[index % trails.length]; },
      skid(x, z, y, dirx, dirz, w) {
        const q = skidCursor; skidCursor = (skidCursor + 1) % MAXQ;
        skidAge[q] = 0;
        const px = -dirz, pz = dirx;
        const hw = (w || 0.16) / 2;
        const b = q * 4 * 3;
        const h = (dirx ? 0.55 : 0.55);
        skidPos[b] = x - px * hw; skidPos[b + 1] = y + 0.02; skidPos[b + 2] = z - pz * hw;
        skidPos[b + 3] = x + px * hw; skidPos[b + 4] = y + 0.02; skidPos[b + 5] = z + pz * hw;
        skidPos[b + 6] = x - px * hw + dirx * h; skidPos[b + 7] = y + 0.02; skidPos[b + 8] = z - pz * hw + dirz * h;
        skidPos[b + 9] = x + px * hw + dirx * h; skidPos[b + 10] = y + 0.02; skidPos[b + 11] = z + pz * hw + dirz * h;
        skidGeo.attributes.position.needsUpdate = true;
      },
      update(dt, cameraPos) {
        // smoke
        for (let i = 0; i < smoke.max; i++) {
          const p = smoke.parts[i];
          if (!p.alive) { smoke.alpha[i] = 0; continue; }
          p.life += dt;
          if (p.life >= p.max) { p.alive = false; smoke.alpha[i] = 0; continue; }
          p.vel.multiplyScalar(1 - 1.1 * dt);
          p.vel.y += 0.5 * dt;
          p.x += p.vel.x * dt; p.y += p.vel.y * dt; p.z += p.vel.z * dt;
          const t = p.life / p.max;
          smoke.pos[i * 3] = p.x; smoke.pos[i * 3 + 1] = p.y; smoke.pos[i * 3 + 2] = p.z;
          smoke.size[i] = p.size + p.grow * p.life;
          smoke.alpha[i] = (1 - t) * (p.fade || 0.5);
          smoke.color[i * 3] = p.color[0]; smoke.color[i * 3 + 1] = p.color[1]; smoke.color[i * 3 + 2] = p.color[2];
        }
        smoke.geo.attributes.position.needsUpdate = true;
        smoke.geo.attributes.aSize.needsUpdate = true;
        smoke.geo.attributes.aAlpha.needsUpdate = true;
        smoke.geo.attributes.aColor.needsUpdate = true;

        // dust
        for (let i = 0; i < dust.max; i++) {
          const p = dust.parts[i];
          if (!p.alive) { dust.alpha[i] = 0; continue; }
          p.life += dt;
          if (p.life >= p.max) { p.alive = false; dust.alpha[i] = 0; continue; }
          p.vel.multiplyScalar(1 - 2.0 * dt);
          p.vel.y += 2.0 * dt;
          p.x += p.vel.x * dt; p.y += p.vel.y * dt; p.z += p.vel.z * dt;
          const t = p.life / p.max;
          dust.pos[i * 3] = p.x; dust.pos[i * 3 + 1] = p.y; dust.pos[i * 3 + 2] = p.z;
          dust.size[i] = p.size + p.grow * p.life;
          dust.alpha[i] = (1 - t) * 0.5;
          dust.color[i * 3] = p.color[0]; dust.color[i * 3 + 1] = p.color[1]; dust.color[i * 3 + 2] = p.color[2];
        }
        dust.geo.attributes.position.needsUpdate = true;
        dust.geo.attributes.aSize.needsUpdate = true;
        dust.geo.attributes.aAlpha.needsUpdate = true;
        dust.geo.attributes.aColor.needsUpdate = true;

        // sparks
        for (let i = 0; i < spark.max; i++) {
          const p = spark.parts[i];
          if (!p.alive) { spark.alpha[i] = 0; continue; }
          p.life += dt;
          if (p.life >= p.max) { p.alive = false; spark.alpha[i] = 0; continue; }
          p.vel.y -= 22 * dt;
          p.vel.multiplyScalar(1 - 1.4 * dt);
          p.x += p.vel.x * dt; p.y += p.vel.y * dt; p.z += p.vel.z * dt;
          const gy = groundFn(p.x, p.z);
          if (p.y < gy + 0.03) { p.y = gy + 0.03; p.vel.y = Math.abs(p.vel.y) * 0.35; p.vel.x *= 0.6; p.vel.z *= 0.6; }
          const t = p.life / p.max;
          spark.pos[i * 3] = p.x; spark.pos[i * 3 + 1] = p.y; spark.pos[i * 3 + 2] = p.z;
          spark.size[i] = p.size * (1 - t * 0.5);
          spark.alpha[i] = (1 - t);
          const heat = 1 - t;
          spark.color[i * 3] = p.color[0];
          spark.color[i * 3 + 1] = p.color[1] * (0.5 + heat * 0.5);
          spark.color[i * 3 + 2] = p.color[2] * (heat * heat);
        }
        spark.geo.attributes.position.needsUpdate = true;
        spark.geo.attributes.aSize.needsUpdate = true;
        spark.geo.attributes.aAlpha.needsUpdate = true;
        spark.geo.attributes.aColor.needsUpdate = true;

        // fragments
        for (let i = 0; i < MAXF; i++) {
          const f = fState[i];
          if (!f.alive) continue;
          f.life += dt;
          if (f.life >= f.max) {
            f.alive = false;
            dummy.position.set(0, -999, 0); dummy.scale.set(0.001, 0.001, 0.001);
            dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
            frags.setMatrixAt(i, dummy.matrix);
            continue;
          }
          f.v.y -= 24 * dt;
          f.p.addScaledVector(f.v, dt);
          const gy = groundFn(f.p.x, f.p.z);
          if (f.p.y < gy + f.s * 0.4) {
            f.p.y = gy + f.s * 0.4;
            f.v.y = Math.abs(f.v.y) * 0.32;
            f.v.x *= 0.72; f.v.z *= 0.72;
            f.w.multiplyScalar(0.6);
          }
          f.r.x += f.w.x * dt; f.r.y += f.w.y * dt; f.r.z += f.w.z * dt;
          dummy.position.copy(f.p);
          dummy.rotation.set(f.r.x, f.r.y, f.r.z);
          const sc = f.s * (1 - Math.max(0, (f.life - f.max * 0.7) / (f.max * 0.3)));
          dummy.scale.set(sc, sc * 0.7, sc);
          dummy.updateMatrix();
          frags.setMatrixAt(i, dummy.matrix);
        }
        frags.instanceMatrix.needsUpdate = true;

        // rings
        for (const r of rings) {
          if (!r.mesh.visible) continue;
          r.life += dt;
          const t = r.life / r.max;
          if (t >= 1) { r.mesh.visible = false; continue; }
          const sc = 1 + t * r.scale;
          r.mesh.scale.set(sc, sc, sc);
          r.mesh.material.opacity = (1 - t) * 0.42;
        }
        // flash lights
        for (const L of lights) {
          if (L.life >= L.max) { L.light.intensity = 0; continue; }
          L.life += dt;
          const t = VG.clamp(1 - L.life / L.max, 0, 1);
          L.light.intensity = L.peak * t * t;
        }
        // skid fade
        for (let q = 0; q < MAXQ; q++) {
          if (skidAge[q] > 40) { skidAlpha[q * 4] = skidAlpha[q * 4 + 1] = skidAlpha[q * 4 + 2] = skidAlpha[q * 4 + 3] = 0; continue; }
          skidAge[q] += dt;
          const a = VG.clamp(1 - skidAge[q] / 14, 0, 1);
          skidAlpha[q * 4] = a; skidAlpha[q * 4 + 1] = a; skidAlpha[q * 4 + 2] = a; skidAlpha[q * 4 + 3] = a;
        }
        skidGeo.attributes.aAlpha.needsUpdate = true;
      },
      trails,
      frags
    };
  };
})();
