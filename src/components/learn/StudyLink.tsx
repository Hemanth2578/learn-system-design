import Link from "next/link";
import type { ReactNode } from "react";

/** The call to action at the end of a case study: opens the guided design canvas. */
export function StudyLink({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p className="my-6">
      <Link
        href={`/design/${id}`}
        className="inline-block rounded-lg bg-sky-600 px-4 py-2 font-medium text-white hover:bg-sky-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500"
      >
        {children}
      </Link>
    </p>
  );
}
