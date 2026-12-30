import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  root: "src/client",
  plugins: [react()],
  build: { outDir: "../../dist/client", emptyOutDir: true },
  // Trailing slash matters: "/api" alone would also catch the client's own /api.ts module.
  server: { proxy: { "/api/": "http://localhost:3000" } },
});
