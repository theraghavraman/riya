import { pageMetadata } from "@/config/seo";
import { EndgameTrainer } from "@/components/train/EndgameTrainer";
export const metadata = pageMetadata("/train/endgames/", "Endgame drills", "Practise basic checkmates, king and pawn endings, the Lucena and the Philidor against a full-strength engine.", true);
export default function Page() { return <EndgameTrainer />; }
