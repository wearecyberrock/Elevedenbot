const fs = require('fs');
const path = require('path');

const VARIANTS_FILE = path.join(__dirname, 'knowledge', 'variants.json');
const ASSIGN_FILE = path.join(__dirname, 'variant_assignments.json');

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}

function writeJson(file, obj) {
  try { fs.writeFileSync(file, JSON.stringify(obj, null, 2)); } catch (e) { /* non-fatal */ }
}

function cohortFor(data, category, personaProfile = {}) {
  let cohort = personaProfile.budget_tier === 'high' ? 'high_budget' : 'low_budget';
  if (!data[category][cohort]) cohort = Object.keys(data[category])[0];
  return cohort;
}

// Epsilon-greedy pick. Returns { category, cohort, id, text } or null.
function pickVariant(category, personaProfile = {}) {
  const data = readJson(VARIANTS_FILE, null);
  if (!data || !data[category]) return null;
  const cohort = cohortFor(data, category, personaProfile);
  const c = data[category][cohort];
  if (!c || !c.variants || !c.variants.length) return null;
  const rate = v => (v.trials ? v.wins / v.trials : 0);
  const v = Math.random() < (c.explore_rate ?? 0.2)
    ? c.variants[Math.floor(Math.random() * c.variants.length)]
    : c.variants.reduce((best, cur) => (rate(cur) > rate(best) ? cur : best), c.variants[0]);
  return { category, cohort, id: v.id, text: v.text };
}

// Back-compat: text only
function getVariant(category, personaProfile) {
  const p = pickVariant(category, personaProfile);
  return p ? p.text : null;
}

// Sticky per-chat assignment so a win can be credited to the variant that chat actually saw.
// Counts one trial the first time a chat is assigned to a cohort.
function getAssignedVariant(chatId, category, personaProfile = {}) {
  if (!chatId) return getVariant(category, personaProfile);
  const data = readJson(VARIANTS_FILE, null);
  if (!data || !data[category]) return null;
  const cohort = cohortFor(data, category, personaProfile);
  const all = readJson(ASSIGN_FILE, {});
  const cur = all[chatId] && all[chatId][category];
  const variants = (data[category][cohort] && data[category][cohort].variants) || [];
  if (cur && cur.cohort === cohort) {
    const v = variants.find(x => x.id === cur.id);
    if (v) return v.text;
  }
  const pick = pickVariant(category, personaProfile);
  if (!pick) return null;
  all[chatId] = all[chatId] || {};
  all[chatId][category] = { cohort: pick.cohort, id: pick.id, at: Date.now() };
  writeJson(ASSIGN_FILE, all);
  updateVariantStats(category, pick.cohort, pick.id, { trial: true });
  return pick.text;
}

function updateVariantStats(categoryId, cohortId, variantId, { trial = false, win = false } = {}) {
  const data = readJson(VARIANTS_FILE, null);
  const v = data && data[categoryId] && data[categoryId][cohortId] && data[categoryId][cohortId].variants.find(x => x.id === variantId);
  if (!v) return false;
  if (trial) v.trials += 1;
  if (win) v.wins += 1;
  writeJson(VARIANTS_FILE, data);
  return true;
}

// Called when a chat is won (receipt confirmed). Credits every variant that chat saw, once.
function creditWin(chatId) {
  const all = readJson(ASSIGN_FILE, {});
  const chat = all[chatId];
  if (!chat) return [];
  const credited = [];
  for (const [category, a] of Object.entries(chat)) {
    if (a.won) continue;
    if (updateVariantStats(category, a.cohort, a.id, { win: true })) { a.won = true; credited.push(`${category}/${a.id}`); }
  }
  writeJson(ASSIGN_FILE, all);
  return credited;
}

function getVariantStats() { return readJson(VARIANTS_FILE, {}); }

module.exports = { getVariant, pickVariant, getAssignedVariant, updateVariantStats, creditWin, getVariantStats };
