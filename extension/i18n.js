/* global browser */
'use strict';

(function (root) {
  const MESSAGES = {
    en: {
      // Popup header & host
      subtitle: 'YouTube Music → Local',
      hostChecking: 'Connecting…',
      hostVerifying: 'Checking…',
      hostReady: 'Ready',
      hostOffline: 'Offline',
      hostCheckTitle: 'Check connection',
      hostTooltipYtdlp: 'yt-dlp {version}',
      hostTooltipFfmpegOk: 'ffmpeg OK',
      hostTooltipFfmpegMissing: 'ffmpeg missing',
      hostAlertDefault: 'Native host unavailable.',
      hostAlertHint: '{detail} Run ./install.sh then reload the extension.',
      langTitle: 'Language',
      langAuto: 'Auto',
      langEn: 'EN',
      langFr: 'FR',

      // Auto-like
      autoLikeTitle: 'Auto-download on Like',
      autoLikeDesc: 'Automatically download every newly liked track',

      // Format section
      formatSection: 'Format',
      modeLabel: 'Mode',
      modeAudio: 'Audio only',
      modeVideo: 'Video + Audio',
      fieldFormat: 'Format',
      fieldQuality: 'Quality',
      audioFormatBest: 'Best quality (auto)',
      audioFormatMp3: 'MP3',
      audioFormatM4a: 'M4A (AAC)',
      audioFormatOpus: 'OPUS',
      audioFormatFlac: 'FLAC (Lossless)',
      audioFormatWav: 'WAV',
      videoFormatMp4: 'MP4 (best quality)',
      videoFormatMkv: 'MKV',
      videoFormatWebm: 'WebM',
      qualityBest: 'Best',
      embedMetadata: 'Embed metadata & cover art',
      skipDuplicates: 'Skip if already downloaded',

      // Destination section
      destinationSection: 'Destination',
      browse: 'Browse…',
      opening: 'Opening…',
      openFolder: 'Open folder',
      resetDefault: 'Default (~/Downloads)',

      // Downloads section
      recentDownloads: 'Recent downloads',
      clear: 'Clear',
      emptyDownloads: 'No downloads yet.',
      cancel: 'Cancel',
      finder: 'Finder',
      revealInFinder: 'Reveal in Finder',

      // Status strings
      statusQueued: 'Queued…',
      statusDownloading: 'Downloading… {percent}%',
      statusConverting: 'Converting…',
      statusConvertingMeta: 'Converting / metadata…',
      statusDone: 'Done',
      statusDoneAutoLike: 'Done (auto-like)',
      statusSkipped: 'Already present',
      statusSkippedLong: 'Already in destination folder',
      statusCancelled: 'Cancelled',
      statusError: 'Error',
      statusDownloadFailed: 'Download failed.',

      // Content script tooltips / aria labels
      btnDownloadTrackAria: 'Download this track',
      btnDownloadRowAria: 'Download this song',
      btnDownloadIdle: 'Download this track',
      btnDownloadDone: 'Downloaded! Click to download again.',
      btnDownloadSkipped: 'Already downloaded.',
      btnDownloadError: 'Error: {error} — Click to retry.',
      noTrackDetected: 'No track detected.',

      // Background error messages
      errInvalidVideoId: 'Track identifier not found.',
      errHostDisconnected: 'Native host disconnected',
      errConnectionLost: 'Lost connection to the local helper.',
      errHostNotConnected: 'Native host not connected. Run install.sh.',
    },
    fr: {
      // Popup header & host
      subtitle: 'YouTube Music → Local',
      hostChecking: 'Connexion…',
      hostVerifying: 'Vérification…',
      hostReady: 'Prêt',
      hostOffline: 'Non connecté',
      hostCheckTitle: 'Vérifier la connexion',
      hostTooltipYtdlp: 'yt-dlp {version}',
      hostTooltipFfmpegOk: 'ffmpeg OK',
      hostTooltipFfmpegMissing: 'ffmpeg absent',
      hostAlertDefault: 'Hôte natif non disponible.',
      hostAlertHint: '{detail} Exécute ./install.sh puis recharge l\'extension.',
      langTitle: 'Langue',
      langAuto: 'Auto',
      langEn: 'EN',
      langFr: 'FR',

      // Auto-like
      autoLikeTitle: 'Auto-téléchargement au Like',
      autoLikeDesc: 'Télécharger dès que je like un nouveau son',

      // Format section
      formatSection: 'Format',
      modeLabel: 'Mode',
      modeAudio: 'Audio uniquement',
      modeVideo: 'Vidéo + Audio',
      fieldFormat: 'Format',
      fieldQuality: 'Qualité',
      audioFormatBest: 'Meilleure qualité (auto)',
      audioFormatMp3: 'MP3',
      audioFormatM4a: 'M4A (AAC)',
      audioFormatOpus: 'OPUS',
      audioFormatFlac: 'FLAC (Lossless)',
      audioFormatWav: 'WAV',
      videoFormatMp4: 'MP4 (meilleure qualité)',
      videoFormatMkv: 'MKV',
      videoFormatWebm: 'WebM',
      qualityBest: 'Meilleure',
      embedMetadata: 'Intégrer métadonnées & pochette',
      skipDuplicates: 'Ignorer si déjà téléchargé',

      // Destination section
      destinationSection: 'Destination',
      browse: 'Parcourir…',
      opening: 'Ouverture…',
      openFolder: 'Ouvrir le dossier',
      resetDefault: 'Défaut (~/Downloads)',

      // Downloads section
      recentDownloads: 'Téléchargements récents',
      clear: 'Effacer',
      emptyDownloads: 'Aucun téléchargement pour le moment.',
      cancel: 'Annuler',
      finder: 'Finder',
      revealInFinder: 'Afficher dans le Finder',

      // Status strings
      statusQueued: 'En file d’attente…',
      statusDownloading: 'Téléchargement… {percent}%',
      statusConverting: 'Conversion…',
      statusConvertingMeta: 'Conversion / métadonnées…',
      statusDone: 'Terminé',
      statusDoneAutoLike: 'Terminé (auto-like)',
      statusSkipped: 'Déjà présent',
      statusSkippedLong: 'Déjà présent dans le dossier',
      statusCancelled: 'Annulé',
      statusError: 'Erreur',
      statusDownloadFailed: 'Échec du téléchargement.',

      // Content script tooltips / aria labels
      btnDownloadTrackAria: 'Télécharger ce son',
      btnDownloadRowAria: 'Télécharger ce titre',
      btnDownloadIdle: 'Télécharger ce son',
      btnDownloadDone: 'Téléchargé ! Cliquer pour relancer.',
      btnDownloadSkipped: 'Déjà téléchargé.',
      btnDownloadError: 'Erreur : {error} — Cliquer pour réessayer.',
      noTrackDetected: 'Aucun son détecté.',

      // Background error messages
      errInvalidVideoId: 'Identifiant du titre introuvable.',
      errHostDisconnected: 'Hôte natif déconnecté',
      errConnectionLost: 'Connexion avec le module local perdue.',
      errHostNotConnected: 'Hôte natif non connecté. Exécute install.sh.',
    },
  };

  function detectBrowserLanguage() {
    let raw = '';
    try {
      if (typeof browser !== 'undefined' && browser.i18n && typeof browser.i18n.getUILanguage === 'function') {
        raw = browser.i18n.getUILanguage() || '';
      }
    } catch (_err) {
      raw = '';
    }
    if (!raw && typeof navigator !== 'undefined' && navigator.language) {
      raw = navigator.language;
    }
    return String(raw).toLowerCase().startsWith('fr') ? 'fr' : 'en';
  }

  function resolveLanguage(pref) {
    if (pref === 'en' || pref === 'fr') return pref;
    return detectBrowserLanguage();
  }

  function t(key, langPref, params) {
    const lang = resolveLanguage(langPref);
    const dict = MESSAGES[lang] || MESSAGES.en;
    let template = Object.prototype.hasOwnProperty.call(dict, key)
      ? dict[key]
      : Object.prototype.hasOwnProperty.call(MESSAGES.en, key)
      ? MESSAGES.en[key]
      : key;

    if (params && typeof params === 'object') {
      for (const [k, v] of Object.entries(params)) {
        template = template.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v ?? ''));
      }
    }
    return template;
  }

  const api = {
    MESSAGES,
    detectBrowserLanguage,
    resolveLanguage,
    t,
  };

  root.YTM_I18N = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
