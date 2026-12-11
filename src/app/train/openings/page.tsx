import { pageMetadata } from "@/config/seo";
import { OpeningTrainer } from "@/components/train/OpeningTrainer";
export const metadata = pageMetadata("/train/openings/", "Opening trainer", "Learn main lines of the Italian, Ruy Lopez, Sicilian, French, King's Indian and more, then review them with spaced repetition.", true);
export default function Page() { return <OpeningTrainer />; }
