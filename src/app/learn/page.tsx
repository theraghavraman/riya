import { pageMetadata } from "@/config/seo";
import { Learn } from "@/components/learn/Learn";
export const metadata = pageMetadata("/learn/", "Learn chess", "Sixteen short interactive lessons: the board, how every piece moves, check and checkmate, special moves, forks, pins and checkmate patterns.", true);
export default function Page() { return <Learn />; }
