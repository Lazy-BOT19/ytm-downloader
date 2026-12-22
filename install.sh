#!/bin/bash
set -euo pipefail

export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$PATH"

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
NATIVE_DIR="$PROJECT_DIR/native-host"
EXT_DIR="$PROJECT_DIR/extension"
DIST_DIR="$PROJECT_DIR/dist"
LAUNCHER_PATH="$NATIVE_DIR/launcher.sh"
HOST_PY="$NATIVE_DIR/host.py"
TEMPLATE_PATH="$NATIVE_DIR/ytm_downloader.json.tmpl"

echo "==> Vérification des dépendances (yt-dlp, ffmpeg)..."
MISSING=()
if ! command -v yt-dlp >/dev/null 2>&1; then
  MISSING+=("yt-dlp")
fi
if ! command -v ffmpeg >/dev/null 2>&1; then
  MISSING+=("ffmpeg")
fi

if [ "${#MISSING[@]}" -gt 0 ]; then
  if command -v brew >/dev/null 2>&1; then
    echo "==> Installation via Homebrew : ${MISSING[*]}"
    brew install "${MISSING[@]}"
  else
    echo "ERREUR: Homebrew introuvable. Installe manuellement : ${MISSING[*]}" >&2
    exit 1
  fi
else
  echo "    yt-dlp ($(yt-dlp --version)) et ffmpeg déjà installés."
fi

echo "==> Configuration des permissions..."
chmod +x "$LAUNCHER_PATH" "$HOST_PY"

echo "==> Installation du manifest Native Messaging..."
MOZILLA_HOSTS="$HOME/Library/Application Support/Mozilla/NativeMessagingHosts"
ZEN_HOSTS="$HOME/Library/Application Support/zen/NativeMessagingHosts"
mkdir -p "$MOZILLA_HOSTS" "$ZEN_HOSTS"

GENERATED_MANIFEST="$(python3 - "$TEMPLATE_PATH" "$LAUNCHER_PATH" <<'PY'
import json, sys
tmpl_path, launcher_path = sys.argv[1], sys.argv[2]
with open(tmpl_path, "r", encoding="utf-8") as f:
    data = json.load(f)
data["path"] = launcher_path
print(json.dumps(data, indent=2, ensure_ascii=False))
PY
)"

printf '%s\n' "$GENERATED_MANIFEST" > "$MOZILLA_HOSTS/ytm_downloader.json"
printf '%s\n' "$GENERATED_MANIFEST" > "$ZEN_HOSTS/ytm_downloader.json"
echo "    Installé dans :"
echo "      - $MOZILLA_HOSTS/ytm_downloader.json"
echo "      - $ZEN_HOSTS/ytm_downloader.json"

echo "==> Packaging de l'extension (dist/ytm-downloader.xpi)..."
mkdir -p "$DIST_DIR"
rm -f "$DIST_DIR/ytm-downloader.xpi"
(
  cd "$EXT_DIR"
  zip -r -q "$DIST_DIR/ytm-downloader.xpi" . -x "*.DS_Store" -x "__MACOSX/*"
)
echo "    Généré : $DIST_DIR/ytm-downloader.xpi"

echo "==> Test de connexion avec le host natif..."
python3 - "$LAUNCHER_PATH" <<'PY'
import json, struct, subprocess, sys
launcher = sys.argv[1]
msg = json.dumps({"action": "ping"}).encode("utf-8")
frame = struct.pack("@I", len(msg)) + msg
proc = subprocess.Popen(
    [launcher],
    stdin=subprocess.PIPE,
    stdout=subprocess.PIPE,
    stderr=subprocess.PIPE,
)
assert proc.stdin and proc.stdout
proc.stdin.write(frame)
proc.stdin.flush()
raw_len = proc.stdout.read(4)
if len(raw_len) != 4:
    proc.stdin.close()
    err = proc.stderr.read().decode("utf-8", errors="replace") if proc.stderr else ""
    print(f"ERREUR: réponse vide du host natif. stderr={err}", file=sys.stderr)
    sys.exit(1)
length = struct.unpack("@I", raw_len)[0]
resp = json.loads(proc.stdout.read(length).decode("utf-8"))
proc.stdin.close()
proc.wait(timeout=5)
print(f"    OK : yt-dlp={resp.get('ytdlp')} ffmpeg={resp.get('ffmpeg')} node={resp.get('node')} dest={resp.get('defaultDestination')}")
if not resp.get("ok"):
    sys.exit(1)
PY

echo "==> Redémarrage éventuel d'un ancien host natif actif..."
if pkill -f "$HOST_PY" 2>/dev/null; then
  echo "    Ancien host arrêté (Zen se reconnectera automatiquement en ~2,5 s)."
else
  echo "    Aucun ancien host actif."
fi

echo "==> Installation terminée !"
