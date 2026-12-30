# Publication de l'extension (addons.mozilla.org)

Fichier à envoyer : `dist/layrical-extension-firefox.zip` (construit par `sh tools/extension.sh`, copié dans `assets/extension/`).
Contrôle : `npx addons-linter dist/layrical-extension-firefox.zip` (1.2.0 : 0 erreur, 0 avertissement ; essayée dans Firefox 162 et Chromium avec de faux serveurs. 1.3.0 et 1.3.1 : 0 erreur, 0 avertissement le 29/12/2026 ; ouverture du calculateur par la 1.3.1 essayée dans Chromium avec de faux serveurs, puis dans Firefox pour Android avec le vrai compte du joueur le 30/12/2026 : 5 Voies lues sur 5).
Règles : https://extensionworkshop.com/documentation/publish/add-on-policies/ (données déclarées dans `data_collection_permissions`, Firefox 140 / Android 142 au minimum).
Publiée le 29/12/2026 (1.2.0) : https://addons.mozilla.org/firefox/addon/layrical/ ; sur Firefox, le bouton du site ouvre cette page. Nouvelle version : la même fiche, « Envoyer une nouvelle version ».
Microsoft Edge (Partner Center), publiée le 29/12/2026 : https://microsoftedge.microsoft.com/addons/detail/ogogghbglpnohoogbmdgfpbikgekbcgf ; `dist/layrical-extension-chrome.zip`, mêmes textes. Une version encore en examen se remplace par « Cancel submission », puis nouveau paquet et « Publish » : l'examen repart de zéro (https://learn.microsoft.com/microsoft-edge/extensions/update/update-extension).

## Description
Layrical is a free fan-made website that tracks a Honkai: Star Rail account and simulates endgame teams. This extension links your HoYoLAB account to Layrical without copying cookies by hand.

What it does, only when you ask:
- When you tap "Link with the extension" on Layrical, it reads two HoYoLAB cookies (ltuid_v2 and ltoken_v2) from this browser and sends them over HTTPS to the Layrical server, with your game UID and your Layrical session. The server uses them to import your characters and endgame results.
- When you import your account on Layrical, it reads your Trailblazer and March 7th Paths (gear, traces, Eidolons) from the official HoYoLAB Leveling Calculator, using your open HoYoLAB session, and gives them to the page. If the calculator has not been opened in this browser yet, the extension opens it in a background tab for a few seconds, then closes that tab.
- When you paste your warp history link on Layrical, it reads your warp history from the official HoYoverse server and gives it to the page.

It does nothing until you ask, contains no ads or tracking, and only runs on the Layrical website. You can remove the link at any time on Layrical.

Unofficial project, not affiliated with HoYoverse.

## Privacy policy
This extension sends data only when the user taps "Link with the extension" on the Layrical website (https://funkyll7.github.io/starrail-tracker/).

Data sent: the HoYoLAB cookies ltuid_v2 and ltoken_v2, the Honkai: Star Rail UID, and the user's Layrical session token. They are sent over HTTPS to the Layrical server, hosted by Supabase.

Use: the server uses the cookies only to ask HoYoLAB for the user's own Star Rail data (characters, equipment, endgame results). The two cookies are stored encrypted (AES-GCM), linked to the user's Layrical account, together with the UID, the game server and the date. They are never shown to the web page, sold, or shared with anyone other than HoYoLAB itself.

Warp history: when the user pastes a warp history link, the extension requests it directly from HoYoverse and gives the result to the Layrical page. It is not sent to the Layrical server by the extension.

Leveling Calculator: when the user imports their account, the extension requests their Trailblazer and March 7th Paths directly from HoYoLAB with the browser's own session (opening the calculator page in a background tab for a few seconds if it has no session yet) and gives the result to the Layrical page. It is not sent to the Layrical server by the extension; the page saves the resulting character sheets in the user's Layrical account.

Storage in the extension: none. No analytics, no ads, no tracking.

Deletion: unlinking HoYoLAB on Layrical deletes the stored cookies and UID from the server.

## Notes for reviewers
No build step, no minified code, no third-party library: the package is the source code.
How to test: 1) open https://funkyll7.github.io/starrail-tracker/ and sign in (Google or Discord); 2) sign in at https://www.hoyolab.com in the same browser, with any HoYoLAB account that has a Honkai: Star Rail character; 3) open "Account", then "Link HoYoLAB", and click the link button in step 3; 4) click "Update my account": the Trailblazer and March 7th Paths are read from the HoYoLAB Leveling Calculator. If that calculator has no session in the browser yet, its official page opens in a background tab and is closed after 15 seconds at most.
Without a HoYoLAB session, the same button returns a clear message and sends nothing. I cannot share HoYoLAB credentials because they are my personal game account.
Permissions: "cookies" and hoyolab.com to read the two cookies on request and the Leveling Calculator during an import; the two hoyoverse.com / mihoyo.com hosts for the warp history; supabase.co for the Layrical server.
