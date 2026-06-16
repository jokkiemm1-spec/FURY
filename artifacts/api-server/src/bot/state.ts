export type BotStatus = "waiting_qr" | "connected" | "disconnected";

export const botState = {
  status: "disconnected" as BotStatus,
  qrDataUrl: null as string | null,
  connectedUser: null as string | null,
};
