// Persistence: one human-readable JSON file (data/pantry.json) plus uploaded
// photos in data/uploads/. Local-first, easy to back up, and easy for Claude
// Code agents to read. Writes are atomic (write temp file, then rename).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeCatalog } from './ingredients.mjs';
import { recipeNutrition, DEFAULT_TARGETS } from './nutrition.mjs';
import { SEED_RECIPES } from './seed-recipes.mjs';
import { isoDate } from './inventory.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = process.env.PANTRY_DATA_DIR ? path.resolve(process.env.PANTRY_DATA_DIR) : path.join(ROOT, 'data');
export const DB_FILE = path.join(DATA_DIR, 'pantry.json');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
export const SCHEMA_VERSION = 1;

export function defaultPreferences() {
  return {
    // From the onboarding questions (Dec 2026)
    diet: 'omnivore',
    weeklyBudget: 90,
    weeknightMaxMinutes: 45,
    weekendMaxMinutes: 120,
    weekdayBreakfastMaxMinutes: 10,
    batchCooking: true,
    batchDay: 6, // 0 = Monday … 6 = Sunday
    officeDays: [0, 1, 2, 3, 4],
    effort: 'balanced', // minimal | balanced | adventurous
    goal: 'gentle-weight-loss',
    targets: { ...DEFAULT_TARGETS },
    household: [
      { name: 'You', targets: null },
      { name: 'Partner', targets: null },
    ],
    dislikedIngredients: [],
    likedCuisines: [],
    favouriteRecipes: [],
    avoidRecipes: [],
    eatOutKcal: 750,
    notes: 'Omnivores in London. Healthy but genuinely delicious. Gentle weight loss, high protein & fibre. Weeknights 30–45 min; bigger batch cook on Sunday for office lunches.',
  };
}

export function withNutrition(recipe, catalog) {
  const { perServing, unknown } = recipeNutrition(recipe, catalog);
  return { ...recipe, nutrition: perServing, ...(unknown.length ? { nutritionUnknown: unknown } : { nutritionUnknown: undefined }) };
}

export function createDefaultDb() {
  const catalog = makeCatalog([]);
  return {
    version: SCHEMA_VERSION,
    createdAt: new Date().toISOString(),
    preferences: defaultPreferences(),
    inventory: [],
    recipes: SEED_RECIPES.map((r) => withNutrition(r, catalog)),
    customIngredients: [],
    plans: {},
    history: [],
    scans: [],
    shopping: { checked: {}, extras: [] },
    agentNotes: [],
  };
}

function ensureShape(db) {
  const d = createDefaultDb();
  for (const k of Object.keys(d)) if (db[k] == null) db[k] = d[k];
  db.preferences = { ...defaultPreferences(), ...db.preferences };
  db.preferences.targets = { ...DEFAULT_TARGETS, ...db.preferences.targets };
  db.shopping = { checked: {}, extras: [], ...db.shopping };
  return db;
}

export function loadDb() {
  if (!fs.existsSync(DB_FILE)) {
    const db = createDefaultDb();
    saveDb(db);
    return db;
  }
  return ensureShape(JSON.parse(fs.readFileSync(DB_FILE, 'utf8')));
}

export function saveDb(db) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  db.updatedAt = new Date().toISOString();
  const tmp = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

// Load → mutate → save. The callback may return a value.
export function update(fn) {
  const db = loadDb();
  const out = fn(db);
  saveDb(db);
  return out;
}

export const catalogFor = (db) => makeCatalog(db.customIngredients || []);
export const newId = (prefix) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const today = () => process.env.PANTRY_TODAY || isoDate();

export function backup() {
  if (!fs.existsSync(DB_FILE)) return null;
  const dir = path.join(DATA_DIR, 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `pantry-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.copyFileSync(DB_FILE, file);
  return file;
}
