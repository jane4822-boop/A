/* VELOCE GT — HUD, speedometer, nitro gauge, minimap, menus */
(function () {
  const VG = window.VG;
  const $ = (id) => document.getElementById(id);

  const HUD = {
    el: {},
    minimapBase: null,
    lastToast: 0,

    init() {
      const ids = ['hud', 'touch', 'posNum', 'posTot', 'lapNum', 'lapTot', 'raceTime', 'bestLap',
        'hudCredits', 'hudTakedowns', 'nitroFill', 'nitroStage', 'nitroPerfect', 'nitroHint',
        'speedVal', 'gearVal', 'needle', 'dialArc', 'rpmFill', 'toast', 'combo', 'minimap',
        'screen-title', 'screen-garage', 'screen-result', 'screen-pause', 'loading', 'rotate',
        'garageCredits', 'garageTakedowns', 'carName', 'carTag', 'carDesc', 'carStats',
        'tuneEngine', 'tuneTires', 'tuneNitro', 'carBuy', 'carOwned', 'trackList', 'startRace',
        'carPrev', 'carNext', 'resTitle', 'resPos', 'resGrid', 'dialTicks', 'speedoDigital',
        'itemSlot', 'itemIcon', 'itemName', 'driftPips', 'driftFill', 'btnItem'];
      ids.forEach((i) => { this.el[i] = $(i); });
      this.buildDial();
      this.el['loading'].style.opacity = '0';
      setTimeout(() => this.el['loading'].classList.add('hidden'), 500);
    },

    buildDial() {
      const g = this.el.dialTicks;
      const cx = 110, cy = 110;
      let html = '';
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        const a = (-225 + t * 270) * Math.PI / 180;
        const r1 = i % 5 === 0 ? 78 : 86;
        const r2 = 93;
        const x1 = cx + Math.cos(a) * r1, y1 = cy + Math.sin(a) * r1;
        const x2 = cx + Math.cos(a) * r2, y2 = cy + Math.sin(a) * r2;
        html += `<line class="tick ${i % 5 === 0 ? 'major' : ''}" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" />`;
      }
      // speed numbers
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        const a = (-225 + t * 270) * Math.PI / 180;
        const x = cx + Math.cos(a) * 64, y = cy + Math.sin(a) * 64 + 4;
        html += `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" fill="rgba(200,235,255,.7)" font-size="10" text-anchor="middle" font-family="system-ui">${i * 50}</text>`;
      }
      g.innerHTML = html;
    },

    show(screen) {
      const screens = ['screen-title', 'screen-garage', 'screen-result', 'screen-pause'];
      screens.forEach((s) => this.el[s].classList.toggle('hidden', s !== screen));
      this.el.hud.classList.toggle('hidden', screen !== null && screen !== 'hud');
    },

    setPlay(on) {
      this.el.hud.classList.toggle('hidden', !on);
      ['screen-title', 'screen-garage', 'screen-result', 'screen-pause'].forEach((s) => this.el[s].classList.add('hidden'));
    },

    /* state: {speed, kmh, maxSpeed, rpm, gear, pos, total, lap, laps, time, best, credits, takedowns, nitro, nitroStage, perfectZone, drifting} */
    update(s) {
      if (!s) return;
      const el = this.el;
      el.posNum.textContent = s.pos;
      el.posTot.textContent = s.total;
      el.lapNum.textContent = Math.min(s.lap, s.laps);
      el.lapTot.textContent = s.laps;
      el.raceTime.textContent = VG.fmtTime(s.time);
      el.bestLap.textContent = 'BEST ' + (s.best ? VG.fmtTime(s.best) : '—');
      el.hudCredits.textContent = VG.fmtNum(s.credits);
      el.hudTakedowns.textContent = s.takedowns;

      const kmh = Math.max(0, Math.round(s.kmh));
      el.speedVal.textContent = kmh;
      const frac = VG.clamp(s.kmh / (s.maxKmh || 360), 0, 1);
      el.needle.style.transform = `rotate(${(-135 + frac * 270).toFixed(1)}deg)`;
      const circ = 2 * Math.PI * 98;
      el.dialArc.style.strokeDashoffset = (circ * (1 - frac * 0.75)).toFixed(1);

      el.rpmFill.style.width = (VG.clamp(s.rpm, 0, 1) * 100).toFixed(1) + '%';
      el.gearVal.textContent = s.gear;

      const n = VG.clamp(s.nitro / 100, 0, 1);
      el.nitroFill.style.width = (n * 100).toFixed(1) + '%';
      el.nitroFill.classList.toggle('perfect', !!s.perfect);
      el.nitroStage.textContent = s.boostActive ? (s.perfect ? 'PERFECT!' : 'STAGE II') : 'STAGE I';
      el.nitroStage.style.color = s.perfect ? '#ff8ce8' : (s.boostActive ? '#9ef4ff' : '#7f93b0');
      if (s.perfectZone !== undefined) {
        el.nitroPerfect.style.left = (s.perfectZone[0] * 100) + '%';
        el.nitroPerfect.style.width = ((s.perfectZone[1] - s.perfectZone[0]) * 100) + '%';
      }
      if (s.heldNitro !== undefined) {
        el.nitroHint.textContent = s.heldNitro ? 'HOLD… RELEASE IN THE BAND' : 'SPACE / NITRO 버튼';
        el.nitroHint.style.color = s.heldNitro ? '#ffd34d' : '#6d88a4';
      }

      /* item slot + roulette */
      if (el.itemIcon) {
        const DEFS = VG.ITEMS.DEFS;
        if (s.itemPending) {
          const keys = Object.keys(DEFS);
          const idx = Math.floor(performance.now() / 55) % keys.length;
          el.itemIcon.textContent = DEFS[keys[idx]].icon;
          el.itemName.textContent = 'ROLLING…';
          el.itemSlot.classList.add('rolling');
          el.itemSlot.style.setProperty('--item-col', DEFS[keys[idx]].color);
        } else if (s.item) {
          const d = DEFS[s.item];
          el.itemIcon.textContent = d.icon;
          el.itemName.textContent = d.ko + ' · F';
          el.itemSlot.classList.remove('rolling');
          el.itemSlot.style.setProperty('--item-col', d.color);
          el.itemSlot.classList.toggle('ready', true);
        } else {
          el.itemIcon.textContent = '—';
          el.itemName.textContent = 'NO ITEM';
          el.itemSlot.classList.remove('rolling');
          el.itemSlot.classList.toggle('ready', false);
          el.itemSlot.style.setProperty('--item-col', '#5f7c95');
        }
        el.itemSlot.classList.toggle('shield', (s.shieldT || 0) > 0);
      }

      /* drift mini-turbo stage */
      if (el.driftPips) {
        const st = s.driftStage || 0;
        const pips = el.driftPips.children;
        for (let i = 0; i < pips.length; i++) {
          pips[i].className = i < st ? ('on s' + (i + 1)) : '';
        }
        const ch = VG.clamp((s.driftCharge || 0) / 1.85, 0, 1);
        el.driftFill.style.width = (ch * 100).toFixed(0) + '%';
        el.driftFill.className = st >= 3 ? 's3' : st === 2 ? 's2' : st === 1 ? 's1' : '';
      }
    },

    toast(text, color) {
      const t = this.el.toast;
      t.textContent = text;
      t.style.color = color || '#fff';
      t.classList.remove('show');
      void t.offsetWidth;
      t.classList.add('show');
    },

    combo(text) {
      this.el.combo.textContent = text || '';
      this.el.combo.style.opacity = text ? 1 : 0;
    },

    setTouch(on) {
      this.el.touch.classList.toggle('hidden', !on);
    },

    /* ---------- minimap ---------- */
    prepareMinimap(track, opts) {
      const size = 150;
      const c = document.createElement('canvas');
      c.width = size; c.height = size;
      const g = c.getContext('2d');
      const samples = track.samples;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const s of samples) {
        minX = Math.min(minX, s.p.x); maxX = Math.max(maxX, s.p.x);
        minZ = Math.min(minZ, s.p.z); maxZ = Math.max(maxZ, s.p.z);
      }
      const pad = 14;
      const sc = Math.min((size - pad * 2) / (maxX - minX), (size - pad * 2) / (maxZ - minZ));
      const ox = pad - minX * sc, oz = pad - minZ * sc;
      this.minimapBase = c;
      this.mm = { sc, ox, oz, size, samples, minX, maxX, minZ, maxZ };
      g.clearRect(0, 0, size, size);
      // track glow
      g.strokeStyle = 'rgba(60,200,255,.18)';
      g.lineWidth = 9; g.lineJoin = 'round';
      g.beginPath();
      samples.forEach((s, i) => {
        const x = s.p.x * sc + ox, y = s.p.z * sc + oz;
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      });
      g.closePath(); g.stroke();
      g.strokeStyle = 'rgba(180,240,255,.85)';
      g.lineWidth = 3;
      g.stroke();
      // start line
      const s0 = samples[0];
      g.fillStyle = '#ffd34d';
      g.beginPath();
      g.arc(s0.p.x * sc + ox, s0.p.z * sc + oz, 3.2, 0, 6.3);
      g.fill();
    },

    drawMinimap(player, rivals) {
      const cv = this.el.minimap;
      if (!cv || !this.minimapBase) return;
      const g = cv.getContext('2d');
      const { size, sc, ox, oz } = this.mm;
      g.clearRect(0, 0, size, size);
      g.drawImage(this.minimapBase, 0, 0);
      if (rivals) {
        for (const r of rivals) {
          if (!r.alive && !r.respawnIn) continue;
          g.fillStyle = r.alive ? 'rgba(255,90,140,.9)' : 'rgba(255,90,140,.25)';
          g.beginPath();
          g.arc(r.pos.x * sc + ox, r.pos.z * sc + oz, 2.4, 0, 6.3);
          g.fill();
        }
      }
      if (player) {
        g.save();
        g.translate(player.x * sc + ox, player.z * sc + oz);
        g.rotate(player.yaw || 0);
        g.fillStyle = '#5ef0ff';
        g.shadowColor = '#5ef0ff'; g.shadowBlur = 8;
        g.beginPath();
        g.moveTo(0, -5); g.lineTo(3.4, 4); g.lineTo(-3.4, 4);
        g.closePath(); g.fill();
        g.restore();
      }
    },

    /* ---------- garage ---------- */
    renderGarage(state) {
      const el = this.el;
      el.garageCredits.textContent = VG.fmtNum(state.credits);
      el.garageTakedowns.textContent = state.takedowns;
      const car = state.car;
      el.carName.textContent = car.name;
      el.carTag.textContent = car.tag;
      el.carDesc.textContent = car.desc;
      const keys = [['TOP', 'top'], ['ACCEL', 'accel'], ['GRIP', 'accel'], ['NITRO', 'nitro']];
      const labels = [['TOP SPEED', 'top'], ['ACCEL', 'accel'], ['GRIP', 'grip'], ['NITRO', 'nitro']];
      el.carStats.innerHTML = labels.map(([label, k]) => {
        const v = car.stats[k] * 100;
        return `<div class="stat"><span>${label}</span><div class="stat-bar"><i style="width:${v.toFixed(0)}%"></i></div></div>`;
      }).join('');

      const owned = state.owned.includes(car.id);
      el.carBuy.classList.toggle('hidden', owned);
      el.carOwned.classList.toggle('hidden', !owned);
      if (!owned) {
        el.carBuy.textContent = `${VG.fmtNum(car.price)} CR 구매`;
        el.carBuy.disabled = state.credits < car.price;
      }

      const tunes = state.tuning[car.id] || { engine: 0, tires: 0, nitro: 0 };
      const pips = (n, max) => {
        let s = '';
        for (let i = 0; i < max; i++) s += `<i class="${i < n ? 'on' : ''}"></i>`;
        return s;
      };
      el.tuneEngine.innerHTML = pips(tunes.engine, 5);
      el.tuneTires.innerHTML = pips(tunes.tires, 5);
      el.tuneNitro.innerHTML = pips(tunes.nitro, 5);
      document.querySelectorAll('.tune-btn').forEach((b) => {
        const k = b.dataset.k;
        const lvl = tunes[k] || 0;
        b.textContent = lvl >= 5 ? '✓' : '+';
        b.disabled = lvl >= 5 || !owned;
      });

      el.trackList.innerHTML = state.tracks.map((t) => {
        const best = state.bestLap[t.id];
        return `<div class="track-card ${t.id === state.trackId ? 'active' : ''}" data-id="${t.id}">
          ${best ? `<span class="tc-best">${VG.fmtTime(best)}</span>` : ''}
          <div class="tc-name">${t.name}</div><div class="tc-sub">${t.sub} · ${t.laps} LAPS</div></div>`;
      }).join('');
      document.querySelectorAll('.track-card').forEach((c) => {
        c.onclick = () => state.onTrack(c.dataset.id);
      });
      document.querySelectorAll('.lap-opt').forEach((b) => {
        b.classList.toggle('active', parseInt(b.dataset.laps, 10) === state.laps);
        b.onclick = () => state.onLaps(parseInt(b.dataset.laps, 10));
      });
    },

    renderResult(r) {
      const el = this.el;
      el.resTitle.textContent = r.title || 'FINISH';
      el.resPos.textContent = r.posText;
      const rows = [
        ['TOTAL TIME', VG.fmtTime(r.time)],
        ['BEST LAP', r.best ? VG.fmtTime(r.best) : '—'],
        ['TAKEDOWNS', r.takedowns],
        ['TOP SPEED', Math.round(r.topKmh) + ' km/h'],
        ['PERFECT NITRO', r.perfects],
        ['ITEMS USED', r.itemsUsed == null ? 0 : r.itemsUsed],
        ['ITEMS HIT BY', r.itemsTaken == null ? 0 : r.itemsTaken],
        ['CREDITS EARNED', '+' + VG.fmtNum(r.credits)],
        ['TOTAL CREDITS', VG.fmtNum(r.totalCredits)]
      ];
      el.resGrid.innerHTML = rows.map(([k, v]) => `<div>${k}<b>${v}</b></div>`).join('');
    }
  };

  VG.HUD = HUD;
})();
