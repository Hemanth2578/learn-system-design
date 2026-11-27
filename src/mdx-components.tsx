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
  h1: (p) => <h1 className="mb-6 text-4xl font-bold leading-tight tracking-tight" {...p} />,
  h2: (p) => (
    <h2
      className="mb-4 mt-14 flex items-center gap-3 text-2xl font-semibold tracking-tight before:h-7 before:w-1.5 before:shrink-0 before:rounded-full before:bg-gradient-to-b before:from-sky-500 before:to-violet-500 before:content-['']"
      {...p}
    />
  ),
  h3: (p) => <h3 className="mb-2 mt-8 text-lg font-semibold" {...p} />,
  p: (p) => <p className="my-4 text-[1.0625rem] leading-8 text-zinc-800 dark:text-zinc-200" {...p} />,
  ul: (p) => <ul className="my-4 list-disc space-y-2 pl-6 leading-7 marker:text-sky-600 dark:marker:text-sky-400" {...p} />,
  ol: (p) => <ol className="my-4 list-decimal space-y-2 pl-6 leading-7 marker:font-semibold marker:text-sky-700 dark:marker:text-sky-400" {...p} />,
  blockquote: (p) => <blockquote className="my-6 border-l-4 border-sky-300 pl-4 italic dark:border-sky-800" {...p} />,
  code: (p) => <code className="rounded-md bg-zinc-100 px-1.5 py-0.5 font-mono text-[0.88em] dark:bg-zinc-800" {...p} />,
  pre: (p) => (
    <pre className="my-6 overflow-x-auto rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-sm leading-6 dark:border-zinc-800 dark:bg-zinc-900 [&_code]:bg-transparent [&_code]:p-0" {...p} />
  ),
  table: (p) => (
    <div className="my-6 overflow-x-auto rounded-xl border border-zinc-200 shadow-sm dark:border-zinc-800">
      <table className="w-full border-collapse text-sm [&_tbody_tr:last-child_td]:border-b-0 [&_tbody_tr:nth-child(even)]:bg-zinc-50 dark:[&_tbody_tr:nth-child(even)]:bg-zinc-900/60" {...p} />
    </div>
  ),
  th: (p) => <th className="border-b border-zinc-200 bg-zinc-100 px-4 py-2.5 text-left align-top font-semibold dark:border-zinc-800 dark:bg-zinc-900" {...p} />,
  td: (p) => <td className="border-b border-zinc-200 px-4 py-2.5 align-top leading-6 dark:border-zinc-800" {...p} />,
  hr: () => <hr className="my-10 border-zinc-200 dark:border-zinc-800" />,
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
