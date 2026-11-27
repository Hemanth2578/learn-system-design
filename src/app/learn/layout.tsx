import { LessonNav } from "@/components/learn/LessonNav";
import { ReadingProgress } from "@/components/learn/ReadingProgress";
import { LESSONS } from "@/content/registry";

export default function LearnLayout({ children }: LayoutProps<"/learn">) {
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <ReadingProgress />
      <LessonNav lessons={LESSONS} />
      <main id="main" tabIndex={-1} className="min-w-0 flex-1 px-4 py-8 outline-none sm:px-8 sm:py-12">
        <div className="mx-auto max-w-3xl">{children}</div>
      </main>
    </div>
  );
}
