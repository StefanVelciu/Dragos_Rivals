/**
 * DRAGOS RIVALS — Renderer Grafic Canvas 2D (Stil Roblox Rivals + Moorhuhn)
 * Randează arenele panoramice pe 3 straturi parallax, țintele blocky,
 * viewmodel-urile armelor, luneta Sniper 2.2x, particule și feedback vizual.
 */

import { DEPTH_PLANES, GAME_CONSTANTS, WEAPONS } from './config.js';

export class GameRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.viewW = 1280;
    this.viewH = GAME_CONSTANTS.VIRTUAL_HEIGHT;
    this.scale = 1;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.muzzleScreenPos = { x: 960, y: 540 };
  }

  /** Redimensionează canvas-ul responsive, cu plafonare DPR optimizată pe Android/mobil */
  resize(maxDpr = 2) {
    this.dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    const vv = window.visualViewport;
    const w = vv ? vv.width : window.innerWidth;
    const h = vv ? vv.height : window.innerHeight;
    this.canvas.width = Math.max(1, Math.floor(w * this.dpr));
    this.canvas.height = Math.max(1, Math.floor(h * this.dpr));
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;

    this.viewH = GAME_CONSTANTS.VIRTUAL_HEIGHT;
    this.scale = h / this.viewH;
    this.viewW = w / this.scale;
    return { viewW: this.viewW, viewH: this.viewH, scale: this.scale };
  }

  /** Transformă coordonatele client (mouse) în coordonate virtuale ale viewport-ului */
  clientToVirtual(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left) / this.scale,
      y: (clientY - rect.top) / this.scale,
    };
  }

  /** Calculează lățimea unui plan parallax astfel încât să umple exact pan-ul camerei */
  getPlaneWidth(parallax, viewW = this.viewW) {
    const maxCamX = viewW * (GAME_CONSTANTS.ARENA_WIDTH_MULTIPLIER - 1);
    return viewW + maxCamX * parallax;
  }

  /** Proiectează o coordonată worldX de pe un plan parallax în screenX virtual */
  worldToScreenX(wx, parallax, camX) {
    return wx - camX * parallax;
  }

  /**
   * Randare completă a unui frame
   */
  render(state) {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr * this.scale, this.dpr * this.scale);

    // Screen shake subtil (mai pronunțat la Sniper)
    const shakeX = state.shakeOffsetX || 0;
    const shakeY = state.shakeOffsetY || 0;

    // 1. Randăm lumea normală (sau ușor întunecată când suntem în Scope)
    ctx.save();
    ctx.translate(shakeX, shakeY);
    this._renderWorld(ctx, state, false);
    ctx.restore();

    const isActivePlay =
      state.mode === 'playing' || state.mode === 'training' || state.mode === 'tutorial';

    // 2. Dacă suntem în modul Țintă / Optic (ADS) pentru ORICE armă, randăm optica corespunzătoare
    if (state.isScoped && isActivePlay) {
      this._renderWeaponOptic(ctx, state, shakeX, shakeY);
    }

    // 3. Viewmodel armă în colțul dreapta-jos (ascuns când privim prin optică/lunetă)
    if (isActivePlay && !state.isScoped) {
      this._renderWeaponViewmodel(ctx, state);
    }

    // 4. Indicatori de margine pentru Golden Target și avioane/elicoptere militare off-screen
    if (isActivePlay) {
      this._renderOffscreenIndicators(ctx, state);
    }

    // 5. Confetti pentru ecranul de Victorie
    if (state.victoryConfetti && state.victoryConfetti.length > 0) {
      this._renderVictoryConfetti(ctx, state.victoryConfetti);
    }

    // 6. Crosshair, Hitmarker și Bară Circulară de Reîncărcare lângă cursor
    if (isActivePlay) {
      this._renderCursorUI(ctx, state);
    }

    ctx.restore();
  }

  /** Randează scena completă (cer, cele 3 straturi parallax, ținte, particule, pop-up-uri) */
  _renderWorld(ctx, state, inScope) {
    const level = state.currentLevel;
    const theme = level.theme;
    const camX = state.camX;
    const t = state.elapsed;

    // --- CER & ELEMENTE ATMOSFERICE ---
    this._drawSky(ctx, theme, camX, t);

    // --- STRATUL 1: FUNDAL ÎNDEPĂRTAT (clădiri blocky + roboței la ferestre) ---
    this._drawFarSkyline(ctx, state, theme, camX, t);

    // Ținte Pop-up pe planul îndepărtat (înapoia parapetului far)
    this._drawTargetsForPass(ctx, state, 'far', 'popup', t);
    // Parapet / obstacole plan îndepărtat
    this._drawCoverLayer(ctx, state.coverSlots.far, DEPTH_PLANES.far, theme, camX, 'far');
    // Ținte zburătoare pe planul îndepărtat (Drone / Micro Orb / UAV / F-16 / Golden)
    this._drawTargetsForPass(ctx, state, 'far', 'moving', t);

    // --- STRATUL 2: PLAN MEDIU (podea poligon, obstacole, cutii, rampe Rivals) ---
    this._drawMidFloor(ctx, theme, camX);

    // Ținte Pop-up pe planul mediu (ies din spatele obstacolelor medii)
    this._drawTargetsForPass(ctx, state, 'mid', 'popup', t);
    // Obstacole plan mediu (cutii, containere, ziduri Rivals)
    this._drawCoverLayer(ctx, state.coverSlots.mid, DEPTH_PLANES.mid, theme, camX, 'mid');
    // Ținte mobile pe planul mediu (Patrol, Mini-Tanc, Mini-Boss, Hover Drones, Elicoptere, Shield)
    this._drawTargetsForPass(ctx, state, 'mid', 'moving', t);

    // --- STRATUL 3: PRIM-PLAN (bariere aproape + balustrada poligonului) ---
    this._drawTargetsForPass(ctx, state, 'near', 'popup', t);
    this._drawCoverLayer(ctx, state.coverSlots.near, DEPTH_PLANES.near, theme, camX, 'near');
    this._drawForegroundRailing(ctx, theme, camX, t);

    // --- RACHETE GHIDATE, LOCK-ON & UNDE DE ȘOC ---
    this._drawLockOnBracket(ctx, state, t);
    this._drawRockets(ctx, state.rockets, camX, t);
    this._drawShockwaves(ctx, state.shockwaves, camX);

    // --- EFECTE DE IMPACT (Particule blocky & Pop-up-uri flotante de scor) ---
    this._drawParticles(ctx, state.particles, camX);
    this._drawPopups(ctx, state.popups, camX, inScope);

    // Flash scurt de impact penalizare (roșu subtil pe margini)
    if (state.penaltyFlash > 0 && !inScope) {
      ctx.fillStyle = `rgba(255, 59, 92, ${state.penaltyFlash * 0.24})`;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }
  }

  /** Cer tematic, soare/lună, nori blocky sau stele/reflectoare */
  _drawSky(ctx, theme, camX, t) {
    const grad = ctx.createLinearGradient(0, 0, 0, this.viewH * 0.72);
    grad.addColorStop(0, theme.skyTop);
    grad.addColorStop(0.55, theme.skyMid);
    grad.addColorStop(1, theme.skyBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Soare / Lună / Emblemă luminoasă cu parallax foarte lent
    const sunX = this.viewW * 0.74 - camX * 0.14;
    const sunY = theme.style === 'rooftops' ? 235 : 135;

    const glow = ctx.createRadialGradient(sunX, sunY, 15, sunX, sunY, 170);
    glow.addColorStop(0, theme.sunGlow);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 180, sunY - 180, 360, 360);

    // Soare/lună pătrățos stilizat (Roblox vibe)
    ctx.save();
    ctx.fillStyle = theme.sunColor;
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 3;
    const sSize = theme.style === 'rooftops' ? 76 : 56;
    ctx.fillRect(sunX - sSize / 2, sunY - sSize / 2, sSize, sSize);
    ctx.strokeRect(sunX - sSize / 2, sunY - sSize / 2, sSize, sSize);
    ctx.restore();

    // Reflectoare esports animate pe nivelul 5 (Championship) și 10 (Apex Grand Finals)
    if (theme.style === 'championship' || theme.style === 'apex') {
      ctx.save();
      const beamCount = theme.style === 'apex' ? 6 : 5;
      for (let i = 0; i < beamCount; i++) {
        const baseX = (i * 380 + 160) - camX * 0.3;
        const angle = Math.sin(t * (theme.style === 'apex' ? 1.15 : 0.9) + i * 1.3) * 0.34;
        ctx.save();
        ctx.translate(baseX, 0);
        ctx.rotate(angle);
        const beamGrad = ctx.createLinearGradient(0, 0, 0, 520);
        if (theme.style === 'apex') {
          beamGrad.addColorStop(0, i % 2 === 0 ? 'rgba(255, 215, 0, 0.25)' : 'rgba(0, 210, 255, 0.22)');
        } else {
          beamGrad.addColorStop(0, i % 2 === 0 ? 'rgba(0, 210, 255, 0.22)' : 'rgba(255, 159, 28, 0.20)');
        }
        beamGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(-18, 0);
        ctx.lineTo(18, 0);
        ctx.lineTo(115, 520);
        ctx.lineTo(-115, 520);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    // Lasere roșii scanante pe Shadow Syndicate (Nivel 9)
    if (theme.style === 'syndicate') {
      ctx.save();
      for (let i = 0; i < 4; i++) {
        const lx = (i * 520 + 220) - camX * 0.28;
        const angle = Math.sin(t * 1.3 + i * 1.7) * 0.42;
        ctx.save();
        ctx.translate(lx, 0);
        ctx.rotate(angle);
        ctx.strokeStyle = 'rgba(255, 59, 92, 0.45)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, 500);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    // Scântei vulcanice pe Magma Foundry (Nivel 6) sau fulgi pe Glacial Outpost (Nivel 7)
    if (theme.style === 'magma' || theme.style === 'glacial') {
      ctx.fillStyle = theme.style === 'magma' ? 'rgba(251, 146, 60, 0.72)' : 'rgba(236, 254, 255, 0.78)';
      for (let i = 0; i < 34; i++) {
        const driftX = (i * 173 + t * (theme.style === 'magma' ? 18 : -24)) % 2200;
        const sx = ((driftX + 2200) % 2200) - camX * 0.25;
        const rawY = theme.style === 'magma'
          ? 420 - ((i * 61 + t * (35 + (i % 4) * 12)) % 420)
          : (i * 53 + t * (45 + (i % 3) * 16)) % 430;
        if (sx < -10 || sx > this.viewW + 10) continue;
        const sz = theme.style === 'magma' ? 3.5 : 4;
        ctx.fillRect(sx, rawY, sz, sz);
      }
    }

    // Stele geometrice pe nivelele nocturne
    if (theme.style === 'docks' || theme.style === 'championship' || theme.style === 'syndicate' || theme.style === 'apex') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      for (let i = 0; i < 36; i++) {
        const sx = ((i * 197 + 43) % 2400) - camX * 0.12;
        const sy = 24 + ((i * 89) % 210);
        if (sx < -10 || sx > this.viewW + 10) continue;
        const tw = 2 + ((i % 3 === 0) ? Math.sin(t * 3 + i) * 1.2 : 0);
        ctx.fillRect(sx, sy, tw, tw);
      }
    }

    // Nori blocky stil Roblox
    ctx.fillStyle = theme.cloudColor;
    for (let i = 0; i < 9; i++) {
      const drift = (t * (8 + (i % 3) * 4)) % (this.viewW + 1200);
      const cx = ((i * 310 + drift) % (this.viewW + 1200)) - 220 - camX * 0.22;
      const cy = 62 + (i % 4) * 42;
      const cw = 90 + (i % 3) * 38;
      const ch = 22 + (i % 2) * 10;
      ctx.fillRect(cx, cy, cw, ch);
      ctx.fillRect(cx + 18, cy - 12, cw * 0.58, 14);
    }
  }

  /** Stratul 1: Skyline clădiri blocky + Roboței care apar și dispar la ferestre */
  _drawFarSkyline(ctx, state, theme, camX, t) {
    const p = DEPTH_PLANES.skyline.parallax;
    const horizonY = 432;
    const buildings = state.skylineBuildings || [];

    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      const sx = b.wx - camX * p;
      const bw = b.bw;
      const bh = b.bh;
      const by = b.by;
      if (sx + bw < -40 || sx > this.viewW + 40) continue;

      // Corp clădire
      ctx.fillStyle = i % 2 === 0 ? theme.farBg1 : theme.farBg2;
      ctx.fillRect(sx, by, bw, bh + 20);
      ctx.strokeStyle = '#0D111A';
      ctx.lineWidth = 3;
      ctx.strokeRect(sx, by, bw, bh + 20);

      // Detaliu acoperiș + bandă neon
      ctx.fillStyle = theme.farAccent;
      ctx.fillRect(sx + 4, by + 5, bw - 8, 6);

      // Elemente tematice specifice nivelului
      if (theme.style === 'construction' && i % 3 === 1) {
        ctx.strokeStyle = '#FBBF24';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(sx + bw * 0.5, by);
        ctx.lineTo(sx + bw * 0.5, by - 95);
        ctx.lineTo(sx + bw * 0.5 + 110, by - 95);
        ctx.moveTo(sx + bw * 0.5 - 35, by - 95);
        ctx.lineTo(sx + bw * 0.5, by - 95);
        ctx.stroke();
      } else if ((theme.style === 'championship' || theme.style === 'apex') && i % 3 === 0) {
        const ledW = bw - 14;
        const ledH = 34;
        ctx.fillStyle = '#0B1120';
        ctx.fillRect(sx + 7, by + 18, ledW, ledH);
        const ledCol =
          theme.style === 'apex'
            ? i % 2 === 0
              ? '#FFD700'
              : '#00D2FF'
            : i % 2 === 0
            ? '#00D2FF'
            : '#FF9F1C';
        ctx.strokeStyle = ledCol;
        ctx.lineWidth = 2.5;
        ctx.strokeRect(sx + 7, by + 18, ledW, ledH);
        ctx.fillStyle = (Math.floor(t * 2) + i) % 2 === 0 ? ledCol : '#FFFFFF';
        ctx.font = '900 11px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(theme.style === 'apex' ? 'APEX 10' : 'RIVALS', sx + 7 + ledW / 2, by + 39);
      } else if (theme.style === 'citadel' && i % 2 === 0) {
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.moveTo(sx + bw * 0.5, by - 48);
        ctx.lineTo(sx + bw * 0.72, by);
        ctx.lineTo(sx + bw * 0.28, by);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#0D111A';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      } else if (theme.style === 'magma' && i % 2 === 1) {
        ctx.fillStyle = '#F97316';
        ctx.fillRect(sx + 16, by + 18, bw - 32, 10);
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(sx + 24, by + 21, bw - 48, 4);
      }

      // Ferestrele reale ale clădirii (pot găzdui Window Bots!)
      for (const win of b.windows) {
        const wxScreen = win.wx - camX * p;
        const left = wxScreen - win.w / 2;
        const top = win.wy - win.h / 2;

        ctx.fillStyle = win.lit
          ? theme.style === 'training'
            ? 'rgba(224, 242, 254, 0.58)'
            : theme.style === 'rooftops'
            ? 'rgba(255, 159, 28, 0.55)'
            : 'rgba(0, 210, 255, 0.42)'
          : '#0B1120';
        ctx.fillRect(left, top, win.w, win.h);
        ctx.strokeStyle = '#090D16';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(left, top, win.w, win.h);
      }
    }

    // Desenăm roboțeii activi la ferestre chiar în ramele ferestrelor!
    for (const target of state.targets) {
      if (target.typeId !== 'window_bot') continue;
      this._drawWindowBot(ctx, target, camX, t);
    }

    // Bandă de bază a orizontului îndepărtat
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, horizonY - 8, this.viewW, 18);
  }

  /** NOU: Roboțel care apare și dispare la ferestrele clădirilor din fundal (+65 pct) */
  _drawWindowBot(ctx, target, camX, t) {
    const p = DEPTH_PLANES.skyline.parallax;
    const sx = target.wx - camX * p;
    const winW = target.winW || 24;
    const winH = target.winH || 24;
    const winTop = target.winY - winH / 2;
    const winBottom = target.winY + winH / 2;

    if (sx + 40 < 0 || sx - 40 > this.viewW) return;

    ctx.save();
    // Fereastra se aprinde luminos când apare roboțelul
    ctx.fillStyle = '#1E1B4B';
    ctx.fillRect(sx - winW / 2 - 2, winTop - 2, winW + 4, winH + 4);
    ctx.strokeStyle = '#FDE047';
    ctx.lineWidth = 2.4;
    ctx.strokeRect(sx - winW / 2 - 2, winTop - 2, winW + 4, winH + 4);

    // Clip în interiorul și imediat deasupra pervazului ferestrei
    ctx.beginPath();
    ctx.rect(sx - winW / 2 - 6, winTop - 16, winW + 12, winH + 17);
    ctx.clip();

    const rise = target.reveal || 0;
    const botH = 26;
    const botW = 20;
    const botTop = winBottom - botH * rise;

    // Trunchi mic neon
    ctx.fillStyle = '#00D2FF';
    ctx.strokeStyle = '#090D16';
    ctx.lineWidth = 2;
    ctx.fillRect(sx - botW * 0.44, botTop + 13, botW * 0.88, 13);
    ctx.strokeRect(sx - botW * 0.44, botTop + 13, botW * 0.88, 13);

    // Cap blocky cu vizieră galbenă luminoasă
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(sx - botW * 0.5, botTop, botW, 14);
    ctx.strokeRect(sx - botW * 0.5, botTop, botW, 14);

    ctx.fillStyle = '#090D16';
    ctx.fillRect(sx - botW * 0.38, botTop + 4, botW * 0.76, 6);
    ctx.fillStyle = (Math.floor(t * 8) % 2 === 0) ? '#FDE047' : '#FF3B5C';
    ctx.fillRect(sx - botW * 0.28, botTop + 5.5, 4, 3);
    ctx.fillRect(sx + botW * 0.10, botTop + 5.5, 4, 3);

    ctx.restore();

    // Mică sclipire discretă de reperare la fereastră
    if (rise > 0.45) {
      const pulse = 0.65 + 0.35 * Math.sin(t * 10 + target.id);
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.fillStyle = '#FDE047';
      ctx.font = '900 9px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('+65', sx, winTop - 6);
      ctx.restore();
    }
  }

  /** Podeaua arenei între planul îndepărtat și prim-plan */
  _drawMidFloor(ctx, theme, camX) {
    const floorTop = 434;
    const floorGrad = ctx.createLinearGradient(0, floorTop, 0, this.viewH);
    floorGrad.addColorStop(0, theme.midFloor);
    floorGrad.addColorStop(1, '#141926');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, floorTop, this.viewW, this.viewH - floorTop);

    // Linii de perspectivă / dale geometrice tip Roblox Rivals
    const p = DEPTH_PLANES.mid.parallax;
    const spacing = 120;
    const offset = -(camX * p) % spacing;

    ctx.save();
    ctx.strokeStyle = 'rgba(13, 17, 26, 0.28)';
    ctx.lineWidth = 2;
    for (let x = offset - spacing; x < this.viewW + spacing; x += spacing) {
      ctx.beginPath();
      ctx.moveTo(x, floorTop);
      ctx.lineTo(x + (x - this.viewW * 0.5) * 0.35, this.viewH);
      ctx.stroke();
    }

    // Dungi orizontale de delimitare a benzilor de tir
    ctx.fillStyle = theme.midFloorStripe;
    ctx.globalAlpha = 0.45;
    ctx.fillRect(0, 502, this.viewW, 6);
    ctx.fillRect(0, 595, this.viewW, 7);
    ctx.restore();
  }

  /** Obstacole blocky (cutii, containere, ziduri Rivals) de după care apar țintele */
  _drawCoverLayer(ctx, slots, plane, theme, camX, layerName) {
    if (!slots) return;
    const baseColor =
      layerName === 'far'
        ? theme.coverFar
        : layerName === 'mid'
        ? theme.coverMid
        : theme.coverNear;
    const accentColor =
      layerName === 'far'
        ? theme.coverFarAccent
        : layerName === 'mid'
        ? theme.coverMidAccent
        : theme.coverNearAccent;

    for (const slot of slots) {
      const sx = this.worldToScreenX(slot.wx, plane.parallax, camX);
      const halfW = slot.w / 2;
      if (sx + halfW < -40 || sx - halfW > this.viewW + 40) continue;

      const x = sx - halfW;
      const y = slot.topY;
      const w = slot.w;
      const h = slot.h;

      ctx.save();
      // Umbră discretă la bază
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.fillRect(x + 6, y + h - 6, w, 10);

      // Corp principal obstacol
      ctx.fillStyle = baseColor;
      ctx.fillRect(x, y, w, h);

      // Fațetă superioară 2.5D (pentru volum blocky)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.fillRect(x, y, w, 10);

      // Bandă neon orizontală
      ctx.fillStyle = accentColor;
      ctx.fillRect(x + 4, y + 12, w - 8, layerName === 'far' ? 4 : 6);

      // Detalii de tip container / rampă / cutie Rivals
      if (slot.variant === 'crate') {
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x + 12, y + 24);
        ctx.lineTo(x + w - 12, y + h - 10);
        ctx.moveTo(x + w - 12, y + 24);
        ctx.lineTo(x + 12, y + h - 10);
        ctx.stroke();
      } else if (slot.variant === 'ramp') {
        // Dungi diagonale de avertizare esports
        ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
        for (let dx = 10; dx < w - 18; dx += 22) {
          ctx.fillRect(x + dx, y + 24, 10, h - 32);
        }
      } else {
        // Panouri modulare cu șuruburi
        ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
        ctx.fillRect(x + 10, y + 24, w * 0.42, h - 34);
        ctx.fillRect(x + w * 0.52, y + 24, w * 0.38, h - 34);
      }

      // Contur gros negru caracteristic Roblox Rivals
      ctx.strokeStyle = '#0D111A';
      ctx.lineWidth = layerName === 'far' ? 2.5 : 3.5;
      ctx.strokeRect(x, y, w, h);
      ctx.restore();
    }
  }

  /** Balustrada decorativă din prim-planul poligonului (strată parallax 1.12) */
  _drawForegroundRailing(ctx, theme, camX, t) {
    const p = 1.12;
    const railY = this.viewH - 42;

    // Bară orizontală inferioară
    ctx.fillStyle = theme.railColor;
    ctx.fillRect(0, railY, this.viewW, 44);

    // Bandă neon continuă pe marginea superioară a balustradei
    ctx.fillStyle = theme.railNeon;
    ctx.fillRect(0, railY, this.viewW, 4);

    // Stâlpișori verticali cu parallax rapid
    const spacing = 220;
    const offset = -(camX * p) % spacing;
    for (let x = offset - spacing; x < this.viewW + spacing; x += spacing) {
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(x, railY - 12, 18, 56);
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 3;
      ctx.strokeRect(x, railY - 12, 18, 56);

      // LED mic pe stâlp
      ctx.fillStyle = (Math.floor(t * 2) % 2 === 0) ? theme.railNeon : '#FFFFFF';
      ctx.fillRect(x + 5, railY - 6, 8, 4);
    }

    ctx.strokeStyle = '#090D16';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, railY);
    ctx.lineTo(this.viewW, railY);
    ctx.stroke();
  }

  /** Filtrează și desenează țintele pentru un plan și tip de pas (popup vs moving) */
  _drawTargetsForPass(ctx, state, depthName, passType, t) {
    for (const target of state.targets) {
      if (target.depth !== depthName) continue;
      const isPopup = target.behavior === 'popup';
      if (passType === 'popup' && !isPopup) continue;
      if (passType === 'moving' && isPopup) continue;

      const plane = DEPTH_PLANES[target.depth];
      const sx = this.worldToScreenX(target.wx, plane.parallax, state.camX);
      const sy = target.wy;
      const scale = plane.scale;
      const w = target.width * scale;
      const h = target.height * scale;

      if (sx + w < -60 || sx - w > this.viewW + 60) continue;

      ctx.save();
      // Pentru țintele pop-up, decupăm sub marginea obstacolului din fața lor
      if (isPopup && target.coverTopY) {
        ctx.beginPath();
        ctx.rect(0, 0, this.viewW, target.coverTopY + 2);
        ctx.clip();
      }

      if (target.typeId === 'micro_peek') {
        this._drawMicroPeekBot(ctx, target, sx, sy, scale, t);
      } else if (target.typeId === 'micro_orb') {
        this._drawMicroReconOrb(ctx, target, sx, sy, scale, t);
      } else if (target.typeId === 'war_drone') {
        this._drawWarDrone(ctx, target, sx, sy, scale, t);
      } else if (target.typeId === 'helicopter') {
        this._drawHelicopter(ctx, target, sx, sy, scale, t);
      } else if (target.typeId === 'med_heli') {
        this._drawMedicalHelicopter(ctx, target, sx, sy, scale, t);
      } else if (target.typeId === 'fighter_jet') {
        this._drawFighterJet(ctx, target, sx, sy, scale, t);
      } else if (target.typeId === 'mini_tank') {
        this._drawMiniTank(ctx, target, sx, sy, scale, t);
      } else if (target.typeId === 'miniboss') {
        this._drawMiniBoss(ctx, target, sx, sy, scale, t);
      } else if (target.typeId === 'drone') {
        this._drawHoverDrone(ctx, target, sx, sy, scale, t);
      } else if (target.typeId === 'golden') {
        this._drawGoldenDrone(ctx, target, sx, sy, scale, t);
      } else if (target.typeId === 'shield') {
        this._drawShieldBot(ctx, target, sx, sy, scale, t);
      } else if (target.typeId === 'patrol') {
        this._drawPatrolBot(ctx, target, sx, sy, scale, t);
      } else {
        this._drawRivalsDummy(ctx, target, sx, sy, scale, t);
      }

      ctx.restore();
    }
  }

  /** Bară compactă HP deasupra țintelor aeriene blindate (UAV, Elicopter, F-16) */
  _drawAircraftHpBar(ctx, target, w, topY, label) {
    const barW = Math.max(46, w * 0.65);
    const barH = 6;
    const ratio = Math.max(0, target.hp / target.maxHp);

    ctx.fillStyle = 'rgba(9, 13, 22, 0.85)';
    ctx.fillRect(-barW / 2 - 2, topY - 12, barW + 4, barH + 4);
    ctx.fillStyle = ratio > 0.5 ? '#2EE59D' : ratio > 0.25 ? '#FF9F1C' : '#FF3B5C';
    ctx.fillRect(-barW / 2, topY - 10, barW * ratio, barH);

    ctx.fillStyle = '#FFE066';
    ctx.font = '900 10px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, 0, topY - 16);
  }

  /** Țintă Militară Rară (Nivel 4+): Dronă de Război UAV Predator (+130) */
  _drawWarDrone(ctx, target, sx, sy, scale, t) {
    const w = target.width * scale;
    const h = target.height * scale;
    const dir = target.vx >= 0 ? 1 : -1;

    ctx.save();
    ctx.translate(sx, sy);
    this._drawAircraftHpBar(ctx, target, w, -h * 0.55, `UAV +${target.basePoints}`);

    ctx.scale(dir, 1);
    ctx.strokeStyle = '#090D16';
    ctx.lineWidth = Math.max(2, 2.6 * scale);

    // Aripi lungi tactice UAV
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.moveTo(-w * 0.14, -h * 0.12);
    ctx.lineTo(w * 0.16, -h * 0.12);
    ctx.lineTo(-w * 0.06, -h * 0.52);
    ctx.lineTo(-w * 0.22, -h * 0.44);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Coadă în V
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(-w * 0.48, -h * 0.42);
    ctx.lineTo(-w * 0.30, -h * 0.06);
    ctx.lineTo(-w * 0.44, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Fuzelaj principal UAV
    ctx.fillStyle = '#64748B';
    ctx.beginPath();
    ctx.moveTo(-w * 0.46, -h * 0.08);
    ctx.lineTo(w * 0.28, -h * 0.26);
    ctx.lineTo(w * 0.50, h * 0.02);
    ctx.lineTo(w * 0.30, h * 0.22);
    ctx.lineTo(-w * 0.46, h * 0.14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Bandă roșie militară + senzor optic dedesubt
    ctx.fillStyle = '#FF3B5C';
    ctx.fillRect(w * 0.05, -h * 0.10, w * 0.22, h * 0.10);

    // Cameră senzor frontală (zonă critică)
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(w * 0.24, h * 0.24, h * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FF3B5C';
    ctx.beginPath();
    ctx.arc(w * 0.28, h * 0.24, h * 0.08, 0, Math.PI * 2);
    ctx.fill();

    // Elice spate rotativă
    const propH = (12 + Math.sin(t * 48) * 6) * scale;
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(-w * 0.52, -propH / 2, 4 * scale, propH);

    ctx.restore();
  }

  /** Țintă Militară Rară (Nivel 5+): Elicopter Militar de Atac Apache (+180) */
  _drawHelicopter(ctx, target, sx, sy, scale, t) {
    const w = target.width * scale;
    const h = target.height * scale;
    const dir = target.vx >= 0 ? 1 : -1;

    ctx.save();
    ctx.translate(sx, sy);
    this._drawAircraftHpBar(ctx, target, w, -h * 0.58, `CHOPPER +${target.basePoints}`);

    ctx.scale(dir, 1);
    ctx.rotate(0.05); // Ușor înclinat în față în zbor
    ctx.strokeStyle = '#090D16';
    ctx.lineWidth = Math.max(2, 3 * scale);

    // Rotor principal deasupra (blur animat rapid)
    const rotorW = (w * 0.78) * (0.72 + 0.28 * Math.abs(Math.sin(t * 45)));
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(-w * 0.04, -h * 0.50, w * 0.10, h * 0.24);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
    ctx.fillRect(-rotorW / 2, -h * 0.54, rotorW, 5 * scale);
    ctx.strokeRect(-rotorW / 2, -h * 0.54, rotorW, 5 * scale);

    // Coadă lungă militară + rotor coadă
    ctx.fillStyle = '#3F6212';
    ctx.fillRect(-w * 0.54, -h * 0.14, w * 0.42, h * 0.18);
    ctx.strokeRect(-w * 0.54, -h * 0.14, w * 0.42, h * 0.18);

    ctx.fillStyle = '#365314';
    ctx.fillRect(-w * 0.56, -h * 0.32, w * 0.10, h * 0.34);
    ctx.strokeRect(-w * 0.56, -h * 0.32, w * 0.10, h * 0.34);

    // Rotor coadă rotativ
    const tailR = (10 + Math.sin(t * 50) * 4) * scale;
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(-w * 0.52, -h * 0.18, tailR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#090D16';
    ctx.lineWidth = Math.max(2, 3 * scale);

    // Corp blindat principal Apache
    ctx.fillStyle = '#4D7C0F';
    ctx.beginPath();
    ctx.moveTo(-w * 0.18, -h * 0.28);
    ctx.lineTo(w * 0.22, -h * 0.28);
    ctx.lineTo(w * 0.46, 0);
    ctx.lineTo(w * 0.34, h * 0.28);
    ctx.lineTo(-w * 0.22, h * 0.26);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Cockpit blindat luminos (zonă COCKPIT CRIT!)
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.moveTo(w * 0.04, -h * 0.22);
    ctx.lineTo(w * 0.22, -h * 0.22);
    ctx.lineTo(w * 0.38, -h * 0.02);
    ctx.lineTo(w * 0.06, -h * 0.02);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Lansator rachete lateral + bandă galbenă de pericol
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(-w * 0.08, h * 0.04, w * 0.26, h * 0.18);
    ctx.strokeRect(-w * 0.08, h * 0.04, w * 0.26, h * 0.18);
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(w * 0.10, h * 0.08, w * 0.06, h * 0.10);

    // Tren de aterizare / schiuri
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 3.5 * scale;
    ctx.beginPath();
    ctx.moveTo(-w * 0.14, h * 0.40);
    ctx.lineTo(w * 0.26, h * 0.40);
    ctx.moveTo(-w * 0.06, h * 0.26);
    ctx.lineTo(-w * 0.06, h * 0.40);
    ctx.moveTo(w * 0.16, h * 0.26);
    ctx.lineTo(w * 0.16, h * 0.40);
    ctx.stroke();

    ctx.restore();
  }

  /** Țintă Militară Foarte Rară (Nivel 7+): Avion Militar cu Reacție F-16 (+250) */
  _drawFighterJet(ctx, target, sx, sy, scale, t) {
    const w = target.width * scale;
    const h = target.height * scale;
    const dir = target.vx >= 0 ? 1 : -1;

    ctx.save();
    ctx.translate(sx, sy);
    this._drawAircraftHpBar(ctx, target, w, -h * 0.65, `★ F-16 +${target.basePoints}`);

    ctx.scale(dir, 1);

    // Dâră de condens + flacără supersonic afterburner în spate!
    const flameLen = w * (0.34 + 0.14 * Math.sin(t * 55));
    const trailGrad = ctx.createLinearGradient(-w * 0.46, 0, -w * 0.46 - flameLen * 2.2, 0);
    trailGrad.addColorStop(0, 'rgba(255, 255, 255, 0.65)');
    trailGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = trailGrad;
    ctx.fillRect(-w * 0.46 - flameLen * 2.2, -h * 0.10, flameLen * 2.2, h * 0.20);

    ctx.fillStyle = '#FF6B00';
    ctx.beginPath();
    ctx.moveTo(-w * 0.44, -h * 0.16);
    ctx.lineTo(-w * 0.44 - flameLen, 0);
    ctx.lineTo(-w * 0.44, h * 0.16);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.moveTo(-w * 0.44, -h * 0.09);
    ctx.lineTo(-w * 0.44 - flameLen * 0.62, 0);
    ctx.lineTo(-w * 0.44, h * 0.09);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#090D16';
    ctx.lineWidth = Math.max(2, 2.8 * scale);

    // Stabilizator vertical înalt (coadă specifică F-16)
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.moveTo(-w * 0.42, -h * 0.08);
    ctx.lineTo(-w * 0.20, -h * 0.08);
    ctx.lineTo(-w * 0.36, -h * 0.62);
    ctx.lineTo(-w * 0.48, -h * 0.56);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Aripă delta măturată în spate
    ctx.fillStyle = '#64748B';
    ctx.beginPath();
    ctx.moveTo(-w * 0.22, h * 0.06);
    ctx.lineTo(w * 0.14, h * 0.02);
    ctx.lineTo(-w * 0.14, h * 0.44);
    ctx.lineTo(-w * 0.30, h * 0.38);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Fuzelaj ascuțit F-16
    ctx.fillStyle = '#94A3B8';
    ctx.beginPath();
    ctx.moveTo(-w * 0.46, -h * 0.16);
    ctx.lineTo(w * 0.20, -h * 0.18);
    ctx.lineTo(w * 0.56, 0); // Bot supersonic ascuțit
    ctx.lineTo(w * 0.22, h * 0.22);
    ctx.lineTo(-w * 0.46, h * 0.18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Cupolă cockpit aurie-cyan F-16 (zonă ACE KILL!)
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.moveTo(-w * 0.02, -h * 0.18);
    ctx.quadraticCurveTo(w * 0.16, -h * 0.46, w * 0.30, -h * 0.14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Accent aripă + rachetă
    ctx.fillStyle = '#FF3B5C';
    ctx.fillRect(-w * 0.14, -h * 0.04, w * 0.24, h * 0.08);

    ctx.restore();
  }

  /** NOU: Elicopter Medical (NO SHOOT — pierzi -40 pct; alb + Cruce Roșie clară) */
  _drawMedicalHelicopter(ctx, target, sx, sy, scale, t) {
    const w = target.width * scale;
    const h = target.height * scale;
    const dir = target.vx >= 0 ? 1 : -1;

    ctx.save();
    ctx.translate(sx, sy);

    // Banner clar „✚ MEDIC • NO SHOOT”
    const pillW = 112 * scale;
    const pillH = 18 * scale;
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = 2.4;
    ctx.fillRect(-pillW / 2, -h * 0.88, pillW, pillH);
    ctx.strokeRect(-pillW / 2, -h * 0.88, pillW, pillH);
    ctx.fillStyle = '#DC2626';
    ctx.font = `900 ${Math.round(10 * scale)}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('✚ MEDIC • NO SHOOT', 0, -h * 0.88 + 13 * scale);

    ctx.scale(dir, 1);
    ctx.strokeStyle = '#090D16';
    ctx.lineWidth = Math.max(2, 2.8 * scale);

    // Rotor superior
    const rotorW = w * 0.78 * (0.72 + 0.28 * Math.abs(Math.sin(t * 42)));
    ctx.fillStyle = '#334155';
    ctx.fillRect(-w * 0.04, -h * 0.48, w * 0.09, h * 0.22);
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(-rotorW / 2, -h * 0.52, rotorW, 5 * scale);
    ctx.strokeRect(-rotorW / 2, -h * 0.52, rotorW, 5 * scale);

    // Girofar medical albastru/roșu pulsant
    ctx.fillStyle = Math.floor(t * 10) % 2 === 0 ? '#EF4444' : '#38BDF8';
    ctx.fillRect(-w * 0.05, -h * 0.36, w * 0.10, 7 * scale);

    // Coadă albă cu dungi roșii
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(-w * 0.52, -h * 0.12, w * 0.40, h * 0.16);
    ctx.strokeRect(-w * 0.52, -h * 0.12, w * 0.40, h * 0.16);
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(-w * 0.42, -h * 0.12, w * 0.10, h * 0.16);

    ctx.fillStyle = '#EF4444';
    ctx.fillRect(-w * 0.56, -h * 0.30, w * 0.10, h * 0.32);
    ctx.strokeRect(-w * 0.56, -h * 0.30, w * 0.10, h * 0.32);

    // Corp principal ALB imaculat
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(-w * 0.20, -h * 0.28);
    ctx.lineTo(w * 0.24, -h * 0.28);
    ctx.lineTo(w * 0.44, 0);
    ctx.lineTo(w * 0.34, h * 0.28);
    ctx.lineTo(-w * 0.22, h * 0.28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Bandă roșie medicală
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(-w * 0.21, h * 0.12, w * 0.54, h * 0.12);

    // Parbriz albastru deschis
    ctx.fillStyle = '#BAE6FD';
    ctx.beginPath();
    ctx.moveTo(w * 0.14, -h * 0.22);
    ctx.lineTo(w * 0.26, -h * 0.22);
    ctx.lineTo(w * 0.40, -h * 0.02);
    ctx.lineTo(w * 0.14, -h * 0.02);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // CRUCE ROȘIE MARE pe lateral (emblemă medicală imposibil de confundat!)
    const crossX = -w * 0.04;
    const crossY = -h * 0.04;
    const cs = h * 0.28;
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(crossX - cs * 0.22, crossY - cs * 0.6, cs * 0.44, cs * 1.2);
    ctx.fillRect(crossX - cs * 0.6, crossY - cs * 0.22, cs * 1.2, cs * 0.44);

    // Schiuri
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3 * scale;
    ctx.beginPath();
    ctx.moveTo(-w * 0.14, h * 0.38);
    ctx.lineTo(w * 0.26, h * 0.38);
    ctx.moveTo(-w * 0.04, h * 0.28);
    ctx.lineTo(-w * 0.04, h * 0.38);
    ctx.moveTo(w * 0.16, h * 0.28);
    ctx.lineTo(w * 0.16, h * 0.38);
    ctx.stroke();

    ctx.restore();
  }

  /** NOU: Mini-Tanc cu roți sau cu șenile + Scut Energetic + HP mai mare */
  _drawMiniTank(ctx, target, sx, sy, scale, t) {
    const w = target.width * scale;
    const h = target.height * scale;
    const dir = target.vx >= 0 ? 1 : -1;
    const isTracked = target.tankVariant === 'tracked';

    ctx.save();
    ctx.translate(sx, sy);

    // Bare duale de Scut (cyan) + Viață (verde/portocaliu)
    const barW = w * 0.72;
    const barTop = -h * 0.68;
    ctx.fillStyle = 'rgba(9, 13, 22, 0.88)';
    ctx.fillRect(-barW / 2 - 2, barTop - 2, barW + 4, 15);
    // HP Bar
    const hpRatio = Math.max(0, target.hp / target.maxHp);
    ctx.fillStyle = hpRatio > 0.5 ? '#2EE59D' : '#FF9F1C';
    ctx.fillRect(-barW / 2, barTop + 6, barW * hpRatio, 5);
    // Shield Bar (deasupra HP)
    const shRatio = target.maxShieldHp > 0 ? Math.max(0, target.shieldHp / target.maxShieldHp) : 0;
    ctx.fillStyle = '#00D2FF';
    ctx.fillRect(-barW / 2, barTop, barW * shRatio, 4);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 9px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(isTracked ? 'TANC ȘENILE +120' : 'TANC ROȚI +120', 0, barTop - 5);

    ctx.scale(dir, 1);
    ctx.strokeStyle = '#090D16';
    ctx.lineWidth = Math.max(2, 3 * scale);

    // Țeavă tun tanc
    ctx.fillStyle = '#334155';
    ctx.fillRect(w * 0.12, -h * 0.34, w * 0.42, h * 0.14);
    ctx.strokeRect(w * 0.12, -h * 0.34, w * 0.42, h * 0.14);
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(w * 0.48, -h * 0.37, w * 0.08, h * 0.20);
    ctx.strokeRect(w * 0.48, -h * 0.37, w * 0.08, h * 0.20);

    // Turelă blindată superioară (zonă TURRET CRIT!)
    ctx.fillStyle = isTracked ? '#4D7C0F' : '#475569';
    ctx.fillRect(-w * 0.24, -h * 0.46, w * 0.48, h * 0.34);
    ctx.strokeRect(-w * 0.24, -h * 0.46, w * 0.48, h * 0.34);
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(w * 0.06, -h * 0.38, w * 0.12, h * 0.10);

    // Șasiu principal
    ctx.fillStyle = isTracked ? '#65A30D' : '#64748B';
    ctx.fillRect(-w * 0.44, -h * 0.14, w * 0.88, h * 0.34);
    ctx.strokeRect(-w * 0.44, -h * 0.14, w * 0.88, h * 0.34);

    if (isTracked) {
      // Șenile blindate animate
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(-w * 0.46, h * 0.16, w * 0.92, h * 0.32);
      ctx.strokeRect(-w * 0.46, h * 0.16, w * 0.92, h * 0.32);
      const treadShift = ((t * 48) % 14) * scale;
      ctx.fillStyle = '#64748B';
      for (let i = 0; i < 4; i++) {
        const rx = -w * 0.34 + i * (w * 0.22);
        ctx.beginPath();
        ctx.arc(rx, h * 0.32, h * 0.12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(-w * 0.42 + treadShift * 0.3, h * 0.44, w * 0.78, 3);
    } else {
      // 4 Roți blindate cu spițe rotative
      for (let i = 0; i < 4; i++) {
        const wx = -w * 0.34 + i * (w * 0.225);
        const wy = h * 0.30;
        const r = h * 0.20;
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.arc(wx, wy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#94A3B8';
        ctx.beginPath();
        ctx.arc(wx, wy, r * 0.45, 0, Math.PI * 2);
        ctx.fill();
        // Spiță rotativă
        const a = t * 7;
        ctx.strokeStyle = '#090D16';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(wx - Math.cos(a) * r * 0.6, wy - Math.sin(a) * r * 0.6);
        ctx.lineTo(wx + Math.cos(a) * r * 0.6, wy + Math.sin(a) * r * 0.6);
        ctx.stroke();
      }
    }

    // Scut energetic frontal/perimetral cât timp shieldHp > 0
    if (target.shieldHp > 0) {
      const pulse = 0.7 + 0.3 * Math.sin(t * 8);
      ctx.fillStyle = `rgba(0, 210, 255, ${0.18 * pulse})`;
      ctx.strokeStyle = '#00D2FF';
      ctx.lineWidth = 3 * scale;
      ctx.beginPath();
      ctx.ellipse(0, 0, w * 0.58, h * 0.58, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  /** NOU: Mini-Boss de final de nivel (ultimele 10–15s, nu dispare decât doborât!) */
  _drawMiniBoss(ctx, target, sx, sy, scale, t) {
    const w = target.width * scale;
    const h = target.height * scale;
    const pulse = 0.8 + 0.2 * Math.sin(t * 8);
    const outline = Math.max(2.5, 3.5 * scale);

    ctx.save();
    ctx.translate(sx, sy);

    // Aură dramatică roșu-auriu Mini-Boss
    const aura = ctx.createRadialGradient(0, 0, w * 0.2, 0, 0, w * 0.72);
    aura.addColorStop(0, 'rgba(255, 59, 92, 0.38)');
    aura.addColorStop(1, 'rgba(255, 59, 92, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.72, 0, Math.PI * 2);
    ctx.fill();

    // Bară masivă BOSS HP deasupra
    const barW = Math.max(125, w * 1.05);
    const barTop = -h * 0.68;
    ctx.fillStyle = 'rgba(9, 13, 22, 0.94)';
    ctx.strokeStyle = '#FF3B5C';
    ctx.lineWidth = 2.5;
    ctx.fillRect(-barW / 2 - 3, barTop - 3, barW + 6, 16);
    ctx.strokeRect(-barW / 2 - 3, barTop - 3, barW + 6, 16);

    const hpRatio = Math.max(0, target.hp / target.maxHp);
    const hpGrad = ctx.createLinearGradient(-barW / 2, 0, barW / 2, 0);
    hpGrad.addColorStop(0, '#FF3B5C');
    hpGrad.addColorStop(1, '#FACC15');
    ctx.fillStyle = hpGrad;
    ctx.fillRect(-barW / 2, barTop, barW * hpRatio, 10);

    ctx.fillStyle = '#FFD700';
    ctx.font = '900 12px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`☠ MINI-BOSS • ${target.hp}/${target.maxHp} HP (+${target.basePoints})`, 0, barTop - 8);

    // Propulsoare hover dedesubt
    const flameH = (16 + Math.sin(t * 32) * 6) * scale;
    ctx.fillStyle = '#FF6B00';
    ctx.beginPath();
    ctx.moveTo(-w * 0.32, h * 0.44);
    ctx.lineTo(-w * 0.12, h * 0.44);
    ctx.lineTo(-w * 0.22, h * 0.44 + flameH);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(w * 0.12, h * 0.44);
    ctx.lineTo(w * 0.32, h * 0.44);
    ctx.lineTo(w * 0.22, h * 0.44 + flameH);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#090D16';
    ctx.lineWidth = outline;

    // Umeri cu lansatoare duble de rachete
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(-w * 0.56, -h * 0.28, w * 0.24, h * 0.52);
    ctx.strokeRect(-w * 0.56, -h * 0.28, w * 0.24, h * 0.52);
    ctx.fillRect(w * 0.32, -h * 0.28, w * 0.24, h * 0.52);
    ctx.strokeRect(w * 0.32, -h * 0.28, w * 0.24, h * 0.52);

    ctx.fillStyle = '#FACC15';
    ctx.fillRect(-w * 0.52, -h * 0.20, w * 0.16, 8 * scale);
    ctx.fillRect(w * 0.36, -h * 0.20, w * 0.16, 8 * scale);

    // Corp masiv Dreadnought Rivals
    ctx.fillStyle = '#991B1B';
    ctx.fillRect(-w * 0.36, -h * 0.16, w * 0.72, h * 0.60);
    ctx.strokeRect(-w * 0.36, -h * 0.16, w * 0.72, h * 0.60);

    // Plăci aurii de blindaj + reactor central
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(-w * 0.30, -h * 0.08, w * 0.60, 8 * scale);
    ctx.fillStyle = '#090D16';
    ctx.beginPath();
    ctx.arc(0, h * 0.16, w * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(0, 210, 255, ${pulse})`;
    ctx.beginPath();
    ctx.arc(0, h * 0.16, w * 0.09, 0, Math.PI * 2);
    ctx.fill();

    // Cap blindat cu coroană și vizieră critică (BOSS CORE CRIT!)
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(-w * 0.26, -h * 0.48, w * 0.52, h * 0.34);
    ctx.strokeRect(-w * 0.26, -h * 0.48, w * 0.52, h * 0.34);

    // Coarne/coroană aurie
    ctx.fillStyle = '#FFD700';
    ctx.fillRect(-w * 0.28, -h * 0.54, w * 0.12, h * 0.10);
    ctx.fillRect(w * 0.16, -h * 0.54, w * 0.12, h * 0.10);

    // Vizieră roșu aprins
    ctx.fillStyle = '#FF3B5C';
    ctx.fillRect(-w * 0.19, -h * 0.36, w * 0.38, h * 0.12);

    ctx.restore();
  }

  /** Indicator Lock-On automat pe ținta aeriană urmărită de Quad Rocket Launcher */
  _drawLockOnBracket(ctx, state, t) {
    if (state.activeWeaponId !== 'rocket' && (!state.rockets || state.rockets.length === 0)) return;
    const lockedId = state.lockedAirTargetId;
    if (!lockedId) return;

    const target = state.targets.find((tg) => tg.id === lockedId);
    if (!target) return;

    const plane = DEPTH_PLANES[target.depth];
    const sx = this.worldToScreenX(target.wx, plane.parallax, state.camX);
    const sy = target.wy;
    const r = Math.max(target.width, target.height) * plane.scale * 0.52;
    const pulse = 1 + Math.sin(t * 14) * 0.08;

    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(pulse, pulse);
    ctx.strokeStyle = '#FF3B5C';
    ctx.lineWidth = 3;

    // Romb tactic LOCK-ON
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r, 0);
    ctx.lineTo(0, r);
    ctx.lineTo(-r, 0);
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = '#FF3B5C';
    ctx.font = '900 10px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('LOCK-ON', 0, r + 13);
    ctx.restore();
  }

  /** Randează rachetele ghidate în zbor + dâră de fum & flacără */
  _drawRockets(ctx, rockets, camX, t) {
    if (!rockets || rockets.length === 0) return;

    for (const r of rockets) {
      // Dâră de fum alb
      for (let i = 0; i < r.trail.length; i++) {
        const pt = r.trail[i];
        const ratio = (i + 1) / r.trail.length;
        ctx.save();
        ctx.globalAlpha = ratio * 0.55;
        ctx.fillStyle = ratio > 0.7 ? '#FDBA74' : '#E2E8F0';
        const rad = 3 + ratio * 6;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      const angle = Math.atan2(r.vy, r.vx);
      ctx.save();
      ctx.translate(r.x, r.y);
      ctx.rotate(angle);

      // Flacără propulsie spate
      const fl = 14 + Math.sin(t * 60 + r.id) * 5;
      ctx.fillStyle = '#FF6B00';
      ctx.beginPath();
      ctx.moveTo(-14, -5);
      ctx.lineTo(-14 - fl, 0);
      ctx.lineTo(-14, 5);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.moveTo(-14, -2.5);
      ctx.lineTo(-14 - fl * 0.6, 0);
      ctx.lineTo(-14, 2.5);
      ctx.closePath();
      ctx.fill();

      // Corp rachetă blocky
      ctx.fillStyle = '#E2E8F0';
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 2.5;
      ctx.fillRect(-14, -5, 24, 10);
      ctx.strokeRect(-14, -5, 24, 10);

      // Aripioare stabilizatoare
      ctx.fillStyle = '#334155';
      ctx.fillRect(-15, -9, 7, 4);
      ctx.fillRect(-15, 5, 7, 4);

      // Ogivă roșu-aurie
      ctx.fillStyle = '#FF3B5C';
      ctx.beginPath();
      ctx.moveTo(10, -5.5);
      ctx.lineTo(20, 0);
      ctx.lineTo(10, 5.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }
  }

  /** Unde de șoc circulare la explozii de rachetă / Mini-Boss */
  _drawShockwaves(ctx, shockwaves, camX) {
    if (!shockwaves || shockwaves.length === 0) return;
    for (const sw of shockwaves) {
      const progress = 1 - sw.life / sw.maxLife;
      const radius = 14 + progress * sw.maxRadius;
      const alpha = Math.max(0, 1 - progress);
      const sx = sw.screenSpace ? sw.x : this.worldToScreenX(sw.wx, sw.parallax, camX);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = sw.color || '#FF9F1C';
      ctx.lineWidth = 6 * (1 - progress * 0.7);
      ctx.beginPath();
      ctx.arc(sx, sw.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  /** Țintă Mică de Precizie (Pop-up Departe): Micro Peek Bot (+80, Blindat 1-Shot Sniper) */
  _drawMicroPeekBot(ctx, target, sx, sy, scale, t) {
    const w = target.width * scale;
    const h = target.height * scale;
    const top = sy - h / 2;
    const outline = Math.max(1.8, 2.5 * scale);
    const hasArmor = target.hp >= 2;

    ctx.save();
    ctx.strokeStyle = '#090D16';
    ctx.lineWidth = outline;

    // Bază turelă compactă
    ctx.fillStyle = hasArmor ? '#334155' : '#7F1D1D';
    ctx.fillRect(sx - w * 0.42, top + h * 0.46, w * 0.84, h * 0.54);
    ctx.strokeRect(sx - w * 0.42, top + h * 0.46, w * 0.84, h * 0.54);

    // Cap/senzor compact de precizie
    ctx.fillStyle = target.primaryColor;
    ctx.fillRect(sx - w * 0.48, top, w * 0.96, h * 0.48);
    ctx.strokeRect(sx - w * 0.48, top, w * 0.96, h * 0.48);

    // Contur lucios de armură (dispare când e fisurată de pistol)
    if (hasArmor) {
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(sx - w * 0.52, top - 1, w * 1.04, h + 2);
    }

    // Lentilă centrală Sniper + sclipire (glint) ca să poată fi reperată cu ochiul liber
    const lensY = top + h * 0.24;
    ctx.fillStyle = '#090D16';
    ctx.beginPath();
    ctx.arc(sx, lensY, w * 0.28, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(sx, lensY, w * 0.14, 0, Math.PI * 2);
    ctx.fill();

    // Sclipire optică pulsantă (Sniper Glint)
    const glint = 0.65 + 0.35 * Math.sin(t * 14 + target.id);
    const flare = (10 + glint * 6) * scale;
    ctx.strokeStyle = `rgba(255, 59, 92, ${0.85 * glint})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx - flare, lensY);
    ctx.lineTo(sx + flare, lensY);
    ctx.moveTo(sx, lensY - flare * 0.8);
    ctx.lineTo(sx, lensY + flare * 0.8);
    ctx.stroke();

    // Micro bară HP dacă a fost fisurat cu pistolul
    if (target.cracked) {
      ctx.fillStyle = '#090D16';
      ctx.fillRect(sx - w * 0.45, top - 8, w * 0.9, 5);
      ctx.fillStyle = '#FF9F1C';
      ctx.fillRect(sx - w * 0.45 + 1, top - 7, w * 0.44, 3);
    }

    ctx.restore();
  }

  /** Țintă Aeriană Mică de Mare Precizie: Micro Recon Orb (+90, Blindat 1-Shot Sniper) */
  _drawMicroReconOrb(ctx, target, sx, sy, scale, t) {
    const r = (target.width * scale) * 0.52;
    const hasArmor = target.hp >= 2;

    ctx.save();
    ctx.translate(sx, sy);

    // Inel exterior rotativ (indică blindaj Sniper)
    ctx.save();
    ctx.rotate(t * 4.5);
    ctx.strokeStyle = hasArmor ? '#FDE047' : '#FF3B5C';
    ctx.lineWidth = hasArmor ? 2.4 : 1.6;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Corp romb geometric (low-poly Rivals)
    ctx.fillStyle = target.primaryColor;
    ctx.strokeStyle = '#090D16';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r, 0);
    ctx.lineTo(0, r);
    ctx.lineTo(-r, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Nucleu central critic (DEADEYE!)
    ctx.fillStyle = '#090D16';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.46, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FDE047';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
    ctx.fill();

    // Sclipire glint ca să semnaleze țintă de lunetist
    const glint = 0.6 + 0.4 * Math.sin(t * 16 + target.id);
    const flare = r * (1.45 + glint * 0.45);
    ctx.strokeStyle = `rgba(253, 224, 71, ${0.8 * glint})`;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-flare, 0);
    ctx.lineTo(flare, 0);
    ctx.moveTo(0, -flare);
    ctx.lineTo(0, flare);
    ctx.stroke();

    ctx.restore();
  }

  /** Țintă Fixă: Roblox Rivals Training Dummy (Pop-up) */
  _drawRivalsDummy(ctx, target, sx, sy, scale, t) {
    const w = target.width * scale;
    const h = target.height * scale;
    const left = sx - w / 2;
    const top = sy - h / 2;
    const outline = Math.max(2, 3 * scale);

    // Flash alb scurt dacă abia a fost lovit (sau la apariție)
    const headH = h * 0.34;
    const headW = w * 0.62;
    const torsoH = h * 0.44;
    const torsoW = w * 0.72;
    const legH = h * 0.22;

    ctx.lineJoin = 'miter';

    // Picioare blocky
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = '#090D16';
    ctx.lineWidth = outline;
    const legW = torsoW * 0.42;
    ctx.fillRect(sx - torsoW / 2 + 2, top + headH + torsoH, legW, legH);
    ctx.strokeRect(sx - torsoW / 2 + 2, top + headH + torsoH, legW, legH);
    ctx.fillRect(sx + torsoW / 2 - legW - 2, top + headH + torsoH, legW, legH);
    ctx.strokeRect(sx + torsoW / 2 - legW - 2, top + headH + torsoH, legW, legH);

    // Brațe blocky
    const armW = w * 0.20;
    const armH = torsoH * 0.92;
    ctx.fillStyle = '#334155';
    ctx.fillRect(sx - torsoW / 2 - armW + 1, top + headH + 2, armW, armH);
    ctx.strokeRect(sx - torsoW / 2 - armW + 1, top + headH + 2, armW, armH);
    ctx.fillRect(sx + torsoW / 2 - 1, top + headH + 2, armW, armH);
    ctx.strokeRect(sx + torsoW / 2 - 1, top + headH + 2, armW, armH);

    // Trunchi (armură vibrantă Rivals)
    ctx.fillStyle = target.primaryColor;
    ctx.fillRect(sx - torsoW / 2, top + headH, torsoW, torsoH);
    ctx.strokeRect(sx - torsoW / 2, top + headH, torsoW, torsoH);

    // Țintă geometrică pe piept
    const chestY = top + headH + torsoH * 0.5;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(sx, chestY, torsoW * 0.26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = target.primaryColor;
    ctx.beginPath();
    ctx.arc(sx, chestY, torsoW * 0.14, 0, Math.PI * 2);
    ctx.fill();

    // Cap blocky (zona HEADSHOT +50%)
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(sx - headW / 2, top, headW, headH);
    ctx.strokeRect(sx - headW / 2, top, headW, headH);

    // Bandă colorată de tip Rivals pe frunte + vizieră neon
    ctx.fillStyle = target.primaryColor;
    ctx.fillRect(sx - headW / 2 + 2, top + 2, headW - 4, headH * 0.26);

    ctx.fillStyle = '#0F172A';
    ctx.fillRect(sx - headW * 0.38, top + headH * 0.36, headW * 0.76, headH * 0.34);

    // Ochi / vizieră strălucitoare
    const pulse = 0.75 + 0.25 * Math.sin(t * 6 + target.id);
    ctx.fillStyle = target.accentColor;
    ctx.globalAlpha = pulse;
    ctx.fillRect(sx - headW * 0.28, top + headH * 0.45, headW * 0.20, headH * 0.16);
    ctx.fillRect(sx + headW * 0.08, top + headH * 0.45, headW * 0.20, headH * 0.16);
    ctx.globalAlpha = 1;

    // Mic badge de puncte pe umăr/bază (subtil)
    if (scale >= 0.75) {
      ctx.fillStyle = '#0D111A';
      ctx.fillRect(sx - headW * 0.32, top - 16 * scale, headW * 0.64, 14 * scale);
      ctx.fillStyle = target.accentColor;
      ctx.font = `900 ${Math.round(10 * scale)}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(`+${target.basePoints}`, sx, top - 5 * scale);
    }
  }

  /** Țintă Mobilă Lentă: Patrol Bot (cu animație de mers blocky) */
  _drawPatrolBot(ctx, target, sx, sy, scale, t) {
    const w = target.width * scale;
    const h = target.height * scale;
    const walkPhase = t * 9 + target.id;
    const bob = Math.abs(Math.sin(walkPhase)) * 4 * scale;
    const legSwing = Math.sin(walkPhase) * 6 * scale;
    const top = sy - h / 2 - bob;
    const outline = Math.max(2, 3 * scale);

    const headH = h * 0.33;
    const headW = w * 0.64;
    const torsoH = h * 0.42;
    const torsoW = w * 0.74;
    const legH = h * 0.25;
    const legW = torsoW * 0.38;

    ctx.strokeStyle = '#090D16';
    ctx.lineWidth = outline;

    // Picioare animate (mers blocky)
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(sx - torsoW * 0.44, top + headH + torsoH + legSwing * 0.4, legW, legH);
    ctx.strokeRect(sx - torsoW * 0.44, top + headH + torsoH + legSwing * 0.4, legW, legH);
    ctx.fillRect(sx + torsoW * 0.06, top + headH + torsoH - legSwing * 0.4, legW, legH);
    ctx.strokeRect(sx + torsoW * 0.06, top + headH + torsoH - legSwing * 0.4, legW, legH);

    // Brațe animate
    const armW = w * 0.2;
    const armH = torsoH * 0.85;
    ctx.fillStyle = '#475569';
    ctx.fillRect(sx - torsoW / 2 - armW + 1, top + headH - legSwing * 0.35, armW, armH);
    ctx.strokeRect(sx - torsoW / 2 - armW + 1, top + headH - legSwing * 0.35, armW, armH);
    ctx.fillRect(sx + torsoW / 2 - 1, top + headH + legSwing * 0.35, armW, armH);
    ctx.strokeRect(sx + torsoW / 2 - 1, top + headH + legSwing * 0.35, armW, armH);

    // Trunchi Patrol Bot (portocaliu vibrant + dungi tactice)
    ctx.fillStyle = target.primaryColor;
    ctx.fillRect(sx - torsoW / 2, top + headH, torsoW, torsoH);
    ctx.strokeRect(sx - torsoW / 2, top + headH, torsoW, torsoH);

    ctx.fillStyle = '#0F172A';
    ctx.fillRect(sx - torsoW * 0.36, top + headH + torsoH * 0.25, torsoW * 0.72, torsoH * 0.35);
    ctx.fillStyle = '#FF9F1C';
    ctx.fillRect(sx - torsoW * 0.25, top + headH + torsoH * 0.36, torsoW * 0.5, torsoH * 0.14);

    // Cap blocky cu antenă
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(sx - 2, top - 11 * scale, 4, 11 * scale);
    ctx.fillStyle = '#FF9F1C';
    ctx.fillRect(sx - 4, top - 14 * scale, 8, 6 * scale);

    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(sx - headW / 2, top, headW, headH);
    ctx.strokeRect(sx - headW / 2, top, headW, headH);

    // Vizieră orientată în direcția de mers
    const dirOffset = (target.vx >= 0 ? 1 : -1) * headW * 0.08;
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(sx - headW * 0.36 + dirOffset, top + headH * 0.28, headW * 0.72, headH * 0.42);
    ctx.fillStyle = '#FF9F1C';
    ctx.fillRect(sx - headW * 0.26 + dirOffset, top + headH * 0.40, headW * 0.52, headH * 0.18);
  }

  /** Țintă Mobilă Rapidă: Hover Drone / Dasher */
  _drawHoverDrone(ctx, target, sx, sy, scale, t) {
    const w = target.width * scale;
    const h = target.height * scale;
    const outline = Math.max(2, 3 * scale);
    const tilt = Math.max(-0.16, Math.min(0.16, target.vx * 0.00045));

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(tilt);

    // Jet / thruster luminos dedesubt
    const flameH = (10 + Math.sin(t * 28 + target.id) * 4) * scale;
    ctx.fillStyle = 'rgba(0, 210, 255, 0.75)';
    ctx.beginPath();
    ctx.moveTo(-w * 0.18, h * 0.36);
    ctx.lineTo(w * 0.18, h * 0.36);
    ctx.lineTo(0, h * 0.36 + flameH);
    ctx.closePath();
    ctx.fill();

    // Aripi / rotoare laterale blocky
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = '#090D16';
    ctx.lineWidth = outline;
    ctx.fillRect(-w * 0.56, -h * 0.2, w * 0.22, h * 0.4);
    ctx.strokeRect(-w * 0.56, -h * 0.2, w * 0.22, h * 0.4);
    ctx.fillRect(w * 0.34, -h * 0.2, w * 0.22, h * 0.4);
    ctx.strokeRect(w * 0.34, -h * 0.2, w * 0.22, h * 0.4);

    // Elice / rotor animat deasupra aripilor
    const rotorW = (18 + Math.sin(t * 40) * 6) * scale;
    ctx.fillStyle = '#00D2FF';
    ctx.fillRect(-w * 0.45 - rotorW / 2, -h * 0.34, rotorW, 4 * scale);
    ctx.fillRect(w * 0.45 - rotorW / 2, -h * 0.34, rotorW, 4 * scale);

    // Corp central neon verde-electric
    ctx.fillStyle = target.primaryColor;
    ctx.fillRect(-w * 0.36, -h * 0.38, w * 0.72, h * 0.76);
    ctx.strokeRect(-w * 0.36, -h * 0.38, w * 0.72, h * 0.76);

    // Nucleu central BULLSEYE (zona critică +50%)
    ctx.fillStyle = '#090D16';
    ctx.beginPath();
    ctx.arc(0, 0, h * 0.29, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FF3B5C';
    ctx.beginPath();
    ctx.arc(0, 0, h * 0.18, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, 0, h * 0.08, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  /** Țintă Bonus: Golden Rivals Star / Trophy Drone (+100 pct) */
  _drawGoldenDrone(ctx, target, sx, sy, scale, t) {
    const w = target.width * scale;
    const h = target.height * scale;
    const outline = Math.max(2, 3 * scale);

    ctx.save();
    ctx.translate(sx, sy);

    // Aură aurie pulsantă
    const pulse = 1 + 0.14 * Math.sin(t * 9);
    const halo = ctx.createRadialGradient(0, 0, 6 * scale, 0, 0, w * 0.75 * pulse);
    halo.addColorStop(0, 'rgba(255, 215, 0, 0.75)');
    halo.addColorStop(0.55, 'rgba(255, 159, 28, 0.35)');
    halo.addColorStop(1, 'rgba(255, 215, 0, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.75 * pulse, 0, Math.PI * 2);
    ctx.fill();

    // Aripi aurii geometrice
    ctx.fillStyle = '#FF9F1C';
    ctx.strokeStyle = '#090D16';
    ctx.lineWidth = outline;
    ctx.beginPath();
    ctx.moveTo(-w * 0.56, -h * 0.18);
    ctx.lineTo(-w * 0.24, -h * 0.32);
    ctx.lineTo(-w * 0.24, h * 0.24);
    ctx.lineTo(-w * 0.50, h * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(w * 0.56, -h * 0.18);
    ctx.lineTo(w * 0.24, -h * 0.32);
    ctx.lineTo(w * 0.24, h * 0.24);
    ctx.lineTo(w * 0.50, h * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Stea / Trofeu Rivals central rotitor subtil
    ctx.save();
    ctx.rotate(Math.sin(t * 4) * 0.16);
    const outerR = h * 0.48;
    const innerR = h * 0.23;
    ctx.fillStyle = '#FFD700';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (Math.PI / 5) * i - Math.PI / 2;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Centru luminos diamant
    ctx.fillStyle = '#FFFBEB';
    ctx.beginPath();
    ctx.arc(0, 0, h * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Etichetă aurie +100
    ctx.fillStyle = '#090D16';
    ctx.fillRect(-26 * scale, -h * 0.68, 52 * scale, 16 * scale);
    ctx.fillStyle = '#FFD700';
    ctx.font = `900 ${Math.round(11 * scale)}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('★ +100', 0, -h * 0.54);

    ctx.restore();
  }

  /** Țintă Penalizare (Nivel 3+): Friendly Shield Bot — „NO SHOOT” (-25 pct) */
  _drawShieldBot(ctx, target, sx, sy, scale, t) {
    const w = target.width * scale;
    const h = target.height * scale;
    const bob = Math.sin(t * 6 + target.id) * 3 * scale;
    const top = sy - h / 2 + bob;
    const outline = Math.max(2, 3 * scale);

    const headH = h * 0.30;
    const headW = w * 0.56;
    const torsoH = h * 0.46;
    const torsoW = w * 0.68;
    const legH = h * 0.24;

    ctx.strokeStyle = '#090D16';
    ctx.lineWidth = outline;

    // Picioare albastru-deschis
    ctx.fillStyle = '#0284C7';
    ctx.fillRect(sx - torsoW * 0.42, top + headH + torsoH, torsoW * 0.36, legH);
    ctx.strokeRect(sx - torsoW * 0.42, top + headH + torsoH, torsoW * 0.36, legH);
    ctx.fillRect(sx + torsoW * 0.06, top + headH + torsoH, torsoW * 0.36, legH);
    ctx.strokeRect(sx + torsoW * 0.06, top + headH + torsoH, torsoW * 0.36, legH);

    // Corp prietenos sky-blue
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(sx - torsoW / 2, top + headH, torsoW, torsoH);
    ctx.strokeRect(sx - torsoW / 2, top + headH, torsoW, torsoH);

    // Cap blocky cu expresie prietenoasă
    ctx.fillStyle = '#E0F2FE';
    ctx.fillRect(sx - headW / 2, top, headW, headH);
    ctx.strokeRect(sx - headW / 2, top, headW, headH);

    ctx.fillStyle = '#0284C7';
    ctx.fillRect(sx - headW * 0.28, top + headH * 0.36, headW * 0.16, headH * 0.22);
    ctx.fillRect(sx + headW * 0.12, top + headH * 0.36, headW * 0.16, headH * 0.22);

    // SCUT MARE FRONTAL + simbol INTERZIS (imposibil de confundat)
    const shieldW = w * 0.88;
    const shieldH = h * 0.56;
    const shieldY = top + headH * 0.82;
    ctx.fillStyle = 'rgba(224, 242, 254, 0.94)';
    ctx.strokeStyle = '#0284C7';
    ctx.lineWidth = 3.5 * scale;
    ctx.beginPath();
    ctx.moveTo(sx - shieldW / 2, shieldY);
    ctx.lineTo(sx + shieldW / 2, shieldY);
    ctx.lineTo(sx + shieldW / 2, shieldY + shieldH * 0.66);
    ctx.lineTo(sx, shieldY + shieldH);
    ctx.lineTo(sx - shieldW / 2, shieldY + shieldH * 0.66);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Simbol roșu „Interzis” pe scut
    const r = shieldW * 0.24;
    const cy = shieldY + shieldH * 0.44;
    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = 4 * scale;
    ctx.beginPath();
    ctx.arc(sx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(sx - r * 0.72, cy - r * 0.72);
    ctx.lineTo(sx + r * 0.72, cy + r * 0.72);
    ctx.stroke();

    // Banner clar „NO SHOOT” deasupra capului
    const pillW = 74 * scale;
    const pillH = 18 * scale;
    ctx.fillStyle = '#0EA5E9';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.fillRect(sx - pillW / 2, top - pillH - 6 * scale, pillW, pillH);
    ctx.strokeRect(sx - pillW / 2, top - pillH - 6 * scale, pillW, pillH);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 ${Math.round(10 * scale)}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('NO SHOOT', sx, top - 11 * scale);
  }

  /** Particule pătrate (stil blocuri/confetti Roblox) la distrugerea țintelor */
  _drawParticles(ctx, particles, camX) {
    for (const p of particles) {
      const sx = p.screenSpace ? p.x : this.worldToScreenX(p.wx, p.parallax, camX);
      const sy = p.y;
      const alpha = Math.max(0, p.life / p.maxLife);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(sx, sy);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-p.size / 2, -p.size / 2, p.size, p.size);
      ctx.restore();
    }
  }

  /** Pop-up-uri flotante de scor (+20, +75 HEADSHOT!, +100 GOLDEN!, -25) */
  _drawPopups(ctx, popups, camX, inScope) {
    for (const pop of popups) {
      const progress = 1 - pop.life / pop.maxLife;
      const alpha = progress < 0.65 ? 1 : Math.max(0, 1 - (progress - 0.65) / 0.35);
      const scalePop = progress < 0.14 ? 0.65 + (progress / 0.14) * 0.5 : 1.05 - progress * 0.1;
      const sx = this.worldToScreenX(pop.wx, pop.parallax, camX);
      const sy = pop.y;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(sx, sy);
      const s = inScope ? scalePop * 0.72 : scalePop;
      ctx.scale(s, s);
      ctx.textAlign = 'center';

      // Text principal puncte
      ctx.font = `900 ${pop.isBig ? 30 : 24}px "Segoe UI", system-ui, sans-serif`;
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#090D16';
      ctx.strokeText(pop.text, 0, 0);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, 0, 0);

      // Etichetă secundară (HEADSHOT!, BULLSEYE!, SNIPER +25%, GOLDEN!)
      if (pop.subText) {
        ctx.font = '900 13px "Segoe UI", system-ui, sans-serif';
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#090D16';
        ctx.strokeText(pop.subText, 0, -24);
        ctx.fillStyle = pop.subColor || '#FFE066';
        ctx.fillText(pop.subText, 0, -24);
      }

      ctx.restore();
    }
  }

  /**
   * Sistem unificat de optici / ținte ADS pentru TOATE cele 4 arme,
   * cu nivel realist de mărire conform armei:
   * - Pistol: Reflex Red-Dot 1.25x
   * - MP5: Holographic Sight 1.55x
   * - Minigun: Heavy Stabilizer Visor 1.18x
   * - Sniper: Telescopic Scope 2.6x
   */
  _renderWeaponOptic(ctx, state, shakeX, shakeY) {
    const weapon = WEAPONS[state.activeWeaponId] || WEAPONS.pistol;
    const cx = state.mouseX;
    const cy = state.mouseY;
    const zoom = weapon.zoomFactor;
    const swayX = state.scopeSwayX;
    const swayY = state.scopeSwayY;

    if (weapon.opticType === 'sniper') {
      this._renderSniperScope(ctx, state, cx, cy, zoom, swayX, swayY, shakeX, shakeY);
      return;
    }

    // Optici deschise realiste (Reflex / Holo / Heavy Visor / Launcher Lock-On)
    const isHolo = weapon.opticType === 'holo';
    const isHeavy = weapon.opticType === 'heavy';
    const isLauncher = weapon.opticType === 'launcher';
    const boxW = isHeavy ? 320 : isLauncher ? 290 : isHolo ? 268 : 206;
    const boxH = isHeavy ? 206 : isLauncher ? 214 : isHolo ? 202 : 154;
    const left = cx - boxW / 2;
    const top = cy - boxH / 2;
    const corner = isHeavy ? 18 : isLauncher ? 12 : isHolo ? 14 : 22;

    // 1. Focalizare periferică proporțională
    ctx.save();
    ctx.fillStyle = isHolo || isLauncher
      ? 'rgba(6, 10, 20, 0.44)'
      : isHeavy
      ? 'rgba(6, 10, 20, 0.24)'
      : 'rgba(6, 10, 20, 0.26)';
    ctx.beginPath();
    ctx.rect(0, 0, this.viewW, this.viewH);
    this._roundedRectPath(ctx, left, top, boxW, boxH, corner);
    ctx.fill('evenodd');
    ctx.restore();

    // 2. Interiorul opticii cu zoom exact al armei
    ctx.save();
    ctx.beginPath();
    this._roundedRectPath(ctx, left + 2, top + 2, boxW - 4, boxH - 4, Math.max(4, corner - 2));
    ctx.clip();

    ctx.translate(cx + shakeX * zoom * 0.65, cy + shakeY * zoom * 0.65);
    ctx.scale(zoom, zoom);
    ctx.translate(-(cx + swayX), -(cy + swayY));
    this._renderWorld(ctx, state, true);
    ctx.restore();

    // 3. Sticlă optică + carcasă + reticul specific
    ctx.save();
    ctx.fillStyle = isLauncher
      ? 'rgba(250, 204, 21, 0.06)'
      : isHolo
      ? 'rgba(46, 229, 157, 0.05)'
      : isHeavy
      ? 'rgba(255, 59, 92, 0.05)'
      : 'rgba(0, 210, 255, 0.05)';
    ctx.beginPath();
    this._roundedRectPath(ctx, left, top, boxW, boxH, corner);
    ctx.fill();

    ctx.strokeStyle = '#090D16';
    ctx.lineWidth = isHeavy || isLauncher ? 9 : 8;
    ctx.beginPath();
    this._roundedRectPath(ctx, left, top, boxW, boxH, corner);
    ctx.stroke();

    ctx.strokeStyle = weapon.accent;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    this._roundedRectPath(ctx, left, top, boxW, boxH, corner);
    ctx.stroke();

    if (weapon.opticType === 'reflex') {
      ctx.strokeStyle = 'rgba(0, 210, 255, 0.78)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 22, cy);
      ctx.lineTo(cx - 10, cy);
      ctx.moveTo(cx + 10, cy);
      ctx.lineTo(cx + 22, cy);
      ctx.moveTo(cx, cy + 10);
      ctx.lineTo(cx, cy + 20);
      ctx.stroke();

      ctx.fillStyle = '#FF3B5C';
      ctx.shadowColor = '#FF3B5C';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(cx, cy, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    } else if (weapon.opticType === 'holo') {
      ctx.strokeStyle = '#2EE59D';
      ctx.shadowColor = '#2EE59D';
      ctx.shadowBlur = 7;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy, 24, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(cx - 34, cy);
      ctx.lineTo(cx - 20, cy);
      ctx.moveTo(cx + 20, cy);
      ctx.lineTo(cx + 34, cy);
      ctx.moveTo(cx, cy - 34);
      ctx.lineTo(cx, cy - 20);
      ctx.moveTo(cx, cy + 20);
      ctx.lineTo(cx, cy + 34);
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(cx, cy, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    } else if (weapon.opticType === 'launcher') {
      // Quad Rocket Launcher Lock-On Sight 1.45x
      const hasLock = Boolean(state.lockedAirTargetId);
      const col = hasLock ? '#FF3B5C' : '#FACC15';
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.4;
      const b = 34;
      // Colțuri lock-on pătrate
      [
        [-b, -b, 12, 0, 0, 12],
        [b, -b, -12, 0, 0, 12],
        [-b, b, 12, 0, 0, -12],
        [b, b, -12, 0, 0, -12],
      ].forEach(([px, py, dx, dy, ex, ey]) => {
        ctx.beginPath();
        ctx.moveTo(cx + px + dx, cy + py + dy);
        ctx.lineTo(cx + px, cy + py);
        ctx.lineTo(cx + px + ex, cy + py + ey);
        ctx.stroke();
      });
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = col;
      ctx.font = '900 11px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(hasLock ? '● AIR TARGET LOCKED!' : 'AUTO-HOMING READY', cx, top + 22);
    } else {
      const r = 30 + state.recoilAmount * 8;
      ctx.strokeStyle = '#FF3B5C';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(cx, cy, r, -Math.PI * 0.32, Math.PI * 0.32);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, r, Math.PI * 0.68, Math.PI * 1.32);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(cx - 10, cy);
      ctx.lineTo(cx + 10, cy);
      ctx.moveTo(cx, cy - 10);
      ctx.lineTo(cx, cy + 10);
      ctx.stroke();

      ctx.fillStyle = '#FFE066';
      ctx.beginPath();
      ctx.arc(cx, cy, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = weapon.accent;
    ctx.font = '900 11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${weapon.shortName} • ${weapon.opticLabel}`, cx, top + boxH - 12);
    ctx.restore();
  }

  _roundedRectPath(ctx, x, y, w, h, r) {
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  /** Lunetă Sniper cu Zoom 2.6x centrat pe cursor, mască neagră și reticul tactic */
  _renderSniperScope(ctx, state, cx, cy, zoom, swayX, swayY, shakeX, shakeY) {
    const radius = Math.min(this.viewH * 0.33, 232);

    // 1. Mască neagră exterioară (cu cerc decupat pentru lentilă)
    ctx.save();
    ctx.fillStyle = 'rgba(6, 9, 16, 0.94)';
    ctx.beginPath();
    ctx.rect(0, 0, this.viewW, this.viewH);
    ctx.arc(cx, cy, radius, 0, Math.PI * 2, true);
    ctx.fill('evenodd');
    ctx.restore();

    // 2. Interiorul lentilei: re-randăm lumea cu Zoom 2.6x centrat pe (cx + swayX, cy + swayY)
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 2, 0, Math.PI * 2);
    ctx.clip();

    ctx.translate(cx + shakeX * 1.4, cy + shakeY * 1.4);
    ctx.scale(zoom, zoom);
    ctx.translate(-(cx + swayX), -(cy + swayY));
    this._renderWorld(ctx, state, true);
    ctx.restore();

    // 3. Vignette subtilă + reflexie lentilă
    ctx.save();
    const lensGrad = ctx.createRadialGradient(cx, cy, radius * 0.65, cx, cy, radius);
    lensGrad.addColorStop(0, 'rgba(0, 210, 255, 0)');
    lensGrad.addColorStop(0.85, 'rgba(0, 15, 30, 0.16)');
    lensGrad.addColorStop(1, 'rgba(0, 0, 0, 0.72)');
    ctx.fillStyle = lensGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();

    // 4. Reticul tactic luminos
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx - 26, cy);
    ctx.moveTo(cx + 26, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy - 26);
    ctx.moveTo(cx, cy + 26);
    ctx.lineTo(cx, cy + radius);
    ctx.stroke();

    // Linii fine centrale neon
    ctx.strokeStyle = '#FF9F1C';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - 26, cy);
    ctx.lineTo(cx - 6, cy);
    ctx.moveTo(cx + 6, cy);
    ctx.lineTo(cx + 26, cy);
    ctx.moveTo(cx, cy - 26);
    ctx.lineTo(cx, cy - 6);
    ctx.moveTo(cx, cy + 6);
    ctx.lineTo(cx, cy + 26);
    ctx.stroke();

    // Gradații mil-dot pe reticul
    for (let i = 1; i <= 3; i++) {
      const d = 26 + i * 26;
      const tick = i === 2 ? 9 : 6;
      ctx.beginPath();
      ctx.moveTo(cx - d, cy - tick);
      ctx.lineTo(cx - d, cy + tick);
      ctx.moveTo(cx + d, cy - tick);
      ctx.lineTo(cx + d, cy + tick);
      ctx.moveTo(cx - tick, cy + d);
      ctx.lineTo(cx + tick, cy + d);
      ctx.stroke();
    }

    // Punct central roșu-neon luminos
    ctx.fillStyle = '#FF3B5C';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // Inel exterior stilizat Rivals (portocaliu-auriu + contur închis)
    ctx.strokeStyle = '#FF9F1C';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#090D16';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 5, 0, Math.PI * 2);
    ctx.stroke();

    // Telemetrie discretă în interiorul lunetei
    ctx.fillStyle = '#FF9F1C';
    ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('LUNETĂ 2.6x  •  SCOPE +50%  •  ARMOR PIERCE', cx, cy + radius - 34);

    ctx.restore();
  }

  /** Rezolvă paleta Skin-ului activ pentru arma curentă */
  _getSkinPalette(state, weaponId) {
    const skin = state.activeSkin;
    const weapon = WEAPONS[weaponId] || WEAPONS.pistol;
    if (!skin || skin.id === 'carbon') {
      return {
        body: '#334155',
        bodyDark: '#1E293B',
        bodyLight: '#475569',
        accent: weapon.accent,
        accentAlt: '#FFE066',
        pattern: 'none',
      };
    }
    return skin;
  }

  /** Aplică model geometric al skin-ului pe corpul armei */
  _drawSkinPattern(ctx, x, y, w, h, skin) {
    if (!skin || skin.pattern === 'none') return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    if (skin.pattern === 'stripes' || skin.pattern === 'tiger') {
      ctx.fillStyle = skin.pattern === 'tiger' ? skin.accent : 'rgba(56, 189, 248, 0.35)';
      for (let dx = -h; dx < w + h; dx += 26) {
        ctx.beginPath();
        ctx.moveTo(x + dx, y);
        ctx.lineTo(x + dx + 10, y);
        ctx.lineTo(x + dx - 6, y + h);
        ctx.lineTo(x + dx - 16, y + h);
        ctx.closePath();
        ctx.fill();
      }
    } else if (skin.pattern === 'lava') {
      ctx.strokeStyle = skin.accentAlt;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let dx = 12; dx < w; dx += 32) {
        ctx.moveTo(x + dx, y);
        ctx.lineTo(x + dx + 8, y + h * 0.5);
        ctx.lineTo(x + dx - 4, y + h);
      }
      ctx.stroke();
    } else if (skin.pattern === 'circuit') {
      ctx.strokeStyle = skin.accent;
      ctx.lineWidth = 2;
      for (let dx = 14; dx < w - 10; dx += 34) {
        ctx.strokeRect(x + dx, y + 6, 16, Math.max(8, h - 14));
      }
    } else if (skin.pattern === 'royal') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.beginPath();
      ctx.moveTo(x + w * 0.25, y);
      ctx.lineTo(x + w * 0.42, y);
      ctx.lineTo(x + w * 0.28, y + h);
      ctx.lineTo(x + w * 0.11, y + h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * ============================================================================
   * MOTOR 3D FIRST-PERSON PERSPECTIVE PENTRU TOATE CELE 5 ARME
   * Fiecare armă este construită din volume 3D reale (box meshes) cu iluminare
   * direcțională, sortare în adâncime și orientare dinamică spre ținta cursorului!
   * ============================================================================
   */
  _renderWeaponViewmodel(ctx, state) {
    const wid = state.activeWeaponId;
    const skin = this._getSkinPalette(state, wid);
    const recoil = state.recoilAmount;
    const equip = state.equipProgress;
    const reloadWave = state.isReloading ? Math.sin(state.reloadProgress * Math.PI) : 0;
    const t = state.elapsed;

    // 1. Poziția umărului 3D în colțul dreapta-jos al camerei FPS
    const pivotX = this.viewW * 0.77;
    const pivotY = this.viewH * 0.85;
    const focal = 760;

    // Calculăm vectorul real 3D din umăr spre crosshair-ul (mouseX, mouseY)
    // Astfel țeava armei 3D se îndreaptă direct către țintă în timp real!
    const aimWorldZ = 4.6;
    const aimWorldX = ((state.mouseX - this.viewW * 0.5) / focal) * aimWorldZ;
    const aimWorldY = -((state.mouseY - this.viewH * 0.5) / focal) * aimWorldZ;

    const gunOriginX = ((pivotX - this.viewW * 0.5) / focal) * 1.45;
    const gunOriginY =
      -((pivotY - this.viewH * 0.5) / focal) * 1.45 -
      (1 - equip) * 0.65 -
      reloadWave * 0.34 +
      Math.sin(t * 2.8) * 0.014;
    const gunOriginZ = 1.45 - recoil * 0.16;

    const dx = aimWorldX - gunOriginX;
    const dy = aimWorldY - gunOriginY;
    const dz = aimWorldZ - gunOriginZ;

    const rawYaw = Math.atan2(dx, dz);
    const rawPitch = Math.atan2(dy, Math.hypot(dx, dz));

    // Clamp ergonomic FPS + recul 3D + înclinare la reîncărcare
    const yaw = Math.max(-0.56, Math.min(0.28, rawYaw));
    const pitch = Math.max(-0.32, Math.min(0.42, rawPitch)) + recoil * 0.14 - reloadWave * 0.38;
    const roll = -reloadWave * 0.28 + yaw * 0.12;

    // 2. Construim geometria 3D specifică fiecărei arme
    const { boxes, muzzleLocal, flashScale, flashColor } = this._build3DWeaponMesh(
      wid,
      skin,
      state,
      recoil
    );

    // Transformare punct din spațiul local 3D al armei în spațiul camerei 3D
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const cr = Math.cos(roll), sr = Math.sin(roll);

    const toCamera = (lx, ly, lz) => {
      // Roll (Z)
      const x1 = lx * cr - ly * sr;
      const y1 = lx * sr + ly * cr;
      const z1 = lz;
      // Pitch (X)
      const x2 = x1;
      const y2 = y1 * cp + z1 * sp;
      const z2 = -y1 * sp + z1 * cp;
      // Yaw (Y)
      const x3 = x2 * cy + z2 * sy;
      const y3 = y2;
      const z3 = -x2 * sy + z2 * cy;
      return {
        x: x3 + gunOriginX,
        y: y3 + gunOriginY,
        z: z3 + gunOriginZ,
      };
    };

    const project = (pt) => {
      const z = Math.max(0.25, pt.z);
      return {
        x: this.viewW * 0.5 + (pt.x * focal) / z,
        y: this.viewH * 0.5 - (pt.y * focal) / z,
        z,
      };
    };

    // Proiectăm vârful 3D al țevii pentru Muzzle Flash și lansarea rachetelor!
    const muzzleCam = toCamera(muzzleLocal.x, muzzleLocal.y, muzzleLocal.z);
    const muzzleScr = project(muzzleCam);
    this.muzzleScreenPos = { x: muzzleScr.x, y: muzzleScr.y };

    // Laser subtil 3D din vârful Sniperului spre țintă
    if (wid === 'sniper' && !state.isReloading) {
      ctx.save();
      const grad = ctx.createLinearGradient(muzzleScr.x, muzzleScr.y, state.mouseX, state.mouseY);
      grad.addColorStop(0, 'rgba(255, 159, 28, 0.55)');
      grad.addColorStop(1, 'rgba(255, 159, 28, 0.04)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(muzzleScr.x, muzzleScr.y);
      ctx.lineTo(state.mouseX, state.mouseY);
      ctx.stroke();
      ctx.restore();
    }

    // Muzzle flash chiar în fața țevii 3D (desenat în spatele fețelor apropiate)
    if (state.muzzleFlashTimer > 0) {
      this._drawMuzzleFlash(ctx, muzzleScr.x, muzzleScr.y, flashScale, flashColor);
    }

    // 3. Generăm toate fețele vizibile (6 fețe per box, backface culling + painter Z-sort)
    const faceDefs = [
      { idx: [0, 1, 2, 3], shade: 0.72 }, // Spate (-z)
      { idx: [4, 7, 6, 5], shade: 0.84 }, // Față (+z)
      { idx: [3, 2, 6, 7], shade: 1.15 }, // Sus (+y)
      { idx: [0, 4, 5, 1], shade: 0.62 }, // Jos (-y)
      { idx: [0, 3, 7, 4], shade: 0.88 }, // Stânga (-x)
      { idx: [1, 5, 6, 2], shade: 0.96 }, // Dreapta (+x)
    ];

    const renderFaces = [];

    for (const box of boxes) {
      const hx = box.sx * 0.5;
      const hy = box.sy * 0.5;
      const hz = box.sz * 0.5;
      const cx = box.cx, cyB = box.cy, cz = box.cz;

      const localVerts = [
        [cx - hx, cyB - hy, cz - hz], // 0
        [cx + hx, cyB - hy, cz - hz], // 1
        [cx + hx, cyB + hy, cz - hz], // 2
        [cx - hx, cyB + hy, cz - hz], // 3
        [cx - hx, cyB - hy, cz + hz], // 4
        [cx + hx, cyB - hy, cz + hz], // 5
        [cx + hx, cyB + hy, cz + hz], // 6
        [cx - hx, cyB + hy, cz + hz], // 7
      ];

      const camVerts = localVerts.map(([x, y, z]) => toCamera(x, y, z));
      const scrVerts = camVerts.map((v) => project(v));

      for (const f of faceDefs) {
        const p0 = scrVerts[f.idx[0]];
        const p1 = scrVerts[f.idx[1]];
        const p2 = scrVerts[f.idx[2]];
        const p3 = scrVerts[f.idx[3]];

        // Backface culling în spațiu ecran 2D
        const cross = (p1.x - p0.x) * (p2.y - p0.y) - (p1.y - p0.y) * (p2.x - p0.x);
        if (cross >= 0) continue;

        const avgZ =
          (camVerts[f.idx[0]].z +
            camVerts[f.idx[1]].z +
            camVerts[f.idx[2]].z +
            camVerts[f.idx[3]].z) *
          0.25;

        renderFaces.push({
          pts: [p0, p1, p2, p3],
          z: avgZ,
          color: this._shadeHex(box.color, f.shade),
          lineWidth: box.thinOutline ? 1.8 : 2.8,
        });
      }
    }

    // Painter's algorithm: de la cel mai îndepărtat (Z mare) la cel mai apropiat (Z mic)
    renderFaces.sort((a, b) => b.z - a.z);

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#090D16';
    for (const face of renderFaces) {
      ctx.fillStyle = face.color;
      ctx.lineWidth = face.lineWidth;
      ctx.beginPath();
      ctx.moveTo(face.pts[0].x, face.pts[0].y);
      ctx.lineTo(face.pts[1].x, face.pts[1].y);
      ctx.lineTo(face.pts[2].x, face.pts[2].y);
      ctx.lineTo(face.pts[3].x, face.pts[3].y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Ajustează luminozitatea unei culori HEX pentru iluminare 3D curată */
  _shadeHex(hex, factor) {
    if (!hex || hex[0] !== '#' || hex.length !== 7) return hex || '#334155';
    const r = Math.min(255, Math.max(0, Math.round(parseInt(hex.slice(1, 3), 16) * factor)));
    const g = Math.min(255, Math.max(0, Math.round(parseInt(hex.slice(3, 5), 16) * factor)));
    const b = Math.min(255, Math.max(0, Math.round(parseInt(hex.slice(5, 7), 16) * factor)));
    return `rgb(${r},${g},${b})`;
  }

  /** Construiește lista de cutii 3D (mesh) pentru fiecare dintre cele 5 arme */
  _build3DWeaponMesh(wid, skin, state, recoil) {
    const boxes = [];
    const add = (cx, cy, cz, sx, sy, sz, color, thinOutline = false) => {
      boxes.push({ cx, cy, cz, sx, sy, sz, color, thinOutline });
    };

    if (wid === 'pistol') {
      // Mâner + bază
      add(0, -0.17, -0.04, 0.12, 0.24, 0.14, skin.bodyDark);
      add(0, -0.18, -0.04, 0.132, 0.08, 0.06, skin.accent, true);
      // Corp inferior (receiver)
      add(0, -0.03, 0.14, 0.13, 0.09, 0.44, skin.body);
      add(0, -0.03, 0.16, 0.142, 0.026, 0.36, skin.accent, true);
      // Slide superior 3D mobil (se retrage la recul!)
      const slideBack = -recoil * 0.09;
      add(0, 0.055, 0.15 + slideBack, 0.135, 0.095, 0.46, skin.bodyLight);
      // Țeavă neagră în față
      add(0, 0.045, 0.40, 0.06, 0.06, 0.10, '#0F172A');
      // Mini vizor Reflex 3D montat deasupra
      add(0, 0.125, 0.06 + slideBack, 0.095, 0.06, 0.11, '#0F172A', true);
      add(0, 0.13, 0.06 + slideBack, 0.06, 0.025, 0.116, skin.accent, true);
      // Cătare frontală neon
      add(0, 0.115, 0.35 + slideBack, 0.028, 0.03, 0.03, skin.accent, true);
      return {
        boxes,
        muzzleLocal: { x: 0, y: 0.045, z: 0.48 },
        flashScale: 0.95,
        flashColor: skin.accent,
      };
    }

    if (wid === 'sniper') {
      // Pat posterior + mâner
      add(0, -0.08, -0.26, 0.12, 0.18, 0.34, skin.bodyDark);
      add(0, -0.19, -0.06, 0.10, 0.20, 0.12, skin.bodyDark);
      // Corp lung receiver
      add(0, -0.02, 0.14, 0.14, 0.14, 0.56, skin.body);
      add(0, -0.02, 0.16, 0.152, 0.035, 0.48, skin.accent, true);
      // Încărcător extins
      add(0, -0.16, 0.18, 0.09, 0.18, 0.14, skin.bodyDark);
      // Țeavă lungă + frână de gură 3D
      add(0, 0.015, 0.64, 0.065, 0.065, 0.52, '#334155');
      add(0, 0.015, 0.93, 0.10, 0.09, 0.11, '#0F172A');
      add(0, 0.015, 0.93, 0.108, 0.035, 0.05, skin.accent, true);
      // Lunetă mare 3D pe șină
      add(0, 0.10, 0.04, 0.04, 0.08, 0.04, '#0F172A', true);
      add(0, 0.10, 0.26, 0.04, 0.08, 0.04, '#0F172A', true);
      add(0, 0.165, 0.16, 0.11, 0.11, 0.44, skin.bodyDark);
      add(0, 0.165, 0.39, 0.135, 0.135, 0.07, '#00D2FF', true);
      add(0, 0.165, 0.16, 0.122, 0.035, 0.10, skin.accent, true);
      // Mâner bolt-action lateral
      const boltShift = recoil > 0.15 ? -Math.sin(recoil * Math.PI) * 0.07 : 0;
      add(-0.09, 0.03, 0.02 + boltShift, 0.08, 0.03, 0.03, '#E2E8F0', true);
      return {
        boxes,
        muzzleLocal: { x: 0, y: 0.015, z: 1.02 },
        flashScale: 1.4,
        flashColor: skin.accent,
      };
    }

    if (wid === 'mp5') {
      // Pat compact & mâner
      add(0, -0.06, -0.22, 0.11, 0.15, 0.24, skin.bodyDark);
      add(0, -0.18, -0.06, 0.10, 0.20, 0.11, skin.bodyDark);
      // Încărcător curbat 3D (2 segmente înclinate)
      add(0, -0.17, 0.18, 0.08, 0.16, 0.10, '#1E293B');
      add(0, -0.30, 0.22, 0.078, 0.14, 0.095, '#1E293B');
      add(0, -0.22, 0.20, 0.088, 0.04, 0.06, skin.accent, true);
      // Receiver principal + Handguard frontal
      add(0, -0.01, 0.12, 0.14, 0.15, 0.46, skin.body);
      add(0, -0.01, 0.15, 0.152, 0.032, 0.40, skin.accent, true);
      add(0, -0.02, 0.42, 0.12, 0.12, 0.22, skin.bodyDark);
      // Amortizor / țeavă frontală
      add(0, 0.0, 0.62, 0.07, 0.07, 0.22, '#0F172A');
      // Vizor Holografic (Holo Sight) 3D pătrățos deasupra
      add(0, 0.12, 0.10, 0.12, 0.10, 0.18, skin.bodyDark);
      add(0, 0.12, 0.10, 0.08, 0.055, 0.19, skin.accent, true);
      return {
        boxes,
        muzzleLocal: { x: 0, y: 0.0, z: 0.76 },
        flashScale: 1.12,
        flashColor: skin.accent,
      };
    }

    if (wid === 'minigun') {
      // Carcasă motor grea + tambur muniție 100 gloanțe
      add(0, -0.04, 0.04, 0.24, 0.24, 0.44, skin.body);
      add(0, -0.22, 0.06, 0.22, 0.20, 0.26, skin.bodyDark);
      add(0, -0.22, 0.06, 0.232, 0.05, 0.18, skin.accent, true);
      // Mâner superior tip Vulcan
      add(0, 0.16, 0.04, 0.05, 0.05, 0.34, '#1E293B');
      add(0, 0.10, -0.11, 0.05, 0.12, 0.05, '#1E293B');
      add(0, 0.10, 0.19, 0.05, 0.12, 0.05, '#1E293B');
      // 6 Țevi 3D rotative în jurul axului central!
      const spin = state.minigunSpinAngle || 0;
      const ringR = 0.072;
      for (let i = 0; i < 6; i++) {
        const a = spin + (Math.PI * 2 * i) / 6;
        const bx = Math.cos(a) * ringR;
        const by = -0.03 + Math.sin(a) * ringR;
        add(bx, by, 0.54, 0.042, 0.042, 0.62, i % 2 === 0 ? '#475569' : '#334155', true);
      }
      // Coliere de fixare ale țevilor rotative
      add(0, -0.03, 0.46, 0.21, 0.21, 0.07, skin.bodyDark);
      add(0, -0.03, 0.74, 0.20, 0.20, 0.07, skin.bodyDark);
      add(0, -0.03, 0.74, 0.212, 0.05, 0.04, skin.accent, true);
      return {
        boxes,
        muzzleLocal: { x: 0, y: -0.03, z: 0.88 },
        flashScale: 1.5,
        flashColor: '#FF9F1C',
      };
    }

    // SLOT 5: QUAD ROCKET LAUNCHER 3D (4 țevi distincte în aranjament 2×2 + indicatori rachete încărcate!)
    const rocketsLoaded =
      state.mode === 'training' || state.mode === 'tutorial'
        ? 4
        : state.ammo?.rocket ?? 4;

    // Mâner inferior + suport posterior
    add(0, -0.22, 0.04, 0.10, 0.20, 0.12, skin.bodyDark);

    // 4 Țevi lungi distincte 3D în aranjament 2×2 (vizibile clar din perspectiva FPS!)
    const tubeOffsets = [
      [-0.088, 0.088],
      [0.088, 0.088],
      [-0.088, -0.088],
      [0.088, -0.088],
    ];
    tubeOffsets.forEach(([tx, ty], idx) => {
      // Tubul individual lung al fiecărei rachete
      add(tx, ty, 0.20, 0.132, 0.132, 0.86, idx % 2 === 0 ? skin.body : skin.bodyLight);
      // Capac posterior cu LED de încărcare (verde/auriu = rachetă încărcată, închis = trasă)
      add(tx, ty, -0.24, 0.095, 0.095, 0.04, idx < rocketsLoaded ? '#FACC15' : '#0F172A', true);
      // Gură frontală + ogivă roșie dacă racheta e încărcată
      if (idx < rocketsLoaded) {
        add(tx, ty, 0.65, 0.075, 0.075, 0.09, '#FF3B5C', true);
      }
    });

    // Coliere metalice de prindere ale celor 4 țevi (față, mijloc, spate)
    add(0, 0.0, -0.06, 0.35, 0.35, 0.08, skin.bodyDark);
    add(0, 0.0, 0.24, 0.355, 0.355, 0.10, skin.bodyDark);
    add(0, 0.0, 0.24, 0.368, 0.055, 0.06, skin.accent, true);
    add(0, 0.0, 0.56, 0.35, 0.35, 0.08, '#0F172A');

    // Modul optic Lock-On montat lateral-sus stânga
    add(-0.22, 0.11, 0.22, 0.11, 0.13, 0.24, skin.bodyDark);
    add(-0.22, 0.11, 0.35, 0.07, 0.07, 0.04, '#FACC15', true);

    return {
      boxes,
      muzzleLocal: { x: 0, y: 0.0, z: 0.72 },
      flashScale: 1.7,
      flashColor: '#FACC15',
    };
  }

  /** Muzzle flash geometric stilizat */
  _drawMuzzleFlash(ctx, x, y, scale, accent) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? 44 : 18;
      const a = (Math.PI / 4) * i;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#FFFBEB';
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** Săgeată discretă la marginea ecranului pentru Golden, Aeronave Militare sau Mini-Boss off-screen */
  _renderOffscreenIndicators(ctx, state) {
    const t = state.elapsed;
    for (const target of state.targets) {
      const isGolden = target.typeId === 'golden';
      const isAir = target.isMilitaryAir;
      const isBoss = target.isBoss;
      if (!isGolden && !isAir && !isBoss) continue;

      const plane = DEPTH_PLANES[target.depth];
      const sx = this.worldToScreenX(target.wx, plane.parallax, state.camX);

      if (sx < -20 || sx > this.viewW + 20) {
        const isLeft = sx < 0;
        const ix = isLeft ? 40 : this.viewW - 40;
        const iy = Math.max(120, Math.min(this.viewH - 140, target.wy));
        const pulse = 1 + Math.sin(t * 10) * 0.14;

        ctx.save();
        ctx.translate(ix, iy);
        ctx.scale(pulse, pulse);
        ctx.fillStyle = isBoss ? '#991B1B' : isGolden ? '#FFD700' : '#FF3B5C';
        ctx.strokeStyle = isBoss ? '#FFD700' : '#090D16';
        ctx.lineWidth = 3;
        ctx.beginPath();
        if (isLeft) {
          ctx.moveTo(-22, 0);
          ctx.lineTo(14, -18);
          ctx.lineTo(14, 18);
        } else {
          ctx.moveTo(22, 0);
          ctx.lineTo(-14, -18);
          ctx.lineTo(-14, 18);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isGolden ? '#090D16' : '#FFFFFF';
        ctx.font = '900 13px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(isBoss ? '☠' : isGolden ? '★' : '✈', isLeft ? 2 : -2, 4.5);
        ctx.restore();
      }
    }
  }

  /** Crosshair dinamic (4 arme), Hitmarker X și Bară Circulară de Reîncărcare lângă cursor */
  _renderCursorUI(ctx, state) {
    const x = state.mouseX;
    const y = state.mouseY;
    const weapon = WEAPONS[state.activeWeaponId] || WEAPONS.pistol;

    // 1. Crosshair (când NU suntem în optică/ADS)
    if (!state.isScoped) {
      const wid = state.activeWeaponId;
      const spread = (wid === 'minigun' ? 18 : wid === 'sniper' ? 14 : wid === 'mp5' ? 10 : 8) + state.recoilAmount * 14;
      const len = wid === 'sniper' ? 13 : wid === 'minigun' ? 11 : 9;
      // Feedback vizual subtil în modul Touch Auto-Fire când un inamic valid este sub crosshair
      const autoLocked = Boolean(state.autoFireLocked);
      const color = autoLocked ? '#FF3B5C' : weapon.accent;

      ctx.save();
      ctx.lineCap = 'square';

      if (wid === 'minigun' || autoLocked) {
        ctx.strokeStyle = '#090D16';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(x, y, spread + 2, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, spread + 2, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 5;
      this._strokeCrosshairLines(ctx, x, y, spread, len);

      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      this._strokeCrosshairLines(ctx, x, y, spread, len);

      ctx.fillStyle = autoLocked ? '#FF9F1C' : '#FFFFFF';
      ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
      ctx.restore();
    }

    // 2. Hitmarker dinamic (X alb pe lovitură normală, X auriu/roșu pe Bullseye/Headshot)
    if (state.hitmarkerTimer > 0) {
      const ratio = state.hitmarkerTimer / GAME_CONSTANTS.HITMARKER_DURATION;
      const isCrit = state.hitmarkerType === 'crit' || state.hitmarkerType === 'golden';
      const isPenalty = state.hitmarkerType === 'penalty';
      const inner = (isCrit ? 8 : 6) + (1 - ratio) * 4;
      const outer = (isCrit ? 22 : 16) + (1 - ratio) * 5;
      const hmColor = isPenalty
        ? '#FF3B5C'
        : state.hitmarkerType === 'golden'
        ? '#FFD700'
        : isCrit
        ? '#FF3B5C'
        : '#FFFFFF';

      ctx.save();
      ctx.globalAlpha = Math.min(1, ratio * 1.4);
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = isCrit ? 6 : 5;
      this._strokeHitmarkerX(ctx, x, y, inner, outer);

      ctx.strokeStyle = hmColor;
      ctx.lineWidth = isCrit ? 3.2 : 2.5;
      this._strokeHitmarkerX(ctx, x, y, inner, outer);
      ctx.restore();
    }

    // 3. Bară circulară de progres pentru reîncărcare lângă cursor
    if (state.isReloading) {
      const rx = x + 32;
      const ry = y + 28;
      const r = 14;
      ctx.save();
      ctx.fillStyle = 'rgba(14, 19, 32, 0.85)';
      ctx.beginPath();
      ctx.arc(rx, ry, r + 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(rx, ry, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = weapon.accent;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(rx, ry, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * state.reloadProgress);
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 10px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('R', rx, ry + 3.5);
      ctx.restore();
    }
  }

  _strokeCrosshairLines(ctx, x, y, spread, len) {
    ctx.beginPath();
    ctx.moveTo(x - spread - len, y);
    ctx.lineTo(x - spread, y);
    ctx.moveTo(x + spread, y);
    ctx.lineTo(x + spread + len, y);
    ctx.moveTo(x, y - spread - len);
    ctx.lineTo(x, y - spread);
    ctx.moveTo(x, y + spread);
    ctx.lineTo(x, y + spread + len);
    ctx.stroke();
  }

  _strokeHitmarkerX(ctx, x, y, inner, outer) {
    ctx.beginPath();
    ctx.moveTo(x - outer, y - outer);
    ctx.lineTo(x - inner, y - inner);
    ctx.moveTo(x + outer, y - outer);
    ctx.lineTo(x + inner, y - inner);
    ctx.moveTo(x - outer, y + outer);
    ctx.lineTo(x - inner, y + inner);
    ctx.moveTo(x + outer, y + outer);
    ctx.lineTo(x + inner, y + inner);
    ctx.stroke();
  }

  /** Confetti pătrate animate pentru ecranul de Victorie */
  _renderVictoryConfetti(ctx, confetti) {
    for (const c of confetti) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-c.w / 2, -c.h / 2, c.w, c.h);
      ctx.restore();
    }
  }
}
