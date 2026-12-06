import { pageMetadata } from "@/config/seo";
import { notFound } from "next/navigation";
import { VARIANTS } from "@/lib/variants";
import { VariantPlay } from "@/components/variants/VariantPlay";
export const dynamicParams=false;
export function generateStaticParams(){return VARIANTS.map(v=>({id:v.id}));}
export async function generateMetadata({params}:{params:Promise<{id:string}>}){const {id}=await params;const variant=VARIANTS.find(v=>v.id===id);if(!variant)notFound();return pageMetadata(`/variants/${variant.id}/`, `${variant.name} Chess`, variant.description);}
export default async function VariantPage({params}:{params:Promise<{id:string}>}){const {id}=await params;const variant=VARIANTS.find(v=>v.id===id);if(!variant)notFound();return <VariantPlay variant={variant}/>;}
