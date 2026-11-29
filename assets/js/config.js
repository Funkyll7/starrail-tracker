/**
 * config.js — les quelques réglages qu'on a envie de changer sans lire le code.
 */

export const CONFIG = {
  /** Dépôt où le site enregistre le compte (même principe que Funkylldex). */
  github: {
    owner: "Funkyll7",
    repo: "starrail-tracker",
    branch: "main",
    path: "data/compte.json",
    /** Workflow d'import UID côté GitHub (secours si l'appel direct est bloqué). */
    workflowImport: "import-uid.yml",
    /** Attendre que l'utilisateur ait fini de taper avant de commiter. */
    delayMs: 4000,
    /** …mais jamais plus longtemps que ça après la première modification. */
    maxDelayMs: 20000,
  },

  storage: {
    token: "srt.github-token",
    compte: "srt.compte",
    sale: "srt.compte-sale",
    onglet: "srt.onglet",
  },

  uidParDefaut: "716650153",

  /**
   * API Mihomo : renvoie la VITRINE du profil (persos exposés en jeu), avec
   * reliques, sous-stats et nombre de rolls. `lang=fr` donne les noms français.
   */
  mihomo: (uid) => `https://api.mihomo.me/sr_info_parsed/${encodeURIComponent(uid)}?lang=fr`,

  /** Contenu du boss simulé (mécaniques + calage + runs réelles). */
  boss: "data/boss/as-4.7-noeud2.json",
};
