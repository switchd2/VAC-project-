# DigestPDF Portal (Next.js + Supabase + Vercel)

A web portal for **DigestPDF** that lets you upload PDFs (up to 20 MB) directly to **Supabase Storage**, run single-turn grounded summaries via the **Gemini Interactions API** (`gemini-helium` default, `gemini-3.5-flash-lite` fast mode), deterministically verify page citations, and browse/search/export every report stored in **Supabase Postgres**.

## 1. Set Up Supabase (One Time)

You can push the included migration with the Supabase CLI **or** paste it directly into the Supabase SQL Editor.

### Option A — Supabase CLI (via `npx`)
```powershell
npx supabase login
npx supabase link --project-ref icftlaitoudqpdlvhxzw
npx supabase db push
```

### Option B — Supabase Dashboard SQL Editor
Open your project → **SQL Editor** → paste and run [`../supabase/migrations/20261224000001_init_digestpdf.sql`](../supabase/migrations/20261224000001_init_digestpdf.sql).

This creates:
- `public.pdf_summaries` table with Row Level Security (RLS) policies.
- Private Storage bucket `digestpdf-files` (PDF-only, 20 MB max) with RLS policies.

> **Production tip:** The default migration uses workspace-wide RLS policies so the publishable key works immediately. For multi-user deployments, enable Supabase Auth, add a `user_id uuid references auth.users(id)` column, and scope policies with `auth.uid() = user_id`.

## 2. Configure Environment Variables

Copy `.env.example` to `.env.local` (never commit `.env.local`):

```env
NEXT_PUBLIC_SUPABASE_URL=https://icftlaitoudqpdlvhxzw.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key_here
GEMINI_API_KEY=your_gemini_api_key_here
```

## 3. Run Locally

```powershell
cd web
npm install
npm run dev
```

Open `http://localhost:3000`. You can:
- Check the live Supabase DB / Storage / Gemini status banner at the top.
- Upload a PDF (saved directly to Supabase Storage to avoid Vercel's 4.5 MB body limit).
- Or switch to **Import CLI JSON** to store any `reports/*_summary.json` produced by the Python CLI.

## 4. Deploy to Vercel

1. Push the repository to GitHub/GitLab/Bitbucket.
2. Import the repository in **Vercel** and set **Root Directory** to `web`.
3. Add these Environment Variables in **Project Settings → Environment Variables**:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `GEMINI_API_KEY` *(server-only — do **not** prefix with `NEXT_PUBLIC_`)*
4. Deploy.

For full requirements, CLI upload commands, environment variable scopes, and a post-deploy checklist, see [`VERCEL_DEPLOYMENT.md`](VERCEL_DEPLOYMENT.md).

