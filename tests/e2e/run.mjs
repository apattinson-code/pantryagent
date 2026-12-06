// Browser walkthrough of the core workflows (needs Playwright + Chromium installed).
//   npm run test:e2e
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pantry-e2e-'));
process.env.PANTRY_DATA_DIR = DIR;
process.env.PANTRY_TODAY = '2026-12-07';
const { createServer } = await import('../../server.mjs');
let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch {
  console.log('Playwright is not installed — skipping browser tests (npm i -D playwright to enable).'); process.exit(0);
}

const server = createServer();
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const errors = [];
let failures = 0;
const step = async (name, fn) => {
  try { await fn(); console.log(`✓ ${name}`); } catch (e) { failures += 1; console.log(`✗ ${name}\n   ${e.message.split('\n')[0]}`); }
};
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
const state = async () => (await (await fetch(`${base}/api/state`)).json()).db;

for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
  const page = await browser.newPage({ viewport });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  const label = viewport.width < 600 ? 'mobile' : 'desktop';
  await page.goto(base);

  await step(`[${label}] load sample kitchen from the empty dashboard`, async () => {
    await fetch(`${base}/api/reset-inventory`, { method: 'POST' });
    await page.goto(`${base}/#/`); await page.reload();
    await page.click('#demo');
    await page.waitForSelector('.use-first li');
    expect((await state()).inventory.length === 37, 'demo inventory loaded');
  });

  await step(`[${label}] add an item by hand with auto use-by date`, async () => {
    await page.goto(`${base}/#/kitchen`);
    await page.click('#add');
    await page.fill('input[name=search]', 'halloumi');
    await page.click('[data-pick="halloumi"]');
    await page.fill('input[name=quantity]', '225');
    expect(await page.inputValue('input[name=expires]') === '2027-01-06', 'expiry pre-filled from shelf life');
    await page.click('.sheet button[type=submit]');
    await page.waitForSelector('.scrim', { state: 'detached' });
    expect((await state()).inventory.some((x) => x.ingredientId === 'halloumi'), 'saved');
  });

  await step(`[${label}] paste a receipt and confirm the uncertain lines`, async () => {
    await page.click('#receipt');
    await page.fill('#t', 'BANANAS LOOSE 0.89\nCHOPPED TOMATOES 400G 0.55\nMYSTERY SNACK 1.00');
    await page.click('.sheet #go');
    await page.waitForSelector('[data-review]');
    expect(await page.isDisabled('[data-save]'), 'save is blocked until flagged items are confirmed');
    await page.check('.review-row.flag [data-f=confirmed]');
    expect(!(await page.isDisabled('[data-save]')), 'save enabled after confirming');
    await page.click('[data-save]');
    await page.waitForSelector('[data-review]', { state: 'detached' });
    const db = await state();
    expect(db.inventory.some((x) => x.ingredientId === 'banana' && x.source === 'receipt-text'), 'banana saved');
    expect(!db.inventory.some((x) => /mystery/i.test(x.name)), 'unknown line not saved');
  });

  await step(`[${label}] plan a dinner from ranked suggestions`, async () => {
    await page.goto(`${base}/#/plan`);
    await page.click('#this');
    const slot = page.locator('[data-slot="2026-12-08|dinner"]:visible');
    await slot.click();
    await page.click('.sugg button >> nth=0');
    await page.click('#save');
    await page.waitForSelector('.scrim', { state: 'detached' });
    expect((await state()).plans['2026-12-07'].days[1].meals.dinner?.mode === 'cook', 'slot saved');
  });

  await step(`[${label}] mark an evening as eating out`, async () => {
    await page.locator('[data-slot="2026-12-11|dinner"]:visible').click();
    await page.click('[data-mode="eat-out"]');
    await page.fill('#note', 'Dishoom');
    await page.click('#save');
    await page.waitForSelector('.scrim', { state: 'detached' });
    expect((await state()).plans['2026-12-07'].days[4].meals.dinner.note === 'Dishoom', 'eat-out saved');
  });

  await step(`[${label}] auto-fill the rest of the week`, async () => {
    await page.click('#auto');
    await page.waitForFunction(() => document.querySelectorAll('.slot.empty').length === 0);
    const w = (await state()).plans['2026-12-07'];
    expect(w.days[4].meals.dinner.note === 'Dishoom', 'existing slot kept');
  });

  await step(`[${label}] shopping list: tick and put away`, async () => {
    await page.goto(`${base}/#/shop`);
    await page.waitForSelector('.shop-item');
    const n = (await state()).inventory.length;
    await page.locator('.shop-item input').first().check();
    await page.waitForFunction(() => !document.querySelector('#putaway').disabled);
    await page.click('#putaway');
    await page.waitForFunction((count) => fetch('/api/state').then((r) => r.json()).then((d) => d.db.inventory.length > count), n);
  });

  await step(`[${label}] cooking mode → I've cooked this → deduct, store leftovers, rate`, async () => {
    const before = (await state()).inventory.filter((x) => x.ingredientId === 'red-lentils').reduce((a, x) => a + x.quantity, 0);
    await page.goto(`${base}/#/cook/tarka-dal?servings=4&date=2026-12-07&meal=dinner`);
    await page.waitForSelector('.cook-step');
    expect(await page.locator('[data-timer]').count() > 0, 'timer offered for a timed step');
    await page.click('#done');
    await page.click('.sheet #go');
    await page.waitForSelector('[data-star="5"]');
    await page.click('[data-star="5"]');
    await page.fill('#cm', 'Lovely');
    await page.click('#rate');
    await page.waitForSelector('.scrim', { state: 'detached' });
    const db = await state();
    const after = db.inventory.filter((x) => x.ingredientId === 'red-lentils').reduce((a, x) => a + x.quantity, 0);
    expect(after === before - 250, `lentils deducted (${before} → ${after})`);
    expect(db.inventory.some((x) => x.kind === 'leftover'), 'leftovers stored');
    expect(db.history.at(-1).rating === 5 && db.history.at(-1).comment === 'Lovely', 'rating saved');
    expect(db.plans['2026-12-07'].days[0].meals.dinner?.cooked === true, 'planned slot marked as cooked');
  });

  await step(`[${label}] preferences: add a disliked ingredient`, async () => {
    await page.goto(`${base}/#/taste`);
    await page.fill('#dis', 'aubergine');
    await page.click('[data-dis="aubergine"]');
    await page.waitForSelector('[data-undislike="aubergine"]');
    expect((await state()).preferences.dislikedIngredients.includes('aubergine'), 'saved');
    await page.click('[data-undislike="aubergine"]');
    await page.waitForSelector('[data-undislike="aubergine"]', { state: 'detached' });
  });

  await step(`[${label}] every page renders`, async () => {
    for (const r of ['#/', '#/kitchen', '#/plan', '#/shop', '#/recipes', '#/recipe/miso-salmon', '#/nutrition', '#/taste']) {
      await page.goto(`${base}/${r}`);
      await page.waitForSelector('main h1');
    }
  });
  await page.close();
}

await browser.close();
server.close();
fs.rmSync(DIR, { recursive: true, force: true });
if (errors.length) { console.log(`✗ ${errors.length} browser errors:\n  ${errors.join('\n  ')}`); failures += 1; }
console.log(failures ? `\n${failures} failed` : '\nAll browser workflows passed');
process.exit(failures ? 1 : 0);
