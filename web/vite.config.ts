import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const maTarget = env.VITE_DEV_MA_URL || "http://127.0.0.1:8095";
  const maWsTarget = maTarget.replace(/^http/, "ws");

  return {
    base: "./",
    plugins: [react(), tailwindcss()],
    build: {
      outDir: path.resolve(__dirname, "../custom_components/tunema/www"),
      emptyOutDir: true,
      sourcemap: false,
      target: "es2022",
      rollupOptions: {
        output: {
          manualChunks: {
            react: ["react", "react-dom"],
            sendspin: ["@sendspin/sendspin-js"],
          },
        },
      },
    },
    server: {
      port: 5179,
      strictPort: true,
      proxy: {
        "/ma/ws": {
          target: maWsTarget,
          ws: true,
          changeOrigin: true,
          rewrite: () => "/ws",
        },
        "/ma/sendspin": {
          target: maWsTarget,
          ws: true,
          changeOrigin: true,
          rewrite: () => "/sendspin",
        },
        "/ma": {
          target: maTarget,
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/ma/, ""),
        },
      },
    },
  };
});
