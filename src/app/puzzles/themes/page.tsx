import { pageMetadata } from "@/config/seo";
import { PracticePage } from '@/components/puzzles/Practice';
export const metadata = pageMetadata("/puzzles/themes/", "Themed chess practice", "Practice chess tactics by theme, including forks, pins, discovered attacks and checkmates.", true);
export default function Page(){return <PracticePage mode="theme"/>;}
