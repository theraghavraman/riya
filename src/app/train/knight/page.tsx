import { pageMetadata } from "@/config/seo";
import { KnightRoutes } from "@/components/train/KnightRoutes";
export const metadata = pageMetadata("/train/knight/", "Knight routes", "Steer a knight to the target square in the fewest hops: a quick board-vision drill for spotting forks.", true);
export default function Page() { return <KnightRoutes />; }
