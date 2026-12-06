// Connects two browsers through Trystero. Public Nostr relays only introduce the
// players (encrypted with the invite's secret); moves then travel directly between
// the two browsers over WebRTC. Nothing here needs a server of our own.

import ONLINE from "@/config/online.json";
import type { PeerChannel, RoomProblem, WireMessage } from "./OnlineGameController";

/** Optional relay for strict networks, set at build time (see README, "Online play"). */
function turnConfig() {
  const urls = (process.env.NEXT_PUBLIC_TURN_URLS ?? "").split(",").map((u) => u.trim()).filter(Boolean);
  if (!urls.length) return undefined;
  return [{ urls, username: process.env.NEXT_PUBLIC_TURN_USERNAME || undefined, credential: process.env.NEXT_PUBLIC_TURN_CREDENTIAL || undefined }];
}

/** Local relay used only by the automated browser tests (never set for a real deployment). */
const TEST_RELAY = process.env.NEXT_PUBLIC_P2P_TEST_RELAY ?? "";
const RELAY_GRACE_MS = 8_000;

type TrysteroRoom = {
  ready: Promise<void>;
  makeAction: (name: string) => {
    send: (data: unknown, options?: { target?: string | string[] | null }) => Promise<void>;
    onMessage: (handler: (data: unknown, context: { userId: string; peerId: string }) => unknown) => () => void;
  };
  getSelf: () => Promise<{ userId: string }>;
  getUsers: () => Readonly<Record<string, { peerIds: string[] }>>;
  onUserJoin: (handler: (c: { userId: string }) => unknown, options?: { replay?: boolean }) => () => void;
  onUserLeave: (handler: (c: { userId: string }) => unknown) => () => void;
  onError: (handler: (e: { code: string; message: string; turnConfigured?: boolean }) => unknown) => () => void;
  leave: () => Promise<void>;
};

export async function joinTable(roomId: string, key: string): Promise<PeerChannel> {
  const mod = TEST_RELAY ? await import("@trystero-p2p/ws-relay") : await import("trystero");
  const joinRoom = mod.joinRoom as unknown as (config: Record<string, unknown>, roomId: string) => TrysteroRoom;
  const turn = turnConfig();
  const room = joinRoom(
    {
      appId: ONLINE.appId,
      password: key,
      maxUsers: 2,
      // Every listed relay is used; any one of them is enough for the introduction.
      relayConfig: { urls: TEST_RELAY ? [TEST_RELAY] : ONLINE.relays },
      ...(turn ? { turnConfig: turn } : {}),
    },
    roomId,
  );
  const action = room.makeAction("riya-game");
  const { userId: selfId } = await room.getSelf();
  const problems = new Set<(p: RoomProblem) => void>();
  const report = (p: RoomProblem) => problems.forEach((h) => h(p));
  room.onError((e) => {
    if (e.code === "room-full") report({ kind: "full" });
    else if (e.code === "relay-failed") report({ kind: "relays", message: e.message });
    else if (e.code === "peer-connect-failed") report({ kind: "direct-failed", turnConfigured: !!e.turnConfigured });
    else report({ kind: "other", message: e.message });
  });
  // Trystero keeps retrying relays quietly; tell the player when none can be reached
  // (offline, or a network that blocks them) and when one comes back.
  const getSockets = (mod as { getRelaySockets?: () => Record<string, WebSocket> }).getRelaySockets;
  const startedAt = Date.now();
  let relaysDown = false;
  const watch = setInterval(() => {
    const sockets = Object.values(getSockets?.() ?? {});
    const open = sockets.filter((s) => s.readyState === 1).length;
    if (!open && !relaysDown && Date.now() - startedAt > RELAY_GRACE_MS) {
      relaysDown = true;
      report({ kind: "relays", message: "No matchmaking relay can be reached." });
    } else if (open && relaysDown) {
      relaysDown = false;
      report({ kind: "relays-ok" });
    }
  }, 2_000);
  let closed = false;
  return {
    selfId,
    send(message: WireMessage, toUserId?: string) {
      if (closed) return;
      const target = toUserId ? room.getUsers()[toUserId]?.peerIds ?? null : null;
      if (toUserId && !target?.length) return;
      void action.send(message, target ? { target } : undefined).catch(() => { /* peer went away mid-send */ });
    },
    onMessage(handler) { action.onMessage((data, { userId }) => handler(data, userId)); },
    onJoin(handler) { room.onUserJoin(({ userId }) => handler(userId), { replay: true }); },
    onLeave(handler) { room.onUserLeave(({ userId }) => handler(userId)); },
    onProblem(handler) { problems.add(handler); },
    close() { closed = true; clearInterval(watch); void room.leave().catch(() => {}); },
  };
}
