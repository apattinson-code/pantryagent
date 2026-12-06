// Ingredient catalogue: the single source of truth for categories, default
// storage, shelf life, nutrition (per 100 g, UK label style — carbs exclude
// fibre) and rough London supermarket pack prices (Dec 2026, estimates only).
//
// Row format:
// [id, name, category, location, shelfDays, base, pieceG,
//  kcal, protein, carbs, fat, fibre, sugar, salt,
//  pack ("400g" | "6pc" | "1000ml" | "10pc|bulb"), packPrice £,
//  aliases (comma separated), extra units {unit: grams}, flags]
//
// base     = the unit we count stock in: g, ml, or a count unit (piece, tin, clove…)
// pieceG   = grams of one count unit (piece/tin/clove) — used for conversions
// flags    = "staple" (assumed in the cupboard; shown as "check you have")

export const CATEGORIES = [
  'Fruit & Veg', 'Meat & Fish', 'Dairy & Eggs', 'Chilled', 'Bakery',
  'Grains, Pasta & Pulses', 'Tins & Jars', 'Oils, Sauces & Condiments',
  'Herbs & Spices', 'Nuts, Seeds & Cereals', 'Frozen', 'Other',
];
const C = {
  FV: 'Fruit & Veg', MF: 'Meat & Fish', DE: 'Dairy & Eggs', CH: 'Chilled', BK: 'Bakery',
  GP: 'Grains, Pasta & Pulses', TJ: 'Tins & Jars', OC: 'Oils, Sauces & Condiments',
  HS: 'Herbs & Spices', NS: 'Nuts, Seeds & Cereals', FR: 'Frozen', OT: 'Other',
};
const F = 'fridge', Z = 'freezer', P = 'cupboard';
const HERB_UNITS = { bunch: 30, handful: 10, sprig: 1 };
const SPICE = [300, 12, 40, 12, 30, 3, 0.1];

/* eslint-disable max-len */
const ROWS = [
  // ── Fruit & veg ─────────────────────────────────────────────
  ['apple', 'Apples', 'FV', F, 21, 'piece', 180, 52, 0.3, 12, 0.2, 2.4, 10, 0, '6pc', 2.0, 'apple,braeburn,pink lady,gala,granny smith,jazz'],
  ['banana', 'Bananas', 'FV', P, 5, 'piece', 120, 89, 1.1, 20, 0.3, 2.6, 12, 0, '5pc', 0.95, 'banana,bananas loose'],
  ['pear', 'Pears', 'FV', F, 10, 'piece', 170, 57, 0.4, 12, 0.1, 3.1, 10, 0, '4pc', 1.7, 'pear,conference pear,conference'],
  ['orange', 'Oranges', 'FV', F, 14, 'piece', 160, 47, 0.9, 9, 0.1, 2.4, 9, 0, '4pc', 1.5, 'orange,easy peeler,satsuma,clementine'],
  ['blueberries', 'Blueberries', 'FV', F, 6, 'g', null, 57, 0.7, 12, 0.3, 2.4, 10, 0, '150g', 2.0, 'blueberry,blueberries'],
  ['lemon', 'Lemons', 'FV', F, 21, 'piece', 100, 29, 1.1, 6, 0.3, 2.8, 2.5, 0, '4pc', 1.25, 'lemon,unwaxed lemon,unwaxed lemons'],
  ['lime', 'Limes', 'FV', F, 21, 'piece', 65, 30, 0.7, 8, 0.2, 2.8, 1.7, 0, '4pc', 1.25, 'lime'],
  ['avocado', 'Avocados', 'FV', P, 4, 'piece', 150, 160, 2, 2, 14.7, 6.7, 0.7, 0, '2pc', 1.6, 'avocado,ripe avocado,hass avocado'],
  ['spinach', 'Spinach', 'FV', F, 4, 'g', null, 23, 2.9, 1.4, 0.4, 2.2, 0.4, 0.2, '250g', 1.35, 'spinach,baby spinach,leaf spinach'],
  ['kale', 'Kale / cavolo nero', 'FV', F, 5, 'g', null, 40, 3.3, 4.4, 0.9, 3.6, 2.3, 0.1, '200g', 1.25, 'kale,cavolo nero,black kale,curly kale,greens'],
  ['broccoli', 'Broccoli', 'FV', F, 6, 'g', 350, 34, 2.8, 4.4, 0.4, 2.6, 1.7, 0, '350g', 0.75, 'broccoli,tenderstem,tenderstem broccoli,broccolini', { head: 350 }],
  ['carrot', 'Carrots', 'FV', F, 21, 'g', 80, 41, 0.9, 7.2, 0.2, 2.8, 4.7, 0.1, '1000g', 0.6, 'carrot,carrots loose,chantenay'],
  ['onion', 'Onions', 'FV', P, 30, 'piece', 150, 40, 1.1, 7.6, 0.1, 1.7, 4.2, 0, '3pc', 0.9, 'onion,brown onion,brown onions,white onion,yellow onion'],
  ['red-onion', 'Red onions', 'FV', P, 30, 'piece', 150, 40, 1.1, 7.6, 0.1, 1.7, 4.2, 0, '3pc', 1.0, 'red onion,red onions,shallot,shallots'],
  ['garlic', 'Garlic', 'FV', P, 30, 'clove', 5, 149, 6.4, 31, 0.5, 2.1, 1, 0, '10pc|bulb', 0.45, 'garlic,garlic bulb,garlic clove', { bulb: 50, head: 50 }],
  ['ginger', 'Fresh ginger', 'FV', F, 21, 'g', 15, 80, 1.8, 16, 0.8, 2, 1.7, 0, '100g', 0.65, 'ginger,root ginger,fresh ginger', { thumb: 15 }],
  ['chilli', 'Red chillies', 'FV', F, 10, 'piece', 15, 40, 1.9, 7.5, 0.4, 1.5, 5, 0, '4pc', 0.7, 'chilli,red chilli,chillies,green chilli,bird eye chilli'],
  ['leek', 'Leeks', 'FV', F, 10, 'piece', 200, 61, 1.5, 12, 0.3, 1.8, 3.9, 0, '3pc', 1.15, 'leek'],
  ['mushrooms', 'Chestnut mushrooms', 'FV', F, 5, 'g', 20, 22, 3.1, 2.3, 0.3, 1, 2, 0, '250g', 1.0, 'mushroom,mushrooms,chestnut mushrooms,closed cup mushrooms,button mushrooms'],
  ['courgette', 'Courgettes', 'FV', F, 7, 'piece', 250, 17, 1.2, 2.1, 0.3, 1, 2.5, 0, '3pc', 1.3, 'courgette,zucchini'],
  ['aubergine', 'Aubergines', 'FV', F, 7, 'piece', 300, 25, 1, 3, 0.2, 3, 3.5, 0, '1pc', 0.8, 'aubergine,eggplant'],
  ['red-pepper', 'Red peppers', 'FV', F, 10, 'piece', 160, 31, 1, 3.9, 0.3, 2.1, 4.2, 0, '3pc', 1.6, 'pepper,peppers,red pepper,bell pepper,mixed peppers,sweet pepper'],
  ['cucumber', 'Cucumber', 'FV', F, 7, 'piece', 350, 15, 0.7, 3.1, 0.1, 0.5, 1.7, 0, '1pc', 0.75, 'cucumber'],
  ['cherry-tomatoes', 'Cherry tomatoes', 'FV', F, 7, 'g', 15, 18, 0.9, 2.7, 0.2, 1.2, 2.6, 0, '250g', 1.0, 'cherry tomatoes,baby plum tomatoes,plum tomatoes fresh,tomatoes on the vine'],
  ['tomato', 'Tomatoes', 'FV', F, 7, 'piece', 100, 18, 0.9, 2.7, 0.2, 1.2, 2.6, 0, '6pc', 1.0, 'tomato,salad tomatoes,vine tomatoes'],
  ['little-gem', 'Little gem lettuce', 'FV', F, 7, 'piece', 90, 15, 1.4, 1.6, 0.2, 1.3, 1.2, 0, '2pc', 0.85, 'little gem,lettuce,romaine,cos lettuce,salad leaves'],
  ['pak-choi', 'Pak choi', 'FV', F, 5, 'piece', 120, 13, 1.5, 1.2, 0.2, 1, 1.2, 0.2, '2pc', 1.1, 'pak choi,bok choy,pak choy'],
  ['spring-onion', 'Spring onions', 'FV', F, 7, 'piece', 15, 32, 1.8, 4.4, 0.2, 2.6, 2.3, 0, '8pc', 0.6, 'spring onion,spring onions,salad onions,scallions'],
  ['sweet-potato', 'Sweet potatoes', 'FV', P, 21, 'g', 250, 86, 1.6, 17, 0.1, 3, 4.2, 0.1, '1000g', 1.15, 'sweet potato,sweet potatoes'],
  ['potato', 'Potatoes', 'FV', P, 21, 'g', 200, 77, 2, 15, 0.1, 2.2, 0.8, 0, '2000g', 1.45, 'potato,potatoes,maris piper,baby potatoes,new potatoes,charlotte potatoes,king edward'],
  ['celery', 'Celery', 'FV', F, 14, 'g', 40, 16, 0.7, 1.4, 0.2, 1.6, 1.3, 0.2, '400g', 0.7, 'celery,celery sticks', { stick: 40 }],
  ['coriander', 'Coriander', 'FV', F, 5, 'g', null, 23, 2.1, 0.9, 0.5, 2.8, 0.9, 0, '30g', 0.7, 'coriander,fresh coriander,cilantro', HERB_UNITS],
  ['parsley', 'Flat-leaf parsley', 'FV', F, 6, 'g', null, 36, 3, 2.7, 0.8, 3.3, 0.9, 0.1, '30g', 0.7, 'parsley,flat leaf parsley,fresh parsley', HERB_UNITS],
  ['dill', 'Dill', 'FV', F, 5, 'g', null, 43, 3.5, 4.9, 1.1, 2.1, 0, 0.1, '20g', 0.75, 'dill,fresh dill', HERB_UNITS],
  ['mint', 'Mint', 'FV', F, 6, 'g', null, 70, 3.8, 7, 0.9, 8, 0, 0, '30g', 0.75, 'mint,fresh mint', HERB_UNITS],
  ['basil', 'Basil', 'FV', F, 5, 'g', null, 23, 3.2, 1.1, 0.6, 1.6, 0.3, 0, '30g', 0.8, 'basil,fresh basil', HERB_UNITS],
  ['thyme', 'Thyme', 'FV', F, 10, 'g', null, 101, 5.6, 10, 1.7, 14, 0, 0, '20g', 0.8, 'thyme,fresh thyme', HERB_UNITS],
  ['rosemary', 'Rosemary', 'FV', F, 14, 'g', null, 131, 3.3, 7, 5.9, 14, 0, 0, '20g', 0.8, 'rosemary,fresh rosemary', HERB_UNITS],

  // ── Meat & fish ─────────────────────────────────────────────
  ['chicken-thigh', 'Chicken thigh fillets', 'MF', F, 3, 'g', 110, 121, 19.7, 0, 4.7, 0, 0, 0.2, '500g', 3.75, 'chicken thigh,chicken thighs,thigh fillets,boneless chicken thighs,chicken thigh fillets'],
  ['chicken-breast', 'Chicken breast', 'MF', F, 3, 'g', 160, 106, 24, 0, 1.1, 0, 0, 0.1, '600g', 5.25, 'chicken breast,chicken breasts,chicken breast fillets,chicken fillets'],
  ['chicken-whole', 'Whole chicken', 'MF', F, 3, 'piece', 1500, 150, 16, 0, 9.3, 0, 0, 0.2, '1pc', 5.5, 'whole chicken,roast chicken,chicken whole,free range chicken'],
  ['beef-mince', 'Lean beef mince (5%)', 'MF', F, 2, 'g', null, 124, 21, 0, 5, 0, 0, 0.15, '500g', 4.0, 'beef mince,lean mince,minced beef,mince'],
  ['beef-steak', 'Beef steak (rump/sirloin)', 'MF', F, 3, 'g', 200, 125, 22, 0, 4, 0, 0, 0.15, '400g', 5.5, 'steak,rump steak,sirloin,frying steak,beef strips,stir fry beef'],
  ['pork-mince', 'Pork mince', 'MF', F, 2, 'g', null, 164, 19.5, 0, 9.5, 0, 0, 0.15, '500g', 3.25, 'pork mince,minced pork'],
  ['lamb-mince', 'Lamb mince', 'MF', F, 2, 'g', null, 199, 19, 0, 13.5, 0, 0, 0.2, '500g', 4.5, 'lamb mince,minced lamb'],
  ['sausages', 'Pork sausages', 'MF', F, 5, 'piece', 67, 215, 14, 8, 14, 1, 1, 1.5, '6pc', 2.75, 'sausage,sausages,pork sausages,cumberland sausages,toulouse'],
  ['bacon', 'Smoked back bacon', 'MF', F, 7, 'g', 30, 200, 17, 0.5, 14.5, 0, 0.5, 2.8, '300g', 2.75, 'bacon,back bacon,smoked bacon,rashers,streaky bacon,pancetta,lardons', { rasher: 30 }],
  ['chorizo', 'Cooking chorizo', 'MF', F, 21, 'g', null, 455, 24, 2, 38, 0, 1, 2.6, '225g', 2.5, 'chorizo,cooking chorizo'],
  ['salmon', 'Salmon fillets', 'MF', F, 2, 'piece', 120, 190, 20, 0, 12, 0, 0, 0.1, '2pc', 3.85, 'salmon,salmon fillet,salmon fillets,salmon fillets skin on', { fillet: 120 }],
  ['cod', 'Cod fillets', 'MF', F, 2, 'piece', 140, 82, 18, 0, 0.7, 0, 0, 0.2, '2pc', 4.25, 'cod,cod fillet,cod loin,white fish,haddock,hake,pollock,basa', { fillet: 140 }],
  ['smoked-salmon', 'Smoked salmon', 'MF', F, 7, 'g', null, 184, 22, 0, 10, 0, 0, 3.0, '100g', 3.0, 'smoked salmon,scottish smoked salmon,salmon slices'],
  ['prawns', 'Raw king prawns', 'FR', Z, 90, 'g', null, 70, 17, 0, 0.6, 0, 0, 0.6, '250g', 4.25, 'prawns,king prawns,raw king prawns,shrimp,tiger prawns'],

  // ── Dairy & eggs ────────────────────────────────────────────
  ['eggs', 'Free-range eggs', 'DE', F, 21, 'piece', 58, 143, 12.6, 0.7, 9.5, 0, 0.4, 0.36, '6pc', 2.0, 'egg,eggs,free range eggs,large eggs,medium eggs', { egg: 58 }],
  ['greek-yoghurt', 'Greek-style yoghurt', 'DE', F, 10, 'g', null, 73, 9.6, 3.9, 2, 0, 3.9, 0.1, '500g', 1.75, 'greek yoghurt,greek yogurt,yoghurt,yogurt,natural yoghurt,skyr,fat free yoghurt,greek style'],
  ['milk', 'Semi-skimmed milk', 'DE', F, 7, 'ml', null, 47, 3.6, 4.8, 1.7, 0, 4.8, 0.1, '2272ml', 1.55, 'milk,semi skimmed milk,semi-skimmed,skimmed milk,whole milk,4 pints', { pint: 568 }],
  ['butter', 'Butter', 'DE', F, 60, 'g', null, 737, 0.6, 0.6, 82, 0, 0.6, 1.5, '250g', 2.4, 'butter,salted butter,unsalted butter'],
  ['feta', 'Feta', 'DE', F, 14, 'g', null, 250, 15, 1.5, 20, 0, 1.5, 2.5, '200g', 1.85, 'feta,greek salad cheese,salad cheese'],
  ['parmesan', 'Parmesan', 'DE', F, 30, 'g', null, 392, 36, 0, 29, 0, 0, 1.6, '150g', 3.0, 'parmesan,parmigiano,parmigiano reggiano,grana padano,hard cheese'],
  ['cheddar', 'Mature cheddar', 'DE', F, 30, 'g', null, 416, 25, 0.1, 34.9, 0, 0.1, 1.7, '400g', 3.8, 'cheddar,mature cheddar,cheese'],
  ['halloumi', 'Halloumi', 'DE', F, 30, 'g', null, 316, 21.4, 1.6, 25, 0, 1.6, 2.7, '225g', 2.5, 'halloumi'],
  ['cottage-cheese', 'Cottage cheese', 'DE', F, 7, 'g', null, 93, 10, 3.6, 4.3, 0, 3.6, 0.6, '300g', 1.25, 'cottage cheese'],

  // ── Chilled ─────────────────────────────────────────────────
  ['gnocchi', 'Fresh gnocchi', 'CH', F, 30, 'g', null, 150, 3.5, 32, 0.3, 1.5, 0.5, 1, '500g', 1.25, 'gnocchi,potato gnocchi'],
  ['miso', 'White miso paste', 'CH', F, 180, 'g', null, 198, 12, 26, 6, 5, 6, 10.7, '200g', 2.75, 'miso,white miso,miso paste,shiro miso'],
  ['puy-lentils', 'Cooked puy lentils (pouch)', 'GP', P, 365, 'g', 250, 120, 8.5, 15, 0.8, 5, 0.5, 0.3, '250g', 1.2, 'puy lentils,green lentils,cooked lentils,lentil pouch,ready to eat lentils', { pouch: 250 }],

  // ── Bakery ──────────────────────────────────────────────────
  ['sourdough', 'Sourdough loaf', 'BK', P, 4, 'g', 50, 233, 8.3, 46, 1.4, 2.7, 2, 1.1, '800g', 2.3, 'sourdough,sourdough bread,bloomer,crusty loaf', { slice: 50, loaf: 800 }],
  ['rye-bread', 'Dark rye bread', 'BK', P, 10, 'g', 45, 200, 6, 38, 1.5, 7, 3, 1.1, '500g', 1.6, 'rye bread,rye,pumpernickel,seeded rye', { slice: 45 }],
  ['wholemeal-bread', 'Wholemeal bread', 'BK', P, 5, 'g', 40, 217, 10, 37, 2.5, 7, 3, 0.9, '800g', 1.4, 'bread,wholemeal bread,sliced bread,wholemeal loaf,brown bread', { slice: 40, loaf: 800 }],
  ['pitta', 'Wholemeal pittas', 'BK', P, 5, 'piece', 60, 255, 9, 46, 2, 6, 3, 0.9, '6pc', 0.85, 'pitta,pitta bread,flatbread,flatbreads,wrap,wraps,tortilla'],

  // ── Grains, pasta & pulses ──────────────────────────────────
  ['rolled-oats', 'Rolled oats', 'NS', P, 365, 'g', null, 375, 11, 60, 8, 9, 1, 0, '1000g', 1.2, 'oats,porridge oats,rolled oats,jumbo oats'],
  ['granola', 'Granola', 'NS', P, 120, 'g', null, 450, 10, 62, 17, 6, 18, 0.1, '500g', 2.5, 'granola,muesli'],
  ['rice', 'Basmati / jasmine rice', 'GP', P, 730, 'g', null, 352, 8, 77, 1, 1, 0.1, 0, '1000g', 2.2, 'rice,basmati,basmati rice,jasmine rice,white rice,long grain rice,sushi rice'],
  ['brown-rice', 'Brown rice', 'GP', P, 365, 'g', null, 357, 7.5, 72, 2.7, 3.5, 0.8, 0, '1000g', 1.8, 'brown rice,wholegrain rice'],
  ['pasta', 'Pasta (linguine, rigatoni…)', 'GP', P, 730, 'g', null, 356, 12, 70, 1.5, 3, 3, 0, '500g', 0.75, 'pasta,spaghetti,linguine,penne,rigatoni,pappardelle,fusilli,tagliatelle,conchiglie'],
  ['wholewheat-pasta', 'Wholewheat pasta', 'GP', P, 730, 'g', null, 340, 13, 62, 2.5, 9, 3, 0, '500g', 0.8, 'wholewheat pasta,whole wheat pasta,wholewheat spaghetti,wholewheat penne'],
  ['orzo', 'Orzo', 'GP', P, 730, 'g', null, 355, 12.5, 70, 1.5, 3, 3, 0, '500g', 1.1, 'orzo'],
  ['soba', 'Soba noodles', 'GP', P, 365, 'g', null, 336, 14, 66, 1.5, 3, 3, 1.8, '300g', 1.85, 'soba,soba noodles,buckwheat noodles,noodles,egg noodles,udon'],
  ['red-lentils', 'Red lentils', 'GP', P, 365, 'g', null, 318, 24, 48, 1.3, 11, 2, 0, '500g', 1.1, 'red lentils,split red lentils,lentils'],
  ['chickpeas', 'Chickpeas (tin)', 'TJ', P, 730, 'tin', 240, 120, 7.2, 15, 2.6, 5, 0.5, 0.4, '1pc', 0.6, 'chickpeas,chick peas,garbanzo'],
  ['butter-beans', 'Butter beans (tin)', 'TJ', P, 730, 'tin', 240, 103, 7, 13, 0.5, 5, 0.6, 0.3, '1pc', 0.65, 'butter beans,lima beans'],
  ['cannellini-beans', 'Cannellini beans (tin)', 'TJ', P, 730, 'tin', 240, 110, 7.7, 15, 0.5, 6, 0.5, 0.3, '1pc', 0.65, 'cannellini,cannellini beans,white beans,haricot beans'],
  ['black-beans', 'Black beans (tin)', 'TJ', P, 730, 'tin', 240, 115, 7.5, 16, 0.5, 7, 0.3, 0.3, '1pc', 0.75, 'black beans,black turtle beans,kidney beans,red kidney beans'],
  ['chopped-tomatoes', 'Chopped tomatoes (tin)', 'TJ', P, 730, 'tin', 400, 22, 1.2, 3.5, 0.2, 1, 3, 0.1, '1pc', 0.55, 'chopped tomatoes,tinned tomatoes,plum tomatoes,canned tomatoes'],
  ['passata', 'Passata', 'TJ', P, 365, 'g', null, 28, 1.4, 5, 0.2, 1, 4, 0.1, '500g', 0.7, 'passata,sieved tomatoes'],
  ['tomato-puree', 'Tomato purée', 'TJ', P, 365, 'g', null, 98, 4.5, 13, 0.2, 3.6, 12, 0.2, '200g', 0.6, 'tomato puree,tomato purée,tomato paste'],
  ['coconut-milk', 'Light coconut milk (tin)', 'TJ', P, 730, 'tin', 400, 70, 0.7, 1.6, 7, 0.3, 1.4, 0.05, '1pc', 1.2, 'coconut milk,light coconut milk,reduced fat coconut milk'],
  ['tuna', 'Tuna in spring water (tin)', 'TJ', P, 730, 'tin', 112, 109, 25, 0, 1, 0, 0, 0.3, '1pc', 1.1, 'tuna,tinned tuna,tuna chunks,tuna steak in spring water'],
  ['roasted-peppers', 'Roasted red peppers (jar)', 'TJ', P, 365, 'g', null, 35, 1, 5, 0.4, 1.6, 4.5, 0.8, '220g', 1.5, 'roasted peppers,roasted red peppers,piquillo peppers,flame roasted peppers'],
  ['harissa', 'Rose harissa', 'TJ', F, 60, 'g', null, 130, 2, 10, 9, 3, 7, 2.5, '190g', 2.3, 'harissa,rose harissa,harissa paste'],
  ['gochujang', 'Gochujang', 'TJ', F, 180, 'g', null, 196, 4, 40, 2, 2, 20, 5, '200g', 2.8, 'gochujang,korean chilli paste'],
  ['peanut-butter', 'Peanut butter', 'TJ', P, 180, 'g', null, 597, 25, 13, 50, 6, 4, 0.05, '340g', 2.0, 'peanut butter,smooth peanut butter,crunchy peanut butter'],
  ['tahini', 'Tahini', 'TJ', P, 180, 'g', null, 600, 19, 9, 54, 9, 0.5, 0, '300g', 3.0, 'tahini,tahina'],
  ['honey', 'Honey', 'OC', P, 730, 'g', null, 329, 0.3, 81, 0, 0, 81, 0, '340g', 1.8, 'honey,runny honey,maple syrup', null, 'staple'],

  // ── Oils, sauces & condiments (staples) ─────────────────────
  ['olive-oil', 'Olive oil', 'OC', P, 540, 'ml', null, 824, 0, 0, 91.6, 0, 0, 0, '500ml', 4.5, 'olive oil,extra virgin olive oil,evoo', null, 'staple'],
  ['vegetable-oil', 'Rapeseed / vegetable oil', 'OC', P, 540, 'ml', null, 824, 0, 0, 91.6, 0, 0, 0, '1000ml', 2.2, 'vegetable oil,rapeseed oil,sunflower oil,groundnut oil,neutral oil', null, 'staple'],
  ['sesame-oil', 'Toasted sesame oil', 'OC', P, 365, 'ml', null, 824, 0, 0, 91.6, 0, 0, 0, '150ml', 2.0, 'sesame oil,toasted sesame oil', null, 'staple'],
  ['soy-sauce', 'Soy sauce', 'OC', P, 730, 'ml', null, 53, 8, 5, 0, 0.8, 1, 14.5, '150ml', 1.2, 'soy sauce,light soy,dark soy,tamari', null, 'staple'],
  ['fish-sauce', 'Fish sauce', 'OC', P, 730, 'ml', null, 35, 5, 3.6, 0, 0, 3.6, 23, '200ml', 1.5, 'fish sauce,nam pla', null, 'staple'],
  ['red-wine-vinegar', 'Red wine vinegar', 'OC', P, 730, 'ml', null, 22, 0, 0.3, 0, 0, 0, 0, '350ml', 1.2, 'red wine vinegar,white wine vinegar,sherry vinegar,cider vinegar', null, 'staple'],
  ['rice-vinegar', 'Rice vinegar', 'OC', P, 730, 'ml', null, 20, 0, 0.8, 0, 0, 0, 0, '150ml', 1.5, 'rice vinegar,rice wine vinegar', null, 'staple'],
  ['dijon', 'Dijon mustard', 'OC', F, 365, 'g', null, 139, 7, 4, 10, 3, 2, 5.7, '185g', 1.2, 'dijon,dijon mustard,wholegrain mustard,mustard', null, 'staple'],
  ['stock-cube', 'Stock cubes', 'OC', P, 730, 'cube', 10, 250, 10, 25, 12, 0, 3, 23, '12pc', 1.0, 'stock cube,chicken stock,vegetable stock,beef stock,stock pot,bouillon,stock', null, 'staple'],
  ['brown-sugar', 'Light brown sugar', 'OC', P, 730, 'g', null, 390, 0, 98, 0, 0, 98, 0, '500g', 1.3, 'sugar,brown sugar,light brown sugar,caster sugar', null, 'staple'],

  // ── Herbs & spices (staples) ────────────────────────────────
  ['salt', 'Sea salt', 'HS', P, 3650, 'g', null, 0, 0, 0, 0, 0, 0, 100, '250g', 1.0, 'salt,sea salt,flaky salt,maldon', null, 'staple'],
  ['black-pepper', 'Black pepper', 'HS', P, 730, 'g', null, ...SPICE, '50g', 1.2, 'pepper,black pepper,peppercorns', null, 'staple'],
  ['chilli-flakes', 'Chilli flakes', 'HS', P, 730, 'g', null, ...SPICE, '40g', 1.2, 'chilli flakes,pul biber,aleppo pepper,urfa,crushed chillies,chipotle flakes', null, 'staple'],
  ['cumin', 'Ground cumin', 'HS', P, 730, 'g', null, ...SPICE, '40g', 1.0, 'cumin,ground cumin', null, 'staple'],
  ['cumin-seeds', 'Cumin seeds', 'HS', P, 730, 'g', null, ...SPICE, '40g', 1.0, 'cumin seeds,whole cumin', null, 'staple'],
  ['ground-coriander', 'Ground coriander', 'HS', P, 730, 'g', null, ...SPICE, '40g', 1.0, 'ground coriander,coriander powder', null, 'staple'],
  ['smoked-paprika', 'Smoked paprika', 'HS', P, 730, 'g', null, ...SPICE, '40g', 1.2, 'paprika,smoked paprika,pimenton', null, 'staple'],
  ['turmeric', 'Ground turmeric', 'HS', P, 730, 'g', null, ...SPICE, '40g', 1.0, 'turmeric', null, 'staple'],
  ['garam-masala', 'Garam masala', 'HS', P, 730, 'g', null, ...SPICE, '40g', 1.2, 'garam masala,curry powder', null, 'staple'],
  ['mustard-seeds', 'Black mustard seeds', 'HS', P, 730, 'g', null, ...SPICE, '40g', 1.2, 'mustard seeds', null, 'staple'],
  ['fennel-seeds', 'Fennel seeds', 'HS', P, 730, 'g', null, ...SPICE, '40g', 1.2, 'fennel seeds', null, 'staple'],
  ['cinnamon', 'Ground cinnamon', 'HS', P, 730, 'g', null, ...SPICE, '40g', 1.0, 'cinnamon,ground cinnamon', null, 'staple'],
  ['oregano', 'Dried oregano', 'HS', P, 730, 'g', null, ...SPICE, '15g', 1.0, 'oregano,dried oregano,mixed herbs,dried thyme', null, 'staple'],
  ['bay-leaves', 'Bay leaves', 'HS', P, 730, 'piece', 0.2, ...SPICE, '10pc', 1.0, 'bay leaf,bay leaves', null, 'staple'],

  // ── Nuts, seeds & cereals ───────────────────────────────────
  ['chia-seeds', 'Chia seeds', 'NS', P, 365, 'g', null, 486, 17, 8, 31, 34, 0, 0, '200g', 2.0, 'chia,chia seeds'],
  ['walnuts', 'Walnuts', 'NS', P, 180, 'g', null, 654, 15, 3.3, 65, 6.7, 2.6, 0, '100g', 2.0, 'walnuts,walnut halves,pecans'],
  ['peanuts', 'Roasted peanuts', 'NS', P, 180, 'g', null, 590, 26, 12, 50, 6, 4, 0, '200g', 1.2, 'peanuts,roasted peanuts,unsalted peanuts,cashews'],
  ['sesame-seeds', 'Sesame seeds', 'NS', P, 365, 'g', null, 598, 18, 0.9, 58, 8, 0.3, 0, '100g', 1.0, 'sesame seeds,toasted sesame seeds', null, 'staple'],

  // ── Frozen ──────────────────────────────────────────────────
  ['frozen-berries', 'Frozen mixed berries', 'FR', Z, 180, 'g', null, 50, 0.9, 8, 0.3, 3.5, 7, 0, '500g', 2.5, 'frozen berries,mixed berries,frozen fruit,frozen raspberries,frozen blueberries,summer fruits'],
  ['peas', 'Frozen peas', 'FR', Z, 180, 'g', null, 66, 5.4, 7, 0.9, 5.1, 4, 0, '1000g', 1.2, 'peas,frozen peas,petits pois,garden peas'],
  ['edamame', 'Frozen edamame', 'FR', Z, 180, 'g', null, 121, 11.9, 3.6, 5.2, 5.2, 2.2, 0, '500g', 2.0, 'edamame,edamame beans,soya beans'],
];
/* eslint-enable max-len */

function parsePack(spec) {
  const [main, label] = String(spec).split('|');
  const m = main.match(/^([\d.]+)\s*(g|ml|pc)$/);
  if (!m) return null;
  return { size: Number(m[1]), unit: m[2] === 'pc' ? 'count' : m[2], label: label || null };
}

function rowToIngredient(r) {
  const [id, name, cat, location, shelfDays, base, pieceG, kcal, protein, carbs, fat, fibre, sugar, salt,
    pack, price, aliases, units, flags] = r;
  return {
    id, name, category: C[cat] || cat, location, shelfDays, base, pieceG,
    per100: { kcal, protein, carbs, fat, fibre, sugar, salt },
    pack: { ...parsePack(pack), price },
    aliases: String(aliases || '').split(',').map((s) => s.trim()).filter(Boolean),
    units: units || {},
    staple: flags === 'staple',
    density: /oil/.test(id) ? 0.92 : id === 'honey' ? 1.4 : base === 'ml' ? 1 : undefined,
  };
}

export const BASE_INGREDIENTS = ROWS.map(rowToIngredient);

// A catalogue combines the base list with user/agent-added custom ingredients.
export function makeCatalog(custom = []) {
  const all = [...BASE_INGREDIENTS];
  const byId = new Map(all.map((i) => [i.id, i]));
  for (const c of custom) {
    const ing = normaliseCustomIngredient(c);
    if (byId.has(ing.id)) all[all.findIndex((x) => x.id === ing.id)] = ing;
    else all.push(ing);
    byId.set(ing.id, ing);
  }
  return {
    all,
    get: (id) => byId.get(id),
    has: (id) => byId.has(id),
    match: (text) => matchIngredient(all, text),
    search: (q, n = 8) => searchIngredients(all, q, n),
  };
}

export function normaliseCustomIngredient(c) {
  return {
    id: c.id,
    name: c.name || c.id,
    category: CATEGORIES.includes(c.category) ? c.category : 'Other',
    location: ['fridge', 'freezer', 'cupboard'].includes(c.location) ? c.location : 'cupboard',
    shelfDays: Number(c.shelfDays) || 14,
    base: c.base || 'g',
    pieceG: c.pieceG ?? null,
    per100: { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0, sugar: 0, salt: 0, ...(c.per100 || {}) },
    pack: c.pack || { size: 1, unit: c.base === 'g' || c.base === 'ml' ? c.base : 'count', price: 0 },
    aliases: c.aliases || [c.name?.toLowerCase()].filter(Boolean),
    units: c.units || {},
    staple: !!c.staple,
    density: c.density,
    custom: true,
  };
}

// ── Fuzzy matching (used for receipts, photo labels and free-text entry) ──
export function norm(s) {
  return String(s || '').toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\b(organic|british|fresh|large|medium|small|loose|finest|taste the difference|essential|by sainsbury s|sainsbury s|tesco|waitrose|m s|ocado|asda|aldi|lidl|co op|free range|pack|pk|x)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
const singular = (w) => w.replace(/(ies)$/, 'y').replace(/(oes)$/, 'o').replace(/([^s])s$/, '$1');
const toks = (s) => norm(s).split(' ').filter((w) => w.length > 1).map(singular);

export function scoreMatch(ing, text) {
  const t = norm(text);
  const tt = toks(text);
  if (!tt.length) return 0;
  let best = 0;
  for (const cand of [ing.name, ing.id.replace(/-/g, ' '), ...ing.aliases]) {
    const c = norm(cand);
    if (!c) continue;
    if (c === t) return 1;
    const ct = toks(cand);
    if (!ct.length) continue;
    const hit = ct.filter((w) => tt.includes(w)).length;
    if (hit === 0) continue;
    const recall = hit / ct.length; // how much of the candidate is in the text
    const precision = hit / tt.length; // how much of the text is explained
    let s = recall * 0.7 + precision * 0.3;
    if (recall === 1 && (` ${t} `).includes(` ${c} `)) s = Math.max(s, 0.85 + 0.1 * precision);
    best = Math.max(best, s);
  }
  return Math.min(best, 0.99);
}

export function matchIngredient(all, text) {
  let best = null; let score = 0;
  for (const ing of all) {
    const s = scoreMatch(ing, text);
    // prefer the more specific candidate on ties (e.g. "red onion" over "onion")
    if (s > score + 1e-9) { best = ing; score = s; }
  }
  return best ? { ingredient: best, confidence: Number(score.toFixed(2)) } : { ingredient: null, confidence: 0 };
}

export function searchIngredients(all, q, n = 8) {
  if (!q) return all.slice(0, n);
  return all.map((i) => ({ i, s: scoreMatch(i, q) + (norm(i.name).startsWith(norm(q)) ? 0.3 : 0) }))
    .filter((x) => x.s > 0.2).sort((a, b) => b.s - a.s).slice(0, n).map((x) => x.i);
}
