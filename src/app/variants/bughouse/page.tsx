import { pageMetadata } from "@/config/seo";
import {BughousePlay} from '@/components/multiplayer/BughousePlay';
export const metadata = pageMetadata("/variants/bughouse/", "Bughouse Chess", "Play linked-board Bughouse with four local seats, partner reserves, piece drops and optional clocks.", true);
export default function Page(){return <BughousePlay/>;}
