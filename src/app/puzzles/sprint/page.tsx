import { pageMetadata } from "@/config/seo";
import {SprintPage} from '@/components/puzzles/LocalSprint';
export const metadata = pageMetadata("/puzzles/sprint/", "Timed Puzzle Sprint", "Solve chess puzzles against the clock and track your local sprint records.", true);
export default function Page(){return <SprintPage/>;}
