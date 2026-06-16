import type { WASocket, GroupMetadata } from "@whiskeysockets/baileys";
import { logger } from "../lib/logger";

const groupMetaCache = new Map<string, { meta: GroupMetadata; ts: number }>();
const CACHE_TTL_MS = 30_000;

export async function getGroupMeta(
  sock: WASocket,
  jid: string,
): Promise<GroupMetadata | null> {
  const cached = groupMetaCache.get(jid);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) return cached.meta;

  try {
    const meta = await sock.groupMetadata(jid);
    groupMetaCache.set(jid, { meta, ts: Date.now() });
    return meta;
  } catch (err) {
    logger.error({ err, jid }, "Failed to fetch group metadata");
    return null;
  }
}

export function invalidateGroupCache(jid: string) {
  groupMetaCache.delete(jid);
}

export async function isBotAdmin(
  sock: WASocket,
  groupJid: string,
): Promise<boolean> {
  const botJid = sock.user?.id ?? "";
  const normalizedBot = botJid.split(":")[0] + "@s.whatsapp.net";
  const meta = await getGroupMeta(sock, groupJid);
  if (!meta) return false;
  return meta.participants.some(
    (p) =>
      (p.id === normalizedBot || p.id === botJid) &&
      (p.admin === "admin" || p.admin === "superadmin"),
  );
}

export async function isSenderAdmin(
  sock: WASocket,
  groupJid: string,
  senderJid: string,
): Promise<boolean> {
  const meta = await getGroupMeta(sock, groupJid);
  if (!meta) return false;
  return meta.participants.some(
    (p) =>
      p.id === senderJid &&
      (p.admin === "admin" || p.admin === "superadmin"),
  );
}

export function getMentionedJids(
  msg: import("@whiskeysockets/baileys").WAMessage,
): string[] {
  const ext = msg.message?.extendedTextMessage;
  return ext?.contextInfo?.mentionedJid ?? [];
}

export async function reply(
  sock: WASocket,
  jid: string,
  msg: import("@whiskeysockets/baileys").WAMessage,
  text: string,
): Promise<void> {
  await sock.sendMessage(jid, { text }, { quoted: msg });
}

export async function react(
  sock: WASocket,
  msg: import("@whiskeysockets/baileys").WAMessage,
  emoji: string,
): Promise<void> {
  const key = msg.key;
  if (!key.remoteJid) return;
  await sock.sendMessage(key.remoteJid, {
    react: { text: emoji, key },
  });
}
