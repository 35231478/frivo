/**
 * SEG-05 (varredura de segurança 18/12) — o service worker não guarda o portal do cliente nem os links públicos
 * com token, e as telas de entrar apagam o que ficou guardado da sessão anterior.
 *
 * Antes: toda navegação ia para frivo-paginas (7 dias) e toda /api/* para frivo-api (24 h), portal e links
 * públicos incluídos; nada era apagado no Sair. Num aparelho compartilhado, o próximo a usar abria sem rede
 * e sem login o portal de outro cliente, o orçamento com CPF/CNPJ e valores, o boleto.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cacheDoServiceWorker } from "@/next.config";
import { cachesDaSessao, limparCachesDaSessao } from "@/lib/pwa/caches-da-sessao";

type Regra = (typeof cacheDoServiceWorker)[number];
type Padrao = (ctx: { url: URL; request: { mode: string; destination: string }; sameOrigin: boolean }) => boolean;

/** O sw.js gerado leva cada urlPattern como TEXTO: a função tem de funcionar sozinha, sem nada de fora dela */
function comoNoSw(regra: Regra): Padrao {
  if (typeof regra.urlPattern !== "function") throw new Error("urlPattern deveria ser função");
  return new Function(`return (${regra.urlPattern.toString()})`)() as Padrao;
}

function regraDe(caminho: string, modo: "navigate" | "cors" = "navigate", destino = modo === "navigate" ? "document" : "") {
  const url = new URL(caminho, "https://app.frivo.com.br");
  const ctx = { url, request: { mode: modo, destination: destino }, sameOrigin: url.origin === "https://app.frivo.com.br" };
  return cacheDoServiceWorker.find((r) => comoNoSw(r)(ctx));
}

function cacheDe(caminho: string, modo: "navigate" | "cors" = "navigate", destino?: string): string | null {
  const r = regraDe(caminho, modo, destino);
  if (!r || r.handler === "NetworkOnly") return null;
  return r.options?.cacheName ?? "(sem nome)";
}

describe("arquivo de outro site: o navegador busca sozinho", () => {
  it.each([
    ["https://a.tile.openstreetmap.org/5/11/17.png", "image"],
    ["https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png", "image"],
    ["https://unpkg.com/leaflet@1.9.4/dist/leaflet.css", "style"],
  ])("%s não passa pelo service worker (a CSP dele não libera, e o mapa ficava em branco)", (url, destino) => {
    expect(regraDe(url, "cors", destino)).toBeUndefined();
  });
  it("a imagem e o CSS do Frivo continuam guardados", () => {
    expect(cacheDe("/icons/icon-192.png", "cors", "image")).toBe("frivo-imagens");
    expect(cacheDe("/_next/static/css/a.css", "cors", "style")).toBe("frivo-assets");
  });
});

describe("SEG-05: o que o service worker NÃO guarda", () => {
  it.each([
    "/portal/login",
    "/portal/dashboard",
    "/portal/faturas",
    "/portal",
    "/orcamento/abc123token",
    "/relatorio/abc123token",
    "/r/abc123",
    "/medicao/abc123token",
    "/obra/abc123token",
    "/boleto/abc123token",
    "/pedido-compra/abc123token",
    "/art/abc123token",
    "/admissao/abc123token",
    "/documentacao/abc123token",
    "/qr/abc123token",
    "/definir-senha?token=abc",
  ])("a página %s vai sempre à rede", (caminho) => {
    expect(cacheDe(caminho)).toBeNull();
  });

  it.each([
    "/api/portal/faturas",
    "/api/portal/documentos/x/pdf",
    "/api/portal-auth/session",
    "/api/publico/orcamento/abc/pdf",
    "/api/publico/boleto/abc",
    "/api/qr/abc/chamado",
    "/api/configuracoes/exportar-dados",
  ])("a API %s vai sempre à rede", (caminho) => {
    expect(cacheDe(caminho, "cors")).toBeNull();
  });

  it("nomes parecidos do sistema não entram na regra (o prefixo é o segmento inteiro)", () => {
    expect(cacheDe("/portaria")).toBe("frivo-paginas");
    expect(cacheDe("/orcamentos")).toBe("frivo-paginas");
    expect(cacheDe("/relatorios")).toBe("frivo-paginas");
    expect(cacheDe("/api/orcamentos", "cors")).toBe("frivo-api");
    expect(cacheDe("/api/qrcodes", "cors")).toBe("frivo-api");
  });
});

describe("SEG-05: o modo offline de sempre continua", () => {
  it("o app do técnico guarda a página dele e não passa as APIs dele pelo cache", () => {
    expect(cacheDe("/tecnico?ver=os&id=1")).toBe("frivo-tecnico");
    expect(regraDe("/api/tecnico/sincronizar", "cors")).toBeUndefined();
  });

  it("o sistema do escritório segue com páginas, APIs, imagens e arquivos guardados (apagados no Sair)", () => {
    expect(cacheDe("/ordens")).toBe("frivo-paginas");
    expect(cacheDe("/api/clientes", "cors")).toBe("frivo-api");
    expect(cacheDe("/icone.png", "cors", "image")).toBe("frivo-imagens");
    expect(cacheDe("/_next/static/x.js", "cors", "script")).toBe("frivo-assets");
  });
});

describe("SEG-05: as telas de entrar apagam o que ficou da sessão anterior", () => {
  const NOMES = [
    "frivo-paginas", "frivo-api", "frivo-tecnico", "frivo-imagens", "pages", "start-url", "apis", "pages-rsc",
    "frivo-assets", "next-static-js-assets", "static-js-assets", "static-style-assets", "static-font-assets",
    "workbox-precache-v2-https://app.frivo.com.br/",
  ];

  it("apaga os caches com dados e mantém só os arquivos do sistema", () => {
    expect(cachesDaSessao(NOMES)).toEqual(["frivo-paginas", "frivo-api", "frivo-tecnico", "frivo-imagens", "pages", "start-url", "apis", "pages-rsc"]);
  });

  it("limparCachesDaSessao apaga de verdade no Cache Storage", async () => {
    const guardados = new Set(NOMES);
    const armazem = {
      keys: async () => [...guardados],
      delete: async (n: string) => guardados.delete(n),
    };
    const apagados = await limparCachesDaSessao(armazem);
    expect(apagados).toHaveLength(8);
    expect([...guardados].sort()).toEqual([
      "frivo-assets", "next-static-js-assets", "static-font-assets", "static-js-assets", "static-style-assets",
      "workbox-precache-v2-https://app.frivo.com.br/",
    ]);
  });

  it("sem Cache Storage não faz nada", async () => {
    await expect(limparCachesDaSessao(undefined)).resolves.toEqual([]);
  });

  // A entrada do sistema apaga também as cópias do app do técnico (`app`)
  it.each([["app/(auth)/login/page.tsx", "<LimparCachesDaSessao app />"], ["app/(portal)/portal/login/page.tsx", "<LimparCachesDaSessao />"]])("%s monta a limpeza", (arquivo, limpeza) => {
    const texto = readFileSync(path.join(process.cwd(), arquivo), "utf8");
    expect(texto).toContain(limpeza);
  });
});
