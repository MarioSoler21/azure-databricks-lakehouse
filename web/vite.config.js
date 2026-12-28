import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// "single" mode inlines fonts and styles so scripts/single-file.mjs can write one HTML file.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  base: "./",
  build: mode === "single" ? { outDir: "dist-single", assetsInlineLimit: 10_000_000 } : { assetsInlineLimit: 0 },
}));
