"use client";

import { useEffect, useState } from "react";

/** A thin bar at the top of the window showing how far down the page you have read. Decorative. */
export function ReadingProgress() {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const update = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, window.scrollY / max) : 0);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-40 h-1">
      <div
        className="h-full origin-left bg-gradient-to-r from-sky-500 to-violet-500"
        style={{ transform: `scaleX(${progress})` }}
      />
    </div>
  );
}
