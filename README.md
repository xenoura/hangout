# Hangout Invite

A small single-page invite: Yes/No, then pick a place, then a final message.

## Run locally

    python server.py

Then open http://localhost:8000 in your browser.
Edit `public/index.html` and refresh; no build step.

## Make a link to send

Fill in the creator panel at the bottom of the page and click "Make my link".
The link contains your settings, so it only works once the file is hosted online.

## Accounts and saved invites (Vercel + Neon)

1. In Neon, open the SQL Editor, paste `schema.sql`, and run it once.
2. Copy the Neon connection string and add it in Vercel: Project Settings → Environment Variables → `DATABASE_URL`.
3. For local testing, copy `.env.example` to `.env` and paste the same value (`.env` is never committed).
4. Deploy: import this GitHub repo in Vercel. The static page comes from `public/`, and the API runs from `api/`.

Passwords are hashed with scrypt and a random salt per user. Sessions use a random cookie, and only a hash of it is stored.
Each saved invite has a permanent link: `https://YOUR-SITE/?i=<id>`.
