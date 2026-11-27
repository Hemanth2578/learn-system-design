import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Playground } from "@/components/diagram/Playground";
import { STUDIES, findStudy } from "@/content/studies";

export function generateStaticParams() {
  return STUDIES.map((s) => ({ study: s.id }));
}

export async function generateMetadata({ params }: PageProps<"/design/[study]">): Promise<Metadata> {
  const { study } = await params;
  const config = findStudy(study);
  if (!config) return {};
  return {
    title: `Design: ${config.title} | System Design Lab`,
    description: `Design a ${config.title.toLowerCase()} on the canvas and check it against the requirements.`,
  };
}

export default function DesignPage({ params }: PageProps<"/design/[study]">) {
  // Reading params inside Suspense keeps the page shell instantly navigable.
  return (
    <Suspense fallback={<p className="p-6 text-sm text-zinc-500">Loading the design canvas...</p>}>
      <Study params={params} />
    </Suspense>
  );
}

async function Study({ params }: Pick<PageProps<"/design/[study]">, "params">) {
  const { study } = await params;
  const config = findStudy(study);
  if (!config) notFound();
  return <Playground study={config} />;
}
