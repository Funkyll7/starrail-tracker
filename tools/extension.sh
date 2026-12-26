#!/bin/sh
# Paquets de l'extension Layrical : dist/layrical-extension-chrome.zip (Chrome, Opera, Edge, Brave)
# et dist/layrical-extension-firefox.zip (Firefox, Firefox Android).
set -e
cd "$(dirname "$0")/.."
rm -rf dist/ext && mkdir -p dist/ext/chrome dist/ext/firefox
for d in chrome firefox; do cp extension/fond.js extension/pont.js extension/popup.html extension/popup.js dist/ext/$d/; cp -r extension/icones extension/_locales dist/ext/$d/; done
cp extension/manifest.json dist/ext/chrome/manifest.json
cp extension/manifest.firefox.json dist/ext/firefox/manifest.json
(cd dist/ext/chrome && zip -qr ../../layrical-extension-chrome.zip .)
(cd dist/ext/firefox && zip -qr ../../layrical-extension-firefox.zip .)
ls -l dist/*.zip
# Copies téléchargeables depuis le site (Réglages → Compte HoYoLAB).
mkdir -p assets/extension && cp dist/layrical-extension-chrome.zip dist/layrical-extension-firefox.zip assets/extension/
