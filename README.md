# YTM Downloader (Zen Browser)

Extension Zen Browser (Firefox/Gecko) permettant de télécharger tes sons directement depuis **YouTube Music** via `yt-dlp` et `ffmpeg`.

## Fonctionnalités

- **Bouton Télécharger intégré** dans la barre de lecture YouTube Music (juste à côté du bouton Like) et bouton discret au survol de chaque titre dans les playlists / albums / recherches.
- **Auto-téléchargement au Like** : option activable en un clic dans le popup pour télécharger automatiquement chaque nouveau son liké.
- **Paramètres complets** :
  - Mode : **Audio uniquement** (défaut) ou **Vidéo + Audio**.
  - Format audio : **Meilleure qualité (auto)** (défaut), `MP3`, `M4A`, `OPUS`, `FLAC`, `WAV`.
  - Format vidéo : `MP4` (défaut), `MKV`, `WebM` + qualité (`Meilleure`, `1080p`, `720p`, `480p`).
  - Métadonnées & pochette intégrées automatiquement (activé par défaut).
  - **Pochette intelligente** : sélectionne automatiquement la pochette carrée HD (`1200×1200`) pour les pistes officielles YouTube Music (*Art Tracks*) et conserve la miniature d'origine pour les clips vidéo.
  - Ignorer les doublons si le fichier existe déjà (activé par défaut).
  - Dossier de destination personnalisable (**`~/Downloads`** par défaut) avec sélecteur natif macOS.
- **Indicateur discret** en bas à droite au-dessus du lecteur (anneau de progression, état, tiroir dépliable avec annulation / ouverture dans le Finder) qui disparaît automatiquement une fois terminé.

## Prérequis

- macOS
- Zen Browser
- Homebrew
- Python 3
- `yt-dlp` et `ffmpeg` (vérifiés et installés automatiquement par `./install.sh`)

## Installation

### 1. Installer le module local (Native Messaging Host)

```bash
chmod +x install.sh
./install.sh
```

Ce script :
- vérifie et installe `yt-dlp` et `ffmpeg` via Homebrew si nécessaire ;
- installe le manifest Native Messaging dans Zen et Mozilla ;
- génère le paquet `dist/ytm-downloader.xpi` ;
- teste la connexion avec le host natif et redémarre un éventuel ancien processus `host.py`.

### 2. Charger l'extension dans Zen Browser

**Test rapide (temporaire)** :
1. Ouvre `about:debugging#/runtime/this-firefox` dans Zen.
2. Clique sur **Charger un module complémentaire temporaire…**
3. Sélectionne `extension/manifest.json`.

**Installation permanente** :
1. Ouvre `about:config` dans Zen et passe `xpinstall.signatures.required` à `false`.
2. Glisse-dépose `dist/ytm-downloader.xpi` dans la fenêtre Zen (ou ouvre `about:addons` → roue crantée → **Installer un module depuis un fichier…**).

## Utilisation

1. Ouvre [music.youtube.com](https://music.youtube.com).
2. Clique sur l'icône **YTM Downloader** dans la barre d'outils pour vérifier le voyant vert **Prêt** et régler tes préférences (format, destination, auto-téléchargement au like).
3. Utilise le bouton de téléchargement à côté du Like ou au survol d'un titre — un petit widget discret affiche la progression en bas à droite.

## Tests

```bash
python3 tests/test_native_host.py
```
