import { pageMetadata } from "@/config/seo";
import { BotPlay } from "@/components/game/BotPlay";

export const metadata = pageMetadata("/play/bot/", "Play a bot", "Play chess against ten computer opponents, from beginner to full engine strength, with custom time controls and 3D or 2D boards.", true);

export default function PlayBotPage() {
  return <BotPlay />;
}
