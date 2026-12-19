import path from "node:path";
import { defineConfig, loadEnv, normalizePath } from "vite";
import react from "@vitejs/plugin-react";
import { wardrobeImportApi } from "./scripts/import-job-api.mjs";
import { responsiveImageApi } from "./scripts/responsive-image-api.mjs";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const privatePaths = [
    "data/**",
    (env.WARDROBE_DATA_DIR || "data") + "/**",
    env.WARDROBE_MODEL_REFERENCE || "data/model-reference.png",
  ].map((file) => normalizePath(path.resolve(file)));
  return {
    optimizeDeps: {
      include: ["react", "react-dom/client"],
    },
    server: {
      host: "0.0.0.0",
      // Keep private files out of Vite's static server as well as the public gallery API.
      fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", ...privatePaths] },
      allowedHosts: ["terminal.local"],
      warmup: {
        clientFiles: ["./src/main.jsx"],
      },
    },
    preview: {
      host: "0.0.0.0",
      port: 4173,
      allowedHosts: ["localhost"],
    },
    plugins: [react(), responsiveImageApi(), wardrobeImportApi({ env })],
  };
});
