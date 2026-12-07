import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

export default defineConfig({
  plugins: [tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./agent-inc-live/src", import.meta.url)) },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Keep stable libraries separately cached from app/UI changes.
          if (id.includes("/node_modules/three/")) return "three-engine";
          if (/\/node_modules\/(react|react-dom|scheduler)\//.test(id)) return "react-vendor";
          if (/\/node_modules\/@(base-ui|shadcn|ui-sdk)\//.test(id)) return "ui-vendor";
          if (id.includes("/node_modules/lucide-react/")) return "icon-vendor";
        },
      },
    },
  },
});
