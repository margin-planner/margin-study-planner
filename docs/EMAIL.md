# Sign-in emails

**Status: not set up.** Until it is, the public can't sign in. Checked in the live project on 21 December 2026:

| Setting | Now | Needed |
|---|---|---|
| Sender | Supabase's built-in one: only writes to members of the Supabase team, 2 emails an hour | A custom sender (SMTP) |
| Email text | Supabase's default, which has a link but no code. Can't be edited without a custom sender | `supabase/emails/sign-in-code.html` |
| Code length | 8 digits | 6 (Margin accepts 6 to 10, so nothing breaks in between) |
| Code lifetime | 3600 seconds | 600 |
| Site URL | the live address | the same, or your own domain later |
| Redirect URLs | the live address and localhost | the same |

## What you need
- **A domain you control.** The `vercel.app` address can't be used for email. A subdomain of a domain you already
  own works, for example `mail.example.com`, so buying one may not be necessary.
- **An email service.** Resend's free plan allows 100 emails a day, 3,000 a month and 3 domains (checked 21 December 2026).
  Brevo and Amazon SES would also work; the steps are the same.

## Which sender
Margin doesn't care: Supabase needs a host, a port, a user name, a password and a sender address. Limits change, check them on the provider's page.

| | Host, port, user name | Needs a domain | Good for |
|---|---|---|---|
| Resend | `smtp.resend.com`, 465, `resend` | Yes | The launch. Steps below |
| Brevo | from its SMTP page | Better with | The same |
| Amazon SES | from its SMTP page, per region | Yes | Large numbers, more work |
| A Gmail address made for Margin, with an "app password" | `smtp.gmail.com`, 465, the address | **No** | Trying it with a few people. Low daily limit, looks less serious, can be blocked: not for a public launch |

Margin itself needs no setting or environment variable for email: it all lives in Supabase. There are no passwords, so there is no password-reset email. One text serves both
confirming a new address and signing in.

## Steps, with Resend as the example
1. **Resend → Domains → Add domain:** enter the subdomain, e.g. `mail.example.com`. Turn click and open tracking **off**.
2. **DNS, where the domain is managed:** copy the records exactly as Resend shows them. Expect this shape, but use Resend's values:

   | Type | Name | Purpose |
   |---|---|---|
   | MX | `send.mail` | Bounces |
   | TXT | `send.mail` | SPF: who may send (starts with `v=spf1`) |
   | TXT | `resend._domainkey.mail` | DKIM: the signature |
   | TXT | `_dmarc.mail` | DMARC. Start with `v=DMARC1; p=none; rua=mailto:YOU@example.com`; after two weeks without problems use `p=quarantine` |

   Add nothing at the root of the domain, so existing email there is not affected. Wait until Resend says "Verified".
3. **Resend → API Keys:** a key with **Sending access** only, for this domain only. Treat it like a password: it goes
   into Supabase and nowhere else. Never in this repository, in Vercel or in a chat.
4. **Supabase → Authentication → Emails → SMTP Settings:**

   | Field | Value |
   |---|---|
   | Sender email | `signin@mail.example.com` |
   | Sender name | `Margin` |
   | Host | `smtp.resend.com` |
   | Port | `465` |
   | Username | `resend` |
   | Password | the API key |

5. **Emails → Templates:** put `supabase/emails/sign-in-code.html` into both **Magic link or OTP** and **Confirm sign up**, with the subject from its first lines.
6. **Sign In / Providers → Email:** OTP length `6`, OTP expiration `600`.
7. **Rate Limits:** emails per hour starts at 30 with a custom sender. 60 is a reasonable start; Resend's free plan stops at 100 a day.

## What you need at hand
| | From | Goes to |
|---|---|---|
| A domain, access to its DNS | You | The email service |
| Three to four DNS records (step 2) | Email service | DNS |
| One API key, sending only, this domain only | Email service | Supabase, typed by you |
| Login of an owner | – | Supabase |

## When emails fail
| | What people see | What to do |
|---|---|---|
| The service is down or the key is wrong | "Something went wrong while signing in". Whoever is signed in goes on working; guests too | Supabase → Logs → Auth; the service's log; a new key |
| Limit reached | "Too many emails or tries just now. Please wait a few minutes" | Raise the limit in Supabase, or the plan |
| It lands in spam | Nothing arrives | SPF, DKIM, DMARC must say PASS; ask people to look in spam |
| Wrong address typed | Nothing arrives | "Use another email" |
| The free Supabase project is paused | "Couldn't reach the sign-in service" | Dashboard → Restore |

**Deleting an account** needs an email too (a fresh code). While emails don't work nobody can delete their account themselves; an owner can do it in Supabase → Authentication → Users, which also removes all their data.

## Before opening it to everybody
- Anyone can type any address, and each try costs one of the emails of that hour. Supabase allows one email per address and minute, and the hourly limit protects the bill, but somebody could use it up for all.
  If that happens: Supabase → Authentication → Attack Protection → CAPTCHA. **Don't switch it on before Margin supports it:** it would stop every sign-in.
- Keep "Allow new users to sign up" on: a first sign-in creates the account.

- **Keep "Confirm email" on.** Margin has no passwords, but Supabase's email sign-in also answers direct password sign-ups. With confirmation on, such an account can't be used until its
  owner confirms the address, and Supabase then discards the stranger's password (read in the source of Supabase Auth, 21 December 2026).

## What Margin doesn't have
Google sign-in, passwords and password reset don't exist in Margin, on purpose: a code by email covers signing up, confirming the address, signing in and getting back in. So there is nothing to set up for them.
Leave the other providers in Supabase off.

## Check it
Sign in with a Gmail, an Outlook and a school address that have never used Margin. The code should arrive within a
minute and not in spam. In Gmail, "Show original" should say PASS for SPF, DKIM and DMARC. A wrong code must be refused, and an old one after 10 minutes.

## How sign-in works
Codes are typed into Margin and checked by Supabase; they work once. Links from older emails still work in the browser
that asked for them. The sign-in is kept in the browser's storage and renewed by itself. Signing out removes it together
with the account's data on that device. Deleting an account needs a fresh code from the last 15 minutes, checked by the database.
