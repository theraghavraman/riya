import { pageMetadata } from "@/config/seo";
import { TrainHub } from "@/components/train/TrainHub";
export const metadata = pageMetadata("/train/", "Chess training", "Train coordinates, opening lines and endgame technique with short, focused drills that run in your browser.", true);
export default function Page() { return <TrainHub />; }
