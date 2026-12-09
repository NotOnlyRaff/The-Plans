import { ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

const workspaceRoot = fileURLToPath(new URL("../../", import.meta.url));

export default defineConfig(({ mode }) => {
  const loaded = loadEnv(mode, workspaceRoot, ["API_PORT", "WEB_PORT"]);
  const apiPort = process.env.API_PORT || loaded.API_PORT || "3001";
  const webPort = process.env.WEB_PORT || loaded.WEB_PORT || "5173";

  return {
    plugins: [react(), tailwindcss()],
    envDir: false,
    server: {
      host: "127.0.0.1",
      port: Number(webPort),
      strictPort: true,
      proxy: {
        "/api/": {
          target: `http://127.0.0.1:${apiPort}`,
          rewrite: (path) => path.replace(/^\/api/, ""),
          configure(proxy) {
            proxy.on("error", (_error, _req, res) => {
              if (res instanceof ServerResponse && !res.headersSent) {
                res.writeHead(503, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
                res.end(JSON.stringify({
                  status: "unavailable",
                  code: "api_unreachable",
                  message: `L'API locale di THE PLAN non risponde su 127.0.0.1:${apiPort}.`,
                }));
              }
            });
          },
        },
      },
    },
    preview: {
      host: "127.0.0.1",
      strictPort: true,
    },
  };
});
