import { mergeConfig, defineConfig } from "vitest/config";
import base from "../../vitest.config";

/** Só o gerador dos PDFs de prova (fora da suíte: precisa do Chromium e demora). Uso em tests/pdfs/gerar.mjs */
export default defineConfig(() => {
  const c = mergeConfig(base, {});
  c.test = { ...c.test, include: ["tests/pdfs/**/*.gerar.ts"], globalSetup: [], setupFiles: [] };
  return c;
});
