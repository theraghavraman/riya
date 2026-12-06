import { pageMetadata } from "@/config/seo";
import {DuelPage} from '@/components/extras/Duel';export const metadata = pageMetadata("/puzzles/duel/", "Puzzle Duel", "Race through the same chess puzzle sequence in two tabs on the same device.", true);export default function Page(){return <DuelPage/>;}
