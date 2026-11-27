import type { MetadataRoute } from "next";
import { LESSONS } from "@/content/registry";
import { STUDIES } from "@/content/studies";
import { lessonHref } from "@/lib/lessons";
import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = ["", "/learn", "/playground", ...LESSONS.map(lessonHref), ...STUDIES.map((s) => `/design/${s.id}`)];
  return paths.map((path) => ({ url: `${SITE_URL}${path}` }));
}
