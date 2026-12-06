---
description: Quick suggestion for the next meal from what's in the kitchen
argument-hint: "[breakfast|lunch|dinner] [mood, e.g. 'something spicy and quick']"
---

Use the **meal-planner** subagent to suggest what to cook next. $ARGUMENTS

Read `node scripts/pantry.mjs context` and `node scripts/pantry.mjs suggest <meal>`. Give me three options ranked, each with one line on why it fits (expiring ingredients, time, nutrition) and what, if anything, I'd need to buy. Don't change the plan unless I say which one I want.
