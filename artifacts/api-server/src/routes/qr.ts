import { Router } from "express";
import { botState } from "../bot/state";

const router = Router();

router.get("/qr", (_req, res) => {
  const { status, qrDataUrl, connectedUser } = botState;

  if (status === "connected") {
    res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>WhatsApp Bot</title>
  <style>
    body { font-family: system-ui, sans-serif; display: flex; flex-direction: column;
           align-items: center; justify-content: center; min-height: 100vh; margin: 0;
           background: #f0fdf4; color: #166534; }
    .card { background: white; border-radius: 16px; padding: 40px; text-align: center;
            box-shadow: 0 4px 24px rgba(0,0,0,.08); max-width: 400px; }
    .icon { font-size: 64px; margin-bottom: 16px; }
    h1 { margin: 0 0 8px; font-size: 24px; }
    p  { margin: 0; color: #6b7280; font-size: 14px; }
    .badge { display: inline-block; background: #dcfce7; color: #166534;
             border-radius: 99px; padding: 4px 14px; font-size: 13px;
             font-weight: 600; margin-top: 16px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="icon">✅</div>
    <h1>Bot Connected</h1>
    <p>The WhatsApp bot is active and ready to handle commands.</p>
    ${connectedUser ? `<div class="badge">${connectedUser.split(":")[0]}</div>` : ""}
  </div>
</body>
</html>`);
    return;
  }

  if (status === "waiting_qr" && qrDataUrl) {
    res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Scan QR — WhatsApp Bot</title>
  <meta http-equiv="refresh" content="20" />
  <style>
    body { font-family: system-ui, sans-serif; display: flex; flex-direction: column;
           align-items: center; justify-content: center; min-height: 100vh; margin: 0;
           background: #f9fafb; }
    .card { background: white; border-radius: 16px; padding: 40px; text-align: center;
            box-shadow: 0 4px 24px rgba(0,0,0,.08); max-width: 420px; }
    h1 { margin: 0 0 6px; font-size: 22px; color: #111827; }
    p  { margin: 0 0 24px; color: #6b7280; font-size: 14px; line-height: 1.5; }
    img { width: 260px; height: 260px; border: 1px solid #e5e7eb; border-radius: 8px; }
    .steps { text-align: left; margin-top: 24px; font-size: 13px; color: #374151; }
    .steps li { margin-bottom: 6px; }
    .refresh { margin-top: 16px; font-size: 12px; color: #9ca3af; }
  </style>
</head>
<body>
  <div class="card">
    <h1>📱 Scan to Connect</h1>
    <p>Open WhatsApp on your phone and scan this code to link the bot.</p>
    <img src="${qrDataUrl}" alt="WhatsApp QR Code" />
    <ol class="steps">
      <li>Open <strong>WhatsApp</strong> on your phone</li>
      <li>Tap <strong>⋮ Menu → Linked Devices</strong></li>
      <li>Tap <strong>Link a Device</strong> and scan</li>
    </ol>
    <p class="refresh">This page auto-refreshes every 20 seconds with a new code.</p>
  </div>
</body>
</html>`);
    return;
  }

  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>WhatsApp Bot</title>
  <meta http-equiv="refresh" content="3" />
  <style>
    body { font-family: system-ui, sans-serif; display: flex; flex-direction: column;
           align-items: center; justify-content: center; min-height: 100vh; margin: 0;
           background: #f9fafb; color: #374151; }
    .card { background: white; border-radius: 16px; padding: 40px; text-align: center;
            box-shadow: 0 4px 24px rgba(0,0,0,.08); max-width: 400px; }
    .spinner { width: 40px; height: 40px; border: 4px solid #e5e7eb;
               border-top-color: #25d366; border-radius: 50%;
               animation: spin .8s linear infinite; margin: 0 auto 20px; }
    @keyframes spin { to { transform: rotate(360deg); } }
    h1 { margin: 0 0 8px; font-size: 20px; }
    p  { margin: 0; color: #6b7280; font-size: 14px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="spinner"></div>
    <h1>Starting bot…</h1>
    <p>Connecting to WhatsApp. This page will refresh automatically.</p>
  </div>
</body>
</html>`);
});

export default router;
