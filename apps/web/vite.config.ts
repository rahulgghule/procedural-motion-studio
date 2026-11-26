import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: { "/api": "http://127.0.0.1:4310" },
  },
  build: {
    rollupOptions: {
      // index.html = the studio UI; render.html = headless render target used by export
      input: { main: here("./index.html"), render: here("./render.html") },
    },
  },
});
