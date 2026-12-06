import { pageMetadata } from "@/config/seo";
import {StatsPage} from '@/components/puzzles/PuzzleStats';
export const metadata = pageMetadata("/puzzles/stats/", "Puzzle statistics", "See your local chess puzzle rating, practice statistics and progress.", false);
export default function Page(){return <StatsPage/>;}
