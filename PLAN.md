# Study Tool — Build Plan

AI study tool. One workflow:

```
Knowledge Base (docs) ─┐
                       ▼
Media (images/video) → EXTRACT questions → [user edits/approves] → ANSWER from KB
   → HUMANIZE (Walter Writes API) → REVIEW (AI fixes factual drift vs KB) → FINAL
```

Build milestone by milestone. Do not start a milestone until the previous one's acceptance criteria pass.

---

## Rules for Claude Code

- **Verify vendor APIs before writing integration code.** Fetch the current docs for Anthropic and Walter Writes. Do not guess field names, model IDs, or response shapes. If docs contradict this plan, follow the docs and update this file.
- All LLM outputs are structured JSON, validated with Zod. On validation failure: retry once with the error appended, then mark the stage `failed`.
- Model IDs come from env vars, never hardcoded.
- Every provider sits behind an interface so it can be swapped.
- TypeScript strict mode everywhere.

---

## Stack

| Layer | Choice |
|---|---|
| Monorepo | pnpm workspaces |
| Frontend | Next.js (App Router), Tailwind |
| Backend | NestJS |
| DB | Postgres + Prisma |
| Queue | BullMQ + Redis |
| Files | S3-compatible (SeaweedFS `weed mini` locally; MinIO's public images were discontinued) |
| Extraction, OCR, Answer, Review | Anthropic Claude via `@anthropic-ai/sdk` (prompt caching on KB). Gemini was dropped on 2026-12-05: its free tier allows 20 requests a day and billing wasn't an option. |
| Media prep | `sharp` for photos, `ffmpeg` for video frames and HEIC (installed in the Docker image) |
| Humanizer | Walter Writes API |
| Progress to UI | Server-Sent Events |
| Doc text extraction | `pdf-parse` (PDF), `mammoth` (DOCX), raw for TXT/MD |
| Diff view | `diff` (`diffWords`) |

### Pinned versions (set in M0)

- **Prisma 7**, not 8. The `prisma` CLI's `latest` tag points to an 8.0 release candidate that drops `prisma generate`; `@prisma/client` latest is 7. Prisma 7 needs `prisma.config.ts` and `@prisma/adapter-pg`.
- **TypeScript 6**, not 7. TS 7 (native) ships no compiler API, and Nest CLI 12 requires `typescript ~6.0`.
- **NestJS 12 is ESM-only**, so `apps/api` and `packages/shared` are ESM (`"type": "module"`, `.js` import suffixes, Prisma `moduleFormat = "esm"`).
- **pnpm 11** blocks dependency build scripts by default; approvals live under `allowBuilds` in `pnpm-workspace.yaml`.

### Structure

```
/
├─ apps/
│  ├─ web/            # Next.js
│  └─ api/            # NestJS
├─ packages/
│  └─ shared/         # Zod schemas, shared types, stage enums
├─ docker-compose.yml # postgres, redis, s3 (seaweedfs)
├─ .env.example
└─ PLAN.md
```

### `.env.example`

```
DATABASE_URL=postgresql://study:study@localhost:5432/study
REDIS_URL=redis://localhost:6379

S3_ENDPOINT=http://localhost:8333
S3_BUCKET=study-tool
S3_ACCESS_KEY=study-access
S3_SECRET_KEY=study-secret
S3_REGION=us-east-1
S3_PATH_STYLE=true

ANTHROPIC_API_KEY=
ANTHROPIC_MODEL=claude-sonnet-5-5
ANTHROPIC_OCR_MODEL=claude-haiku-5-5

WALTER_API_KEY=
WALTER_BASE_URL=https://developer-portal.walterwrites.ai
HUMANIZER_PROVIDER=walter

KB_MAX_TOKENS=150000
API_URL=http://localhost:4000
API_PORT=4000
WEB_URL=http://localhost:3000
LOG_FORMAT=pretty

APP_PASSWORD=
AUTH_SECRET=
AUTH_DISABLED=true
```

`HUMANIZER_PROVIDER` is `walter` or `manual`. `LOG_FORMAT` is `pretty` or `json`. `WEB_URL` can list several origins, comma-separated (all are allowed by CORS). `AUTH_DISABLED=true` skips the login locally and is refused when `NODE_ENV=production`; otherwise `APP_PASSWORD` (8+ chars) and `AUTH_SECRET` (32+ chars) are required. Hosts that set `PORT` override `API_PORT`. `S3_PATH_STYLE` is `true` for local SeaweedFS and Cloudflare R2. `ANTHROPIC_OCR_MODEL` (default `claude-haiku-5-5`) reads scanned PDFs; everything else uses `ANTHROPIC_MODEL`. Local video and HEIC support needs `ffmpeg` and `ffprobe` on the PATH.

One root `.env` (copied from `.env.example`) feeds docker-compose, the API, the Prisma CLI and the web app.

---

## Data model (Prisma)

```prisma
model KnowledgeBase {
  id        String       @id @default(cuid())
  name      String
  documents KbDocument[]
  jobs      Job[]
  createdAt DateTime     @default(now())
}

model KbDocument {
  id         String        @id @default(cuid())
  kbId       String
  kb         KnowledgeBase @relation(fields: [kbId], references: [id], onDelete: Cascade)
  filename   String
  mimeType   String
  s3Key      String
  text       String        // extracted plain text
  tokenCount Int
  createdAt  DateTime      @default(now())
}

enum JobStage {
  UPLOADED
  EXTRACTING
  AWAITING_REVIEW   // user edits/approves extracted questions
  ANSWERING
  HUMANIZING
  REVIEWING
  DONE
  FAILED
}

model Job {
  id         String        @id @default(cuid())
  kbId       String
  kb         KnowledgeBase @relation(fields: [kbId], references: [id])
  stage      JobStage      @default(UPLOADED)
  failedStage JobStage?
  error      String?
  media      MediaItem[]
  questions  Question[]
  createdAt  DateTime      @default(now())
  updatedAt  DateTime      @updatedAt

  @@index([createdAt])
}

model MediaItem {
  id       String @id @default(cuid())
  jobId    String
  job      Job    @relation(fields: [jobId], references: [id], onDelete: Cascade)
  order    Int
  filename String
  sizeBytes Int
  kind     String // "image" | "video"
  mimeType String
  s3Key    String
}

model Question {
  id         String  @id @default(cuid())
  jobId      String
  job        Job     @relation(fields: [jobId], references: [id], onDelete: Cascade)
  order      Int
  text       String
  options    Json?   // MCQ options if present
  sourceRef  String? // e.g. "video 00:42" or "image 2"
  answer     Answer?
}

model Answer {
  id              String   @id @default(cuid())
  questionId      String   @unique
  question        Question @relation(fields: [questionId], references: [id], onDelete: Cascade)
  original        String
  kbQuotes        Json     // string[]
  confidence      Float
  notInKb         Boolean
  humanized       String?
  humanizeStatus  String   @default("pending") // pending | done | skipped | failed
  humanizeTaskId  String?
  humanizeChunks  Json?
  humanizeError   String?
  final           String?
  corrections     Json?    // {before, after, reason}[]
}
```

---

## Pipeline

Each stage is a BullMQ processor. On completion it updates `Job.stage`, emits an SSE event, and enqueues the next stage. `AWAITING_REVIEW` is a manual gate: the next stage starts only when the user clicks "Approve questions".

### Stage 1 — KB ingest (synchronous, on upload)

1. Upload file → S3.
2. Extract text (`pdf-parse` / `mammoth` / raw).
3. Count tokens with Anthropic's token counting endpoint; store `tokenCount`.
4. If the KB's total tokens exceed `KB_MAX_TOKENS`, return a warning (RAG is out of scope for v1).

Scanned PDFs (fewer than half the pages have text) are read by Claude in the background instead: the document is stored with `status = processing`, a `kb-ocr` job splits the PDF into 5-page parts (4 at a time), sends each as a PDF document block to `ANTHROPIC_OCR_MODEL` (Haiku, effort `low`, structured `{pages: [{text}]}`), then sets `ready` or `failed`. A part whose output fails validation twice is split in half and retried. A failed document has a "Try again" button (`POST /kb/:id/documents/:docId/retry`) that re-reads the stored file. Only `ready` documents go into prompts, and a job can't be approved while a document is still `processing`.

### Stage 2 — EXTRACT (Claude)

- **Photos:** `sharp` turns each photo upright (EXIF), shrinks it to at most 2000 px, puts transparency on white and saves it as JPEG. HEIC/HEIF goes through `ffmpeg` first (sharp can't read it). The web page leaves HEIC out of its file filter so iPhones send JPEG.
- **Video:** Claude can't take video, so `ffmpeg` takes one frame per second (spaced wider for long videos, at most 100 frames), drops near-identical frames (`mpdecimate`), and shrinks them to at most 1280 px. Each frame is sent as an image after a `Frame at mm:ss:` label, and the prompt asks for each question once, with the timestamp where it is clearest as `sourceRef`.
- One request per media item to `ANTHROPIC_MODEL` at effort `medium`, with structured output from `ExtractedQuestions`, validated and retried once.
- `sourceRef` is stored as `<filename> · <ref from Claude>` (or just the filename).

```ts
// packages/shared
export const ExtractedQuestions = z.object({
  questions: z.array(z.object({
    text: z.string(),
    options: z.array(z.string()).optional(),
    sourceRef: z.string().optional(), // timestamp for video, "image N" for images
  })),
});
```

Prompt:

```
Extract every question, task, or prompt that a student is expected to answer from the media above.
Include multiple-choice options exactly as shown. Transcribe text exactly; do not paraphrase or answer.
If nothing answerable is present, return an empty list.
```

→ Save `Question` rows → stage `AWAITING_REVIEW`.

### Stage 3 — ANSWER (Claude)

- One call per question. The first runs alone so the KB cache is written once, then the rest run 3 at a time and read it (the review stage does the same).
- Build the KB block: all documents concatenated, each wrapped in `<document name="...">…</document>`. Put it in the system prompt with `cache_control: { type: "ephemeral" }` so later questions reuse the cache.
- Get JSON through structured outputs (`client.beta.messages.parse` + `output_config.format` via `betaZodOutputFormat`), not forced tool use: `tool_choice` `any`/`tool` returns a 400 on Sonnet 5.5 and Opus 5.5. The same applies to Stage 5. The schema:

```ts
export const AnswerOutput = z.object({
  answer: z.string(),
  kbQuotes: z.array(z.string()),   // verbatim quotes from KB supporting the answer
  confidence: z.number().min(0).max(1),
  notInKb: z.boolean(),
});
```

System prompt (after the KB block):

```
You answer study questions using ONLY the knowledge base above.
- Every claim must be supported by a verbatim quote from the knowledge base in kbQuotes.
- If the knowledge base does not contain the answer, set notInKb=true, give your best answer, and set confidence ≤ 0.3.
- For multiple-choice, state the chosen option first, then a brief justification.
- Write in clear prose paragraphs.
```

- After the call, check in code that each `kbQuotes` entry appears in the KB text (normalize whitespace and Unicode NFKC, so PDF ligatures like "ﬁ" match "fi"). Drop quotes that don't match and lower confidence by 0.2 for each one dropped.
- Requests send `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`), so a safety-classifier refusal is retried server-side on a fallback model. A refusal that survives that is returned as a 422 with its category.

### Stage 4 — HUMANIZE (Walter Writes)

Verified API facts (re-check the docs before implementing):

- `POST {WALTER_BASE_URL}/api/humanizer/`
- Header `X-API-Key` (key needs the `humanizer` scope)
- Body: `content` (string, **50–2,000 words**, required), `poll` (bool, default false), `callback_url` (optional, must be publicly routable), `webhook_secret` (optional)
- Sync responses return `status: "success"` with `result`. Async returns `status: "pending"` with `task_id`.
- Async status: `GET /api/jobs/{task_id}/`. **Confirm the response shape from the Async Jobs docs page before coding it.**
- Sync limit: 3 requests/min. Async: no time limit, but capped by credits and a per-plan pending-jobs limit.
- Out-of-bounds input → `400` with code `service_error`; no credits are charged.

Implementation:

```ts
interface ParaphraseProvider {
  submit(text: string): Promise<{ taskId: string }>;
  poll(taskId: string): Promise<{ status: "pending" | "done" | "failed"; result?: string }>;
}
```

- `WalterWritesProvider` uses async mode (`poll: true`), stores `humanizeTaskId`, and polls with a BullMQ delayed job (start at 5s, back off to 30s, give up after 10 min).
- **Word-count rules:**
  - Fewer than 50 words → `humanizeStatus = "skipped"`; `humanized = original`.
  - More than 2,000 words → split on paragraph boundaries into chunks of 2,000 words or fewer, humanize each, then join.
- Log `credits_remaining` from each response; show it in the UI header.
- Also build a `ManualProvider` (no-op that waits for the user to paste text), selectable from env, as a fallback.

As built (M4):

- The Walter docs pages refuse automated fetches (403), so the async job response shape is **unverified**. The parser accepts `result` as a string, or `result.humanized_text | humanized | output | text`. Anything else marks the answer failed with the keys it saw, so the real shape shows up on the card and in the logs. Check this on the first real run.
- Skipped answers keep `humanized` empty; review sets `final = original`.
- Chunks are packed by paragraph, then sentence, then word. A leftover chunk under 50 words is passed through unchanged.
- 429 and 5xx are retried up to 5 times (honours `Retry-After`). 400/422 fail that one answer and the job carries on. 401/403 fail the job with a clear message.
- In manual mode the job waits in `HUMANIZING` until every answer is pasted. A pasted answer is also accepted for a failed Walter answer while the job is still humanizing.

### Stage 5 — REVIEW (Claude)

Input per answer: `original`, `humanized`, `kbQuotes`, plus the cached KB block.

Output schema:

```ts
export const ReviewOutput = z.object({
  final: z.string(),
  corrections: z.array(z.object({
    before: z.string(),
    after: z.string(),
    reason: z.string(),
  })),
});
```

System prompt:

```
You are a factual reviewer. The HUMANIZED text is a paraphrase of the ORIGINAL answer.
Compare them against the knowledge base. Find any factual drift introduced by the paraphrase:
changed numbers or units, flipped negations, swapped or wrong technical terms, dropped qualifiers,
changed MCQ choice, added claims not in the original.

Fix ONLY those errors with the smallest possible edits to the HUMANIZED text.
Do NOT rewrite for style, do NOT revert correct paraphrasing, do NOT restore the original wording
unless needed to fix a fact. If there is no drift, return the humanized text unchanged with an empty corrections list.
```

- In code, check that each `correction.before` exists in `humanized`. If any doesn't, retry once.
- If `humanizeStatus = "skipped"`, skip review: `final = original`.

→ stage `DONE`.

---

## API (NestJS)

```
POST   /kb                          create KB {name}
GET    /kb                          list
GET    /kb/:id                      KB + documents (no text body)
POST   /kb/:id/documents            multipart upload → ingest
DELETE /kb/:id/documents/:docId

POST   /uploads                     {files: [{name, size}]} → one signed storage upload link per file
POST   /jobs                        {kbId, files: [{key, name}]} → checks the uploads, creates Job, enqueues EXTRACT
GET    /jobs/:id                    job + questions + answers
GET    /jobs/:id/events             SSE stream of {stage, progress, message}
PATCH  /jobs/:id/questions          replace question list (user edits)
POST   /jobs/:id/approve            AWAITING_REVIEW → enqueue ANSWER
POST   /jobs/:id/retry              re-run from the failed stage
PATCH  /answers/:id/humanized       ManualProvider: paste humanized text
GET    /jobs                        job history (latest 50)
GET    /humanizer                   provider, configured?, last known credits

POST   /auth/login                  {password} → {token, expiresAt}
GET    /auth/session                {authRequired}
```

Every route except `/health` and `/auth/*` needs `Authorization: Bearer <token>`. The SSE route also accepts `?token=` (EventSource can't send headers). Tokens are signed, last 30 days, and stop working if `APP_PASSWORD` or `AUTH_SECRET` changes. 20 wrong passwords in 15 minutes locks login for the rest of the window.

Uploads: images up to 20MB, videos up to 500MB. Job media goes from the browser straight to the bucket with signed PUT links (valid 1 hour, file size is part of the signature), so big phone videos never pass through the API. The API sets the bucket's CORS to `WEB_URL` on startup. `POST /jobs` then checks each object exists, reads its first 64 KB for magic bytes, and deletes the uploads if any file is rejected. KB documents (50 MB max, from a computer) still upload through the API.

---

## UI (Next.js)

- `/kb` — list KBs, create a KB, drag-drop document upload, per-document token count, total tokens vs `KB_MAX_TOKENS`.
- `/jobs/new` — pick a KB, drag-drop images/videos, submit.
- `/jobs/[id]`:
  - Stage stepper (Extract → Review questions → Answer → Humanize → Review → Done), live over SSE.
  - **Question review step:** editable list (edit text, delete, add, reorder) + "Approve" button.
  - **Answer cards**, one per question, with tabs: Original | Humanized | Final.
    - Final tab: word diff of humanized → final (`diffWords`), plus a corrections list with reasons.
    - Badges: `notInKb`, confidence, `humanizeStatus`.
    - "Copy final" button.
  - "Copy all finals" button (numbered).
- Header: Walter Writes credits remaining, Log out.
- `/login` — password form; any 401 sends the user here and back afterwards.
- Every page works at phone width (photos and videos are uploaded from a phone).

---

## Milestones

### M0 — Scaffold
pnpm monorepo, docker-compose (postgres, redis, s3), Prisma schema + migration, NestJS + Next.js boot, shared package wired up, `.env.example`.
**Accept:** `docker compose up` + `pnpm dev` runs both apps; `prisma migrate dev` succeeds.
**Status:** done 2026-12-04. `GET /health` checks the DB; the web home page shows API status via the shared `HealthResponse` schema.

### M1 — KB + text Q&A (core accuracy check)
KB upload/ingest; a temporary `/kb/:id/ask` endpoint + simple UI that runs Stage 3 on a typed question.
**Accept:** with real study material uploaded, 10 test questions answered correctly with valid `kbQuotes`; an out-of-scope question returns `notInKb: true`; the second question's response shows cache read tokens > 0.
**Status:** built 2026-12-04; acceptance waiting on an `ANTHROPIC_API_KEY` and real study material. Upload, extraction (PDF/DOCX/TXT/MD), storage, quote checking and all endpoints are verified with Claude swapped for a fake. The ask panel lives on `/kb/[id]`. Note: a KB smaller than the model's minimum cacheable prefix (about 1–4K tokens) will show 0 cache reads.

### M2 — Extraction
Jobs, media upload, the extractor for images and then video, the question review UI, the approve gate.
**Accept:** a screenshot with 5 MCQs extracts all 5 with exact options; a short video with on-screen questions extracts them with timestamps.
**Status:** built 2026-12-04 on Gemini, moved to Claude 2026-12-05; acceptance waiting on real screenshots/video. Photo prep, frame cutting and the request shapes are verified against a fake Claude server; the stage flow with a fake extractor.

### M3 — Answer stage in pipeline
BullMQ processors, SSE, answer cards (Original tab).
**Accept:** upload → approve → answers appear live; a failed job can be retried.
**Status:** built and verified with fake providers 2026-12-04 (SSE events for every stage, progress, retry from the failed stage).

### M4 — Humanize
`WalterWritesProvider` (async + polling), word-count rules, `ManualProvider`, credits display.
**Accept:** an answer of 50+ words returns humanized text; one under 50 words is marked skipped; one over 2,000 words is chunked and rejoined; a 400 error is shown on the card without crashing the job.
**Status:** built 2026-12-04 and all four checks pass against a fake Walter server; waiting on `WALTER_API_KEY` to confirm the real response shape.

### M5 — Review
Review stage, diff view, corrections list, copy buttons.
**Accept:** feed a hand-made humanized text with 2 planted errors (a changed number, a flipped negation) → both are corrected, nothing else changes, and corrections are listed.
**Status:** built 2026-12-04; flow verified with a fake reviewer. The planted-error test needs `ANTHROPIC_API_KEY` (use manual mode and paste the planted text).

### M6 — Hardening
Rate-limit handling + retries with backoff for all providers, upload validation, structured logging, job history list on the home page.
**Status:** done 2026-12-04. Claude SDK `maxRetries: 4`; Walter as above. Logs are JSON with `LOG_FORMAT=json`.

### M7 — Scanned PDFs
OCR for KB documents with no text layer, as described under Stage 1.
**Status:** done 2026-12-05, first on Gemini (3 real textbook pages read cleanly, tables included), then moved to Claude the same day. The Claude version is verified against a fake Claude server (chunking, retry-then-split, page order) and the flow with a fake OCR provider; a real run is waiting on the user.

### M8 — Login + hosting
One shared password, login page, deploy files (`Dockerfile`, `.dockerignore`, `apps/web/vercel.json`).
**Status:** done 2026-12-05. Checked in a production container: `AUTH_DISABLED` refused, wrong/tampered tokens rejected, CORS limited to `WEB_URL`, lockout after 20 failures. Pages checked at phone width.

---

## Deploy

Everything runs on free tiers:

| Piece | Host |
|---|---|
| Web app | Vercel, `https://autosol-gray.vercel.app` |
| API + worker (one Docker container) and Redis | Render, from `render.yaml` |
| Postgres | Neon |
| Files | Cloudflare R2 |

Vercel can't host the API: it caps request bodies at about 4.5 MB and can't run a background worker. Job media goes straight from the phone to the bucket, so a slow upload never ties up the API.

Render's free web service has 0.1 CPU and 512 MB, and sleeps after 15 minutes without requests. The first request after that takes about a minute while it wakes. Any open page keeps it awake, since the header's humanizer badge asks the API for credits once a minute. Free Render Redis keeps nothing on restart, but every job's state also lives in Postgres.

**Web (Vercel):** the project `autosol` builds from `main` with Root Directory `apps/web`. `vercel.json` installs and builds only the web app and the shared package. Its variables are `NEXT_PUBLIC_API_URL=https://autosol-api.onrender.com` and `ENABLE_EXPERIMENTAL_COREPACK=1` (so Vercel uses the pnpm version pinned in `package.json`). `NEXT_PUBLIC_API_URL` is baked in at build time, so redeploy after changing it.

**Database (Neon):** create a project in AWS Frankfurt. Use the direct connection string (pooling off), since `prisma migrate deploy` runs on every start.

**Files (Cloudflare R2):** create a bucket, then an R2 API token with Admin Read & Write, so the API can set the bucket's CORS rule on startup. `S3_ENDPOINT` is `https://<account id>.r2.cloudflarestorage.com`.

**API (Render):** New → Blueprint → pick the repo. Render reads `render.yaml`, creates the API service and Redis in Frankfurt, generates `AUTH_SECRET`, and asks for:
```
DATABASE_URL=<Neon direct connection string>
S3_ENDPOINT=https://<account id>.r2.cloudflarestorage.com
S3_BUCKET=<bucket name>
S3_ACCESS_KEY=<R2 access key id>
S3_SECRET_KEY=<R2 secret access key>
ANTHROPIC_API_KEY=
WALTER_API_KEY=
APP_PASSWORD=<8+ chars>
```
The service must be named `autosol-api` so its address matches `NEXT_PUBLIC_API_URL`. If the Vercel domain changes, update `WEB_URL` in `render.yaml` so login, CORS and bucket uploads accept it.

---

## Out of scope (v1)
- Multi-user (there is one shared password)
- RAG / embeddings (add when a KB exceeds `KB_MAX_TOKENS`)
- Audio-only uploads
