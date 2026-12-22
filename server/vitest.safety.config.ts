import { defineConfig } from "vitest/config";
import path from "node:path";

// Sólo pruebas aisladas: db y storage se sustituyen por mocks en cada archivo.
// Nunca incluye las suites de integración ni sus setupFiles con fixtures reales.
export default defineConfig({
  test: {
    include: ["safety-tests/**/*.test.ts"],
    environment: "node",
    fileParallelism: false,
    env: { JWT_SECRET: "isolated-safety-tests-not-a-real-secret" },
  },
  resolve: {
    // "@" apunta al cliente (como en vite.config.ts) para probar su lógica pura sin navegador.
    alias: { "@shared": path.resolve(__dirname, "../shared"), "@": path.resolve(__dirname, "../client/src") },
  },
});
