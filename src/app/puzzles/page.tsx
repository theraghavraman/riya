import { pageMetadata } from "@/config/seo";
import { PracticePage } from '@/components/puzzles/Practice';
export const metadata = pageMetadata("/puzzles/", "Rated chess puzzles", "Train your chess tactics with rated puzzles, move-by-move feedback and local progress tracking.", true);
export default function Page(){return <PracticePage mode="rated"/>;}
