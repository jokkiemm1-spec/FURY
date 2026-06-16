import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  isJidGroup,
  type proto,
} from "@whiskeysockets/baileys";
import { Boom } from "@hapi/boom";
import pino from "pino";
import QRCode from "qrcode";
import { logger } from "../lib/logger";
import { handleCommand } from "./commands";
import { botState } from "./state";
import { loadWarnings, flushWarnings } from "./warnings";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STORAGE_DIR = process.env["BOT_STORAGE_DIR"] ?? path.resolve(__dirname, "../../");
const AUTH_DIR = path.join(STORAGE_DIR, "auth_info_baileys");

const baileysLogger = pino({ level: "silent" });

function extractText(m: proto.IMessage | null | undefined): string {
  if (!m) return "";

  // Direct text — use || so empty strings fall through
  if (m.conversation) return m.conversation;
  if (m.extendedTextMessage?.text) return m.extendedTextMessage.text;

  // Wrapper types — recursively unwrap
  if (m.ephemeralMessage?.message) return extractText(m.ephemeralMessage.message);
  if (m.viewOnceMessage?.message) return extractText(m.viewOnceMessage.message);
  if (m.viewOnceMessageV2Extension?.message) return extractText(m.viewOnceMessageV2Extension.message);
  if (m.documentWithCaptionMessage?.message) return extractText(m.documentWithCaptionMessage.message);
  if (m.editedMessage?.message) return extractText(m.editedMessage.message);

  // Captions
  if (m.imageMessage?.caption) return m.imageMessage.caption;
  if (m.videoMessage?.caption) return m.videoMessage.caption;
  if (m.documentMessage?.caption) return m.documentMessage.caption;

  return "";
}

async function createConnection(): Promise<void> {
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);

  const { version, isLatest } = await fetchLatestBaileysVersion();
  logger.info({ version, isLatest }, "Using Baileys version");

  const sock = makeWASocket({
    version,
    auth: state,
    printQRInTerminal: false,
    logger: baileysLogger,
    browser: ["WhatsApp Bot", "Chrome", "1.0.0"],
    markOnlineOnConnect: false,
  });

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      try {
        botState.qrDataUrl = await QRCode.toDataURL(qr, { scale: 6 });
        botState.status = "waiting_qr";
        logger.info("QR code generated — visit /api/qr to scan it.");
      } catch (err) {
        logger.error({ err }, "Failed to generate QR data URL");
      }
    }

    if (connection === "close") {
      const reason = (lastDisconnect?.error as Boom)?.output?.statusCode;
      const shouldReconnect = reason !== DisconnectReason.loggedOut;

      botState.status = "disconnected";
      botState.qrDataUrl = null;
      logger.warn({ reason }, "Connection closed");

      if (shouldReconnect) {
        logger.info("Reconnecting in 3 seconds...");
        setTimeout(() => createConnection(), 3000);
      } else {
        logger.error(
          "Logged out from WhatsApp. Delete the auth_info_baileys folder and restart to re-scan the QR code.",
        );
      }
    } else if (connection === "open") {
      botState.status = "connected";
      botState.qrDataUrl = null;
      botState.connectedUser = sock.user?.id ?? null;
      logger.info(
        { user: sock.user?.id },
        "✅ WhatsApp bot connected successfully!",
      );
    }
  });

  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;

    for (const msg of messages) {
      if (msg.key.fromMe) continue;
      if (!msg.message) continue;

      const jid = msg.key.remoteJid;
      if (!jid) continue;
      if (!isJidGroup(jid)) continue;

      const text = extractText(msg.message);

      logger.info(
        { jid, text: text.slice(0, 60), keys: Object.keys(msg.message) },
        "group message",
      );

      if (!text.startsWith(".")) continue;

      await handleCommand(sock, msg, text, jid);
    }
  });
}

export async function startBot(): Promise<void> {
  logger.info("Starting WhatsApp bot...");
  await loadWarnings();

  for (const sig of ["SIGINT", "SIGTERM"]) {
    process.once(sig, () => {
      flushWarnings().finally(() => process.exit(0));
    });
  }

  try {
    await createConnection();
  } catch (err) {
    logger.error({ err }, "Failed to start WhatsApp bot");
  }
}
