import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  isJidGroup,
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
const AUTH_DIR = path.resolve(__dirname, "../../auth_info_baileys");

const baileysLogger = pino({ level: "silent" });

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
    logger.info({ type, count: messages.length }, "messages.upsert fired");

    for (const msg of messages) {
      const jid = msg.key.remoteJid ?? "(none)";
      const fromMe = msg.key.fromMe;
      const hasMessage = !!msg.message;

      logger.info({ jid, fromMe, hasMessage, type }, "raw message received");

      if (msg.key.fromMe) continue;
      if (!msg.message) continue;
      if (!msg.key.remoteJid) continue;

      const text =
        msg.message.conversation ??
        msg.message.extendedTextMessage?.text ??
        msg.message.imageMessage?.caption ??
        msg.message.videoMessage?.caption ??
        "";

      logger.info({ jid, text: text.slice(0, 80), isGroup: isJidGroup(jid) }, "message text extracted");

      if (!text.startsWith(".")) continue;
      if (!isJidGroup(jid)) continue;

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
