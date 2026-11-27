import type { MDXComponents } from "mdx/types";
import Link from "next/link";
import type { ComponentProps } from "react";
import { Callout } from "@/components/learn/Callout";
import { Quiz } from "@/components/learn/Quiz";
import { StudyLink } from "@/components/learn/StudyLink";
import { BacklogDemo } from "@/components/learn/widgets/BacklogDemo";
import { BloomDemo, ConsumerGroupDemo, SearchDemo, SnowflakeDemo, StreamWindowDemo } from "@/components/learn/widgets/DataWidgets";
import { ConflictDemo, ElectionDemo, GossipDemo, LockDemo, RegionDemo, TransactionDemo } from "@/components/learn/widgets/DistributedWidgets";
import {
  AvailabilityDemo,
  ErrorBudgetDemo,
  EstimatorDemo,
  IndexDemo,
  PaginationDemo,
  RequestPathDemo,
} from "@/components/learn/widgets/FoundationsWidgets";
import { AutoscaleDemo, BalancingDemo, RateLimiterDemo, ResilienceDemo, RingDemo } from "@/components/learn/widgets/TrafficWidgets";
import { CacheDemo } from "@/components/learn/widgets/CacheDemo";
import { PartitionDemo } from "@/components/learn/widgets/PartitionDemo";
import { QuorumDemo } from "@/components/learn/widgets/QuorumDemo";
import { ReplicationDemo } from "@/components/learn/widgets/ReplicationDemo";
import { ScalingDemo } from "@/components/learn/widgets/ScalingDemo";

function Anchor({ href = "", ...props }: ComponentProps<"a">) {
  const className = "text-sky-700 underline hover:no-underline dark:text-sky-400";
  if (href.startsWith("/")) return <Link href={href} className={className} {...props} />;
  return <a href={href} className={className} rel="noopener noreferrer" {...props} />;
}

const components: MDXComponents = {
  h1: (p) => <h1 className="mb-4 text-3xl font-bold tracking-tight" {...p} />,
  h2: (p) => <h2 className="mb-3 mt-10 text-xl font-semibold" {...p} />,
  h3: (p) => <h3 className="mb-2 mt-6 text-lg font-semibold" {...p} />,
  p: (p) => <p className="my-4 leading-7" {...p} />,
  ul: (p) => <ul className="my-4 list-disc space-y-1 pl-6" {...p} />,
  ol: (p) => <ol className="my-4 list-decimal space-y-1 pl-6" {...p} />,
  blockquote: (p) => <blockquote className="my-4 border-l-4 border-zinc-300 pl-4 italic dark:border-zinc-700" {...p} />,
  code: (p) => <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-[0.9em] dark:bg-zinc-800" {...p} />,
  pre: (p) => (
    <pre className="my-4 overflow-x-auto rounded-lg bg-zinc-100 p-4 text-sm dark:bg-zinc-900 [&_code]:bg-transparent [&_code]:p-0" {...p} />
  ),
  table: (p) => (
    <div className="my-4 overflow-x-auto">
      <table className="w-full border-collapse text-sm" {...p} />
    </div>
  ),
  th: (p) => <th className="border-b border-zinc-300 px-3 py-2 text-left font-semibold dark:border-zinc-700" {...p} />,
  td: (p) => <td className="border-b border-zinc-200 px-3 py-2 dark:border-zinc-800" {...p} />,
  hr: () => <hr className="my-8 border-zinc-200 dark:border-zinc-800" />,
  a: Anchor,
  Callout,
  Quiz,
  StudyLink,
  ScalingDemo,
  ReplicationDemo,
  PartitionDemo,
  CacheDemo,
  QuorumDemo,
  BacklogDemo,
  EstimatorDemo,
  RequestPathDemo,
  PaginationDemo,
  IndexDemo,
  AvailabilityDemo,
  ErrorBudgetDemo,
  BalancingDemo,
  RingDemo,
  RateLimiterDemo,
  ResilienceDemo,
  AutoscaleDemo,
  SnowflakeDemo,
  BloomDemo,
  SearchDemo,
  StreamWindowDemo,
  ConsumerGroupDemo,
  ElectionDemo,
  TransactionDemo,
  ConflictDemo,
  GossipDemo,
  LockDemo,
  RegionDemo,
};

export function useMDXComponents(): MDXComponents {
  return components;
}
