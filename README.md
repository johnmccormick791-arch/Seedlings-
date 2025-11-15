# FNQ Organic Seedlings — Full Site (Frontend + Server)

This repository contains a ready-to-deploy static frontend and a Node/Express server that integrates with Stripe Checkout and SendGrid for order confirmation emails.

## What's included
- `frontend/index.html` — single-file static site with product catalog, cart, checkout UI
- `server/server.js` — Node/Express server: /create-checkout, /mock-order, /webhook
- `server/package.json` — dependencies and scripts
- `.env.example` — environment variables required
- `README.md` — this file

## Quick start (local)

1. Install Node.js (v16+ recommended).
2. Server:
   ```bash
   cd server
   npm install
   cp ../.env.example .env
   # Edit .env with your Stripe & SendGrid keys
   npm run dev
   ```
3. Frontend:
   - Open `frontend/index.html` in your browser.
   - OR serve it:
     ```bash
     cd frontend
     npx http-server -p 8080
     ```
   - Update `API_BASE` in `frontend/index.html` to point to your running server (e.g. http://localhost:4242).

## Deploying to Render (server) + Netlify (frontend)

1. Push repo to GitHub.
2. Render: create a new Web Service, link repository, set build command `npm install`, start command `npm start`, and set environment variables from `.env.example`.
3. Netlify: create site from Git, point to `/frontend` directory (or root) and deploy. Update `API_BASE` in `frontend/index.html` to your Render service URL and redeploy.

## Stripe setup
- Use test API keys while testing.
- Create a webhook endpoint in Stripe dashboard pointing to `https://<your-server>/webhook` and copy the `Signing secret` to `STRIPE_WEBHOOK_SECRET` in your server environment variables. Make sure the webhook listens to `checkout.session.completed`.

## Notes & next steps
- This server uses in-memory inventory — for production use a database (Postgres, Supabase, etc.).
- Do NOT store secret keys in the frontend.
- Test thoroughly in Stripe test mode before switching to live keys.
- I can help deploy the repo for you, set up a persistent DB, and add an admin dashboard.

