/**
 * DRAGOS RIVALS — Sistem Opțional de Aim Assist & Auto-Fire (EXCLUSIV Android / Touch)
 * Nu rulează și nu modifică niciodată comportamentul pe PC (tastatură + mouse).
 * Reutilizează obiecte pre-alocate pentru 0 alocări per frame (fără GC stutter pe mobil).
 */

import { DEPTH_PLANES, GAME_CONSTANTS, WEAPONS } from './config.js';

/**
 * Configurație centralizată pentru reglaje rapide de Aim Assist, Auto-Fire & Sensibilitate Touch.
 */
export const TOUCH_AIM_CONFIG = {
  STORAGE_KEY: 'dragos_rivals_touch_settings',

  // Setări implicite pe Android / Touch
  DEFAULTS: {
    sensitivity: 1.0,            // 0.4 .. 2.0
    aimAssistLevel: 'medium',    // 'off' | 'light' | 'medium'
    fireMode: 'manual',          // 'manual' | 'autofire'
    sniperAutoFireAdsOnly: true, // Pentru Sniper: Auto-Fire doar când luneta (ADS) e activă
  },

  // Multiplicatori de sensibilitate în modul Lunetă / ADS (în funcție de optica armei)
  ADS_SENSITIVITY_MULT: {
    reflex: 0.72,
    heavy: 0.76,
    launcher: 0.68,
    holo: 0.62,
    sniper: 0.42,
  },

  // Preseturi Aim Assist (echilibrate, naturale, fără efect de aimbot)
  ASSIST_PRESETS: {
    off: {
      slowdownRadiusPx: 0,
      slowdownMult: 1.0,
      magnetRadiusPx: 0,
      magnetMaxSpeedPx: 0,
      adsSnapRadiusPx: 0,
      adsSnapDuration: 0,
      adsSnapStrength: 0,
    },
    light: {
      slowdownRadiusPx: 54,      // ~4° con de fricțiune în jurul hitbox-ului
      slowdownMult: 0.66,        // Reduce temporar viteza degetului la 66% pe țintă
      magnetRadiusPx: 74,        // Con fin de atracție spre trunchi
      magnetMaxSpeedPx: 145,     // Plafonat (echivalent ~22–28 deg/s)
      adsSnapRadiusPx: 92,       // ~6.5° con la activarea ADS
      adsSnapDuration: 0.12,     // 120 ms tranziție fluidă
      adsSnapStrength: 0.55,
    },
    medium: {
      slowdownRadiusPx: 68,      // ~5.5° con de fricțiune
      slowdownMult: 0.56,        // Reduce temporar sensibilitatea la 56% pe țintă
      magnetRadiusPx: 96,        // Con moderat de magnetism
      magnetMaxSpeedPx: 225,     // Plafonat (echivalent ~32–40 deg/s)
      adsSnapRadiusPx: 115,      // ~8° con la activarea ADS
      adsSnapDuration: 0.135,    // 135 ms tranziție fluidă
      adsSnapStrength: 0.72,
    },
  },

  // Atenuare putere magnetism în funcție de planul de adâncime (distanța efectivă)
  DISTANCE_FALLOFF: {
    near: 1.0,
    mid: 0.84,
    far: 0.58,
    skyline: 0.40,
  },

  // Parametri Auto-Fire (Humanization & stabilitate)
  AUTO_FIRE: {
    confirmDelaySec: 0.135,      // 135 ms confirmare anti-foc accidental la trecerea peste țintă
    graceWindowSec: 0.105,       // 105 ms fereastră de grație la pierderea scurtă a țintei
    hitboxTolerance: 1.06,       // Toleranță minimă (spherecast echivalent)
    sniperStabilizeDelaySec: 0.16, // Extra stabilizare pentru Sniper
  },
};

export class TouchAimAssist {
  constructor() {
    this.settings = this.loadSettings();

    // Stare ADS Snap (interpolare scurtă 100–150 ms)
    this.snapActive = false;
    this.snapTargetId = null;
    this.snapTimer = 0;
    this.snapDuration = 0.13;
    this.snapStartX = 0;
    this.snapStartY = 0;

    // Stare Auto-Fire
    this.autoFireHoverTimer = 0;
    this.autoFireGraceTimer = 0;
    this.autoFireLocked = false;
    this.autoFireTargetId = null;

    // Obiecte scratch pre-alocate (zero GC per frame)
    this._aimResult = { dx: 0, dy: 0, slowed: false };
    this._bestCandidate = {
      found: false,
      target: null,
      torsoX: 0,
      torsoY: 0,
      dist: 0,
    };
  }

  /** Încarcă preferințele salvate în localStorage */
  loadSettings() {
    const base = { ...TOUCH_AIM_CONFIG.DEFAULTS };
    try {
      const raw = localStorage.getItem(TOUCH_AIM_CONFIG.STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed.sensitivity === 'number') {
          base.sensitivity = Math.max(0.4, Math.min(2.0, parsed.sensitivity));
        }
        if (parsed.aimAssistLevel in TOUCH_AIM_CONFIG.ASSIST_PRESETS) {
          base.aimAssistLevel = parsed.aimAssistLevel;
        }
        if (parsed.fireMode === 'manual' || parsed.fireMode === 'autofire') {
          base.fireMode = parsed.fireMode;
        }
        if (typeof parsed.sniperAutoFireAdsOnly === 'boolean') {
          base.sniperAutoFireAdsOnly = parsed.sniperAutoFireAdsOnly;
        }
      }
    } catch {
      // Folosește valorile implicite
    }
    return base;
  }

  /** Salvează setările în localStorage */
  saveSettings(partial = null) {
    if (partial) {
      Object.assign(this.settings, partial);
    }
    try {
      localStorage.setItem(TOUCH_AIM_CONFIG.STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignoră erorile de storage
    }
  }

  /** Resetează stările tranzitorii (la schimbare nivel, pauză sau ieșire din joc) */
  reset() {
    this.snapActive = false;
    this.snapTargetId = null;
    this.snapTimer = 0;
    this.autoFireHoverTimer = 0;
    this.autoFireGraceTimer = 0;
    this.autoFireLocked = false;
    this.autoFireTargetId = null;
  }

  /** Multiplicatorul efectiv de sensibilitate (include reducerea automată în modul ADS/Lunetă) */
  getEffectiveSensitivity(weaponId, isScoped) {
    let sens = this.settings.sensitivity;
    if (isScoped) {
      const weapon = WEAPONS[weaponId];
      const mult = weapon ? TOUCH_AIM_CONFIG.ADS_SENSITIVITY_MULT[weapon.opticType] || 0.65 : 0.65;
      sens *= mult;
    }
    return sens;
  }

  /**
   * Verifică Line-of-Sight (LoS) liber către o țintă în punctul (px, py) virtual.
   * Nu atrage și nu trage niciodată prin obstacole/cutii sau prin ținte prietenoase (NO SHOOT).
   */
  hasLineOfSight(game, target, px, py) {
    if (!target || target.isPenalty) return false;

    // 1. Țintele pop-up sau window ascunse sub obstacol nu au LoS
    if ((target.behavior === 'popup' || target.behavior === 'window') && target.reveal < 0.30) {
      return false;
    }
    if (target.behavior === 'popup' && target.coverTopY && py > target.coverTopY + 2) {
      return false;
    }

    const targetPlane = DEPTH_PLANES[target.depth];
    if (!targetPlane) return false;
    const targetZ = targetPlane.zOrder;
    const camX = game.camX;
    const renderer = game.renderer;

    // 2. Verificăm obstacolele (cutii/ziduri/rampe) de pe planuri MAI APROPIATE decât ținta
    if (targetZ < DEPTH_PLANES.mid.zOrder) {
      const midSlots = game.coverSlots.mid;
      const pMid = DEPTH_PLANES.mid.parallax;
      for (let i = 0; i < midSlots.length; i++) {
        const s = midSlots[i];
        const sx = renderer.worldToScreenX(s.wx, pMid, camX);
        const halfW = s.w * 0.5;
        if (px >= sx - halfW && px <= sx + halfW && py >= s.topY && py <= s.topY + s.h) {
          return false;
        }
      }
    }

    if (targetZ < DEPTH_PLANES.near.zOrder) {
      const nearSlots = game.coverSlots.near;
      const pNear = DEPTH_PLANES.near.parallax;
      for (let i = 0; i < nearSlots.length; i++) {
        const s = nearSlots[i];
        const sx = renderer.worldToScreenX(s.wx, pNear, camX);
        const halfW = s.w * 0.5;
        if (px >= sx - halfW && px <= sx + halfW && py >= s.topY && py <= s.topY + s.h) {
          return false;
        }
      }
    }

    // 3. Verificăm să nu existe o țintă de penalizare (Friendly Shield / Elicopter Medical) în fața punctului
    const targets = game.targets;
    for (let i = 0; i < targets.length; i++) {
      const other = targets[i];
      if (!other.isPenalty) continue;
      const oPlane = DEPTH_PLANES[other.depth];
      if (!oPlane || oPlane.zOrder < targetZ) continue;
      const osx = renderer.worldToScreenX(other.wx, oPlane.parallax, camX);
      const osy = other.wy;
      const ow = other.width * oPlane.scale * 0.55;
      const oh = other.height * oPlane.scale * 0.55;
      if (px >= osx - ow && px <= osx + ow && py >= osy - oh && py <= osy + oh) {
        return false;
      }
    }

    return true;
  }

  /** Calculează punctul central al trunchiului (torso/chest) unei ținte — NICIODATĂ direct pe cap */
  _computeTorsoPoint(game, target, out) {
    const plane = DEPTH_PLANES[target.depth];
    const sx = game.renderer.worldToScreenX(target.wx, plane.parallax, game.camX);
    const scale = plane.scale;
    const h = target.height * scale;

    // Pentru roboțeii humanoizi, centrul pieptului este ușor sub centrul geometric (evită aimbot pe cap)
    let torsoY = target.wy;
    if (
      target.typeId === 'popup_near' ||
      target.typeId === 'popup_mid' ||
      target.typeId === 'popup_far' ||
      target.typeId === 'patrol'
    ) {
      torsoY = target.wy + h * 0.05;
      if (target.coverTopY) {
        torsoY = Math.min(torsoY, target.coverTopY - 8);
      }
    }

    out.torsoX = sx;
    out.torsoY = torsoY;
  }

  /** Găsește cel mai apropiat inamic valid (cu LoS liber) într-un con maxim (în pixeli virtuali) */
  _findClosestValidEnemy(game, refX, refY, maxRadiusPx) {
    const cand = this._bestCandidate;
    cand.found = false;
    cand.target = null;
    cand.dist = maxRadiusPx;

    const targets = game.targets;
    const viewW = game.viewW;
    const viewH = game.viewH;
    const zoomScale = game.isScoped ? WEAPONS[game.activeWeaponId]?.zoomFactor || 1.0 : 1.0;
    const effectiveRadius = maxRadiusPx / Math.sqrt(zoomScale);

    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];
      if (target.isPenalty) continue;

      const plane = DEPTH_PLANES[target.depth];
      if (!plane) continue;
      const sx = game.renderer.worldToScreenX(target.wx, plane.parallax, game.camX);
      if (sx < -20 || sx > viewW + 20 || target.wy < -20 || target.wy > viewH + 20) continue;

      // Calcul trunchi
      const h = target.height * plane.scale;
      let torsoY = target.wy;
      if (
        target.typeId === 'popup_near' ||
        target.typeId === 'popup_mid' ||
        target.typeId === 'popup_far' ||
        target.typeId === 'patrol'
      ) {
        torsoY = target.wy + h * 0.05;
        if (target.coverTopY) torsoY = Math.min(torsoY, target.coverTopY - 8);
      }

      const d = Math.hypot(sx - refX, torsoY - refY);
      if (d > effectiveRadius || d >= cand.dist) continue;

      if (!this.hasLineOfSight(game, target, sx, torsoY)) continue;

      cand.found = true;
      cand.target = target;
      cand.torsoX = sx;
      cand.torsoY = torsoY;
      cand.dist = d;
    }

    return cand;
  }

  /**
   * Declanșează un ADS Snap scurt și fluid (120–135 ms) la activarea lunetei/opticii,
   * DOAR dacă un inamic valid cu LoS liber se află deja în conul apropiat.
   */
  onEnterADS(game) {
    const preset = TOUCH_AIM_CONFIG.ASSIST_PRESETS[this.settings.aimAssistLevel];
    if (!preset || preset.adsSnapRadiusPx <= 0) return;

    const cand = this._findClosestValidEnemy(game, game.mouseX, game.mouseY, preset.adsSnapRadiusPx);
    if (!cand.found) return;

    this.snapActive = true;
    this.snapTargetId = cand.target.id;
    this.snapTimer = 0;
    this.snapDuration = preset.adsSnapDuration;
    this.snapStartX = game.mouseX;
    this.snapStartY = game.mouseY;
  }

  /**
   * Procesează input-ul de țintire (rawDx, rawDy) și aplică:
   * 1) ADS Snap scurt dacă este în desfășurare
   * 2) Aim Slowdown (fricțiune pe țintă)
   * 3) Soft Magnetism spre trunchiul inamicului (DOAR când jucătorul mișcă camera/ținta!)
   */
  processAim(game, dt, rawDx, rawDy, playerIsMoving) {
    const res = this._aimResult;
    res.dx = rawDx;
    res.dy = rawDy;
    res.slowed = false;

    const preset = TOUCH_AIM_CONFIG.ASSIST_PRESETS[this.settings.aimAssistLevel];
    if (!preset || this.settings.aimAssistLevel === 'off') {
      this.snapActive = false;
      return res;
    }

    // 1. Procesare ADS Snap fluid (100–150 ms)
    if (this.snapActive) {
      if (!game.isScoped) {
        this.snapActive = false;
      } else {
        const target = game.targets.find((t) => t.id === this.snapTargetId);
        if (!target || target.isPenalty) {
          this.snapActive = false;
        } else {
          this._computeTorsoPoint(game, target, this._bestCandidate);
          const tx = this._bestCandidate.torsoX;
          const ty = this._bestCandidate.torsoY;
          if (!this.hasLineOfSight(game, target, tx, ty)) {
            this.snapActive = false;
          } else {
            this.snapTimer += dt;
            const tNorm = Math.min(1, this.snapTimer / this.snapDuration);
            // Smoothstep easing pentru senzație naturală
            const ease = tNorm * tNorm * (3 - 2 * tNorm);
            const desiredX = this.snapStartX + (tx - this.snapStartX) * preset.adsSnapStrength * ease;
            const desiredY = this.snapStartY + (ty - this.snapStartY) * preset.adsSnapStrength * ease;
            res.dx += (desiredX - game.mouseX) * 0.45;
            res.dy += (desiredY - game.mouseY) * 0.45;
            if (tNorm >= 1) this.snapActive = false;
          }
        }
      }
    }

    // 2. Căutăm cel mai apropiat inamic valid cu LoS liber
    const maxCheck = Math.max(preset.slowdownRadiusPx, preset.magnetRadiusPx);
    const cand = this._findClosestValidEnemy(game, game.mouseX, game.mouseY, maxCheck);
    if (!cand.found) return res;

    // 2a. Aim Slowdown (fricțiune pe țintă)
    if (cand.dist <= preset.slowdownRadiusPx) {
      res.dx *= preset.slowdownMult;
      res.dy *= preset.slowdownMult;
      res.slowed = true;
    }

    // 2b. Soft Magnetism — activat STRICT când jucătorul este în mișcare!
    if (playerIsMoving && cand.dist <= preset.magnetRadiusPx && cand.dist > 3) {
      const falloff = TOUCH_AIM_CONFIG.DISTANCE_FALLOFF[cand.target.depth] ?? 0.6;
      // Cu cât suntem mai aproape de centru, corecția este mai fină (nu sare brusc)
      const coneWeight = 1 - cand.dist / preset.magnetRadiusPx;
      const pullSpeed = preset.magnetMaxSpeedPx * falloff * (0.35 + 0.65 * coneWeight);
      const maxStep = Math.min(cand.dist * 0.45, pullSpeed * dt);

      const nx = (cand.torsoX - game.mouseX) / cand.dist;
      const ny = (cand.torsoY - game.mouseY) / cand.dist;
      res.dx += nx * maxStep;
      res.dy += ny * maxStep;
    }

    return res;
  }

  /**
   * Actualizează modul opțional Auto-Fire (exclusiv pe Android / Touch).
   * Returnează true dacă trebuie declanșat un foc în acest frame.
   */
  updateAutoFire(game, dt, manualFireHeld) {
    if (this.settings.fireMode !== 'autofire') {
      this.autoFireHoverTimer = 0;
      this.autoFireGraceTimer = 0;
      this.autoFireLocked = false;
      this.autoFireTargetId = null;
      return false;
    }

    const weapon = WEAPONS[game.activeWeaponId];
    if (!weapon) return false;

    // Nu tragem în timpul reîncărcării
    if (game.isReloading) {
      this.autoFireLocked = false;
      this.autoFireHoverTimer = 0;
      return false;
    }

    // Pentru Sniper, dacă opțiunea este activă, Auto-Fire funcționează doar cu Luneta (ADS)
    if (weapon.id === 'sniper' && this.settings.sniperAutoFireAdsOnly && !game.isScoped) {
      this.autoFireLocked = false;
      this.autoFireHoverTimer = 0;
      this.autoFireGraceTimer = 0;
      return false;
    }

    const aimX = game.isScoped ? game.mouseX + game.scopeSwayX : game.mouseX;
    const aimY = game.isScoped ? game.mouseY + game.scopeSwayY : game.mouseY;

    // Verificăm dacă există un inamic valid exact sub crosshair (cu LoS liber și fără penalizare în față!)
    const hitTarget = this._raycastAutoFireTarget(game, aimX, aimY);

    if (hitTarget) {
      this.autoFireLocked = true;
      this.autoFireTargetId = hitTarget.id;
      this.autoFireGraceTimer = TOUCH_AIM_CONFIG.AUTO_FIRE.graceWindowSec;
      this.autoFireHoverTimer += dt;
    } else {
      if (this.autoFireGraceTimer > 0) {
        this.autoFireGraceTimer = Math.max(0, this.autoFireGraceTimer - dt);
        // Menținem fereastra de grație doar pe arme automate pentru continuitate lină
        if (!weapon.automatic) {
          this.autoFireLocked = false;
          this.autoFireHoverTimer = 0;
          return false;
        }
      } else {
        this.autoFireLocked = false;
        this.autoFireTargetId = null;
        this.autoFireHoverTimer = 0;
        return false;
      }
    }

    // Dacă jucătorul ține deja apăsat butonul manual Fire, lăsăm controlul manual prioritar
    if (manualFireHeld) return false;

    // Delay de confirmare anti-foc accidental (135 ms, sau 160 ms pe Sniper)
    const requiredDelay =
      weapon.id === 'sniper'
        ? TOUCH_AIM_CONFIG.AUTO_FIRE.sniperStabilizeDelaySec
        : TOUCH_AIM_CONFIG.AUTO_FIRE.confirmDelaySec;

    if (this.autoFireHoverTimer < requiredDelay) return false;

    // Dacă încărcătorul e gol în Campanie, declanșăm auto-reload curat
    if (!game._isInfiniteAmmo() && game.ammo[weapon.id] <= 0) {
      game.startReload();
      return false;
    }

    // Respectăm cadența naturală a armei
    return game.fireCooldown <= 0;
  }

  /** Raycast 2.5D optimizat (zero alocări) sub crosshair pentru Auto-Fire */
  _raycastAutoFireTarget(game, aimX, aimY) {
    const targets = game.targets;
    const tol = TOUCH_AIM_CONFIG.AUTO_FIRE.hitboxTolerance;
    const gen = GAME_CONSTANTS.HITBOX_GENEROSITY * tol;
    let bestTarget = null;
    let bestZ = -1;

    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];
      const plane = DEPTH_PLANES[target.depth];
      if (!plane) continue;

      if ((target.behavior === 'popup' || target.behavior === 'window') && target.reveal < 0.30) {
        continue;
      }

      const sx = game.renderer.worldToScreenX(target.wx, plane.parallax, game.camX);
      const sy = target.wy;
      const w = target.width * plane.scale;
      const h = target.height * plane.scale;

      if (target.behavior === 'popup' && target.coverTopY && aimY > target.coverTopY + 3) {
        continue;
      }

      const halfW = (w * gen) * 0.5;
      const halfH = (h * gen) * 0.5;

      if (aimX < sx - halfW || aimX > sx + halfW || aimY < sy - halfH || aimY > sy + halfH) {
        continue;
      }

      const zScore = plane.zOrder * 2 + (target.behavior === 'popup' ? 0 : 1);
      if (zScore > bestZ) {
        bestZ = zScore;
        bestTarget = target;
      }
    }

    // Dacă cea mai apropiată țintă sub crosshair este de penalizare (NO SHOOT), NU trage!
    if (!bestTarget || bestTarget.isPenalty) return null;

    // Verificăm LoS liber față de obstacolele din prim-plan
    if (!this.hasLineOfSight(game, bestTarget, aimX, aimY)) return null;

    return bestTarget;
  }
}
