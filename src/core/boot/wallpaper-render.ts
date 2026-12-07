/*
 * Fluent New Tab
 * Copyright (c) 2026 SnowMint
 * Licensed under the GNU General Public License v3.0 (GPL-3.0)
 * You should have received a copy of the GNU General Public License along with this program.
 * If not, see <https://www.gnu.org/licenses/>.
 */

import { getWallpaperCache } from '@/core/shared/state';

const WALLPAPER_DB_NAME = 'FluentNewTabDB';
const WALLPAPER_DB_VERSION = 2;
export const WALLPAPER_STORE_NAME = 'wallpapers';
const WALLPAPER_PAUSED_KEY = 'wallpaperVideoPaused';
const WALLPAPER_BATTERY_PAUSE_KEY = 'wallpaperPauseOnLowBattery';
const LOW_BATTERY_THRESHOLD = 0.3;

interface BatteryStatusManager extends EventTarget {
  charging: boolean;
  level: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;
let currentWallpaperObjectUrl: string | null = null;
let videoVisibilityBound = false;
let i18nControlBound = false;
let batteryMonitorPromise: Promise<void> | null = null;
let batteryLowActive = false;
let batteryOverrideInSession = false;

export function isVideoBlob(blob: Blob | null): boolean {
  return Boolean(blob && blob.type.startsWith('video/'));
}

function isUserVideoPaused(): boolean {
  return localStorage.getItem(WALLPAPER_PAUSED_KEY) === 'true';
}

function isBatteryAutoPauseEnabled(): boolean {
  return localStorage.getItem(WALLPAPER_BATTERY_PAUSE_KEY) === 'true';
}

function isBatteryPauseActive(): boolean {
  return isBatteryAutoPauseEnabled() && batteryLowActive && !batteryOverrideInSession;
}

function isPlaybackEffectivelyPaused(): boolean {
  return isUserVideoPaused() || isBatteryPauseActive();
}

function shouldPauseVideo(): boolean {
  return (
    document.hidden ||
    document.documentElement.classList.contains('animations-disabled') ||
    isPlaybackEffectivelyPaused()
  );
}

function getPlaybackTranslation(key: string, fallback: string): string {
  const translated = (window as any).getTranslation?.(key, fallback);
  return translated && translated !== key ? translated : fallback;
}

function updateVideoPlaybackControl(): void {
  const button = document.getElementById('wallpaperPlaybackControl') as HTMLButtonElement | null;
  if (!button) return;

  const paused = isPlaybackEffectivelyPaused();
  const labelText = paused
    ? getPlaybackTranslation('playLiveWallpaperLabel', 'Play wallpaper')
    : getPlaybackTranslation('pauseLiveWallpaperLabel', 'Pause wallpaper');

  button.setAttribute('aria-label', labelText);
  button.setAttribute('data-paused', String(paused));

  const useEl = button.querySelector('use');
  if (useEl) {
    useEl.setAttribute('href', paused ? '#icon-play' : '#icon-pause');
  }

  const labelEl = button.querySelector('.wallpaper-playback-label');
  if (labelEl) {
    labelEl.textContent = labelText;
  }
}

function removeVideoPlaybackControl(): void {
  document.getElementById('wallpaperPlaybackControl')?.remove();
}

function ensureVideoPlaybackControl(): void {
  let button = document.getElementById('wallpaperPlaybackControl') as HTMLButtonElement | null;
  if (!button) {
    button = document.createElement('button');
    button.type = 'button';
    button.id = 'wallpaperPlaybackControl';
    button.className = 'wallpaper-playback-control';

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const useEl = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    useEl.setAttribute('href', '#icon-pause');
    svg.appendChild(useEl);

    const label = document.createElement('span');
    label.className = 'wallpaper-playback-label';

    button.appendChild(svg);
    button.appendChild(label);

    button.addEventListener('click', () => {
      if (isPlaybackEffectivelyPaused()) {
        localStorage.setItem(WALLPAPER_PAUSED_KEY, 'false');
        if (batteryLowActive) {
          batteryOverrideInSession = true;
        }
      } else {
        localStorage.setItem(WALLPAPER_PAUSED_KEY, 'true');
      }
      syncVideoPlaybackState();
    });

    document.body.appendChild(button);
  }

  if (!i18nControlBound) {
    i18nControlBound = true;
    document.addEventListener('i18nReady', updateVideoPlaybackControl);
  }

  updateVideoPlaybackControl();
}

function initBatteryMonitor(): Promise<void> {
  if (batteryMonitorPromise) return batteryMonitorPromise;
  const getBattery = (navigator as Navigator & { getBattery?: () => Promise<BatteryStatusManager> }).getBattery;
  if (typeof getBattery !== 'function') {
    batteryMonitorPromise = Promise.resolve();
    return batteryMonitorPromise;
  }

  batteryMonitorPromise = getBattery
    .call(navigator)
    .then((battery) => {
      const syncBatteryState = () => {
        batteryLowActive = battery.level <= LOW_BATTERY_THRESHOLD && !battery.charging;
        if (!batteryLowActive) {
          batteryOverrideInSession = false;
        }
        syncVideoPlaybackState();
      };

      syncBatteryState();
      battery.addEventListener('levelchange', syncBatteryState);
      battery.addEventListener('chargingchange', syncBatteryState);
    })
    .catch(() => {});

  return batteryMonitorPromise;
}

export function syncVideoPlaybackState(): void {
  const video = document.getElementById('wallpaperVideo') as HTMLVideoElement | null;
  if (!video) return;

  if (shouldPauseVideo()) {
    video.pause();
  } else {
    video.play().catch(() => {});
  }
  updateVideoPlaybackControl();
}

export function setBatteryAutoPauseEnabled(enabled: boolean): void {
  localStorage.setItem(WALLPAPER_BATTERY_PAUSE_KEY, String(enabled));
  batteryOverrideInSession = false;
  if (enabled) {
    initBatteryMonitor().then(() => {
      syncVideoPlaybackState();
    });
  } else {
    syncVideoPlaybackState();
  }
}

export function syncWallpaperMediaRestrictions(isVideo: boolean): void {
  const isEnabled = localStorage.getItem('wallpaperEnabled') === 'true';
  const activeVideo = isEnabled && isVideo;
  localStorage.setItem('wallpaperIsVideo', String(activeVideo));

  const blurRow = document.getElementById('wallpaperBlurRow');
  const blurSlider = document.getElementById('wallpaperBlurSlider') as HTMLInputElement | null;
  if (blurSlider) {
    blurSlider.disabled = activeVideo;
  }
  if (blurRow) {
    blurRow.classList.toggle('is-disabled', activeVideo);
    blurRow.style.opacity = activeVideo ? '0.45' : '';
    blurRow.style.pointerEvents = activeVideo ? 'none' : '';
  }

  const batteryPauseRow = document.getElementById('wallpaperBatteryPauseRow');
  const batteryPauseToggle = document.getElementById('toggleWallpaperBatteryPause') as HTMLInputElement | null;
  if (batteryPauseToggle) {
    batteryPauseToggle.disabled = !activeVideo;
  }
  if (batteryPauseRow) {
    batteryPauseRow.classList.toggle('is-disabled', !activeVideo);
    batteryPauseRow.style.opacity = activeVideo ? '' : '0.45';
    batteryPauseRow.style.pointerEvents = activeVideo ? '' : 'none';
  }

  if (activeVideo) {
    updateBlur(0);
  } else if (isEnabled) {
    const savedBlur = parseFloat(localStorage.getItem('wallpaperBlur') || '0');
    updateBlur(savedBlur);
  }

  const autoColorBtn = document.querySelector('.color-preset-btn.auto-preset') as HTMLButtonElement | null;
  if (autoColorBtn) {
    autoColorBtn.disabled = !isEnabled || activeVideo;
    if (activeVideo && autoColorBtn.classList.contains('selected')) {
      (document.querySelector('.color-preset-btn[data-color="#0078d4"]') as HTMLButtonElement | null)?.click();
    }
  }
}

export function removeVideoWallpaper(): void {
  const existing = document.getElementById('wallpaperVideo') as HTMLVideoElement | null;
  if (existing) {
    existing.pause();
    existing.removeAttribute('src');
    existing.load();
    existing.remove();
  }
  removeVideoPlaybackControl();
  document.body?.removeAttribute('data-wallpaper-video');
}

function bindVideoVisibility(): void {
  if (videoVisibilityBound) return;
  videoVisibilityBound = true;
  document.addEventListener('visibilitychange', () => {
    syncVideoPlaybackState();
  });
}

export function applyVideoWallpaper(url: string, overlay: number, source: string, type: string): void {
  document.documentElement.style.setProperty('--wallpaper-image', 'none');
  document.getElementById('early-wallpaper-style')?.remove();
  document.querySelectorAll('.wallpaper-crossfade-layer').forEach((el) => el.remove());

  let video = document.getElementById('wallpaperVideo') as HTMLVideoElement | null;
  if (!video) {
    video = document.createElement('video');
    video.id = 'wallpaperVideo';
    video.className = 'wallpaper-video-layer';
    video.loop = true;
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    document.body.prepend(video);
  }

  video.autoplay = !shouldPauseVideo();

  const revealVideo = () => {
    requestAnimationFrame(() => {
      video.classList.add('visible');
    });
  };

  if (video.src !== url) {
    video.classList.remove('visible');
    video.addEventListener('loadeddata', revealVideo, { once: true });
    video.src = url;
    setTrackedWallpaperObjectUrl(url);
  } else if (video.readyState >= 2) {
    revealVideo();
  }

  bindVideoVisibility();
  ensureVideoPlaybackControl();
  document.body.setAttribute('data-wallpaper-active', 'true');
  document.body.setAttribute('data-wallpaper-video', 'true');
  updateOverlay(overlay, true);
  syncWallpaperMediaRestrictions(true);

  if (isBatteryAutoPauseEnabled()) {
    initBatteryMonitor();
  }
  syncVideoPlaybackState();

  if (source === 'api') {
    showCreditsBoot(type);
  } else {
    hideCreditsBoot();
  }
}

export function setTrackedWallpaperObjectUrl(nextUrl: string | null): void {
  if (currentWallpaperObjectUrl && currentWallpaperObjectUrl !== nextUrl) {
    URL.revokeObjectURL(currentWallpaperObjectUrl);
  }
  currentWallpaperObjectUrl = nextUrl && nextUrl.startsWith('blob:') ? nextUrl : null;
}

export function openWallpaperDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(WALLPAPER_DB_NAME, WALLPAPER_DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(WALLPAPER_STORE_NAME)) {
        db.createObjectStore(WALLPAPER_STORE_NAME);
      }
    };

    request.onsuccess = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = (event) => {
      dbPromise = null;
      const errorMsg = (event.target as IDBOpenDBRequest).error?.name || 'UnknownError';
      reject('Error opening database: ' + errorMsg);
    };
  });
  return dbPromise;
}

export async function getWallpaperFromDB(keyName = 'custom_wallpaper'): Promise<Blob | null> {
  try {
    const db = await openWallpaperDB();

    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const transaction = db.transaction([WALLPAPER_STORE_NAME], 'readonly');
      const store = transaction.objectStore(WALLPAPER_STORE_NAME);
      const request = store.get(keyName);

      request.onsuccess = (event) => resolve((event.target as IDBRequest<Blob | undefined>).result ?? null);
      request.onerror = () => reject(new Error('Error reading from DB'));
    });

    if (blob) {
      if (keyName === 'custom_wallpaper' && localStorage.getItem('wallpaper_local_cache')) {
        localStorage.removeItem('wallpaper_local_cache');
      }
      return blob;
    }

    if (keyName === 'custom_wallpaper') {
      const legacyBase64 = localStorage.getItem('wallpaper_local_cache');
      if (legacyBase64 && legacyBase64.startsWith('data:image/')) {
        const res = await fetch(legacyBase64);
        const migratedBlob = await res.blob();
        await new Promise<void>((resolve) => {
          const tx = db.transaction([WALLPAPER_STORE_NAME], 'readwrite');
          tx.objectStore(WALLPAPER_STORE_NAME).put(migratedBlob, 'custom_wallpaper');
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
        localStorage.removeItem('wallpaper_local_cache');
        return migratedBlob;
      }
    }

    return null;
  } catch {
    return null;
  }
}

export function getActiveWallpaperKey(): string {
  const isDual = localStorage.getItem('dualWallpaperEnabled') === 'true';
  if (!isDual) {
    return 'custom_wallpaper';
  }
  const savedTheme = localStorage.getItem('theme') || 'auto';
  const isDark =
    savedTheme === 'dark' ||
    (savedTheme === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  return isDark ? 'custom_wallpaper_dark' : 'custom_wallpaper_light';
}

export async function getActiveWallpaperData(): Promise<{ blob: Blob | null; key: string }> {
  const isDual = localStorage.getItem('dualWallpaperEnabled') === 'true';
  if (!isDual) {
    const blob = await getWallpaperFromDB('custom_wallpaper');
    return { blob, key: 'custom_wallpaper' };
  }
  const key = getActiveWallpaperKey();
  const blob = await getWallpaperFromDB(key);
  if (blob) {
    return { blob, key };
  }
  const fallback = await getWallpaperFromDB('custom_wallpaper');
  return { blob: fallback, key: 'custom_wallpaper' };
}

export async function getActiveWallpaperBlob(): Promise<Blob | null> {
  const { blob } = await getActiveWallpaperData();
  return blob;
}

export function updateOverlay(sliderValue: number, isEnabled: boolean): void {
  let val = Number(sliderValue);
  if (isNaN(val)) val = 10;
  if (val > 0 && val <= 1) val = val * 100;
  const overlayOpacity = isEnabled ? (val / 100) * 0.9 : 0;
  document.documentElement.style.setProperty('--wallpaper-overlay', String(overlayOpacity));
}

export function updateBlur(val: number): void {
  const v = Math.max(0, Number(val) || 0);
  if (v > 0) {
    document.documentElement.style.setProperty('--wallpaper-blur', `blur(${v}px)`);
    document.documentElement.setAttribute('data-wallpaper-blur', 'true');
    if (document.body) {
      document.body.setAttribute('data-wallpaper-blur', 'true');
    }
  } else {
    document.documentElement.style.removeProperty('--wallpaper-blur');
    document.documentElement.removeAttribute('data-wallpaper-blur');
    if (document.body) {
      document.body.removeAttribute('data-wallpaper-blur');
    }
  }
}

export function hideCreditsBoot(): void {
  const creditsDiv = document.getElementById('wallpaperCredits');
  if (creditsDiv) {
    creditsDiv.classList.add('hidden');
  }
}

function safeRenderCreditHtml(container: HTMLElement, htmlString: string): void {
  container.textContent = '';
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlString, 'text/html');
    const nodes = doc.body.childNodes;

    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      if (node.nodeType === Node.TEXT_NODE) {
        container.appendChild(document.createTextNode(node.textContent || ''));
      } else if (node.nodeType === Node.ELEMENT_NODE && node.nodeName.toLowerCase() === 'a') {
        const anchorNode = node as HTMLAnchorElement;
        const href = anchorNode.getAttribute('href') || '';

        if (/^https?:\/\//i.test(href)) {
          const a = document.createElement('a');
          a.href = href;
          a.target = '_blank';
          a.className = 'wallpaper-credit-link';
          a.style.cssText = 'color: inherit; text-decoration: none; pointer-events: auto;';
          a.textContent = anchorNode.textContent || '';
          container.appendChild(a);
        } else {
          container.appendChild(document.createTextNode(anchorNode.textContent || ''));
        }
      }
    }
  } catch (e) {
    container.textContent = htmlString.replace(/<[^>]*>?/gm, '');
  }
}

export function showCreditsBoot(sourceType: string): void {
  const creditsDiv = document.getElementById('wallpaperCredits');
  const creditTextSpan = document.getElementById('wallpaperCreditText');
  if (!creditsDiv || !creditTextSpan) return;

  const cacheKey = `wallpaper_cache_${sourceType}`;
  try {
    const cached = getWallpaperCache(cacheKey);
    if (cached && (cached.creditHtml || cached.credit || cached.creditUrl)) {
      if (cached.creditHtml) {
        safeRenderCreditHtml(creditTextSpan, cached.creditHtml);
      } else {
        const text = cached.credit || 'Daily Wallpaper';
        const url = cached.creditUrl || '';

        if (url) {
          creditTextSpan.textContent = '';
          const a = document.createElement('a');
          a.href = url;
          a.target = '_blank';
          a.className = 'wallpaper-credit-link';
          a.style.cssText = 'color: inherit; text-decoration: none; pointer-events: auto;';
          a.textContent = text;
          creditTextSpan.appendChild(a);
        } else {
          creditTextSpan.textContent = text;
        }
      }
      creditsDiv.classList.remove('hidden');
    } else {
      creditsDiv.classList.add('hidden');
    }
  } catch (e) {
    creditsDiv.classList.add('hidden');
  }
}

export function isWallpaperCacheValid(type: string): boolean {
  const cacheKey = `wallpaper_cache_${type}`;
  const today = new Date().toISOString().slice(0, 10);
  try {
    const cached = getWallpaperCache(cacheKey);
    return !!(cached && cached.url && cached.date === today && 'creditUrl' in cached);
  } catch {
    return false;
  }
}

export function clearWallpaper(): void {
  removeVideoWallpaper();
  setTrackedWallpaperObjectUrl(null);
  document.documentElement.style.setProperty('--wallpaper-image', 'none');
  document.body.removeAttribute('data-wallpaper-active');
  const earlyStyle = document.getElementById('early-wallpaper-style');
  if (earlyStyle) earlyStyle.remove();
  document.querySelectorAll('.wallpaper-crossfade-layer').forEach((el) => el.remove());
  updateOverlay(0, false);
  syncWallpaperMediaRestrictions(false);
  hideCreditsBoot();
}

export async function bootWallpaper(enabled: boolean, source: string, type: string, overlay: number): Promise<void> {
  if (!enabled) {
    clearWallpaper();
    return;
  }

  let url = '';
  let wallpaperId = '';
  let appliedEarly = false;
  let isVideo = type === 'pixabay';

  const earlyPromise = (window as any).__earlyWallpaperPromise as
    | Promise<{ url: string; id: string } | null>
    | undefined;
  if (earlyPromise) {
    try {
      const earlyResult = await earlyPromise;
      if (earlyResult && earlyResult.url) {
        url = earlyResult.url;
        wallpaperId = earlyResult.id;
        appliedEarly = true;
        setTrackedWallpaperObjectUrl(url);
      }
    } catch {}
    delete (window as any).__earlyWallpaperPromise;
  }

  if (!url) {
    if (source === 'local' && type === 'upload') {
      try {
        const { blob, key } = await getActiveWallpaperData();
        if (blob) {
          isVideo = isVideoBlob(blob);
          url = URL.createObjectURL(blob);
          wallpaperId = key;
          if (!isVideo) {
            setTrackedWallpaperObjectUrl(url);
          }
        }
      } catch {}
    } else if (source === 'api') {
      const cacheKey = `wallpaper_cache_${type}`;
      try {
        const cached = getWallpaperCache(cacheKey);
        const today = new Date().toISOString().slice(0, 10);
        if (cached && cached.url && cached.date === today) {
          if (type === 'pixabay') {
            isVideo = true;
            const cachedBlob = await getWallpaperFromDB('pixabay_daily_video');
            url = cachedBlob ? URL.createObjectURL(cachedBlob) : cached.url;
            wallpaperId = cached.url;
          } else {
            url = cached.url;
            wallpaperId = cached.url;
          }
        }
      } catch {}
    }
  }

  if (url) {
    if (isVideo) {
      applyVideoWallpaper(url, overlay, source, type);
      return;
    }

    removeVideoWallpaper();
    syncWallpaperMediaRestrictions(false);
    updateOverlay(overlay, true);

    if (!appliedEarly) {
      const img = new Image();
      img.src = url;
      await img.decode().catch(() => {});
      document.documentElement.style.setProperty('--wallpaper-image', `url('${url}')`);
      document.body.setAttribute('data-wallpaper-active', 'true');
    }

    if (source === 'api') {
      showCreditsBoot(type);
    } else {
      hideCreditsBoot();
    }

    if ((localStorage.getItem('accentColorMode') || 'auto') === 'auto') {
      import('@/core/lazy/color-extractor').then(({ extractAndApplyAutoColor }) => {
        extractAndApplyAutoColor(url, wallpaperId || url);
      });
    }
  } else if (source !== 'api') {
    clearWallpaper();
  }
}
