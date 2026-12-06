import { pageMetadata } from "@/config/seo";
import {Settings} from '@/components/extras/Settings';export const metadata = pageMetadata("/settings/", "Settings", "Customize Riya’s board, pieces, sound, move preferences and local settings.", false);export default function Page(){return <Settings/>;}
