import makeWASocket, {
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  Browsers,
  DisconnectReason,
  delay,
  jidNormalizedUser,
  S_WHATSAPP_NET
} from 'baileys';
import pino from 'pino';
import { Jimp } from 'jimp';
import fs from 'fs';
import path from 'path';
import os from 'os';

// DP image link - set DP_URL in Vercel Environment Variables (or edit here)
const DP_URL = process.env.DP_URL || 'https://files.catbox.moe/nck4mq.jpg';

export const config = { maxDuration: 300 };

async function makeDp(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('DP image download failed (' + r.status + ')');
  const buf = Buffer.from(await r.arrayBuffer());
  const img = await Jimp.read(buf);
  img.cover({ w: 640, h: 640 });
  return img.getBuffer('image/jpeg', { quality: 90 });
}

export default async function handler(req, res) {
  const raw = String((req.query && req.query.number) || '').replace(/[^0-9]/g, '');
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('X-Accel-Buffering', 'no');

  const send = (o) => { try { res.write(JSON.stringify(o) + '\n'); } catch {} };

  if (raw.length < 9 || raw.length > 15) {
    send({ type: 'error', message: 'Invalid number. Use country code, e.g. 94771234567' });
    return res.end();
  }

  const dir = path.join(os.tmpdir(), 'wa-' + raw + '-' + Date.now());
  let finished = false;
  let codeSent = false;
  let sock;
  const cleanup = () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} };
  const finish = (o) => {
    if (finished) return;
    finished = true;
    if (o) send(o);
    clearTimeout(timer);
    try { sock?.end?.(undefined); } catch {}
    cleanup();
    res.end();
  };
  const timer = setTimeout(() => finish({ type: 'error', message: 'Timed out. Pair code not entered in time - try again.' }), 280000);
  req.on('close', () => { if (!finished) finish(); });

  try {
    const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));
    const { state, saveCreds } = await useMultiFileAuthState(dir);

    const start = () => {
      sock = makeWASocket({
        ...(version ? { version } : {}),
        auth: state,
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false,
        browser: Browsers.macOS('Chrome'),
        markOnlineOnConnect: false,
        syncFullHistory: false
      });
      sock.ev.on('creds.update', saveCreds);

      sock.ev.on('connection.update', async (u) => {
        const { connection, lastDisconnect } = u;
        if (!codeSent && !sock.authState.creds.registered && u.qr) {
          codeSent = true;
          try {
            await delay(1500);
            let code = await sock.requestPairingCode(raw);
            code = code?.match(/.{1,4}/g)?.join('-') || code;
            send({ type: 'code', code });
          } catch (e) {
            finish({ type: 'error', message: 'Could not get pair code: ' + (e?.message || e) });
          }
        }
        if (connection === 'open') {
          send({ type: 'status', message: 'Connected. Updating profile picture...' });
          try {
            const img = await makeDp(DP_URL);
            await sock.query({
              tag: 'iq',
              attrs: { to: S_WHATSAPP_NET, type: 'set', xmlns: 'w:profile:picture' },
              content: [{ tag: 'picture', attrs: { type: 'image' }, content: img }]
            });
            send({ type: 'status', message: 'Profile picture changed.' });
            await delay(2000);
            try { await sock.logout(); } catch {}
            finish({ type: 'done', message: 'Done! DP updated and the bot was unlinked from your WhatsApp.' });
          } catch (e) {
            finish({ type: 'error', message: 'DP update failed: ' + (e?.message || e) });
          }
        }
        if (connection === 'close' && !finished) {
          const codeNum = lastDisconnect?.error?.output?.statusCode;
          if (codeNum === DisconnectReason.loggedOut) {
            finish({ type: 'error', message: 'Logged out / pairing rejected. Try again.' });
          } else {
            // 515 restart required after pairing, or transient close -> reconnect
            send({ type: 'status', message: 'Linking device...' });
            setTimeout(() => { if (!finished) start(); }, 1000);
          }
        }
      });
    };
    start();
  } catch (e) {
    finish({ type: 'error', message: 'Server error: ' + (e?.message || e) });
  }
}
