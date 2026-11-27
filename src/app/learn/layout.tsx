import { LessonNav } from "@/components/learn/LessonNav";
import { LESSONS } from "@/content/registry";

export default function LearnLayout({ children }: LayoutProps<"/learn">) {
  return (
    <div className="flex min-h-dvh">
      <LessonNav lessons={LESSONS} />
      <main className="min-w-0 flex-1 px-6 py-10">
        <div className="mx-auto max-w-3xl">{children}</div>
      </main>
    </div>
  );
}
