import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // plain files in out/, any web server can host them
  output: "export",
  // Pin the root: a lockfile in a parent folder would otherwise be picked up.
  turbopack: { root: path.resolve(__dirname) },
};

export default nextConfig;
