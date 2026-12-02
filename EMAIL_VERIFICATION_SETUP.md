# Email Verification: Turning It On for Production

**The Crafty Studio web app**

When someone signs up, they get an email with a **Verify Email** button. They can't log in until they click it. If they try to log in before verifying, the app sends them a fresh link.

**Note:** The code is already written, but it's currently **commented out** so that sign-up works without email. Right now new accounts are logged in straight away and automatically marked as verified.

## Overview

Do these six parts in order. Read each part all the way through before you start it.

| Part | Task | Time |
| ---- | ---- | ---- |
| [1](#part-1-create-a-resend-account) | Create a Resend account | ~5 min |
| [2](#part-2-add-your-domain-to-resend-and-set-up-dns) | Add your domain to Resend and set up DNS | ~15 min + waiting |
| [3](#part-3-create-a-resend-api-key) | Create a Resend API key | ~2 min |
| [4](#part-4-set-the-environment-variables) | Set the environment variables | ~10 min |
| [5](#part-5-uncomment-the-code) | Uncomment the code | ~15 min |
| [6](#part-6-test-it) | Test it | ~5 min |

Also see: [Existing accounts](#existing-accounts) · [Troubleshooting](#troubleshooting) · [Turning it off again](#turning-it-off-again)

### What you need before you start

- **A domain the studio owns** (e.g. `craftystudio.com`) and the login for the site where it was bought: GoDaddy, Namecheap, Cloudflare, Squarespace, etc. This is your *domain registrar* or *DNS provider*.
  If the studio doesn't own a domain, buy one first. Email can't be sent to real users without one.
- **Access to the hosting service** (e.g. Railway or Vercel) so you can add environment variables.
- **The project code on your computer**, and the ability to commit and push changes.

## Part 1. Create a Resend account

[Resend](https://resend.com) is the service that actually sends the emails.

1. Go to <https://resend.com> and click **Get Started** / **Sign up**.
2. Sign up. If you can, use a shared studio email instead of a personal one, so the account isn't lost when someone leaves.
3. Confirm your email address when Resend asks you to.
4. This part is done once you can see the Resend dashboard.

**Tip:** Resend's free plan has daily and monthly sending limits, which is plenty for a small studio. Check <https://resend.com/pricing> for the current limits.

## Part 2. Add your domain to Resend and set up DNS

This proves to Gmail, Outlook, etc. that your emails are real and not spam.

**Important:** Without this step, Resend will **only** deliver to the email address you signed up to Resend with. Nobody else will receive anything.

1. In the Resend dashboard, click **Domains** in the left menu.
2. Click **Add Domain**.
3. Type your domain, e.g. `craftystudio.com` (no `https://`, no `www`).
4. Pick the region closest to your users (e.g. **North Virginia (us-east-1)** for the US East Coast), then click **Add**.
5. Resend now shows a table of DNS records, usually 3 or 4 rows. It looks roughly like this:

   | Type | Name / Host | Value / Content | Priority |
   | ---- | ----------- | --------------- | -------- |
   | MX | `send` | `feedback-smtp.us-east-1.amazonses.com` | 10 |
   | TXT | `send` | `v=spf1 include:amazonses.com ~all` | |
   | TXT | `resend._domainkey` | `p=MIGfMA0GCSqGSIb3DQEB...` (very long) | |

   **Warning:** Your values will be different. Always copy from Resend's screen, never from this file.

   Leave this tab open.

6. In a **new** browser tab, log in to your domain registrar / DNS provider.
7. Find the DNS settings for your domain. It's usually called **DNS**, **DNS Records**, **Manage DNS**, **Advanced DNS**, or **Zone Editor**.
8. For **each** row in Resend's table, click **Add record** and fill it in:

   | Field | What to enter |
   | ----- | ------------- |
   | **Type** | The same type as Resend's row (MX or TXT) |
   | **Name / Host** | The *Name* column exactly, e.g. `send` or `resend._domainkey` |
   | **Value** | The *Value* column exactly. Use Resend's copy button, and don't add or remove spaces or quotes. |
   | **Priority** | MX records only: the number Resend shows (`10`) |
   | **TTL** | Leave on the default / **Auto** |

   **Warning:** Most providers add your domain to the end of the name automatically. Type `send`, **not** `send.craftystudio.com`. Typing the full name gives you `send.craftystudio.com.craftystudio.com`, which is wrong.

   - **Cloudflare only:** if there's an orange-cloud **Proxy** toggle, it doesn't apply to TXT/MX records. Leave it as is.
   - Save each record.
   - **Don't delete or change any DNS records that were already there.** In particular, leave existing MX records for `@` alone, because those handle the studio's normal inbox. Resend's records go on the `send` subdomain so they don't conflict.

9. *(Recommended: helps emails stay out of spam.)* Add one more record:

   | Type | Name | Value |
   | ---- | ---- | ----- |
   | TXT | `_dmarc` | `v=DMARC1; p=none;` |

   If a `_dmarc` record already exists, leave it alone and skip this step.

10. Go back to the Resend tab and click **Verify DNS Records**.
11. Wait. DNS changes can take anywhere from a few minutes to 48 hours (usually under an hour). Refresh the Resend **Domains** page now and then. You're done when every row and the domain itself show **Verified**.
    If it's still **Pending** after a few hours, see [Troubleshooting](#domain-stuck-on-pending-in-resend-for-hours).

## Part 3. Create a Resend API key

The API key is the password the app uses to talk to Resend.

1. In the Resend dashboard, click **API Keys** in the left menu.
2. Click **Create API Key**.
3. Fill it in:
   - **Name:** `Crafty Studio production`
   - **Permission:** Sending access
   - **Domain:** the domain you verified in Part 2
4. Click **Add**. Resend shows the key **once**. It starts with `re_`.
5. Copy it and keep it somewhere safe for Part 4, such as a password manager.

**Warning:** Never put the key in the code, in Git, in Slack, or in a screenshot. If it leaks, delete it in Resend and create a new one.

## Part 4. Set the environment variables

Environment variables are settings the app reads when it starts. Email needs four of them, and you set them in **two places**: your own computer (for testing) and the hosting service (for the real website).

### The four variables

| Variable | What it is | Example |
| -------- | ---------- | ------- |
| `RESEND_API_KEY` | The key from Part 3 | `re_AbC123...` |
| `EMAIL_FROM` | Who the email says it's from. **Must** use the domain verified in Part 2. The address doesn't need to be a real inbox. | `The Crafty Studio <no-reply@craftystudio.com>` |
| `APP_URL` | The site's public address, used to build the link in the email. **No slash at the end.** | Production: `https://craftystudio.com`<br>Your computer: `http://localhost:3000` |
| `EMAIL_VERIFICATION_SECRET` | A long random string used to sign verification links so nobody can fake them | 64 random hex characters (see below) |

- **`EMAIL_FROM`:** don't leave it as `onboarding@resend.dev`. That test address can only send to the Resend account owner.
- **`APP_URL`:** if this is wrong, the **Verify Email** button points to the wrong site.
- **`EMAIL_VERIFICATION_SECRET`:** generate one by running this in a terminal inside the project folder:

  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  ```

  Copy the 64-character output. Use a **different** secret for production than for your computer. If you ever change it, links that were already emailed stop working, but users can just log in again to get a new one.

### A) On your computer

1. Open `.env.local` in the project's main folder. Git ignores it on purpose, so never commit it.
2. Add or update these lines with your real values (no spaces around `=`):

   ```env
   RESEND_API_KEY=re_your_key_here
   EMAIL_FROM=The Crafty Studio <no-reply@yourdomain.com>
   APP_URL=http://localhost:3000
   EMAIL_VERIFICATION_SECRET=your_64_character_random_string
   ```

3. Save the file. Stop the dev server (Ctrl+C in its terminal) and start it again with `npm run dev`. The app only reads env changes at startup.

### B) On the hosting service (the real website)

#### Railway

1. Go to <https://railway.app>, open the project, and click the **web app service** (not the Postgres database).
2. Click the **Variables** tab.
3. Click **New Variable** and add each of the four variables (name + value). Use the production `APP_URL` (`https://...`) and a new production secret.
4. When Railway asks to deploy the changes, click **Deploy**. Wait for it to finish (green **Success** / **Active**).

#### Vercel

1. Go to <https://vercel.com> and open the project.
2. Go to **Settings → Environment Variables**.
3. Add each of the four variables. Tick **Production**, plus **Preview** if you want preview deployments to send email too.
4. Go to **Deployments**, click **⋯** on the latest one, then **Redeploy**. Env variables only apply to new deployments.

#### Anywhere else

Find **Environment variables**, **Config vars**, or **Secrets** in the host's settings, add the four variables, then redeploy or restart the app.

## Part 5. Uncomment the code

Every place that needs changing is marked in the code with one of these comments:

| Marker | Meaning | What to do |
| ------ | ------- | ---------- |
| `EMAIL VERIFICATION` | Code that's turned off | **Uncomment** it |
| `DEV ONLY` | The temporary replacement | **Delete** it |

*Uncomment* means removing the `//` at the start of each line. In VS Code, select the lines and press Ctrl+/ (Mac: Cmd+/).

Some lines start with `// //`. Remove only the **first** `//` so they become normal comments; the remaining `//` is a real comment that should stay.

**Tip:** Use VS Code's search (Ctrl+Shift+F) for `EMAIL VERIFICATION` and `DEV ONLY` to find every spot. There are four files.

### File 1 of 4: `pages/api/auth/signup.js`

**a) The import.** Near the top, find:

```js
// EMAIL VERIFICATION
// import { sendVerificationEmail } from "@/lib/email";
```

Change it to:

```js
import { sendVerificationEmail } from "@/lib/email";
```

**b) The existing-account check.** Find the `// EMAIL VERIFICATION` block containing `if (existing?.email_verified)` and uncomment it, so it becomes:

```js
//An unverified account with this email can be signed up over (typo'd or
//someone else's address) - only verified accounts block a new signup
if (existing?.email_verified) {
    return res.status(409).json({
        ok: false,
        error: "An account with that email already exists",
    });
}
```

Then **delete** the block right below it that starts with `// DEV ONLY - without verification any existing account blocks a new signup`: the comment and the whole `if (existing) { ... }` under it.

**c) Creating the user.** Find `// EMAIL VERIFICATION - replace the DEV ONLY block below with this` and uncomment the `if (existing) { ... } else { ... }` block under it, so it becomes:

```js
if (existing) {
    newUser = await userQuery.replaceUnverifiedUser(existing.user_id, user);

    //Verified between the lookup and the update
    if (!newUser) {
        return res.status(409).json({
            ok: false,
            error: "An account with that email already exists",
        });
    }
} else {
    const isAdded = await userQuery.createUser(user);

    if(!isAdded){
        console.log("The database has fail to add the new user");
    }

    newUser = await userQuery.findEmailAuthentication(user.email);
}
```

Then **delete** everything from the next `// DEV ONLY` line down to and including:

```js
await userQuery.markEmailVerified(newUser.user_id, newUser.email);
```

**Warning:** That deleted section is the duplicate `createUser` code **and** the line that auto-verifies everyone. If you leave `markEmailVerified` in, verification does nothing.

**d) Sending the email.** Find the `// EMAIL VERIFICATION` block containing `sendVerificationEmail(req, {` and uncomment it, so it becomes:

```js
// No session yet - the user signs in after clicking the link in this email.
// If sending fails the account still exists; logging in re-sends the link.
try {
    await sendVerificationEmail(req, {
        userId: newUser.user_id,
        email: newUser.email,
        firstName: newUser.first_name,
        passwordHash: newUser.password,
    });
} catch (emailError) {
    console.error("Verification email error:", emailError);
}
```

Then **delete** the block right below it, from `// DEV ONLY - log the new user straight in` down to and including the closing `);` of `res.setHeader("Set-Cookie", ...)`. That's the code that creates a session cookie, and new users must **not** be logged in before they verify.

**e) The response.** Near the bottom, find the last `// EMAIL VERIFICATION` block and uncomment it, so it becomes:

```js
return res.status(200).json({
    ok: true,
    verificationRequired: true,
    email: newUser.email,
});
```

Then **delete** the `// DEV ONLY` return block right below it (the one that returns `user: { id: ..., status: ..., role: "MEMBER" }`).

**f) Optional tidy-up.** At the very top, these lines are no longer used and can be deleted:

```js
import crypto from "crypto";
import { serialize } from "cookie";
```

You can also update the big comment at the top of the file to say verification is on.

### File 2 of 4: `pages/api/auth/login.js`

There's no `DEV ONLY` block in this file.

**a) The import.** Near the top, find:

```js
// import { sendVerificationEmail } from "@/lib/email";
```

Remove the `//` so it becomes the line below. The three explanation comment lines above it can be deleted.

```js
import { sendVerificationEmail } from "@/lib/email";
```

**b) Blocking unverified logins.** Further down, find the `// EMAIL VERIFICATION` block containing `if (user.email_verified === false) {` and uncomment it, so it becomes:

```js
//Unverified accounts can't sign in - send them a fresh verification link
if (user.email_verified === false) {
    try {
        await sendVerificationEmail(req, {
            userId: user.user_id,
            email: user.email,
            firstName: user.first_name,
            passwordHash: user.password,
        });
    } catch (emailError) {
        console.error("Verification email error:", emailError);
    }

    return res.status(403).json({
        ok: false,
        error: "Please verify your email before signing in. We've sent a new verification link to your inbox.",
    });
}
```

### File 3 of 4: `hooks/useAuth.js`

Inside the `signup` function, find:

```js
// EMAIL VERIFICATION DISABLED - commented out for now ...
// ...
// //No session yet - the user has to verify their email first
// return data;

// DEV ONLY - signup logs the user in, so load the session user
const sessionUser = await sessionCheck();
if (!sessionUser) setUser(data.user);
return sessionUser ?? data.user;
```

Replace **all** of that with just:

```js
//No session yet - the user has to verify their email first
return data;
```

### File 4 of 4: `components/TermOfServiceForm.js` (needs new code)

**Warning:** This step can't be done just by uncommenting. Since the Terms of Service page was added, `RegisterForm.js` no longer creates the account. It saves the details and sends the user to `/tos`, and `TermOfServiceForm.js` creates the account in `handleAccept`, then goes to `/dashboard`. The **CHECK YOUR EMAIL** screen is still in `RegisterForm.js`, which isn't shown after sign-up any more.

With verification on, the new user has no session yet, so going to `/dashboard` just bounces them to the login page with no explanation. In `handleAccept`, replace:

```js
// Go to dashboard
router.push("/dashboard");
```

with something like the code below, and render a "check your email" message when `pendingEmail` is set. You can copy the **CHECK YOUR EMAIL** markup from `RegisterForm.js`.

```js
sessionStorage.removeItem("pendingRegister");
// No session yet - the user has to click the link in their email first
setPendingEmail(result.email);
```

**Cleanup in `components/RegisterForm.js`:** delete the leftover `EMAIL VERIFICATION` / `DEV ONLY` comments at the end of `handleSubmit`, plus the unused **CHECK YOUR EMAIL** screen once it has moved. **Keep** `useRouter`, because it's used to go to `/tos`.

### Check your work

- Search the project (Ctrl+Shift+F) for `DEV ONLY`. There should be **no** results left.
- Run `npm run lint` and fix anything it reports in these four files (usually a leftover unused import; just delete it).
- Run `npm run build`. It must finish without errors.

These files are already active and **don't** need changes: `lib/email.js`, `lib/verificationToken.js`, `pages/api/auth/verify-email.js`, `components/LoginForm.js`.

## Part 6. Test it

Test on your computer first, then on the live site.

1. Start the app with `npm run dev` and open <http://localhost:3000/register>.
2. Sign up with an email address you can open that **doesn't** already have an account, and accept the Terms of Service.
   **Expected:** a **CHECK YOUR EMAIL** screen, and you are **not** logged in.
3. Open your inbox (check Spam too). Within a minute you should get **"Verify your email - The Crafty Studio"**.
4. Click **Verify Email**.
   **Expected:** you land on the login page with a message that your email is verified, and you also get a welcome email.
5. Log in. It should work.
6. **Extra check:** sign up with another new email, *don't* click the link, and try to log in.
   **Expected:** "Please verify your email before signing in..." and a new link in your inbox.
7. In the Resend dashboard, click **Emails** to see every email sent and whether it was delivered.
8. Commit and push the code changes, let the site deploy, and repeat steps 1–6 on the real website.

## Existing accounts

Once verification is on, any account whose `email_verified` column is `FALSE` can't log in until it verifies. When they try to log in they're emailed a link, so real users can fix this themselves. Accounts with `TRUE` (or empty / `NULL`) aren't affected.

Accounts created while verification was off were automatically marked verified, so they're fine.

To let a specific old account in without verifying (e.g. a test account), run this SQL on the database (Railway → Postgres service → **Data** / **Query** tab), replacing the email:

```sql
UPDATE users SET email_verified = TRUE WHERE email = 'someone@example.com';
```

To see who is unverified:

```sql
SELECT user_id, email FROM users WHERE email_verified = FALSE;
```

## Troubleshooting

### Where to look for errors

| Where | How |
| ----- | --- |
| Your computer | The terminal where `npm run dev` is running |
| Railway | Web service → **Deployments** → latest → **View Logs** |
| Vercel | Project → **Logs** |
| Resend | Dashboard → **Emails** (sent / delivered / bounced) and **Logs** |

### "RESEND_API_KEY is not set" or "EMAIL_VERIFICATION_SECRET is not set"

The variable is missing or misspelled where the app is running. Check the spelling (all caps, underscores), then restart or redeploy after adding it.

### "Domain is not verified" or "You can only send testing emails to your own email address"

Either Part 2 isn't finished (the domain is still **Pending**), or `EMAIL_FROM` still uses `onboarding@resend.dev` or a different domain from the verified one.

### "API key is invalid"

Copy the key again (it starts with `re_` and has no spaces). If you're unsure, create a new key in Resend, update the variable, and redeploy.

### Sign-up says success but no email arrives

Check Spam. Check Resend → **Emails** to see whether it was sent. Check the server logs for `Verification email error`. If emails land in spam, add the DMARC record from [Part 2, step 9](#part-2-add-your-domain-to-resend-and-set-up-dns).

### The link in the email goes to localhost or the wrong website

`APP_URL` is wrong on the hosting service. Set it to the real `https://` address with no slash at the end, then redeploy.

### Clicking the link says it's invalid or expired

Links expire after **24 hours**, and only the **newest** link works if the person signed up or requested a link more than once. This also happens if `EMAIL_VERIFICATION_SECRET` was changed after the email was sent. In every case, the user can just log in to get a fresh link.

### Domain stuck on "Pending" in Resend for hours

Usually the domain was added to the Name / Host field twice (see [Part 2, step 8](#part-2-add-your-domain-to-resend-and-set-up-dns)). Use <https://dnschecker.org>: type `resend._domainkey.yourdomain.com`, choose **TXT**, and compare what's actually published with Resend's value. Fix it, then click **Verify** again in Resend.

### New users are logged in without verifying

The `DEV ONLY` "log the new user straight in" block in `signup.js` wasn't deleted, or `markEmailVerified` is still there. Re-check [Part 5, File 1](#file-1-of-4-pagesapiauthsignupjs).

## Turning it off again

Revert the code changes from Part 5, for example by reverting that Git commit. The environment variables can stay, because they do nothing while the code is off.
