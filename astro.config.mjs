// @ts-check
import { defineConfig } from "astro/config";
import { loadEnv } from "vite";

// Read PORT from .env so the proxy always targets the same port as the Express server.
const { PORT } = loadEnv(process.env.NODE_ENV ?? "development", process.cwd(), "");

// https://astro.build/config
export default defineConfig({
  // The production address. Used for canonical URLs and link-preview (OpenGraph) image URLs, which must be absolute.
  site: "https://stuporbowl.org",
  vite: {
    server: {
      // Dev only: the browser calls /api on the Astro dev server, which forwards it to Express.
      // In production Express serves both the site and /api, so this isn't used.
      proxy: {
        "/api": {
          target: `http://localhost:${PORT || 3001}`,
          changeOrigin: true,
          // Requests reach Express from the proxy, not the browser, so drop the browser's Origin.
          // This lets any dev host (localhost or a LAN IP) through without adding it to the CORS list.
          configure: (proxy) => {
            proxy.on("proxyReq", (proxyReq) => proxyReq.removeHeader("origin"));
          },
        },
      },
    },
  },
});
