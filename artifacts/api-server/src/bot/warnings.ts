import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { logger } from "../lib/logger";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STORAGE_DIR = process.env["BOT_STORAGE_DIR"] ?? path.resolve(__dirname, "../../");
const DATA_FILE = path.join(STORAGE_DIR, "data", "warnings.json");

const DEFAULT_WARN_LIMIT = 3;

interface UserWarnings {
  count: number;
  reasons: string[];
}

interface GroupData {
  warnLimit: number;
  users: Record<string, UserWarnings>;
}

type Store = Record<string, GroupData>;

let store: Store = {};
let dirty = false;

async function ensureDataDir() {
  await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
}

export async function loadWarnings() {
  try {
    await ensureDataDir();
    const raw = await fs.readFile(DATA_FILE, "utf8");
    store = JSON.parse(raw) as Store;
    logger.info("Warning data loaded.");
  } catch {
    store = {};
  }
}

async function persist() {
  if (!dirty) return;
  try {
    await ensureDataDir();
    await fs.writeFile(DATA_FILE, JSON.stringify(store, null, 2), "utf8");
    dirty = false;
  } catch (err) {
    logger.error({ err }, "Failed to persist warning data");
  }
}

setInterval(() => { persist().catch(() => {}); }, 10_000);

function getGroup(groupJid: string): GroupData {
  if (!store[groupJid]) {
    store[groupJid] = { warnLimit: DEFAULT_WARN_LIMIT, users: {} };
  }
  return store[groupJid]!;
}

export function addWarn(
  groupJid: string,
  userJid: string,
  reason: string,
): { count: number; limit: number; shouldKick: boolean } {
  const group = getGroup(groupJid);
  if (!group.users[userJid]) {
    group.users[userJid] = { count: 0, reasons: [] };
  }
  const user = group.users[userJid]!;
  user.count += 1;
  user.reasons.push(reason || "No reason given");
  dirty = true;

  const shouldKick = user.count >= group.warnLimit;
  if (shouldKick) {
    delete group.users[userJid];
    dirty = true;
  }

  return { count: user.count, limit: group.warnLimit, shouldKick };
}

export function getWarns(
  groupJid: string,
  userJid: string,
): { count: number; limit: number; reasons: string[] } {
  const group = getGroup(groupJid);
  const user = group.users[userJid] ?? { count: 0, reasons: [] };
  return { count: user.count, limit: group.warnLimit, reasons: user.reasons };
}

export function clearWarns(groupJid: string, userJid: string): void {
  const group = getGroup(groupJid);
  delete group.users[userJid];
  dirty = true;
}

export function setWarnLimit(groupJid: string, limit: number): void {
  const group = getGroup(groupJid);
  group.warnLimit = limit;
  dirty = true;
}

export function getWarnLimit(groupJid: string): number {
  return getGroup(groupJid).warnLimit;
}

export async function flushWarnings() {
  dirty = true;
  await persist();
}
