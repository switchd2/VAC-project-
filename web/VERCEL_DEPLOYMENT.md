# Vercel Deployment Guide — DigestPDF Portal

Everything in `web/` is pre-configured for direct deployment to **Vercel** (Next.js 15 App Router + Supabase + Gemini Interactions API).

> **Deploy only the `web/` app.** The Python CLI in `src/` is not deployed to Vercel.

---

## 1. Prerequisites

1. **Supabase project migrated (one-time)**
   - Run the migration in [`../supabase/migrations/20261224000001_init_digestpdf.sql`](../supabase/migrations/20261224000001_init_digestpdf.sql) via the **Supabase SQL Editor** or CLI:

     ```powershell
     npx supabase login
     npx supabase link --project-ref icftlaitoudqpdlvhxzw
     npx supabase db push
     ```

   - This creates the `public.pdf_summaries` table and private `digestpdf-files` Storage bucket (PDF-only, 20 MB cap).
2. **Gemini API key** from Google AI Studio (`GEMINI_API_KEY`).
3. **Vercel account** (Hobby or Pro).

---

## 2. Environment Variables (Set in Vercel)

Configure these in **Vercel Project Settings → Environment Variables** (enable for **Production**, **Preview**, and **Development**):

| Variable | Required | Exposure | Description |
| :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Browser + Server | Your Supabase project URL (`https://<project-ref>.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Browser + Server | Your Supabase publishable key (`sb_publishable_...`). Legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY` is also accepted as a fallback. |
| `GEMINI_API_KEY` | Yes (for live PDF summarization) | **Server only** | Google Gemini API key. **Never** prefix with `NEXT_PUBLIC_`. |
| `SUPABASE_SECRET_KEY` | Optional | **Server only** | Only needed if you later restrict RLS policies to authenticated users. Legacy `SUPABASE_SERVICE_ROLE_KEY` is also accepted. |

> Never upload `.env` or `.env.local` files. Both `web/.vercelignore` and `web/.gitignore` exclude them automatically.

---

## 3. Deployment Files Already Prepared

| File | Purpose |
| :--- | :--- |
| `web/vercel.json` | Locks framework to `nextjs`, `installCommand` to `npm ci`, and `buildCommand` to `npm run build`. |
| `web/.vercelignore` | Excludes `.env*`, `node_modules`, `.next`, caches, and logs on direct CLI uploads. |
| `web/.gitignore` | Keeps `web/` safe as a standalone Git repo (ignores `.env*`, `.vercel/`, build artifacts). |
| `../.vercelignore` | Protects against accidental CLI uploads from the repository root (excludes Python files & secrets). |
| `web/next.config.ts` | Adds production security headers (`nosniff`, `DENY` framing, `Referrer-Policy`, `Permissions-Policy`) and disables `X-Powered-By`. |
| `web/package.json` | Declares `"engines": { "node": ">=22.0.0" }` to match `@types/node` and Next.js 15 support locally and on Vercel. |
| `web/src/app/api/summarize/route.ts` | Configures `runtime = "nodejs"` and `maxDuration = 60` (per Vercel's App Router recommendation). |

---

## 4. Deploy to Vercel (Choose One Method)

### Option A — GitHub / GitLab / Bitbucket Import (Recommended)

1. Push the repository to your Git provider (make sure `.env.local` is not committed).
2. Open the **Vercel Dashboard → Add New → Project** and import your repo.
3. Under **Configure Project**:
   - **Framework Preset:** `Next.js`
   - **Root Directory:** **`web`** *(important!)*
   - **Install Command:** `npm ci` *(auto-read from `web/vercel.json`)*
   - **Build Command:** `npm run build` *(auto-read from `web/vercel.json`)*
4. Add the Environment Variables from Section 2.
5. Click **Deploy**.

### Option B — Direct Upload via Vercel CLI

Run from the `web/` directory:

```powershell
cd web
npx vercel login
npx vercel link
```

Add your environment variables to Vercel (you will be prompted to paste each value securely):

```powershell
npx vercel env add NEXT_PUBLIC_SUPABASE_URL production
npx vercel env add NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY production
npx vercel env add GEMINI_API_KEY production
```

*(Repeat with `preview` if you want preview deployments connected too.)*

Then deploy to production:

```powershell
npx vercel --prod
```

---

## 5. Post-Deployment Verification Checklist

1. Open `https://<your-app>.vercel.app/api/health` and confirm:
   - `"ok": true`
   - `"supabaseConfigured": true`
   - `"dbReady": true`
   - `"storageReady": true`
   - `"geminiConfigured": true`
2. Open the homepage and verify the green **Connected to Supabase** banner appears.
3. Upload a small test PDF (e.g., `../sample_data/sample.pdf`) and confirm:
   - It uploads directly to Supabase Storage.
   - Gemini returns a validated `PdfSummary` with page citations.
   - The saved report loads at `/summaries/<id>`, downloads Markdown/JSON, and opens the signed PDF link.

---

## 6. Vercel Limits & Production Notes

- **4.5 MB request body limit (already solved):** The browser uploads PDFs directly to Supabase Storage (`digestpdf-files`) and only sends JSON metadata to `/api/summarize`, so PDFs up to **20 MB** work cleanly on Vercel Hobby and Pro.
- **Function timeout:** `/api/summarize` sets `export const maxDuration = 60` (supported on Vercel Hobby with Fluid Compute and on Pro/Enterprise).
- **Large PDFs (15–20 MB):** Sent via the Gemini Files API and deleted in a `finally` block.
- **Security before public launch:** The default SQL migration uses workspace-wide RLS policies so the publishable key works immediately. For multi-user public deployments, enable **Supabase Auth**, add a `user_id` column to `public.pdf_summaries`, and scope RLS policies with `auth.uid() = user_id`.
- **Note on `npm run lint`:** `eslint` is not bundled in `web/package.json` to keep installs light; Vercel builds run TypeScript validation (`tsc`) during `next build` automatically.
