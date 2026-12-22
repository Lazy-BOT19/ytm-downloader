/* global browser, YTM_I18N */
'use strict';

const NATIVE_HOST_NAME = 'ytm_downloader';
const MAX_HISTORY = 20;

const DEFAULT_SETTINGS = {
  language: 'auto',
  mode: 'audio',
  audioFormat: 'best',
  audioQuality: '0',
  videoFormat: 'mp4',
  videoQuality: 'best',
  destination: '~/Downloads',
  autoDownloadOnLike: false,
  embedMetadata: true,
  skipDuplicates: true,
};

function tr(key, params) {
  return YTM_I18N.t(key, settings.language, params);
}

let settings = { ...DEFAULT_SETTINGS };
let hostStatus = {
  connected: false,
  ok: false,
  ytdlp: null,
  ffmpeg: false,
  node: false,
  error: null,
};
let downloads = []; // newest first
let nativePort = null;
let reconnectTimer = null;
let badgeClearTimer = null;
const pendingFolderPicks = new Map();

function makeId(prefix = 'dl') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function getStateSnapshot() {
  return {
    settings: { ...settings },
    hostStatus: { ...hostStatus },
    downloads: downloads.map((d) => ({ ...d })),
  };
}

function isActiveStatus(status) {
  return status === 'queued' || status === 'downloading' || status === 'converting';
}

function updateBadge() {
  if (badgeClearTimer) {
    clearTimeout(badgeClearTimer);
    badgeClearTimer = null;
  }

  const activeCount = downloads.filter((d) => isActiveStatus(d.status)).length;
  if (activeCount > 0) {
    browser.browserAction.setBadgeText({ text: String(activeCount) });
    browser.browserAction.setBadgeBackgroundColor({ color: '#ff4e45' });
    return;
  }

  const latest = downloads[0];
  if (!latest) {
    browser.browserAction.setBadgeText({ text: '' });
    return;
  }

  const recentAge = Date.now() - (latest.updatedAt || 0);
  if (recentAge < 6000 && (latest.status === 'done' || latest.status === 'skipped')) {
    browser.browserAction.setBadgeText({ text: '✓' });
    browser.browserAction.setBadgeBackgroundColor({ color: '#1db954' });
    badgeClearTimer = setTimeout(() => {
      browser.browserAction.setBadgeText({ text: '' });
    }, Math.max(500, 6000 - recentAge));
  } else if (recentAge < 8000 && latest.status === 'error') {
    browser.browserAction.setBadgeText({ text: '!' });
    browser.browserAction.setBadgeBackgroundColor({ color: '#e53935' });
    badgeClearTimer = setTimeout(() => {
      browser.browserAction.setBadgeText({ text: '' });
    }, Math.max(500, 8000 - recentAge));
  } else {
    browser.browserAction.setBadgeText({ text: '' });
  }
}

function broadcastState() {
  const snapshot = getStateSnapshot();
  const message = { type: 'STATE_UPDATE', ...snapshot };

  browser.runtime.sendMessage(message).catch(() => {});

  browser.tabs
    .query({ url: 'https://music.youtube.com/*' })
    .then((tabs) => {
      for (const tab of tabs) {
        if (tab.id != null) {
          browser.tabs.sendMessage(tab.id, message).catch(() => {});
        }
      }
    })
    .catch(() => {});

  updateBadge();
}

function trimHistory() {
  if (downloads.length <= MAX_HISTORY) return;
  const active = downloads.filter((d) => isActiveStatus(d.status));
  const finished = downloads.filter((d) => !isActiveStatus(d.status));
  const allowedFinished = Math.max(0, MAX_HISTORY - active.length);
  downloads = [...active, ...finished.slice(0, allowedFinished)].sort(
    (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
  );
}

function findJob(id) {
  return downloads.find((d) => d.id === id) || null;
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectNative();
  }, 2500);
}

function handleNativeMessage(msg) {
  if (!msg || typeof msg !== 'object') return;

  switch (msg.type) {
    case 'pong': {
      hostStatus = {
        connected: true,
        ok: Boolean(msg.ok),
        ytdlp: msg.ytdlp || null,
        ffmpeg: Boolean(msg.ffmpeg),
        node: Boolean(msg.node),
        error: msg.ok ? null : 'yt-dlp missing',
      };
      broadcastState();
      break;
    }

    case 'progress': {
      const job = findJob(msg.id);
      if (!job || !isActiveStatus(job.status)) return;
      job.status = msg.status || 'downloading';
      if (typeof msg.percent === 'number') job.percent = msg.percent;
      job.speed = msg.speed || '';
      job.eta = msg.eta || '';
      job.updatedAt = Date.now();
      broadcastState();
      break;
    }

    case 'done': {
      const job = findJob(msg.id);
      if (!job) return;
      job.status = msg.skipped ? 'skipped' : 'done';
      job.percent = 100;
      job.speed = '';
      job.eta = '';
      job.filepath = msg.filepath || '';
      job.filename = msg.filename || '';
      job.updatedAt = Date.now();
      trimHistory();
      broadcastState();
      break;
    }

    case 'cancelled': {
      const job = findJob(msg.id);
      if (!job) return;
      job.status = 'cancelled';
      job.speed = '';
      job.eta = '';
      job.updatedAt = Date.now();
      trimHistory();
      broadcastState();
      break;
    }

    case 'error': {
      const job = findJob(msg.id);
      if (!job) return;
      job.status = 'error';
      job.error = msg.error || tr('statusDownloadFailed');
      job.speed = '';
      job.eta = '';
      job.updatedAt = Date.now();
      trimHistory();
      broadcastState();
      break;
    }

    case 'folder_picked': {
      const resolver = pendingFolderPicks.get(msg.requestId);
      if (resolver) {
        pendingFolderPicks.delete(msg.requestId);
        resolver(msg);
      }
      break;
    }

    default:
      break;
  }
}

function connectNative() {
  if (nativePort) return nativePort;
  try {
    const port = browser.runtime.connectNative(NATIVE_HOST_NAME);
    nativePort = port;

    port.onMessage.addListener(handleNativeMessage);
    port.onDisconnect.addListener((p) => {
      const errMsg =
        (p && p.error && p.error.message) ||
        (browser.runtime.lastError && browser.runtime.lastError.message) ||
        tr('errHostDisconnected');
      nativePort = null;
      hostStatus = {
        connected: false,
        ok: false,
        ytdlp: null,
        ffmpeg: false,
        node: false,
        error: errMsg,
      };

      for (const [reqId, resolver] of pendingFolderPicks.entries()) {
        pendingFolderPicks.delete(reqId);
        resolver({ cancelled: true, error: errMsg });
      }

      for (const job of downloads) {
        if (isActiveStatus(job.status)) {
          job.status = 'error';
          job.error = tr('errConnectionLost');
          job.updatedAt = Date.now();
        }
      }

      broadcastState();
      scheduleReconnect();
    });

    port.postMessage({ action: 'ping' });
    return port;
  } catch (err) {
    nativePort = null;
    hostStatus = {
      connected: false,
      ok: false,
      ytdlp: null,
      ffmpeg: false,
      node: false,
      error: err && err.message ? err.message : String(err),
    };
    broadcastState();
    scheduleReconnect();
    return null;
  }
}

function postToHost(payload) {
  const port = connectNative();
  if (!port) return false;
  try {
    port.postMessage(payload);
    return true;
  } catch (err) {
    hostStatus.connected = false;
    hostStatus.ok = false;
    hostStatus.error = err && err.message ? err.message : String(err);
    nativePort = null;
    broadcastState();
    scheduleReconnect();
    return false;
  }
}

async function loadSettings() {
  try {
    const stored = await browser.storage.local.get('settings');
    if (stored && stored.settings && typeof stored.settings === 'object') {
      settings = { ...DEFAULT_SETTINGS, ...stored.settings };
    }
  } catch (_err) {
    settings = { ...DEFAULT_SETTINGS };
  }
}

async function saveSettings(partial) {
  const clean = { ...partial };
  if (typeof clean.destination === 'string') {
    clean.destination = clean.destination.trim() || '~/Downloads';
  }
  settings = { ...settings, ...clean };
  await browser.storage.local.set({ settings });
  broadcastState();
  return { ...settings };
}

function startDownload(track) {
  const videoId = String((track && track.videoId) || '').trim();
  if (!/^[A-Za-z0-9_-]{6,20}$/.test(videoId)) {
    return { ok: false, error: tr('errInvalidVideoId') };
  }

  const existingActive = downloads.find((d) => d.videoId === videoId && isActiveStatus(d.status));
  if (existingActive) {
    return { ok: true, duplicate: true, job: { ...existingActive } };
  }

  const now = Date.now();
  const job = {
    id: makeId('dl'),
    videoId,
    title: (track.title || '').trim() || videoId,
    artist: (track.artist || '').trim(),
    source: track.source || 'manual',
    status: 'queued',
    percent: 0,
    speed: '',
    eta: '',
    filepath: '',
    filename: '',
    error: '',
    createdAt: now,
    updatedAt: now,
  };

  downloads.unshift(job);
  trimHistory();
  broadcastState();

  const sent = postToHost({
    action: 'download',
    id: job.id,
    videoId: job.videoId,
    title: job.title,
    artist: job.artist,
    lang: YTM_I18N.resolveLanguage(settings.language),
    settings: { ...settings },
  });

  if (!sent) {
    job.status = 'error';
    job.error = tr('errHostNotConnected');
    job.updatedAt = Date.now();
    broadcastState();
    return { ok: false, error: job.error, job: { ...job } };
  }

  return { ok: true, job: { ...job } };
}

function pickFolder() {
  return new Promise((resolve) => {
    const requestId = makeId('pick');
    const timer = setTimeout(() => {
      if (pendingFolderPicks.has(requestId)) {
        pendingFolderPicks.delete(requestId);
        resolve({ ok: false, cancelled: true });
      }
    }, 125000);

    pendingFolderPicks.set(requestId, async (res) => {
      clearTimeout(timer);
      if (res && !res.cancelled && res.path) {
        const updated = await saveSettings({ destination: res.path });
        resolve({ ok: true, path: updated.destination, cancelled: false });
      } else {
        resolve({ ok: false, cancelled: true, error: res && res.error ? res.error : null });
      }
    });

    const sent = postToHost({
      action: 'pick_folder',
      requestId,
      lang: YTM_I18N.resolveLanguage(settings.language),
      currentDestination: settings.destination,
    });
    if (!sent) {
      clearTimeout(timer);
      pendingFolderPicks.delete(requestId);
      resolve({ ok: false, cancelled: true, error: tr('errHostNotConnected') });
    }
  });
}

browser.runtime.onMessage.addListener((msg) => {
  if (!msg || typeof msg !== 'object') return undefined;

  switch (msg.type) {
    case 'GET_STATE':
      return Promise.resolve(getStateSnapshot());

    case 'UPDATE_SETTINGS':
      return saveSettings(msg.settings || {}).then((updated) => ({ ok: true, settings: updated }));

    case 'DOWNLOAD_TRACK':
      return Promise.resolve(startDownload(msg));

    case 'CANCEL_DOWNLOAD': {
      const id = String(msg.id || '').trim();
      const job = findJob(id);
      if (job && isActiveStatus(job.status)) {
        postToHost({ action: 'cancel', id });
        job.status = 'cancelled';
        job.speed = '';
        job.eta = '';
        job.updatedAt = Date.now();
        broadcastState();
      }
      return Promise.resolve({ ok: true });
    }

    case 'CLEAR_HISTORY':
      downloads = downloads.filter((d) => isActiveStatus(d.status));
      broadcastState();
      return Promise.resolve({ ok: true });

    case 'PICK_FOLDER':
      return pickFolder();

    case 'OPEN_FOLDER':
      postToHost({ action: 'open_folder', path: msg.path || settings.destination });
      return Promise.resolve({ ok: true });

    case 'REVEAL_FILE':
      postToHost({ action: 'reveal_file', filepath: msg.filepath || '' });
      return Promise.resolve({ ok: true });

    case 'PING_HOST':
      if (nativePort) {
        postToHost({ action: 'ping' });
      } else {
        connectNative();
      }
      return Promise.resolve({ ok: true });

    default:
      return undefined;
  }
});

(async function init() {
  await loadSettings();
  connectNative();
  broadcastState();
})();
