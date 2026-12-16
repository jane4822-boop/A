/* VELOCE GT v4 — city environment detail: sidewalks, crossings, signage, landmarks
   Everything here is instanced so a full downtown block stays cheap to draw. */
(function () {
  const VG = window.VG;
  const V3 = THREE.Vector3;

  const CITY = {};

  /* ------------------------------------------------------------------ */
  /* shared helpers                                                      */
  /* ------------------------------------------------------------------ */
  function place(im, i, x, y, z, yaw, sx, sy, sz) {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw || 0);
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx || 1, sy || sx || 1, sz || sx || 1));
    im.setMatrixAt(i, m);
  }

  // facade textures are authored as one 24 m x 24 m tile, so window size stays
  // constant no matter how tall or wide the instanced building is
  function facadeUV(material, metersX, metersY) {
    material.onBeforeCompile = (shader) => {
      const inject = `
        #ifdef USE_INSTANCING
          vec3 isc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          float hx = max(isc.x, isc.z);
          vec2 facUv = uv * vec2(max(1.0, hx / ${metersX.toFixed(1)}), max(1.0, isc.y / ${metersY.toFixed(1)}));
        #else
          vec2 facUv = uv;
        #endif
      `;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <uv_vertex>',
        '#include <uv_vertex>\n' + inject +
        '#ifdef USE_MAP\n vMapUv = facUv;\n#endif\n' +
        '#ifdef USE_EMISSIVEMAP\n vEmissiveMapUv = facUv;\n#endif\n'
      );
    };
    material.customProgramCacheKey = () => 'uvscale' + metersX + '_' + metersY;
    return material;
  }

  // true when (x,z) keeps at least `margin` metres away from every part of the road
  function clearOfTrack(ctx, x, z, margin) {
    const need = margin * margin;
    const step = 3;
    for (let i = 0; i < ctx.samples.length; i += step) {
      const p = ctx.samples[i].p;
      const dx = p.x - x, dz = p.z - z;
      if (dx * dx + dz * dz < need) return false;
    }
    return true;
  }

  function concreteMat() {
    const tex = VG.concreteTexture();
    return new THREE.MeshStandardMaterial({
      map: tex, color: 0xc2c9d6, roughness: 0.88, metalness: 0.10, envMapIntensity: 0.55,
      emissive: 0x0a0e16, emissiveIntensity: 1.0
    });
  }

  /* ------------------------------------------------------------------ */
  /* sidewalk + kerb + bollards                                          */
  /* ------------------------------------------------------------------ */
  function buildSidewalk(ctx) {
    const { width, totalLen, accentMats } = ctx;
    const mat = concreteMat();
    ctx.addRibbon(5.6, width / 2 + 3.3, 0.17, mat, 1 / 4);
    ctx.addRibbon(5.6, -(width / 2 + 3.3), 0.17, mat, 1 / 4);
    // painted kerb face between road and sidewalk
    const kerbMat = new THREE.MeshStandardMaterial({ color: 0xc8ccd4, roughness: 0.6, metalness: 0.1 });
    ctx.addRibbon(0.34, width / 2 + 0.72, 0.07, kerbMat, 1);
    ctx.addRibbon(0.34, -(width / 2 + 0.72), 0.07, kerbMat, 1);

    // bollards every 14 m on the kerb line
    const n = Math.max(8, Math.floor(totalLen / 14));
    const geo = new THREE.CylinderGeometry(0.09, 0.11, 0.95, 8);
    const bm = new THREE.MeshStandardMaterial({ color: 0xdfe4ec, roughness: 0.45, metalness: 0.7, emissive: 0x101820, emissiveIntensity: 0.4 });
    const im = new THREE.InstancedMesh(geo, bm, n * 2);
    for (let i = 0; i < n; i++) {
      const s = ctx.sAt((i / n) * totalLen);
      for (let k = 0; k < 2; k++) {
        const side = k ? 1 : -1;
        const lat = side * (width / 2 + 1.15);
        place(im, i * 2 + k, s.p.x + s.r.x * lat, s.p.y + 0.6, s.p.z + s.r.z * lat, 0, 1);
      }
    }
    im.instanceMatrix.needsUpdate = true;
    im.frustumCulled = false;
    ctx.group.add(im);

    // tactile warning strip: a thin accent line of glowing paving along the kerb
    const glow = new THREE.MeshBasicMaterial({ color: accentMats ? accentMats[0].color : 0x22e8ff, transparent: true, opacity: 0.16 });
    ctx.addRibbon(0.12, width / 2 + 1.55, 0.185, glow, 1);
    ctx.addRibbon(0.12, -(width / 2 + 1.55), 0.185, glow, 1);
  }

  /* ------------------------------------------------------------------ */
  /* crossings, stop lines, lane arrows                                  */
  /* ------------------------------------------------------------------ */
  function buildMarkings(ctx) {
    const { width, totalLen } = ctx;
    const white = new THREE.MeshStandardMaterial({ color: 0xf2f6ff, roughness: 0.55, metalness: 0.05, emissive: 0x1b2534, emissiveIntensity: 0.35 });
    const stripeGeo = new THREE.PlaneGeometry(0.55, 3.4);
    stripeGeo.rotateX(-Math.PI / 2);
    // 8 strides across the road per crossing, crossings every 150 m
    const stride = Math.max(0.8, (width - 2.4) / 9);
    const perCross = 9;
    const crossCount = Math.max(2, Math.floor(totalLen / 150));
    const stripes = new THREE.InstancedMesh(stripeGeo, white, crossCount * perCross);
    const stopGeo = new THREE.PlaneGeometry(width - 2.2, 0.42);
    stopGeo.rotateX(-Math.PI / 2);
    const stops = new THREE.InstancedMesh(stopGeo, white, crossCount);
    const lime = new THREE.MeshStandardMaterial({ color: 0xefe6b0, roughness: 0.6, metalness: 0.05 });
    const doubleGeo = new THREE.PlaneGeometry(0.16, 40);
    doubleGeo.rotateX(-Math.PI / 2);
    let si = 0;
    for (let c = 0; c < crossCount; c++) {
      const d = totalLen * ((c + 0.45) / crossCount);
      const s = ctx.sAt(d);
      const yaw = Math.atan2(s.t.x, s.t.z);
      for (let k = 0; k < perCross; k++) {
        const lat = -(width / 2 - 1.3) + k * stride;
        place(stripes, si++, s.p.x + s.r.x * lat, s.p.y + 0.028, s.p.z + s.r.z * lat, yaw, 1);
      }
      // stop line sits 6 m before the crossing
      const sb = ctx.sAt(d - 6);
      place(stops, c, sb.p.x, sb.p.y + 0.028, sb.p.z, Math.atan2(sb.t.x, sb.t.z), 1);
    }
    stripes.instanceMatrix.needsUpdate = true; stripes.frustumCulled = false;
    stops.instanceMatrix.needsUpdate = true; stops.frustumCulled = false;
    ctx.group.add(stripes, stops);

    // centre double line (city streets have a yellow axis, not a dash line)
    for (const off of [-0.22, 0.22]) {
      ctx.addRibbon(0.16, off, 0.024, lime, 1 / 8);
    }
    // lane arrows every 80 m
    const shaft = new THREE.PlaneGeometry(0.34, 2.6);
    shaft.rotateX(-Math.PI / 2);
    const headGeo = new THREE.ConeGeometry(0.75, 1.5, 3);
    headGeo.rotateX(Math.PI / 2);
    headGeo.scale(1, 1, 0.06);
    const arrowN = Math.max(4, Math.floor(totalLen / 80));
    const shafts = new THREE.InstancedMesh(shaft, white, arrowN * 2);
    const heads = new THREE.InstancedMesh(headGeo, white, arrowN * 2);
    let ai = 0;
    for (let i = 0; i < arrowN; i++) {
      const s = ctx.sAt((i + 0.3) * (totalLen / arrowN));
      const yaw = Math.atan2(s.t.x, s.t.z);
      for (const lat of [-width * 0.22, width * 0.22]) {
        place(shafts, ai, s.p.x + s.r.x * lat, s.p.y + 0.026, s.p.z + s.r.z * lat, yaw, 1);
        const fx = s.p.x + s.r.x * lat + s.t.x * 2.0;
        const fz = s.p.z + s.r.z * lat + s.t.z * 2.0;
        place(heads, ai, fx, s.p.y + 0.03, fz, yaw, 1);
        ai++;
      }
    }
    shafts.instanceMatrix.needsUpdate = true; shafts.frustumCulled = false;
    heads.instanceMatrix.needsUpdate = true; heads.frustumCulled = false;
    ctx.group.add(shafts, heads);
  }

  /* ------------------------------------------------------------------ */
  /* street lamps (arm over the road) + traffic lights                   */
  /* ------------------------------------------------------------------ */
  function buildLamps(ctx) {
    const { width, totalLen, def } = ctx;
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2a3040, roughness: 0.42, metalness: 0.92 });
    const lampTex = VG.softSprite('rgba(255,244,220,0.95)', 'rgba(255,220,160,0)', 1.4);
    const poleGeo = new THREE.CylinderGeometry(0.10, 0.15, 9.2, 7);
    poleGeo.translate(0, 4.6, 0);
    const armGeo = new THREE.BoxGeometry(3.4, 0.16, 0.16);
    armGeo.translate(1.7, 0, 0);
    const headGeo = new THREE.BoxGeometry(0.7, 0.16, 0.34);
    headGeo.translate(3.3, 0, 0);
    const every = 24;
    const n = Math.max(4, Math.floor(totalLen / every));
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, n * 2);
    const arms = new THREE.InstancedMesh(armGeo, poleMat, n * 2);
    const heads = new THREE.InstancedMesh(headGeo, new THREE.MeshStandardMaterial({
      color: 0xfff3d8, emissive: 0xffe3b0, emissiveIntensity: 2.2, roughness: 0.3
    }), n * 2);
    const glowGeo = new THREE.PlaneGeometry(6.2, 3.2);
    const glows = new THREE.InstancedMesh(glowGeo, new THREE.MeshBasicMaterial({
      map: lampTex, color: 0xffe0b0, transparent: true, opacity: 0.30,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    }), n * 2);
    glows.frustumCulled = false;
    // light pool cast onto the pavement under each lamp
    const paveGeo = new THREE.PlaneGeometry(8.5, 10);
    paveGeo.rotateX(-Math.PI / 2);
    const paves = new THREE.InstancedMesh(paveGeo, new THREE.MeshBasicMaterial({
      map: lampTex, color: 0xffd9a0, transparent: true, opacity: 0.16,
      blending: THREE.AdditiveBlending, depthWrite: false
    }), n * 2);
    paves.frustumCulled = false;
    let i = 0;
    for (let k = 0; k < n; k++) {
      const s = ctx.sAt((k / n) * totalLen);
      const yaw = Math.atan2(s.t.x, s.t.z);
      for (let side of [-1, 1]) {
        const lat = side * (width / 2 + 4.4);
        const x = s.p.x + s.r.x * lat, z = s.p.z + s.r.z * lat;
        // arm points toward the road
        const armYaw = yaw + (side > 0 ? Math.PI : 0);
        place(poles, i, x, s.p.y + 0.17, z, 0, 1);
        place(arms, i, x, s.p.y + 8.6, z, armYaw + Math.PI / 2, 1);
        place(heads, i, x, s.p.y + 8.5, z, armYaw + Math.PI / 2, 1);
        const gx = x - s.r.x * side * 3.2, gz = z - s.r.z * side * 3.2;
        place(glows, i, gx, s.p.y + 7.4, gz, yaw + Math.PI / 2, 1);
        place(paves, i, x - s.r.x * side * 0.6, s.p.y + 0.2, z - s.r.z * side * 0.6, 0, 1);
        i++;
      }
    }
    [poles, arms, heads, glows, paves].forEach((im) => { im.instanceMatrix.needsUpdate = true; });
    poles.frustumCulled = false; arms.frustumCulled = false; heads.frustumCulled = false;
    ctx.group.add(poles, arms, heads, glows, paves);
  }

  function buildTrafficLights(ctx) {
    const { width, totalLen } = ctx;
    const metal = new THREE.MeshStandardMaterial({ color: 0x232936, roughness: 0.4, metalness: 0.9 });
    const every = 150;
    const n = Math.max(2, Math.floor(totalLen / every));
    const poleGeo = new THREE.CylinderGeometry(0.12, 0.16, 6.4, 7);
    poleGeo.translate(0, 3.2, 0);
    const armGeo = new THREE.BoxGeometry(5.2, 0.18, 0.18);
    armGeo.translate(2.6, 0, 0);
    const headGeo = new THREE.BoxGeometry(2.6, 0.85, 0.42);
    headGeo.translate(4.4, 0, 0);
    const poles = new THREE.InstancedMesh(poleGeo, metal, n * 2);
    const arms = new THREE.InstancedMesh(armGeo, metal, n * 2);
    const heads = new THREE.InstancedMesh(headGeo, new THREE.MeshStandardMaterial({
      color: 0x0b0f16, roughness: 0.5, metalness: 0.6
    }), n * 2);
    // glowing lenses: red on one side, green on the other so the street reads normally
    const lensGeo = new THREE.CircleGeometry(0.16, 12);
    const red = new THREE.InstancedMesh(lensGeo, new THREE.MeshBasicMaterial({ color: 0xff2b3d }), n * 2);
    const green = new THREE.InstancedMesh(lensGeo, new THREE.MeshBasicMaterial({ color: 0x53ff9a }), n * 2);
    let i = 0;
    for (let k = 0; k < n; k++) {
      const d = totalLen * ((k + 0.45) / n);
      const s = ctx.sAt(d - 9);
      const yaw = Math.atan2(s.t.x, s.t.z);
      for (let side of [-1, 1]) {
        const lat = side * (width / 2 + 3.6);
        const x = s.p.x + s.r.x * lat, z = s.p.z + s.r.z * lat;
        const armYaw = yaw + (side > 0 ? Math.PI : 0);
        place(poles, i, x, s.p.y + 0.17, z, 0, 1);
        place(arms, i, x, s.p.y + 6.2, z, armYaw + Math.PI / 2, 1);
        place(heads, i, x, s.p.y + 6.0, z, armYaw + Math.PI / 2, 1);
        const hx = x - s.r.x * side * 4.4, hz = z - s.r.z * side * 4.4;
        place(red, i, hx - 0.7 * Math.cos(yaw), s.p.y + 6.0, hz + 0.7 * Math.sin(yaw), yaw, 1);
        place(green, i, hx + 0.7 * Math.cos(yaw), s.p.y + 6.0, hz - 0.7 * Math.sin(yaw), yaw, 1);
        i++;
      }
    }
    [poles, arms, heads, red, green].forEach((im) => {
      im.instanceMatrix.needsUpdate = true; im.frustumCulled = false;
    });
    ctx.group.add(poles, arms, heads, red, green);
  }

  /* ------------------------------------------------------------------ */
  /* trees (street trees + sakura)                                       */
  /* ------------------------------------------------------------------ */
  function buildTrees(ctx, opts) {
    const { width, totalLen, rnd } = ctx;
    const sakura = !!(opts && opts.sakura);
    const every = sakura ? 18 : 26;
    const n = Math.max(6, Math.floor(totalLen / every));
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 3.4, 6);
    trunkGeo.translate(0, 1.7, 0);
    const canopyGeo = new THREE.IcosahedronGeometry(1, 1);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3a2c22, roughness: 0.95, metalness: 0.05 });
    const leafColor = sakura ? 0xffb0cf : 0x2f6b45;
    const leafMat = new THREE.MeshStandardMaterial({
      color: leafColor, roughness: 0.9, metalness: 0.03,
      emissive: sakura ? 0x2a0a16 : 0x04140c, emissiveIntensity: sakura ? 0.14 : 0.3, flatShading: true
    });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, n * 2);
    const canopy = new THREE.InstancedMesh(canopyGeo, leafMat, n * 2 * 3);
    const planterGeo = new THREE.BoxGeometry(1.6, 0.5, 1.6);
    const planters = new THREE.InstancedMesh(planterGeo, new THREE.MeshStandardMaterial({
      color: 0x3d434f, roughness: 0.85, metalness: 0.2
    }), n * 2);
    let ti = 0, ci = 0, pli = 0;
    for (let k = 0; k < n; k++) {
      const s = ctx.sAt((k / n) * totalLen + (rnd() - 0.5) * 6);
      for (let side of [-1, 1]) {
        const lat = side * (width / 2 + 5.6);
        const x = s.p.x + s.r.x * lat, z = s.p.z + s.r.z * lat;
        if (!clearOfTrack(ctx, x, z, width / 2 + 4.4)) continue;
        place(trunks, ti++, x, s.p.y + 0.17, z, rnd() * 6.28, 1);
        place(planters, pli++, x, s.p.y + 0.42, z, 0, 1);
        const r = (sakura ? 1.3 : 1.7) + rnd() * (sakura ? 0.7 : 1.0);
        place(canopy, ci++, x, s.p.y + 4.0 + r * 0.35, z, rnd() * 6.28, r, r * (sakura ? 0.9 : 1.15), r);
        place(canopy, ci++, x + (rnd() - 0.5) * 1.5, s.p.y + 4.9 + r * 0.4, z + (rnd() - 0.5) * 1.5, rnd() * 6.28, r * 0.72, r * 0.7, r * 0.72);
        place(canopy, ci++, x - (rnd() - 0.5) * 1.6, s.p.y + 4.4 + r * 0.2, z - (rnd() - 0.5) * 1.6, rnd() * 6.28, r * 0.6, r * 0.55, r * 0.6);
      }
    }
    trunks.count = ti; canopy.count = ci; planters.count = pli;
    trunks.instanceMatrix.needsUpdate = true; canopy.instanceMatrix.needsUpdate = true; planters.instanceMatrix.needsUpdate = true;
    trunks.frustumCulled = false; canopy.frustumCulled = false; planters.frustumCulled = false;
    ctx.group.add(trunks, canopy, planters);
  }

  /* ------------------------------------------------------------------ */
  /* pedestrian overpass                                                 */
  /* ------------------------------------------------------------------ */
  function buildOverpass(ctx) {
    const { width, totalLen } = ctx;
    const n = Math.max(1, Math.floor(totalLen / 520));
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x2b3242, roughness: 0.55, metalness: 0.5 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x7fd8ff, roughness: 0.15, metalness: 0.4, transparent: true, opacity: 0.28,
      emissive: 0x123a52, emissiveIntensity: 0.9, side: THREE.DoubleSide
    });
    for (let k = 0; k < n; k++) {
      const s = ctx.sAt(totalLen * ((k + 0.28) / n));
      const g = new THREE.Group();
      const span = width + 14;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(span, 0.55, 4.6), deckMat);
      deck.position.y = 7.2;
      g.add(deck);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(span, 0.22, 4.9), deckMat);
      roof.position.y = 10.0;
      g.add(roof);
      for (const zs of [-2.3, 2.3]) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(span, 2.5, 0.08), glassMat);
        panel.position.set(0, 8.55, zs);
        g.add(panel);
      }
      // support legs outside the road
      for (const sx of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(1.1, 7.2, 1.6), deckMat);
        leg.position.set(sx * (width / 2 + 5.6), 3.6, 0);
        g.add(leg);
      }
      // stair tower on one side
      const stair = new THREE.Mesh(new THREE.BoxGeometry(4.4, 7.2, 6.4), glassMat);
      stair.position.set(width / 2 + 8.2, 3.6, 0);
      g.add(stair);
      g.position.copy(s.p);
      g.rotation.y = Math.atan2(s.t.x, s.t.z);
      ctx.group.add(g);
    }
  }

  /* ------------------------------------------------------------------ */
  /* buildings: facade blocks, storefront podium, neon signs, LED screens */
  /* ------------------------------------------------------------------ */
  function buildBuildings(ctx, cfg) {
    const { width, totalLen, rnd, def } = ctx;
    const thermal = [];
    const count = cfg.count;
    const near = [];
    for (let i = 0; i < count; i++) {
      const u = rnd();
      const s = ctx.sAt(u * totalLen);
      const side = rnd() > 0.5 ? 1 : -1;
      const w = cfg.wMin + rnd() * (cfg.wMax - cfg.wMin);
      const dd = cfg.wMin + rnd() * (cfg.wMax - cfg.wMin);
      const h = cfg.minH + Math.pow(rnd(), 1.6) * (cfg.maxH - cfg.minH);
      // centre sits a full half-width plus setback away, so no facade can ever
      // poke through the sidewalk into the driving lane
      const lat = side * (width / 2 + cfg.nearSet + Math.max(w, dd) * 0.5 + rnd() * cfg.depth);
      const bx = s.p.x + s.r.x * lat, bz = s.p.z + s.r.z * lat;
      // skip any plot whose footprint would reach back over the circuit (tight inner corners)
      if (!clearOfTrack(ctx, bx, bz, width / 2 + cfg.nearSet + Math.max(w, dd) * 0.5)) continue;
      near.push({ x: bx, z: bz, w, h, d: dd, yaw: Math.atan2(s.t.x, s.t.z) + (rnd() - 0.5) * 0.12, side });
    }
    // group by facade texture so we keep 4 draw calls for the whole skyline
    const variants = 4;
    for (let v = 0; v < variants; v++) {
      const subset = near.filter((b, i) => i % variants === v);
      if (!subset.length) continue;
      const tex = VG.facadeTextureCached(v);
      const mat = new THREE.MeshStandardMaterial({
        color: 0x93a0b6, roughness: 0.52, metalness: 0.42,
        map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.78,
        envMapIntensity: 1.15
      });
      facadeUV(mat, 24, 24);
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, subset.length);
      subset.forEach((b, i) => {
        place(im, i, b.x, b.h / 2 - 0.6, b.z, b.yaw, b.w, b.h, b.d);
      });
      im.instanceMatrix.needsUpdate = true;
      im.frustumCulled = false;
      ctx.group.add(im);
    }

    // storefront podium with lit shop fronts facing the road
    if (cfg.storefront) {
      const variants2 = 3;
      for (let v = 0; v < variants2; v++) {
        const subset = near.filter((b, i) => i % variants2 === v && Math.abs(b.x) >= 0);
        if (!subset.length) continue;
        const tex = VG.storefrontTexture(v);
        const mat = new THREE.MeshStandardMaterial({
          color: 0x8b95a6, roughness: 0.55, metalness: 0.3,
          map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.85
        });
        facadeUV(mat, 26, 5);
        const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, subset.length);
        subset.forEach((b, i) => {
          place(im, i, b.x, 2.5, b.z, b.yaw, b.w * 1.02, 5.0, b.d * 1.02);
        });
        im.instanceMatrix.needsUpdate = true; im.frustumCulled = false;
        ctx.group.add(im);
      }
      // awning band just above the shop windows
      const awningMat = new THREE.MeshStandardMaterial({
        color: 0x1a2030, roughness: 0.5, metalness: 0.4, emissive: 0x223, emissiveIntensity: 0.6
      });
      const awn = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.24, 1.5), awningMat, near.length);
      near.forEach((b, i) => place(awn, i, b.x, 5.1, b.z, b.yaw, b.w * 1.04, 1, 1));
      awn.instanceMatrix.needsUpdate = true; awn.frustumCulled = false;
      ctx.group.add(awn);

      // warm light spill from the shop fronts onto the pavement
      const spillGeo = new THREE.PlaneGeometry(1, 1);
      spillGeo.rotateX(-Math.PI / 2);
      const spills = new THREE.InstancedMesh(spillGeo, new THREE.MeshBasicMaterial({
        map: VG.softSprite('rgba(255,220,165,0.85)', 'rgba(255,180,120,0)', 1.7),
        transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false
      }), near.length);
      spills.frustumCulled = false;
      near.forEach((b, i) => {
        const nx = Math.cos(b.yaw), nz = -Math.sin(b.yaw);
        const off = b.side * (b.d / 2 + 3.0);
        place(spills, i, b.x - nx * off, 0.22, b.z - nz * off, b.yaw, b.w * 1.1, 1, 8.5);
      });
      spills.instanceMatrix.needsUpdate = true;
      ctx.group.add(spills);
    }

    // projecting neon signs on the near buildings (street-level scale)
    if (cfg.signs) {
      const signs = near.slice(0, Math.min(near.length, cfg.signs));
      for (let v = 0; v < 4; v++) {
        const subset = signs.filter((b, i) => i % 4 === v);
        if (!subset.length) continue;
        const tex = VG.neonSignTexture(v + (cfg.signVariant || 0));
        const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: false, side: THREE.DoubleSide, toneMapped: false });
        const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.04, 2.08), mat, subset.length * 2);
        let k = 0;
        subset.forEach((b) => {
          // sign hangs perpendicular to the facade so drivers read it side-on
          const yaw = b.yaw;
          const nx = Math.cos(yaw), nz = -Math.sin(yaw);
          const px = b.x - nx * b.side * (b.w / 2 + 0.6);
          const pz = b.z - nz * b.side * (b.d / 2 + 0.6);
          place(im, k++, px, 7.2, pz, yaw + Math.PI / 2, 1);
          place(im, k++, px, 9.6, pz, yaw + Math.PI / 2, 1);
        });
        im.instanceMatrix.needsUpdate = true; im.frustumCulled = false;
        ctx.group.add(im);
      }
    }

    // giant LED screens on the tallest facades (very Tokyo)
    if (cfg.screens) {
      const tall = near.filter((b) => b.h > cfg.minH + (cfg.maxH - cfg.minH) * 0.35).slice(0, cfg.screens);
      for (let v = 0; v < 4; v++) {
        const subset = tall.filter((b, i) => i % 4 === v);
        if (!subset.length) continue;
        const tex = VG.ledScreenTexture(v);
        const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
        const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, subset.length);
        subset.forEach((b, i) => {
          const yaw = b.yaw;
          const nx = Math.cos(yaw), nz = -Math.sin(yaw);
          const px = b.x - nx * b.side * (b.w / 2 + 0.35);
          const pz = b.z - nz * b.side * (b.d / 2 + 0.35);
          place(im, i, px, 12 + Math.min(10, b.h * 0.2), pz, yaw + Math.PI / 2, 10, 13, 1);
        });
        im.instanceMatrix.needsUpdate = true; im.frustumCulled = false;
        ctx.group.add(im);
      }
    }

    // far skyline: dark towers fading into the fog, no detail needed
    if (cfg.skyline) {
      const skyMat = new THREE.MeshStandardMaterial({ color: 0x0a0e18, roughness: 0.8, metalness: 0.3, emissive: 0x0a1020, emissiveIntensity: 0.6 });
      const n = cfg.skyline;
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), skyMat, n);
      const center = ctx.center || { x: 0, z: 0 };
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + rnd() * 0.1;
        const r = 330 + rnd() * 420;
        const h = 40 + rnd() * 150;
        const w = 18 + rnd() * 34;
        place(im, i, center.x + Math.cos(a) * r, h / 2 - 4, center.z + Math.sin(a) * r, rnd() * 3, w, h, w);
      }
      im.instanceMatrix.needsUpdate = true; im.frustumCulled = false;
      ctx.group.add(im);
    }
  }

  /* ------------------------------------------------------------------ */
  /* sky bridge: pylons, cables, gantries, sea                           */
  /* ------------------------------------------------------------------ */
  function buildBridge(ctx) {
    const { width, totalLen, def, accentMats } = ctx;
    const steel = new THREE.MeshStandardMaterial({ color: 0x6f7f96, roughness: 0.4, metalness: 0.95 });
    const pylonMat = new THREE.MeshStandardMaterial({ color: 0xcfd6e2, roughness: 0.35, metalness: 0.8, emissive: 0x101a28, emissiveIntensity: 0.5 });
    // viaduct underside so the deck reads as elevated above the sea
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x3a4354, roughness: 0.6, metalness: 0.5 });
    const yBase = -26;
    const n = Math.max(2, Math.floor(totalLen / 430));
    for (let k = 0; k < n; k++) {
      const s = ctx.sAt(totalLen * ((k + 0.5) / n));
      const yaw = Math.atan2(s.t.x, s.t.z);
      const g = new THREE.Group();
      // twin towers
      for (const sx of [-1, 1]) {
        const tower = new THREE.Mesh(new THREE.BoxGeometry(2.4, 62, 2.4), pylonMat);
        tower.position.set(sx * (width / 2 + 6.2), 22, 0);
        g.add(tower);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.2, 3.4), pylonMat);
        cap.position.set(sx * (width / 2 + 6.2), 53, 0);
        g.add(cap);
        // aviation light
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3b3b }));
        bulb.position.set(sx * (width / 2 + 6.2), 54.4, 0);
        g.add(bulb);
        // cable fans, both directions
        for (let c = 0; c < 12; c++) {
          const t = c / 11;
          const reach = 60 + t * 70;
          const dy = 50 - t * 26;
          const a = new V3(sx * (width / 2 + 6.2), dy, 0.4);
          const dir = c % 2 ? 1 : -1;
          const b = new V3(sx * (width / 2 + 6.2) + dir * 2.0, 6.5, dir * reach);
          const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, a.distanceTo(b), 4), steel);
          seg.position.copy(a).add(b).multiplyScalar(0.5);
          seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
          g.add(seg);
        }
        // glowing accent line up the tower
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 56, 0.22), accentMats[k % accentMats.length]);
        strip.position.set(sx * (width / 2 + 6.2), 25, 1.3);
        g.add(strip);
      }
      // transverse cap beam over the deck
      const beam = new THREE.Mesh(new THREE.BoxGeometry(width + 17, 1.6, 2.6), pylonMat);
      beam.position.set(0, 51.4, 0);
      g.add(beam);
      g.position.copy(s.p);
      g.rotation.y = yaw;
      ctx.group.add(g);
      // support pier down to the sea
      const pier = new THREE.Mesh(new THREE.BoxGeometry(width + 8, 34, 7), deckMat);
      pier.position.set(s.p.x, s.p.y - 17, s.p.z);
      pier.rotation.y = yaw;
      pier.rotation.z = 0;
      ctx.group.add(pier);
    }

    // deck edge girders running the whole length
    for (const side of [-1, 1]) {
      const g = ctx.addRibbon(1.2, side * (width / 2 + 1.05), -0.55, deckMat, 1 / 12);
      if (g) g.receiveShadow = false;
      const railTop = ctx.addRibbon(0.16, side * (width / 2 + 0.9), 1.2, steel, 1);
      if (railTop) railTop.receiveShadow = false;
    }

    // overhead gantry signs every ~300 m
    const gantryMat = new THREE.MeshStandardMaterial({ color: 0x394456, roughness: 0.45, metalness: 0.85 });
    const signTex = VG.bannerTexture('SKY BRIDGE', 'BAY ROUTE 4');
    const gi = Math.max(2, Math.floor(totalLen / 300));
    for (let k = 0; k < gi; k++) {
      const s = ctx.sAt(totalLen * ((k + 0.2) / gi));
      const yaw = Math.atan2(s.t.x, s.t.z);
      const g = new THREE.Group();
      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.7, 7.6, 0.7), gantryMat);
        post.position.set(sx * (width / 2 + 2.6), 3.8, 0);
        g.add(post);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(width + 5.6, 0.7, 0.7), gantryMat);
      beam.position.y = 7.3;
      g.add(beam);
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(9, 2.6), new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide, toneMapped: false }));
      panel.position.set(0, 8.6, 0);
      g.add(panel);
      g.position.copy(s.p);
      g.rotation.y = yaw;
      ctx.group.add(g);
    }

    // sea below + distant coast skyline
    const oceanGeo = new THREE.PlaneGeometry(2600, 2600, 50, 50);
    const pos = oceanGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      pos.setZ(i, Math.sin(x * 0.012) * 1.6 + Math.cos(y * 0.009) * 1.9);
    }
    oceanGeo.computeVertexNormals();
    const ocean = new THREE.Mesh(oceanGeo, new THREE.MeshPhysicalMaterial({
      color: 0x05121f, roughness: 0.16, metalness: 0.9, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.3
    }));
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.set(ctx.center.x, yBase, ctx.center.z);
    ctx.group.add(ocean);

    const skyMat = new THREE.MeshStandardMaterial({ color: 0x0b1224, roughness: 0.9, metalness: 0.2, emissive: 0x0a1226, emissiveIntensity: 0.5 });
    const towers = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), skyMat, 60);
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      const r = 700 + ctx.rnd() * 500;
      const h = 40 + ctx.rnd() * 140;
      place(towers, i, ctx.center.x + Math.cos(a) * r, yBase + h / 2, ctx.center.z + Math.sin(a) * r, ctx.rnd() * 3, 24 + ctx.rnd() * 30, h, 24 + ctx.rnd() * 30);
    }
    towers.instanceMatrix.needsUpdate = true; towers.frustumCulled = false;
    ctx.group.add(towers);

    // ships: a few lit hulls on the water for scale
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x121a26, roughness: 0.7, metalness: 0.4 });
    const lightMat = new THREE.MeshBasicMaterial({ color: 0xffe6a8 });
    for (let i = 0; i < 6; i++) {
      const s = ctx.sAt(totalLen * ctx.rnd());
      const side = ctx.rnd() > 0.5 ? 1 : -1;
      const lat = side * (120 + ctx.rnd() * 260);
      const x = s.p.x + s.r.x * lat, z = s.p.z + s.r.z * lat;
      const hull = new THREE.Mesh(new THREE.BoxGeometry(40, 6, 12), hullMat);
      hull.position.set(x, yBase + 3, z);
      hull.rotation.y = ctx.rnd() * 3;
      ctx.group.add(hull);
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(10, 8, 8), hullMat);
      cabin.position.set(x, yBase + 9, z);
      cabin.rotation.y = hull.rotation.y;
      ctx.group.add(cabin);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.7, 6, 6), lightMat);
      lamp.position.set(x, yBase + 14, z);
      ctx.group.add(lamp);
    }
  }

  /* ------------------------------------------------------------------ */
  /* canyon: cliffs, boulders, arch, waterfall                           */
  /* ------------------------------------------------------------------ */
  function buildCanyon(ctx) {
    const { width, totalLen, rnd, accentMats } = ctx;
    const rockColors = [0x8d5b3c, 0xa06a45, 0x6d4229, 0xb5835a];
    const rockMats = rockColors.map((c) => new THREE.MeshStandardMaterial({
      color: c, roughness: 0.95, metalness: 0.04, flatShading: true,
      emissive: 0x1a0c06, emissiveIntensity: 0.5
    }));
    const sandMat = new THREE.MeshStandardMaterial({
      color: 0xb08a5e, roughness: 0.97, metalness: 0.02, emissive: 0x1a1008, emissiveIntensity: 0.5
    });

    // canyon floor: a wide sandy basin under the whole circuit
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400, 40, 40), sandMat);
    const fp = floor.geometry.attributes.position;
    for (let i = 0; i < fp.count; i++) {
      const x = fp.getX(i), y = fp.getY(i);
      const d = Math.hypot(x, y);
      fp.setZ(i, Math.sin(x * 0.006) * 2.2 + Math.cos(y * 0.005) * 2.6 + (d > 260 ? (d - 260) * 0.06 : 0));
    }
    floor.geometry.computeVertexNormals();
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(ctx.center.x, -1.2, ctx.center.z);
    ctx.group.add(floor);

    // canyon walls: tapered buttes / mesas (flat tops read as rock, not as blobs)
    const butteGeo = new THREE.CylinderGeometry(0.62, 0.92, 1, 7, 1);
    const butteCount = 46;
    for (let m = 0; m < rockMats.length; m++) {
      const im = new THREE.InstancedMesh(butteGeo, rockMats[m], butteCount);
      let k = 0;
      for (let i = 0; i < butteCount; i++) {
        const s = ctx.sAt(rnd() * totalLen);
        for (let side of [-1, 1]) {
          if (k >= butteCount) break;
          const rad = 14 + rnd() * 22;
          const lat = side * (width / 2 + 30 + rad + rnd() * 70);
          const x = s.p.x + s.r.x * lat, z = s.p.z + s.r.z * lat;
          if (!clearOfTrack(ctx, x, z, width / 2 + rad + 10)) continue;
          const h = 26 + rnd() * 74;
          place(im, k++, x, h / 2 - 8, z, rnd() * 6.28, rad, h, rad * (0.7 + rnd() * 0.5));
        }
      }
      im.count = k;
      im.instanceMatrix.needsUpdate = true; im.frustumCulled = false;
      ctx.group.add(im);
    }

    // inner cliff band right behind the run-off so the road feels cut into rock
    const cliffGeo = new THREE.BoxGeometry(1, 1, 1);
    const cliff = new THREE.InstancedMesh(cliffGeo, rockMats[2], 90);
    let ci = 0;
    for (let i = 0; i < 90; i++) {
      const s = ctx.sAt((i / 90) * totalLen + (rnd() - 0.5) * 8);
      const side = (i % 2) ? 1 : -1;
      const lat = side * (width / 2 + 13 + rnd() * 6);
      const x = s.p.x + s.r.x * lat, z = s.p.z + s.r.z * lat;
      if (!clearOfTrack(ctx, x, z, width / 2 + 9)) continue;
      const h = 7 + rnd() * 14;
      place(cliff, ci++, x, h / 2 - 2.5, z, Math.atan2(s.t.x, s.t.z), 7 + rnd() * 6, h, 9 + rnd() * 9);
    }
    cliff.count = ci;
    cliff.instanceMatrix.needsUpdate = true; cliff.frustumCulled = false;
    ctx.group.add(cliff);

    // scattered boulders on the run-off (small, never on the racing line)
    const boulder = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), rockMats[1], 160);
    for (let i = 0; i < 160; i++) {
      const s = ctx.sAt(rnd() * totalLen);
      const side = rnd() > 0.5 ? 1 : -1;
      const lat = side * (width / 2 + 4.5 + rnd() * 7);
      const sc = 0.5 + rnd() * 1.6;
      const bx = s.p.x + s.r.x * lat, bz = s.p.z + s.r.z * lat;
      if (!clearOfTrack(ctx, bx, bz, width / 2 + 2.6)) { place(boulder, i, 0, -999, 0, 0, 0.001); continue; }
      place(boulder, i, bx, s.p.y + sc * 0.3, bz, rnd() * 6.28, sc, sc * 0.8, sc);
    }
    boulder.instanceMatrix.needsUpdate = true; boulder.frustumCulled = false;
    ctx.group.add(boulder);

    // natural rock arch over the track at 1/3
    {
      const s = ctx.sAt(totalLen * 0.34);
      const g = new THREE.Group();
      for (const sx of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 6.4, 23, 7), rockMats[2]);
        leg.position.set(sx * (width / 2 + 7.5), 9.5, 0);
        leg.rotation.z = sx * 0.10;
        g.add(leg);
      }
      const top = new THREE.Mesh(new THREE.BoxGeometry(width + 20, 5.5, 11), rockMats[0]);
      top.position.y = 21.5;
      g.add(top);
      const ledge = new THREE.Mesh(new THREE.BoxGeometry(width + 26, 2.6, 13), rockMats[3]);
      ledge.position.y = 25;
      g.add(ledge);
      g.position.copy(s.p);
      g.rotation.y = Math.atan2(s.t.x, s.t.z);
      ctx.group.add(g);
    }

    // occasional mesa silhouettes far out (parallax + scale)
    const far = new THREE.InstancedMesh(butteGeo, rockMats[3], 40);
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2 + rnd() * 0.15;
      const r = 520 + rnd() * 420;
      const h = 70 + rnd() * 130;
      place(far, i, ctx.center.x + Math.cos(a) * r, h / 2 - 20, ctx.center.z + Math.sin(a) * r, rnd() * 3, 50 + rnd() * 60, h, 50 + rnd() * 50);
    }
    far.instanceMatrix.needsUpdate = true; far.frustumCulled = false;
    ctx.group.add(far);

    // waterfall on the far wall + glowing pool light
    {
      const s = ctx.sAt(totalLen * 0.62);
      const lat = width / 2 + 46;
      const x = s.p.x + s.r.x * lat, z = s.p.z + s.r.z * lat;
      const fall = new THREE.Mesh(new THREE.PlaneGeometry(7, 46), new THREE.MeshBasicMaterial({
        color: 0xbfe8ff, transparent: true, opacity: 0.30, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      }));
      fall.position.set(x, 16, z);
      fall.lookAt(s.p.x, 16, s.p.z);
      ctx.group.add(fall);
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.MeshBasicMaterial({
        map: VG.softSprite('rgba(190,240,255,0.9)', 'rgba(120,200,255,0)', 1.6),
        transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false
      }));
      glow.rotation.x = -Math.PI / 2;
      glow.position.set(x - s.r.x * 14, 0.4, z - s.r.z * 14);
      ctx.group.add(glow);
    }

    // dry scrub + dust haze at the roadside
    const dustTex = VG.softSprite('rgba(220,170,110,0.7)', 'rgba(180,120,70,0)', 2.0);
    for (let i = 0; i < 16; i++) {
      const s = ctx.sAt(rnd() * totalLen);
      const side = rnd() > 0.5 ? 1 : -1;
      const lat = side * (width / 2 + 8 + rnd() * 12);
      const p = new THREE.Mesh(new THREE.PlaneGeometry(20 + rnd() * 16, 7 + rnd() * 6), new THREE.MeshBasicMaterial({
        map: dustTex, color: 0xd9a066, transparent: true, opacity: 0.08 + rnd() * 0.08,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      }));
      p.position.set(s.p.x + s.r.x * lat, s.p.y + 2.0, s.p.z + s.r.z * lat);
      p.lookAt(s.p.x, s.p.y + 2.0, s.p.z);
      ctx.group.add(p);
    }
  }

  /* ------------------------------------------------------------------ */
  /* coast props: palms, containers, cranes                               */
  /* ------------------------------------------------------------------ */
  function buildCoast(ctx) {
    const { width, totalLen, rnd } = ctx;
    // ocean beside the harbour circuit
    const oceanGeo = new THREE.PlaneGeometry(2600, 2600, 50, 50);
    const opos = oceanGeo.attributes.position;
    for (let i = 0; i < opos.count; i++) {
      const x = opos.getX(i), y = opos.getY(i);
      opos.setZ(i, Math.sin(x * 0.02) * 1.2 + Math.cos(y * 0.017) * 1.4);
    }
    oceanGeo.computeVertexNormals();
    const ocean = new THREE.Mesh(oceanGeo, new THREE.MeshPhysicalMaterial({
      color: 0x061426, roughness: 0.14, metalness: 0.85, clearcoat: 1,
      clearcoatRoughness: 0.08, envMapIntensity: 1.4
    }));
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.set(ctx.center.x + 60, -2.4, ctx.center.z + 120);
    ctx.group.add(ocean);
    // distant skyline silhouettes across the water
    const skyMat = new THREE.MeshBasicMaterial({ color: 0x0a1230 });
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2;
      const r = 620 + rnd() * 320;
      const h = 30 + rnd() * 120;
      const w = 20 + rnd() * 40;
      const bb = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), skyMat);
      bb.position.set(ctx.center.x + Math.cos(a) * r + 60, h / 2 - 3, ctx.center.z + Math.sin(a) * r + 120);
      ctx.group.add(bb);
    }
    // pier posts along the quay
    const postMat = new THREE.MeshStandardMaterial({ color: 0x2a2118, roughness: 0.9, metalness: 0.1 });
    const postGeo = new THREE.CylinderGeometry(0.35, 0.42, 2.6, 6);
    const posts = new THREE.InstancedMesh(postGeo, postMat, Math.max(10, Math.floor(totalLen / 17)));
    let pi = 0;
    for (let d = 0; d < totalLen; d += 17) {
      const s = ctx.sAt(d);
      const side = rnd() > 0.5 ? 1 : -1;
      const lat = side * (width / 2 + 7 + rnd() * 5);
      place(posts, pi++, s.p.x + s.r.x * lat, s.p.y - 0.6, s.p.z + s.r.z * lat, 0, 1);
    }
    posts.count = pi;
    posts.instanceMatrix.needsUpdate = true; posts.frustumCulled = false;
    ctx.group.add(posts);

    // palms
    const n = Math.max(10, Math.floor(totalLen / 30));
    const trunk = new THREE.CylinderGeometry(0.16, 0.3, 7.5, 6);
    trunk.translate(0, 3.75, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3a26, roughness: 0.95 });
    const frond = new THREE.ConeGeometry(1.5, 3.2, 5, 1, true);
    const frondMat = new THREE.MeshStandardMaterial({ color: 0x1f5a3c, roughness: 0.8, side: THREE.DoubleSide, emissive: 0x03140d, emissiveIntensity: 0.4 });
    const trunks = new THREE.InstancedMesh(trunk, trunkMat, n * 2);
    const fronds = new THREE.InstancedMesh(frond, frondMat, n * 2 * 3);
    let ti = 0, fi = 0;
    for (let k = 0; k < n; k++) {
      const s = ctx.sAt(rnd() * totalLen);
      for (let side of [-1, 1]) {
        if (rnd() > 0.6) continue;
        const lat = side * (width / 2 + 9 + rnd() * 8);
        const x = s.p.x + s.r.x * lat, z = s.p.z + s.r.z * lat;
        place(trunks, ti++, x, s.p.y - 0.4, z, 0, 1);
        for (let f = 0; f < 3; f++) {
          place(fronds, fi++, x + (rnd() - 0.5) * 1.2, s.p.y + 6.6, z + (rnd() - 0.5) * 1.2, rnd() * 6.28, 1 + f * 0.15);
        }
      }
    }
    trunks.count = ti; fronds.count = fi;
    trunks.instanceMatrix.needsUpdate = true; fronds.instanceMatrix.needsUpdate = true;
    trunks.frustumCulled = false; fronds.frustumCulled = false;
    ctx.group.add(trunks, fronds);

    // stacked shipping containers
    const colors = [0xff5a3c, 0x2f6bff, 0xffb400, 0x2fd0a0, 0xc46bff];
    for (let c = 0; c < 4; c++) {
      const mat = new THREE.MeshStandardMaterial({ color: colors[c], roughness: 0.7, metalness: 0.35 });
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(6.1, 2.6, 2.44), mat, 22);
      for (let i = 0; i < 22; i++) {
        const s = ctx.sAt(rnd() * totalLen);
        const side = rnd() > 0.5 ? 1 : -1;
        const lat = side * (width / 2 + 16 + rnd() * 26);
        place(im, i, s.p.x + s.r.x * lat, s.p.y + 1.3 + Math.floor(rnd() * 3) * 2.6, s.p.z + s.r.z * lat, rnd() > 0.5 ? 0 : Math.PI / 2, 1);
      }
      im.instanceMatrix.needsUpdate = true; im.frustumCulled = false;
      ctx.group.add(im);
    }

    // gantry cranes on the quay
    const craneMat = new THREE.MeshStandardMaterial({ color: 0x3a4a60, roughness: 0.5, metalness: 0.85 });
    for (let i = 0; i < 3; i++) {
      const s = ctx.sAt(totalLen * (0.15 + i * 0.3));
      const lat = width / 2 + 60;
      const g = new THREE.Group();
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(1.1, 34, 1.1), craneMat);
        leg.position.set(sx * 7, 17, sz * 7);
        g.add(leg);
      }
      const boom = new THREE.Mesh(new THREE.BoxGeometry(46, 1.6, 1.6), craneMat);
      boom.position.set(6, 35, 0);
      g.add(boom);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 4), craneMat);
      cab.position.set(-4, 31, 0);
      g.add(cab);
      g.position.set(s.p.x + s.r.x * lat, 0, s.p.z + s.r.z * lat);
      g.rotation.y = Math.atan2(s.t.x, s.t.z);
      ctx.group.add(g);
    }
  }

  /* ------------------------------------------------------------------ */
  /* tunnel interior: ceiling, fans, portals, pipes                      */
  /* ------------------------------------------------------------------ */
  function buildTunnel(ctx) {
    const { width, totalLen, rnd, accentMats, samples, count } = ctx;
    const wallH = 6.9, wallOff = width / 2 + 3.6;
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x4a5268, roughness: 0.42, metalness: 0.7,
      emissive: 0x121a30, emissiveIntensity: 1.1, side: THREE.DoubleSide
    });

    // vertical wall band: bottom at yBase, top at yBase+height, offset laterally
    function wallBand(latOffset, height, yBase, mat, uvScale) {
      const pos = new Float32Array(count * 2 * 3);
      const uv = new Float32Array(count * 2 * 2);
      const idx = [];
      let dist = 0;
      for (let i = 0; i < count; i++) {
        const s = samples[i];
        if (i > 0) dist += s.p.distanceTo(samples[i - 1].p);
        const x = s.p.x + s.r.x * latOffset, z = s.p.z + s.r.z * latOffset;
        pos[i * 6] = x; pos[i * 6 + 1] = s.p.y + yBase; pos[i * 6 + 2] = z;
        pos[i * 6 + 3] = x; pos[i * 6 + 4] = s.p.y + yBase + height; pos[i * 6 + 5] = z;
        uv[i * 4] = dist * uvScale; uv[i * 4 + 1] = 0;
        uv[i * 4 + 2] = dist * uvScale; uv[i * 4 + 3] = 1;
      }
      for (let i = 0; i < count; i++) {
        const n = (i + 1) % count;
        idx.push(i * 2, n * 2, i * 2 + 1, i * 2 + 1, n * 2, n * 2 + 1);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, mat);
      ctx.group.add(mesh);
      return mesh;
    }

    // concrete bore walls + tiled panel texture from the storefront atlas at low emissive
    const panelTex = VG.facadeTextureCached(1);
    const wallMatTex = new THREE.MeshStandardMaterial({
      map: panelTex, color: 0x6a7288, roughness: 0.55, metalness: 0.45,
      emissive: 0x0c1424, emissiveIntensity: 0.9, side: THREE.DoubleSide
    });
    for (const side of [-1, 1]) {
      wallBand(side * wallOff, wallH, -0.4, wallMatTex, 1 / 16);
      // neon light lines at two heights, plus a reflective skirting band
      wallBand(side * (wallOff - 0.06), 0.16, 1.5, accentMats[side > 0 ? 0 : 1], 1);
      wallBand(side * (wallOff - 0.06), 0.16, 4.9, accentMats[side > 0 ? 1 : 2], 1);
      wallBand(side * (wallOff - 0.05), 0.55, 0.0, new THREE.MeshStandardMaterial({
        color: 0x9aa6bc, roughness: 0.3, metalness: 0.9, emissive: 0x0a1420, emissiveIntensity: 0.8
      }), 1);
    }

    // overhead light bars every 12 m + their wash on the asphalt
    const barGeo = new THREE.BoxGeometry(width * 0.55, 0.2, 1.4);
    const barMat = new THREE.MeshStandardMaterial({
      color: 0xeaf6ff, emissive: 0xdff0ff, emissiveIntensity: 2.4, roughness: 0.3
    });
    const n = Math.max(6, Math.floor(totalLen / 12));
    const bars = new THREE.InstancedMesh(barGeo, barMat, n);
    const washGeo = new THREE.PlaneGeometry(width * 0.7, 14);
    const washMat = new THREE.MeshBasicMaterial({
      map: VG.softSprite('rgba(255,255,255,0.9)', 'rgba(190,225,255,0)', 1.5),
      transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false
    });
    const washes = new THREE.InstancedMesh(washGeo, washMat, n);
    washes.frustumCulled = false;
    for (let i = 0; i < n; i++) {
      const s = ctx.sAt((i / n) * totalLen);
      const yaw = Math.atan2(s.t.x, s.t.z);
      place(bars, i, s.p.x, s.p.y + wallH - 0.5, s.p.z, yaw, 1);
      place(washes, i, s.p.x, s.p.y + 0.03, s.p.z, yaw, 1);
    }
    bars.instanceMatrix.needsUpdate = true; bars.frustumCulled = false;
    washes.instanceMatrix.needsUpdate = true;
    ctx.group.add(bars, washes);

    // ventilation fans set into the wall
    const fanMat = new THREE.MeshStandardMaterial({ color: 0x8a96ac, roughness: 0.35, metalness: 0.95 });
    const fanGeo = new THREE.CylinderGeometry(1.6, 1.6, 0.35, 16);
    fanGeo.rotateX(Math.PI / 2);
    const fanN = Math.max(3, Math.floor(totalLen / 44));
    const fans = new THREE.InstancedMesh(fanGeo, fanMat, fanN * 2);
    const bladeGeo = new THREE.BoxGeometry(2.9, 0.1, 0.38);
    const blades = new THREE.InstancedMesh(bladeGeo, fanMat, fanN * 2);
    for (let i = 0; i < fanN; i++) {
      const s = ctx.sAt((i / fanN) * totalLen);
      const yaw = Math.atan2(s.t.x, s.t.z);
      for (let side of [-1, 1]) {
        const lat = side * (wallOff - 0.25);
        const x = s.p.x + s.r.x * lat, z = s.p.z + s.r.z * lat;
        place(fans, i * 2 + (side > 0 ? 1 : 0), x, s.p.y + 5.6, z, yaw + Math.PI / 2, 1);
        place(blades, i * 2 + (side > 0 ? 1 : 0), x - s.r.x * side * 0.2, s.p.y + 5.6, z - s.r.z * side * 0.2, yaw, 1);
      }
    }
    fans.instanceMatrix.needsUpdate = true; blades.instanceMatrix.needsUpdate = true;
    fans.frustumCulled = false; blades.frustumCulled = false;
    ctx.group.add(fans, blades);

    // neon ribs arching over the road
    const ribMat = new THREE.MeshStandardMaterial({ color: 0x2b3247, roughness: 0.35, metalness: 0.9 });
    const ribGeo = new THREE.BoxGeometry(width + 7.6, 0.5, 0.45);
    const tubeGeo = new THREE.BoxGeometry(width + 7.0, 0.2, 0.16);
    const ribN = Math.max(4, Math.floor(totalLen / 20));
    const ribs = new THREE.InstancedMesh(ribGeo, ribMat, ribN);
    const tubes = new THREE.InstancedMesh(tubeGeo, accentMats[0], ribN);
    tubes.frustumCulled = false;
    for (let i = 0; i < ribN; i++) {
      const s = ctx.sAt((i / ribN) * totalLen);
      const yaw = Math.atan2(s.t.x, s.t.z);
      place(ribs, i, s.p.x, s.p.y + wallH - 0.25, s.p.z, yaw, 1);
      place(tubes, i, s.p.x, s.p.y + wallH - 0.55, s.p.z, yaw, 1);
    }
    ribs.instanceMatrix.needsUpdate = true; tubes.instanceMatrix.needsUpdate = true;
    ribs.frustumCulled = false;
    ctx.group.add(ribs, tubes);

    // service doors and pipe lines along one wall
    const doorMat = new THREE.MeshStandardMaterial({
      color: 0x1d5c4a, roughness: 0.5, metalness: 0.4, emissive: 0x0a2a20, emissiveIntensity: 0.8, side: THREE.DoubleSide
    });
    const doorGeo = new THREE.PlaneGeometry(1.5, 2.5);
    const doorN = Math.max(3, Math.floor(totalLen / 60));
    const doors = new THREE.InstancedMesh(doorGeo, doorMat, doorN * 2);
    let di = 0;
    for (let i = 0; i < doorN; i++) {
      const s = ctx.sAt((i / doorN) * totalLen);
      const yaw = Math.atan2(s.t.x, s.t.z);
      for (let side of [-1, 1]) {
        const lat = side * (wallOff - 0.12);
        place(doors, di++, s.p.x + s.r.x * lat, s.p.y + 1.45, s.p.z + s.r.z * lat, yaw + (side > 0 ? -Math.PI / 2 : Math.PI / 2), 1);
      }
    }
    doors.instanceMatrix.needsUpdate = true; doors.frustumCulled = false;
    ctx.group.add(doors);

    // portal arches at both mouths so the bore reads as a tunnel entrance
    for (const u of [0.002, 0.5]) {
      const s = ctx.sAt(totalLen * u);
      const portal = new THREE.Mesh(new THREE.TorusGeometry(width * 0.63, 1.1, 8, 28, Math.PI), new THREE.MeshStandardMaterial({
        color: 0x565f76, roughness: 0.5, metalness: 0.8, emissive: 0x0a1220, emissiveIntensity: 0.8
      }));
      portal.position.set(s.p.x, s.p.y + 0.1, s.p.z);
      portal.rotation.y = Math.atan2(s.t.x, s.t.z);
      ctx.group.add(portal);
    }
  }

  /* ------------------------------------------------------------------ */
  /* public build                                                         */
  /* ------------------------------------------------------------------ */
  CITY.build = function (ctx) {
    const theme = ctx.def.theme;
    const urban = theme === 'city' || theme === 'shibuya';
    // every road keeps lane paint + street lighting
    buildLamps(ctx);
    if (urban) {
      buildMarkings(ctx);
      buildSidewalk(ctx);
      buildTrafficLights(ctx);
      buildTrees(ctx, { sakura: theme === 'shibuya' });
      buildOverpass(ctx);
    } else if (theme === 'bridge') {
      buildSidewalk(ctx);
    } else if (theme === 'coast') {
      buildSidewalk(ctx);
      buildTrees(ctx, { sakura: false });
    }

    if (theme === 'city') {
      buildBuildings(ctx, {
        count: 130, nearSet: 9, depth: 26, minH: 22, maxH: 96, wMin: 12, wMax: 26,
        storefront: true, signs: 40, screens: 10, skyline: 46
      });
    } else if (theme === 'shibuya') {
      buildBuildings(ctx, {
        count: 165, nearSet: 8, depth: 22, minH: 26, maxH: 112, wMin: 11, wMax: 22,
        storefront: true, signs: 56, screens: 18, skyline: 52, signVariant: 1
      });
    } else if (theme === 'bridge') {
      buildBridge(ctx);
    } else if (theme === 'canyon') {
      buildCanyon(ctx);
    } else if (theme === 'coast') {
      buildCoast(ctx);
    } else if (theme === 'tunnel') {
      buildTunnel(ctx);
    }
  };

  VG.CITY = CITY;
})();
