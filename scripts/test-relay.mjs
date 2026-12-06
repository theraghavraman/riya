// Local signalling relay for the online-play browser test only. Real deployments
// use public Nostr relays (src/config/online.json) and never this script.
import { createWsRelayServer } from '@trystero-p2p/ws-relay/server';
const port = Number(process.env.RELAY_PORT ?? 4310);
const relay = createWsRelayServer({ host: '127.0.0.1', port });
await relay.ready;
console.log(`Test relay: ws://127.0.0.1:${port}`);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => relay.close().finally(() => process.exit(0)));
