/* ASHFALL — destructible cover: crates, drums (chain explosions), barriers, dumpsters, fences. */
(function (window) {
  'use strict';
  var THREE = window.THREE;
  var V3 = THREE.Vector3;

  function woodTexture() {
    var S = 256;
    var c = document.createElement('canvas'); c.width = c.height = S;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#7a5a38'; ctx.fillRect(0, 0, S, S);
    for (var i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? '#6d4f30' : '#84613c';
      ctx.fillRect(0, i * (S / 5), S, S / 5 - 2);
    }
    for (var g = 0; g < 160; g++) {
      ctx.globalAlpha = 0.06 + Math.random() * 0.14;
      ctx.fillStyle = Math.random() > 0.5 ? '#3d2a17' : '#a07a4c';
      ctx.fillRect(Math.random() * S, Math.random() * S, 10 + Math.random() * 60, 1 + Math.random() * 3);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(30,20,10,0.5)'; ctx.lineWidth = 2;
    ctx.strokeRect(3, 3, S - 6, S - 6);
    var t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }

  function metalTexture(base) {
    var S = 256;
    var c = document.createElement('canvas'); c.width = c.height = S;
    var ctx = c.getContext('2d');
    ctx.fillStyle = base; ctx.fillRect(0, 0, S, S);
    for (var i = 0; i < 240; i++) {
      ctx.globalAlpha = 0.05 + Math.random() * 0.16;
      ctx.fillStyle = Math.random() > 0.5 ? '#1b0f0a' : '#c8a07a';
      ctx.fillRect(Math.random() * S, Math.random() * S, 2 + Math.random() * 26, 2 + Math.random() * 10);
    }
    ctx.globalAlpha = 1;
    var t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }

  var Props = {
    list: [],
    group: null,
    world: null,
    game: null,
    quality: 'high',
    materials: {},

    build: function (scene, world, game, quality) {
      var self = this;
      this.list.length = 0;
      this.world = world;
      this.game = game;
      this.quality = quality || 'high';
      this.group = new THREE.Group();
      scene.add(this.group);

      var woodMap = woodTexture();
      var barrelMap = metalTexture('#8a2b1d');
      this.materials = {
        wood: new THREE.MeshStandardMaterial({ map: woodMap, roughness: 0.88, metalness: 0.04, color: 0xc8b096 }),
        barrel: new THREE.MeshStandardMaterial({ map: barrelMap, roughness: 0.55, metalness: 0.55, color: 0xd8b0a0 }),
        concrete: new THREE.MeshStandardMaterial({ color: 0x79746c, roughness: 0.94, metalness: 0.02 }),
        sandbag: new THREE.MeshStandardMaterial({ color: 0x6d6550, roughness: 0.98, metalness: 0.0 }),
        metal: new THREE.MeshStandardMaterial({ color: 0x4a5b50, roughness: 0.6, metalness: 0.35 }),
        iron: new THREE.MeshStandardMaterial({ color: 0x43464a, roughness: 0.55, metalness: 0.4 })
      };

      // positions laid along the street as fighting cover
      var layout = [
        // crates
        { t: 'crate', x: -4.2, z: -6, ry: 0.2 },
        { t: 'crate', x: -3.0, z: -6.6, ry: -0.5 },
        { t: 'crate', x: 5.6, z: 8.5, ry: 0.6 },
        { t: 'crate', x: 6.3, z: 9.2, ry: 0.1 },
        { t: 'crate', x: -6.4, z: 16, ry: -0.8 },
        { t: 'crate', x: 8.2, z: -26, ry: 0.4 },
        { t: 'crate', x: -8.4, z: -40, ry: 0.9 },
        { t: 'crate', x: 2.6, z: 34, ry: 0.3 },
        { t: 'crate', x: 3.4, z: 34.5, ry: -0.2 },
        { t: 'crate', x: -2.8, z: 46, ry: 0.7 },
        // drums (explosive)
        { t: 'barrel', x: -6.8, z: -20, ry: 0 },
        { t: 'barrel', x: -6.0, z: -20.9, ry: 0 },
        { t: 'barrel', x: 5.4, z: -12, ry: 0 },
        { t: 'barrel', x: 7.6, z: 30, ry: 0 },
        { t: 'barrel', x: 6.9, z: 30.8, ry: 0 },
        { t: 'barrel', x: -9.2, z: 40, ry: 0 },
        { t: 'barrel', x: 9.8, z: -52, ry: 0 },
        // jersey barriers
        { t: 'barrier', x: -6.0, z: 2, ry: 0 },
        { t: 'barrier', x: 6.2, z: -4, ry: 0.05 },
        { t: 'barrier', x: -4.4, z: 24, ry: 1.57 },
        { t: 'barrier', x: 4.8, z: 42, ry: 0 },
        { t: 'barrier', x: -7.0, z: -34, ry: 0.02 },
        { t: 'barrier', x: 8.0, z: 16, ry: 1.57 },
        // sandbags
        { t: 'sandbag', x: -3.6, z: 12, ry: 0.1 },
        { t: 'sandbag', x: 3.2, z: -34, ry: -0.1 },
        { t: 'sandbag', x: -8.0, z: 8, ry: 1.5 },
        // dumpsters
        { t: 'dumpster', x: 9.4, z: -8, ry: 0.1 },
        { t: 'dumpster', x: -9.6, z: -46, ry: -0.2 },
        // fences
        { t: 'fence', x: 0.6, z: -46, ry: 0.0 },
        { t: 'fence', x: -2.4, z: 56, ry: 0.1 }
      ];

      layout.forEach(function (item) {
        self.spawn(item);
      });
      return this;
    },

    spawn: function (item) {
      var group = new THREE.Group();
      var prop = { type: item.t, hp: 1, maxHp: 1, alive: true, group: group, radius: 1, explosive: false, collider: null, flash: 0 };
      var self = this;
      var m = this.materials;

      function add(mesh, x, y, z) {
        mesh.position.set(x || 0, y || 0, z || 0);
        mesh.castShadow = true; mesh.receiveShadow = true;
        group.add(mesh);
        return mesh;
      }

      if (item.t === 'crate') {
        prop.hp = prop.maxHp = 60; prop.radius = 0.95; prop.debrisColor = 0x8a6a45; prop.debrisCount = 12;
        var box = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.3, 1.3), m.wood);
        add(box, 0, 0.66, 0);
        var frameMat = m.wood;
        [[0, 0.06, 0], [0, 1.26, 0]].forEach(function (p) {
          var plank = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.1, 1.36), frameMat);
          add(plank, p[0], p[1], p[2]);
        });
        prop.size = { x: 1.3, y: 1.3, z: 1.3 };
        prop.centerY = 0.66;
      } else if (item.t === 'barrel') {
        prop.hp = prop.maxHp = 100; prop.radius = 0.75; prop.explosive = true;
        prop.debrisColor = 0x7a2a1c; prop.debrisCount = 16;
        var drum = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.35, 14), m.barrel);
        add(drum, 0, 0.68, 0);
        [0.28, 0.68, 1.08].forEach(function (y) {
          var ring = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.045, 6, 16), m.iron);
          ring.rotation.x = Math.PI / 2;
          add(ring, 0, y, 0);
        });
        var cap = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.08, 14), m.iron);
        add(cap, 0, 1.36, 0);
        prop.size = { x: 1.1, y: 1.4, z: 1.1 };
        prop.centerY = 0.7;
      } else if (item.t === 'barrier') {
        prop.hp = prop.maxHp = 250; prop.radius = 1.4;
        prop.debrisColor = 0x8d8880; prop.debrisCount = 18;
        var base = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.5, 0.9), m.concrete);
        add(base, 0, 0.25, 0);
        var top = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.62, 0.5), m.concrete);
        add(top, 0, 0.81, 0);
        var stripe = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.16, 0.52), new THREE.MeshStandardMaterial({ color: 0x8a5a30, roughness: 0.85 }));
        add(stripe, 0, 0.84, 0);
        prop.size = { x: 2.4, y: 1.1, z: 0.9 };
        prop.centerY = 0.55;
      } else if (item.t === 'sandbag') {
        prop.hp = prop.maxHp = 180; prop.radius = 1.3;
        prop.debrisColor = 0x6d6550; prop.debrisCount = 14;
        for (var r = 0; r < 3; r++) {
          for (var c = 0; c < 3 - (r % 2); c++) {
            var bag = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.32, 0.62), m.sandbag);
            bag.rotation.y = (Math.random() - 0.5) * 0.25;
            add(bag, -0.72 + c * 0.74 + (r % 2) * 0.36, 0.18 + r * 0.31, 0);
          }
        }
        prop.size = { x: 2.2, y: 0.95, z: 0.7 };
        prop.centerY = 0.48;
      } else if (item.t === 'dumpster') {
        prop.hp = prop.maxHp = 400; prop.radius = 1.7;
        prop.debrisColor = 0x35433c; prop.debrisCount = 22;
        var dbody = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.5, 1.6), m.metal);
        add(dbody, 0, 0.85, 0);
        var lid = new THREE.Mesh(new THREE.BoxGeometry(2.66, 0.12, 1.66), m.iron);
        lid.rotation.x = -0.08;
        add(lid, 0, 1.64, 0);
        prop.size = { x: 2.6, y: 1.7, z: 1.6 };
        prop.centerY = 0.85;
      } else if (item.t === 'fence') {
        prop.hp = prop.maxHp = 80; prop.radius = 1.5;
        prop.debrisColor = 0x7a6244; prop.debrisCount = 12;
        for (var s = 0; s < 5; s++) {
          var slat = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.5, 0.1), m.wood);
          slat.rotation.z = (Math.random() - 0.5) * 0.06;
          add(slat, -1.2 + s * 0.6, 0.75, 0);
        }
        var rail = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.16, 0.14), m.wood);
        add(rail, 0, 1.2, 0);
        var rail2 = rail.clone(); rail2.position.y = 0.45;
        group.add(rail2);
        prop.size = { x: 3.0, y: 1.5, z: 0.2 };
        prop.centerY = 0.75;
      }

      group.position.set(item.x, 0, item.z);
      group.rotation.y = item.ry || 0;
      this.group.add(group);
      prop.group = group;
      prop.basePos = new V3(item.x, 0, item.z);
      prop.collider = {
        min: { x: item.x - prop.size.x / 2, y: 0, z: item.z - prop.size.z / 2 },
        max: { x: item.x + prop.size.x / 2, y: prop.size.y, z: item.z + prop.size.z / 2 },
        solid: true
      };
      // a rotated prop keeps an axis-aligned approximation
      var swap = Math.abs(Math.sin(item.ry || 0)) > 0.7;
      if (swap) {
        var hx = prop.collider.max.x - prop.collider.min.x;
        var hz = prop.collider.max.z - prop.collider.min.z;
        prop.collider.min.x = item.x - hz / 2; prop.collider.max.x = item.x + hz / 2;
        prop.collider.min.z = item.z - hx / 2; prop.collider.max.z = item.z + hx / 2;
      }
      prop.aabb = new THREE.Box3(new V3(prop.collider.min.x, 0, prop.collider.min.z), new V3(prop.collider.max.x, prop.size.y, prop.collider.max.z));
      this.world.colliders.push(prop.collider);
      this.list.push(prop);
      return prop;
    },

    hit: function (prop, damage, point, source) {
      if (!prop || !prop.alive) return false;
      prop.hp -= damage;
      prop.flash = 0.12;
      var mats = [];
      prop.group.traverse(function (o) { if (o.material && o.material.emissive) mats.push(o.material); });
      for (var i = 0; i < mats.length; i++) {
        if (!mats[i].userData.origEmissive) mats[i].userData.origEmissive = mats[i].emissive.clone();
        mats[i].emissive.setHex(0xff8844);
        mats[i].emissiveIntensity = 0.55;
      }
      prop._flashMats = mats;
      FX.dustPuff(point || prop.basePos, 4);
      if (prop.hp <= 0) {
        this.destroy(prop, point, source);
        return true;
      }
      return false;
    },

    destroy: function (prop, point, source) {
      prop.alive = false;
      prop.group.visible = false;
      prop.collider.solid = false;
      var pos = new V3(prop.basePos.x, prop.centerY, prop.basePos.z);
      var opts = {
        count: prop.debrisCount || 14,
        power: prop.explosive ? 8 : 5,
        sizeMin: 0.13,
        sizeMax: prop.type === 'dumpster' ? 0.6 : 0.4,
        color: prop.debrisColor || 0x6a6259,
        up: 0.6
      };
      FX.debrisBurst(pos, opts.count, opts);
      FX.dustPuff(pos, prop.type === 'dumpster' ? 14 : 8);
      FX.smoke(pos, 4, 1.2, true);
      Sound.impact(0);

      if (prop.explosive && this.game) {
        this.game.explode(pos, 5.0, 95, 'barrel');
      }
      if (this.game) this.game.onPropDestroyed(prop, source);
    },

    /* nearest destructible along a ray */
    raycast: function (ray, maxDist) {
      var best = null, bestT = maxDist || 200;
      var hitPoint = new V3();
      for (var i = 0; i < this.list.length; i++) {
        var p = this.list[i];
        if (!p.alive) continue;
        var hit = ray.intersectBox(p.aabb, hitPoint);
        if (hit) {
          var t = hit.distanceTo(ray.origin);
          if (t < bestT) { bestT = t; best = { prop: p, point: hit.clone(), distance: t }; }
        }
      }
      return best;
    },

    update: function (dt) {
      for (var i = 0; i < this.list.length; i++) {
        var p = this.list[i];
        if (!p.alive || !p._flashMats) continue;
        p.flash -= dt;
        if (p.flash <= 0) {
          for (var j = 0; j < p._flashMats.length; j++) {
            var mat = p._flashMats[j];
            if (mat.userData.origEmissive) mat.emissive.copy(mat.userData.origEmissive);
            mat.emissiveIntensity = 1;
          }
          p._flashMats = null;
        }
      }
    },

    reset: function () {
      for (var i = 0; i < this.list.length; i++) {
        var p = this.list[i];
        p.alive = true;
        p.hp = p.maxHp;
        p.group.visible = true;
        p.collider.solid = true;
      }
    }
  };

  window.Props = Props;
})(window);
