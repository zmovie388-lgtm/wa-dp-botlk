# WA DP Bot (Pair Code)

WhatsApp number එක දාලා Pair Code එකෙන් connect උන ගමන් ඒ number එකේ Profile Picture (DP) එක auto මාරු කරන bot එකක්. Vercel එකේ host කරන්න හදලා තියෙන්නේ.

## Setup
1. Vercel → Project → Settings → Environment Variables → `DP_URL` = ඔබේ DP image link එක (direct .jpg/.png link)
2. Redeploy

## How it works
- `public/index.html` — number එක ගහලා pair code ගන්න site එක
- `api/pair.js` — Baileys භාවිතයෙන් pair code එක හදලා, connect උනාම DP එක මාරු කරලා, unlink වෙනවා
