import { pageMetadata } from "@/config/seo";
import {AnalysisStudio} from '@/components/analysis/AnalysisStudio';
export const metadata = pageMetadata("/analysis/", "Match Analysis & Analysis board", "Study positions, review chess games and explore engine lines in Riya’s local analysis studio.", true);
export default function Page(){return <AnalysisStudio/>;}
