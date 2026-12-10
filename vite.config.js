import { defineConfig } from "vite";

export default defineConfig({
  base: "/Image-Playground/",
  build: {
    target: "es2022",
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false
  },
  worker: {
    format: "es"
  }
});
