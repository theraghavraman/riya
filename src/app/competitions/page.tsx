import { pageMetadata } from "@/config/seo";
import {Tournaments} from '@/components/extras/Tournaments';export const metadata = pageMetadata("/competitions/", "Local competitions", "Create local chess events and manage participants, rounds and standings on your own device.", true);export default function Page(){return <Tournaments/>;}
