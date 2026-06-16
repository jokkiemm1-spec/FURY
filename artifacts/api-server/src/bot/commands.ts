import type { WASocket, WAMessage } from "@whiskeysockets/baileys";
import { isJidGroup } from "@whiskeysockets/baileys";
import {
  getGroupMeta,
  isBotAdmin,
  isSenderAdmin,
  getMentionedJids,
  reply,
  react,
  invalidateGroupCache,
} from "./utils";
import {
  addWarn,
  getWarns,
  clearWarns,
  setWarnLimit,
  getWarnLimit,
} from "./warnings";
import { logger } from "../lib/logger";

type CommandHandler = (
  sock: WASocket,
  msg: WAMessage,
  args: string[],
  jid: string,
  senderJid: string,
) => Promise<void>;

const HELP_TEXT = `*🤖 Bot Commands*

*Admin-only commands:*
• *.kick* @user — Remove a participant
• *.ban* @user — Same as kick
• *.add* number — Add a participant (e.g. 628xxx)
• *.promote* @user — Make a participant admin
• *.demote* @user — Remove admin from a participant
• *.everyone* [message] — Tag all group members
• *.mute* — Mute the group (admins only chat)
• *.unmute* — Unmute the group (everyone can chat)
• *.warn* @user [reason] — Warn a user (auto-kicks at limit)
• *.warns* @user — Check a user's warning count
• *.clearwarn* @user — Clear all warnings for a user
• *.warnlimit* <number> — Set the auto-kick threshold (default 3)

*General commands:*
• *.info* — Show group info
• *.help* — Show this menu`;

async function requireGroupAdmin(
  sock: WASocket,
  msg: WAMessage,
  jid: string,
  senderJid: string,
): Promise<boolean> {
  if (!isJidGroup(jid)) {
    await reply(sock, jid, msg, "❌ This command only works in groups.");
    return false;
  }

  const [botAdmin, senderAdmin] = await Promise.all([
    isBotAdmin(sock, jid),
    isSenderAdmin(sock, jid, senderJid),
  ]);

  if (!botAdmin) {
    await reply(sock, jid, msg, "❌ I need to be a group admin to use this command.");
    return false;
  }

  if (!senderAdmin) {
    await reply(sock, jid, msg, "❌ You need to be a group admin to use this command.");
    return false;
  }

  return true;
}

const commands: Record<string, CommandHandler> = {
  async help(sock, msg, _args, jid) {
    await reply(sock, jid, msg, HELP_TEXT);
  },

  async kick(sock, msg, _args, jid, senderJid) {
    if (!(await requireGroupAdmin(sock, msg, jid, senderJid))) return;

    const targets = getMentionedJids(msg);
    if (!targets.length) {
      await reply(sock, jid, msg, "❌ Mention at least one user to kick.");
      return;
    }

    const botJid = (sock.user?.id ?? "").split(":")[0] + "@s.whatsapp.net";
    const toKick = targets.filter((t) => t !== senderJid && t !== botJid);

    if (!toKick.length) {
      await reply(sock, jid, msg, "❌ You cannot kick yourself or the bot.");
      return;
    }

    try {
      await sock.groupParticipantsUpdate(jid, toKick, "remove");
      invalidateGroupCache(jid);
      await react(sock, msg, "✅");
    } catch (err) {
      logger.error({ err }, "kick failed");
      await reply(sock, jid, msg, "❌ Failed to kick. Check that I have admin rights.");
    }
  },

  async add(sock, msg, args, jid, senderJid) {
    if (!(await requireGroupAdmin(sock, msg, jid, senderJid))) return;

    const numbers = args.filter((a) => /^\d+$/.test(a));
    if (!numbers.length) {
      await reply(sock, jid, msg, "❌ Provide a phone number (digits only, with country code). E.g. `.add 628123456789`");
      return;
    }

    const jids = numbers.map((n) => `${n}@s.whatsapp.net`);

    try {
      const result = await sock.groupParticipantsUpdate(jid, jids, "add");
      invalidateGroupCache(jid);

      const added = result.filter((r) => r.status === "200").map((r) => r.jid ?? "");
      const failed = result.filter((r) => r.status !== "200").map((r) => r.jid ?? "");

      let text = "";
      if (added.length) text += `✅ Added: ${added.map((j) => j.split("@")[0]).join(", ")}\n`;
      if (failed.length) text += `❌ Failed: ${failed.map((j) => j.split("@")[0]).join(", ")} (not on WhatsApp or group is full)`;
      await reply(sock, jid, msg, text.trim());
    } catch (err) {
      logger.error({ err }, "add failed");
      await reply(sock, jid, msg, "❌ Failed to add participant.");
    }
  },

  async promote(sock, msg, _args, jid, senderJid) {
    if (!(await requireGroupAdmin(sock, msg, jid, senderJid))) return;

    const targets = getMentionedJids(msg);
    if (!targets.length) {
      await reply(sock, jid, msg, "❌ Mention at least one user to promote.");
      return;
    }

    try {
      await sock.groupParticipantsUpdate(jid, targets, "promote");
      invalidateGroupCache(jid);
      await react(sock, msg, "⭐");
    } catch (err) {
      logger.error({ err }, "promote failed");
      await reply(sock, jid, msg, "❌ Failed to promote participant.");
    }
  },

  async demote(sock, msg, _args, jid, senderJid) {
    if (!(await requireGroupAdmin(sock, msg, jid, senderJid))) return;

    const targets = getMentionedJids(msg);
    if (!targets.length) {
      await reply(sock, jid, msg, "❌ Mention at least one user to demote.");
      return;
    }

    const botJid = (sock.user?.id ?? "").split(":")[0] + "@s.whatsapp.net";
    if (targets.includes(botJid)) {
      await reply(sock, jid, msg, "❌ I cannot demote myself.");
      return;
    }

    try {
      await sock.groupParticipantsUpdate(jid, targets, "demote");
      invalidateGroupCache(jid);
      await react(sock, msg, "✅");
    } catch (err) {
      logger.error({ err }, "demote failed");
      await reply(sock, jid, msg, "❌ Failed to demote participant.");
    }
  },

  async everyone(sock, msg, args, jid, senderJid) {
    if (!isJidGroup(jid)) {
      await reply(sock, jid, msg, "❌ This command only works in groups.");
      return;
    }
    if (!(await isSenderAdmin(sock, jid, senderJid))) {
      await reply(sock, jid, msg, "❌ Only admins can tag everyone.");
      return;
    }

    const meta = await getGroupMeta(sock, jid);
    if (!meta) {
      await reply(sock, jid, msg, "❌ Could not fetch group info.");
      return;
    }

    const mentions = meta.participants.map((p) => p.id);
    const customMsg = args.join(" ").trim() || "📢 Attention everyone!";
    const text = `${customMsg}\n\n${mentions.map((m) => `@${m.split("@")[0]}`).join(" ")}`;

    await sock.sendMessage(jid, { text, mentions }, { quoted: msg });
  },

  async mute(sock, msg, _args, jid, senderJid) {
    if (!(await requireGroupAdmin(sock, msg, jid, senderJid))) return;

    try {
      await sock.groupSettingUpdate(jid, "announcement");
      await react(sock, msg, "🔇");
    } catch (err) {
      logger.error({ err }, "mute failed");
      await reply(sock, jid, msg, "❌ Failed to mute group.");
    }
  },

  async unmute(sock, msg, _args, jid, senderJid) {
    if (!(await requireGroupAdmin(sock, msg, jid, senderJid))) return;

    try {
      await sock.groupSettingUpdate(jid, "not_announcement");
      await react(sock, msg, "🔊");
    } catch (err) {
      logger.error({ err }, "unmute failed");
      await reply(sock, jid, msg, "❌ Failed to unmute group.");
    }
  },

  async warn(sock, msg, args, jid, senderJid) {
    if (!(await requireGroupAdmin(sock, msg, jid, senderJid))) return;

    const targets = getMentionedJids(msg);
    if (!targets.length) {
      await reply(sock, jid, msg, "❌ Mention the user you want to warn.");
      return;
    }

    const botJid = (sock.user?.id ?? "").split(":")[0] + "@s.whatsapp.net";
    const reason = args.filter((a) => !a.startsWith("@")).join(" ").trim();

    for (const target of targets) {
      if (target === botJid) {
        await reply(sock, jid, msg, "❌ You cannot warn the bot.");
        continue;
      }
      if (target === senderJid) {
        await reply(sock, jid, msg, "❌ You cannot warn yourself.");
        continue;
      }

      const { count, limit, shouldKick } = addWarn(jid, target, reason);
      const num = target.split("@")[0];

      if (shouldKick) {
        try {
          await sock.groupParticipantsUpdate(jid, [target], "remove");
          invalidateGroupCache(jid);
          await reply(
            sock, jid, msg,
            `⚠️ @${num} has been warned and *auto-kicked* for reaching ${limit}/${limit} warnings.\n_Reason: ${reason || "No reason given"}_`,
          );
          await sock.sendMessage(jid, { mentions: [target], text: "" });
        } catch (err) {
          logger.error({ err }, "auto-kick after warn failed");
          await reply(sock, jid, msg, `⚠️ @${num} hit the warn limit (${limit}) but I couldn't kick them — make sure I'm an admin.`);
        }
      } else {
        await reply(
          sock, jid, msg,
          `⚠️ *Warning ${count}/${limit}* issued to @${num}.\n_Reason: ${reason || "No reason given"}_\n\nThey will be kicked at ${limit} warnings.`,
        );
      }
    }
  },

  async warns(sock, msg, _args, jid, senderJid) {
    if (!(await requireGroupAdmin(sock, msg, jid, senderJid))) return;

    const targets = getMentionedJids(msg);
    if (!targets.length) {
      await reply(sock, jid, msg, "❌ Mention the user to check warnings for.");
      return;
    }

    for (const target of targets) {
      const { count, limit, reasons } = getWarns(jid, target);
      const num = target.split("@")[0];

      if (count === 0) {
        await reply(sock, jid, msg, `✅ @${num} has no warnings.`);
      } else {
        const reasonList = reasons
          .map((r, i) => `  ${i + 1}. ${r}`)
          .join("\n");
        await reply(
          sock, jid, msg,
          `⚠️ *@${num} — ${count}/${limit} warnings:*\n${reasonList}`,
        );
      }
    }
  },

  async clearwarn(sock, msg, _args, jid, senderJid) {
    if (!(await requireGroupAdmin(sock, msg, jid, senderJid))) return;

    const targets = getMentionedJids(msg);
    if (!targets.length) {
      await reply(sock, jid, msg, "❌ Mention the user whose warnings you want to clear.");
      return;
    }

    for (const target of targets) {
      clearWarns(jid, target);
      await reply(sock, jid, msg, `✅ Warnings cleared for @${target.split("@")[0]}.`);
    }
  },

  async warnlimit(sock, msg, args, jid, senderJid) {
    if (!(await requireGroupAdmin(sock, msg, jid, senderJid))) return;

    const num = parseInt(args[0] ?? "", 10);
    if (isNaN(num) || num < 1 || num > 20) {
      const current = getWarnLimit(jid);
      await reply(sock, jid, msg, `ℹ️ Current warn limit: *${current}*\nUsage: *.warnlimit <1-20>*`);
      return;
    }

    setWarnLimit(jid, num);
    await reply(sock, jid, msg, `✅ Warn limit set to *${num}*. Users will be auto-kicked after ${num} warnings.`);
  },

  async info(sock, msg, _args, jid) {
    if (!isJidGroup(jid)) {
      await reply(sock, jid, msg, "❌ This command only works in groups.");
      return;
    }

    const meta = await getGroupMeta(sock, jid);
    if (!meta) {
      await reply(sock, jid, msg, "❌ Could not fetch group info.");
      return;
    }

    const admins = meta.participants.filter(
      (p) => p.admin === "admin" || p.admin === "superadmin",
    );
    const created = meta.creation
      ? new Date(meta.creation * 1000).toLocaleDateString()
      : "Unknown";

    const warnLimit = getWarnLimit(jid);

    const text =
      `*📋 Group Info*\n\n` +
      `*Name:* ${meta.subject}\n` +
      `*Members:* ${meta.participants.length}\n` +
      `*Admins:* ${admins.length}\n` +
      `*Created:* ${created}\n` +
      `*Warn limit:* ${warnLimit}\n` +
      (meta.desc ? `*Description:* ${meta.desc}` : "");

    await reply(sock, jid, msg, text);
  },
};

commands.ban = commands.kick;
commands.tagall = commands.everyone;
commands.clearwarns = commands.clearwarn;

export async function handleCommand(
  sock: WASocket,
  msg: WAMessage,
  rawText: string,
  jid: string,
): Promise<void> {
  const [rawCmd, ...args] = rawText.trim().split(/\s+/);
  const cmd = rawCmd!.slice(1).toLowerCase();

  const handler = commands[cmd];
  if (!handler) return;

  const senderJid =
    msg.key.participant ??
    msg.key.remoteJid ??
    "";

  logger.info({ cmd, jid, sender: senderJid }, "Command received");

  try {
    await handler(sock, msg, args, jid, senderJid);
  } catch (err) {
    logger.error({ err, cmd }, "Unhandled command error");
    await reply(sock, jid, msg, "❌ An unexpected error occurred.");
  }
}
