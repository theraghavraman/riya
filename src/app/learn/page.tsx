import { pageMetadata } from "@/config/seo";
import { Learn } from "@/components/learn/Learn";
export const metadata = pageMetadata("/learn/", "Learn chess", "24 short interactive lessons: the board, how every piece moves, check and checkmate, special moves, tactics, endgames and your first openings.", true);
export default function Page() { return <Learn />; }
