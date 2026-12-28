# Personal cookbook import on Windows

This optional command adds up to ten Hebrew recipes to **one existing local account**. Keep the app and other writers stopped throughout backup and import. Leave PostgreSQL running. Use a private Windows session without terminal recording. A local database administrator can select any local account. This is an offline tool, never a web endpoint.

## Image provenance and review

The owner supplied ten AI-generated culinary illustrations created for The Personal Cookbook via [assets/recipe-images at b3180c5](https://github.com/chayarivka/the-cook-book/tree/b3180c5746e09925ef0a42d19c22b104969d27ac/recipe-import-images). The generator, generation date and redistribution terms were not provided. No public-domain or third-party license is assumed. All ten 1100 × 1375 WebPs were copied unchanged to `backend/sample-photos/`. The importer verifies each SHA-256 digest before processing the image through the existing private storage pipeline. No network download is needed.

| Local name | Recipe | Classification | Visible comparison |
| --- | --- | --- | --- |
| beef-meatballs.webp | קציצות בקר ברוטב עגבניות | Meat | Tomato sauce matches. Herb garnish is extra. |
| challah.webp | חלה ביתית | Pareve | Braided loaf has sesame seeds absent from the recipe. Sesame is an allergen. |
| cheesecake.webp | עוגת גבינה אפויה | Dairy | Visible crumb base conflicts with the explicitly crustless recipe. |
| cheese-casserole.webp | פשטידת גבינות | Dairy | Golden cheese bake with herbs, square portions instead of a round pan. |
| chocolate-cake.webp | עוגת שוקולד פרווה | Pareve | Extra glaze and shavings. Their dairy status cannot be inferred. |
| mushroom-pasta.webp | פסטה ברוטב שמנת ופטריות | Dairy | Mushrooms, penne and grated cheese match. Extra herbs. |
| orange-soup.webp | מרק ירקות כתום | Pareve | Orange purée and carrots match. Squash and potatoes appear as props, while the recipe uses sweet potatoes. |
| cabbage-salad.webp | סלט כרוב ברוטב לימון | Pareve | Cabbage, carrot and lemon match. Extra herbs. |
| quinoa-salad.webp | סלט קינואה וירקות | Pareve | Quinoa, cucumber and tomatoes match. Additional peppers and parsley-like leaves. |
| roasted-chicken.webp | עוף בתנור עם תפוחי אדמה | Meat | Potatoes match. Chicken looks like thighs rather than the listed drumsticks. |

No people or obvious meat and dairy combinations appear. Classifications refer to the written recipes. Images cannot establish hidden ingredients, allergens or kosher certification.

**Import status** — Ordinary apply blocks if any new recipe lacks a reviewed image. Wait for the complete set if you want photos. The explicit placeholder option permanently creates text-only recipes using the app’s missing-image presentation. Rerunning never attaches photos to existing rows. You can add your own through the recipe editor.

## Before starting

Use the existing migrated Windows installation described in the [README](../README.md), Node 24, installed backend dependencies, generated Prisma client and PostgreSQL 17 client tools. Use the same setup for a Docker database exposed on the documented loopback port. Check backend/.env privately. Require NODE_ENV=development, the existing cookbook database on 127.0.0.1 port 5432 and IMAGE_STORAGE_DIR=./uploads/recipes. Do not change an existing installation's directory to pass the guard. Avoid tunnels, forwarded remote databases, inherited environment overrides and linked folders. If you cannot verify the destination, stop.

## Backup

Open a fresh PowerShell window at the repository root. These commands assume the documented cookbook database role and default PostgreSQL 17 client installation. Enter the **database** password only in the pg_dump prompt. Neither command needs the cookbook login password. Use an encrypted, private Windows profile with enough free space. The archive contains sensitive account data.

```powershell
$ErrorActionPreference = 'Stop'
Set-Location .\backend
$pg = Join-Path $env:ProgramFiles 'PostgreSQL\17\bin'
$backup = Join-Path $env:LOCALAPPDATA ("CookbookBackups\" + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $backup | Out-Null
$dump = Join-Path $backup 'cookbook.dump'
& "$pg\pg_dump.exe" -h 127.0.0.1 -p 5432 -U cookbook -W -Fc -f $dump cookbook
if ($LASTEXITCODE -ne 0) { throw 'Database backup failed' }
& "$pg\pg_restore.exe" --list $dump | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Cannot read archive' }
if (Test-Path -LiteralPath .\uploads\recipes) {
  $copy = Join-Path $backup 'recipes'
  robocopy .\uploads\recipes $copy /E /COPY:DAT /DCOPY:T /XJ /R:1 /W:1
  if ($LASTEXITCODE -ge 8) { throw 'Private storage backup failed' }
  robocopy .\uploads\recipes $copy /E /L /XJ /R:0 /W:0
  if ($LASTEXITCODE -ne 0) { throw 'Private storage comparison failed' }
} else {
  Write-Warning 'No private storage directory. Stop if this account has uploads.'
}
Write-Host "Keep this backup private: $backup"
```

Archive listing checks readability only. For a restore drill use a separate disposable database and a copy of the matching uploads. Never restore over the live account to retry an import.

## Preview and decide

In the same window, still in backend, run each command separately. Stop on any error.

```powershell
npm.cmd run build
if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
npm.cmd run import:recipes -- --dry-run
```

Enter the existing email at the prompt. Verify the database, directory, numeric account ID, name, email, categories, skips and photo count. The preview uses a read-only transaction and never initializes private storage. No secrets belong in command arguments or chat.

Check that the verified image count equals the number of new recipes before applying.

```powershell
npm.cmd run import:recipes -- --apply
```

Only if you explicitly accept missing photos, use this instead.

```powershell
npm.cmd run import:recipes -- --apply --allow-placeholders
```

Review the new preview. Type the exact displayed IMPORT phrase including account ID, recipe count and photo count. Any different response cancels. After success, run the dry-run again and check for zero pending recipes before restarting the app. No user, password, favorite or shopping-list changes are made.

## Recovery

The importer locks writers briefly, repeats the checks and inserts in one transaction. Normalized title collisions are skipped. Confirm differently titled near-duplicates manually before proceeding. Keep the ignored personal-*.json journal with the private uploads. It identifies this batch by database name and OID, account ID and creation time. It prevents re-creating edited or deleted imports. Losing it or restoring to a different database identity can defeat rename detection.

After interruption, keep writers stopped and preview first. A committed batch stays skipped. A confirmed rollback can be previewed again. A damaged or indeterminate journal requires manual inspection. Never delete a journal to force a retry. A crash can leave temporary journal files or unreferenced images. The existing image maintenance command inventories private storage after the 24-hour grace period.

```powershell
npm.cmd run images:reconcile -- --dry-run
```

Verify the same database and storage, retain backups and investigate missing references. Cleanup is storage-wide. Only after separately reviewing all eligible files, with every writer stopped, use the [documented offline procedure](../README.md). Never remove individual files based on a failed commit acknowledgement.
