---
description: Plan a week of meals in Pantry with the meal-planner agent (expiry-first, ingredient reuse, batch cooking)
argument-hint: "[week start YYYY-MM-DD] [any wishes, e.g. 'out Friday, something special Saturday']"
---

Use the **meal-planner** subagent to plan meals in Pantry.

Request: $ARGUMENTS

If no week is given: plan the current week from today onwards, or next week if today is Saturday or Sunday. Fill only empty slots unless I ask otherwise. Read the full context first (`node scripts/pantry.mjs context`), use up anything in `useFirst`, reuse ingredients across meals, include a batch cook on my batch day with leftovers for office lunches, create one or two new recipes where they make the week better, check the shopping estimate against my budget, and finish with a dashboard note. Then summarise the week for me as a table.
