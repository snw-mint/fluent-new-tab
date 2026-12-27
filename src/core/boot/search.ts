/*
 * Fluent New Tab
 * Copyright (c) 2026 SnowMint
 * Licensed under the GNU General Public License v3.0 (GPL-3.0)
 * You should have received a copy of the GNU General Public License along with this program.
 * If not, see <https://www.gnu.org/licenses/>.
 */

const SEARCH_URLS: Record<string, string> = {
  google: 'https://www.google.com/search?q=',
  bing: 'https://www.bing.com/search?q=',
  brave: 'https://search.brave.com/search?q=',
  duck: 'https://duckduckgo.com/?q=',
  ecosia: 'https://www.ecosia.org/search?q=',
  startpage: 'https://www.startpage.com/sp/search?query=',
  kagi: 'https://kagi.com/search?q=',
};

export function applyGoogleSearchParams(
  searchForm: HTMLFormElement | null,
  currentEngine: string,
  clearSearchEnabled: boolean,
): void {
  if (!searchForm) return;

  const udmInput = searchForm.querySelector('input[name="udm"]');
  if (currentEngine === 'google' && clearSearchEnabled) {
    if (!udmInput) {
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = 'udm';
      input.value = '14';
      searchForm.appendChild(input);
    }
  } else if (udmInput) {
    udmInput.remove();
  }
}

export function resolveDirectUrl(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;

  if (/^https?:\/\/.+/i.test(trimmed)) {
    return trimmed;
  }

  if (/^localhost(:\d{1,5})?([/?#].*)?$/i.test(trimmed)) {
    return `http://${trimmed}`;
  }

  const ipv4Match = trimmed.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(:\d{1,5})?([/?#].*)?$/);
  if (ipv4Match) {
    const octets = [ipv4Match[1], ipv4Match[2], ipv4Match[3], ipv4Match[4]].map(Number);
    if (octets.every((n) => n >= 0 && n <= 255)) {
      return `http://${trimmed}`;
    }
  }

  if (/^([a-z0-9-]+\.)+[a-z]{2,}(:\d{1,5})?([/?#].*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }

  return null;
}

export function performSearch(query: string, engine: string): void {
  if (!query.trim()) return;

  const directUrl = resolveDirectUrl(query);
  if (directUrl) {
    window.location.href = directUrl;
    return;
  }

  if (engine === 'engine0' || engine === 'system') {
    try {
      const win = window as any;

      if (win.browser?.search?.search) {
        win.browser.search.search({ query: query });
      } else if (win.chrome?.search?.query) {
        win.chrome.search.query({ text: query });
      } else if (win.browser?.search?.query) {
        win.browser.search.query({ text: query });
      } else {
        throw new Error('Native search API not supported in this browser.');
      }
      return;
    } catch (error) {
      console.warn('Native search failed, triggering fallback:', error);
      let fallbackUrl = SEARCH_URLS['google'] + encodeURIComponent(query);
      const clearSearch = localStorage.getItem('clearSearchEnabled') === 'true';
      if (clearSearch) fallbackUrl += '&udm=14';

      window.location.href = fallbackUrl;
      return;
    }
  }

  let url = SEARCH_URLS[engine] || SEARCH_URLS.google;

  if (engine === 'google') {
    const clearSearch = localStorage.getItem('clearSearchEnabled') === 'true';
    if (clearSearch) url += `${encodeURIComponent(query)}&udm=14`;
    else url += encodeURIComponent(query);
  } else {
    url += encodeURIComponent(query);
  }

  window.location.href = url;
}

export function initBasicSearchUI(
  searchWrapper: HTMLElement | null,
  voiceSearchBtn: HTMLElement | null,
  askAiBtn: HTMLElement | null,
  searchBarVisible: boolean,
  compactBarEnabled: boolean,
  voiceSearchEnabled: boolean,
  askAiEnabled: boolean,
): void {
  if (searchWrapper) {
    searchWrapper.style.display = searchBarVisible ? '' : 'none';
    if (compactBarEnabled) {
      searchWrapper.classList.add('compact');
    } else {
      searchWrapper.classList.remove('compact');
    }
    if (!searchWrapper.querySelector('.wrapper-2')) {
      const wrapper = document.createElement('div');
      wrapper.className = 'wrapper-2';
      wrapper.innerHTML = '<div class="layer-1"></div><div class="layer-2"></div><div class="layer-3"></div>';
      searchWrapper.prepend(wrapper);
    }
  }

  if (voiceSearchBtn) {
    const hasSpeechSupport = 'webkitSpeechRecognition' in window || 'SpeechRecognition' in window;
    voiceSearchBtn.style.display = voiceSearchEnabled && hasSpeechSupport ? 'flex' : 'none';
  }

  if (askAiBtn) {
    askAiBtn.style.display = askAiEnabled ? 'flex' : 'none';
    if (!askAiBtn.querySelector('.ask-ai-sparkle-svg')) {
      const starPath =
        'M-3.34 24.94C-2.36 25.64 -1.19 26 0 26L0 25.98C1.13 25.99 2.24 25.66 3.18 25.04C4.13 24.42 4.87 23.53 5.31 22.5L7.76 15.04C8.33 13.35 9.28 11.82 10.54 10.56C11.8 9.3 13.34 8.36 15.03 7.79L22.14 5.48C23.29 5.08 24.28 4.33 24.97 3.33C25.66 2.33 26.02 1.14 26 -0.07C25.98 -1.29 25.57 -2.46 24.84 -3.43C24.11 -4.4 23.09 -5.12 21.93 -5.48L14.91 -7.76C13.22 -8.32 11.67 -9.28 10.41 -10.54C9.14 -11.81 8.19 -13.35 7.63 -15.05L5.32 -22.16C4.91 -23.29 4.17 -24.27 3.18 -24.96C2.2 -25.65 1.02 -26.01 -0.18 -26C-1.38 -25.99 -2.55 -25.61 -3.52 -24.9C-4.5 -24.2 -5.23 -23.21 -5.61 -22.07L-7.94 -14.9C-8.51 -13.25 -9.44 -11.75 -10.66 -10.52C-11.89 -9.28 -13.38 -8.34 -15.02 -7.76L-22.13 -5.47C-22.98 -5.18 -23.74 -4.69 -24.37 -4.05C-24.99 -3.41 -25.46 -2.63 -25.73 -1.77C-26 -0.92 -26.07 -0.02 -25.93 0.87C-25.79 1.76 -25.45 2.6 -24.93 3.33C-24.22 4.32 -23.22 5.07 -22.06 5.46L-15.05 7.74C-13.35 8.31 -11.8 9.27 -10.53 10.54C-10.19 10.88 -9.87 11.23 -9.58 11.61C-8.78 12.64 -8.17 13.8 -7.76 15.04L-5.45 22.14C-5.05 23.27 -4.32 24.25 -3.34 24.94Z';
      askAiBtn.innerHTML = `
        <svg class="ask-ai-sparkle-svg" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <defs>
            <path id="askAiStarShape" d="${starPath}" />
            <radialGradient id="askAiGradPurple" gradientUnits="userSpaceOnUse" cx="19.79" cy="29.64" r="38.05">
              <stop offset="0.333" stop-color="#ae7fe2" stop-opacity="1" />
              <stop offset="0.666" stop-color="#ae7fe2" stop-opacity="0.5" />
              <stop offset="1" stop-color="#ae7fe2" stop-opacity="0" />
            </radialGradient>
            <radialGradient id="askAiGradCyan" gradientUnits="userSpaceOnUse" cx="-27.03" cy="-28.28" r="116.01">
              <stop offset="0.2" stop-color="#3ccbf4" stop-opacity="1" />
              <stop offset="0.249" stop-color="#3ccbf4" stop-opacity="0.5" />
              <stop offset="0.299" stop-color="#3ccbf4" stop-opacity="0" />
            </radialGradient>
          </defs>
          <g class="ask-ai-star-small-before">
            <use href="#askAiStarShape" class="ask-ai-stroke-base" stroke-width="7" />
            <use href="#askAiStarShape" class="ask-ai-stroke-tint" stroke-width="7" />
          </g>
          <g class="ask-ai-star-large-before">
            <use href="#askAiStarShape" class="ask-ai-stroke-base" stroke-width="6" />
            <use href="#askAiStarShape" class="ask-ai-stroke-tint" stroke-width="6" />
          </g>
          <g class="ask-ai-spark ask-ai-spark-1">
            <use href="#askAiStarShape" fill="#1493df" />
            <use href="#askAiStarShape" fill="url(#askAiGradPurple)" />
            <use href="#askAiStarShape" fill="url(#askAiGradCyan)" />
            <use href="#askAiStarShape" class="ask-ai-spark-flash" fill="#01feff" />
          </g>
          <g class="ask-ai-spark ask-ai-spark-2">
            <use href="#askAiStarShape" fill="#1493df" />
            <use href="#askAiStarShape" fill="url(#askAiGradPurple)" />
            <use href="#askAiStarShape" fill="url(#askAiGradCyan)" />
            <use href="#askAiStarShape" class="ask-ai-spark-flash" fill="#01feff" />
          </g>
          <g class="ask-ai-spark ask-ai-spark-3">
            <use href="#askAiStarShape" fill="#1493df" />
            <use href="#askAiStarShape" fill="url(#askAiGradPurple)" />
            <use href="#askAiStarShape" fill="url(#askAiGradCyan)" />
            <use href="#askAiStarShape" class="ask-ai-spark-flash" fill="#01feff" />
          </g>
          <g class="ask-ai-star-small-after">
            <use href="#askAiStarShape" fill="#1493df" />
            <use href="#askAiStarShape" fill="url(#askAiGradPurple)" />
            <use href="#askAiStarShape" fill="url(#askAiGradCyan)" />
            <use href="#askAiStarShape" class="ask-ai-after-small-flash" fill="#00feff" />
          </g>
          <g class="ask-ai-star-large-after">
            <use href="#askAiStarShape" fill="#1493df" />
            <use href="#askAiStarShape" fill="url(#askAiGradPurple)" />
            <use href="#askAiStarShape" fill="url(#askAiGradCyan)" />
            <use href="#askAiStarShape" class="ask-ai-after-large-flash" fill="#00feff" />
          </g>
        </svg>
      `;
    }
  }
}
