import createMDX from "@next/mdx";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  pageExtensions: ["ts", "tsx", "md", "mdx"],
  cacheComponents: true,
  // With partial prefetching on, an unknown lesson URL is answered from a prerendered shell with a
  // 200 status and only then shows "not found" (a soft 404). Off, unknown URLs get a real 404.
  // Every valid lesson and study is still prerendered. Revisit when Next makes it the only mode.
  partialPrefetching: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

// Plugins are referenced by name so Turbopack can load them.
const withMDX = createMDX({ options: { remarkPlugins: ["remark-gfm"] } });

export default withMDX(nextConfig);
