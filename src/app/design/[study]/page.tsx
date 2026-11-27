import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Playground } from "@/components/diagram/Playground";
import { STUDIES, findStudy } from "@/content/studies";

// Every real study is prerendered by generateStaticParams. An unknown one renders on request, where
// notFound() runs before the response starts, so it gets a real 404 status instead of a 200 page.
export const instant = false;

export function generateStaticParams() {
  return STUDIES.map((s) => ({ study: s.id }));
}

export async function generateMetadata({ params }: PageProps<"/design/[study]">): Promise<Metadata> {
  const { study } = await params;
  const config = findStudy(study);
  if (!config) return {};
  return {
    title: `Design: ${config.title}`,
    description: `Design a ${config.title.toLowerCase()} on the canvas and check it against the requirements.`,
  };
}

export default async function DesignPage({ params }: PageProps<"/design/[study]">) {
  const { study } = await params;
  const config = findStudy(study);
  if (!config) notFound();
  return <Playground study={config} />;
}
