# Password-only login update

- Replaced OTP login with Employee ID + password on web and native mobile.
- Added salted scrypt password hashes and temporary account lockout after repeated failures.
- Admin/HR set initial passwords during onboarding and reset existing employee passwords from the employee profile.
- Password reset revokes the employee's active sessions.
- Removed OTP APIs and added a PostgreSQL migration for password hashes and login-attempt tracking.