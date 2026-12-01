# Unified Cloud Explorer

A Windows 11-inspired SaaS cloud file explorer and email workspace for managing **Google Drive**, **Google Photos**, and **Gmail** across multiple connected Google accounts from a single unified interface.

## Key Capabilities

- **Windows 11 Explorer Shell**: Navigation pane (`Home`, `This PC`, `My Files`, `Pictures`, `Videos`, `Documents`, `Audio`, `Emails`, `Attachments`, `Favorites`, `Trash`, `Connected Accounts`, `API Management`, `Settings`), breadcrumb bar, unified search, and Light / Dark / System theme support.
- **Multi-Account Google OAuth 2.0 (PKCE)**: Connect multiple Google accounts with state/CSRF validation and an encrypted token vault (`AES-256-GCM`) stored server-side.
- **This PC & Storage Analytics**: Per-account Drive quota bars matching Windows File Explorer visual thresholds alongside aggregated workspace capacity breakdowns.
- **Drive Operations & Intelligent Upload Router**: Browse folders, preview/download/export Google Workspace docs, rename, star/favorite, trash/restore, permanently delete, and upload files via **Manual** or **Automatic** (largest live available quota) routing.
- **Media & Documents Libraries**: Paginated Pictures, Videos, Audio, and Documents views with Google Photos Picker import (`photoslibrary.readonly.mediaitems`) and authenticated media streaming proxy.
- **Gmail & Attachments Hub**: Read, compose/reply, star, archive, trash, and sanitize untrusted HTML email bodies in sandboxed iframes, plus a dedicated filterable Gmail Attachments explorer.
- **Unified Search (`/search`)**: Search across indexed files, emails, attachments, and connected accounts with date, category, and account filters.
- **Public REST API (`/api/v1/*`)**: Scoped Bearer / `x-api-key` authentication (`HMAC-SHA256` hashed storage), sliding-window rate limiting, and request telemetry in `api_logs`.

## Tech Stack

- **Framework**: Next.js 16.4.6 (App Router, Turbopack, Cache Components) & React 19
- **Styling**: Tailwind CSS v4 & Lucide Icons
- **Database & Auth**: Supabase PostgreSQL (RLS + safe SQL views) & Supabase Auth
- **External APIs**: Google Drive v3, Gmail v1, Google Photos Picker v1
- **Testing & Quality**: Vitest, TypeScript (`tsc --noEmit`), ESLint

## Security Architecture

- **Token Encryption**: Google `access_token` and `refresh_token` values are encrypted with `AES-256-GCM` (`TOKEN_ENCRYPTION_KEY`) before database storage and never returned to browser clients.
- **Credential Isolation**: Strict PostgreSQL Row-Level Security (`RLS`) plus `security_invoker` safe views (`connected_accounts_safe`, `api_keys_safe`) and revoked `anon`/`authenticated` grants on token/secret tables.
- **API Keys**: `uce_live_*` keys are hashed with `HMAC-SHA256` (`API_KEY_HMAC_SECRET`); raw keys are displayed only once upon issuance.
- **CSRF & Origin Checks**: Same-origin verification on state-changing browser routes and HTTP security headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Strict-Transport-Security`, restrictive `Content-Security-Policy` frame/form directives).
- **Email HTML Sanitization**: Server-side HTML sanitization with remote tracking pixels blocked by default and sandboxed iframe rendering.

## Local Setup

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   Copy `.env.example` to `.env.local` and set all required variables:
   - `NEXT_PUBLIC_APP_URL`
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`
   - 64-character hex cryptographic secrets: `TOKEN_ENCRYPTION_KEY`, `API_KEY_HMAC_SECRET`, `OAUTH_STATE_SECRET`
   - `WORKER_CRON_SECRET`
   - Optional distributed rate limiting: `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`

3. **Apply Supabase migrations**:
   Apply the SQL migrations in [`supabase/migrations/`](./supabase/migrations/) (`0001_initial_schema.sql` through `0005_safe_views_column_grants.sql`) to your Supabase project (see [`supabase/README.md`](./supabase/README.md)).

4. **Start the development server**:
   ```bash
   npm run dev
   ```

## Scripts

- `npm run dev` — Start local Next.js development server
- `npm run build` — Build optimized production bundle
- `npm run start` — Start production Next.js server
- `npm run typecheck` — Run TypeScript compiler checks (`tsc --noEmit`)
- `npm test` — Execute Vitest unit test suite
- `npm run lint` — Run ESLint checks

## Public REST API (`/api/v1/*`)

Authenticate requests using `Authorization: Bearer uce_live_...` (or `x-api-key`). Manage keys and inspect request logs at `/api-management`.

| Method | Endpoint | Required Scope | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/accounts` | `read:accounts` | Connected Google accounts |
| `GET` | `/api/v1/storage` | `read:storage` | Aggregated & per-account storage quota stats |
| `GET` | `/api/v1/files` | `read:files` | Paginated Drive & Photos files |
| `GET` | `/api/v1/files/:id` | `read:files` | File metadata or `?download=true` stream/export |
| `POST` | `/api/v1/files/upload` | `write:files` | Intelligent multipart upload to Google Drive |
| `GET` | `/api/v1/pictures` | `read:files` | Paginated image & picture files |
| `GET` | `/api/v1/videos` | `read:files` | Paginated video files |
| `GET` | `/api/v1/documents` | `read:files` | Paginated document files |
| `GET` | `/api/v1/emails` | `read:emails` | Paginated Gmail messages |
| `GET` | `/api/v1/emails/:id` | `read:emails` | Full Gmail message with sanitized HTML & attachments |
| `GET` | `/api/v1/attachments` | `read:attachments` | Paginated indexed Gmail attachments |
| `GET` | `/api/v1/search` | `read:search` | Unified search across files, emails, attachments, accounts |
| `GET` | `/api/v1/recent` | `read:files` | Recent Drive files, app uploads, and optional emails |

## Connecting to Your Platform or Website

External websites, SaaS apps, internal dashboards, and scripts connect to Unified Cloud Explorer through your scoped REST API keys (`/api/v1/*`). Always keep API keys on your backend server — **never embed `uce_live_*` keys in client-side browser JavaScript**.

1. **Connect & sync Google accounts**: Sign in to Unified Cloud Explorer, open `/accounts`, connect one or more Google accounts, and run an initial sync.
2. **Generate a scoped API key**: Open `/api-management`, choose a descriptive key name, select only the scopes your integration needs (for example `read:files` and `write:files`), set a per-minute rate limit, and copy the generated `uce_live_…` key once.
3. **Store credentials on your platform's server**:
   ```env
   UCE_BASE_URL=https://your-explorer-domain.com
   UCE_API_KEY=uce_live_your_secret_key
   ```
4. **Call `/api/v1/*` from your website backend or API proxy**:

   ```ts
   // Example: Server-side route in Next.js / Node.js (never call directly from browser with raw key)
   const response = await fetch(`${process.env.UCE_BASE_URL}/api/v1/files?limit=20`, {
     headers: {
       Authorization: `Bearer ${process.env.UCE_API_KEY}`,
     },
     cache: "no-store",
   });

   if (response.status === 429) {
     const retryAfter = response.headers.get("Retry-After") ?? "60";
     throw new Error(`Rate limited. Retry in ${retryAfter}s.`);
   }

   const data = await response.json(); // { files, total, limit, offset }
   ```

   **Upload a file from your backend (`write:files` scope required)**:
   ```ts
   const form = new FormData();
   form.append("file", fileBlob, "report.pdf");
   form.append("mode", "auto"); // Picks the connected Google account with the most free space

   const uploadRes = await fetch(`${process.env.UCE_BASE_URL}/api/v1/files/upload`, {
     method: "POST",
     headers: {
       Authorization: `Bearer ${process.env.UCE_API_KEY}`,
     },
     body: form,
   });
   ```

5. **Monitor & rotate keys**: Inspect live latency, status codes, and last-used timestamps in `/api-management` (or `audit_logs` in `/settings`). Every response includes `X-RateLimit-Limit` and `X-RateLimit-Remaining` headers (`Retry-After` on `429`). Revoke unused or compromised keys in one click.
