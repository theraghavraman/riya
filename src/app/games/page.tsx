import { pageMetadata } from "@/config/seo";
import { GamesHistory } from "@/components/game/GamesHistory";

export const metadata = pageMetadata("/games/", "My games", "Review locally saved chess games and export PGN files from your browser.", false);
export default function GamesPage() {
  return <GamesHistory />;
}
