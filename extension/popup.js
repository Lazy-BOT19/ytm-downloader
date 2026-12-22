/* global browser */
'use strict';

const AUDIO_FORMATS = [
  { value: 'best', label: 'Meilleure qualité (auto)' },
  { value: 'mp3', label: 'MP3' },
  { value: 'm4a', label: 'M4A (AAC)' },
  { value: 'opus', label: 'OPUS' },
  { value: 'flac', label: 'FLAC (Lossless)' },
  { value: 'wav', label: 'WAV' },
];

const VIDEO_FORMATS = [
  { value: 'mp4', label: 'MP4 (meilleure qualité)' },
  { value: 'mkv', label: 'MKV' },
  { value: 'webm', label: 'WebM' },
];

const AUDIO_QUALITIES = [
  { value: '0', label: 'Meilleure' },
  { value: '320K', label: '320 kbps' },
  { value: '256K', label: '256 kbps' },
  { value: '192K', label: '192 kbps' },
  { value: '128K', label: '128 kbps' },
];

const VIDEO_QUALITIES = [
  { value: 'best', label: 'Meilleure' },
  { value: '1080', label: '1080p' },
  { value: '720', label: '720p' },
  { value: '480', label: '480p' },
];

const LOSSY_AUDIO = new Set(['mp3', 'm4a', 'opus']);

const els = {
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
    els.hostBadgeText.textContent = 'Prêt';
    els.hostAlert.classList.add('hidden');
    els.hostBadge.title = `yt-dlp ${hostStatus.ytdlp || ''}${hostStatus.ffmpeg ? ' • ffmpeg OK' : ' • ffmpeg absent'}`;
  } else {
    els.hostBadge.classList.add('error');
    els.hostBadgeText.textContent = 'Non connecté';
    const detail = (hostStatus && hostStatus.error) || 'Hôte natif non disponible.';
    els.hostAlert.textContent = `${detail} Exécute ./install.sh puis recharge l'extension.`;
    els.hostAlert.classList.remove('hidden');
  }
}

function renderSettings(settings) {
  els.autoLikeToggle.checked = Boolean(settings.autoDownloadOnLike);
  els.embedMetadataCheck.checked = Boolean(settings.embedMetadata);
  els.skipDuplicatesCheck.checked = Boolean(settings.skipDuplicates);

  const isVideo = settings.mode === 'video';
  els.modeAudioBtn.classList.toggle('active', !isVideo);
  els.modeVideoBtn.classList.toggle('active', isVideo);

  if (isVideo) {
    populateSelect(els.formatSelect, VIDEO_FORMATS, settings.videoFormat);
    populateSelect(els.qualitySelect, VIDEO_QUALITIES, settings.videoQuality);
    els.qualityField.classList.remove('hidden');
    els.formatSelect.parentElement.classList.remove('full');
  } else {
    populateSelect(els.formatSelect, AUDIO_FORMATS, settings.audioFormat);
    const showQuality = LOSSY_AUDIO.has(els.formatSelect.value);
    if (showQuality) {
      populateSelect(els.qualitySelect, AUDIO_QUALITIES, settings.audioQuality);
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
      return 'En file d’attente…';
    case 'downloading':
      return `${Math.round(job.percent || 0)}%${job.speed ? ` · ${job.speed}` : ''}${job.eta ? ` · ${job.eta}` : ''}`;
    case 'converting':
      return 'Conversion / métadonnées…';
    case 'done':
      return job.source === 'auto-like' ? 'Terminé (auto-like)' : 'Terminé';
    case 'skipped':
      return 'Déjà présent dans le dossier';
    case 'cancelled':
      return 'Annulé';
    case 'error':
      return job.error || 'Échec du téléchargement';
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
    empty.textContent = 'Aucun téléchargement pour le moment.';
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
      cancelBtn.textContent = 'Annuler';
      cancelBtn.addEventListener('click', () => {
        browser.runtime.sendMessage({ type: 'CANCEL_DOWNLOAD', id: job.id }).catch(() => {});
      });
      top.appendChild(cancelBtn);
    } else if (job.filepath && (job.status === 'done' || job.status === 'skipped')) {
      const revealBtn = document.createElement('button');
      revealBtn.className = 'dl-action';
      revealBtn.type = 'button';
      revealBtn.textContent = 'Finder';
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
        renderSettings(res.settings);
      }
    })
    .catch(() => {});
}

// Event bindings
els.hostBadge.addEventListener('click', () => {
  els.hostBadgeText.textContent = 'Vérification…';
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
  els.browseBtn.textContent = 'Ouverture…';
  browser.runtime
    .sendMessage({ type: 'PICK_FOLDER' })
    .then((res) => {
      if (res && res.ok && res.path) {
        els.destInput.value = res.path;
      }
    })
    .finally(() => {
      els.browseBtn.disabled = false;
      els.browseBtn.textContent = 'Parcourir…';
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

browser.runtime
  .sendMessage({ type: 'GET_STATE' })
  .then((state) => render(state))
  .catch(() => {});
