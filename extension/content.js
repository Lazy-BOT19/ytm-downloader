/* global browser, YTM_I18N */
'use strict';

(() => {
  if (window.__ytmDownloaderInjected) return;
  window.__ytmDownloaderInjected = true;

  const STYLE_ID = 'ytm-dl-page-styles';
  const PLAYER_BTN_ID = 'ytm-dl-player-btn';
  const ROW_BTN_CLASS = 'ytm-dl-row-btn';
  const WIDGET_ROOT_ID = 'ytm-dl-status-root';

  let state = {
    settings: { autoDownloadOnLike: false, language: 'auto' },
    hostStatus: { connected: false, ok: false },
    downloads: [],
  };

  function tr(key, params) {
    return YTM_I18N.t(key, state.settings && state.settings.language, params);
  }

  const autoLikedSession = new Set();
  const pendingLikeChecks = new WeakSet();
  let drawerOpen = false;
  let widgetHovered = false;
  let autoHideTimer = null;
  let lastSeenCompletedKey = '';
  let widgetHidden = true;

  const ICONS = {
    download: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/></svg>`,
    downloadSm: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/></svg>`,
    check: `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`,
    error: `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg>`,
    chevron: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 15 6-6 6 6"/></svg>`,
    folder: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7"/><path d="M8 7h9v9"/></svg>`,
    close: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`,
  };

  function progressRingSvg(percent, size = 20, strokeWidth = 2.4, color = '#ff4e45') {
    const r = (size - strokeWidth) / 2;
    const c = 2 * Math.PI * r;
    const pct = Math.max(4, Math.min(100, Number(percent) || 0));
    const offset = c - (pct / 100) * c;
    return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" class="ytm-dl-ring">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="rgba(255,255,255,0.2)" stroke-width="${strokeWidth}"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round"
        stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    </svg>`;
  }

  function injectPageStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #${PLAYER_BTN_ID} {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 36px;
        height: 36px;
        margin-left: 4px;
        border: none;
        border-radius: 50%;
        background: transparent;
        color: rgba(255, 255, 255, 0.85);
        cursor: pointer;
        transition: background-color 0.16s ease, color 0.16s ease, transform 0.12s ease;
        flex-shrink: 0;
        padding: 0;
      }
      #${PLAYER_BTN_ID}:hover {
        background: rgba(255, 255, 255, 0.12);
        color: #fff;
      }
      #${PLAYER_BTN_ID}:active {
        transform: scale(0.92);
      }
      #${PLAYER_BTN_ID}[data-state="done"],
      #${PLAYER_BTN_ID}[data-state="skipped"] {
        color: #2ecc71;
      }
      #${PLAYER_BTN_ID}[data-state="error"] {
        color: #ff5252;
      }
      #${PLAYER_BTN_ID} .ytm-dl-ring {
        display: block;
      }
      .${ROW_BTN_CLASS} {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 32px;
        height: 32px;
        border: none;
        border-radius: 50%;
        background: transparent;
        color: rgba(255, 255, 255, 0.82);
        cursor: pointer;
        opacity: 0;
        transition: opacity 0.15s ease, background-color 0.15s ease, color 0.15s ease;
        flex-shrink: 0;
        margin-right: 4px;
        padding: 0;
      }
      ytmusic-responsive-list-item-renderer:hover .${ROW_BTN_CLASS},
      ytmusic-responsive-list-item-renderer:focus-within .${ROW_BTN_CLASS},
      .${ROW_BTN_CLASS}[data-state="downloading"],
      .${ROW_BTN_CLASS}[data-state="converting"],
      .${ROW_BTN_CLASS}[data-state="queued"],
      .${ROW_BTN_CLASS}[data-state="done"],
      .${ROW_BTN_CLASS}[data-state="skipped"],
      .${ROW_BTN_CLASS}[data-state="error"] {
        opacity: 1;
      }
      .${ROW_BTN_CLASS}:hover {
        background: rgba(255, 255, 255, 0.14);
        color: #fff;
      }
      .${ROW_BTN_CLASS}[data-state="done"],
      .${ROW_BTN_CLASS}[data-state="skipped"] {
        color: #2ecc71;
      }
      .${ROW_BTN_CLASS}[data-state="error"] {
        color: #ff5252;
      }
      @keyframes ytmDlSpin {
        to { transform: rotate(360deg); }
      }
      .ytm-dl-indeterminate {
        animation: ytmDlSpin 1s linear infinite;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function extractVideoIdFromUrl(href) {
    if (!href) return '';
    try {
      const url = new URL(href, location.origin);
      const v = url.searchParams.get('v');
      return v && /^[A-Za-z0-9_-]{6,20}$/.test(v) ? v : '';
    } catch (_err) {
      const m = href.match(/[?&]v=([A-Za-z0-9_-]{6,20})/);
      return m ? m[1] : '';
    }
  }

  function cleanText(el) {
    return el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
  }

  function getArtistFromByline(bylineEl) {
    if (!bylineEl) return '';
    const firstLink = bylineEl.querySelector('a');
    if (firstLink) {
      const t = cleanText(firstLink);
      if (t) return t;
    }
    const raw = cleanText(bylineEl);
    if (!raw) return '';
    return raw.split(/[•·]/)[0].trim();
  }

  function getCurrentTrack() {
    let videoId = '';
    let title = '';
    let artist = '';

    try {
      const moviePlayer = document.querySelector('#movie_player');
      const data =
        moviePlayer &&
        moviePlayer.wrappedJSObject &&
        typeof moviePlayer.wrappedJSObject.getVideoData === 'function'
          ? moviePlayer.wrappedJSObject.getVideoData()
          : null;
      if (data && data.video_id) {
        videoId = String(data.video_id);
        title = data.title ? String(data.title) : '';
        artist = data.author ? String(data.author) : '';
      }
    } catch (_err) {
      // ignore cross-world access errors
    }

    if (!videoId) {
      try {
        const ytmPlayer = document.querySelector('ytmusic-player');
        const api = ytmPlayer && ytmPlayer.wrappedJSObject && ytmPlayer.wrappedJSObject.playerApi;
        const data = api && typeof api.getVideoData === 'function' ? api.getVideoData() : null;
        if (data && data.video_id) {
          videoId = String(data.video_id);
          title = title || (data.title ? String(data.title) : '');
          artist = artist || (data.author ? String(data.author) : '');
        }
      } catch (_err) {
        // ignore
      }
    }

    if (!videoId) {
      const barLink = document.querySelector('ytmusic-player-bar a[href*="watch?v="], ytmusic-player a[href*="watch?v="]');
      if (barLink) videoId = extractVideoIdFromUrl(barLink.getAttribute('href'));
    }

    if (!videoId) {
      videoId = extractVideoIdFromUrl(location.href);
    }

    const barTitle = cleanText(document.querySelector('ytmusic-player-bar .title'));
    const barArtist = getArtistFromByline(document.querySelector('ytmusic-player-bar .byline'));
    if (barTitle) title = barTitle;
    if (barArtist) artist = barArtist;

    if ((!title || !artist) && navigator.mediaSession && navigator.mediaSession.metadata) {
      const meta = navigator.mediaSession.metadata;
      if (!title && meta.title) title = meta.title;
      if (!artist && meta.artist) artist = meta.artist;
    }

    if (!videoId) return null;
    return { videoId, title: title || videoId, artist: artist || '' };
  }

  function getRowTrack(rowEl) {
    if (!rowEl) return null;
    const link = rowEl.querySelector('a[href*="watch?v="]');
    const videoId = link ? extractVideoIdFromUrl(link.getAttribute('href')) : '';
    if (!videoId) return null;

    const titleEl =
      rowEl.querySelector('.title-column yt-formatted-string, .title-column a, yt-formatted-string.title') || link;
    const artistEl = rowEl.querySelector(
      '.secondary-flex-columns yt-formatted-string a, .secondary-flex-columns yt-formatted-string'
    );
    return {
      videoId,
      title: cleanText(titleEl) || videoId,
      artist: getArtistFromByline(artistEl) || '',
    };
  }

  function getLatestJobForVideo(videoId) {
    if (!videoId) return null;
    return state.downloads.find((d) => d.videoId === videoId) || null;
  }

  function isActiveStatus(status) {
    return status === 'queued' || status === 'downloading' || status === 'converting';
  }

  function requestDownload(track, source = 'manual') {
    if (!track || !track.videoId) return;
    drawerOpen = false;
    browser.runtime
      .sendMessage({
        type: 'DOWNLOAD_TRACK',
        videoId: track.videoId,
        title: track.title,
        artist: track.artist,
        source,
      })
      .catch(() => {});
  }

  function applyButtonVisual(btn, job, small = false) {
    const status = job ? job.status : 'idle';
    btn.dataset.state = status;

    if (status === 'downloading') {
      const pct = Math.round(job.percent || 0);
      btn.innerHTML = progressRingSvg(pct, small ? 18 : 22, 2.4, '#ff4e45');
      btn.title = tr('statusDownloading', { percent: pct });
    } else if (status === 'queued' || status === 'converting') {
      btn.innerHTML = `<span class="ytm-dl-indeterminate" style="display:inline-flex">${progressRingSvg(
        35,
        small ? 18 : 22,
        2.4,
        '#ff8f5e'
      )}</span>`;
      btn.title = status === 'converting' ? tr('statusConverting') : tr('statusQueued');
    } else if (status === 'done') {
      btn.innerHTML = ICONS.check;
      btn.title = tr('btnDownloadDone');
    } else if (status === 'skipped') {
      btn.innerHTML = ICONS.check;
      btn.title = tr('btnDownloadSkipped');
    } else if (status === 'error') {
      btn.innerHTML = ICONS.error;
      btn.title = tr('btnDownloadError', { error: job.error || tr('statusError') });
    } else {
      btn.innerHTML = small ? ICONS.downloadSm : ICONS.download;
      btn.title = tr('btnDownloadIdle');
    }
  }

  function ensurePlayerButton() {
    const playerBar = document.querySelector('ytmusic-player-bar');
    if (!playerBar) return;

    let btn = document.getElementById(PLAYER_BTN_ID);
    const middleButtons = playerBar.querySelector('.middle-controls-buttons');
    const likeRenderer = middleButtons ? middleButtons.querySelector('ytmusic-like-button-renderer') : null;
    const container = middleButtons || playerBar.querySelector('.middle-controls') || playerBar.querySelector('.right-controls-buttons');
    if (!container) return;

    if (!btn) {
      btn = document.createElement('button');
      btn.id = PLAYER_BTN_ID;
      btn.type = 'button';
      btn.setAttribute('aria-label', tr('btnDownloadTrackAria'));
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        const track = getCurrentTrack();
        if (track) {
          requestDownload(track, 'player-bar');
        } else {
          btn.dataset.state = 'error';
          btn.innerHTML = ICONS.error;
          btn.title = tr('noTrackDetected');
          setTimeout(() => updateButtons(), 1800);
        }
      });
    } else {
      btn.setAttribute('aria-label', tr('btnDownloadTrackAria'));
    }

    if (btn.parentElement !== container) {
      if (likeRenderer && likeRenderer.parentElement === container) {
        likeRenderer.insertAdjacentElement('afterend', btn);
      } else {
        container.appendChild(btn);
      }
    }

    const current = getCurrentTrack();
    applyButtonVisual(btn, current ? getLatestJobForVideo(current.videoId) : null, false);
  }

  function ensureRowButtons() {
    const rows = document.querySelectorAll('ytmusic-responsive-list-item-renderer');
    for (const row of rows) {
      const link = row.querySelector('a[href*="watch?v="]');
      if (!link) continue;
      const videoId = extractVideoIdFromUrl(link.getAttribute('href'));
      if (!videoId) continue;

      let btn = row.querySelector(`.${ROW_BTN_CLASS}`);
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.className = ROW_BTN_CLASS;
        btn.setAttribute('aria-label', tr('btnDownloadRowAria'));
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          e.preventDefault();
          const track = getRowTrack(row);
          if (track) requestDownload(track, 'row');
        });

        const menu = row.querySelector('ytmusic-menu-renderer');
        if (menu && menu.parentElement) {
          menu.parentElement.insertBefore(btn, menu);
        } else {
          row.appendChild(btn);
        }
      } else {
        btn.setAttribute('aria-label', tr('btnDownloadRowAria'));
      }

      btn.dataset.videoId = videoId;
      applyButtonVisual(btn, getLatestJobForVideo(videoId), true);
    }
  }

  function updateButtons() {
    ensurePlayerButton();
    const rowBtns = document.querySelectorAll(`.${ROW_BTN_CLASS}`);
    for (const btn of rowBtns) {
      applyButtonVisual(btn, getLatestJobForVideo(btn.dataset.videoId), true);
    }
  }

  // --- Auto-download on new Like ---
  function isLikeButtonClick(target) {
    if (!target || typeof target.closest !== 'function') return null;
    const renderer = target.closest('ytmusic-like-button-renderer');
    if (!renderer) return null;
    const dislike = target.closest('#button-shape-dislike, .dislike, [aria-label*="Dislike"], [aria-label*="Je n’aime pas"], [aria-label*="Je n\'aime pas"]');
    if (dislike) return null;
    const likeShape = target.closest('#button-shape-like, .like, button, tp-yt-paper-icon-button');
    if (!likeShape || !renderer.contains(likeShape)) return null;
    // Double-check it's not the dislike button element directly
    const dislikeContainer = renderer.querySelector('#button-shape-dislike, .dislike');
    if (dislikeContainer && dislikeContainer.contains(likeShape)) return null;
    return { renderer, btn: likeShape.matches('button') ? likeShape : likeShape.querySelector('button') || likeShape };
  }

  function isLikedState(renderer, btn) {
    if (renderer.getAttribute('like-status') === 'LIKE') return true;
    const pressedBtn =
      (btn && btn.getAttribute && btn.getAttribute('aria-pressed')) ||
      (renderer.querySelector('#button-shape-like button, .like button, .like')?.getAttribute?.('aria-pressed'));
    return pressedBtn === 'true';
  }

  document.addEventListener(
    'click',
    (event) => {
      if (!state.settings || !state.settings.autoDownloadOnLike) return;
      const hit = isLikeButtonClick(event.target);
      if (!hit) return;

      const { renderer, btn } = hit;
      if (isLikedState(renderer, btn)) {
        // Already liked -> user is unliking
        return;
      }

      const row = renderer.closest('ytmusic-responsive-list-item-renderer');
      const track = row && !renderer.closest('ytmusic-player-bar') ? getRowTrack(row) : getCurrentTrack();
      if (!track || !track.videoId) return;
      if (autoLikedSession.has(track.videoId)) return;

      const existing = getLatestJobForVideo(track.videoId);
      if (existing && (isActiveStatus(existing.status) || existing.status === 'done' || existing.status === 'skipped')) {
        return;
      }

      if (pendingLikeChecks.has(renderer)) return;
      pendingLikeChecks.add(renderer);

      let finished = false;
      const cleanup = () => {
        finished = true;
        observer.disconnect();
        clearInterval(poll);
        clearTimeout(timeout);
        pendingLikeChecks.delete(renderer);
      };

      const check = () => {
        if (finished) return;
        if (isLikedState(renderer, btn)) {
          cleanup();
          if (!autoLikedSession.has(track.videoId)) {
            autoLikedSession.add(track.videoId);
            requestDownload(track, 'auto-like');
          }
        }
      };

      const observer = new MutationObserver(check);
      observer.observe(renderer, {
        attributes: true,
        subtree: true,
        attributeFilter: ['like-status', 'aria-pressed'],
      });
      const poll = setInterval(check, 150);
      const timeout = setTimeout(cleanup, 1500);
    },
    true
  );

  // --- Discreet Floating Status Widget (Shadow DOM) ---
  let shadowRoot = null;
  let pillEl = null;
  let drawerEl = null;
  let widgetEl = null;

  function ensureWidget() {
    if (shadowRoot) return;
    const host = document.createElement('div');
    host.id = WIDGET_ROOT_ID;
    shadowRoot = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      :host {
        all: initial;
        position: fixed;
        right: 20px;
        bottom: 84px;
        z-index: 9999;
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", system-ui, sans-serif;
        color: #f4f4f6;
      }
      .wrap {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 8px;
        transition: opacity 0.25s ease, transform 0.25s ease;
      }
      .wrap.hidden {
        opacity: 0;
        transform: translateY(8px);
        pointer-events: none;
      }
      .drawer {
        width: 290px;
        max-height: 260px;
        overflow-y: auto;
        background: rgba(20, 20, 24, 0.94);
        backdrop-filter: blur(14px);
        -webkit-backdrop-filter: blur(14px);
        border: 1px solid rgba(255, 255, 255, 0.1);
        border-radius: 12px;
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
        padding: 8px;
        display: none;
      }
      .drawer.open {
        display: block;
      }
      .item {
        padding: 7px 8px;
        border-radius: 8px;
        transition: background 0.15s ease;
      }
      .item:hover {
        background: rgba(255, 255, 255, 0.05);
      }
      .item-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .item-title {
        font-size: 12px;
        font-weight: 500;
        color: #f4f4f6;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        flex: 1;
      }
      .item-meta {
        font-size: 11px;
        color: rgba(255, 255, 255, 0.56);
        margin-top: 2px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .item-meta.error {
        color: #ff6b6b;
      }
      .item-meta.done {
        color: #4ade80;
      }
      .bar {
        height: 3px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.12);
        margin-top: 6px;
        overflow: hidden;
      }
      .bar-fill {
        height: 100%;
        background: linear-gradient(90deg, #ff4e45, #ff7b54);
        border-radius: 999px;
        transition: width 0.2s ease;
      }
      .icon-btn {
        border: none;
        background: transparent;
        color: rgba(255, 255, 255, 0.6);
        cursor: pointer;
        width: 22px;
        height: 22px;
        border-radius: 6px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 0;
        flex-shrink: 0;
      }
      .icon-btn:hover {
        background: rgba(255, 255, 255, 0.12);
        color: #fff;
      }
      .pill {
        display: flex;
        align-items: center;
        gap: 9px;
        max-width: 280px;
        min-width: 170px;
        padding: 8px 12px;
        border-radius: 12px;
        background: rgba(22, 22, 24, 0.92);
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        border: 1px solid rgba(255, 255, 255, 0.1);
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.42);
        cursor: pointer;
        user-select: none;
        transition: border-color 0.15s ease, background 0.15s ease;
      }
      .pill:hover {
        background: rgba(28, 28, 32, 0.96);
        border-color: rgba(255, 255, 255, 0.18);
      }
      .pill-icon {
        width: 20px;
        height: 20px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }
      .pill-icon.done { color: #2ecc71; }
      .pill-icon.error { color: #ff5252; }
      .pill-text {
        display: flex;
        flex-direction: column;
        min-width: 0;
        flex: 1;
      }
      .pill-title {
        font-size: 12px;
        font-weight: 500;
        color: #f5f5f7;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .pill-sub {
        font-size: 11px;
        color: rgba(255, 255, 255, 0.62);
        margin-top: 1px;
      }
      .badge {
        font-size: 10px;
        font-weight: 600;
        padding: 2px 6px;
        border-radius: 999px;
        background: rgba(255, 78, 69, 0.22);
        color: #ff8078;
        flex-shrink: 0;
      }
      .chevron {
        color: rgba(255, 255, 255, 0.5);
        display: inline-flex;
        transition: transform 0.18s ease;
        flex-shrink: 0;
      }
      .chevron.open {
        transform: rotate(180deg);
      }
      @keyframes spin {
        to { transform: rotate(360deg); }
      }
      .spin {
        animation: spin 1s linear infinite;
        display: inline-flex;
      }
    `;

    widgetEl = document.createElement('div');
    widgetEl.className = 'wrap hidden';

    drawerEl = document.createElement('div');
    drawerEl.className = 'drawer';

    pillEl = document.createElement('div');
    pillEl.className = 'pill';
    pillEl.addEventListener('click', () => {
      drawerOpen = !drawerOpen;
      renderWidget();
    });

    widgetEl.addEventListener('mouseenter', () => {
      widgetHovered = true;
      if (autoHideTimer) {
        clearTimeout(autoHideTimer);
        autoHideTimer = null;
      }
    });
    widgetEl.addEventListener('mouseleave', () => {
      widgetHovered = false;
      scheduleHideIfIdle();
    });

    widgetEl.appendChild(drawerEl);
    widgetEl.appendChild(pillEl);
    shadowRoot.appendChild(style);
    shadowRoot.appendChild(widgetEl);
    (document.body || document.documentElement).appendChild(host);
  }

  function statusLabel(job) {
    switch (job.status) {
      case 'queued':
        return tr('statusQueued');
      case 'downloading':
        return `${Math.round(job.percent || 0)}%${job.speed ? ` · ${job.speed}` : ''}`;
      case 'converting':
        return tr('statusConverting');
      case 'done':
        return tr('statusDone');
      case 'skipped':
        return tr('statusSkipped');
      case 'cancelled':
        return tr('statusCancelled');
      case 'error':
        return job.error || tr('statusError');
      default:
        return '';
    }
  }

  function scheduleHideIfIdle() {
    if (autoHideTimer) {
      clearTimeout(autoHideTimer);
      autoHideTimer = null;
    }
    const active = state.downloads.some((d) => isActiveStatus(d.status));
    if (active || widgetHovered || drawerOpen || widgetHidden) return;

    const latest = state.downloads[0];
    const delay = latest && latest.status === 'error' ? 6000 : 4000;
    autoHideTimer = setTimeout(() => {
      if (!widgetHovered && !drawerOpen && !state.downloads.some((d) => isActiveStatus(d.status))) {
        widgetHidden = true;
        drawerOpen = false;
        if (widgetEl) widgetEl.classList.add('hidden');
      }
    }, delay);
  }

  function renderWidget() {
    ensureWidget();
    const list = state.downloads || [];
    const active = list.filter((d) => isActiveStatus(d.status));
    const latest = active[0] || list[0];

    if (!latest) {
      widgetHidden = true;
      widgetEl.classList.add('hidden');
      drawerEl.classList.remove('open');
      return;
    }

    const completedKey = `${latest.id}:${latest.status}`;
    if (active.length > 0) {
      widgetHidden = false;
      if (autoHideTimer) {
        clearTimeout(autoHideTimer);
        autoHideTimer = null;
      }
    } else if (completedKey !== lastSeenCompletedKey) {
      lastSeenCompletedKey = completedKey;
      const age = Date.now() - (latest.updatedAt || 0);
      if (age < 7000 && latest.status !== 'cancelled') {
        widgetHidden = false;
      }
    }

    if (widgetHidden) {
      widgetEl.classList.add('hidden');
      return;
    }

    widgetEl.classList.remove('hidden');

    let iconHtml = '';
    let iconClass = 'pill-icon';
    if (latest.status === 'downloading') {
      iconHtml = progressRingSvg(latest.percent, 20, 2.4, '#ff4e45');
    } else if (latest.status === 'queued' || latest.status === 'converting') {
      iconHtml = `<span class="spin">${progressRingSvg(35, 20, 2.4, '#ff8f5e')}</span>`;
    } else if (latest.status === 'done' || latest.status === 'skipped') {
      iconClass += ' done';
      iconHtml = ICONS.check;
    } else {
      iconClass += ' error';
      iconHtml = ICONS.error;
    }

    const extraCount = active.length > 1 ? `<span class="badge">+${active.length - 1}</span>` : '';
    const title = latest.artist ? `${latest.artist} — ${latest.title}` : latest.title;

    pillEl.innerHTML = `
      <span class="${iconClass}">${iconHtml}</span>
      <span class="pill-text">
        <span class="pill-title"></span>
        <span class="pill-sub"></span>
      </span>
      ${extraCount}
      <span class="chevron ${drawerOpen ? 'open' : ''}">${ICONS.chevron}</span>
    `;
    pillEl.querySelector('.pill-title').textContent = title;
    pillEl.querySelector('.pill-sub').textContent = statusLabel(latest);

    if (drawerOpen) {
      drawerEl.classList.add('open');
      drawerEl.textContent = '';
      for (const job of list.slice(0, 6)) {
        const item = document.createElement('div');
        item.className = 'item';

        const top = document.createElement('div');
        top.className = 'item-top';

        const t = document.createElement('div');
        t.className = 'item-title';
        t.textContent = job.artist ? `${job.artist} — ${job.title}` : job.title;
        top.appendChild(t);

        if (isActiveStatus(job.status)) {
          const cancelBtn = document.createElement('button');
          cancelBtn.className = 'icon-btn';
          cancelBtn.title = tr('cancel');
          cancelBtn.innerHTML = ICONS.close;
          cancelBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            browser.runtime.sendMessage({ type: 'CANCEL_DOWNLOAD', id: job.id }).catch(() => {});
          });
          top.appendChild(cancelBtn);
        } else if (job.filepath && (job.status === 'done' || job.status === 'skipped')) {
          const revealBtn = document.createElement('button');
          revealBtn.className = 'icon-btn';
          revealBtn.title = tr('revealInFinder');
          revealBtn.innerHTML = ICONS.folder;
          revealBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            browser.runtime.sendMessage({ type: 'REVEAL_FILE', filepath: job.filepath }).catch(() => {});
          });
          top.appendChild(revealBtn);
        }

        const meta = document.createElement('div');
        meta.className = 'item-meta';
        if (job.status === 'error') meta.classList.add('error');
        if (job.status === 'done' || job.status === 'skipped') meta.classList.add('done');
        meta.textContent = statusLabel(job);

        item.appendChild(top);
        item.appendChild(meta);

        if (isActiveStatus(job.status)) {
          const bar = document.createElement('div');
          bar.className = 'bar';
          const fill = document.createElement('div');
          fill.className = 'bar-fill';
          fill.style.width = `${Math.max(4, Math.min(100, job.percent || 0))}%`;
          bar.appendChild(fill);
          item.appendChild(bar);
        }

        drawerEl.appendChild(item);
      }
    } else {
      drawerEl.classList.remove('open');
    }

    scheduleHideIfIdle();
  }

  function applyState(next) {
    if (!next || typeof next !== 'object') return;
    if (next.settings) state.settings = next.settings;
    if (next.hostStatus) state.hostStatus = next.hostStatus;
    if (Array.isArray(next.downloads)) state.downloads = next.downloads;
    updateButtons();
    renderWidget();
  }

  browser.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'STATE_UPDATE') {
      applyState(msg);
    }
  });

  // Periodic lightweight DOM sync (handles SPA navigation, lazy-loaded rows, track switches)
  let domSyncTimer = null;
  function scheduleDomSync() {
    if (domSyncTimer) return;
    domSyncTimer = setTimeout(() => {
      domSyncTimer = null;
      injectPageStyles();
      ensurePlayerButton();
      ensureRowButtons();
    }, 250);
  }

  const domObserver = new MutationObserver(scheduleDomSync);

  function init() {
    injectPageStyles();
    ensurePlayerButton();
    ensureRowButtons();
    ensureWidget();
    domObserver.observe(document.body || document.documentElement, {
      childList: true,
      subtree: true,
    });
    setInterval(() => {
      ensurePlayerButton();
    }, 1500);
    browser.runtime
      .sendMessage({ type: 'GET_STATE' })
      .then((res) => applyState(res))
      .catch(() => {});
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
