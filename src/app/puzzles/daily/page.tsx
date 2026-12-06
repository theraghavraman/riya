import { pageMetadata } from "@/config/seo";
import { PracticePage } from '@/components/puzzles/Practice';
export const metadata = pageMetadata("/puzzles/daily/", "Puzzle of the Day", "Solve the daily chess puzzle and challenge your tactical calculation.", true);
export default function Page(){return <PracticePage mode="daily"/>;}
