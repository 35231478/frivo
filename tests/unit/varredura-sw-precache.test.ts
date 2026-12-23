/**
 * VO-35 (varredura de 22/12): o service worker não instalava. A lista do precache trazia os pedaços das janelas
 * por cima do escritório (rotas `@camada`, com `(.)` e `[id]`) escritos com `%5B…%5D`, e o servidor respondia 404.
 * Um 404 no precache derruba a instalação inteira (o worker fica "redundant"), e o app do colaborador não
 * reabria sem sinal. Esses pedaços saem do precache; os padrões do next-pwa continuam fora.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const RAIZ = path.resolve(__dirname, "../..");
const config = fs.readFileSync(path.join(RAIZ, "next.config.ts"), "utf8");

/** As regras como estão no next.config (avaliadas aqui, para testar contra nomes de arquivo reais do build) */
function regras(): RegExp[] {
  const m = config.match(/const EXCLUIR_DO_PRECACHE = (\[.*\]);/);
  expect(m, "EXCLUIR_DO_PRECACHE no next.config.ts").toBeTruthy();
  return new Function(`return ${m![1]}`)();
}
const fora = (nome: string) => regras().some((r) => r.test(nome));

describe("o precache do service worker (VO-35)", () => {
  it("o next-pwa usa a lista", () => {
    expect(config).toMatch(/workboxOptions: \{[^}]*exclude: EXCLUIR_DO_PRECACHE/);
  });

  it("os pedaços das rotas @camada do escritório ficam fora", () => {
    expect(fora("static/chunks/app/(dashboard)/clientes/@camada/(.)[id]/page-ab67637355d09da7.js")).toBe(true);
    expect(fora("static/chunks/app/(dashboard)/atividades/@camada/(..)ordens/[id]/page-5b13ece929567870.js")).toBe(true);
  });

  it("os padrões do next-pwa continuam fora (fonte, mapa, manifest)", () => {
    expect(fora("/_next/static/media/inter.woff2")).toBe(true);
    expect(fora("static/chunks/main-app.js.map")).toBe(true);
    expect(fora("manifest-abc.js")).toBe(true);
  });

  it("o que o app usa sem sinal continua no precache", () => {
    for (const nome of ["static/chunks/app/tecnico/page-1a2b.js", "static/chunks/main-app-62df74c58ce86e82.js", "static/chunks/app/(dashboard)/clientes/[id]/page-9f.js", "static/css/app.css"]) {
      expect(fora(nome), nome).toBe(false);
    }
  });

  it("celular ruim: os pedaços vazios das rotas /api e as imagens de vendas e do login ficam fora", () => {
    expect(fora("static/chunks/app/api/tecnico/sync/route-877ed73b2d38f75b.js")).toBe(true);
    expect(fora("static/chunks/app/api/admin/empresas/%5Bid%5D/route-877ed73b2d38f75b.js")).toBe(true);
    expect(config).toMatch(/publicExcludes: PUBLICO_FORA_DO_PRECACHE/);
    const publico = config.match(/const PUBLICO_FORA_DO_PRECACHE = (\[.*\]);/);
    expect(new Function(`return ${publico![1]}`)()).toEqual(["!noprecache/**/*", "!marketing/**/*", "!login/**/*.webp"]);
  });

  it("no build local, quando existe, nenhuma URL do precache é de @camada", () => {
    const sw = path.join(RAIZ, "public/sw.js");
    if (!fs.existsSync(sw)) return;
    const src = fs.readFileSync(sw, "utf8");
    if (!src.includes("precacheAndRoute")) return;
    const urls = [...src.matchAll(/url:"([^"]+)"/g)].map((m) => m[1]);
    expect(urls.length).toBeGreaterThan(0);
    expect(urls.filter((u) => u.includes("@camada"))).toEqual([]);
    // celular ruim: só quando o build já é desta versão (o sw.js de um build antigo ainda pode estar na pasta)
    if (config.includes("PUBLICO_FORA_DO_PRECACHE") && !urls.some((u) => u.includes("/app/api/"))) {
      expect(urls.filter((u) => u.startsWith("/marketing/") || /^\/login\/.*\.webp$/.test(u))).toEqual([]);
    }
  });
});
