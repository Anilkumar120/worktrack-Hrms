# Windows update instructions — milestones and role dashboards

Run these commands in PowerShell. They keep the existing `.env`, SQLite database, installed packages and private uploaded documents in place.

1. Download `WorkTrack-HRMS-Milestones-Update.zip` into your Downloads folder.
2. Back up the environment and SQLite database (change the database filename if your `DATABASE_URL` points elsewhere):

```powershell
if (Test-Path "D:\Projects\worktrack-hrms\.env") {
    Copy-Item "D:\Projects\worktrack-hrms\.env" "D:\Projects\worktrack-hrms\.env.backup" -Force
}
if (Test-Path "D:\Projects\worktrack-hrms\prisma\dev.db") {
    Copy-Item "D:\Projects\worktrack-hrms\prisma\dev.db" "D:\Projects\worktrack-hrms\prisma\dev.db.backup" -Force
}
```

3. Extract and copy the new source files without overwriting local-only folders/files:

```powershell
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\WorkTrack-HRMS-Milestones-Update.zip" -DestinationPath "D:\Projects\WorkTrackMilestoneUpdate" -Force
robocopy "D:\Projects\WorkTrackMilestoneUpdate\worktrack-hrms" "D:\Projects\worktrack-hrms" /E /XD node_modules .next private-uploads /XF .env dev.db dev.db-journal
cd D:\Projects\worktrack-hrms
```

4. Regenerate Prisma client and apply additive schema changes:

```powershell
npx prisma generate
npx prisma db push
npm run typecheck
npm run dev
```

Do **not** run `npm run db:seed` on an existing installation. Do not overwrite `.env` or the database. Back up the real database file and uploads directory before updating. After the first successful local test, configure `EMAIL_GATEWAY_URL`, `EMAIL_GATEWAY_TOKEN`, `HR_EMAIL_ADDRESS` and a strong `CRON_SECRET` in `.env`, then set the daily scheduler described in `README.md`. To replace the old placeholder `CRON_SECRET` only (leaving any already configured secret unchanged), run:

```powershell
$envText = Get-Content .env -Raw
if ($envText -match 'generate-a-long-random-secret|replace-with-a-strong-64-character-hex-secret') {
    $secretBytes = New-Object byte[] 32
    [Security.Cryptography.RandomNumberGenerator]::Fill($secretBytes)
    $secret = [Convert]::ToHexString($secretBytes).ToLower()
    if ($envText -match '(?m)^CRON_SECRET=') {
        $envText = [regex]::Replace($envText, '(?m)^CRON_SECRET=.*$', "CRON_SECRET=`"$secret`"")
    } else {
        $envText += "`r`nCRON_SECRET=`"$secret`"`r`n"
    }
    Set-Content .env $envText
}
```

Do not share this secret in screenshots or commit `.env` to Git.
