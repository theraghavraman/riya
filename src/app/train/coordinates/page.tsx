import { pageMetadata } from "@/config/seo";
import { CoordinateTrainer } from "@/components/train/CoordinateTrainer";
export const metadata = pageMetadata("/train/coordinates/", "Coordinate trainer", "Learn the chessboard by heart: find or name as many squares as you can in 30 seconds, from White's or Black's side.", true);
export default function Page() { return <CoordinateTrainer />; }
