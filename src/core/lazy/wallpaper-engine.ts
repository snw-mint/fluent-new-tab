/*
 * Fluent New Tab
 * Copyright (c) 2026 SnowMint
 * Licensed under the GNU General Public License v3.0 (GPL-3.0)
 * You should have received a copy of the GNU General Public License along with this program.
 * If not, see <https://www.gnu.org/licenses/>.
 */

import {
  updateOverlay,
  updateBlur,
  getActiveWallpaperData,
  getWallpaperFromDB,
  setTrackedWallpaperObjectUrl,
  clearWallpaper,
  showCreditsBoot,
  hideCreditsBoot,
  isWallpaperCacheValid,
  isVideoBlob,
  applyVideoWallpaper,
  removeVideoWallpaper,
  syncWallpaperMediaRestrictions,
} from '@/core/boot/wallpaper-render';
import { fetchDailyWallpaper } from '@/core/lazy/providers/wallpaper-apis';
import { showToast, hideToast } from '@/core/ui/ui-components';

export interface WallpaperConfig {
  enabled: boolean;
  source: string;
  type: string;
  overlay: number;
}

export class WallpaperEngine {
  public static updateOverlay(opacity: number, enabled: boolean): void {
    updateOverlay(opacity, enabled);
  }

  public static updateBlur(blur: number): void {
    updateBlur(blur);
  }

  public static async render(config?: Partial<WallpaperConfig>): Promise<void> {
    const isEnabled = config?.enabled ?? (localStorage.getItem('wallpaperEnabled') === 'true');
    const source = config?.source ?? (localStorage.getItem('wallpaperSource') || 'local');
    const type = config?.type ?? (localStorage.getItem('wallpaperType') || 'upload');
    const overlay = config?.overlay ?? parseFloat(localStorage.getItem('wallpaperOverlay') || '10');

    const fullConfig: WallpaperConfig = {
      enabled: isEnabled,
      source,
      type,
      overlay,
    };

    if (!fullConfig.enabled) {
      clearWallpaper();
      hideCreditsBoot();
      return;
    }

    let targetUrl: string | null = null;
    let wallpaperId = '';
    let isVideo = fullConfig.type === 'pixabay';

    try {
      if (fullConfig.source === 'local' && fullConfig.type === 'upload') {
        const { blob, key } = await getActiveWallpaperData();
        if (blob) {
          isVideo = isVideoBlob(blob);
          targetUrl = URL.createObjectURL(blob);
          wallpaperId = key;
        }
      } else if (fullConfig.source === 'api') {
        const cacheValid = isWallpaperCacheValid(fullConfig.type);
        if (!cacheValid) {
          const sourceName = fullConfig.type.charAt(0).toUpperCase() + fullConfig.type.slice(1);
          let msg = (window as any).getTranslation?.('fetchingImagePlaceholder');
          if (!msg || msg === 'fetchingImagePlaceholder') {
            msg = `Fetching ${sourceName} wallpaper...`;
          } else {
            msg = msg.replace(/\$SOURCE\$/g, sourceName);
          }
          showToast(msg, '/assets/icons/fetch.svg', 0);
        }

        const fetchedUrl = await fetchDailyWallpaper(fullConfig.type as any);
        if (fetchedUrl) {
          wallpaperId = fetchedUrl;
          if (fullConfig.type === 'pixabay') {
            isVideo = true;
            const cachedBlob = await getWallpaperFromDB('pixabay_daily_video');
            targetUrl = cachedBlob ? URL.createObjectURL(cachedBlob) : fetchedUrl;
          } else {
            targetUrl = fetchedUrl;
          }
        }
      }
    } catch (err) {
      console.error('Wallpaper Engine Error:', err);
      hideToast();
    }

    if (targetUrl) {
      if (isVideo) {
        const currentOverlay = parseFloat(localStorage.getItem('wallpaperOverlay') || String(fullConfig.overlay));
        applyVideoWallpaper(targetUrl, currentOverlay, fullConfig.source, fullConfig.type);
        hideToast();
      } else {
        this.applyCinematicTransition(targetUrl, fullConfig, wallpaperId || targetUrl);
      }
    } else {
      clearWallpaper();
    }
  }

  private static applyCinematicTransition(url: string, config: WallpaperConfig, wallpaperId: string): void {
    const img = new Image();
    img.src = url;

    img
      .decode()
      .catch(() => {})
      .finally(() => {
        removeVideoWallpaper();
        syncWallpaperMediaRestrictions(false);
        document.querySelectorAll('.wallpaper-crossfade-layer').forEach((el) => el.remove());

        const updateConfigOnly = () => {
          document.body.setAttribute('data-wallpaper-active', 'true');

          const currentOverlay = parseFloat(localStorage.getItem('wallpaperOverlay') || String(config.overlay));
          updateOverlay(currentOverlay, config.enabled);

          const currentBlur = parseFloat(localStorage.getItem('wallpaperBlur') || '0');
          updateBlur(currentBlur);

          hideToast();

          if (config.source === 'api') {
            showCreditsBoot(config.type);
          } else {
            hideCreditsBoot();
          }

          if ((localStorage.getItem('accentColorMode') || 'auto') === 'auto') {
            import('@/core/lazy/color-extractor').then(({ extractAndApplyAutoColor }) => {
              extractAndApplyAutoColor(url, wallpaperId);
            });
          }
        };

        updateConfigOnly();

        const crossfade = document.createElement('div');
        crossfade.className = 'wallpaper-crossfade-layer';
        crossfade.style.backgroundImage = `url('${url}')`;
        document.body.appendChild(crossfade);

        void crossfade.offsetWidth;

        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            crossfade.classList.add('visible');
          });
        });

        let cleanedUp = false;
        const cleanup = () => {
          if (cleanedUp) return;
          cleanedUp = true;
          document.documentElement.style.setProperty('--wallpaper-image', `url('${url}')`);
          document.getElementById('early-wallpaper-style')?.remove();
          setTrackedWallpaperObjectUrl(url);
          requestAnimationFrame(() => {
            crossfade.remove();
          });
        };

        crossfade.addEventListener('transitionend', (e) => {
          if (e.target === crossfade && e.propertyName === 'opacity') {
            cleanup();
          }
        });
        setTimeout(cleanup, 500);
      });

    img.onerror = () => {
      hideToast();
      clearWallpaper();
      hideCreditsBoot();
    };
  }
}
