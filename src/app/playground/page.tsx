import type { Metadata } from "next";
import { Playground } from "@/components/diagram/Playground";

export const metadata: Metadata = {
  title: "Playground | System Design Lab",
  description: "Drag components onto a canvas, wire them up, and simulate traffic to find the bottleneck.",
};

export default function PlaygroundPage() {
  return <Playground />;
}
