/* ASHFALL — ruined Meridian street: procedural textures, geometry, lighting, colliders. */
(function (window) {
  'use strict';
  var THREE = window.THREE;

  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  function noiseFill(ctx, w, h, base, amount, size) {
    var img = ctx.getImageData(0, 0, w, h);
    var d = img.data;
    var s = size || 1;
    for (var y = 0; y < h; y += s) {
      for (var x = 0; x < w; x += s) {
        var n = (Math.random() - 0.5) * amount;
        for (var yy = 0; yy < s; yy++) {
          for (var xx = 0; xx < s; xx++) {
            var i = ((y + yy) * w + (x + xx)) * 4;
            if (i >= d.length) continue;
            d[i] = Math.max(0, Math.min(255, d[i] + n));
            d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
            d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
            d[i + 3] = 255;
          }
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    void base;
  }

  function asphaltTexture() {
    var S = 1024;
    var c = makeCanvas(S, S), ctx = c.getContext('2d');
    ctx.fillStyle = '#3b3b39'; ctx.fillRect(0, 0, S, S);
    // tar patches
    for (var p = 0; p < 90; p++) {
      var px = Math.random() * S, py = Math.random() * S;
      var r = 18 + Math.random() * 90;
      ctx.beginPath();
      ctx.globalAlpha = 0.10 + Math.random() * 0.22;
      ctx.fillStyle = Math.random() > 0.5 ? '#333335' : '#565450';
      ctx.ellipse(px, py, r, r * (0.4 + Math.random() * 0.7), Math.random() * 6.28, 0, 6.283);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    noiseFill(ctx, S, S, 40, 14, 2);
    // cracks
    ctx.strokeStyle = 'rgba(20,20,22,0.5)';
    for (var i = 0; i < 46; i++) {
      ctx.lineWidth = 0.8 + Math.random() * 2.2;
      var x = Math.random() * S, y = Math.random() * S;
      ctx.beginPath(); ctx.moveTo(x, y);
      var steps = 6 + Math.floor(Math.random() * 12);
      for (var s = 0; s < steps; s++) {
        x += (Math.random() - 0.5) * 70;
        y += (Math.random() - 0.3) * 70;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // faded centre line + crossing
    ctx.globalAlpha = 0.30;
    ctx.fillStyle = '#b9a86a';
    for (var k = 0; k < 16; k++) {
      ctx.fillRect(S * 0.5 - 7, k * (S / 16) + 10, 14, S / 16 * 0.45);
    }
    ctx.globalAlpha = 0.09;
    ctx.fillStyle = '#cfcfcf';
    for (var z = 0; z < 5; z++) ctx.fillRect(z * 90, 0, 40, S);
    ctx.globalAlpha = 1;
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  function concreteTexture(baseColor, seed) {
    var S = 512;
    var c = makeCanvas(S, S), ctx = c.getContext('2d');
    ctx.fillStyle = baseColor || '#6b6459'; ctx.fillRect(0, 0, S, S);
    for (var i = 0; i < 220; i++) {
      ctx.globalAlpha = 0.03 + Math.random() * 0.10;
      ctx.fillStyle = Math.random() > 0.5 ? '#2c2823' : '#8f8677';
      ctx.fillRect(Math.random() * S, Math.random() * S, 6 + Math.random() * 70, 4 + Math.random() * 26);
    }
    ctx.globalAlpha = 1;
    noiseFill(ctx, S, S, 0, 24, 2);
    // grime streaks
    for (var g = 0; g < 40; g++) {
      var x = Math.random() * S;
      var w = 2 + Math.random() * 12;
      var grd = ctx.createLinearGradient(0, 0, 0, S);
      grd.addColorStop(0, 'rgba(20,18,16,0.30)');
      grd.addColorStop(1, 'rgba(20,18,16,0)');
      ctx.fillStyle = grd;
      ctx.fillRect(x, 0, w, S * (0.3 + Math.random() * 0.7));
    }
    void seed;
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function facadeTexture(variant) {
    var W = 512, H = 512;
    var c = makeCanvas(W, H), ctx = c.getContext('2d');
    var e = makeCanvas(W, H), ectx = e.getContext('2d');
    var base = ['#a89c88', '#98938a', '#b0a189', '#9a978f'][variant % 4];
    ctx.fillStyle = base; ctx.fillRect(0, 0, W, H);
    ectx.fillStyle = '#000'; ectx.fillRect(0, 0, W, H);

    // broad tonal blotches
    for (var i = 0; i < 200; i++) {
      ctx.globalAlpha = 0.04 + Math.random() * 0.12;
      ctx.fillStyle = Math.random() > 0.5 ? '#4a4238' : '#c9c0ae';
      ctx.fillRect(Math.random() * W, Math.random() * H, 10 + Math.random() * 120, 6 + Math.random() * 60);
    }
    ctx.globalAlpha = 1;
    noiseFill(ctx, W, H, 0, 16, 2);

    // pilasters (vertical bands) give the wall structure
    for (var pil = 0; pil < 3; pil++) {
      var px = (W / 3) * pil + 6;
      ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fillRect(px, 0, 10, H);
      ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.fillRect(px + 10, 0, 5, H);
    }

    var cols = 5, rows = 6;
    var padX = 30, padY = 26;
    var cellW = (W - padX * 2) / cols;
    var cellH = (H - padY * 2) / rows;

    // horizontal floor slabs
    for (var r0 = 0; r0 <= rows; r0++) {
      var fy = padY + r0 * cellH - 4;
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(0, fy, W, 5);
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, fy + 5, W, 3);
    }

    for (var r = 0; r < rows; r++) {
      for (var cI = 0; cI < cols; cI++) {
        var x = padX + cI * cellW + cellW * 0.2;
        var y = padY + r * cellH + cellH * 0.22;
        var w = cellW * 0.6, h = cellH * 0.52;
        // deep recess
        ctx.fillStyle = 'rgba(10,12,14,0.92)';
        ctx.fillRect(x, y, w, h);
        var mode = Math.random();
        if (mode < 0.10) {
          // warm interior light
          ctx.fillStyle = 'rgba(255,214,170,0.55)';
          ctx.fillRect(x, y, w, h);
          ectx.fillStyle = 'rgba(255,196,140,0.9)';
          ectx.fillRect(x, y, w, h);
        } else if (mode < 0.2) {
          // cool tv-light
          ctx.fillStyle = 'rgba(120,170,200,0.28)';
          ctx.fillRect(x, y, w, h);
          ectx.fillStyle = 'rgba(110,170,210,0.5)';
          ectx.fillRect(x, y, w, h);
        } else if (mode < 0.55) {
          // broken pane: jagged shards
          ctx.fillStyle = 'rgba(70,80,86,0.35)';
          ctx.fillRect(x, y, w, h);
          for (var sh = 0; sh < 6; sh++) {
            ctx.fillStyle = 'rgba(160,175,180,' + (0.05 + Math.random() * 0.14) + ')';
            ctx.beginPath();
            var ax = x + Math.random() * w, ay = y + Math.random() * h;
            ctx.moveTo(ax, ay);
            ctx.lineTo(x + Math.random() * w, y + Math.random() * h);
            ctx.lineTo(x + Math.random() * w, y + h);
            ctx.closePath();
            ctx.fill();
          }
          ectx.fillStyle = 'rgba(30,45,55,0.12)';
          ectx.fillRect(x, y, w, h);
        }
        // sill + frame
        ctx.fillStyle = 'rgba(200,192,176,0.18)';
        ctx.fillRect(x - 3, y + h + 1, w + 6, 3);
        ctx.strokeStyle = 'rgba(28,26,22,0.8)'; ctx.lineWidth = 1.5;
        ctx.strokeRect(x, y, w, h);
      }
    }

    // burn scar at the top corner
    var grd = ctx.createRadialGradient(W * 0.78, H * 0.08, 8, W * 0.78, H * 0.08, H * 0.55);
    grd.addColorStop(0, 'rgba(16,13,11,0.75)');
    grd.addColorStop(1, 'rgba(16,13,11,0)');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, W, H);

    // water stains down the wall
    for (var gI = 0; gI < 26; gI++) {
      var gx = Math.random() * W;
      var gw = 2 + Math.random() * 14;
      var gg = ctx.createLinearGradient(0, 0, 0, H * (0.4 + Math.random() * 0.6));
      gg.addColorStop(0, 'rgba(40,34,26,0.28)');
      gg.addColorStop(1, 'rgba(40,34,26,0)');
      ctx.fillStyle = gg; ctx.fillRect(gx, 0, gw, H);
    }

    var map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    var em = new THREE.CanvasTexture(e);
    em.colorSpace = THREE.SRGBColorSpace;
    em.wrapS = em.wrapT = THREE.RepeatWrapping;
    return { map: map, emissive: em };
  }

  function signTexture(text) {
    var W = 1024, H = 256;
    var c = makeCanvas(W, H), ctx = c.getContext('2d');
    ctx.fillStyle = '#1a1614'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#6a5a42'; ctx.lineWidth = 10; ctx.strokeRect(8, 8, W - 16, H - 16);
    ctx.font = 'bold 120px Georgia, serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f0d9a8';
    ctx.shadowColor = 'rgba(255,170,80,0.9)';
    ctx.shadowBlur = 26;
    ctx.fillText(text, W / 2, H / 2 + 4);
    var t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function roughnessTexture() {
    var S = 256;
    var c = makeCanvas(S, S), ctx = c.getContext('2d');
    ctx.fillStyle = '#a8a8a8'; ctx.fillRect(0, 0, S, S);
    for (var i = 0; i < 900; i++) {
      ctx.fillStyle = 'rgba(' + (120 + Math.random() * 120) + ',0,0,' + (0.05 + Math.random() * 0.25) + ')';
      var g = Math.floor(120 + Math.random() * 120);
      ctx.fillStyle = 'rgb(' + g + ',' + g + ',' + g + ')';
      ctx.fillRect(Math.random() * S, Math.random() * S, 1 + Math.random() * 6, 1 + Math.random() * 6);
    }
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }


  function environmentMap(renderer) {
    var W = 512, H = 256;
    var c = makeCanvas(W, H), ctx = c.getContext('2d');
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0.00, '#132232');
    g.addColorStop(0.34, '#2b3d4c');
    g.addColorStop(0.47, '#6d5340');
    g.addColorStop(0.52, '#8a5b38');
    g.addColorStop(0.56, '#3a2a20');
    g.addColorStop(0.70, '#1a1512');
    g.addColorStop(1.00, '#0c0b0a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    var rg = ctx.createRadialGradient(W * 0.22, H * 0.5, 4, W * 0.22, H * 0.5, H * 0.75);
    rg.addColorStop(0, 'rgba(255,170,90,0.95)');
    rg.addColorStop(0.35, 'rgba(230,120,55,0.35)');
    rg.addColorStop(1, 'rgba(200,90,40,0)');
    ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
    var cg = ctx.createRadialGradient(W * 0.72, H * 0.42, 6, W * 0.72, H * 0.42, H * 0.55);
    cg.addColorStop(0, 'rgba(150,190,230,0.55)');
    cg.addColorStop(1, 'rgba(120,160,210,0)');
    ctx.fillStyle = cg; ctx.fillRect(0, 0, W, H);
    var tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    var pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    var envRT = pmrem.fromEquirectangular(tex);
    tex.dispose();
    pmrem.dispose();
    return envRT.texture;
  }

  /* ---------------- world ---------------- */

  function World() {
    this.group = null;
    this.colliders = [];
    this.fires = [];
    this.lights = [];
    this.spawnPoints = [];
    this.time = 0;
    this.materials = {};
  }

  World.prototype.build = function (scene, quality) {
    var self = this;
    this.group = new THREE.Group();
    scene.add(this.group);

    var asphalt = asphaltTexture();
    asphalt.repeat.set(26, 26);
    var concrete = concreteTexture('#8d8579');
    concrete.repeat.set(3, 2);
    var rough = roughnessTexture();
    rough.repeat.set(4, 4);

    var matGround = new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.97, metalness: 0.0, color: 0xb4b0aa });
    var matConcrete = new THREE.MeshStandardMaterial({ map: concrete, roughness: 0.92, metalness: 0.02, color: 0x9d9a92 });
    var matDarkMetal = new THREE.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.62, metalness: 0.35 });
    var matRust = new THREE.MeshStandardMaterial({ color: 0x8a5232, roughness: 0.82, metalness: 0.2 });
    var matGlass = new THREE.MeshStandardMaterial({ color: 0x1b2a30, roughness: 0.18, metalness: 0.4, transparent: true, opacity: 0.55 });
    this.materials = { ground: matGround, concrete: matConcrete, metal: matDarkMetal, rust: matRust, glass: matGlass };

    // ground
    var ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 240, 1, 1), matGround);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.group.add(ground);

    // sidewalks
    [-1, 1].forEach(function (side) {
      var walk = new THREE.Mesh(new THREE.BoxGeometry(8, 0.35, 150), matConcrete);
      walk.position.set(side * 14.5, 0.16, 0);
      walk.receiveShadow = true; walk.castShadow = true;
      self.group.add(walk);
      self.colliders.push(box3(side * 14.5 - 4, 0, -75, side * 14.5 + 4, 0.35, 75, true));
      // curb edge
      var curb = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 150), matConcrete);
      curb.position.set(side * 10.6, 0.21, 0);
      curb.receiveShadow = true;
      self.group.add(curb);
    });

    // ---- buildings both sides ----
    var variants = [0, 1, 2, 3].map(function (v) { return facadeTexture(v); });
    var buildingDefs = [
      { side: -1, z: -40, w: 22, d: 18, h: 26, v: 0 },
      { side: -1, z: -14, w: 22, d: 16, h: 19, v: 1 },
      { side: -1, z: 12, w: 22, d: 18, h: 23, v: 2 },
      { side: -1, z: 42, w: 22, d: 24, h: 15, v: 3 },
      { side: 1, z: -44, w: 22, d: 22, h: 22, v: 2 },
      { side: 1, z: -12, w: 22, d: 20, h: 30, v: 0 },
      { side: 1, z: 16, w: 22, d: 18, h: 17, v: 3 },
      { side: 1, z: 44, w: 22, d: 20, h: 24, v: 1 }
    ];
    buildingDefs.forEach(function (b) {
      var tex = variants[b.v];
      var t = tex.map.clone(); t.needsUpdate = true;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(Math.max(2, Math.round(b.w / 9)), Math.max(2, Math.round(b.h / 9)));
      var et = tex.emissive.clone(); et.needsUpdate = true;
      et.wrapS = et.wrapT = THREE.RepeatWrapping;
      et.repeat.copy(t.repeat);
      var mat = new THREE.MeshStandardMaterial({
        map: t, emissiveMap: et, emissive: 0xffffff, emissiveIntensity: 0.3,
        roughness: 0.9, metalness: 0.04, color: 0xe8e2d6
      });
      var geo = new THREE.BoxGeometry(b.w, b.h, b.d);
      var mesh = new THREE.Mesh(geo, mat);
      var x = b.side * (18 + b.w / 2 - 4);
      mesh.position.set(x, b.h / 2, b.z);
      mesh.castShadow = true; mesh.receiveShadow = true;
      self.group.add(mesh);
      self.colliders.push(box3(x - b.w / 2, 0, b.z - b.d / 2, x + b.w / 2, b.h, b.z + b.d / 2, true));

      // collapsed roof edge / rubble on top
      var capCount = 4 + Math.floor(Math.random() * 4);
      for (var i = 0; i < capCount; i++) {
        var chunk = new THREE.Mesh(new THREE.BoxGeometry(2 + Math.random() * 4, 1 + Math.random() * 2, 2 + Math.random() * 4), matConcrete);
        chunk.position.set(
          x + (Math.random() - 0.5) * (b.w - 2),
          b.h + Math.random() * 0.8,
          b.z + (Math.random() - 0.5) * (b.d - 2)
        );
        chunk.rotation.set(Math.random() * 0.5, Math.random() * 3, Math.random() * 0.4);
        chunk.castShadow = true;
        self.group.add(chunk);
      }
      // instanced floor ledges on the street face
      var floors = Math.max(2, Math.floor(b.h / 3.4));
      for (var fl = 1; fl < floors; fl++) {
        var ledgeY = fl * 3.4;
        if (ledgeY > b.h - 1) break;
        var ledge = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, b.d * 0.92), matConcrete);
        ledge.position.set(x - b.side * (b.w / 2 + 0.2), ledgeY, b.z);
        ledge.castShadow = true; ledge.receiveShadow = true;
        self.group.add(ledge);
      }

      // ground-floor awning strip
      var awn = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.3, b.d * 0.7), matDarkMetal);
      awn.position.set(x - b.side * (b.w / 2 + 0.9), 3.6, b.z);
      awn.castShadow = true;
      self.group.add(awn);
    });

    // ---- hero hotel at far end (like the Aftershock cover) ----
    var hotelTex = facadeTexture(2);
    hotelTex.map.repeat.set(3, 3); hotelTex.emissive.repeat.set(3, 3);
    var hotelMat = new THREE.MeshStandardMaterial({
      map: hotelTex.map, emissiveMap: hotelTex.emissive, emissive: 0xffffff, emissiveIntensity: 1.0,
      roughness: 0.9, color: 0xc9c2b4
    });
    var hotel = new THREE.Mesh(new THREE.BoxGeometry(30, 34, 20), hotelMat);
    hotel.position.set(-6, 17, -74);
    hotel.castShadow = true; hotel.receiveShadow = true;
    this.group.add(hotel);
    this.colliders.push(box3(-21, 0, -84, 9, 34, -64, true));

    // hanging hotel sign
    var sign = new THREE.Mesh(new THREE.PlaneGeometry(9, 2.4), new THREE.MeshBasicMaterial({
      map: signTexture('MERIDIAN'), transparent: true, toneMapped: false
    }));
    sign.position.set(11.5, 22, -63.4);
    sign.rotation.y = -0.35;
    this.group.add(sign);
    this.heroSign = sign;

    // collapsed slab leaning across the street
    var slab = new THREE.Mesh(new THREE.BoxGeometry(16, 1.2, 9), matConcrete);
    slab.position.set(1, 9.5, -58);
    slab.rotation.set(0.62, 0.18, 0.1);
    slab.castShadow = true;
    this.group.add(slab);

    // ---- wrecked cars ----
    var carColors = [0x8a5c3c, 0x40565e, 0x9a4433, 0x5b5c52, 0x6d6572];
    var carDefs = [
      { x: -6.5, z: -30, r: 0.3 }, { x: 6.2, z: -18, r: -0.5 }, { x: -7.2, z: 4, r: 1.2 },
      { x: 7.4, z: 22, r: 0.15 }, { x: -5.8, z: 38, r: 2.6 }, { x: 4.6, z: 52, r: -1.1 },
      { x: 8.6, z: -44, r: 0.9 }
    ];
    carDefs.forEach(function (cd, i) {
      var g = new THREE.Group();
      var bodyMat = new THREE.MeshStandardMaterial({ color: carColors[i % carColors.length], roughness: 0.58, metalness: 0.3 });
      var body = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.75, 4.4), bodyMat);
      body.position.y = 0.62; body.castShadow = true; body.receiveShadow = true;
      g.add(body);
      var cabin = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.7, 2.1), new THREE.MeshStandardMaterial({ color: 0x14181a, roughness: 0.3, metalness: 0.4 }));
      cabin.position.set(0, 1.25, -0.1); cabin.castShadow = true;
      g.add(cabin);
      for (var w = 0; w < 4; w++) {
        var wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 10), new THREE.MeshStandardMaterial({ color: 0x121212, roughness: 0.95 }));
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(w < 2 ? -0.98 : 0.98, 0.36, w % 2 === 0 ? 1.45 : -1.45);
        g.add(wheel);
      }
      // headlights dead / one glowing
      if (i % 3 === 0) {
        var lamp = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.22), new THREE.MeshBasicMaterial({ color: 0xffc477, toneMapped: false }));
        lamp.position.set(0.55, 0.72, 2.21);
        g.add(lamp);
      }
      g.position.set(cd.x, 0, cd.z);
      g.rotation.y = cd.r;
      self.group.add(g);
      var half = 2.4;
      self.colliders.push(box3(cd.x - half, 0, cd.z - half, cd.x + half, 2.0, cd.z + half, true));
    });

    // ---- street lamps ----
    var lampDefs = [{ x: -10.2, z: -24 }, { x: 10.2, z: 2 }, { x: -10.2, z: 30 }, { x: 10.2, z: -50 }];
    lampDefs.forEach(function (ld, i) {
      var poleMat = matDarkMetal;
      var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 8.4, 8), poleMat);
      pole.position.set(ld.x, 4.2, ld.z);
      pole.castShadow = true;
      self.group.add(pole);
      var arm = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.14), poleMat);
      arm.position.set(ld.x - Math.sign(ld.x) * 1.3, 8.3, ld.z);
      self.group.add(arm);
      var head = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.22, 0.4), new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: 0.6, metalness: 0.6 }));
      head.position.set(ld.x - Math.sign(ld.x) * 2.5, 8.2, ld.z);
      self.group.add(head);
      var bulb = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.28), new THREE.MeshBasicMaterial({ color: i === 1 ? 0x9fd3ff : 0xffc07a, toneMapped: false }));
      bulb.position.set(ld.x - Math.sign(ld.x) * 2.5, 8.07, ld.z);
      bulb.rotation.x = Math.PI / 2;
      self.group.add(bulb);
      if (i < 2) {
        var pl = new THREE.PointLight(i === 1 ? 0x9fd3ff : 0xffb26a, 14, 22, 2);
        pl.position.set(ld.x - Math.sign(ld.x) * 2.5, 7.9, ld.z);
        pl.userData.base = pl.intensity;
        pl.userData.flicker = 0.25;
        self.group.add(pl);
        self.lights.push(pl);
      }
    });

    // ---- fires (burning barrels / wreck) ----
    var fireDefs = [{ x: 4.2, z: -8, s: 1.0 }, { x: -8.6, z: 26, s: 0.85 }, { x: 9.4, z: 46, s: 0.7 }];
    fireDefs.forEach(function (fd) {
      var pit = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.9, 0.9, 12), matRust);
      pit.position.set(fd.x, 0.45, fd.z);
      pit.castShadow = true;
      self.group.add(pit);
      var glow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({
        color: 0xff7a2a, transparent: true, opacity: 0.0, toneMapped: false, depthWrite: false
      }));
      glow.position.set(fd.x, 0.5, fd.z);
      glow.rotation.x = -Math.PI / 2;
      self.group.add(glow);
      var flameTex = (function () {
        var S = 128, cv = makeCanvas(S, S), cx = cv.getContext('2d');
        for (var i = 0; i < 30; i++) {
          var t = i / 29;
          var y = S * (0.96 - 0.82 * t);
          var w = S * 0.4 * (1 - t * 0.8) * (0.75 + Math.random() * 0.5);
          var x = S / 2 + Math.sin(t * 7 + Math.random() * 2) * S * 0.05 * (1 - t);
          var g2 = cx.createRadialGradient(x, y, 1, x, y, Math.max(2, w));
          g2.addColorStop(0, 'rgba(255,' + Math.round(238 - 80 * t) + ',' + Math.round(190 - 130 * t) + ',0.5)');
          g2.addColorStop(0.55, 'rgba(255,' + Math.round(150 - 50 * t) + ',' + Math.round(70 - 40 * t) + ',0.22)');
          g2.addColorStop(1, 'rgba(200,60,10,0)');
          cx.fillStyle = g2;
          cx.beginPath(); cx.arc(x, y, Math.max(2, w), 0, 6.283);
          cx.fill();
        }
        var t2 = new THREE.CanvasTexture(cv); t2.colorSpace = THREE.SRGBColorSpace; return t2;
      })();
      var flameMat = new THREE.SpriteMaterial({ map: flameTex, color: 0xffffff, transparent: true, blending: THREE.NormalBlending, depthWrite: false, toneMapped: true, opacity: 0.66 });
      flameMat.color.setRGB(1.0, 0.62, 0.3);
      var flame = new THREE.Sprite(flameMat);
      flame.scale.set(1.0 * fd.s, 2.1 * fd.s, 1);
      flame.position.set(fd.x, 1.15 * fd.s, fd.z);
      self.group.add(flame);
      var flame2 = new THREE.Sprite(flameMat.clone());
      flame2.material.opacity = 0.55;
      flame2.material.color.setRGB(1.0, 0.72, 0.4);
      flame2.scale.set(0.65 * fd.s, 1.3 * fd.s, 1);
      flame2.position.set(fd.x, 0.8 * fd.s, fd.z);
      self.group.add(flame2);
      var light = new THREE.PointLight(0xff8a3a, 20 * fd.s, 17, 2);
      light.position.set(fd.x, 1.6, fd.z);
      light.userData.base = light.intensity;
      light.userData.flicker = 0.55;
      self.group.add(light);
      self.lights.push(light);
      self.fires.push({ x: fd.x, z: fd.z, scale: fd.s, light: light, glow: glow, flame: flame, flame2: flame2 });
      self.colliders.push(box3(fd.x - 0.9, 0, fd.z - 0.9, fd.x + 0.9, 0.9, fd.z + 0.9, true));
    });

    // ---- rubble field (instanced) ----
    var rubbleGeo = new THREE.DodecahedronGeometry(0.45, 0);
    var rubbleMat = new THREE.MeshStandardMaterial({ color: 0x55504a, roughness: 0.96, metalness: 0.02 });
    var rubbleCount = quality === 'high' ? 380 : 200;
    var rubble = new THREE.InstancedMesh(rubbleGeo, rubbleMat, rubbleCount);
    var m4 = new THREE.Matrix4();
    var q = new THREE.Quaternion();
    var sc = new THREE.Vector3();
    var pos = new THREE.Vector3();
    var col = new THREE.Color();
    for (var ri = 0; ri < rubbleCount; ri++) {
      var lane = Math.random() < 0.45;
      var rx = lane ? (Math.random() - 0.5) * 21 : ((Math.random() > 0.5 ? 1 : -1) * (7 + Math.random() * 12));
      var rz = (Math.random() - 0.5) * 130;
      // avoid dead centre spawn lane a bit
      if (Math.abs(rx) < 2.2 && Math.abs(rz) < 6) rx += 4;
      var s = 0.16 + Math.random() * 0.68;
      pos.set(rx, s * 0.22, rz);
      q.setFromEuler(new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3));
      sc.set(s, s * (0.5 + Math.random() * 0.5), s);
      m4.compose(pos, q, sc);
      rubble.setMatrixAt(ri, m4);
      col.setHSL(0.09, 0.03 + Math.random() * 0.07, 0.3 + Math.random() * 0.22);
      rubble.setColorAt(ri, col);
    }
    rubble.castShadow = true; rubble.receiveShadow = true;
    rubble.instanceMatrix.needsUpdate = true;
    if (rubble.instanceColor) rubble.instanceColor.needsUpdate = true;
    this.group.add(rubble);

    // ---- distant skyline ----
    var skyMat = new THREE.MeshStandardMaterial({ color: 0x1d2429, roughness: 1.0, metalness: 0.0, emissive: 0x0c1418, emissiveIntensity: 0.5 });
    for (var b = 0; b < 26; b++) {
      var bw = 10 + Math.random() * 26;
      var bh = 18 + Math.random() * 60;
      var bd = 10 + Math.random() * 26;
      var bx = (Math.random() - 0.5) * 300;
      var bz = -140 - Math.random() * 120;
      if (Math.random() > 0.5) { bx = (Math.random() > 0.5 ? 1 : -1) * (90 + Math.random() * 90); bz = (Math.random() - 0.5) * 220; }
      var bm = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), skyMat);
      bm.position.set(bx, bh / 2 - 2, bz);
      self.group.add(bm);
    }

    // ---- moonlight ----
    var moonTex = (function () {
      var S = 256, c = makeCanvas(S, S), ctx = c.getContext('2d');
      var g = ctx.createRadialGradient(S / 2, S / 2, 8, S / 2, S / 2, S / 2);
      g.addColorStop(0, 'rgba(255,252,240,1)');
      g.addColorStop(0.18, 'rgba(230,240,255,0.85)');
      g.addColorStop(0.45, 'rgba(150,190,235,0.18)');
      g.addColorStop(1, 'rgba(120,160,210,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
      var t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })();
    var moon = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), new THREE.MeshBasicMaterial({
      map: moonTex, transparent: true, depthWrite: false, toneMapped: false, opacity: 0.95
    }));
    moon.position.set(-60, 78, -120);
    this.group.add(moon);
    this.moon = moon;


    // ---- dusk sky dome ----
    var skyGeo = new THREE.SphereGeometry(300, 24, 16);
    var skyMat = new THREE.ShaderMaterial({
      uniforms: {
        uTop: { value: new THREE.Color(0x0d1822) },
        uHorizon: { value: new THREE.Color(0x5a3f2c) },
        uHaze: { value: new THREE.Color(0x3a3f42) }
      },
      vertexShader: [
        'varying vec3 vWorld;',
        'void main(){ vWorld = (modelMatrix * vec4(position,1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uHaze;',
        'varying vec3 vWorld;',
        'void main(){',
        '  float h = clamp(normalize(vWorld).y, -0.2, 1.0);',
        '  float t = smoothstep(0.0, 0.78, h);',
        '  vec3 col = mix(uHorizon, uTop, t);',
        '  col = mix(col, uHaze, smoothstep(0.3, 0.02, abs(h)) * 0.55);',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
      ].join('\n'),
      side: THREE.BackSide, depthWrite: false, fog: false
    });
    var sky = new THREE.Mesh(skyGeo, skyMat);
    sky.frustumCulled = false;
    this.group.add(sky);
    this.sky = sky;

    // ---- distant fire glow billboard ----
    var glowTex = (function () {
      var S = 256, c = makeCanvas(S, S), ctx = c.getContext('2d');
      var g = ctx.createRadialGradient(S / 2, S / 2, 4, S / 2, S / 2, S / 2);
      g.addColorStop(0, 'rgba(255,190,120,0.95)');
      g.addColorStop(0.3, 'rgba(255,130,55,0.45)');
      g.addColorStop(1, 'rgba(255,90,30,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
      var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    var glow = new THREE.Mesh(new THREE.PlaneGeometry(46, 30), new THREE.MeshBasicMaterial({
      map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0.5
    }));
    glow.position.set(-2, 9, -70);
    this.group.add(glow);

    // ---- fog & ambient ----
    scene.fog = new THREE.FogExp2(0x363a3c, 0.019);
    var hemi = new THREE.HemisphereLight(0x6a89a3, 0x3f3226, 2.3);
    var amb = new THREE.AmbientLight(0x3b4a57, 1.25);
    scene.add(amb);
    scene.add(hemi);
    var moonLight = new THREE.DirectionalLight(0xd9e6f5, 2.4);
    moonLight.position.set(-52, 66, 24);
    moonLight.castShadow = true;
    moonLight.shadow.mapSize.set(quality === 'high' ? 2048 : 1024, quality === 'high' ? 2048 : 1024);
    moonLight.shadow.camera.left = -46;
    moonLight.shadow.camera.right = 46;
    moonLight.shadow.camera.top = 60;
    moonLight.shadow.camera.bottom = -60;
    moonLight.shadow.camera.near = 1;
    moonLight.shadow.camera.far = 190;
    moonLight.shadow.bias = -0.0009;
    moonLight.shadow.normalBias = 0.035;
    scene.add(moonLight);
    scene.add(moonLight.target);
    moonLight.target.position.set(0, 0, 0);
    this.moonLight = moonLight;

    // warm dusk rim from the burning end of the street
    var warm = new THREE.DirectionalLight(0xff9a52, 1.15);
    warm.position.set(6, 16, -95);
    warm.target.position.set(0, 6, 20);
    scene.add(warm); scene.add(warm.target);
    // soft cool fill from behind so silhouettes read
    var fill = new THREE.DirectionalLight(0x9db7d0, 0.45);
    fill.position.set(10, 20, 70);
    scene.add(fill);

    // ---- dust motes ----
    var dustCount = quality === 'high' ? 900 : 420;
    var dgeo = new THREE.BufferGeometry();
    var dpos = new Float32Array(dustCount * 3);
    var dscale = new Float32Array(dustCount);
    for (var di = 0; di < dustCount; di++) {
      dpos[di * 3] = (Math.random() - 0.5) * 70;
      dpos[di * 3 + 1] = Math.random() * 16;
      dpos[di * 3 + 2] = (Math.random() - 0.5) * 120;
      dscale[di] = 0.4 + Math.random() * 1.6;
    }
    dgeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
    dgeo.setAttribute('aScale', new THREE.BufferAttribute(dscale, 1));
    var dustMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPixel: { value: window.devicePixelRatio || 1 } },
      vertexShader: [
        'attribute float aScale;',
        'uniform float uTime; uniform float uPixel;',
        'varying float vAlpha;',
        'void main(){',
        '  vec3 p = position;',
        '  p.x += sin(uTime * 0.18 + position.z * 0.7) * 1.6;',
        '  p.y += sin(uTime * 0.11 + position.x * 0.5) * 0.9;',
        '  p.z += cos(uTime * 0.13 + position.x * 0.4) * 1.1;',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  gl_Position = projectionMatrix * mv;',
        '  gl_PointSize = aScale * uPixel * 34.0 / max(1.0, -mv.z);',
        '  vAlpha = smoothstep(70.0, 6.0, -mv.z) * 0.5;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying float vAlpha;',
        'void main(){',
        '  vec2 d = gl_PointCoord - 0.5;',
        '  float a = smoothstep(0.5, 0.0, length(d));',
        '  gl_FragColor = vec4(vec3(1.0, 0.93, 0.82), a * vAlpha * 0.55);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    });
    var dust = new THREE.Points(dgeo, dustMat);
    dust.frustumCulled = false;
    this.group.add(dust);
    this.dust = dust;

    // ---- embers ----
    var emberCount = quality === 'high' ? 260 : 120;
    var egeo = new THREE.BufferGeometry();
    var epos = new Float32Array(emberCount * 3);
    var eseed = new Float32Array(emberCount);
    for (var ei = 0; ei < emberCount; ei++) {
      var f = fireDefs[ei % fireDefs.length];
      epos[ei * 3] = f.x + (Math.random() - 0.5) * 4;
      epos[ei * 3 + 1] = Math.random() * 6;
      epos[ei * 3 + 2] = f.z + (Math.random() - 0.5) * 4;
      eseed[ei] = Math.random();
    }
    egeo.setAttribute('position', new THREE.BufferAttribute(epos, 3));
    egeo.setAttribute('aSeed', new THREE.BufferAttribute(eseed, 1));
    var emberMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPixel: { value: window.devicePixelRatio || 1 } },
      vertexShader: [
        'attribute float aSeed;',
        'uniform float uTime; uniform float uPixel;',
        'varying float vA;',
        'void main(){',
        '  vec3 p = position;',
        '  float t = mod(uTime * (0.35 + aSeed * 0.5) + aSeed * 10.0, 6.0);',
        '  p.y += t * 1.9;',
        '  p.x += sin(t * 2.2 + aSeed * 12.0) * 0.8;',
        '  p.z += cos(t * 1.7 + aSeed * 9.0) * 0.8;',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  gl_Position = projectionMatrix * mv;',
        '  gl_PointSize = (1.4 + aSeed * 2.2) * uPixel * 26.0 / max(1.0, -mv.z);',
        '  vA = (1.0 - t / 6.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying float vA;',
        'void main(){',
        '  vec2 d = gl_PointCoord - 0.5;',
        '  float a = smoothstep(0.5, 0.05, length(d));',
        '  gl_FragColor = vec4(vec3(1.0, 0.55, 0.18) * 2.2, a * vA);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    });
    var embers = new THREE.Points(egeo, emberMat);
    embers.frustumCulled = false;
    this.group.add(embers);
    this.embers = embers;

    // ---- spawn gates ----
    this.spawnPoints = [
      { x: -1, z: -56, r: 0 },
      { x: -13.5, z: -42, r: 0 },
      { x: 12.5, z: -26, r: 0 },
      { x: -13.5, z: -6, r: 0 },
      { x: 13.5, z: 10, r: 0 },
      { x: 2, z: 56, r: 0 }
    ];

    // invisible play-area walls (keeps the fight inside the street)
    this.colliders.push(box3(-30, 0, -63, 30, 40, -62.5, true));
    this.colliders.push(box3(-30, 0, 62.5, 30, 40, 63, true));
    this.colliders.push(box3(-30, 0, -63, -29.5, 40, 63, true));
    this.colliders.push(box3(29.5, 0, -63, 30, 40, 63, true));

    return this;
  };

  World.prototype.update = function (dt, time) {
    this.time = time;
    for (var i = 0; i < this.lights.length; i++) {
      var l = this.lights[i];
      var f = l.userData.flicker || 0;
      var n = Math.sin(time * 11.3 + i * 2.1) * 0.5 + Math.sin(time * 23.7 + i) * 0.3 + Math.sin(time * 3.1 + i * 5.0) * 0.2;
      l.intensity = l.userData.base * (1 - f * 0.5 + n * f * 0.5);
    }
    for (var fi = 0; fi < this.fires.length; fi++) {
      var fire = this.fires[fi];
      if (fire.glow) fire.glow.material.opacity = 0.16 + 0.1 * (0.5 + 0.5 * Math.sin(time * 8 + fi));
      if (fire.flame) {
        var fs = 0.88 + 0.16 * Math.sin(time * 7.3 + fi * 2.1) + 0.08 * Math.sin(time * 19.7 + fi);
        var fh = 0.95 + 0.18 * Math.sin(time * 11 + fi) + 0.08 * Math.sin(time * 27 + fi);
        fire.flame.scale.set(1.0 * fire.scale * fs, 2.1 * fire.scale * fh, 1);
        fire.flame2.scale.set(0.65 * fire.scale * fh, 1.3 * fire.scale * fs, 1);
        fire.flame.position.y = 1.15 * fire.scale + 0.06 * Math.sin(time * 13 + fi);
        if (!fire._smokeT || time - fire._smokeT > 0.16) {
          fire._smokeT = time;
          if (window.FX && window.FX.pools && window.FX.pools.smoke) {
            window.FX.smoke({ x: fire.x + (Math.random() - 0.5) * 0.5, y: 2.0 * fire.scale, z: fire.z + (Math.random() - 0.5) * 0.5 }, 1, 1.5, true);
          }
        }
      }
    }
    if (this.dust) this.dust.material.uniforms.uTime.value = time;
    if (this.embers) this.embers.material.uniforms.uTime.value = time;
    if (this.moon) this.moon.lookAt(0, 30, 0);
  };

  /* helpers */
  function box3(x0, y0, z0, x1, y1, z1, solid) {
    return {
      min: { x: Math.min(x0, x1), y: Math.min(y0, y1), z: Math.min(z0, z1) },
      max: { x: Math.max(x0, x1), y: Math.max(y0, y1), z: Math.max(z0, z1) },
      solid: solid !== false
    };
  }

  window.World = World;
  window.WorldTextures = { environmentMap: environmentMap, asphaltTexture: asphaltTexture, concreteTexture: concreteTexture, facadeTexture: facadeTexture, signTexture: signTexture, makeCanvas: makeCanvas };
})(window);
