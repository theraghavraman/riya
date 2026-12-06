import { pageMetadata } from "@/config/seo";
import {Notifications} from '@/components/extras/Notifications';export const metadata = pageMetadata("/notifications/", "Notifications", "Review your browser-local Riya notices and activity.", false);export default function Page(){return <Notifications/>;}
