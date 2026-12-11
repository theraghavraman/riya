import { pageMetadata } from "@/config/seo";
import { OpeningLibrary } from "@/components/learn/OpeningLibrary";
export const metadata = pageMetadata("/learn/openings/", "Opening library", "Every named chess opening, 3,865 lines from ECO A00 to E99: search by name, ECO code or moves, step through lines, practise them and explore positions.", true);
export default function Page() { return <OpeningLibrary />; }
