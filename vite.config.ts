import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5179 },
  // GitHub Pages serves the site under /mini-compiler-visualizer/ (the deploy
  // workflow sets GITHUB_PAGES=true). Everywhere else (local dev, Vercel,
  // a plain `npm run build`) the site lives at the domain root.
  base: process.env.GITHUB_PAGES === "true" ? "/mini-compiler-visualizer/" : "/",
  build: {
    rolldownOptions: {
      output: {
        // Split the bundle so no chunk is over 500 kB and libraries cache separately:
        // the editor (CodeMirror), React, the icons, and our own code.
        codeSplitting: {
          groups: [
            {
              name: "codemirror",
              test: /node_modules[\\/](@codemirror|@uiw|@lezer|crelt|style-mod|w3c-keyname)[\\/]/,
            },
            { name: "react", test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: "icons", test: /node_modules[\\/]lucide-react[\\/]/ },
          ],
        },
      },
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    coverage: {
      provider: "v8",
      include: ["src/compiler/**/*.ts"],
      reporter: ["text", "html"],
      // CI fails if coverage of the compiler drops below 90%.
      thresholds: { statements: 90, branches: 90, functions: 90, lines: 90 },
    },
  },
});
