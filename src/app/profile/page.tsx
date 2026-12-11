import { pageMetadata } from "@/config/seo";
import { Profile } from "@/components/train/Profile";
export const metadata = pageMetadata("/profile/", "Profile", "Your statistics against Riya's bots, achievements and a backup of your local progress.", false);
export default function Page() { return <Profile />; }
