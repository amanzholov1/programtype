import { defineConfig } from "vitest/config";

export default defineConfig({
  // GitHub Pages serves the site from /<repo>/; the deploy workflow sets BASE.
  base: process.env.BASE ?? "/",
  server: { port: 5173 },
  test: { environment: "node" },
});
