/**
 * DRAGOS RIVALS — Motorul principal de joc
 * Suportă 10 nivele de Campanie, Mod Antrenament (timp & muniție nelimitate),
 * Mod Tutorial interactiv, 4 arme (Pistol, Sniper, MP5, Minigun) cu optici realiste,
 * 6 skin-uri deblocate progresiv (la fiecare 2 nivele) și ținte militare aeriene rare.
 */

import {
  DEPTH_PLANES,
  GAME_CONSTANTS,
  LEVELS,
  TARGET_TYPES,
  WEAPONS,
  WEAPON_ORDER,
  WEAPON_SKINS,
  getComboTier,
  getSkinById,
} from './config.js';
import { AudioEngine } from './audio.js';
import { GameRenderer } from './renderer.js';
import {
  detectDevice,
  isPortraitOrientation,
  requestAndroidFullscreenAndLandscape,
} from './deviceDetection.js';
import { TouchControls } from './touchControls.js';
import { TouchAimAssist } from './touchAimAssist.js';

const TUTORIAL_STEPS = [
  {
    badge: 'TUTORIAL • PASUL 1 / 7',
    title: 'Regulile Jocului & Progresie',
    text: 'DRAGOS RIVALS are 10 nivele tematice. Pentru a trece fiecare nivel, trebuie să atingi PRAGUL MINIM de puncte înainte ca timer-ul să ajungă la 0 (altfel jocul se încheie). La fiecare 2 nivele completate deblochezi un SKIN NOU pentru toate armele!',
    objective: 'Apasă „PASUL URMĂTOR” pentru a continua',
    highlightIds: ['hudTimerPanel'],
    autoComplete: true,
  },
  {
    badge: 'TUTORIAL • PASUL 2 / 7',
    title: 'Elementele de pe Ecran (HUD)',
    text: 'Sus-stânga vezi Nivelul și Scorul Total. Sus-centru este Timer-ul și bara de Prag Minim. Sus-dreapta este Combo-ul (până la x2.0 fără ratare). Jos-stânga ai cele 4 arme și muniția, iar jos-centru mini-radarul panoramic.',
    objective: 'Observă panourile evidențiate cu auriu',
    highlightIds: ['hudTopLeft', 'hudTopRight', 'hudBottomLeft', 'hudBottomCenter'],
    autoComplete: true,
  },
  {
    badge: 'TUTORIAL • PASUL 3 / 7',
    title: 'Panoramare Arenă 2.2x (Moorhuhn)',
    text: 'Arena este de 2.2x mai lată decât ecranul! Mișcă camera stânga-dreapta folosind tastele A / D (sau săgețile ← / →), ori apropiind cursorul mouse-ului de marginile laterale ale ecranului.',
    objective: 'Mișcă camera stânga sau dreapta (A / D sau mouse)',
    highlightIds: ['hudBottomCenter'],
    actionKey: 'panned',
  },
  {
    badge: 'TUTORIAL • PASUL 4 / 7',
    title: 'Pistol (1) & Țintire prin Optică (Reflex 1.25x)',
    text: 'TOATE armele au optică cu mărire realistă! Ține apăsat Click Dreapta (sau apasă Shift) pentru a privi prin vizorul Reflex 1.25x al Pistolului (+12% bonus precizie), apoi apasă Click Stânga pe ținta din față (capul = HEADSHOT +50%)!',
    objective: 'Doborâ Dummy-ul de antrenament din arenă',
    highlightIds: ['slotPistol'],
    actionKey: 'hitDummy',
  },
  {
    badge: 'TUTORIAL • PASUL 5 / 7',
    title: 'Sniper (2) & Lunetă 2.6x pe Ținte Mici Blindate',
    text: 'Apasă tasta 2 pentru Sniper și Click Dreapta / Shift pentru Luneta 2.6x! Țintele mici îndepărtate (Micro Peek & Micro Orb) au armură: Pistolul cere 2 lovituri, dar Sniperul le distruge din 1-SHOT cu +50% bonus de lunetă!',
    objective: 'Echipează Sniper (2), folosește luneta și lovește Micro Peek Bot',
    highlightIds: ['slotSniper'],
    actionKey: 'hitSniperMicro',
  },
  {
    badge: 'TUTORIAL • PASUL 6 / 7',
    title: 'Arme Automate (3-4) & Rocket Launcher (5)',
    text: 'Apasă 3 (MP5) sau 4 (Minigun) și ține apăsat Click Stânga pentru foc automat — sau apasă 5 pentru QUAD ROCKET LAUNCHER (4 rachete care urmăresc automat avioane, elicoptere și drone)! Doboară Elicopterul de antrenament!',
    objective: 'Comută pe MP5 (3), Minigun (4) sau Rocket (5) și doboară Elicopterul',
    highlightIds: ['slotMp5', 'slotMinigun', 'slotRocket'],
    actionKey: 'hitAutoAir',
  },
  {
    badge: 'TUTORIAL • PASUL 7 / 7',
    title: 'Tancuri, Ferestre, Mini-Boss & Elicopter Medical',
    text: 'Vânează roboțeii de la ferestre (+65) și Mini-Tancurile cu scut (+120). În ultimele 10–15s ale fiecărui nivel apare un MINI-BOSS care rămâne până îl dobori pentru puncte uriașe! Evită Friendly Shield (-25) și Elicopterul Medical alb cu cruce roșie (-40)!',
    objective: '✓ Tutorial complet — poți începe Campania!',
    highlightIds: [],
    autoComplete: true,
    isFinal: true,
  },
];

class DragosRivalsGame {
  constructor() {
    this.canvas = document.getElementById('gameCanvas');
    this.renderer = new GameRenderer(this.canvas);
    this.audio = new AudioEngine();
    this.deviceInfo = detectDevice();
    this.isTouchMode = this.deviceInfo.isTouchMode;
    this.ui = this._grabUI();

    // Subsisteme dedicate EXCLUSIV Android / Touch (rămân null pe PC!)
    this.touchAimAssist = this.isTouchMode ? new TouchAimAssist() : null;
    this.touchControls = null;
    this.touchFireHeld = false;
    this.autoFireLocked = false;
    this.pausedByPortrait = false;
    this.touchSettingsReturnMode = 'menu';
    this._touchDeltaScratch = { dx: 0, dy: 0 };

    // Stare principală: 'menu' | 'playing' | 'training' | 'tutorial' | 'paused' | 'levelComplete' | 'gameOver' | 'victory'
    this.mode = 'menu';
    this.pausedFromMode = 'playing';
    this.skinReturnMode = 'menu';

    this.levelIndex = 0;
    this.currentLevel = LEVELS[0];
    this.elapsed = 0;
    this.timeLeft = LEVELS[0].duration;
    this.lastCountdownSecond = 6;

    // Dimensiuni virtuale & cameră panoramică 2.2x
    this.viewW = 1280;
    this.viewH = GAME_CONSTANTS.VIRTUAL_HEIGHT;
    this.camX = 0;
    this.camVel = 0;
    this.maxCamX = 0;

    // Input
    this.mouseX = 640;
    this.mouseY = 360;
    this.mouseInside = false;
    this.keys = { left: false, right: false };
    this.leftMouseDown = false;
    this.rightMouseDown = false;
    this.shiftScopeToggle = false;

    // Arme (5 sloturi: Pistol, Sniper, MP5, Minigun, Quad Rocket Launcher)
    this.activeWeaponId = 'pistol';
    this.ammo = {
      pistol: WEAPONS.pistol.magSize,
      sniper: WEAPONS.sniper.magSize,
      mp5: WEAPONS.mp5.magSize,
      minigun: WEAPONS.minigun.magSize,
      rocket: WEAPONS.rocket.magSize,
    };
    this.fireCooldown = 0;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.reloadDuration = 1.0;
    this.reloadProgress = 0;
    this.equipProgress = 1;
    this.recoilAmount = 0;
    this.muzzleFlashTimer = 0;
    this.minigunSpinAngle = 0;
    this.lockedAirTargetId = null;

    // Optică ADS & Screen Shake
    this.isScoped = false;
    this.scopeSwayX = 0;
    this.scopeSwayY = 0;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.shakeOffsetX = 0;
    this.shakeOffsetY = 0;
    this.penaltyFlash = 0;

    // Hitmarker
    this.hitmarkerTimer = 0;
    this.hitmarkerType = 'normal';

    // Entități active
    this.coverSlots = { far: [], mid: [], near: [] };
    this.skylineBuildings = [];
    this.skylineWindows = [];
    this.targets = [];
    this.rockets = [];
    this.shockwaves = [];
    this.particles = [];
    this.popups = [];
    this.victoryConfetti = [];
    this.nextTargetId = 1;
    this.nextRocketId = 1;

    // Timere spawn & stare Mini-Boss
    this.spawnTimer = 0;
    this.goldenTimer = 14;
    this.shieldTimer = 12;
    this.militaryTimer = 20;
    this.medHeliTimer = 22;
    this.windowBotTimer = 5;
    this.minibossSpawned = false;
    this.minibossTriggerSec = 13;

    // Scor, progresie și Skin-uri persistate
    this.levelScore = 0;
    this.totalScore = 0;
    this.thresholdReached = false;
    this.comboStreak = 0;
    this.highScore = this._loadInt(GAME_CONSTANTS.HIGH_SCORE_KEY, 0);
    this.maxCompletedLevel = this._loadInt(GAME_CONSTANTS.MAX_COMPLETED_LEVEL_KEY, 0);
    this.selectedSkinId = this._loadSkinId();
    this.activeSkin = getSkinById(this.selectedSkinId);
    this.lastUnlockedSkin = null;

    // Statistici per nivel & campanie
    this.levelStats = this._freshLevelStats();
    this.campaignHistory = [];

    // Stare Tutorial
    this.tutorialStep = 0;
    this.tutorialFlags = {};
    this.tutorialCamStart = 0;

    // Inițializare
    this._handleResize();
    this._bindEvents();
    if (this.isTouchMode) {
      this._initTouchMode();
    }
    this._syncSoundButtons();
    this._updateMenuStats();
    this._centerCamera();
    this.mouseX = this.viewW * 0.5;
    this.mouseY = this.viewH * 0.5;

    this.lastFrameTime = performance.now();
    requestAnimationFrame((now) => this._loop(now));

    window.__dragosRivals = this;
  }

  _grabUI() {
    const byId = (id) => document.getElementById(id);
    return {
      hud: byId('hud'),
      hudTopLeft: byId('hudTopLeft'),
      hudTopCenter: byId('hudTopCenter'),
      hudTopRight: byId('hudTopRight'),
      hudBottomLeft: byId('hudBottomLeft'),
      hudBottomCenter: byId('hudBottomCenter'),
      hudTimerPanel: byId('hudTimerPanel'),
      hudTrainingBar: byId('hudTrainingBar'),
      hudLevelBadge: byId('hudLevelBadge'),
      hudArenaName: byId('hudArenaName'),
      hudTotalScore: byId('hudTotalScore'),
      hudTimer: byId('hudTimer'),
      hudThresholdText: byId('hudThresholdText'),
      hudThresholdFill: byId('hudThresholdFill'),
      hudThresholdBadge: byId('hudThresholdBadge'),
      hudComboBox: byId('hudComboBox'),
      hudComboMult: byId('hudComboMult'),
      hudComboStreak: byId('hudComboStreak'),
      btnHudMute: byId('btnHudMute'),
      btnHudPause: byId('btnHudPause'),

      // Butoane Training
      btnTrainArena: byId('btnTrainArena'),
      btnTrainAir: byId('btnTrainAir'),
      btnTrainTank: byId('btnTrainTank'),
      btnTrainBoss: byId('btnTrainBoss'),
      btnTrainSkins: byId('btnTrainSkins'),
      btnTrainExit: byId('btnTrainExit'),

      // 5 Sloturi arme
      slotPistol: byId('slotPistol'),
      slotSniper: byId('slotSniper'),
      slotMp5: byId('slotMp5'),
      slotMinigun: byId('slotMinigun'),
      slotRocket: byId('slotRocket'),
      ammoPanel: document.querySelector('.ammo-panel'),
      hudWeaponLabel: byId('hudWeaponLabel'),
      hudSkinTag: byId('hudSkinTag'),
      hudAmmoCount: byId('hudAmmoCount'),
      hudAmmoPips: byId('hudAmmoPips'),
      hudReloadBarWrap: byId('hudReloadBarWrap'),
      hudReloadBarFill: byId('hudReloadBarFill'),
      hudReloadPrompt: byId('hudReloadPrompt'),
      hudRadarViewport: byId('hudRadarViewport'),
      hudRadarDots: byId('hudRadarDots'),

      // Tutorial overlay
      tutorialOverlay: byId('tutorialOverlay'),
      tutStepBadge: byId('tutStepBadge'),
      tutObjective: byId('tutObjective'),
      tutTitle: byId('tutTitle'),
      tutText: byId('tutText'),
      btnTutPrev: byId('btnTutPrev'),
      btnTutNext: byId('btnTutNext'),
      btnTutExit: byId('btnTutExit'),

      // Ecrane overlay
      screenMenu: byId('screenMenu'),
      screenSkins: byId('screenSkins'),
      screenPause: byId('screenPause'),
      screenTouchSettings: byId('screenTouchSettings'),
      screenLevelComplete: byId('screenLevelComplete'),
      screenGameOver: byId('screenGameOver'),
      screenVictory: byId('screenVictory'),
      touchControlsLayer: byId('touchControlsLayer'),
      portraitOverlay: byId('portraitOverlay'),

      // Meniu
      btnPlay: byId('btnPlay'),
      btnTraining: byId('btnTraining'),
      btnTutorial: byId('btnTutorial'),
      btnSkins: byId('btnSkins'),
      btnMenuTouchSettings: byId('btnMenuTouchSettings'),
      menuHighScore: byId('menuHighScore'),
      menuActiveSkin: byId('menuActiveSkin'),
      btnMenuSound: byId('btnMenuSound'),

      // Skins modal
      skinsProgressText: byId('skinsProgressText'),
      skinsGrid: byId('skinsGrid'),
      btnSkinsClose: byId('btnSkinsClose'),

      // Pauză
      btnResume: byId('btnResume'),
      btnPauseTouchSettings: byId('btnPauseTouchSettings'),
      btnPauseSkins: byId('btnPauseSkins'),
      btnPauseRestart: byId('btnPauseRestart'),
      btnPauseMenu: byId('btnPauseMenu'),

      // Modal Setări Touch / Android
      tsSensSlider: byId('tsSensSlider'),
      tsSensValue: byId('tsSensValue'),
      tsAssistGroup: byId('tsAssistGroup'),
      tsFireModeGroup: byId('tsFireModeGroup'),
      tsSniperAdsOnly: byId('tsSniperAdsOnly'),
      btnTouchSettingsClose: byId('btnTouchSettingsClose'),

      // Nivel Complet
      lcArenaSubtitle: byId('lcArenaSubtitle'),
      lcSkinUnlock: byId('lcSkinUnlock'),
      lcSkinUnlockName: byId('lcSkinUnlockName'),
      btnEquipUnlockedSkin: byId('btnEquipUnlockedSkin'),
      lcLevelScore: byId('lcLevelScore'),
      lcTargetScore: byId('lcTargetScore'),
      lcAccuracy: byId('lcAccuracy'),
      lcHeadshots: byId('lcHeadshots'),
      lcTotalScore: byId('lcTotalScore'),
      lcNextInfo: byId('lcNextInfo'),
      btnNextLevel: byId('btnNextLevel'),

      // Game Over
      goReason: byId('goReason'),
      goLevelReached: byId('goLevelReached'),
      goLevelScore: byId('goLevelScore'),
      goTotalScore: byId('goTotalScore'),
      goHighScore: byId('goHighScore'),
      btnRetry: byId('btnRetry'),
      btnGoMenu: byId('btnGoMenu'),

      // Victorie
      vicNewRecord: byId('vicNewRecord'),
      vicSkinUnlock: byId('vicSkinUnlock'),
      btnVicEquipSkin: byId('btnVicEquipSkin'),
      vicTotalScore: byId('vicTotalScore'),
      vicAvgAccuracy: byId('vicAvgAccuracy'),
      vicTotalHits: byId('vicTotalHits'),
      vicHeadshotsAndHs: byId('vicHeadshotsAndHs'),
      vicLevelTable: byId('vicLevelTable'),
      btnVicPlayAgain: byId('btnVicPlayAgain'),
      btnVicMenu: byId('btnVicMenu'),
    };
  }

  _freshLevelStats() {
    return {
      shotsFired: 0,
      shotsHit: 0,
      headshots: 0,
      goldenHits: 0,
      penalties: 0,
      bestCombo: 0,
    };
  }

  _isActivePlayMode() {
    return this.mode === 'playing' || this.mode === 'training' || this.mode === 'tutorial';
  }

  _isInfiniteAmmo() {
    return this.mode === 'training' || this.mode === 'tutorial';
  }

  _loadInt(key, fallback = 0) {
    try {
      const val = parseInt(localStorage.getItem(key) || String(fallback), 10);
      return Number.isFinite(val) && val >= 0 ? val : fallback;
    } catch {
      return fallback;
    }
  }

  _saveInt(key, value) {
    try {
      localStorage.setItem(key, String(value));
    } catch {
      // Ignoră
    }
  }

  _loadSkinId() {
    try {
      const saved = localStorage.getItem(GAME_CONSTANTS.SELECTED_SKIN_KEY);
      const skin = getSkinById(saved);
      if (skin && this.maxCompletedLevel >= skin.unlockLevels) {
        return skin.id;
      }
    } catch {
      // Ignoră
    }
    return WEAPON_SKINS[0].id;
  }

  _saveHighScore(score) {
    if (this.mode !== 'playing') return false;
    if (score > this.highScore) {
      this.highScore = score;
      this._saveInt(GAME_CONSTANTS.HIGH_SCORE_KEY, score);
      this._updateMenuStats();
      return true;
    }
    return false;
  }

  _updateMenuStats() {
    this.ui.menuHighScore.textContent = this.highScore.toLocaleString('ro-RO');
    this.ui.menuActiveSkin.textContent = this.activeSkin.name;
  }

  _handleResize() {
    const dims = this.renderer.resize(this.deviceInfo.recommendedDprCap);
    this.viewW = dims.viewW;
    this.viewH = dims.viewH;
    this.maxCamX = this.viewW * (GAME_CONSTANTS.ARENA_WIDTH_MULTIPLIER - 1);
    this.camX = Math.max(0, Math.min(this.maxCamX, this.camX));
    this.mouseX = Math.max(0, Math.min(this.viewW, this.mouseX));
    this.mouseY = Math.max(0, Math.min(this.viewH, this.mouseY));
    this._generateCoverSlots();
    this._generateSkylineBuildings();
    if (this.isTouchMode) {
      this._checkPortraitLock();
    }
  }

  /* ========================================================================
     INIȚIALIZARE & GESTIONARE MOD ANDROID / TOUCH (EXCLUSIV MOBIL)
     ======================================================================== */

  _initTouchMode() {
    document.body.classList.add('touch-mode');
    document.body.classList.add(this.deviceInfo.isTablet ? 'touch-tablet' : 'touch-phone');

    // Blocăm meniul contextual pe long-press pe mobil
    window.addEventListener('contextmenu', (e) => e.preventDefault());

    // Deblocare audio curată la prima atingere pe ecran
    const unlockOnce = () => this.audio.unlock();
    window.addEventListener('touchstart', unlockOnce, { once: true, passive: true });
    window.addEventListener('pointerdown', unlockOnce, { once: true, passive: true });

    // Recalculare completă la rotire și redimensionare visualViewport (bara de adresă mobilă)
    window.addEventListener('orientationchange', () => {
      setTimeout(() => this._handleResize(), 120);
    });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', () => this._handleResize());
    }

    // Instanțiere controale multi-touch dedicate
    this.touchControls = new TouchControls(this.ui.touchControlsLayer, this.deviceInfo, {
      onAnyTouch: () => this.audio.unlock(),
      onFireStateChange: (isHeld, isTap) => {
        this.touchFireHeld = isHeld;
        if (isHeld && isTap && this._isActivePlayMode() && !this.pausedByPortrait) {
          this.fireShot();
        }
      },
      onToggleAds: () => {
        if (!this._isActivePlayMode() || this.pausedByPortrait || this.isReloading) return;
        this.shiftScopeToggle = !this.shiftScopeToggle;
        this._syncScopeState(true);
        if (this.isScoped && this.touchAimAssist) {
          this.touchAimAssist.onEnterADS(this);
        }
      },
      onReload: () => {
        if (!this._isActivePlayMode() || this.pausedByPortrait) return;
        this.startReload();
      },
      onSwitchWeapon: () => {
        if (!this._isActivePlayMode() || this.pausedByPortrait) return;
        const idx = WEAPON_ORDER.indexOf(this.activeWeaponId);
        this.switchWeapon(WEAPON_ORDER[(idx + 1) % WEAPON_ORDER.length]);
      },
    });

    this._bindTouchSettingsUI();
    this._syncTouchSettingsUI();
    this._checkPortraitLock();
  }

  /** Verifică orientarea Portrait pe Android/Touch: afișează overlay și pune jocul pe pauză automat */
  _checkPortraitLock() {
    if (!this.isTouchMode) return;
    const portrait = isPortraitOrientation();
    this.pausedByPortrait = portrait;
    this.ui.portraitOverlay.classList.toggle('hidden', !portrait);

    if (portrait) {
      this.touchFireHeld = false;
      this.leftMouseDown = false;
      this.touchControls?.setVisible(false);
    } else if (
      this._isActivePlayMode() &&
      this.ui.screenSkins.classList.contains('hidden') &&
      this.ui.screenTouchSettings.classList.contains('hidden')
    ) {
      this.touchControls?.setVisible(true);
    }
  }

  _bindTouchSettingsUI() {
    this.ui.btnMenuTouchSettings?.addEventListener('click', () => {
      this.audio.unlock();
      this.openTouchSettingsModal('menu');
    });

    this.ui.btnPauseTouchSettings?.addEventListener('click', () => {
      this.openTouchSettingsModal('paused');
    });

    this.ui.btnTouchSettingsClose?.addEventListener('click', () => {
      this.closeTouchSettingsModal();
    });

    this.ui.tsSensSlider?.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      if (!Number.isFinite(val)) return;
      this.touchAimAssist.saveSettings({ sensitivity: val });
      this.ui.tsSensValue.textContent = `${val.toFixed(2)}x`;
    });

    this.ui.tsAssistGroup?.querySelectorAll('.ts-seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const level = btn.dataset.assist;
        this.touchAimAssist.saveSettings({ aimAssistLevel: level });
        this._syncTouchSettingsUI();
      });
    });

    this.ui.tsFireModeGroup?.querySelectorAll('.ts-seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fm = btn.dataset.firemode;
        this.touchAimAssist.saveSettings({ fireMode: fm });
        this._syncTouchSettingsUI();
      });
    });

    this.ui.tsSniperAdsOnly?.addEventListener('change', (e) => {
      this.touchAimAssist.saveSettings({ sniperAutoFireAdsOnly: Boolean(e.target.checked) });
    });
  }

  _syncTouchSettingsUI() {
    if (!this.touchAimAssist) return;
    const s = this.touchAimAssist.settings;
    if (this.ui.tsSensSlider) {
      this.ui.tsSensSlider.value = String(s.sensitivity);
      this.ui.tsSensValue.textContent = `${s.sensitivity.toFixed(2)}x`;
    }
    this.ui.tsAssistGroup?.querySelectorAll('.ts-seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.assist === s.aimAssistLevel);
    });
    this.ui.tsFireModeGroup?.querySelectorAll('.ts-seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.firemode === s.fireMode);
    });
    if (this.ui.tsSniperAdsOnly) {
      this.ui.tsSniperAdsOnly.checked = Boolean(s.sniperAutoFireAdsOnly);
    }
  }

  openTouchSettingsModal(fromMode) {
    this.touchSettingsReturnMode = fromMode;
    this.touchControls?.setVisible(false);
    this._syncTouchSettingsUI();
    this.ui.screenTouchSettings.classList.remove('hidden');
  }

  closeTouchSettingsModal() {
    this.ui.screenTouchSettings.classList.add('hidden');
    if (this.touchSettingsReturnMode === 'paused') {
      this.ui.screenPause.classList.remove('hidden');
    } else if (this.touchSettingsReturnMode === 'menu') {
      this.ui.screenMenu.classList.remove('hidden');
    }
  }

  /** Generează clădirile de pe skyline și coordonatele exacte ale ferestrelor (pentru Window Bots!) */
  _generateSkylineBuildings() {
    const p = DEPTH_PLANES.skyline.parallax;
    const planeW = this.renderer.getPlaneWidth(p, this.viewW);
    const horizonY = 432;
    const step = 128;
    const count = Math.ceil(planeW / step) + 1;

    const buildings = [];
    const windows = [];

    for (let i = 0; i < count; i++) {
      const wx = i * step;
      const seed = (i * 37 + 13) % 100;
      const bw = 96 + (seed % 34);
      const bh = 135 + ((seed * 3) % 160);
      const by = horizonY - bh;

      const bWin = [];
      const cols = 3;
      const startY = by + 58;
      const rows = Math.min(4, Math.max(2, Math.floor((bh - 78) / 30)));
      const colStep = (bw - 24) / cols;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const wCx = wx + 12 + c * colStep + colStep * 0.5;
          const wCy = startY + r * 30;
          if (wCy > horizonY - 30) continue;
          const winObj = {
            id: `win_${i}_${r}_${c}`,
            wx: wCx,
            wy: wCy,
            w: 18,
            h: 20,
            lit: (i + r * 3 + c * 5) % 3 !== 0,
          };
          bWin.push(winObj);
          windows.push(winObj);
        }
      }

      buildings.push({ wx, by, bw, bh, windows: bWin });
    }

    this.skylineBuildings = buildings;
    this.skylineWindows = windows;
  }

  _centerCamera() {
    this.camX = this.maxCamX * 0.5;
    this.camVel = 0;
  }

  _generateCoverSlots() {
    const variants = ['crate', 'wall', 'ramp'];

    const buildPlane = (plane, count, baseW, baseH) => {
      const planeW = this.renderer.getPlaneWidth(plane.parallax, this.viewW);
      const margin = 120;
      const usableW = Math.max(400, planeW - margin * 2);
      const step = usableW / Math.max(1, count - 1);
      const slots = [];

      for (let i = 0; i < count; i++) {
        const jitter = ((i * 53) % 31) - 15;
        const wx = margin + i * step + jitter;
        const w = baseW + ((i * 19) % 36);
        const h = baseH + ((i * 13) % 16);
        slots.push({
          id: `${plane.id}_${i}`,
          wx,
          w,
          h,
          topY: plane.coverTopY,
          variant: variants[i % variants.length],
        });
      }
      return slots;
    };

    this.coverSlots = {
      far: buildPlane(DEPTH_PLANES.far, 10, 110, 62),
      mid: buildPlane(DEPTH_PLANES.mid, 10, 134, 88),
      near: buildPlane(DEPTH_PLANES.near, 8, 165, 106),
    };
  }

  _bindEvents() {
    window.addEventListener('resize', () => this._handleResize());
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('mousemove', (e) => {
      // În modul Android/Touch, crosshair-ul este controlat de zona dreaptă touch (nu de mouse sintetic)
      if (this.isTouchMode) return;
      const pt = this.renderer.clientToVirtual(e.clientX, e.clientY);
      this.mouseX = Math.max(0, Math.min(this.viewW, pt.x));
      this.mouseY = Math.max(0, Math.min(this.viewH, pt.y));
      this.mouseInside = true;
    });

    window.addEventListener('mouseleave', () => {
      this.mouseInside = false;
    });

    // Click stânga = trage (PC), Click dreapta = Optică ADS (PC)
    this.canvas.addEventListener('mousedown', (e) => {
      this.audio.unlock();
      if (this.isTouchMode) return;
      if (!this._isActivePlayMode()) return;

    // Pauză automată pe Android cât timp dispozitivul este în Portrait
    if (this.isTouchMode && this.pausedByPortrait) return;

      const pt = this.renderer.clientToVirtual(e.clientX, e.clientY);
      this.mouseX = Math.max(0, Math.min(this.viewW, pt.x));
      this.mouseY = Math.max(0, Math.min(this.viewH, pt.y));

      if (e.button === 0) {
        this.leftMouseDown = true;
        this.fireShot();
      } else if (e.button === 2) {
        e.preventDefault();
        this.rightMouseDown = true;
        this._syncScopeState(true);
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.leftMouseDown = false;
      } else if (e.button === 2) {
        this.rightMouseDown = false;
        this._syncScopeState(true);
      }
    });

    // Scroll wheel -> ciclu prin cele 4 arme
    window.addEventListener(
      'wheel',
      (e) => {
        if (!this._isActivePlayMode()) return;

    // Pauză automată pe Android cât timp dispozitivul este în Portrait
    if (this.isTouchMode && this.pausedByPortrait) return;
        if (Math.abs(e.deltaY) < 4) return;
        const idx = WEAPON_ORDER.indexOf(this.activeWeaponId);
        const dir = e.deltaY > 0 ? 1 : -1;
        const nextIdx = (idx + dir + WEAPON_ORDER.length) % WEAPON_ORDER.length;
        this.switchWeapon(WEAPON_ORDER[nextIdx]);
      },
      { passive: true }
    );

    // Tastatură
    window.addEventListener('keydown', (e) => {
      const code = e.code;

      if (code === 'KeyP' || code === 'Escape') {
        if (!this.ui.screenTouchSettings.classList.contains('hidden')) {
          this.closeTouchSettingsModal();
          return;
        }
        if (!this.ui.screenSkins.classList.contains('hidden')) {
          this.closeSkinsModal();
          return;
        }
        if (this._isActivePlayMode()) {
          this.pauseGame();
        } else if (this.mode === 'paused') {
          this.resumeGame();
        }
        return;
      }

      if (!this._isActivePlayMode()) return;

    // Pauză automată pe Android cât timp dispozitivul este în Portrait
    if (this.isTouchMode && this.pausedByPortrait) return;

      if (code === 'KeyA' || code === 'ArrowLeft') this.keys.left = true;
      if (code === 'KeyD' || code === 'ArrowRight') this.keys.right = true;
      if (code === 'Digit1') this.switchWeapon('pistol');
      if (code === 'Digit2') this.switchWeapon('sniper');
      if (code === 'Digit3') this.switchWeapon('mp5');
      if (code === 'Digit4') this.switchWeapon('minigun');
      if (code === 'Digit5') this.switchWeapon('rocket');
      if (code === 'KeyQ') {
        const idx = WEAPON_ORDER.indexOf(this.activeWeaponId);
        this.switchWeapon(WEAPON_ORDER[(idx + 1) % WEAPON_ORDER.length]);
      }
      if (code === 'KeyR') {
        this.startReload();
      }
      if ((e.key === 'Shift' || code === 'ShiftLeft' || code === 'ShiftRight') && !e.repeat) {
        if (!this.isReloading) {
          this.shiftScopeToggle = !this.shiftScopeToggle;
          this._syncScopeState(true);
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.keys.left = false;
      if (e.code === 'KeyD' || e.code === 'ArrowRight') this.keys.right = false;
    });

    window.addEventListener('blur', () => {
      this.keys.left = false;
      this.keys.right = false;
      this.leftMouseDown = false;
      this.rightMouseDown = false;
      this._syncScopeState(false);
    });

    // Butoane HUD
    this.ui.btnHudMute.addEventListener('click', (e) => {
      e.stopPropagation();
      this.audio.toggleMute();
      this._syncSoundButtons();
    });

    this.ui.btnHudPause.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this._isActivePlayMode()) this.pauseGame();
    });

    // 5 Sloturi Arme (click PC + touchstart instant pe Android fără întârziere sau blocaj)
    [
      [this.ui.slotPistol, 'pistol'],
      [this.ui.slotSniper, 'sniper'],
      [this.ui.slotMp5, 'mp5'],
      [this.ui.slotMinigun, 'minigun'],
      [this.ui.slotRocket, 'rocket'],
    ].forEach(([el, wid]) => {
      let lastSlotTouchTs = 0;
      el.addEventListener(
        'touchstart',
        (e) => {
          if (!this._isActivePlayMode()) return;
          e.preventDefault();
          e.stopPropagation();
          lastSlotTouchTs = performance.now();
          this.audio.unlock();
          this.switchWeapon(wid);
        },
        { passive: false }
      );
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        if (performance.now() - lastSlotTouchTs < 400) return;
        if (this._isActivePlayMode()) this.switchWeapon(wid);
      });
    });

    // Butoane bară Mod Antrenament
    this.ui.btnTrainArena.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.mode !== 'training') return;
      this.levelIndex = (this.levelIndex + 1) % LEVELS.length;
      this.currentLevel = LEVELS[this.levelIndex];
      this._updateAllHUD(false);
    });

    this.ui.btnTrainAir.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.mode !== 'training') return;
      const airTypes = ['war_drone', 'helicopter', 'fighter_jet'];
      const chosen = airTypes[Math.floor(Math.random() * airTypes.length)];
      this._createTarget(chosen, false);
    });

    this.ui.btnTrainTank.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.mode !== 'training') return;
      this._createTarget('mini_tank', true);
    });

    this.ui.btnTrainBoss.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.mode !== 'training') return;
      if (!this.targets.some((t) => t.isBoss)) {
        this._spawnMiniBoss();
      }
    });

    this.ui.btnTrainSkins.addEventListener('click', (e) => {
      e.stopPropagation();
      this.openSkinsModal('training');
    });

    this.ui.btnTrainExit.addEventListener('click', (e) => {
      e.stopPropagation();
      this.returnToMenu();
    });

    // Butoane Tutorial
    this.ui.btnTutPrev.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.tutorialStep > 0) this._enterTutorialStep(this.tutorialStep - 1);
    });

    this.ui.btnTutNext.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.tutorialStep >= TUTORIAL_STEPS.length - 1) {
        this.startNewCampaign();
      } else {
        this._enterTutorialStep(this.tutorialStep + 1);
      }
    });

    this.ui.btnTutExit.addEventListener('click', (e) => {
      e.stopPropagation();
      this.returnToMenu();
    });

    // Meniu Principal (pe Android solicităm automat Fullscreen + Landscape la start)
    this.ui.btnPlay.addEventListener('click', () => {
      this.audio.unlock();
      if (this.isTouchMode) requestAndroidFullscreenAndLandscape();
      this.startNewCampaign();
    });

    this.ui.btnTraining.addEventListener('click', () => {
      this.audio.unlock();
      if (this.isTouchMode) requestAndroidFullscreenAndLandscape();
      this.startTrainingMode();
    });

    this.ui.btnTutorial.addEventListener('click', () => {
      this.audio.unlock();
      if (this.isTouchMode) requestAndroidFullscreenAndLandscape();
      this.startTutorialMode();
    });

    this.ui.btnSkins.addEventListener('click', () => {
      this.audio.unlock();
      this.openSkinsModal('menu');
    });

    this.ui.btnMenuSound.addEventListener('click', () => {
      this.audio.toggleMute();
      this._syncSoundButtons();
    });

    // Modal Skin-uri
    this.ui.btnSkinsClose.addEventListener('click', () => this.closeSkinsModal());

    // Pauză
    this.ui.btnResume.addEventListener('click', () => this.resumeGame());
    this.ui.btnPauseSkins.addEventListener('click', () => this.openSkinsModal('paused'));
    this.ui.btnPauseRestart.addEventListener('click', () => {
      if (this.pausedFromMode === 'training') this.startTrainingMode();
      else if (this.pausedFromMode === 'tutorial') this.startTutorialMode();
      else this.startNewCampaign();
    });
    this.ui.btnPauseMenu.addEventListener('click', () => this.returnToMenu());

    // Nivel Complet / Game Over / Victorie
    this.ui.btnNextLevel.addEventListener('click', () => this.startLevel(this.levelIndex + 1));
    this.ui.btnEquipUnlockedSkin.addEventListener('click', () => {
      if (this.lastUnlockedSkin) {
        this.equipSkin(this.lastUnlockedSkin.id);
        this.ui.btnEquipUnlockedSkin.textContent = 'ECHIPAT ✓';
      }
    });
    this.ui.btnVicEquipSkin.addEventListener('click', () => {
      this.equipSkin('royal_gold');
      this.ui.btnVicEquipSkin.textContent = 'ECHIPAT ✓';
    });

    this.ui.btnRetry.addEventListener('click', () => this.startNewCampaign());
    this.ui.btnGoMenu.addEventListener('click', () => this.returnToMenu());
    this.ui.btnVicPlayAgain.addEventListener('click', () => this.startNewCampaign());
    this.ui.btnVicMenu.addEventListener('click', () => this.returnToMenu());
  }

  _syncSoundButtons() {
    const muted = this.audio.muted;
    this.ui.btnHudMute.textContent = muted ? '🔇' : '🔊';
    this.ui.btnMenuSound.textContent = muted ? '🔇 SUNET: OFF' : '🔊 SUNET: ON';
  }

  /* ========================================================================
     SKIN-URI ARME (Deblocate la fiecare 2 nivele completate)
     ======================================================================== */

  openSkinsModal(fromMode) {
    this.skinReturnMode = fromMode;
    this.leftMouseDown = false;
    this.rightMouseDown = false;
    this.touchFireHeld = false;
    this.isScoped = false;
    this.touchControls?.setVisible(false);
    this._renderSkinsGrid();
    this.ui.screenSkins.classList.remove('hidden');
    document.body.classList.remove('playing-cursor');
  }

  closeSkinsModal() {
    this.ui.screenSkins.classList.add('hidden');
    if (this.skinReturnMode === 'training') {
      if (!this.isTouchMode) document.body.classList.add('playing-cursor');
      if (this.isTouchMode && !this.pausedByPortrait) this.touchControls?.setVisible(true);
    }
    this._updateWeaponHUD();
    this._updateMenuStats();
  }

  equipSkin(skinId) {
    const skin = getSkinById(skinId);
    if (!skin || this.maxCompletedLevel < skin.unlockLevels) return;
    this.selectedSkinId = skin.id;
    this.activeSkin = skin;
    try {
      localStorage.setItem(GAME_CONSTANTS.SELECTED_SKIN_KEY, skin.id);
    } catch {
      // Ignoră
    }
    this.audio.playWeaponSwitch();
    this._renderSkinsGrid();
    this._updateWeaponHUD();
    this._updateMenuStats();
  }

  _renderSkinsGrid() {
    this.ui.skinsProgressText.textContent = `Nivele completate: ${this.maxCompletedLevel} / ${LEVELS.length} — Un skin nou pentru toate cele 4 arme se deblochează la fiecare 2 nivele!`;
    this.ui.skinsGrid.innerHTML = '';

    for (const skin of WEAPON_SKINS) {
      const unlocked = this.maxCompletedLevel >= skin.unlockLevels;
      const equipped = this.selectedSkinId === skin.id;

      const card = document.createElement('div');
      card.className = `skin-card ${unlocked ? 'unlocked' : 'locked'} ${equipped ? 'equipped' : ''}`;
      card.innerHTML = `
        <div class="skin-swatch-preview" style="background: ${skin.previewGrad}"></div>
        <div class="skin-card-name">${skin.name}</div>
        <div class="skin-card-desc">${skin.desc}</div>
        <span class="skin-card-status ${equipped ? 'equipped' : unlocked ? 'equip' : 'locked'}">
          ${equipped ? 'ECHIPAT ✓' : unlocked ? 'ECHIPEAZĂ' : `🔒 NIVEL ${skin.unlockLevels}`}
        </span>
      `;
      if (unlocked && !equipped) {
        card.addEventListener('click', () => this.equipSkin(skin.id));
      }
      this.ui.skinsGrid.appendChild(card);
    }
  }

  /* ========================================================================
     MODURI DE JOC: CAMPANIE (10 NIVELE), ANTRENAMENT, TUTORIAL
     ======================================================================== */

  startNewCampaign() {
    this.totalScore = 0;
    this.campaignHistory = [];
    this.victoryConfetti = [];
    this.startLevel(0);
  }

  startLevel(index) {
    this.levelIndex = Math.max(0, Math.min(LEVELS.length - 1, index));
    this.currentLevel = LEVELS[this.levelIndex];
    this.timeLeft = this.currentLevel.duration;
    this.lastCountdownSecond = 6;

    this._resetArenaSessionState();
    this.militaryTimer = Math.min(this.currentLevel.militaryCooldown * 0.72, 18);
    this.medHeliTimer = Math.min((this.currentLevel.medHeliCooldown || 999) * 0.7, 20);
    this.windowBotTimer = 3.2;
    this.minibossSpawned = false;
    // Mini-Boss apare în ultimele 10–15 secunde din fiecare nivel!
    this.minibossTriggerSec =
      GAME_CONSTANTS.MINIBOSS_SPAWN_MIN_SEC +
      Math.random() * (GAME_CONSTANTS.MINIBOSS_SPAWN_MAX_SEC - GAME_CONSTANTS.MINIBOSS_SPAWN_MIN_SEC);

    this._setScreen('playing');

    const initialCount = Math.min(4, this.currentLevel.maxConcurrent);
    for (let i = 0; i < initialCount; i++) {
      this._spawnRegularTarget(true);
    }
    this._createTarget('window_bot', true);
    this._updateAllHUD(false);
  }

  /** Mod Antrenament: fără limită de timp, fără limită de muniție, toate țintele + avioane + tancuri + boss */
  startTrainingMode() {
    this.levelIndex = 0;
    this.currentLevel = LEVELS[0];
    this.totalScore = 0;
    this._resetArenaSessionState();
    this.militaryTimer = 10;
    this.goldenTimer = 12;
    this.windowBotTimer = 3.5;

    this._setScreen('training');

    this._createTarget('popup_near', true);
    this._createTarget('popup_mid', true);
    this._createTarget('mini_tank', true);
    this._createTarget('window_bot', true);
    this._updateAllHUD(false);
  }

  /** Mod Tutorial interactiv pas cu pas */
  startTutorialMode() {
    this.levelIndex = 0;
    this.currentLevel = LEVELS[0];
    this.totalScore = 0;
    this._resetArenaSessionState();
    this.tutorialStep = 0;
    this.tutorialFlags = {};

    this._setScreen('tutorial');
    this._updateAllHUD(false);
    this._enterTutorialStep(0);
  }

  _resetArenaSessionState() {
    this.levelScore = 0;
    this.thresholdReached = false;
    this.comboStreak = 0;
    this.levelStats = this._freshLevelStats();

    this.activeWeaponId = 'pistol';
    for (const wid of WEAPON_ORDER) {
      this.ammo[wid] = WEAPONS[wid].magSize;
    }
    this.fireCooldown = 0;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.reloadProgress = 0;
    this.equipProgress = 0.25;
    this.recoilAmount = 0;
    this.muzzleFlashTimer = 0;
    this.leftMouseDown = false;
    this.rightMouseDown = false;
    this.touchFireHeld = false;
    this.shiftScopeToggle = false;
    this.isScoped = false;
    this.autoFireLocked = false;
    this.touchAimAssist?.reset();
    if (this.isTouchMode) {
      this.mouseX = this.viewW * 0.5;
      this.mouseY = this.viewH * 0.48;
    }

    this.targets = [];
    this.rockets = [];
    this.shockwaves = [];
    this.particles = [];
    this.popups = [];
    this.victoryConfetti = [];
    this.lockedAirTargetId = null;
    this.spawnTimer = 0.35;
    this.goldenTimer = Math.min(this.currentLevel.goldenCooldown * 0.72, 13);
    this.shieldTimer = Math.min(this.currentLevel.shieldCooldown * 0.65, 11);
    this.minibossSpawned = false;
    this._centerCamera();
  }

  _enterTutorialStep(stepIndex) {
    this.tutorialStep = Math.max(0, Math.min(TUTORIAL_STEPS.length - 1, stepIndex));
    const step = TUTORIAL_STEPS[this.tutorialStep];

    this._clearTutorialHighlights();
    for (const id of step.highlightIds || []) {
      const el = document.getElementById(id);
      if (el) el.classList.add('tut-highlight');
    }

    // Configurăm scena specifică fiecărui pas practic
    this.targets = [];
    if (step.actionKey === 'panned') {
      this.tutorialCamStart = this.camX;
    } else if (step.actionKey === 'hitDummy') {
      this.switchWeapon('pistol');
      this._createTarget('popup_mid', true);
      this._createTarget('popup_near', true);
    } else if (step.actionKey === 'hitSniperMicro') {
      this.switchWeapon('sniper');
      const micro = this._createTarget('micro_peek', true);
      if (micro) micro.stayTimer = 999; // Rămâne sus până exersează jucătorul
    } else if (step.actionKey === 'hitAutoAir') {
      this.switchWeapon('mp5');
      this._createTarget('helicopter', true);
    }

    this._refreshTutorialCard();
  }

  _refreshTutorialCard() {
    const step = TUTORIAL_STEPS[this.tutorialStep];
    const done = Boolean(step.autoComplete || (step.actionKey && this.tutorialFlags[step.actionKey]));

    this.ui.tutStepBadge.textContent = step.badge;
    this.ui.tutTitle.textContent = step.title;
    this.ui.tutText.textContent = step.text;
    this.ui.tutObjective.textContent = done && !step.autoComplete ? '✓ COMPLETAT! Poți trece mai departe' : step.objective;
    this.ui.tutObjective.classList.toggle('done', done);

    this.ui.btnTutPrev.classList.toggle('hidden', this.tutorialStep === 0);
    this.ui.btnTutNext.textContent = step.isFinal ? '▶ ÎNCEPE CAMPANIA' : 'PASUL URMĂTOR ▶';
  }

  _clearTutorialHighlights() {
    document.querySelectorAll('.tut-highlight').forEach((el) => el.classList.remove('tut-highlight'));
  }

  pauseGame() {
    if (!this._isActivePlayMode()) return;
    this.pausedFromMode = this.mode;
    this.keys.left = false;
    this.keys.right = false;
    this.leftMouseDown = false;
    this.rightMouseDown = false;
    this.touchFireHeld = false;
    this.shiftScopeToggle = false;
    this.isScoped = false;
    this.autoFireLocked = false;
    this.touchAimAssist?.reset();
    this._setScreen('paused');
  }

  resumeGame() {
    if (this.mode !== 'paused') return;
    this._setScreen(this.pausedFromMode);
  }

  returnToMenu() {
    this.keys.left = false;
    this.keys.right = false;
    this.leftMouseDown = false;
    this.rightMouseDown = false;
    this.touchFireHeld = false;
    this.shiftScopeToggle = false;
    this.isScoped = false;
    this.autoFireLocked = false;
    this.touchAimAssist?.reset();
    if (this.isTouchMode) {
      this.mouseX = this.viewW * 0.5;
      this.mouseY = this.viewH * 0.48;
    }
    this.targets = [];
    this.particles = [];
    this.popups = [];
    this.victoryConfetti = [];
    this.currentLevel = LEVELS[0];
    this._clearTutorialHighlights();
    this._setScreen('menu');
    this._updateMenuStats();
  }

  _setScreen(mode) {
    this.mode = mode;
    this.ui.screenMenu.classList.add('hidden');
    this.ui.screenSkins.classList.add('hidden');
    this.ui.screenPause.classList.add('hidden');
    this.ui.screenTouchSettings.classList.add('hidden');
    this.ui.screenLevelComplete.classList.add('hidden');
    this.ui.screenGameOver.classList.add('hidden');
    this.ui.screenVictory.classList.add('hidden');
    this.ui.tutorialOverlay.classList.add('hidden');

    if (mode === 'playing' || mode === 'training' || mode === 'tutorial') {
      this.ui.hud.classList.remove('hidden');
      this.ui.hud.setAttribute('aria-hidden', 'false');
      if (!this.isTouchMode) {
        document.body.classList.add('playing-cursor');
      } else {
        this.touchControls?.setVisible(!this.pausedByPortrait);
      }

      const isTraining = mode === 'training';
      const isTutorial = mode === 'tutorial';
      this.ui.hudTimerPanel.classList.toggle('hidden', isTraining);
      this.ui.hudTrainingBar.classList.toggle('hidden', !isTraining);
      this.ui.tutorialOverlay.classList.toggle('hidden', !isTutorial);
    } else {
      document.body.classList.remove('playing-cursor');
      this.touchFireHeld = false;
      this.autoFireLocked = false;
      this.touchAimAssist?.reset();
      this.touchControls?.setVisible(false);

      if (mode === 'paused') {
        this.ui.hud.classList.remove('hidden');
        this.ui.hud.setAttribute('aria-hidden', 'false');
        this.ui.screenPause.classList.remove('hidden');
      } else {
        this.ui.hud.classList.add('hidden');
        this.ui.hud.setAttribute('aria-hidden', 'true');
        if (mode === 'menu') this.ui.screenMenu.classList.remove('hidden');
        if (mode === 'levelComplete') this.ui.screenLevelComplete.classList.remove('hidden');
        if (mode === 'gameOver') this.ui.screenGameOver.classList.remove('hidden');
        if (mode === 'victory') this.ui.screenVictory.classList.remove('hidden');
      }
    }
  }

  /** Evaluare strictă la expirarea timpului nivelului (doar în Campanie) */
  _finishLevel() {
    this.isScoped = false;
    this.leftMouseDown = false;
    this.rightMouseDown = false;
    this.shiftScopeToggle = false;
    this.keys.left = false;
    this.keys.right = false;

    const lvl = this.currentLevel;
    const accuracy =
      this.levelStats.shotsFired > 0
        ? Math.round((this.levelStats.shotsHit / this.levelStats.shotsFired) * 100)
        : 0;

    if (this.levelScore < lvl.targetScore) {
      this._saveHighScore(this.totalScore);
      const missing = lvl.targetScore - this.levelScore;
      this.ui.goReason.textContent = `Nu ai atins pragul minim de ${lvl.targetScore.toLocaleString('ro-RO')} puncte — ți-au lipsit ${missing.toLocaleString('ro-RO')} puncte.`;
      this.ui.goLevelReached.textContent = `${lvl.id} / ${LEVELS.length} (${lvl.name})`;
      this.ui.goLevelScore.textContent = `${this.levelScore.toLocaleString('ro-RO')} / ${lvl.targetScore.toLocaleString('ro-RO')}`;
      this.ui.goTotalScore.textContent = this.totalScore.toLocaleString('ro-RO');
      this.ui.goHighScore.textContent = this.highScore.toLocaleString('ro-RO');

      this.audio.playGameOver();
      this._setScreen('gameOver');
      return;
    }

    // Nivel completat! Verificăm deblocarea unui Skin nou (la fiecare 2 nivele)
    const prevMaxLevel = this.maxCompletedLevel;
    if (lvl.id > this.maxCompletedLevel) {
      this.maxCompletedLevel = lvl.id;
      this._saveInt(GAME_CONSTANTS.MAX_COMPLETED_LEVEL_KEY, this.maxCompletedLevel);
    }

    const newlyUnlockedSkin = WEAPON_SKINS.find(
      (s) => s.unlockLevels > prevMaxLevel && s.unlockLevels <= this.maxCompletedLevel
    );
    this.lastUnlockedSkin = newlyUnlockedSkin || null;

    this.campaignHistory.push({
      levelId: lvl.id,
      arenaName: lvl.name,
      score: this.levelScore,
      targetScore: lvl.targetScore,
      accuracy,
      hits: this.levelStats.shotsHit,
      shots: this.levelStats.shotsFired,
      headshots: this.levelStats.headshots,
    });

    const isNewRecord = this._saveHighScore(this.totalScore);

    if (this.levelIndex >= LEVELS.length - 1) {
      this._showVictoryScreen(isNewRecord, Boolean(newlyUnlockedSkin));
      return;
    }

    this.ui.lcArenaSubtitle.textContent = `Nivelul ${lvl.id} — ${lvl.name}`;
    this.ui.lcLevelScore.textContent = this.levelScore.toLocaleString('ro-RO');
    this.ui.lcTargetScore.textContent = lvl.targetScore.toLocaleString('ro-RO');
    this.ui.lcAccuracy.textContent = `${accuracy}%`;
    this.ui.lcHeadshots.textContent = String(this.levelStats.headshots);
    this.ui.lcTotalScore.textContent = this.totalScore.toLocaleString('ro-RO');

    if (newlyUnlockedSkin) {
      this.ui.lcSkinUnlockName.textContent = `${newlyUnlockedSkin.name} (${newlyUnlockedSkin.desc})`;
      this.ui.btnEquipUnlockedSkin.textContent = 'ECHIPEAZĂ';
      this.ui.lcSkinUnlock.classList.remove('hidden');
      this.audio.playSkinUnlock();
    } else {
      this.ui.lcSkinUnlock.classList.add('hidden');
    }

    const nextLvl = LEVELS[this.levelIndex + 1];
    this.ui.lcNextInfo.innerHTML = `Urmează: <strong>Nivelul ${nextLvl.id} — ${nextLvl.name}</strong> (${nextLvl.duration}s • Prag minim: ${nextLvl.targetScore.toLocaleString('ro-RO')} pct)`;

    this.audio.playLevelComplete();
    this._setScreen('levelComplete');
  }

  _showVictoryScreen(isNewRecord, unlockedRoyalGold) {
    let totalShots = 0;
    let totalHits = 0;
    let totalHeadshots = 0;

    this.ui.vicLevelTable.innerHTML = '';
    for (const row of this.campaignHistory) {
      totalShots += row.shots;
      totalHits += row.hits;
      totalHeadshots += row.headshots;

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>Nivel ${row.levelId}</td>
        <td>${row.arenaName}</td>
        <td>${row.score.toLocaleString('ro-RO')} pct</td>
        <td>${row.targetScore.toLocaleString('ro-RO')} pct</td>
        <td>${row.accuracy}%</td>
      `;
      this.ui.vicLevelTable.appendChild(tr);
    }

    const avgAcc = totalShots > 0 ? Math.round((totalHits / totalShots) * 100) : 0;
    this.ui.vicTotalScore.textContent = this.totalScore.toLocaleString('ro-RO');
    this.ui.vicAvgAccuracy.textContent = `${avgAcc}%`;
    this.ui.vicTotalHits.textContent = String(totalHits);
    this.ui.vicHeadshotsAndHs.textContent = `${totalHeadshots} / ${this.highScore.toLocaleString('ro-RO')}`;
    this.ui.vicNewRecord.classList.toggle('hidden', !isNewRecord);
    this.ui.vicSkinUnlock.classList.toggle('hidden', !unlockedRoyalGold);
    this.ui.btnVicEquipSkin.textContent = 'ECHIPEAZĂ';

    this._spawnVictoryConfetti();
    this.audio.playVictoryFanfare();
    this._setScreen('victory');
  }

  /* ========================================================================
     ARME, OPTICI ADS (TOATE 4 ARMELE), REÎNCĂRCARE & TRAGERE
     ======================================================================== */

  switchWeapon(weaponId) {
    if (!WEAPONS[weaponId] || this.activeWeaponId === weaponId) return;
    this.activeWeaponId = weaponId;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.reloadProgress = 0;
    this.equipProgress = 0;
    this.fireCooldown = Math.min(this.fireCooldown, 0.14);

    // Păstrăm sau resetăm optica curat la schimbarea armei
    this.shiftScopeToggle = false;
    this._syncScopeState(false);

    this.audio.playWeaponSwitch();
    this._updateWeaponHUD();
  }

  _syncScopeState(playSound = false) {
    const weapon = WEAPONS[this.activeWeaponId];
    const canBeScoped =
      this._isActivePlayMode() &&
      weapon &&
      weapon.canScope &&
      !this.isReloading &&
      (this.rightMouseDown || this.shiftScopeToggle);

    if (canBeScoped !== this.isScoped) {
      this.isScoped = canBeScoped;
      if (playSound) {
        this.audio.playScopeToggle(this.isScoped);
      }
    }
  }

  startReload() {
    if (this._isInfiniteAmmo()) return; // În Antrenament / Tutorial muniția e nelimitată
    if (this.isReloading) return;
    const weapon = WEAPONS[this.activeWeaponId];
    if (this.ammo[this.activeWeaponId] >= weapon.magSize) return;

    this.isReloading = true;
    this.reloadDuration = weapon.reloadTime;
    this.reloadTimer = weapon.reloadTime;
    this.reloadProgress = 0;
    this.shiftScopeToggle = false;
    this.isScoped = false;

    this.audio.playReload(
      this.activeWeaponId === 'sniper' ||
        this.activeWeaponId === 'minigun' ||
        this.activeWeaponId === 'rocket'
    );
    this._updateWeaponHUD();
  }

  fireShot() {
    if (!this._isActivePlayMode()) return;

    // Pauză automată pe Android cât timp dispozitivul este în Portrait
    if (this.isTouchMode && this.pausedByPortrait) return;
    if (this.isReloading || this.fireCooldown > 0) return;

    const weapon = WEAPONS[this.activeWeaponId];

    // În Campanie consumăm muniția; în Antrenament / Tutorial este ∞
    if (!this._isInfiniteAmmo()) {
      if (this.ammo[this.activeWeaponId] <= 0) {
        this.audio.playDryFire();
        this.startReload();
        return;
      }
      this.ammo[this.activeWeaponId] -= 1;
    }

    this.fireCooldown = weapon.fireRate;
    this.recoilAmount = Math.min(1.0, this.recoilAmount + weapon.recoilKick * 0.65);
    this.muzzleFlashTimer = GAME_CONSTANTS.MUZZLE_FLASH_DURATION;
    this.levelStats.shotsFired += 1;

    // Coordonata exactă a focului în spațiul virtual
    const aimX = this.isScoped ? this.mouseX + this.scopeSwayX : this.mouseX;
    const aimY = this.isScoped ? this.mouseY + this.scopeSwayY : this.mouseY;

    // CAZ SPECIAL: SLOT 5 — QUAD ROCKET LAUNCHER (lansează rachetă ghidată!)
    if (weapon.isProjectile) {
      this.audio.playRocketLaunch();
      this._triggerScreenShake(weapon.screenShake, 0.20);
      this._launchHomingRocket(aimX, aimY);
      this._updateWeaponHUD();
      return;
    }

    if (this.activeWeaponId === 'sniper') {
      this.audio.playSniperShot();
      this._triggerScreenShake(weapon.screenShake, 0.16);
    } else if (this.activeWeaponId === 'mp5') {
      this.audio.playMp5Shot();
      this._triggerScreenShake(weapon.screenShake, 0.06);
    } else if (this.activeWeaponId === 'minigun') {
      this.audio.playMinigunShot();
      this.minigunSpinAngle += 0.9;
      this._triggerScreenShake(weapon.screenShake, 0.07);
    } else {
      this.audio.playPistolShot();
      this._triggerScreenShake(weapon.screenShake, 0.07);
    }

    const hitResult = this._checkHit(aimX, aimY);

    if (hitResult) {
      this._handleTargetHit(hitResult.target, hitResult.isHeadshot, hitResult.hitWx, hitResult.hitY);
    } else {
      this.comboStreak = 0;
      this._spawnMissSparks(aimX, aimY);
      this._updateComboHUD();
    }

    this._updateWeaponHUD();
  }

  /** Găsește cea mai apropiată țintă aeriană validă (avioane, elicoptere militare, drone) pentru auto-homing */
  _findBestHomingTarget(refX, refY) {
    let best = null;
    let bestScore = Infinity;

    for (const target of this.targets) {
      if (!target.isHomingTarget || target.isPenalty) continue;
      const plane = DEPTH_PLANES[target.depth];
      const sx = this.renderer.worldToScreenX(target.wx, plane.parallax, this.camX);
      const sy = target.wy;
      // Preferăm țintele vizibile în viewport (sau foarte aproape)
      const offScreenPenalty = sx < -40 || sx > this.viewW + 40 ? 950 : 0;
      const dist = Math.hypot(sx - refX, sy - refY) + offScreenPenalty;
      if (dist < bestScore) {
        bestScore = dist;
        best = target;
      }
    }
    return best;
  }

  /** Lansează o rachetă din Quad Rocket Launcher (urmărește automat avioane, elicoptere și drone) */
  _launchHomingRocket(aimX, aimY) {
    const startX = this.isScoped ? this.mouseX : this.renderer.muzzleScreenPos?.x || this.viewW * 0.74;
    const startY = this.isScoped ? this.mouseY + 45 : this.renderer.muzzleScreenPos?.y || this.viewH * 0.76;

    const lockedTarget = this._findBestHomingTarget(aimX, aimY);
    const dx = aimX - startX;
    const dy = aimY - startY;
    const len = Math.max(1, Math.hypot(dx, dy));
    const speed = 780;

    this.rockets.push({
      id: this.nextRocketId++,
      x: startX,
      y: startY,
      vx: (dx / len) * speed,
      vy: (dy / len) * speed,
      speed,
      destX: aimX,
      destY: aimY,
      targetId: lockedTarget ? lockedTarget.id : null,
      wasScoped: this.isScoped,
      life: 3.2,
      trail: [],
    });
  }

  /** Actualizează traiectoria rachetelor ghidate și exploziile lor */
  _updateRockets(dt) {
    // Actualizăm indicatorul vizual LOCK-ON când jucătorul are Rocket Launcher
    if (this.activeWeaponId === 'rocket') {
      const aimX = this.isScoped ? this.mouseX + this.scopeSwayX : this.mouseX;
      const aimY = this.isScoped ? this.mouseY + this.scopeSwayY : this.mouseY;
      const best = this._findBestHomingTarget(aimX, aimY);
      this.lockedAirTargetId = best ? best.id : null;
    } else {
      this.lockedAirTargetId = null;
    }

    const nextRockets = [];
    for (const r of this.rockets) {
      r.life -= dt;
      if (r.life <= 0) continue;

      // Re-achiziționare țintă aeriană în zbor (auto-tracking real!)
      let locked = r.targetId ? this.targets.find((t) => t.id === r.targetId) : null;
      if (!locked) {
        locked = this._findBestHomingTarget(r.x, r.y);
        r.targetId = locked ? locked.id : null;
      }

      let goalX = r.destX;
      let goalY = r.destY;
      if (locked) {
        const plane = DEPTH_PLANES[locked.depth];
        goalX = this.renderer.worldToScreenX(locked.wx, plane.parallax, this.camX);
        goalY = locked.wy;
      }

      // Virare lină și rapidă către ținta urmărită
      const dx = goalX - r.x;
      const dy = goalY - r.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1) {
        const desiredVx = (dx / dist) * r.speed;
        const desiredVy = (dy / dist) * r.speed;
        const turnRate = locked ? 11.5 : 5.0;
        const blend = Math.min(1, dt * turnRate);
        r.vx += (desiredVx - r.vx) * blend;
        r.vy += (desiredVy - r.vy) * blend;
        // Menținem viteza constantă
        const curSpd = Math.max(1, Math.hypot(r.vx, r.vy));
        r.vx = (r.vx / curSpd) * r.speed;
        r.vy = (r.vy / curSpd) * r.speed;
      }

      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.trail.push({ x: r.x, y: r.y });
      if (r.trail.length > 14) r.trail.shift();

      // Verificăm impactul cu ținta blocată sau sosirea la destinație
      if (locked && dist <= 34) {
        this._detonateRocket(r, locked);
        continue;
      }

      if (!locked && dist <= 26) {
        // Caută orice țintă non-penalizare (inclusiv Mini-Tanc / Mini-Boss) în raza exploziei
        const hit = this._findTargetInBlast(r.x, r.y, 72);
        this._detonateRocket(r, hit);
        continue;
      }

      nextRockets.push(r);
    }
    this.rockets = nextRockets;

    // Unde de șoc
    const nextWaves = [];
    for (const sw of this.shockwaves) {
      sw.life -= dt;
      if (sw.life > 0) nextWaves.push(sw);
    }
    this.shockwaves = nextWaves;
  }

  _findTargetInBlast(sx, sy, radius) {
    let closest = null;
    let bestDist = radius;
    for (const target of this.targets) {
      if (target.isPenalty) continue; // Rachetele nu explodează pe medic/shield accidental
      if ((target.behavior === 'popup' || target.behavior === 'window') && target.reveal < 0.25) continue;
      const plane = DEPTH_PLANES[target.depth];
      const tx = this.renderer.worldToScreenX(target.wx, plane.parallax, this.camX);
      const ty = target.wy;
      const d = Math.hypot(tx - sx, ty - sy) - Math.max(target.width, target.height) * plane.scale * 0.35;
      if (d < bestDist) {
        bestDist = d;
        closest = target;
      }
    }
    return closest;
  }

  _detonateRocket(rocket, hitTarget) {
    this.audio.playExplosion();
    this._triggerScreenShake(9.5, 0.22);

    this.shockwaves.push({
      x: rocket.x,
      y: rocket.y,
      screenSpace: true,
      maxRadius: 96,
      color: '#FF9F1C',
      life: 0.35,
      maxLife: 0.35,
    });

    if (hitTarget) {
      this._handleTargetHit(hitTarget, true, hitTarget.wx, hitTarget.wy, {
        overrideDamage: WEAPONS.rocket.damage,
        isRocketKill: true,
        wasScoped: rocket.wasScoped,
      });
    } else {
      // Explozie în gol
      for (let i = 0; i < 18; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 80 + Math.random() * 240;
        this.particles.push({
          x: rocket.x,
          y: rocket.y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 60,
          size: 7 + Math.random() * 7,
          color: i % 2 === 0 ? '#FF6B00' : '#FACC15',
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 12,
          life: 0.45,
          maxLife: 0.45,
          screenSpace: true,
        });
      }
    }
  }

  _checkHit(aimX, aimY) {
    const isSniper = this.activeWeaponId === 'sniper';
    const sorted = [...this.targets].sort((a, b) => {
      const zA = DEPTH_PLANES[a.depth].zOrder * 2 + (a.behavior === 'popup' ? 0 : 1);
      const zB = DEPTH_PLANES[b.depth].zOrder * 2 + (b.behavior === 'popup' ? 0 : 1);
      return zB - zA;
    });

    for (const target of sorted) {
      if ((target.behavior === 'popup' || target.behavior === 'window') && target.reveal < 0.25) {
        continue;
      }

      const plane = DEPTH_PLANES[target.depth];
      const sx = this.renderer.worldToScreenX(target.wx, plane.parallax, this.camX);
      const sy = target.wy;
      const scale = plane.scale;
      const w = target.width * scale;
      const h = target.height * scale;

      if (target.behavior === 'popup' && target.coverTopY && aimY > target.coverTopY + 5) {
        continue;
      }

      const gen = target.typeId === 'window_bot' ? 1.32 : GAME_CONSTANTS.HITBOX_GENEROSITY;
      const halfW = (w * gen) / 2;
      const halfH = (h * gen) / 2;

      if (aimX < sx - halfW || aimX > sx + halfW || aimY < sy - halfH || aimY > sy + halfH) {
        continue;
      }

      let isHeadshot = false;
      if (!target.isPenalty && target.headRatio > 0) {
        const bullseyeBoost = isSniper ? GAME_CONSTANTS.SNIPER_BULLSEYE_FORGIVENESS : 1.05;

        if (target.typeId === 'drone' || target.typeId === 'golden' || target.typeId === 'micro_orb') {
          const dist = Math.hypot(aimX - sx, aimY - sy);
          const bullR = h * target.headRatio * 0.55 * bullseyeBoost;
          isHeadshot = dist <= bullR;
        } else if (target.typeId === 'window_bot') {
          isHeadshot = aimY <= sy + 2;
        } else if (target.isMilitaryAir) {
          const dir = target.vx >= 0 ? 1 : -1;
          const cockpitX = sx + dir * w * 0.18;
          const cockpitY = sy - h * 0.08;
          const dist = Math.hypot(aimX - cockpitX, aimY - cockpitY);
          isHeadshot = dist <= Math.max(w, h) * 0.28 * bullseyeBoost;
        } else {
          const top = sy - h / 2;
          const headH = h * target.headRatio * bullseyeBoost;
          const headHalfW = (w * 0.68 * bullseyeBoost) / 2;
          if (aimY <= top + headH && Math.abs(aimX - sx) <= headHalfW) {
            isHeadshot = true;
          }
        }
      }

      return {
        target,
        isHeadshot,
        hitWx: target.wx,
        hitY: Math.min(aimY, sy),
      };
    }

    return null;
  }

  _handleTargetHit(target, isHeadshot, hitWx, hitY, extra = {}) {
    const plane = DEPTH_PLANES[target.depth];
    const weapon = WEAPONS[this.activeWeaponId];

    // CAZ 1: Penalizare (Friendly Shield Bot sau Elicopter Medical!)
    if (target.isPenalty) {
      this.targets = this.targets.filter((t) => t.id !== target.id);
      this.comboStreak = 0;
      this.levelStats.penalties += 1;

      const penaltyValue = Math.abs(target.basePoints);
      const penaltyApplied = Math.min(this.levelScore, penaltyValue);
      this.levelScore = Math.max(0, this.levelScore - penaltyValue);
      this.totalScore = Math.max(0, this.totalScore - penaltyApplied);

      this.hitmarkerTimer = GAME_CONSTANTS.HITMARKER_DURATION;
      this.hitmarkerType = 'penalty';
      this.penaltyFlash = 1.0;

      this.audio.playPenalty();
      const penPalette =
        target.typeId === 'med_heli'
          ? ['#FFFFFF', '#EF4444', '#BAE6FD']
          : ['#38BDF8', '#FFFFFF', '#FF3B5C'];
      this._spawnDestructionParticles(hitWx, hitY, plane.parallax, penPalette, 18);
      this._spawnPopup(
        hitWx,
        hitY - 12,
        plane.parallax,
        `-${penaltyValue}`,
        '#FF3B5C',
        target.typeId === 'med_heli' ? '✚ MEDIC • NO SHOOT!' : 'NO SHOOT!',
        '#FCA5A5',
        true
      );

      this._updateScoreHUD(true);
      this._updateComboHUD();
      return;
    }

    // CAZ 2: Calcul damage (inclusiv SCUT ENERGETIC pe Mini-Tancuri + Armură pe Micro/Avioane/Mini-Boss)
    let remainingDmg = extra.overrideDamage || weapon.damage || 1;
    let shieldJustBroke = false;

    if (target.shieldHp > 0) {
      const absorbed = Math.min(target.shieldHp, remainingDmg);
      target.shieldHp -= absorbed;
      remainingDmg -= absorbed;

      if (target.shieldHp <= 0) {
        shieldJustBroke = true;
        this.audio.playShieldBreak();
        this._spawnDestructionParticles(hitWx, hitY, plane.parallax, ['#00D2FF', '#BAE6FD', '#FFFFFF'], 16);
      }
    }

    if (remainingDmg > 0) {
      // Bonus critic pe Mini-Boss / Tanc la Headshot (+1 dmg bonus!)
      const critBonusDmg = isHeadshot && (target.isBoss || target.typeId === 'mini_tank') ? 1 : 0;
      target.hp -= remainingDmg + critBonusDmg;
    }

    if (target.hp > 0) {
      target.cracked = true;
      this.levelStats.shotsHit += 1;
      this.comboStreak += 1;
      if (this.comboStreak > this.levelStats.bestCombo) {
        this.levelStats.bestCombo = this.comboStreak;
      }

      this.hitmarkerTimer = GAME_CONSTANTS.HITMARKER_DURATION;
      this.hitmarkerType = shieldJustBroke ? 'crit' : 'normal';
      if (!shieldJustBroke) this.audio.playArmorCrack();
      this._spawnDestructionParticles(
        hitWx,
        hitY,
        plane.parallax,
        target.shieldHp > 0 ? ['#00D2FF', '#FFFFFF'] : ['#E2E8F0', '#FDE047', '#FF9F1C'],
        8
      );

      let mainTxt = 'IMPACT!';
      let subTxt = `HP: ${target.hp}/${target.maxHp}`;
      if (shieldJustBroke) {
        mainTxt = 'SCUT SPART!';
        subTxt = `ARMURĂ: ${target.hp}/${target.maxHp}`;
      } else if (target.shieldHp > 0) {
        mainTxt = 'SCUT!';
        subTxt = `SCUT: ${target.shieldHp}/${target.maxShieldHp}`;
      } else if (target.isBoss) {
        mainTxt = isHeadshot ? 'BOSS CRIT!' : 'BOSS HIT!';
        subTxt = `BOSS HP: ${target.hp}/${target.maxHp}`;
      } else if (!target.isMilitaryAir && target.typeId !== 'mini_tank') {
        mainTxt = 'ARMURĂ!';
        subTxt = 'SNIPER = 1-SHOT';
      }

      this._spawnPopup(
        hitWx,
        hitY - 14,
        plane.parallax,
        mainTxt,
        shieldJustBroke ? '#00D2FF' : target.isBoss ? '#FACC15' : '#CBD5E1',
        subTxt,
        '#FF9F1C',
        shieldJustBroke || target.isBoss
      );
      this._updateComboHUD();
      return;
    }

    // CAZ 3: Țintă distrusă!
    this.targets = this.targets.filter((t) => t.id !== target.id);
    this.levelStats.shotsHit += 1;
    this.comboStreak += 1;
    if (this.comboStreak > this.levelStats.bestCombo) {
      this.levelStats.bestCombo = this.comboStreak;
    }

    if (this.mode === 'tutorial') {
      this._checkTutorialHitProgress(target);
    }

    const comboTier = getComboTier(this.comboStreak);
    const isSniper = !extra.isRocketKill && this.activeWeaponId === 'sniper';
    const wasScoped = extra.wasScoped !== undefined ? extra.wasScoped : this.isScoped;
    const qualifiesPrecision =
      target.depth === 'far' ||
      target.depth === 'skyline' ||
      target.isFast ||
      target.isPrecision ||
      target.isMilitaryAir;
    const isScopedSniperKill = isSniper && wasScoped && qualifiesPrecision;
    const isUnscopedSniperBonus = isSniper && !wasScoped && qualifiesPrecision;
    const isOtherAdsBonus = !isSniper && wasScoped;

    const headMult = isHeadshot ? GAME_CONSTANTS.HEADSHOT_MULTIPLIER : 1.0;
    const opticMult = isScopedSniperKill
      ? GAME_CONSTANTS.SNIPER_SCOPE_BONUS
      : isUnscopedSniperBonus
      ? GAME_CONSTANTS.SNIPER_PRECISION_BONUS
      : isOtherAdsBonus
      ? GAME_CONSTANTS.ADS_PRECISION_BONUS
      : 1.0;
    const pointsEarned = Math.round(target.basePoints * headMult * opticMult * comboTier.multiplier);

    const prevThresholdReached = this.thresholdReached;
    this.levelScore += pointsEarned;
    this.totalScore += pointsEarned;
    this._saveHighScore(this.totalScore);

    if (this.mode === 'playing' && !prevThresholdReached && this.levelScore >= this.currentLevel.targetScore) {
      this.thresholdReached = true;
      this.audio.playThresholdReached();
    }

    // Audio & Hitmarker
    if (target.isBoss) {
      this.hitmarkerType = 'golden';
      this.audio.playExplosion();
      this.audio.playGoldenHit();
      this._triggerScreenShake(12, 0.35);
      this.shockwaves.push({
        wx: hitWx,
        y: hitY,
        parallax: plane.parallax,
        screenSpace: false,
        maxRadius: 155,
        color: '#FFD700',
        life: 0.5,
        maxLife: 0.5,
      });
    } else if (target.typeId === 'golden' || target.isMilitaryAir || target.typeId === 'mini_tank') {
      if (target.typeId === 'golden') this.levelStats.goldenHits += 1;
      if (isHeadshot) this.levelStats.headshots += 1;
      this.hitmarkerType = 'golden';
      this.audio.playGoldenHit();
      if (target.typeId === 'mini_tank' || target.isMilitaryAir) this.audio.playExplosion();
    } else if (isHeadshot || (isScopedSniperKill && target.maxHp > 1)) {
      if (isHeadshot) this.levelStats.headshots += 1;
      this.hitmarkerType = 'crit';
      this.audio.playHeadshot();
    } else {
      this.hitmarkerType = 'normal';
      this.audio.playHitmarker();
    }
    this.hitmarkerTimer = GAME_CONSTANTS.HITMARKER_DURATION;

    // Pop-up flotant
    const tags = [];
    if (target.isBoss) tags.push('☠ MINI-BOSS DOBORÂT!');
    else if (extra.isRocketKill) tags.push('🚀 HOMING KILL!');
    else if (target.typeId === 'golden') tags.push('GOLDEN!');
    else if (target.isMilitaryAir || target.typeId === 'mini_tank') tags.push(target.label);
    if (isHeadshot && !target.isBoss) tags.push(target.critLabel);
    if (isScopedSniperKill) tags.push('SCOPE +50%');
    else if (isUnscopedSniperBonus) tags.push('SNIPER +25%');
    else if (isOtherAdsBonus) tags.push('ADS +12%');
    if (comboTier.multiplier > 1) tags.push(`COMBO ${comboTier.label}`);

    const mainColor =
      target.isBoss || target.typeId === 'golden' || target.typeId === 'fighter_jet'
        ? '#FFD700'
        : isHeadshot || isScopedSniperKill || target.isMilitaryAir || target.typeId === 'mini_tank'
        ? '#FF9F1C'
        : '#FFFFFF';
    const subColor =
      target.isBoss || target.typeId === 'golden'
        ? '#FFF8B8'
        : isHeadshot || target.isMilitaryAir
        ? '#FF3B5C'
        : '#00D2FF';

    this._spawnPopup(
      hitWx,
      hitY - 14,
      plane.parallax,
      `+${pointsEarned}`,
      mainColor,
      tags.slice(0, 2).join(' • '),
      subColor,
      target.isBoss || isHeadshot || isScopedSniperKill || target.typeId === 'golden' || target.isMilitaryAir
    );

    const palette = target.isBoss
      ? ['#FFD700', '#FF3B5C', '#FF6B00', '#00D2FF', '#FFFFFF']
      : target.isMilitaryAir || target.typeId === 'mini_tank'
      ? ['#FF6B00', '#FACC15', '#FF3B5C', '#94A3B8', '#FFFFFF']
      : target.typeId === 'golden'
      ? ['#FFD700', '#FFF8B8', '#FF9F1C', '#FFFFFF']
      : [target.primaryColor, target.accentColor, '#FFFFFF', '#1E293B'];

    this._spawnDestructionParticles(
      hitWx,
      hitY,
      plane.parallax,
      palette,
      target.isBoss ? 52 : target.isMilitaryAir || target.typeId === 'mini_tank' ? 32 : 16
    );

    this._updateScoreHUD(true);
    this._updateComboHUD();
  }

  _checkTutorialHitProgress(target) {
    const step = TUTORIAL_STEPS[this.tutorialStep];
    if (!step || !step.actionKey) return;

    if (step.actionKey === 'hitDummy') {
      this.tutorialFlags.hitDummy = true;
      this._refreshTutorialCard();
    } else if (step.actionKey === 'hitSniperMicro' && target.typeId === 'micro_peek') {
      this.tutorialFlags.hitSniperMicro = true;
      this._refreshTutorialCard();
    } else if (
      step.actionKey === 'hitAutoAir' &&
      (target.isMilitaryAir || this.activeWeaponId === 'mp5' || this.activeWeaponId === 'minigun')
    ) {
      this.tutorialFlags.hitAutoAir = true;
      this._refreshTutorialCard();
    }
  }

  _triggerScreenShake(intensity, duration) {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  /* ========================================================================
     SPAWN & UPDATE ȚINTE (CLASICE + MICRO + MILITARE AERIENE RARE)
     ======================================================================== */

  _pickWeightedType(weights) {
    const entries = Object.entries(weights);
    let total = 0;
    for (const [, w] of entries) total += w;
    let r = Math.random() * total;
    for (const [id, w] of entries) {
      r -= w;
      if (r <= 0) return id;
    }
    return entries[0][0];
  }

  _spawnRegularTarget(preferInView = false) {
    // În Mod Antrenament folosim un mix distractiv cu toate tipurile (fără penalizări enervante)
    if (this.mode === 'training') {
      const trainingWeights = {
        popup_near: 14,
        popup_mid: 18,
        popup_far: 16,
        micro_peek: 16,
        patrol: 12,
        drone: 14,
        micro_orb: 10,
      };
      this._createTarget(this._pickWeightedType(trainingWeights), preferInView);
      return;
    }

    const lvl = this.currentLevel;
    let typeId = this._pickWeightedType(lvl.weights);

    if (typeId === 'shield') {
      const shieldCount = this.targets.filter((t) => t.typeId === 'shield').length;
      const maxShields = lvl.maxShields ?? 1;
      if (shieldCount >= maxShields || this.shieldTimer > 0) {
        typeId = 'patrol';
      } else {
        this.shieldTimer = lvl.shieldCooldown;
      }
    }

    this._createTarget(typeId, preferInView);
  }

  _createTarget(typeId, preferInView = false) {
    const def = TARGET_TYPES[typeId];
    if (!def) return null;

    const lvl = this.currentLevel;

    // 0. Roboței care apar și dispar la ferestrele clădirilor din fundal
    if (def.behavior === 'window') {
      if (!this.skylineWindows || this.skylineWindows.length === 0) return null;
      const occupied = new Set(this.targets.filter((t) => t.windowId).map((t) => t.windowId));
      const free = this.skylineWindows.filter((w) => !occupied.has(w.id));
      if (free.length === 0) return null;

      const p = DEPTH_PLANES.skyline.parallax;
      const inView = free.filter((w) => {
        const sx = this.renderer.worldToScreenX(w.wx, p, this.camX);
        return sx >= 80 && sx <= this.viewW - 80;
      });
      const pool = (preferInView || Math.random() < 0.7) && inView.length > 0 ? inView : free;
      const win = pool[Math.floor(Math.random() * pool.length)];

      const stayTime = def.stayMin + Math.random() * (def.stayMax - def.stayMin);
      const target = {
        id: this.nextTargetId++,
        typeId: def.id,
        behavior: 'window',
        depth: 'skyline',
        windowId: win.id,
        winW: win.w,
        winH: win.h,
        winY: win.wy,
        wx: win.wx,
        wy: win.wy,
        reveal: 0,
        phase: 'rising',
        stayTimer: stayTime,
        hp: 1,
        maxHp: 1,
        shieldHp: 0,
        maxShieldHp: 0,
        width: def.width,
        height: def.height,
        headRatio: def.headRatio,
        basePoints: def.basePoints,
        isFast: false,
        isPrecision: true,
        isMilitaryAir: false,
        isHomingTarget: false,
        isBoss: false,
        isPenalty: false,
        primaryColor: def.primaryColor,
        accentColor: def.accentColor,
        label: def.label,
        critLabel: def.critLabel,
      };
      this.targets.push(target);
      return target;
    }

    // 1. Ținte Pop-up
    if (def.behavior === 'popup') {
      const slots = this.coverSlots[def.depth];
      const occupiedIds = new Set(this.targets.filter((t) => t.slotId).map((t) => t.slotId));
      const freeSlots = slots.filter((s) => !occupiedIds.has(s.id));
      if (freeSlots.length === 0) return null;

      const plane = DEPTH_PLANES[def.depth];
      const inViewSlots = freeSlots.filter((s) => {
        const sx = this.renderer.worldToScreenX(s.wx, plane.parallax, this.camX);
        return sx >= 70 && sx <= this.viewW - 70;
      });

      const pool =
        (preferInView || Math.random() < 0.62) && inViewSlots.length > 0 ? inViewSlots : freeSlots;
      const slot = pool[Math.floor(Math.random() * pool.length)];

      const scale = plane.scale;
      const fullH = def.height * scale;
      const hiddenY = slot.topY + fullH * 0.56;
      const shownY = slot.topY - fullH * 0.44;
      const stayScale = this.mode === 'training' ? 1.2 : lvl.stayScale || 1.0;
      const stayTime = (def.stayMin + Math.random() * (def.stayMax - def.stayMin)) * stayScale;

      const target = {
        id: this.nextTargetId++,
        typeId: def.id,
        behavior: 'popup',
        depth: def.depth,
        slotId: slot.id,
        coverTopY: slot.topY,
        wx: slot.wx,
        wy: hiddenY,
        hiddenY,
        shownY,
        reveal: 0,
        phase: 'rising',
        stayTimer: stayTime,
        hp: def.hp || 1,
        maxHp: def.hp || 1,
        shieldHp: def.shieldHp || 0,
        maxShieldHp: def.shieldHp || 0,
        cracked: false,
        width: def.width,
        height: def.height,
        headRatio: def.headRatio,
        basePoints: def.basePoints,
        isFast: def.isFast,
        isPrecision: Boolean(def.isPrecision),
        isMilitaryAir: false,
        isHomingTarget: false,
        isBoss: false,
        isPenalty: def.isPenalty,
        primaryColor: def.primaryColor,
        accentColor: def.accentColor,
        label: def.label,
        critLabel: def.critLabel,
      };
      this.targets.push(target);
      return target;
    }

    // 2. Ținte Mobile & Aeronave Militare
    let depth = def.depth;
    if (typeId === 'drone' && Math.random() < (lvl.farDroneChance || 0)) {
      depth = 'far';
    } else if (typeId === 'golden') {
      depth = Math.random() < 0.55 ? 'far' : 'mid';
    }

    const plane = DEPTH_PLANES[depth];
    const planeW = this.renderer.getPlaneWidth(plane.parallax, this.viewW);
    const dir = Math.random() < 0.5 ? 1 : -1;
    const speedScale = this.mode === 'training' || this.mode === 'tutorial' ? 0.92 : lvl.speedScale;
    const speed = (def.speedMin + Math.random() * (def.speedMax - def.speedMin)) * speedScale;

    let startWx;
    if (preferInView) {
      const viewCenterWx = this.camX * plane.parallax + this.viewW * 0.5;
      startWx = Math.max(100, Math.min(planeW - 100, viewCenterWx + (Math.random() - 0.5) * this.viewW * 0.65));
    } else {
      startWx = dir === 1 ? -95 : planeW + 95;
    }

    let baseY;
    if (typeId === 'mini_tank') {
      baseY = DEPTH_PLANES.mid.coverTopY - 22;
    } else if (typeId === 'patrol' || typeId === 'shield') {
      baseY = DEPTH_PLANES.mid.coverTopY - 36;
    } else if (typeId === 'fighter_jet') {
      baseY = 120 + Math.random() * 75;
    } else if (typeId === 'war_drone') {
      baseY = 145 + Math.random() * 85;
    } else if (typeId === 'helicopter' || typeId === 'med_heli') {
      baseY = 205 + Math.random() * 90;
    } else if (typeId === 'micro_orb') {
      baseY = 155 + Math.random() * 135;
    } else if (typeId === 'golden') {
      baseY = depth === 'far' ? 170 + Math.random() * 110 : 210 + Math.random() * 115;
    } else {
      baseY = depth === 'far' ? 185 + Math.random() * 130 : 225 + Math.random() * 140;
    }

    const waveAmp = def.waveAmpMin
      ? def.waveAmpMin + Math.random() * (def.waveAmpMax - def.waveAmpMin)
      : 0;
    const waveFreq = def.waveFreqMin
      ? def.waveFreqMin + Math.random() * (def.waveFreqMax - def.waveFreqMin)
      : 0;

    const target = {
      id: this.nextTargetId++,
      typeId: def.id,
      behavior: def.behavior,
      depth,
      wx: startWx,
      wy: baseY,
      baseY,
      vx: dir * speed,
      waveAmp,
      waveFreq,
      wavePhase: Math.random() * Math.PI * 2,
      age: 0,
      planeW,
      hp: def.hp || 1,
      maxHp: def.hp || 1,
      shieldHp: def.shieldHp || 0,
      maxShieldHp: def.shieldHp || 0,
      tankVariant: typeId === 'mini_tank' ? (Math.random() < 0.5 ? 'wheeled' : 'tracked') : null,
      cracked: false,
      width: def.width,
      height: def.height,
      headRatio: def.headRatio,
      basePoints: def.basePoints,
      isFast: def.isFast,
      isPrecision: Boolean(def.isPrecision),
      isMilitaryAir: Boolean(def.isMilitaryAir),
      isHomingTarget: Boolean(def.isHomingTarget),
      isBoss: false,
      isPenalty: def.isPenalty,
      primaryColor: def.primaryColor,
      accentColor: def.accentColor,
      label: def.label,
      critLabel: def.critLabel,
    };

    this.targets.push(target);
    if (typeId === 'golden') {
      this.audio.playGoldenSpawn();
    } else if (def.isMilitaryAir || typeId === 'med_heli') {
      this.audio.playAircraftSpawn(typeId === 'med_heli' ? 'helicopter' : typeId);
    }
    return target;
  }

  /** Spawnează Mini-Boss-ul nivelului (ultimele 10–15s; viață și puncte cresc cu nivelul; nu dispare!) */
  _spawnMiniBoss() {
    const def = TARGET_TYPES.miniboss;
    const lvlId = this.currentLevel.id;
    const plane = DEPTH_PLANES.mid;
    const planeW = this.renderer.getPlaneWidth(plane.parallax, this.viewW);

    const bossHp = 8 + lvlId * 4;            // Nivel 1: 12 HP ... Nivel 10: 48 HP
    const bossPoints = 180 + lvlId * 80;     // Nivel 1: 260 pct ... Nivel 10: 980 pct
    const viewCenterWx = this.camX * plane.parallax + this.viewW * 0.5;
    const startWx = Math.max(220, Math.min(planeW - 220, viewCenterWx));

    const boss = {
      id: this.nextTargetId++,
      typeId: 'miniboss',
      behavior: 'boss',
      depth: 'mid',
      wx: startWx,
      wy: 285,
      baseY: 285,
      vx: (Math.random() < 0.5 ? 1 : -1) * (130 + lvlId * 8),
      waveAmp: 18,
      waveFreq: 1.8,
      wavePhase: 0,
      age: 0,
      planeW,
      hp: bossHp,
      maxHp: bossHp,
      shieldHp: 0,
      maxShieldHp: 0,
      cracked: false,
      width: def.width,
      height: def.height,
      headRatio: def.headRatio,
      basePoints: bossPoints,
      isFast: false,
      isPrecision: false,
      isMilitaryAir: false,
      isHomingTarget: false,
      isBoss: true,
      isPenalty: false,
      primaryColor: def.primaryColor,
      accentColor: def.accentColor,
      label: def.label,
      critLabel: def.critLabel,
    };

    this.targets.push(boss);
    this.audio.playBossSpawn();
    this._spawnPopup(
      startWx,
      200,
      plane.parallax,
      '☠ MINI-BOSS!',
      '#FFD700',
      `DOBOARĂ-L PENTRU +${bossPoints} PCT!`,
      '#FF3B5C',
      true
    );
    return boss;
  }

  _spawnDestructionParticles(wx, y, parallax, colors, count) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 90 + Math.random() * 270;
      this.particles.push({
        wx,
        y,
        parallax,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 95,
        size: 6 + Math.random() * 9,
        color: colors[i % colors.length],
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 14,
        life: 0.42 + Math.random() * 0.34,
        maxLife: 0.76,
        screenSpace: false,
      });
    }
  }

  _spawnMissSparks(x, y) {
    for (let i = 0; i < 5; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 50 + Math.random() * 110;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 30,
        size: 4 + Math.random() * 4,
        color: i % 2 === 0 ? '#CBD5E1' : '#94A3B8',
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 10,
        life: 0.24 + Math.random() * 0.14,
        maxLife: 0.38,
        screenSpace: true,
      });
    }
  }

  _spawnPopup(wx, y, parallax, text, color, subText = '', subColor = '#FFE066', isBig = false) {
    this.popups.push({
      wx,
      y,
      parallax,
      vy: -68,
      text,
      color,
      subText,
      subColor,
      isBig,
      life: GAME_CONSTANTS.POPUP_DURATION,
      maxLife: GAME_CONSTANTS.POPUP_DURATION,
    });
  }

  _spawnVictoryConfetti() {
    const colors = ['#00D2FF', '#FF9F1C', '#FF3B5C', '#2EE59D', '#FFD700', '#FFFFFF'];
    this.victoryConfetti = [];
    for (let i = 0; i < 110; i++) {
      this.victoryConfetti.push({
        x: Math.random() * this.viewW,
        y: -20 - Math.random() * this.viewH,
        vx: (Math.random() - 0.5) * 90,
        vy: 110 + Math.random() * 180,
        w: 8 + Math.random() * 8,
        h: 8 + Math.random() * 8,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 7,
        color: colors[i % colors.length],
      });
    }
  }

  /* ========================================================================
     BUCLA DE JOC (requestAnimationFrame cu deltaTime)
     ======================================================================== */

  _loop(now) {
    const rawDt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const dt = Math.min(rawDt, 0.05);

    this._update(dt);
    this.renderer.render(this);

    requestAnimationFrame((t) => this._loop(t));
  }

  _update(dt) {
    this.elapsed += dt;

    if (this.mode === 'menu') {
      const wave = (Math.sin(this.elapsed * 0.22) + 1) * 0.5;
      this.camX = wave * this.maxCamX;
      return;
    }

    if (this.mode === 'victory') {
      const wave = (Math.sin(this.elapsed * 0.25) + 1) * 0.5;
      this.camX = wave * this.maxCamX;
      for (const c of this.victoryConfetti) {
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.rot += c.vrot * dt;
        if (c.y > this.viewH + 30) {
          c.y = -20;
          c.x = Math.random() * this.viewW;
        }
      }
      return;
    }

    if (!this._isActivePlayMode()) return;

    // Pauză automată pe Android cât timp dispozitivul este în Portrait
    if (this.isTouchMode && this.pausedByPortrait) return;

    // 1. Timer nivel (doar în Campanie; în Antrenament & Tutorial nu expiră)
    if (this.mode === 'playing') {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      const secCeil = Math.ceil(this.timeLeft);
      if (secCeil <= 5 && secCeil > 0 && secCeil < this.lastCountdownSecond) {
        this.lastCountdownSecond = secCeil;
        this.audio.playCountdownTick();
      }
      this._updateTimerHUD();

      // Mini-Boss apare în ultimele 10–15 secunde din nivel și nu dispare decât dacă e doborât!
      if (!this.minibossSpawned && this.timeLeft <= this.minibossTriggerSec && this.timeLeft > 1) {
        this.minibossSpawned = true;
        this._spawnMiniBoss();
      }

      if (this.timeLeft <= 0) {
        this._finishLevel();
        return;
      }
    }

    // 2. Cameră panoramică
    this._updateCamera(dt);

    // Detectare panoramare în pasul 3 din Tutorial
    if (this.mode === 'tutorial') {
      const step = TUTORIAL_STEPS[this.tutorialStep];
      if (step && step.actionKey === 'panned' && !this.tutorialFlags.panned) {
        if (Math.abs(this.camX - this.tutorialCamStart) > 95) {
          this.tutorialFlags.panned = true;
          this._refreshTutorialCard();
        }
      }
    }

    // 3. Arme, foc automat (MP5/Minigun), reîncărcare, respirație optici
    this._updateWeaponsAndFX(dt);

    // 4. Spawn ținte (în Campanie și Antrenament; Tutorial spawnează ținte controlate)
    if (this.mode === 'playing' || this.mode === 'training') {
      this._updateSpawning(dt);
    } else if (this.mode === 'tutorial') {
      this._updateTutorialKeepAlive();
    }

    // 5. Update mișcare ținte & Rachete ghidate (auto-homing)
    this._updateTargets(dt);
    this._updateRockets(dt);

    // 6. Particule & Pop-up-uri
    this._updateParticlesAndPopups(dt);

    // 7. Mini-radar panoramic
    this._updateRadarHUD();
  }

  _updateTutorialKeepAlive() {
    const step = TUTORIAL_STEPS[this.tutorialStep];
    if (!step) return;
    // Dacă ținta de antrenament a ieșit de pe hartă în pasul 6, o respawnăm
    if (step.actionKey === 'hitAutoAir' && !this.tutorialFlags.hitAutoAir && this.targets.length === 0) {
      this._createTarget('helicopter', true);
    }
    if (step.actionKey === 'hitDummy' && !this.tutorialFlags.hitDummy && this.targets.length === 0) {
      this._createTarget('popup_mid', true);
    }
  }

  _updateCamera(dt) {
    let desiredVel = 0;

    if (this.keys.left) desiredVel -= GAME_CONSTANTS.CAMERA_MAX_SPEED_KEY;
    if (this.keys.right) desiredVel += GAME_CONSTANTS.CAMERA_MAX_SPEED_KEY;

    // Mod Android / Touch: Joystick-ul stâng mișcă ȚINTA (crosshair) 360° în toate direcțiile!
    // Iar când ținta ajunge aproape de marginile stânga/dreapta, camera panoramează automat lin.
    if (this.isTouchMode && this.touchControls && this.touchAimAssist) {
      const effSens = this.touchAimAssist.getEffectiveSensitivity(this.activeWeaponId, this.isScoped);
      const jx = this.touchControls.moveVecX;
      const jy = this.touchControls.moveVecY;
      const joyMag = Math.hypot(jx, jy);

      // Curba non-liniară (precizie fină la mișcări mici + rapiditate la marginea joystick-ului)
      let joyDx = 0;
      let joyDy = 0;
      if (joyMag > 0.01) {
        const curved = Math.pow(Math.min(1, joyMag), 1.32);
        const speedBoost = this.touchControls.moveSprint ? 1.25 : 1.0;
        const baseAimSpeed = 660 * effSens * speedBoost;
        joyDx = (jx / joyMag) * curved * baseAimSpeed * dt;
        joyDy = (jy / joyMag) * curved * baseAimSpeed * dt;
      }

      // Opțional, glisarea din zona dreaptă oferă ajustare fină suplimentară
      const delta = this.touchControls.consumeAimDelta(this._touchDeltaScratch);
      const invScale = 1 / Math.max(0.1, this.renderer.scale);
      const dragDx = delta.dx * invScale * effSens * 1.1;
      const dragDy = delta.dy * invScale * effSens * 1.1;

      const rawDx = joyDx + dragDx;
      const rawDy = joyDy + dragDy;
      const playerIsMoving = joyMag > 0.02 || Math.abs(delta.dx) > 0.01 || Math.abs(delta.dy) > 0.01;

      const assisted = this.touchAimAssist.processAim(this, dt, rawDx, rawDy, playerIsMoving);
      this.mouseX = Math.max(0, Math.min(this.viewW, this.mouseX + assisted.dx));
      this.mouseY = Math.max(0, Math.min(this.viewH, this.mouseY + assisted.dy));

      // Panoramare automată fluidă a arenei 2.2x când duci ținta aproape de marginile laterale
      const edgePx = this.viewW * 0.20;
      const scopePanFactor = this.isScoped ? 0.58 : 1.0;
      if (this.mouseX < edgePx && (jx < -0.05 || this.mouseX < this.viewW * 0.11)) {
        const edgeRatio = Math.max(0.25, 1 - this.mouseX / edgePx);
        const pushFactor = jx < -0.05 ? Math.max(0.55, Math.abs(jx)) : 0.65;
        desiredVel =
          -edgeRatio * pushFactor * GAME_CONSTANTS.CAMERA_MAX_SPEED_MOUSE * scopePanFactor;
      } else if (
        this.mouseX > this.viewW - edgePx &&
        (jx > 0.05 || this.mouseX > this.viewW * 0.89)
      ) {
        const edgeRatio = Math.max(0.25, (this.mouseX - (this.viewW - edgePx)) / edgePx);
        const pushFactor = jx > 0.05 ? Math.max(0.55, Math.abs(jx)) : 0.65;
        desiredVel =
          edgeRatio * pushFactor * GAME_CONSTANTS.CAMERA_MAX_SPEED_MOUSE * scopePanFactor;
      }
    } else if (desiredVel === 0 && this.mouseInside) {
      // Control mouse la marginile laterale — EXCLUSIV pe PC
      const edgePx = this.viewW * GAME_CONSTANTS.CAMERA_PAN_EDGE_RATIO;
      const scopeSpeedFactor = this.isScoped ? 0.55 : 1.0;

      if (this.mouseX < edgePx) {
        const strength = Math.pow(1 - this.mouseX / edgePx, 1.35);
        desiredVel = -strength * GAME_CONSTANTS.CAMERA_MAX_SPEED_MOUSE * scopeSpeedFactor;
      } else if (this.mouseX > this.viewW - edgePx) {
        const strength = Math.pow((this.mouseX - (this.viewW - edgePx)) / edgePx, 1.35);
        desiredVel = strength * GAME_CONSTANTS.CAMERA_MAX_SPEED_MOUSE * scopeSpeedFactor;
      }
    }

    const blend = Math.min(1, dt * GAME_CONSTANTS.CAMERA_SMOOTHING);
    this.camVel += (desiredVel - this.camVel) * blend;
    this.camX = Math.max(0, Math.min(this.maxCamX, this.camX + this.camVel * dt));
  }

  _updateWeaponsAndFX(dt) {
    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.muzzleFlashTimer > 0) this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
    if (this.hitmarkerTimer > 0) this.hitmarkerTimer = Math.max(0, this.hitmarkerTimer - dt);
    if (this.penaltyFlash > 0) this.penaltyFlash = Math.max(0, this.penaltyFlash - dt * 2.8);

    // Foc automat continuu (PC: leftMouseDown | Touch: touchFireHeld)
    const weapon = WEAPONS[this.activeWeaponId];
    const manualFireHeld = this.isTouchMode ? this.touchFireHeld : this.leftMouseDown;
    if (manualFireHeld && weapon && weapon.automatic && !this.isReloading && this.fireCooldown <= 0) {
      this.fireShot();
    }

    // Auto-Fire opțional — EXCLUSIV Android / Touch (nu rulează niciodată pe PC!)
    if (this.isTouchMode && this.touchAimAssist) {
      const shouldAutoFire = this.touchAimAssist.updateAutoFire(this, dt, this.touchFireHeld);
      this.autoFireLocked = this.touchAimAssist.autoFireLocked;
      if (shouldAutoFire) {
        this.fireShot();
      }
      this.touchControls?.syncVisualState({
        isScoped: this.isScoped,
        needsReload: !this._isInfiniteAmmo() && this.ammo[this.activeWeaponId] <= 0,
        isReloading: this.isReloading,
      });
    } else {
      this.autoFireLocked = false;
    }

    if (this.recoilAmount > 0) {
      const decay = this.activeWeaponId === 'sniper' ? 3.2 : this.activeWeaponId === 'minigun' ? 9.0 : 6.5;
      this.recoilAmount = Math.max(0, this.recoilAmount - dt * decay);
    }

    if (this.equipProgress < 1) {
      this.equipProgress = Math.min(1, this.equipProgress + dt / GAME_CONSTANTS.EQUIP_DURATION);
    }

    if (this.isReloading) {
      this.reloadTimer -= dt;
      this.reloadProgress = Math.max(0, Math.min(1, 1 - this.reloadTimer / this.reloadDuration));
      this.ui.hudReloadBarFill.style.width = `${Math.round(this.reloadProgress * 100)}%`;

      if (this.reloadTimer <= 0) {
        this.ammo[this.activeWeaponId] = weapon.magSize;
        this.isReloading = false;
        this.reloadProgress = 0;
        this._syncScopeState(false);
        this._updateWeaponHUD();
      }
    }

    // Respirație specifică fiecărei optici ADS
    if (this.isScoped && weapon) {
      this.scopeSwayX = Math.sin(this.elapsed * weapon.swaySpeedX) * weapon.swayAmpX;
      this.scopeSwayY = Math.cos(this.elapsed * weapon.swaySpeedY) * weapon.swayAmpY;
    } else {
      this.scopeSwayX = 0;
      this.scopeSwayY = 0;
    }

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const amp = this.shakeIntensity * (this.shakeTimer / 0.16);
      this.shakeOffsetX = (Math.random() - 0.5) * 2 * amp;
      this.shakeOffsetY = (Math.random() - 0.5) * 2 * amp;
    } else {
      this.shakeOffsetX = 0;
      this.shakeOffsetY = 0;
      this.shakeIntensity = 0;
    }
  }

  _updateSpawning(dt) {
    const lvl = this.currentLevel;
    const isTraining = this.mode === 'training';

    if (this.shieldTimer > 0) this.shieldTimer -= dt;

    // Golden Target
    const goldenCd = isTraining ? 15 : lvl.goldenCooldown;
    if (goldenCd < 500) {
      this.goldenTimer -= dt;
      const hasGolden = this.targets.some((t) => t.typeId === 'golden');
      if (this.goldenTimer <= 0 && !hasGolden) {
        this._createTarget('golden', false);
        this.goldenTimer = goldenCd * (0.85 + Math.random() * 0.3);
      }
    }

    // Ținte Militare Aeriene Rare (Dronă de Război, Elicopter, Avion F-16)
    const airPool = isTraining ? ['war_drone', 'helicopter', 'fighter_jet'] : lvl.militaryPool || [];
    const airCd = isTraining ? 14 : lvl.militaryCooldown || 999;
    if (airPool.length > 0 && airCd < 500) {
      this.militaryTimer -= dt;
      const hasAir = this.targets.some((t) => t.isMilitaryAir);
      if (this.militaryTimer <= 0 && !hasAir) {
        const chosenAir = airPool[Math.floor(Math.random() * airPool.length)];
        this._createTarget(chosenAir, false);
        this.militaryTimer = airCd * (0.85 + Math.random() * 0.3);
      }
    }

    // Roboței la ferestrele clădirilor din fundal
    const winCd = isTraining ? 5.5 : lvl.windowBotCooldown || 6.5;
    this.windowBotTimer -= dt;
    const winCount = this.targets.filter((t) => t.typeId === 'window_bot').length;
    if (this.windowBotTimer <= 0 && winCount < 2) {
      this._createTarget('window_bot', false);
      this.windowBotTimer = winCd * (0.8 + Math.random() * 0.4);
    }

    // Elicopter Medical (NO SHOOT — din Nivelul 3+)
    const medCd = isTraining ? 999 : lvl.medHeliCooldown || 999;
    if (medCd < 500) {
      this.medHeliTimer -= dt;
      const hasMed = this.targets.some((t) => t.typeId === 'med_heli');
      if (this.medHeliTimer <= 0 && !hasMed) {
        this._createTarget('med_heli', false);
        this.medHeliTimer = medCd * (0.85 + Math.random() * 0.35);
      }
    }

    // Ținte regulate
    this.spawnTimer -= dt;
    const maxConc = isTraining ? 8 : lvl.maxConcurrent;
    const regularCount = this.targets.filter(
      (t) => t.typeId !== 'golden' && !t.isMilitaryAir && !t.isBoss && t.typeId !== 'window_bot' && t.typeId !== 'med_heli'
    ).length;
    if (this.spawnTimer <= 0 && regularCount < maxConc) {
      this._spawnRegularTarget(false);
      const baseInt = isTraining ? 0.72 : lvl.spawnInterval;
      const urgency = regularCount <= 2 ? 0.55 : 1.0;
      this.spawnTimer = baseInt * urgency * (0.82 + Math.random() * 0.36);
    }
  }

  _updateTargets(dt) {
    const remaining = [];

    for (const target of this.targets) {
      if (target.behavior === 'popup' || target.behavior === 'window') {
        if (target.phase === 'rising') {
          target.reveal = Math.min(1, target.reveal + dt * 3.6);
          if (target.reveal >= 1) target.phase = 'stay';
        } else if (target.phase === 'stay') {
          target.stayTimer -= dt;
          if (target.stayTimer <= 0) target.phase = 'falling';
        } else if (target.phase === 'falling') {
          target.reveal = Math.max(0, target.reveal - dt * 3.0);
          if (target.reveal <= 0) continue;
        }
        if (target.behavior === 'popup') {
          const ease = 1 - Math.pow(1 - target.reveal, 2.2);
          target.wy = target.hiddenY + (target.shownY - target.hiddenY) * ease;
        }
        remaining.push(target);
      } else if (target.behavior === 'boss') {
        // Mini-Boss patrulează continuu în interiorul arenei și NU dispare până nu e doborât!
        target.age += dt;
        target.wx += target.vx * dt;
        const margin = 160;
        if (target.wx < margin) {
          target.wx = margin;
          target.vx = Math.abs(target.vx);
        } else if (target.wx > target.planeW - margin) {
          target.wx = target.planeW - margin;
          target.vx = -Math.abs(target.vx);
        }
        target.wy =
          target.baseY + Math.sin(target.age * target.waveFreq + target.wavePhase) * target.waveAmp;
        remaining.push(target);
      } else {
        target.age += dt;
        target.wx += target.vx * dt;

        if (target.waveAmp > 0) {
          target.wy =
            target.baseY + Math.sin(target.age * target.waveFreq + target.wavePhase) * target.waveAmp;
        }

        if (target.vx > 0 && target.wx > target.planeW + 170) continue;
        if (target.vx < 0 && target.wx < -170) continue;
        remaining.push(target);
      }
    }

    this.targets = remaining;
  }

  _updateParticlesAndPopups(dt) {
    const nextParticles = [];
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      if (p.screenSpace) p.x += p.vx * dt;
      else p.wx += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 540 * dt;
      p.rot += p.vrot * dt;
      nextParticles.push(p);
    }
    this.particles = nextParticles;

    const nextPopups = [];
    for (const pop of this.popups) {
      pop.life -= dt;
      if (pop.life <= 0) continue;
      pop.y += pop.vy * dt;
      pop.vy *= 0.96;
      nextPopups.push(pop);
    }
    this.popups = nextPopups;
  }

  /* ========================================================================
     ACTUALIZARE HUD DOM
     ======================================================================== */

  _updateAllHUD(pulseScore = false) {
    const lvl = this.currentLevel;
    if (this.mode === 'training') {
      this.ui.hudLevelBadge.textContent = 'ANTRENAMENT';
      this.ui.hudArenaName.textContent = `${lvl.id}. ${lvl.name}`;
    } else if (this.mode === 'tutorial') {
      this.ui.hudLevelBadge.textContent = 'TUTORIAL';
      this.ui.hudArenaName.textContent = 'Ghid Interactiv';
    } else {
      this.ui.hudLevelBadge.textContent = `NIVEL ${lvl.id} / ${LEVELS.length}`;
      this.ui.hudArenaName.textContent = lvl.name;
    }

    this._updateTimerHUD();
    this._updateScoreHUD(pulseScore);
    this._updateComboHUD();
    this._updateWeaponHUD();
    this._updateRadarHUD();
  }

  _updateTimerHUD() {
    if (this.mode === 'training' || this.mode === 'tutorial') {
      this.ui.hudTimer.textContent = '∞';
      this.ui.hudTimer.classList.remove('timer-danger');
      return;
    }
    const sec = Math.ceil(this.timeLeft);
    this.ui.hudTimer.textContent = `${sec}s`;
    this.ui.hudTimer.classList.toggle('timer-danger', sec <= 10);
  }

  _updateScoreHUD(pulse = false) {
    const lvl = this.currentLevel;
    this.ui.hudTotalScore.textContent = this.totalScore.toLocaleString('ro-RO');

    if (this.mode === 'tutorial') {
      this.ui.hudThresholdText.textContent = `${this.levelScore.toLocaleString('ro-RO')} pct (Exercițiu)`;
      this.ui.hudThresholdFill.style.width = '100%';
      this.ui.hudThresholdFill.classList.add('reached');
      this.ui.hudThresholdBadge.classList.add('hidden');
    } else {
      this.ui.hudThresholdText.textContent = `${this.levelScore.toLocaleString('ro-RO')} / ${lvl.targetScore.toLocaleString('ro-RO')} pct`;
      const pct = Math.min(100, (this.levelScore / lvl.targetScore) * 100);
      this.ui.hudThresholdFill.style.width = `${pct.toFixed(1)}%`;
      const reached = this.levelScore >= lvl.targetScore;
      this.ui.hudThresholdFill.classList.toggle('reached', reached);
      this.ui.hudThresholdBadge.classList.toggle('hidden', !reached);
    }

    if (pulse) {
      this._pulseElement(this.ui.hudTotalScore);
      this._pulseElement(this.ui.hudThresholdText);
    }
  }

  _pulseElement(el) {
    el.classList.remove('score-pulse');
    void el.offsetWidth;
    el.classList.add('score-pulse');
  }

  _updateComboHUD() {
    const tier = getComboTier(this.comboStreak);
    this.ui.hudComboMult.textContent = tier.label;
    this.ui.hudComboMult.style.color = tier.color;
    this.ui.hudComboStreak.textContent = `${this.comboStreak} HIT`;

    this.ui.hudComboBox.classList.remove('hot', 'fire', 'max');
    if (this.comboStreak >= 10) this.ui.hudComboBox.classList.add('max');
    else if (this.comboStreak >= 6) this.ui.hudComboBox.classList.add('fire');
    else if (this.comboStreak >= 3) this.ui.hudComboBox.classList.add('hot');
  }

  _updateWeaponHUD() {
    const wid = this.activeWeaponId;
    const weapon = WEAPONS[wid];
    const infinite = this._isInfiniteAmmo();
    const currentAmmo = this.ammo[wid];

    this.ui.slotPistol.classList.toggle('active', wid === 'pistol');
    this.ui.slotSniper.classList.toggle('active', wid === 'sniper');
    this.ui.slotMp5.classList.toggle('active', wid === 'mp5');
    this.ui.slotMinigun.classList.toggle('active', wid === 'minigun');
    this.ui.slotRocket.classList.toggle('active', wid === 'rocket');

    this.ui.ammoPanel.classList.remove('sniper-mode', 'mp5-mode', 'minigun-mode', 'rocket-mode');
    if (wid === 'sniper') this.ui.ammoPanel.classList.add('sniper-mode');
    if (wid === 'mp5') this.ui.ammoPanel.classList.add('mp5-mode');
    if (wid === 'minigun') this.ui.ammoPanel.classList.add('minigun-mode');
    if (wid === 'rocket') this.ui.ammoPanel.classList.add('rocket-mode');

    this.ui.hudWeaponLabel.textContent = weapon.name.toUpperCase();
    this.ui.hudSkinTag.textContent = this.activeSkin.name.toUpperCase();
    this.ui.hudAmmoCount.textContent = infinite ? '∞ / ∞' : `${currentAmmo} / ${weapon.magSize}`;
    this.ui.hudAmmoCount.classList.toggle('empty', !infinite && currentAmmo === 0);

    // Pips vizuale (maxim 20 segmente ca să arate curat și pentru MP5 30 / Minigun 100)
    const pipCount = Math.min(20, weapon.magSize);
    const activePips = infinite
      ? pipCount
      : Math.ceil((currentAmmo / weapon.magSize) * pipCount);

    this.ui.hudAmmoPips.innerHTML = '';
    for (let i = 0; i < pipCount; i++) {
      const pip = document.createElement('div');
      pip.className = i < activePips ? 'ammo-pip' : 'ammo-pip spent';
      this.ui.hudAmmoPips.appendChild(pip);
    }

    this.ui.hudReloadBarWrap.classList.toggle('hidden', !this.isReloading);
    if (!this.isReloading) {
      this.ui.hudReloadBarFill.style.width = '0%';
    }
    this.ui.hudReloadPrompt.classList.toggle('hidden', infinite || this.isReloading || currentAmmo > 0);
  }

  _updateRadarHUD() {
    if (!this.ui.hudRadarViewport || this.maxCamX <= 0) return;

    const viewRatio = 1 / GAME_CONSTANTS.ARENA_WIDTH_MULTIPLIER;
    const leftPct = (this.camX / this.maxCamX) * (1 - viewRatio) * 100;
    this.ui.hudRadarViewport.style.left = `${leftPct.toFixed(1)}%`;

    const frag = document.createDocumentFragment();
    for (const target of this.targets) {
      if (target.behavior === 'popup' && target.reveal < 0.3) continue;
      const plane = DEPTH_PLANES[target.depth];
      const planeW = this.renderer.getPlaneWidth(plane.parallax, this.viewW);
      const u = Math.max(0.02, Math.min(0.98, target.wx / planeW));

      const dot = document.createElement('div');
      dot.className = 'radar-dot';
      if (target.isBoss) dot.classList.add('boss');
      else if (target.isMilitaryAir) dot.classList.add('air');
      else if (target.typeId === 'mini_tank') dot.classList.add('tank');
      else if (target.typeId === 'golden') dot.classList.add('golden');
      else if (target.typeId === 'shield' || target.typeId === 'med_heli') dot.classList.add('shield');
      else if (target.typeId === 'micro_peek' || target.typeId === 'micro_orb') dot.classList.add('micro');
      dot.style.left = `${(u * 100).toFixed(1)}%`;
      frag.appendChild(dot);
    }
    this.ui.hudRadarDots.innerHTML = '';
    this.ui.hudRadarDots.appendChild(frag);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new DragosRivalsGame();
});
