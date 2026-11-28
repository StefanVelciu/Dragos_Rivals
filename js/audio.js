/**
 * DRAGOS RIVALS — Motor Audio Procedural (Web Audio API)
 * Zero fișiere audio externe: toate efectele sunt sintetizate în timp real.
 */

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.noiseBuffer = null;

    try {
      const saved = localStorage.getItem('dragos_rivals_sound_v1');
      if (saved === 'off') this.muted = true;
    } catch {
      // Ignoră dacă localStorage nu este disponibil
    }
  }

  /** Inițializează sau reia AudioContext după o interacțiune a utilizatorului */
  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.noiseBuffer = this._createNoiseBuffer(1.5);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    try {
      localStorage.setItem('dragos_rivals_sound_v1', this.muted ? 'off' : 'on');
    } catch {
      // Ignoră
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  _ready() {
    if (this.muted) return false;
    this.unlock();
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  _createNoiseBuffer(durationSec) {
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  /** Sunet sec, rapid de pistol tactic */
  playPistolShot() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    // Tranzient de impact (zgomot filtrat bandpass)
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1650, now);
    filter.frequency.exponentialRampToValueAtTime(380, now + 0.08);
    filter.Q.value = 1.2;

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.42, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.ctx.destination);
    noise.start(now);
    noise.stop(now + 0.1);

    // Lovitură mecanică de slide / punch
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(290, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.07);

    const oGain = this.ctx.createGain();
    oGain.gain.setValueAtTime(0.32, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    osc.connect(oGain);
    oGain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  /** Detunătură grea de sniper + acțiune bolt-action discretă */
  playSniperShot() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    // Boom greu low-end
    const sub = this.ctx.createOscillator();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(155, now);
    sub.frequency.exponentialRampToValueAtTime(32, now + 0.28);

    const subFilter = this.ctx.createBiquadFilter();
    subFilter.type = 'lowpass';
    subFilter.frequency.setValueAtTime(420, now);

    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(0.55, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

    sub.connect(subFilter);
    subFilter.connect(subGain);
    subGain.connect(this.ctx.destination);
    sub.start(now);
    sub.stop(now + 0.34);

    // Crack supersonic
    const crack = this.ctx.createBufferSource();
    crack.buffer = this.noiseBuffer;
    const crackFilter = this.ctx.createBiquadFilter();
    crackFilter.type = 'highpass';
    crackFilter.frequency.setValueAtTime(900, now);

    const crackGain = this.ctx.createGain();
    crackGain.gain.setValueAtTime(0.48, now);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    crack.connect(crackFilter);
    crackFilter.connect(crackGain);
    crackGain.connect(this.ctx.destination);
    crack.start(now);
    crack.stop(now + 0.26);

    // Sunet mecanic bolt-action după 0.28s
    this._clickTone(1150, 720, now + 0.28, 0.045, 0.09);
    this._clickTone(820, 1320, now + 0.37, 0.045, 0.08);
  }

  /** Sunet scurt și nervos de MP5 SMG */
  playMp5Shot() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1900, now);
    filter.frequency.exponentialRampToValueAtTime(520, now + 0.055);
    filter.Q.value = 1.4;

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.28, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.ctx.destination);
    noise.start(now);
    noise.stop(now + 0.065);

    this._clickTone(340, 95, now, 0.045, 0.22);
  }

  /** Sunet greu rotativ de Vulcan Minigun */
  playMinigunShot() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.05);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);

    // Zgomot scurt de țeavă
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.16, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.042);
    noise.connect(nGain);
    nGain.connect(this.ctx.destination);
    noise.start(now);
    noise.stop(now + 0.045);
  }

  /** Sunet de apariție pentru avioane cu reacție / elicoptere militare */
  playAircraftSpawn(typeId) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    if (typeId === 'fighter_jet') {
      // Vâjâit supersonic de F-16
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(420, now);
      filter.frequency.exponentialRampToValueAtTime(2200, now + 0.28);
      filter.frequency.exponentialRampToValueAtTime(280, now + 0.65);
      filter.Q.value = 2.0;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.01, now);
      gain.gain.linearRampToValueAtTime(0.22, now + 0.25);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.68);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      noise.start(now);
      noise.stop(now + 0.7);
    } else if (typeId === 'helicopter') {
      // Bătăi ritmice de elice de elicopter
      for (let i = 0; i < 4; i++) {
        this._clickTone(115, 62, now + i * 0.095, 0.075, 0.16);
      }
    } else {
      // Semnal tactic UAV Dronă de Război
      this._clickTone(780, 1180, now, 0.09, 0.10);
      this._clickTone(980, 1420, now + 0.10, 0.11, 0.09);
    }
  }

  /** Sunet special de deblocare Skin Nou */
  playSkinUnlock() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    [587.33, 739.99, 880, 1174.66].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      const t = now + i * 0.075;
      osc.frequency.setValueAtTime(f, t);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.2, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.34);
    });
  }

  /** Sunet lansare rachetă ghidată (Quad Rocket Launcher) */
  playRocketLaunch() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    // Whoosh de propulsie
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(950, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.36);
    filter.Q.value = 0.9;

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.45, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.ctx.destination);
    noise.start(now);
    noise.stop(now + 0.4);

    // Impuls low-end de lansare
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.25);
    const oGain = this.ctx.createGain();
    oGain.gain.setValueAtTime(0.38, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(oGain);
    oGain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  /** Explozie puternică de rachetă sau distrugere Mini-Boss / Tanc */
  playExplosion() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(980, now);
    filter.frequency.exponentialRampToValueAtTime(90, now + 0.48);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.55, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.ctx.destination);
    noise.start(now);
    noise.stop(now + 0.55);

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(110, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.45);
    const sGain = this.ctx.createGain();
    sGain.gain.setValueAtTime(0.55, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    sub.connect(sGain);
    sGain.connect(this.ctx.destination);
    sub.start(now);
    sub.stop(now + 0.5);
  }

  /** Sunet spargere scut energetic (Mini-Tanc) */
  playShieldBreak() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._clickTone(2200, 780, now, 0.14, 0.22);
    this._clickTone(1600, 420, now + 0.05, 0.18, 0.18);
  }

  /** Sirenă dramatică la apariția Mini-Boss-ului (ultimele 10–15s) */
  playBossSpawn() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    [220, 165, 220].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      const t = now + i * 0.18;
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.linearRampToValueAtTime(freq * 1.25, t + 0.15);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 720;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.17);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.18);
    });
  }

  /** Sunet clic gol (când nu mai sunt gloanțe) */
  playDryFire() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._clickTone(900, 400, now, 0.03, 0.14);
  }

  /** Sunet reîncărcare (încărcător scos + introdus + armare) */
  playReload(isSniper = false) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const scale = isSniper ? 1.45 : 0.9;

    // Scoate încărcătorul
    this._clickTone(620, 320, now + 0.04, 0.06, 0.16);
    // Introduce încărcătorul nou
    this._clickTone(380, 740, now + 0.42 * scale, 0.07, 0.2);
    // Armare finală
    this._clickTone(950, 1450, now + 0.78 * scale, 0.06, 0.16);
  }

  /** Sunet schimbare armă */
  playWeaponSwitch() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._clickTone(420, 860, now, 0.055, 0.1);
  }

  /** Sunet activare/dezactivare lunetă Sniper */
  playScopeToggle(entering) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    if (entering) {
      this._clickTone(540, 1180, now, 0.055, 0.08);
    } else {
      this._clickTone(960, 480, now, 0.05, 0.07);
    }
  }

  /** Hitmarker „tick” rapid și satisfăcător */
  playHitmarker() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1950, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.042);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.048);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  /** Sunet metalic de armură fisurată (când pistolul lovește o țintă micro blindată) */
  playArmorCrack() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._clickTone(1650, 620, now, 0.07, 0.18);
    this._clickTone(2400, 1280, now + 0.02, 0.06, 0.12);
  }

  /** Sunet special Headshot / Bullseye (cristalin) */
  playHeadshot() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    // Tick de impact
    this.playHitmarker();

    // Ping metalic crisp
    const notes = [1318.5, 1975.5]; // E6 -> B6
    notes.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.045);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.22, now + idx * 0.045);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.045 + 0.18);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + idx * 0.045);
      osc.stop(now + idx * 0.045 + 0.2);
    });
  }

  /** Sunet special pentru lovirea Golden Target */
  playGoldenHit() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const chord = [880, 1108.7, 1318.5, 1760]; // A major arpeggio strălucitor
    chord.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      const t = now + i * 0.045;
      osc.frequency.setValueAtTime(freq, t);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  /** Sunet discret de apariție a Golden Target */
  playGoldenSpawn() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const notes = [1046.5, 1568]; // C6 -> G6
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      const t = now + i * 0.08;
      osc.frequency.setValueAtTime(freq, t);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.28);
    });
  }

  /** Sunet penalizare (Friendly Shield Bot - NO SHOOT) */
  playPenalty() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    [195, 145].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      const t = now + i * 0.11;
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.linearRampToValueAtTime(freq * 0.82, t + 0.14);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 650;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.24, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.18);
    });
  }

  /** Sunet subtil când atingi pragul minim al nivelului */
  playThresholdReached() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      const t = now + i * 0.06;
      osc.frequency.setValueAtTime(freq, t);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  /** Tick discret în ultimele 5 secunde ale timerului */
  playCountdownTick() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._clickTone(880, 660, now, 0.04, 0.09);
  }

  /** Fanfară Nivel Complet */
  playLevelComplete() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const melody = [
      { f: 523.25, t: 0.00, d: 0.14 },
      { f: 659.25, t: 0.12, d: 0.14 },
      { f: 783.99, t: 0.24, d: 0.14 },
      { f: 1046.5, t: 0.38, d: 0.45 },
    ];
    melody.forEach((n) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.f, now + n.t);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.24, now + n.t);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.d);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + n.t);
      osc.stop(now + n.t + n.d + 0.02);
    });
  }

  /** Fanfară Victorie finală (Campion DRAGOS RIVALS) */
  playVictoryFanfare() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const melody = [
      { f: 523.25, t: 0.00, d: 0.14 },
      { f: 659.25, t: 0.11, d: 0.14 },
      { f: 783.99, t: 0.22, d: 0.14 },
      { f: 1046.5, t: 0.34, d: 0.20 },
      { f: 987.77, t: 0.52, d: 0.12 },
      { f: 1046.5, t: 0.64, d: 0.18 },
      { f: 1318.5, t: 0.80, d: 0.55 },
    ];
    melody.forEach((n) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.f, now + n.t);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.24, now + n.t);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.d);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + n.t);
      osc.stop(now + n.t + n.d + 0.03);
    });
  }

  /** Sunet Game Over */
  playGameOver() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const notes = [
      { f: 392.0,  t: 0.00, d: 0.22 },
      { f: 349.23, t: 0.20, d: 0.22 },
      { f: 311.13, t: 0.40, d: 0.24 },
      { f: 246.94, t: 0.64, d: 0.52 },
    ];
    notes.forEach((n) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(n.f, now + n.t);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 850;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.18, now + n.t);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.d);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + n.t);
      osc.stop(now + n.t + n.d + 0.03);
    });
  }

  _clickTone(startFreq, endFreq, startTime, duration, volume) {
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(startFreq, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), startTime + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }
}
