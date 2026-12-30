# Technical README

## Overview

This repository contains a React single-page application for registrations, payments, ticket lookup, QR check-in, drink orders, and administrative data management. It uses Vite for development and builds, Supabase for PostgreSQL, authentication, RPC functions, and real-time features, and payOS/VietQR for payment processing.

## Stack

- React 18
- Vite 6
- Supabase (PostgreSQL, Auth, Realtime, RPC)
- payOS
- VietQR
- html5-qrcode and jsQR
- Lucide React
- Google Apps Script for optional email delivery
- Vercel Serverless Functions and Cron Jobs

## Application Routes

| Route | Purpose |
| --- | --- |
| `/` | Landing page |
| `/register` | Registration and payment flow |
| `/lookup` | Ticket lookup |
| `/checkin` | QR check-in interface |
| `/admin` | Administrative interface |
| `/order` | Protected drink-order interface |

The application also accepts equivalent hash routes such as `#admin`, `#register`, `#lookup`, `#checkin`, and `#order`.

## Project Structure

```text
api/          Vercel serverless functions and payment webhooks
db/           Supabase schema and SQL RPC functions
mail/         Email HTML templates and Google Apps Script delivery scripts
public/       Static assets
src/
  components/ React feature components
  utils/      Supabase, lookup, check-in, email, and order helpers
  App.jsx     Route and application state handling
  AdminPage.jsx
  CheckinPage.jsx
  LookupPage.jsx
  RegisterPage.jsx
  DrinkOrderPage.jsx
```

## Requirements

- Node.js 18 or newer; Node.js 20 LTS is recommended
- npm
- A Supabase project
- payOS credentials for payment processing
- A Google Apps Script web app for optional email delivery

## Installation

```bash
npm install
cp .env.example .env
```

Configure the environment variables described below, then start the development server:

```bash
npm run dev
```

The default development address is `http://localhost:3000`.

For HTTPS development, including browser camera access on another device:

```bash
npm run dev:https
```

## Environment Variables

Create a `.env` file in the repository root.

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_API_KEY=your-supabase-api-key

PAYOS_CLIENT_ID=your-payos-client-id
PAYOS_API_KEY=your-payos-api-key
PAYOS_CHECKSUM_KEY=your-payos-checksum-key

GOOGLE_SCRIPT_WEBHOOK_URL=https://script.google.com/macros/s/your-script-id/exec
```

`SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_ANON_PUBLIC_KEY` may also be used by local Vite integrations where supported.

Environment variables prefixed with `VITE_` are exposed to browser code. Keep service-role credentials and payment credentials in server-side or deployment-only configuration.

## Database Setup

Create the required Supabase resources in the SQL Editor, in the following order:

1. `db/schema_public.sql`
2. `db/create_booking.sql`
3. `db/confirm_payment.sql`
4. `db/validate_coupon.sql`
5. `db/lookup_booking.sql`
6. `db/checkin_ticket.sql`
7. Apply any additional SQL files required for the installed feature set.

The schema includes tables for plans, coupons, payments, registrations, check-ins, news, lookup rate limiting, and drink orders. Supabase Row Level Security is used to restrict direct client access to sensitive tables.

Database operations that must enforce payment, coupon, lookup, or check-in rules should use the provided RPC functions rather than direct table writes.

## Serverless APIs

| Endpoint | Purpose |
| --- | --- |
| `/api/create-payment-link` | Creates a verified payOS payment request |
| `/api/payos-webhook` | Processes payOS payment notifications |
| `/api/send-email` | Sends ticket email |
| `/api/cron-cleanup-orders` | Releases expired reservations |
| `/api/cron-scan-emails` | Sends missing ticket emails for successful payments |

Vercel scheduled functions are configured in `vercel.json`:

- Order cleanup: `0 3 * * *`
- Email scan: `30 3 * * *`

## Development Commands

```bash
npm run dev
npm run dev:https
npm run build
npm run preview
```

The production bundle is written to `dist/`.

## Deployment

Deploy through Vercel or another host that supports the Vite build and serverless API functions.

Before deployment:

1. Configure all required environment variables in the deployment platform.
2. Apply the SQL scripts to the production Supabase project.
3. Configure the payOS return, cancel, and webhook URLs.
4. Configure the Google Apps Script webhook if email delivery is enabled.
5. Verify HTTPS and camera permissions for the check-in route.
6. Run `npm run build`.

`vercel.json` defines cache headers, CSP, security headers, SPA rewrites, and cron schedules.

## Security Notes

- Do not expose Supabase service-role keys or payOS secrets in `VITE_*` variables.
- Keep webhook verification and payment amount verification server-side.
- Use HTTPS for camera-based QR check-in.
- Use RPC functions and Row Level Security to protect sensitive database operations.
- The CSP and permissions policy are configured in `vercel.json` and Vite development configuration.
