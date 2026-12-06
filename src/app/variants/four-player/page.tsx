import { pageMetadata } from "@/config/seo";
import {FourPlayerPlay} from '@/components/multiplayer/FourPlayerPlay';
export const metadata = pageMetadata("/variants/four-player/", "Four-Player Chess", "Play local four-player chess on a cross-shaped board in team or free-for-all mode.", true);
export default function Page(){return <FourPlayerPlay/>;}
