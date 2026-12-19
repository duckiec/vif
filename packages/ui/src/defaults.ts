/**
 * French-first default labels for component microcopy.
 *
 * Every string is overridable through component props so STEP-004's i18n
 * provider can supply localized messages from `packages/i18n` without touching
 * component internals.
 */
export const defaultLabels = {
  close: "Fermer",
  loading: "Chargement…",
  clearSelection: "Tout désélectionner",
  showMore: "Afficher plus",
  tableOptions: "Options du tableau",
  columns: "Colonnes",
  density: "Densité",
  densityComfortable: "Confortable",
  densityCompact: "Compacte",
  selectAll: "Tout sélectionner",
  selectRow: "Sélectionner la ligne",
  emptyTable: "Aucune donnée à afficher.",
  moreToasts: (count: number) => `+${count}`,
  commandTitle: "Palette de commandes",
  commandDescription: "Rechercher et exécuter une commande.",
  commandPlaceholder: "Rechercher une commande…",
  commandEmpty: "Aucune commande trouvée.",
  commandUnavailable: "Indisponible",
  commandHint: "↑↓ naviguer · Entrée exécuter · Échap fermer",
  commandRecent: "Récent",
  commandResults: (count: number) => `${count} résultat${count > 1 ? "s" : ""}`,
  commandClose: "Échap",
  notifications: "Notifications",
  notificationClose: "Fermer la notification",
  moreNotifications: (count: number) => `${count} notifications supplémentaires`,
  selectPlaceholder: "Choisir…",
  searchPlaceholder: "Rechercher…",
  noResults: "Aucun résultat.",
  loadingOptions: "Recherche en cours…",
  selectedCount: (count: number) => `${count} sélectionnée${count > 1 ? "s" : ""}`,
  dialogDescriptionFallback: "Fenêtre de dialogue.",
} as const;
