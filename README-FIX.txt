WORKTRACK HRMS - TYPESCRIPT FIX PATCH

This patch contains 3 replacement source files:

1. src/components/HRPortal.tsx
   - Explicit FormEvent and LucideIcon typing.
   - Safe typed icon rendering for HR portal shortcuts.
   - Safer date range state update.
   - Manager does not see Comp-off earning approvals.
   - Removes unused LinkIcon import and guards invalid dates.

2. src/lib/permissions.ts
   - Prisma schema stores User.role as String. Role arrays are now readonly string[]
     so includes(user.role) accepts the database string type without type errors.

3. src/app/api/cron/milestone-emails/route.ts
   - writeAudit's optional targetId is passed as undefined, not null.

HOW TO APPLY:
- Stop `npm run dev` (Ctrl+C).
- Extract this ZIP into D:\Projects\worktrack-hrms and allow overwrite of only these 3 files.
- Run:
    npx prisma generate
    npm run typecheck

Do not run `npm run db:seed` for this patch. It does not change the database schema.

NOTE:
The source TSX file was parser-validated. A complete TypeScript project build could not be run
in the packaging environment because npm dependency installation timed out. Run typecheck
in the user's installed project to verify the whole application.
