# Wedding Guest Management & Digital Concierge

One app with two faces:

- **Organiser portal** (`/admin`) — guests & families, RSVPs, travel and pickups, hotels and room allocation, functions, important contacts, WhatsApp invitations and reminders, AI RSVP phone calls, reports and Excel exports, wedding settings.
- **Guest portal** (`/invite`) — a personal digital invitation opened from a WhatsApp link: RSVP per function, travel details, hotel and room, schedule (with calendar download), contacts and the family's own details.

Built with Next.js 16 (App Router, Server Actions), MongoDB and Tailwind CSS 4.

---

## Run it locally

Prerequisites: Node.js 20+ and a MongoDB database that runs as a replica set (the app uses transactions). A free MongoDB Atlas cluster works, and so does a local single-node replica set.

```bash
npm install
cp -n .env.example .env.local        # only if you have no .env.local yet; then set MONGODB_URI
npm run db:setup                     # creates the indexes and the wedding data (scripts/wedding-data.ts)
npm run admin:create -- --email you@example.com --name "Your Name"   # asks for a password (10+ characters)
npm run dev                          # http://localhost:3000 (or `npm run dev -- -p 3100` to pick the port)
```

For local development set at least:

```
MONGODB_URI=mongodb+srv://USER:PASSWORD@YOUR-CLUSTER.mongodb.net/
MONGODB_DB=wedding
NEXT_PUBLIC_SITE_URL=http://localhost:3000
CRON_SECRET=local-cron-secret
OTP_TEST_CODES=+919876543210=123456   # optional: fixed sign-in codes for your own test numbers
```

To run MongoDB on your machine instead of Atlas, start a single-node replica set and point `MONGODB_URI` at it:

```bash
docker run -d --name wedding-mongo -p 127.0.0.1:27017:27017 mongo:7 --replSet rs0 --bind_ip_all
docker exec wedding-mongo mongosh --quiet --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27017"}]})'
# MONGODB_URI=mongodb://127.0.0.1:27017/?directConnection=true
```

### Signing in locally

| Who | How |
|---|---|
| Organiser | The email and password you gave `admin:create`, at `/admin/login` |
| Guest | `/login` with the mobile number of a guest you have added |

In development no SMS is sent. Numbers listed in `OTP_TEST_CODES` use their fixed code, and any other code is printed in the terminal running `npm run dev`. Production ignores `OTP_TEST_CODES`.

### Data you start with

The wedding's details live in `scripts/wedding-data.ts`, taken from the bride's side of the [online invitation](https://monildhing.github.io/monil-steffi-wedding-invitation/bride/): Monil Dhing & Steffi Khatol, 23–24 January 2027 at Paradise Bliss, Udaipur, the seven functions, the families' contacts, and the hotel rooms (Paradise Bliss 201–204 and 301–712, Yois Hotel 1–25).

- `npm run db:setup` writes them, with six message templates, into an empty database. Running it again only updates indexes.
- `npm run db:seed` writes them into an existing database: it overwrites the wedding settings and replaces all events, hotels, rooms and contacts. It refuses once the guest list has families, so it cannot drop RSVPs or room allocations.

The guest list starts empty: add families in the portal or import a spreadsheet.

Change names, dates, venue, RSVP deadline, arrival points and the helpline under **Wedding Settings**. Nothing about the wedding is hard-coded.

---

## Deploy

### 1. Database

1. Create a MongoDB Atlas cluster (any tier). Under **Database Access**, add a user with read and write access to the app's database. Under **Network Access**, allow your host's outbound addresses (Vercel needs `0.0.0.0/0` unless you use a static-IP add-on).
2. Put the connection string in `MONGODB_URI` and run `npm run db:setup` once against it.
3. Choose how sign-in codes are delivered:
   - **SMS** (`OTP_CHANNEL=sms`): set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM` (a sender number or a Messaging Service SID). Indian numbers need a DLT-registered sender ID and template with your provider.
   - **WhatsApp** (`OTP_CHANNEL=whatsapp`): needs the WhatsApp Cloud API keys (below) and an approved *authentication* template with a copy-code button, named in `WHATSAPP_OTP_TEMPLATE`.
4. Create the first organiser against production. Put the production values in `.env.local` temporarily, or export them in your shell, then run `npm run admin:create -- --email … --name …`. After that, add more organisers from **Wedding Settings → Organisers**.

### 2. Hosting (Vercel or any Node host)

Set the variables from `.env.example`. `NEXT_PUBLIC_SITE_URL` must be your public https address, because it is used in every invitation link.

**Scheduled sending.** Scheduled campaigns and automatic retries need `GET /api/cron/messages` to run every few minutes, called with `Authorization: Bearer $CRON_SECRET`.

- **GitHub Actions (default, works with Vercel Hobby)**: the included workflow (`.github/workflows/scheduled-messages.yml`) calls it every 10 minutes. Add the repository secrets `SITE_URL` and `CRON_SECRET`.
- **Vercel Pro**: you can use Vercel Cron instead. Add a `vercel.json` with `{ "crons": [{ "path": "/api/cron/messages", "schedule": "*/10 * * * *" }] }`. Vercel sends the secret automatically when `CRON_SECRET` is set. Hobby only allows daily cron jobs, so don't add it there.
- **Other hosts**: any scheduler that can make an HTTPS request will work, such as cron or cron-job.org.

"Send now" campaigns start sending straight away without the cron. The first 120 messages go out at once; the rest continue from the campaign page or on the next scheduled run.

### 3. WhatsApp Cloud API (optional)

Without it, organisers send each message from their own phone. The campaign page opens WhatsApp with the text and the guest's personal link already filled in.

To send automatically:

1. In Meta for Developers, create an app with WhatsApp and add your business number. Create a system-user access token with `whatsapp_business_messaging`. Set `WHATSAPP_ACCESS_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID`.
2. Meta only delivers business-initiated messages that use **approved templates**. For each message template you plan to auto-send:
   - Create a matching template in WhatsApp Manager with numbered variables (`{{1}}`, `{{2}}`…).
   - In **Invitations & Messages → Templates**, enter its name, language and which placeholder fills each number, for example `guest_name, couple_names, invite_link`.
3. Set up the webhook so delivery and read receipts appear in the message log:
   - URL: `https://<your-domain>/api/whatsapp/webhook`
   - Verify token: the value of `WHATSAPP_VERIFY_TOKEN`
   - Subscribe to the `messages` field
   - Set `WHATSAPP_APP_SECRET`, used to check the `X-Hub-Signature-256` signature on every webhook call

**Wedding Settings → Integrations** shows what is configured.

### 4. AI RSVP calls (optional)

An AI agent phones each family's main contact on behalf of the bride's or groom's parents (by the family's side). It invites the whole family, asks how many are coming, reads the answers back and saves them as RSVPs. Then it asks for arrival and departure details (date, flight or train, pickup) and saves them to each guest's travel record, and asks the family to send their tickets on the group. It speaks Hindi (the default), English and Gujarati and switches when the guest asks. To change what it says, edit the steps in `src/lib/calls/agent.ts`; the greeting uses the parents' names from **Settings**. Organisers start calls from **AI RSVP Calls** (or **AI call** on a family's page) and read every transcript there afterwards.

How a call works: Twilio dials the guest and turns their speech into text. Each reply goes to Claude, which answers and calls the app's tools to save the RSVP, book a callback or end the call. Twilio then speaks the answer back. RSVPs and travel details are saved the moment the guest confirms them, so a dropped call keeps whatever was already agreed. Travel details only fill in what the guest said: pickups already arranged stay as they are.

**Setup**

1. **Twilio voice.** Buy a voice-capable number in Twilio, or verify your own mobile as a caller ID. Set `TWILIO_VOICE_FROM`. `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN` are shared with SMS sign-in. If `TWILIO_VOICE_FROM` is empty, `TWILIO_FROM` is used when it is a phone number. Trial accounts can only call verified numbers, one call at a time (`CALL_MAX_CONCURRENT=1`). Before calling guests in India, read Twilio's India voice guidelines (caller ID shown, regulatory requirements).
2. **Claude.** On a server, set `ANTHROPIC_API_KEY` (create one at console.anthropic.com). On your own machine, run `ant auth login` once instead; the app picks up that sign-in without any key. The model defaults to `claude-opus-5-5` at low effort. Set `CALL_AGENT_MODEL=claude-haiku-5-5` for faster, much cheaper replies.
3. **Webhooks.** Nothing to configure in the Twilio console: each call tells Twilio where to send speech and status updates (`/api/calls/twilio/voice` and `/api/calls/twilio/status`). Twilio must be able to reach the app over https. `CALLS_PUBLIC_URL` (default `NEXT_PUBLIC_SITE_URL`) has to be exactly that public address, because every webhook's `X-Twilio-Signature` is checked against it.
4. **Scheduler.** Queued calls, retries and callbacks go out from the same `/api/cron/messages` job as scheduled messages (see *Scheduled sending* above). When a call ends, the next queued call is dialled straight away.
5. **Rehearse.** **AI RSVP Calls → Try the agent** plays any family in a chat window. **Ring my phone** calls you with the real voice. Neither saves anything.

**Behaviour you can rely on**

- **Disclosure.** It says it is an AI assistant in its first sentence, and only states facts from the invitation and your notes.
- **Calling hours.** Calls go out only between `CALL_HOURS` in the wedding's time zone (default 10:00–20:00). Unanswered calls are retried after 3 hours and busy lines after 30 minutes, up to `CALL_MAX_ATTEMPTS` tries in total.
- **Do-not-call.** A guest who asks not to be called, or a wrong number, tags the family `do-not-call` or `wrong-number`, and that family is never called again. Remove the tag on the family page to allow calls again.
- **No surprises.** In an *Awaiting RSVP* batch, families who reply on their own before their turn are skipped. Unpublished functions are never mentioned or changed.
- **Waiting on Claude.** If Claude is slow or unavailable during a call, the agent says a fixed line ("Sorry, I didn't catch that", or "Someone from the family will get in touch") instead of leaving silence. The call is then flagged for follow-up.

**Testing locally.** Twilio needs a public https URL. Start a tunnel (for example `ngrok http 3000`, with the port the app runs on), then set `CALLS_PUBLIC_URL` to the tunnel's address and restart the app.

**Costs.** Each call is billed by Twilio per minute, plus Claude for every turn of the conversation. Claude Opus 5.5 costs $4 / $20 per million input/output tokens. Long prompts are cached between turns, which makes repeat input much cheaper. Claude Haiku 5.5 is about 40 times cheaper. Check Twilio's voice pricing for your destination country, which is usually the larger part.

---

## Security model

- **The database is reached only from the server.** The browser never talks to MongoDB. Every page, action and export checks the role first: organisers are documents in `admins`, and guest pages read only the guest's own family, the events it is invited to, its own hotel and rooms, and contacts marked visible.
- **Guests can change only what they own.** Guest actions accept a fixed list of fields and always filter by the guest's family, so a guest can't move to another family, change pickup status or set room numbers. Organiser-only notes, VIP flags and tags live in `family_private`, which guest pages never read.
- **Only owners can change organiser roles**, and the last owner can never be removed.
- **Personal invitation links:**
  - Each link holds a random 256-bit token, and only its SHA-256 hash is stored.
  - Links expire after the number of days set in Wedding Settings (60 by default), can be revoked per guest, and record when and how often they were used.
  - Opening a link shows a page that signs the guest in with a `POST`. WhatsApp link previews and crawlers therefore never use up a link or sign anyone in.
- **Sign-in:**
  - Guests sign in with just their mobile number (no code, no password): a number already on the guest list opens that guest's invitation straight away, and any other number is turned away. Anyone who knows a guest's number can therefore open their invitation.
  - Organiser accounts always confirm a phone sign-in with a one-time code, even when the number is also on the guest list. Codes are 6 digits, expire after 10 minutes and allow 5 attempts.
  - Organisers use email and password (hashed with scrypt), or a phone code if their number is registered.
  - Sessions are random tokens in an HTTP-only cookie; only their SHA-256 hash is stored. They last 30 days from the last visit, and changing a password signs out other browsers.
  - Code requests, code checks, password attempts and link exchanges are rate-limited in the database.
- **Concurrency safety:** room allocation runs in a transaction that conflicts with any other change to the same room, so two organisers can't overbook it. Messages are claimed atomically before sending, so overlapping runs never send twice.
- **Safe exports:** spreadsheets are built so cell values can't run as formulas.
- **Phone calls:**
  - Twilio webhooks are rejected unless their `X-Twilio-Signature` matches.
  - The agent can only write RSVPs for the family it called, and only for functions that family is invited to.
  - Each speech turn is numbered, so a webhook Twilio sends twice is answered once.
  - Deleting a family deletes its call transcripts.

---

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run lint` · `npm run typecheck` | ESLint · route types + TypeScript |
| `npm run db:setup` | Create indexes and the wedding data (safe to re-run) |
| `npm run db:seed` | Rewrite the wedding settings, events, hotels, rooms and contacts from `scripts/wedding-data.ts` (only before guests are added) |
| `npm run db:reset -- --yes` | Drop the whole database named in `MONGODB_DB`, then run setup |
| `npm run admin:create` | Create or promote an organiser (`--email --name [--password] [--phone] [--role owner\|admin]`; without `--password` it is read from `ADMIN_PASSWORD` or prompted) |

## Where things live

```
src/app/admin/(portal)/   organiser portal: one folder per section, each with page + server actions
src/app/invite/           guest portal
src/app/i/[token]/        personal invitation link landing page
src/app/api/              cron, WhatsApp webhook, Twilio call webhooks
src/lib/                  auth guards, sessions, sign-in codes, messaging, reports, formatting
src/lib/calls/            AI RSVP calls: Claude agent (prompt + tools), Twilio dialling and TwiML, call queue
src/lib/db/               MongoDB client, collections and indexes, defaults, cascading deletes
src/components/           UI kit, brand ornaments, admin and guest building blocks
scripts/                  db:setup / db:seed / db:reset, admin:create, and the wedding data (wedding-data.ts)
```
