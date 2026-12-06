---
description: Identify groceries, receipts or cupboard contents from photos uploaded in Pantry
---

Use the **pantry-scanner** subagent to process every photo scan waiting in Pantry (`node scripts/pantry.mjs scans`). For each scan, look at all the images, identify the items with calibrated confidence, and send the results with `scan-result`. Then tell me how many items were found and which ones need my confirmation in the app.
