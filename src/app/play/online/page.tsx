import { pageMetadata } from "@/config/seo";
import { OnlinePlay } from "@/components/online/OnlinePlay";

export const metadata = pageMetadata("/play/online/", "Play a friend online", "Send a link and play chess with a friend in real time. Your browsers connect directly: no accounts, no server, nothing to install.", true);

export default function PlayOnlinePage() {
  return <OnlinePlay />;
}
