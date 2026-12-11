import { pageMetadata } from "@/config/seo";
import { PositionEditor } from "@/components/train/PositionEditor";
export const metadata = pageMetadata("/train/editor/", "Board editor", "Set up any chess position, check that it is legal, then analyse it or play it out against the engine.", true);
export default function Page() { return <PositionEditor />; }
