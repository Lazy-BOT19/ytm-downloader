/* global browser, YTM_I18N */
'use strict';

const LOSSY_AUDIO = new Set(['mp3', 'm4a', 'opus']);

const els = {
  langSelect: document.getElementById('langSelect'),
  hostBadge: document.getElementById('hostBadge'),
  hostBadgeText: document.getElementById('hostBadgeText'),
  hostAlert: document.getElementById('hostAlert'),
  autoLikeToggle: document.getElementById('autoLikeToggle'),
  modeAudioBtn: document.getElementById('modeAudioBtn'),
  modeVideoBtn: document.getElementById('modeVideoBtn'),
  formatSelect: document.getElementById('formatSelect'),
  qualityField: document.getElementById('qualityField'),
  qualitySelect: document.getElementById('qualitySelect'),
  embedMetadataCheck: document.getElementById('embedMetadataCheck'),
  skipDuplicatesCheck: document.getElementById('skipDuplicatesCheck'),
  destInput: document.getElementById('destInput'),
  browseBtn: document.getElementById('browseBtn'),
  openFolderBtn: document.getElementById('openFolderBtn'),
  resetDestBtn: document.getElementById('resetDestBtn'),
  clearHistoryBtn: document.getElementById('clearHistoryBtn'),
  downloadsList: document.getElementById('downloadsList'),
};

let currentState = null;

function getLangPref() {
  return (currentState && currentState.settings && currentState.settings.language) || 'auto';
}

function tr(key, params) {
  return YTM_I18N.t(key, getLangPref(), params);
}

function getAudioFormats() {
  return [
    { value: 'best', label: tr('audioFormatBest') },
    { value: 'mp3', label: tr('audioFormatMp3') },
    { value: 'm4a', label: tr('audioFormatM4a') },
    { value: 'opus', label: tr('audioFormatOpus') },
    { value: 'flac', label: tr('audioFormatFlac') },
    { value: 'wav', label: tr('audioFormatWav') },
  ];
}

function getVideoFormats() {
  return [
    { value: 'mp4', label: tr('videoFormatMp4') },
    { value: 'mkv', label: tr('videoFormatMkv') },
    { value: 'webm', label: tr('videoFormatWebm') },
  ];
}

function getAudioQualities() {
  return [
    { value: '0', label: tr('qualityBest') },
    { value: '320K', label: '320 kbps' },
    { value: '256K', label: '256 kbps' },
    { value: '192K', label: '192 kbps' },
    { value: '128K', label: '128 kbps' },
  ];
}

function getVideoQualities() {
  return [
    { value: 'best', label: tr('qualityBest') },
    { value: '1080', label: '1080p' },
    { value: '720', label: '720p' },
    { value: '480', label: '480p' },
  ];
}

function applyStaticTranslations() {
  const lang = YTM_I18N.resolveLanguage(getLangPref());
  document.documentElement.lang = lang;

  for (const el of document.querySelectorAll('[data-i18n]')) {
    el.textContent = tr(el.dataset.i18n);
  }
  for (const el of document.querySelectorAll('[data-i18n-title]')) {
    el.title = tr(el.dataset.i18nTitle);
  }
  els.langSelect.setAttribute('aria-label', tr('langTitle'));
}

function isActiveStatus(status) {
  return status === 'queued' || status === 'downloading' || status === 'converting';
}

function populateSelect(selectEl, options, value) {
  selectEl.textContent = '';
  for (const opt of options) {
    const o = document.createElement('option');
    o.value = opt.value;
    o.textContent = opt.label;
    selectEl.appendChild(o);
  }
  selectEl.value = options.some((o) => o.value === value) ? value : options[0].value;
}

function renderHostStatus(hostStatus) {
  els.hostBadge.classList.remove('ok', 'error');
  if (hostStatus && hostStatus.connected && hostStatus.ok) {
    els.hostBadge.classList.add('ok');
    els.hostBadgeText.textContent = tr('hostReady');
    els.hostAlert.classList.add('hidden');
    const ytdlpText = tr('hostTooltipYtdlp', { version: hostStatus.ytdlp || '' }).trim();
    const ffmpegText = hostStatus.ffmpeg ? tr('hostTooltipFfmpegOk') : tr('hostTooltipFfmpegMissing');
    els.hostBadge.title = `${ytdlpText} • ${ffmpegText}`;
  } else {
    els.hostBadge.classList.add('error');
    els.hostBadgeText.textContent = tr('hostOffline');
    const detail = (hostStatus && hostStatus.error) || tr('hostAlertDefault');
    els.hostAlert.textContent = tr('hostAlertHint', { detail });
    els.hostAlert.classList.remove('hidden');
  }
}

function renderSettings(settings) {
  els.langSelect.value = settings.language || 'auto';
  els.autoLikeToggle.checked = Boolean(settings.autoDownloadOnLike);
  els.embedMetadataCheck.checked = Boolean(settings.embedMetadata);
  els.skipDuplicatesCheck.checked = Boolean(settings.skipDuplicates);

  const isVideo = settings.mode === 'video';
  els.modeAudioBtn.classList.toggle('active', !isVideo);
  els.modeVideoBtn.classList.toggle('active', isVideo);

  if (isVideo) {
    populateSelect(els.formatSelect, getVideoFormats(), settings.videoFormat);
    populateSelect(els.qualitySelect, getVideoQualities(), settings.videoQuality);
    els.qualityField.classList.remove('hidden');
    els.formatSelect.parentElement.classList.remove('full');
  } else {
    populateSelect(els.formatSelect, getAudioFormats(), settings.audioFormat);
    const showQuality = LOSSY_AUDIO.has(els.formatSelect.value);
    if (showQuality) {
      populateSelect(els.qualitySelect, getAudioQualities(), settings.audioQuality);
      els.qualityField.classList.remove('hidden');
      els.formatSelect.parentElement.classList.remove('full');
    } else {
      els.qualityField.classList.add('hidden');
      els.formatSelect.parentElement.classList.add('full');
    }
  }

  if (document.activeElement !== els.destInput) {
    els.destInput.value = settings.destination || '~/Downloads';
  }
}

function formatMeta(job) {
  switch (job.status) {
    case 'queued':
      return tr('statusQueued');
    case 'downloading':
      return `${Math.round(job.percent || 0)}%${job.speed ? ` · ${job.speed}` : ''}${job.eta ? ` · ${job.eta}` : ''}`;
    case 'converting':
      return tr('statusConvertingMeta');
    case 'done':
      return job.source === 'auto-like' ? tr('statusDoneAutoLike') : tr('statusDone');
    case 'skipped':
      return tr('statusSkippedLong');
    case 'cancelled':
      return tr('statusCancelled');
    case 'error':
      return job.error || tr('statusDownloadFailed');
    default:
      return '';
  }
}

function renderDownloads(downloads) {
  els.downloadsList.textContent = '';
  const list = Array.isArray(downloads) ? downloads : [];

  if (list.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = tr('emptyDownloads');
    els.downloadsList.appendChild(empty);
    return;
  }

  for (const job of list.slice(0, 12)) {
    const item = document.createElement('div');
    item.className = 'dl-item';

    const top = document.createElement('div');
    top.className = 'dl-top';

    const title = document.createElement('div');
    title.className = 'dl-title';
    title.textContent = job.artist ? `${job.artist} — ${job.title}` : job.title;
    top.appendChild(title);

    if (isActiveStatus(job.status)) {
      const cancelBtn = document.createElement('button');
      cancelBtn.className = 'dl-action';
      cancelBtn.type = 'button';
      cancelBtn.textContent = tr('cancel');
      cancelBtn.addEventListener('click', () => {
        browser.runtime.sendMessage({ type: 'CANCEL_DOWNLOAD', id: job.id }).catch(() => {});
      });
      top.appendChild(cancelBtn);
    } else if (job.filepath && (job.status === 'done' || job.status === 'skipped')) {
      const revealBtn = document.createElement('button');
      revealBtn.className = 'dl-action';
      revealBtn.type = 'button';
      revealBtn.textContent = tr('finder');
      revealBtn.addEventListener('click', () => {
        browser.runtime.sendMessage({ type: 'REVEAL_FILE', filepath: job.filepath }).catch(() => {});
      });
      top.appendChild(revealBtn);
    }

    const meta = document.createElement('div');
    meta.className = 'dl-meta';
    if (job.status === 'done' || job.status === 'skipped') meta.classList.add('done');
    if (job.status === 'error') meta.classList.add('error');
    meta.textContent = formatMeta(job);

    item.appendChild(top);
    item.appendChild(meta);

    if (isActiveStatus(job.status)) {
      const bar = document.createElement('div');
      bar.className = 'progress-bar';
      const fill = document.createElement('div');
      fill.className = 'progress-fill';
      fill.style.width = `${Math.max(4, Math.min(100, job.percent || 0))}%`;
      bar.appendChild(fill);
      item.appendChild(bar);
    }

    els.downloadsList.appendChild(item);
  }
}

function render(state) {
  if (!state) return;
  currentState = state;
  applyStaticTranslations();
  renderHostStatus(state.hostStatus);
  renderSettings(state.settings);
  renderDownloads(state.downloads);
}

function updateSettings(partial) {
  browser.runtime
    .sendMessage({ type: 'UPDATE_SETTINGS', settings: partial })
    .then((res) => {
      if (res && res.settings && currentState) {
        currentState.settings = res.settings;
        render(currentState);
      }
    })
    .catch(() => {});
}

// Event bindings
els.langSelect.addEventListener('change', () => {
  updateSettings({ language: els.langSelect.value });
});

els.hostBadge.addEventListener('click', () => {
  els.hostBadgeText.textContent = tr('hostVerifying');
  browser.runtime.sendMessage({ type: 'PING_HOST' }).catch(() => {});
});

els.autoLikeToggle.addEventListener('change', () => {
  updateSettings({ autoDownloadOnLike: els.autoLikeToggle.checked });
});

els.modeAudioBtn.addEventListener('click', () => updateSettings({ mode: 'audio' }));
els.modeVideoBtn.addEventListener('click', () => updateSettings({ mode: 'video' }));

els.formatSelect.addEventListener('change', () => {
  if (!currentState) return;
  if (currentState.settings.mode === 'video') {
    updateSettings({ videoFormat: els.formatSelect.value });
  } else {
    updateSettings({ audioFormat: els.formatSelect.value });
  }
});

els.qualitySelect.addEventListener('change', () => {
  if (!currentState) return;
  if (currentState.settings.mode === 'video') {
    updateSettings({ videoQuality: els.qualitySelect.value });
  } else {
    updateSettings({ audioQuality: els.qualitySelect.value });
  }
});

els.embedMetadataCheck.addEventListener('change', () => {
  updateSettings({ embedMetadata: els.embedMetadataCheck.checked });
});

els.skipDuplicatesCheck.addEventListener('change', () => {
  updateSettings({ skipDuplicates: els.skipDuplicatesCheck.checked });
});

function commitDestInput() {
  const value = els.destInput.value.trim() || '~/Downloads';
  els.destInput.value = value;
  updateSettings({ destination: value });
}

els.destInput.addEventListener('change', commitDestInput);
els.destInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    els.destInput.blur();
    commitDestInput();
  }
});

els.browseBtn.addEventListener('click', () => {
  els.browseBtn.disabled = true;
  els.browseBtn.textContent = tr('opening');
  browser.runtime
    .sendMessage({ type: 'PICK_FOLDER' })
    .then((res) => {
      if (res && res.ok && res.path) {
        els.destInput.value = res.path;
      }
    })
    .finally(() => {
      els.browseBtn.disabled = false;
      els.browseBtn.textContent = tr('browse');
    });
});

els.openFolderBtn.addEventListener('click', () => {
  browser.runtime.sendMessage({ type: 'OPEN_FOLDER', path: els.destInput.value.trim() || '~/Downloads' }).catch(() => {});
});

els.resetDestBtn.addEventListener('click', () => {
  els.destInput.value = '~/Downloads';
  updateSettings({ destination: '~/Downloads' });
});

els.clearHistoryBtn.addEventListener('click', () => {
  browser.runtime.sendMessage({ type: 'CLEAR_HISTORY' }).catch(() => {});
});

browser.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === 'STATE_UPDATE') {
    render(msg);
  }
});

applyStaticTranslations();

browser.runtime
  .sendMessage({ type: 'GET_STATE' })
  .then((state) => render(state))
  .catch(() => {});
