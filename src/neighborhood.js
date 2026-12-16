const {
  GENERAL_GROUPS,
  SPECIFIC_GROUPS,
  NEIGHBORHOOD_CLASSES,
} = require("./config");

function normalizeText(value) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchesKeyword(normalizedNeighborhood, normalizedKeyword) {
  if (!normalizedKeyword) return false;
  if (normalizedNeighborhood === normalizedKeyword) return true;
  const pattern = new RegExp(
    `(?:^|[^a-z0-9])${escapeRegex(normalizedKeyword)}(?:$|[^a-z0-9])`,
  );
  return pattern.test(normalizedNeighborhood);
}

// Ordena palavras-chave por tamanho decrescente para que termos mais específicos
// (ex: "barra da tijuca", "barra olimpica") tenham prioridade sobre termos
// mais curtos (ex: "barra", "tijuca").
const SORTED_CLASS_KEYWORDS = Object.entries(NEIGHBORHOOD_CLASSES)
  .filter(([cls]) => cls !== "RECREIO_BARRA")
  .flatMap(([cls, keywords]) =>
    keywords.map((keyword) => ({ cls, keyNorm: normalizeText(keyword) })),
  )
  .filter((entry) => entry.keyNorm.length > 0)
  .sort((a, b) => b.keyNorm.length - a.keyNorm.length);

function extractNeighborhood(text) {
  if (!text || typeof text !== "string") return null;
  const match = text.match(/_([^_]+)_/);
  return match ? match[1].trim().toLowerCase() : null;
}

function classifyNeighborhood(neighborhood) {
  if (!neighborhood || typeof neighborhood !== "string") return "GENERAL";
  const normalized = normalizeText(neighborhood);
  if (!normalized) return "GENERAL";

  for (const { cls, keyNorm } of SORTED_CLASS_KEYWORDS) {
    if (matchesKeyword(normalized, keyNorm)) {
      return cls;
    }
  }
  return "GENERAL";
}

/**
 * Resolves eligible general group IDs for an announcement class.
 * Entries in GENERAL_GROUPS can be plain string IDs or objects with
 * { id, excludeClasses } to omit specific classes (e.g. ZONA_SUL).
 */
function resolveGeneralGroups(announcementClass) {
  return GENERAL_GROUPS.filter((entry) => {
    if (typeof entry === "string") return true;
    if (!entry || typeof entry.id !== "string") return false;
    const excluded = Array.isArray(entry.excludeClasses)
      ? entry.excludeClasses
      : [];
    return !excluded.includes(announcementClass);
  }).map((entry) => (typeof entry === "string" ? entry : entry.id));
}

function resolveGroups(announcementClass) {
  const general = resolveGeneralGroups(announcementClass);

  const eligible = SPECIFIC_GROUPS.filter((g) => {
    if (announcementClass === "GENERAL") return false;
    if (g.class === announcementClass) return true;
    if (
      g.class === "RECREIO_BARRA" &&
      (announcementClass === "BARRA" || announcementClass === "RECREIO")
    )
      return true;
    return false;
  }).map((g) => g.id);

  // Deduplica usando Set
  return [...new Set([...general, ...eligible])];
}

module.exports = { extractNeighborhood, classifyNeighborhood, resolveGroups };
