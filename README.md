# Ampere Team Assistant

Internal site for Ampere Electric in Las Vegas. Staff ask company questions, keep a shared knowledge base, and look up the current ServiceTitan price book. Answers come only from those two sources. If a question is not written down, the assistant says so and logs it for a manager.

## What is different from the old Claude version

- Every signed-in person can add and edit articles. The **Add article** button is on the Knowledge base tab. Editing does not change the original author (`Added by`).
- Managers and the owner can delete articles, and they can see and clear **Unanswered questions**.
- Only the owner can upload a new price book.
- A **Bots** category is seeded from [`seed/bots.json`](seed/bots.json), one article per bot, titled “What does the &lt;name&gt; bot do?”
- The price book tab is seeded from the Dec 11, 2026 export: **609 active services** and **8 active discounts**. Inactive rows are left out.
- Gina and Christine are not in the seed. [`seed/bots.json`](seed/bots.json) lists them under `omitted` with the reason. The “not Ampere” bots are omitted the same way.

You need **Node.js 22** or newer.

## Try it on your computer before Supabase

```bash
npm install
npm test
npm run dev
```

Open http://localhost:3000. Until the Supabase variables below are set, the sign-in page asks for a name and a role. That sign-in stays on this computer. It is how you click through the three tabs. Do not put the site on the internet in this mode. On Vercel, without Supabase, the page says setup is still needed instead of offering this sign-in.

The first visit loads the cleaned knowledge base (63 articles, including 25 bots) and the 609 active services into `.data/assistant.db`. That folder is not part of git.

`npm run seed:local` deletes that local database and loads the seed again. Stop `npm run dev` first. This wipes articles you added on this computer.

## 1. Create the Supabase project

1. Go to [supabase.com/dashboard](https://supabase.com/dashboard) and create a project.
2. Open **SQL Editor → New query**.
3. Paste the entire file [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) and run it. You can run that file again later; it replaces its policies and triggers.
4. Open **Authentication → Sign In / Providers** (the label is **Providers** on older projects).
   - Turn **Email** on. Password sign-in is allowed by default; leave it on. Leave magic link / email OTP on if it is a separate switch. **Confirm email** can stay on: a new account gets one confirmation message, then the person signs in with a password. Turn it off only if you want new accounts to sign in immediately. People who already joined with a magic link can add a password from **Set password** in the header. People who are signing in for the first time need to be allowed to create an account, otherwise nobody can get in. New accounts are employees until you change the role in step 6.
   - Google is optional. The steps are in the next section.
5. Open **Authentication → URL Configuration**.
   - **Site URL:** `http://localhost:3000` while you are testing. Change it to the Vercel URL after deploy.
   - **Redirect URLs**, add all of these:
     - `http://localhost:3000/auth/callback`
     - `http://localhost:3000/auth/reset`
     - `https://YOUR-APP.vercel.app/auth/callback`
     - `https://YOUR-APP.vercel.app/auth/reset`
6. Open **Project Settings → API**. Copy the **Project URL** and the **anon public** key. Also copy the **service_role** key for the seed command only. The service role bypasses the database rules. Do not put it in the browser, and the running website does not need it.

## 2. Environment variables

Create `.env.local` in this folder (same names on Vercel, except you can skip the service role key):

```bash
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
XAI_API_KEY=your_xai_key
```

Optional:

```bash
XAI_MODEL=grok-4.7
ALLOWED_EMAIL_DOMAIN=amperelasvegas.com,ampereelectricnv.com
```

`XAI_MODEL` defaults to `grok-4.7`. `ALLOWED_EMAIL_DOMAIN`, when set, allows only those email domains at sign-in. Separate more than one with commas, as in `amperelasvegas.com,ampereelectricnv.com`. Leave it empty to allow every domain.

Get an xAI key from [console.x.ai](https://console.x.ai). The ask route reads `XAI_API_KEY` on the server. Nothing in the browser can see it. Restart `npm run dev` after you add the key. Without the key, the Knowledge base and Price book still work, and Ask says the assistant is unavailable.

## 3. Load the articles and the price book

```bash
npm run seed:supabase
```

That inserts 63 articles and 609 services when those tables are empty. If they already have rows, the command stops and changes nothing.

```bash
npm run seed:supabase -- --bots
```

Deletes and reinserts only the **Bots** category from `seed/bots.json`. Other articles and the price book stay.

```bash
npm run seed:supabase -- --force
```

Deletes every article and every service, then loads the seed again. This removes edits people have made. Use it only when you mean to.

Then:

```bash
npm run dev
```

Sign in with your email and password. **Email me a sign-in link** still works, and so does Google. The name you type when you create an account, or when you use a magic link, is stored on articles you add. Google sign-in uses the name on the Google account. If you already signed in with a magic link, open the app and choose **Set password** in the header (next to Sign out). That page is `/account`.

## 4. Google sign-in

1. In Google Cloud Console, create an OAuth client ID of type **Web application**.
2. On the Supabase Google provider page, copy the callback URL. It looks like `https://YOUR_PROJECT.supabase.co/auth/v1/callback`. Put that in Google as an **Authorized redirect URI**.
3. Paste the Google client ID and secret into Supabase → Authentication → Google, and turn the provider on.
4. The sign-in page shows **Continue with Google**.

## 5. Make someone a manager or the owner

Roles are not chosen on the website. After the person has signed in once (so their row exists), open the Supabase **SQL Editor** and run one of these. Change the email.

Owner (ask, add, edit, delete, unanswered questions, upload a price book):

```sql
update public.profiles
set role = 'owner'
where email = 'you@amperelasvegas.com';
```

Manager (everything an employee can do, plus delete articles and clear unanswered questions):

```sql
update public.profiles
set role = 'manager'
where email = 'manager@amperelasvegas.com';
```

Back to a normal employee:

```sql
update public.profiles
set role = 'employee'
where email = 'person@amperelasvegas.com';
```

Sign out and sign in again if the header still shows the old role. The header shows Employee, Manager, or Owner next to the name.

## 6. Deploy on Vercel

1. Push this repository to GitHub or Origin.
2. In Vercel, **Add New → Project** and import it. Framework preset: **Next.js**. Set the Node.js version to **22**.
3. Add these environment variables:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `XAI_API_KEY`
   - `XAI_MODEL` if you do not want the default `grok-4.7`
   - `ALLOWED_EMAIL_DOMAIN` if you want to limit sign-in. Comma-separated, for example `amperelasvegas.com,ampereelectricnv.com`
4. Deploy.
5. Copy the Vercel URL into Supabase **Site URL**, and add `https://YOUR-APP.vercel.app/auth/callback` and `https://YOUR-APP.vercel.app/auth/reset` to **Redirect URLs**.
6. Sign in once, then run the owner SQL in step 5.

Leave `SUPABASE_SERVICE_ROLE_KEY` off Vercel. Seed from your computer.

## How the three tabs behave

**Ask.** Suggested questions fill the box. Enter sends, Shift+Enter adds a line, Stop cancels a reply that is still coming in. The model only sees the knowledge base (capped at 48,000 characters) and the top price-book matches for that question. Prices are quoted as listed, including the member price, and the reply says the final price comes from the technician’s estimate. A member price under half the regular price is marked **Check member** in the price book and called out in the answer. If the reply starts with `[NO_ANSWER]`, that token is hidden, the question is logged, and the screen says **Logged for a manager to answer**.

**Knowledge base.** Filter matches the title, category, and answer. **Add article** is available to every signed-in person. Title is required (120 characters), category is optional (40), the answer is required, and source is optional (300) — “who approved it, or a link”. Delete asks you to tap again. Managers see **Unanswered questions** under the list. **Write answer** opens Add article with that question as the title and clears the question after a successful save.

**Price book.** Search requires every word to appear in the code, name, category, or description. The category menu filters further. Sixty rows show at a time, then **Show more** adds 100. A row opens the description and warranty. Discounts sit under the table (`Military · 5%` and the rest).

### Uploading a price book

The owner’s **Upload new price book** button accepts `.xlsx` and `.csv`.

- ServiceTitan `.xlsx` must contain a **Services** sheet. If it does not, the message is: “This file has no Services sheet. Export the full price book from ServiceTitan.” Inactive rows (`Active` not 1/true) are skipped. `UseStaticPrice` = 1 uses `StaticPrice` and `StaticMemberPrice`. Otherwise the price is `DynamicPrice(ReadOnly)` and there is no member price. The category is the first line of `Category.Name` with `(TPT)` removed. Descriptions are stripped of HTML and cut at 400 characters. The warranty boilerplate “On all Equipment And Labor Unless Specifically Stated by the Manufacturer.” is removed. **DiscountsAndFees** is optional. If that sheet is missing, the discounts already in the app stay. If the sheet is present, its active rows replace the discounts.
- The Dec 11 `.csv` shape (`Code`, `Display Name`, `Price`, `Member Price`, `Active`, …) replaces services and keeps the current discounts. In that file an unset member price is stored as `0`, so member `0` is shown as a dash. A list price of `$0.00` is still shown as `$0.00`. There are 35 of those, including Tesla PowerWall, E1123 Perform Generator Maintenance-E, and Qmerit Lyriq. Forty-one active services have a blank category and show as **Uncategorized**. Of the services that have a non-zero price, 374 have no member price.
- A discounts CSV (it has **Amount Type** and **Amount**, and no **Price** column) updates discounts only. `Percentage` amounts are multiplied by 100, so `0.05` becomes 5%.

The screen says **Reading…**, then **Saving part 1 of N…**, and finishes with **Price book updated: N services from &lt;file name&gt;.** The new file replaces the services. It does not merge with the old ones.

The export date is read from names like `Pricebook_2026-11-02T10_17_55.xlsx` or `Ampere_Pricebook_services_2026-12-11.csv`.

## Replacing the bot descriptions

Edit the `bots` array in [`seed/bots.json`](seed/bots.json). Each entry is a `name` and a `summary`. Do not invent a job: if it is not documented, set `summary` to `Job not documented yet.` Then run:

```bash
npm run seed:supabase -- --bots
```

`closingNote`, `source`, `addedByName`, and `updated` apply to every bot article. `omitted` is documentation for people reading the file. Those names are not imported.

## Cleanup already applied to the 40 exported articles

- Removed **DO WE WORK IN THE RAIN?** (category TEST).
- Two “mobile homes” articles: kept the Nov 30, 2026 version, which includes the RV rule, and dropped the Sep 30 duplicate.
- `customer service` and `Customer service` are stored as **Customer Service**.
- The articles that had no category (appliance repair, track lighting, Pioche, Reno, and the drywall referral) are filed under **Customer Service**, with the other “do we do this / who do we refer” answers.

## When something fails

| What you see | What to check |
|---|---|
| Still connecting to the knowledge base… | The SQL file has not been run, or the Supabase URL / anon key is wrong. |
| The assistant is unavailable right now. | `XAI_API_KEY` is missing or the xAI request failed. It has to be set on the server, then restart or redeploy. |
| Your session expired. Sign in again. | The sign-in cookie is gone. Sign in again. |
| Too many questions at once. Wait a minute and try again. | More than 20 questions in a minute from the same person. |
| That question couldn't be answered. Try rewording it. | The model host refused the question. |
| No Upload new price book button | The account is not an owner. Run the SQL in step 5. |
| No Unanswered questions section | The account is an employee. Managers and the owner see it. |
| Price book says no services yet | Run `npm run seed:supabase`. |
