export const SITE_NAME = "System Design Lab";

export const SITE_DESCRIPTION =
  "Learn system design with interactive lessons, worked case studies, and a drag-and-drop simulator that shows where your design breaks.";

/** Set NEXT_PUBLIC_SITE_URL in production so canonical links and the sitemap use the real domain. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
