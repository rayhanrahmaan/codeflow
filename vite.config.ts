import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5179 },
  // Relative base so the static build works on GitHub Pages sub-paths too.
  base: "./",
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    coverage: {
      provider: "v8",
      include: ["src/compiler/**/*.ts"],
      reporter: ["text", "html"],
    },
  },
});
