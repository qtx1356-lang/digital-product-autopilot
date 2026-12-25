const MIN_SHINGLES = 3;
const MIN_SHARED_SHINGLES = 6;
const NEAR_DUPLICATE_THRESHOLD = 0.78;

function normalizedWords(value) {
  return String(value || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/<[^>]*>/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/&(?:nbsp|amp|quot|#39);/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(word => word.length > 1)
    .slice(0, 500);
}

function shingles(words, width = 5) {
  const result = new Set();
  for (let i = 0; i <= words.length - width; i++) {
    result.add(words.slice(i, i + width).join(" "));
  }
  return result;
}

/**
 * Conservative lexical near-duplicate screening.
 * A match indicates likely copied/syndicated wording, not common subject matter.
 * Paraphrases and short excerpts intentionally remain unresolved.
 */
export function compareEvidenceText(left, right) {
  const leftShingles = shingles(normalizedWords(left));
  const rightShingles = shingles(normalizedWords(right));
  const unionSize = new Set([...leftShingles, ...rightShingles]).size;
  if (leftShingles.size < MIN_SHINGLES || rightShingles.size < MIN_SHINGLES) {
    return { isNearDuplicate: false, similarity: 0, sharedShingles: 0 };
  }
  let shared = 0;
  for (const item of leftShingles) if (rightShingles.has(item)) shared++;
  const similarity = unionSize ? shared / unionSize : 0;
  return {
    isNearDuplicate: shared >= MIN_SHARED_SHINGLES && similarity >= NEAR_DUPLICATE_THRESHOLD,
    similarity: Number(similarity.toFixed(3)),
    sharedShingles: shared
  };
}
