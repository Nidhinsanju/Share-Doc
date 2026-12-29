import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page here is per-user (cookie session), so we keep classic dynamic rendering.
  serverExternalPackages: ["@libsql/client", "libsql"],
  turbopack: {
    // A package-lock.json in a parent folder would otherwise be picked as the workspace root.
    root: path.resolve(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
