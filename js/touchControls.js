/**
 * DRAGOS RIVALS — Manager Multi-Touch dedicat Android (Telefoane & Tablete)
 * Urmărește independent fiecare deget prin touch.identifier:
 * - Stânga: Joystick analogic 360° pentru deplasare/panoramare (cu boost la marginea exterioară)
 * - Dreapta: Zonă de țintire / joystick virtual flotant X/Y (echivalent mouse)
 * - Butoane ergonomice semi-transparente: Fire principal, Fire secundar (stânga-sus),
 *   Lunetă/ADS (toggle), Reload și Schimbă Armă (exclusiv acțiunile reale ale jocului).
 */

export class TouchControls {
  constructor(container, deviceInfo, callbacks) {
    this.container = container;
    this.deviceInfo = deviceInfo;
    this.cb = callbacks;

    // Stări active multi-touch (urmărite independent prin touch.identifier)
    this.moveTouchId = null;
    this.moveOriginX = 0;
    this.moveOriginY = 0;
    this.moveVecX = 0; // -1 .. 1
    this.moveVecY = 0; // -1 .. 1
    this.moveSprint = false;

    this.aimTouchId = null;
    this.aimOriginX = 0;
    this.aimOriginY = 0;
    this.aimLastX = 0;
    this.aimLastY = 0;
    this.pendingAimDx = 0;
    this.pendingAimDy = 0;

    // Butoane apăsate (tracking per button prin Set de touch identifiers)
    this.primaryFireTouches = new Set();
    this.secondaryFireTouches = new Set();

    // Parametri joystick
    this.moveRadius = deviceInfo.isTablet ? 58 : 50;
    this.moveDeadzone = 0.14;
    this.aimDeadzonePx = 0.7;

    this.visible = false;
    this.els = {};

    this._buildDOM();
    this._bindTouchEvents();
  }

  _buildDOM() {
    this.container.innerHTML = `
      <!-- Zonă stânga: Joystick analogic 360° pentru mișcarea țintei (sus/jos/stânga/dreapta + panoramare la margini) -->
      <div id="touchMoveZone" class="touch-zone-left">
        <div id="touchMoveBase" class="touch-joy-base">
          <div class="touch-joy-ring"></div>
          <span class="touch-joy-cross-v">▲<br/>▼</span>
          <span class="touch-joy-arrows">◀ ▶</span>
          <div id="touchMoveKnob" class="touch-joy-knob"></div>
        </div>
      </div>

      <!-- Zonă dreapta: Ajustare fină opțională prin glisare liberă (fără a bloca sloturile de arme) -->
      <div id="touchAimZone" class="touch-zone-right">
        <div id="touchAimFloat" class="touch-aim-float hidden">
          <div id="touchAimKnob" class="touch-aim-knob"></div>
        </div>
      </div>

      <!-- Buton secundar FIRE (stânga-sus ergonomic pentru control cu două mâini) -->
      <button id="touchBtnFireAlt" class="touch-btn touch-btn-fire-alt" type="button" aria-label="Foc secundar">
        <span class="tbtn-icon">🔥</span>
        <span class="tbtn-label">FOC</span>
      </button>

      <!-- Cluster butoane acțiune dreapta (ergonomic arc pentru degetul mare drept) -->
      <div class="touch-action-cluster">
        <button id="touchBtnFire" class="touch-btn touch-btn-fire" type="button" aria-label="Trage">
          <span class="tbtn-icon">🎯</span>
          <span class="tbtn-label">TRAGE</span>
        </button>

        <button id="touchBtnAds" class="touch-btn touch-btn-ads" type="button" aria-label="Lunetă / Țintă">
          <span class="tbtn-icon">🔭</span>
          <span class="tbtn-label">LUNETĂ</span>
        </button>

        <button id="touchBtnReload" class="touch-btn touch-btn-reload" type="button" aria-label="Reîncarcă">
          <span class="tbtn-icon">↻</span>
          <span class="tbtn-label">REÎNC.</span>
        </button>

        <button id="touchBtnSwitch" class="touch-btn touch-btn-switch" type="button" aria-label="Schimbă arma">
          <span class="tbtn-icon">⇄</span>
          <span class="tbtn-label">ARMĂ</span>
        </button>
      </div>
    `;

    this.els = {
      moveZone: this.container.querySelector('#touchMoveZone'),
      moveBase: this.container.querySelector('#touchMoveBase'),
      moveKnob: this.container.querySelector('#touchMoveKnob'),
      aimZone: this.container.querySelector('#touchAimZone'),
      aimFloat: this.container.querySelector('#touchAimFloat'),
      aimKnob: this.container.querySelector('#touchAimKnob'),
      btnFire: this.container.querySelector('#touchBtnFire'),
      btnFireAlt: this.container.querySelector('#touchBtnFireAlt'),
      btnAds: this.container.querySelector('#touchBtnAds'),
      btnReload: this.container.querySelector('#touchBtnReload'),
      btnSwitch: this.container.querySelector('#touchBtnSwitch'),
    };
  }

  _bindTouchEvents() {
    // 1. Joystick stânga (Deplasare / Panoramare)
    this.els.moveZone.addEventListener(
      'touchstart',
      (e) => {
        if (!this.visible) return;
        e.preventDefault();
        this.cb.onAnyTouch?.();

        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (this.moveTouchId === null) {
            this.moveTouchId = t.identifier;
            const rect = this.els.moveBase.getBoundingClientRect();
            this.moveOriginX = rect.left + rect.width * 0.5;
            this.moveOriginY = rect.top + rect.height * 0.5;
            this.els.moveBase.classList.add('active');
            this._updateMoveStick(t.clientX, t.clientY);
          }
        }
      },
      { passive: false }
    );

    this.els.moveZone.addEventListener(
      'touchmove',
      (e) => {
        if (!this.visible || this.moveTouchId === null) return;
        e.preventDefault();
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === this.moveTouchId) {
            this._updateMoveStick(t.clientX, t.clientY);
          }
        }
      },
      { passive: false }
    );

    const endMove = (e) => {
      if (this.moveTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === this.moveTouchId) {
          this._resetMoveStick();
        }
      }
    };
    this.els.moveZone.addEventListener('touchend', endMove, { passive: false });
    this.els.moveZone.addEventListener('touchcancel', endMove, { passive: false });

    // 2. Zonă dreapta: Țintire / Cameră (glisare liberă cu feedback vizual tip joystick flotant)
    this.els.aimZone.addEventListener(
      'touchstart',
      (e) => {
        if (!this.visible) return;
        e.preventDefault();
        this.cb.onAnyTouch?.();

        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (this.aimTouchId === null) {
            this.aimTouchId = t.identifier;
            this.aimOriginX = t.clientX;
            this.aimOriginY = t.clientY;
            this.aimLastX = t.clientX;
            this.aimLastY = t.clientY;
            this._showAimFloat(t.clientX, t.clientY);
          }
        }
      },
      { passive: false }
    );

    this.els.aimZone.addEventListener(
      'touchmove',
      (e) => {
        if (!this.visible || this.aimTouchId === null) return;
        e.preventDefault();
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === this.aimTouchId) {
            const dx = t.clientX - this.aimLastX;
            const dy = t.clientY - this.aimLastY;
            this.aimLastX = t.clientX;
            this.aimLastY = t.clientY;

            if (Math.abs(dx) >= this.aimDeadzonePx || Math.abs(dy) >= this.aimDeadzonePx) {
              this.pendingAimDx += dx;
              this.pendingAimDy += dy;
            }
            this._updateAimFloatKnob(t.clientX, t.clientY);
          }
        }
      },
      { passive: false }
    );

    const endAim = (e) => {
      if (this.aimTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === this.aimTouchId) {
          this._resetAimTouch();
        }
      }
    };
    this.els.aimZone.addEventListener('touchend', endAim, { passive: false });
    this.els.aimZone.addEventListener('touchcancel', endAim, { passive: false });

    // 3. Butoane Fire (principal dreapta + secundar stânga-sus) — suportă și mouse fallback pentru DevTools ?touch=1!
    this._bindHoldButton(this.els.btnFire, this.primaryFireTouches, () => this._syncFireState(true));
    this._bindHoldButton(this.els.btnFireAlt, this.secondaryFireTouches, () => this._syncFireState(true));

    // 4. Buton Lunetă / ADS (Toggle)
    this._bindTapButton(this.els.btnAds, () => this.cb.onToggleAds?.());

    // 5. Buton Reîncărcare
    this._bindTapButton(this.els.btnReload, () => this.cb.onReload?.());

    // 6. Buton Schimbare Armă
    this._bindTapButton(this.els.btnSwitch, () => this.cb.onSwitchWeapon?.());

    // Fallback mouse pentru testare comodă pe desktop cu ?touch=1 în DevTools fără Touch Simulation activat
    if (this.deviceInfo.isForcedTouch) {
      this._bindDesktopFallbackForDebug();
    }
  }

  _bindHoldButton(el, idSet, onChange) {
    el.addEventListener(
      'touchstart',
      (e) => {
        if (!this.visible) return;
        e.preventDefault();
        e.stopPropagation();
        this.cb.onAnyTouch?.();
        for (let i = 0; i < e.changedTouches.length; i++) {
          idSet.add(e.changedTouches[i].identifier);
        }
        el.classList.add('pressed');
        onChange();
      },
      { passive: false }
    );

    const release = (e) => {
      e.preventDefault();
      e.stopPropagation();
      for (let i = 0; i < e.changedTouches.length; i++) {
        idSet.delete(e.changedTouches[i].identifier);
      }
      if (idSet.size === 0) el.classList.remove('pressed');
      onChange();
    };
    el.addEventListener('touchend', release, { passive: false });
    el.addEventListener('touchcancel', release, { passive: false });

    // Fallback click/mousedown pentru testare cu mouse în ?touch=1
    el.addEventListener('mousedown', (e) => {
      if (!this.visible) return;
      e.stopPropagation();
      this.cb.onAnyTouch?.();
      idSet.add('mouse');
      el.classList.add('pressed');
      onChange();
    });
    window.addEventListener('mouseup', () => {
      if (idSet.has('mouse')) {
        idSet.delete('mouse');
        if (idSet.size === 0) el.classList.remove('pressed');
        onChange();
      }
    });
  }

  _bindTapButton(el, callback) {
    let lastTouchTs = 0;
    el.addEventListener(
      'touchstart',
      (e) => {
        if (!this.visible) return;
        e.preventDefault();
        e.stopPropagation();
        lastTouchTs = performance.now();
        this.cb.onAnyTouch?.();
        el.classList.add('pressed');
        callback();
      },
      { passive: false }
    );
    const release = (e) => {
      e.preventDefault();
      e.stopPropagation();
      el.classList.remove('pressed');
    };
    el.addEventListener('touchend', release, { passive: false });
    el.addEventListener('touchcancel', release, { passive: false });

    el.addEventListener('click', (e) => {
      if (!this.visible) return;
      e.stopPropagation();
      // Evită dubla declanșare touchstart + click sintetic
      if (performance.now() - lastTouchTs < 400) return;
      this.cb.onAnyTouch?.();
      callback();
    });
  }

  /** Permite tragerea joystick-urilor și cu mouse-ul pe PC când ?touch=1 este activ pentru QA rapid */
  _bindDesktopFallbackForDebug() {
    let mouseMoveStick = false;
    let mouseAimDrag = false;

    this.els.moveZone.addEventListener('mousedown', (e) => {
      if (!this.visible) return;
      e.stopPropagation();
      mouseMoveStick = true;
      const rect = this.els.moveBase.getBoundingClientRect();
      this.moveOriginX = rect.left + rect.width * 0.5;
      this.moveOriginY = rect.top + rect.height * 0.5;
      this.els.moveBase.classList.add('active');
      this._updateMoveStick(e.clientX, e.clientY);
    });

    this.els.aimZone.addEventListener('mousedown', (e) => {
      if (!this.visible || e.button !== 0) return;
      e.stopPropagation();
      mouseAimDrag = true;
      this.aimOriginX = e.clientX;
      this.aimOriginY = e.clientY;
      this.aimLastX = e.clientX;
      this.aimLastY = e.clientY;
      this._showAimFloat(e.clientX, e.clientY);
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.visible) return;
      if (mouseMoveStick) {
        this._updateMoveStick(e.clientX, e.clientY);
      } else if (mouseAimDrag) {
        this.pendingAimDx += e.clientX - this.aimLastX;
        this.pendingAimDy += e.clientY - this.aimLastY;
        this.aimLastX = e.clientX;
        this.aimLastY = e.clientY;
        this._updateAimFloatKnob(e.clientX, e.clientY);
      }
    });

    window.addEventListener('mouseup', () => {
      if (mouseMoveStick) {
        mouseMoveStick = false;
        this._resetMoveStick();
      }
      if (mouseAimDrag) {
        mouseAimDrag = false;
        this._resetAimTouch();
      }
    });
  }

  _updateMoveStick(clientX, clientY) {
    const dx = clientX - this.moveOriginX;
    const dy = clientY - this.moveOriginY;
    const dist = Math.hypot(dx, dy);
    const maxR = this.moveRadius;
    const clamped = Math.min(dist, maxR);
    const angle = Math.atan2(dy, dx);

    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;
    this.els.moveKnob.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;

    const normDist = clamped / maxR;
    if (normDist < this.moveDeadzone) {
      this.moveVecX = 0;
      this.moveVecY = 0;
      this.moveSprint = false;
      this.els.moveBase.classList.remove('sprint');
    } else {
      const scaled = (normDist - this.moveDeadzone) / (1 - this.moveDeadzone);
      this.moveVecX = Math.cos(angle) * scaled;
      this.moveVecY = Math.sin(angle) * scaled;
      this.moveSprint = normDist >= 0.88; // Boost automat la marginea exterioară!
      this.els.moveBase.classList.toggle('sprint', this.moveSprint);
    }
  }

  _resetMoveStick() {
    this.moveTouchId = null;
    this.moveVecX = 0;
    this.moveVecY = 0;
    this.moveSprint = false;
    this.els.moveKnob.style.transform = 'translate(0px, 0px)';
    this.els.moveBase.classList.remove('active', 'sprint');
  }

  _showAimFloat(clientX, clientY) {
    const rect = this.els.aimZone.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    this.els.aimFloat.style.left = `${x}px`;
    this.els.aimFloat.style.top = `${y}px`;
    this.els.aimKnob.style.transform = 'translate(0px, 0px)';
    this.els.aimFloat.classList.remove('hidden');
  }

  _updateAimFloatKnob(clientX, clientY) {
    const dx = clientX - this.aimOriginX;
    const dy = clientY - this.aimOriginY;
    const dist = Math.hypot(dx, dy);
    const maxR = 32;
    const clamped = Math.min(dist, maxR);
    const a = Math.atan2(dy, dx);
    this.els.aimKnob.style.transform = `translate(${(Math.cos(a) * clamped).toFixed(1)}px, ${(Math.sin(a) * clamped).toFixed(1)}px)`;
  }

  _resetAimTouch() {
    this.aimTouchId = null;
    this.els.aimFloat.classList.add('hidden');
  }

  _syncFireState(triggerTapShot = false) {
    const firing = this.isFireHeld();
    this.cb.onFireStateChange?.(firing, triggerTapShot);
  }

  isFireHeld() {
    return this.primaryFireTouches.size > 0 || this.secondaryFireTouches.size > 0;
  }

  /** Extrage și consumă delta-ul de țintire acumulat în frame-ul curent */
  consumeAimDelta(out) {
    out.dx = this.pendingAimDx;
    out.dy = this.pendingAimDy;
    this.pendingAimDx = 0;
    this.pendingAimDy = 0;
    return out;
  }

  /** Afișează/ascunde controalele touch (vizibile DOAR în gameplay activ) */
  setVisible(show) {
    this.visible = Boolean(show);
    this.container.classList.toggle('hidden', !this.visible);
    this.container.setAttribute('aria-hidden', this.visible ? 'false' : 'true');
    if (!this.visible) {
      this.resetAllInputs();
    }
  }

  resetAllInputs() {
    this._resetMoveStick();
    this._resetAimTouch();
    this.pendingAimDx = 0;
    this.pendingAimDy = 0;
    this.primaryFireTouches.clear();
    this.secondaryFireTouches.clear();
    this.els.btnFire?.classList.remove('pressed');
    this.els.btnFireAlt?.classList.remove('pressed');
    this.cb.onFireStateChange?.(false, false);
  }

  /** Actualizează stările vizuale ale butoanelor (ADS activ, Reload necesar) */
  syncVisualState({ isScoped, needsReload, isReloading }) {
    if (!this.els.btnAds) return;
    this.els.btnAds.classList.toggle('active-toggle', Boolean(isScoped));
    this.els.btnReload.classList.toggle('needs-reload', Boolean(needsReload && !isReloading));
    this.els.btnReload.classList.toggle('reloading', Boolean(isReloading));
  }
}
