import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A self-contained server for the Docker image; Vercel builds without it.
  output: process.env.STANDALONE === "1" ? "standalone" : undefined,
  // Sample postings are read from disk by /analyze.
  outputFileTracingIncludes: { "/analyze": ["./samples/postings/**/*"] },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
