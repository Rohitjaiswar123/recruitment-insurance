# Recruitment Lead-to-Interview CRM (Demo)

A working **recruitment-only** lead-to-interview CRM demo built with **Next.js (App Router + TypeScript)**, **Tailwind CSS**, **Prisma**, and **Supabase PostgreSQL**.

> **Important:** This is a recruitment and interview-booking workflow demo only. All Meta Lead Ads, Google Forms imports, and WhatsApp messages are **SIMULATED**. All message templates and the 3 branch schedules are **placeholder defaults** awaiting client confirmation.

## What Is Included

- **Lead Intake Simulator (`/api/leads/intake`)**: Simulates Meta Lead Ads / Google Form imports, normalizes phone numbers, checks the suppression list before sending any message, and queues/sends a simulated WhatsApp booking invite.
- **Candidate-Facing Booking Page (`/book/[leadId]`)**: Mobile-friendly slot picker constrained to the 3 configurable branches, their active weekdays, time windows, and slot capacities. Includes an instant **"Not interested"** opt-out action.
- **Client CRM Dashboard (`/`)**:
  - **Date-Wise Schedule** (with a 9-interviews-in-one-day test case in the 500-lead seed).
  - **Manual Staff Controls**: `Attended` (stops automated recruitment workflow), `No-Show` (schedules a 1-month / 30-day follow-up), and `Not Interested` (adds phone to suppression list and blocks future messages even on re-import).
  - **Demo Clock & Run Due Messages**: Fast-forward `+2h`, `+1d`, `+10d`, `+15d`, `+30d` to test 24h/2h pre-interview reminders, Day-10/15 no-response follow-ups, 1-month no-show follow-ups, and optional 52-week nurturing.
  - **500-Lead Seed Scenario**: One-click seed creating 150 booked/attended/no-show leads, 50 opted-out/suppressed leads, and 300 no-response leads.
  - **Config & Branch Editor**: Edit the 3 branches and toggle Day-15 timing (`FROM_INITIAL` vs `AFTER_FIRST_REMINDER`) and optional 52-week nurturing.

## Simulated vs. Live

- **Live / Persistent:** PostgreSQL database (Supabase), slot capacity enforcement, date-wise schedule, suppression list blocking on re-import, demo clock state, and all UI/API workflows.
- **Simulated:** Meta Lead Ads webhook, Google Forms import, and WhatsApp message delivery (logged in `MessageLog` with `[PLACEHOLDER COPY - SIMULATED WHATSAPP]`).

## Setup & Cloud Deployment (Supabase + Vercel)

1. **Create a Supabase Project** (free tier) and copy both connection strings:
   - `DATABASE_URL` (Transaction pooler, port `6543`, with `?pgbouncer=true`)
   - `DIRECT_URL` (Direct connection, port `5432`)
2. **Push the Prisma Schema to Supabase**:
   ```bash
   cp .env.example .env
   # Add DATABASE_URL and DIRECT_URL to .env
   npx prisma db push
   ```
3. **Run Locally (optional verification)**:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000` and click **Seed 500-Lead Scenario**.
4. **Deploy to Vercel**:
   - Push this repository to GitHub.
   - Import the repo in Vercel.
   - Add `DATABASE_URL`, `DIRECT_URL`, and `NEXT_PUBLIC_APP_URL` (your Vercel URL) in **Project Settings → Environment Variables**.
   - Deploy. Once live, open the deployed URL and click **Seed 500-Lead Scenario**.

## Items to Confirm with Client Before Production

- Approved ad copy and WhatsApp message templates.
- Real names, addresses, active interview days, time slots, and slot limits for all 3 branches.
- Confirmed Meta Lead Ads / Google Form source and credentials.
- Approved WhatsApp Business API provider and templates.
- Whether the second no-response follow-up is Day 15 from initial message or 15 days after the Day-10 reminder, plus total follow-up count.
- Whether and when to enable the optional 52-week second-income nurturing sequence.
