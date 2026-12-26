// Textes de la fenêtre, dans la langue du navigateur.
const api = globalThis.browser ?? globalThis.chrome;
document.documentElement.lang = api.i18n.getUILanguage();
for (const e of document.querySelectorAll("[data-m]")) e.textContent = api.i18n.getMessage(e.dataset.m);
