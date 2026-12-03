import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

const workspaceRoot = fileURLToPath(new URL("../../", import.meta.url));

export default defineConfig(({ mode }) => {
  const { API_PORT, WEB_PORT } = loadEnv(mode, workspaceRoot, ["API_PORT", "WEB_PORT"]);

  return {
    plugins: [react(), tailwindcss()],
    envDir: false,
    server: {
      host: "127.0.0.1",
      port: Number(WEB_PORT || "5173"),
      strictPort: true,
      proxy: {
        "/api/": {
          target: `http://127.0.0.1:${API_PORT || "3001"}`,
          rewrite: (path) => path.replace(/^\/api/, ""),
        },
      },
    },
    preview: {
      host: "127.0.0.1",
      strictPort: true,
    },
  };
});
