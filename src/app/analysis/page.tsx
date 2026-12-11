import { pageMetadata } from "@/config/seo";
import {AnalysisStudio} from '@/components/analysis/AnalysisStudio';
export const metadata = pageMetadata("/analysis/", "Game Review & Analysis board", "Review your chess games move by move with accuracy, move classifications, key moments and coach notes, or explore positions with a live engine.", true);
export default function Page(){return <AnalysisStudio/>;}
