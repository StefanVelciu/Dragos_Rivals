/**
 * DRAGOS RIVALS — Detectare dispozitiv Android / Touch, Form Factor (Telefon vs Tabletă),
 * Fullscreen API și blocare orientare Landscape.
 *
 * Mod debug desktop: adaugă ?touch=1 (sau ?touch=phone / ?touch=tablet) în URL
 * ori setează window.DRAGOS_FORCE_TOUCH = true.
 */

export function detectDevice() {
  const ua = navigator.userAgent || '';
  const uaData = navigator.userAgentData || null;

  // Parametru opțional de debug (?touch=1, ?touch=phone, ?touch=tablet)
  let forcedParam = null;
  try {
    const params = new URLSearchParams(window.location.search);
    const val = params.get('touch');
    if (val === '1' || val === 'true' || val === 'phone' || val === 'tablet') {
      forcedParam = val;
    }
  } catch {
    // Ignoră dacă URLSearchParams nu e disponibil
  }

  const forcedGlobal = Boolean(window.DRAGOS_FORCE_TOUCH);
  const isForcedTouch = Boolean(forcedParam || forcedGlobal);

  // Detectare capabilități touch reale
  const hasTouchPoints = (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window;
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;

  // Detectare Android (UA + userAgentData)
  const uaAndroid = /Android/i.test(ua);
  const uaDataAndroid = Boolean(
    uaData && (uaData.platform === 'Android' || (uaData.mobile && /Android/i.test(ua)))
  );
  const isAndroid = uaAndroid || uaDataAndroid;

  // Activăm modul Android/Touch DOAR pe dispozitive Android cu touch real sau când e forțat explicit
  const isTouchMode = isForcedTouch || (isAndroid && (hasTouchPoints || coarsePointer));

  // Diferențiere Telefon vs Tabletă după latura scurtă a ecranului
  const minScreenDim = Math.min(
    window.screen?.width || window.innerWidth,
    window.screen?.height || window.innerHeight
  );
  const minViewportDim = Math.min(window.innerWidth, window.innerHeight);
  const effectiveShortSide = isForcedTouch ? minViewportDim : Math.min(minScreenDim, minViewportDim);

  let formFactor = 'desktop';
  if (isTouchMode) {
    if (forcedParam === 'phone') {
      formFactor = 'phone';
    } else if (forcedParam === 'tablet') {
      formFactor = 'tablet';
    } else {
      // Pe Android, tabletele au de regulă latura scurtă >= 600px (CSS px) sau lipsa token-ului "Mobile"
      const uaExplicitMobile = /Android.+Mobile/i.test(ua);
      const isTabletBySize = effectiveShortSide >= 600;
      formFactor = !uaExplicitMobile && (isTabletBySize || (isAndroid && !uaExplicitMobile))
        ? 'tablet'
        : isTabletBySize
        ? 'tablet'
        : 'phone';
    }
  }

  return {
    isAndroid,
    isForcedTouch,
    isTouchMode,
    hasTouchPoints,
    coarsePointer,
    formFactor, // 'desktop' | 'phone' | 'tablet'
    isPhone: formFactor === 'phone',
    isTablet: formFactor === 'tablet',
    recommendedDprCap: isTouchMode ? 1.5 : 2,
  };
}

/** Verifică dacă fereastra curentă este în orientare Portrait (verticală) */
export function isPortraitOrientation() {
  const vv = window.visualViewport;
  const w = vv ? vv.width : window.innerWidth;
  const h = vv ? vv.height : window.innerHeight;
  return h > w * 1.02;
}

/**
 * Solicită Fullscreen + blocare orientare Landscape (trebuie apelat din gesture-ul utilizatorului).
 * Include fallback sigur în try/catch pentru browsere care restricționează API-urile.
 */
export async function requestAndroidFullscreenAndLandscape() {
  try {
    const docEl = document.documentElement;
    if (!document.fullscreenElement && !document.webkitFullscreenElement) {
      if (docEl.requestFullscreen) {
        await docEl.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
      } else if (docEl.webkitRequestFullscreen) {
        docEl.webkitRequestFullscreen();
      }
    }
  } catch {
    // Fallback tăcut dacă Fullscreen nu este suportat
  }

  try {
    if (screen.orientation && typeof screen.orientation.lock === 'function') {
      await screen.orientation.lock('landscape').catch(() => {});
    }
  } catch {
    // Fallback tăcut; overlay-ul de Portrait va ghida utilizatorul dacă e necesar
  }
}
