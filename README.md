# Oompa Loompa Wardrobe

A private wardrobe for two people. You photograph your clothes, the background disappears, and you mix outfits by hand on your phone. It runs in the browser, sits on the home screen like an app, and costs nothing.

There are two closets, Oompa and Loompa. Both people see and can change everything.

## Try it on your computer

You need [Node.js](https://nodejs.org) 24 or newer.

```
npm install
npm run dev
```

Open the address it prints. You get a demo closet with made-up clothes. Nothing in it is saved.

Other commands:

| Command | What it does |
|---|---|
| `npm test` | Runs the tests |
| `npm run typecheck` | Looks for mistakes in the code |
| `npm run build` | Builds the finished site in `dist` |

## First-time setup

Do these in order. Some steps only work after the one before.

**These must stay secret:** the password of your shared login, the Supabase secret key and the two upload tokens. Never put them in this repository, because everyone can read it. The Supabase *publishable* key is fine to share.

The finished site lives at `https://YOURNAME.github.io/oompa-loompa-wardrobe/`, so anyone who sees it also sees your GitHub name. Do not put other people's projects on the same GitHub name: sites that share it can read each other's saved logins.

### 1. Make the database

1. Make a free project at [supabase.com](https://supabase.com).
2. **Make the login first.** Open Authentication, then Users, then Add user. Choose one email and one password that you both use, and tick "Auto confirm user". **The password is the only lock on your closet and your photos.** Let your password manager make a long random one, and use it nowhere else.
3. Open Authentication, then Sign In / Providers, and turn off "Allow new users to sign up".
4. Look at Authentication, Users once more. **It must show only the login you just made.** Every account in that list becomes a member and can see and change everything. Delete any other.
5. In a terminal, in this folder, run the commands below. The project ref is the first part of your project's address: `https://REF.supabase.co`.

```
npx supabase login
npx supabase link --project-ref REF
npx supabase db push --remote
```

If it says "Create the shared login first", go back to step 2 and run `npx supabase db push --remote` again. The closet belongs to the accounts that exist at this moment. Any account made later can log in but has no access.

#### If you make a new login

When you delete the shared login and make a new one, the app says "This account has no access". To let the new one in, open the SQL Editor in Supabase and run this with your own email.

```sql
insert into members select id from auth.users where email = 'you@example.com';
```

#### If you lose a phone

1. Mark the phone as lost, or erase it, with Find My. What it saved for use without a connection stays on it until then.
2. In Supabase, open the SQL Editor and run `delete from members;`. This locks out every login at once, and deletes no clothes.
3. Make a new login with another email and a new password, and let it in with the line under "If you make a new login".
4. Make two new upload tokens (step 2 below), and put yours in the Shortcut.

### 2. Turn on uploading

1. Make two long random upload tokens, one for each phone. Run `openssl rand -hex 32` twice.
2. Make a file called `.env.server` in this folder. Git ignores it, so it stays on your computer.

```
INGEST_TOKEN_OOMPA=the first token
INGEST_TOKEN_LOOMPA=the second token
```

3. Send them to Supabase, then switch the upload function on.

```
npx supabase secrets set --env-file .env.server
npx supabase functions deploy ingest
```

New clothes wait at the top of the closet until you choose their type and color.

The upload function also needs your secret key. Supabase gives it to every function by itself, under the name `default`, so you normally do nothing. If you ever delete that key, uploads stop working until there is a new one called `default`.

#### Type and color

The phone sees by itself what new clothes are and which color they have, and puts them in the closet. The picture never leaves it for that. It uses [Marqo FashionSigLIP](https://huggingface.co/Marqo/marqo-fashionSigLIP) (Apache 2.0) with ONNX Runtime (MIT), in `public/recognizer`: about 70 MB, which a phone gets once, when the first new clothes come in. If a phone cannot do it, the clothes wait under "Check these". A wrong guess is changed on the item's page.

#### Google's labels instead (off)

The app can also let Google's Gemini guess the type and color. It is off, because of Google's rules for the free service. When this was written they said: not for private use, only for people of 18 or older, no apps for people in the UK, the EEA or Switzerland, and elsewhere your pictures may be looked at by people and used to improve Google's products. Read them first: [terms](https://ai.google.dev/gemini-api/terms).

To switch it on, add `GEMINI_API_KEY` and `GEMINI_MODEL` to `.env.server`, send it again, run `npx supabase functions deploy label-item`, and add the variable `VITE_LABELS` with the value `on` in step 3.

### 3. Put the app online

1. Make a public GitHub repository called `oompa-loompa-wardrobe`. Leave it empty: no README, no license. The name matters, because it is part of the app's address.
2. In the repository open Settings, then Pages. Under Source choose "GitHub Actions".
3. Open Settings, then Secrets and variables, then Actions, then the **Variables** tab. Add these two:
   - `VITE_SUPABASE_URL`: `https://REF.supabase.co`
   - `VITE_SUPABASE_KEY`: the **publishable** key, from Supabase under Settings, API Keys
4. Send the finished app there. In a terminal, in this folder, with your own GitHub name:

```
git remote add origin https://github.com/YOURNAME/oompa-loompa-wardrobe.git
git push -u origin main
```

GitHub does not take your password here. If it asks for one, install [GitHub Desktop](https://desktop.github.com), sign in there, add this folder and choose Publish or Push instead.

The Actions tab shows the tests running, then the app going online. If that tab stays empty, `main` does not hold the finished app yet.

If you see "Demo closet" on the finished site, one of the two variables is missing. Add it, then open the last run in the Actions tab and choose Re-run all jobs.

### 4. Put it on both phones

1. Open the app's address in Safari. Tap Share, then Add to Home Screen.
2. Open it from the home screen, log in, and choose who uses this phone.

### 5. Make the "Add to Closet" Shortcut

In the Shortcuts app on each iPhone, make a new Shortcut that accepts images from the share sheet. Add these steps:

1. Repeat with each item in the Shortcut Input.
2. Resize the image so its longest side is 1400.
3. Convert the resized image to JPEG. This is the **original**.
4. Remove the background from the resized image, with cropping **off**. This is the **cutout**.
5. Get contents of `https://REF.supabase.co/functions/v1/ingest`. Use the method POST, and add a header called `x-upload-token` with that phone's token. For the request body choose Form, with two file fields: `cutout` and `original`.
6. After the repeat, show a notification.

The token decides whose closet the clothes go to, not the profile chosen in the app.

### 6. Check that it is private

Add one photo first, so there is something to protect. Then run this with your own address and publishable key:

```
VITE_SUPABASE_URL=https://REF.supabase.co VITE_SUPABASE_KEY=your-publishable-key node tools/security-check.mjs
```

Every line should start with OK. It tries to look at everything like a stranger would, and never changes anything. Run it again whenever you change the database.

### 7. Turn on the daily backup

Do this before you add clothes you care about. Without it, the free database goes to sleep after a week without visitors, and there is no second copy of your photos.

1. Make a second GitHub repository. It must be **private**, because the photos of your clothes and your body sizes go in it. Photos of yourselves are never saved there. The job stops by itself if the repository is public.
2. Copy `backup/daily.mjs` from here to its top folder, and `backup/daily.yml` to `.github/workflows/daily.yml`.
3. In that repository open Settings, then Secrets and variables, then Actions.
   - On the **Variables** tab add `SUPABASE_URL`: `https://REF.supabase.co`
   - On the **Secrets** tab add `SUPABASE_SECRET_KEY`: the **secret** key, from Supabase under Settings, API Keys
4. Open the Actions tab, choose Daily, then Run workflow. Leave "Only say what would happen" ticked and read what it says.
5. Run it again with the box unticked. This saves the first backup. Look in the `photos` folder to see that your photo is there.

After that it saves a backup every day by itself. Then it removes what has been in Recently deleted for 30 days, but only things that are completely in the backup. Pictures of yourselves have no copy: when you delete one, or its outfit goes, it is gone. This job also removes any that were left behind.

If anything goes wrong, GitHub sends an email. Open the run it links to: it names every photo that could not be saved. If one of those photos is really gone, the email comes every day until you delete that item's row in Supabase (Table Editor, items). Check first that the photo is not on either phone.

### 8. Your own bodies on the 3D model (optional)

Without this, the model has an average body. Open the SQL Editor in Supabase and run this for each person, with your own numbers in meters. **Never put the numbers in this repository.**

```sql
update profiles set shape = '{"build": "man", "height": 0, "inseam": 0, "arm": 0, "shoulders": 0, "neckLength": 0, "neck": 0, "chest": 0, "waist": 0, "hip": 0, "thigh": 0, "calf": 0, "upperArm": 0, "wrist": 0, "head": 0, "foot": 0}'
where id = 'loompa';
```

Use `"woman"` for the other build. If a number is missing or cannot be right, the average body is used instead.

## Getting something back

- **Deleted by mistake:** open Recently deleted at the bottom of the closet. Everything stays there for 30 days.
- **Gone after 30 days:** the private backup repository still has it. The photos stay in `photos`. What was written about it is in `tables/items.json`: open that file, choose History, and pick a day before it was removed.
- **"The database may be asleep":** open the project in Supabase and press Restore.

## For developers

- The screens talk to one `Backend` (`src/data/backend.ts`). `supabaseBackend` is the real one. `memoryBackend` runs the demo and the tests.
- `supabase/migrations` holds the tables and access rules. The tests run the real file in a small database, so a wrong rule fails before it goes online.
