# THE CRAFTY STUDIO
## PASSWORD RESET — ADDITIONAL SETUP GUIDE

### PURPOSE

This document covers password-reset setup that is not already explained in `EMAIL_VERIFICATION_SETUP.txt`.

Read the prerequisite section first. Do not repeat the Resend account, domain/DNS, API-key, or general email-verification setup here.

---

## PREREQUISITES — EMAIL VERIFICATION / EMAIL SENDING SETUP

Before using password reset, complete **Parts 1–4** of:

`EMAIL_VERIFICATION_SETUP.txt`

**Part 5 of the email verification guide is not required for password reset.**

The required email setup covers:

- Creating/configuring the Resend account
- Verifying the sending domain and DNS records
- Creating the Resend API key
- Setting the shared email environment variables
- Configuring the sender address
- Setting the email link website address
- Deploying those settings

Password reset uses the same existing email helper as email verification. If verification email sending is already working, password reset reuses that setup. Do not create a second Resend account or duplicate email setup.

For password reset, make sure these shared settings are present in the environment where the feature runs:

- `RESEND_API_KEY`
- `EMAIL_FROM`
- `APP_URL`

Use the correct live website URL for production. Do not expose or commit secret values.

---

## 1. PASSWORD RESET — WHAT IT DOES

The password-reset feature lets a user recover an account without knowing the current password.

Flow:

1. The user opens Forgot Password.
2. The user enters the email address for their account.
3. The app sends a recovery email if the account is eligible.
4. The user opens the one-time reset link.
5. The user enters a new password.
6. The app updates the password and returns the user to login.

**Only accounts with `email_verified = TRUE` are eligible to receive a password-reset email.**

The reset link expires after 30 minutes.

---

## 2. DATABASE REQUIREMENT

The `password_reset` table already exists in the Railway production database.

No database creation, migration, or table verification is required for this password-reset setup guide.

Do not drop, recreate, or overwrite the existing database tables.

---

## 3. PASSWORD RESET FILES AND ROUTES

Confirm the password-reset files are integrated and their paths match the project's imports and frontend calls.

### API routes

- `pages/api/auth/forgotPassword.js`
- `pages/api/auth/resetPassword.js`

### Website pages

- `pages/forgotPassword/index.js`
- `pages/resetPassword/index.js`

The project also uses password-reset logic in its repository, token helper, email helper, authentication hook, and the Forgot Password / Reset Password form components.

Important checks:

- The Forgot Password page must be reachable from the login page.
- Both Forgot Password and Reset Password pages must work while logged out.
- The public-route/authentication guard must not block these pages or their API requests.
- The frontend API paths must match the actual API filenames.
- Imports and aliases must match the project's folder structure.

---

## 4. SECURITY BEHAVIOR

The implemented reset flow includes these protections:

- Reset tokens expire after 30 minutes.
- A reset token can only be used once.
- The raw reset token is not stored in the database; its hash is stored.
- A newer reset request invalidates older unused reset links.
- Both reset API requests use CSRF validation.
- Passwords are hashed with `bcryptjs` before being saved.
- Existing sessions are invalidated after a successful password reset.
- The Forgot Password response uses a general message so it does not reveal whether an email address belongs to an account.

The new password must meet the password rules enforced by the form and API.

---

## 5. TEST PASSWORD RESET LOCALLY

Local testing is recommended before deployment.

Use an existing, verified test account and an email inbox you can access.

1. Start the project locally.
2. Open the Forgot Password page:

   `http://localhost:3000/forgotPassword`

3. Enter the account email and submit the request.
4. Confirm the page displays a general confirmation message.
5. Check the inbox and Spam/Junk folder.
6. Open the password-reset email.
7. Confirm the link opens the Reset Password page with a token.
8. Enter and submit a new password.
9. Confirm the app redirects to login.
10. Log in with the new password.
11. Confirm the old password no longer works.
12. Try the same reset link again; it should be rejected.
13. Test an expired link if possible; it should be rejected.
14. If the account had other active sessions, confirm those sessions no longer work after the password change.

---

## 6. DEPLOY AND TEST ON THE LIVE WEBSITE

After local testing succeeds:

1. Confirm the shared email settings from `EMAIL_VERIFICATION_SETUP.txt` are configured in the production hosting environment.
2. Confirm `APP_URL` points to the real HTTPS website, not localhost.
3. Confirm the latest code is pushed and deployed.
4. Open the live Forgot Password page.
5. Request a reset for a verified test account you control.
6. Confirm the email link opens the live website.
7. Complete the reset and log in with the new password.
8. Check hosting logs and Resend email activity if something fails.

Changing local `.env.local` does not automatically change the production environment. After changing hosting environment variables, redeploy or restart the application.

---

## 7. TROUBLESHOOTING — PASSWORD RESET ONLY

### EMAIL DOES NOT ARRIVE

- Check the inbox and Spam/Junk folder.
- Confirm the account has `email_verified = TRUE`.
- Check Resend email activity/logs.
- Check application or hosting logs for password-reset email errors.
- Confirm the shared email setup in `EMAIL_VERIFICATION_SETUP.txt` is working.

### EMAIL LINK OPENS THE WRONG WEBSITE

- Check `APP_URL` in the production environment.
- Correct it to the live HTTPS website and redeploy.

### INVALID CSRF TOKEN

- Confirm the CSRF endpoint sets the expected cookie.
- Confirm the request sends the `x-csrf-token` header.
- Confirm the request includes credentials as required by the project's existing CSRF helper.

### INVALID, EXPIRED, OR ALREADY USED LINK

- The link may be older than 30 minutes.
- A newer reset request may have invalidated it.
- The link may already have been used.
- Request a fresh recovery email.

### SERVER ERROR DURING RESET

- Check the application or hosting logs.
- Confirm the reset API uses the installed `bcryptjs` package.

### PAGE OR API RETURNS 404

- Check the exact filenames and capitalization.
- Confirm the API files are under `pages/api/auth/`.
- Confirm the website pages use these paths:
  - `pages/forgotPassword/index.js`
  - `pages/resetPassword/index.js`
- Confirm the frontend uses the same route paths.

### RESET WORKS BUT OLD SESSION REMAINS ACTIVE

- Confirm the reset repository deletes sessions for the affected user.
- Confirm the application treats deleted sessions as invalid.

---

## FINAL PASSWORD RESET CHECKLIST

- [ ] Parts 1–4 of the email verification guide are completed
- [ ] Part 5 of the email verification guide is not required
- [ ] Only verified accounts receive reset emails
- [ ] Existing Railway `password_reset` table is used
- [ ] Reset API routes and website page paths match
- [ ] Forgot/reset pages and API routes are accessible while logged out
- [ ] Password hashing uses `bcryptjs`
- [ ] Local reset email and password change work
- [ ] Reset link expires and cannot be reused
- [ ] Old password no longer works
- [ ] Existing sessions are invalidated
- [ ] Production environment is configured and deployed
- [ ] Live-domain password reset test succeeds

---

**END OF GUIDE**