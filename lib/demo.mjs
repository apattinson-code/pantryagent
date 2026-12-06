// A sample kitchen so you can try every workflow before entering your own food.
import { addDays } from './inventory.mjs';

export function demoInventory(today) {
  const d = (n) => addDays(today, n);
  const rows = [
    // fridge
    ['spinach', 200, 'g', 'fridge', -3, 1],
    ['greek-yoghurt', 450, 'g', 'fridge', -4, 6],
    ['chicken-thigh', 500, 'g', 'fridge', -1, 2],
    ['eggs', 5, 'piece', 'fridge', -6, 14],
    ['feta', 150, 'g', 'fridge', -5, 9],
    ['red-pepper', 2, 'piece', 'fridge', -4, 3],
    ['broccoli', 350, 'g', 'fridge', -3, 2],
    ['lemon', 2, 'piece', 'fridge', -7, 14],
    ['carrot', 600, 'g', 'fridge', -5, 16],
    ['cucumber', 1, 'piece', 'fridge', -3, 4],
    ['milk', 1500, 'ml', 'fridge', -2, 5],
    ['butter', 200, 'g', 'fridge', -20, 40],
    ['parmesan', 80, 'g', 'fridge', -10, 20],
    ['coriander', 20, 'g', 'fridge', -3, 1],
    ['miso', 150, 'g', 'fridge', -40, 140],
    ['harissa', 120, 'g', 'fridge', -14, 46],
    ['mushrooms', 200, 'g', 'fridge', -4, 0],
    ['ginger', 60, 'g', 'fridge', -6, 15],
    // freezer
    ['frozen-berries', 400, 'g', 'freezer', -30, 150],
    ['peas', 600, 'g', 'freezer', -40, 140],
    ['prawns', 250, 'g', 'freezer', -20, 70],
    ['edamame', 300, 'g', 'freezer', -25, 155],
    // cupboard
    ['onion', 3, 'piece', 'cupboard', -6, 24],
    ['red-onion', 2, 'piece', 'cupboard', -6, 24],
    ['garlic', 8, 'clove', 'cupboard', -10, 20],
    ['sweet-potato', 500, 'g', 'cupboard', -8, 13],
    ['rolled-oats', 700, 'g', 'cupboard', -30, 300],
    ['rice', 800, 'g', 'cupboard', -60, 600],
    ['pasta', 400, 'g', 'cupboard', -60, 600],
    ['red-lentils', 450, 'g', 'cupboard', -60, 300],
    ['chickpeas', 2, 'tin', 'cupboard', -60, 600],
    ['chopped-tomatoes', 3, 'tin', 'cupboard', -60, 600],
    ['black-beans', 1, 'tin', 'cupboard', -60, 600],
    ['coconut-milk', 1, 'tin', 'cupboard', -60, 600],
    ['tahini', 200, 'g', 'cupboard', -30, 150],
    ['peanut-butter', 250, 'g', 'cupboard', -30, 150],
    ['sourdough', 400, 'g', 'cupboard', -2, 2],
  ];
  return rows.map(([ingredientId, quantity, unit, location, bought, expires], i) => ({
    id: `inv_demo${i}`, ingredientId, quantity, unit, location,
    purchased: d(bought), expires: d(expires), note: '', source: 'demo',
  }));
}

export function demoHistory(today) {
  return [
    { id: 'h_demo1', recipeId: 'miso-salmon', date: addDays(today, -12), meal: 'dinner', servings: 2, rating: 5, comment: 'Glaze was brilliant' },
    { id: 'h_demo2', recipeId: 'tarka-dal', date: addDays(today, -9), meal: 'dinner', servings: 4, rating: 4, comment: '' },
    { id: 'h_demo3', recipeId: 'lamb-kofte', date: addDays(today, -5), meal: 'dinner', servings: 2, rating: 2, comment: 'A bit heavy for a weeknight' },
    { id: 'h_demo4', recipeId: 'bircher-oats', date: addDays(today, -2), meal: 'breakfast', servings: 2, rating: 4, comment: '' },
  ];
}
