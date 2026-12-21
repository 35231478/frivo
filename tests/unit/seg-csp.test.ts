/**
 * SEG-16 (varredura de segurança 18/12) — cabeçalhos de segurança.
 *
 * Antes: a única CSP era `frame-ancestors 'self'` (nada sobre scripts, estilos, conexões), sem HSTS próprio e sem
 * Permissions-Policy. Passo 1: a política completa em Content-Security-Policy-Report-Only (só avisava). Passo 2 (agora):
 * - a política completa VALE: vai no Content-Security-Policy, junto com o frame-ancestors, e o Report-Only sai;
 * - Strict-Transport-Security com includeSubDomains e Permissions-Policy (câmera, localização, microfone só do sistema);
 * - os avisos chegam em /api/csp-relatorio (pública, corpo limitado, sem token no log).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const raiz = path.resolve(__dirname, "../..");
const ler = (arq: string) => readFileSync(path.join(raiz, arq), "utf8");

/**
 * Os cabeçalhos que o next.config põe num caminho, como o Next faz: cada regra vira a regex do routes-manifest
 * (buildCustomRoute, a mesma que a Vercel usa) e as que casam se somam, a última vencendo na mesma chave.
 */
async function cabecalhosDaRota(caminho: string, env: Record<string, string | undefined> = {}) {
  const antes = { ...process.env };
  Object.assign(process.env, env);
  try {
    const config: any = (await import("../../next.config")).default;
    const grupos = await config.headers();
    const { buildCustomRoute } = await import("next/dist/lib/build-custom-route");
    const saida: Record<string, string> = {};
    for (const g of grupos) {
      const { regex } = buildCustomRoute("header", g) as { regex: string };
      if (!new RegExp(regex, "i").test(caminho)) continue;
      for (const h of g.headers) saida[h.key] = h.value;
    }
    return saida;
  } finally {
    for (const k of Object.keys(env)) if (!(k in antes)) delete process.env[k];
    Object.assign(process.env, antes);
  }
}

/** Os cabeçalhos de uma página do sistema */
const cabecalhos = (env: Record<string, string | undefined> = {}) => cabecalhosDaRota("/dashboard", env);

/** "script-src 'self' x; img-src ..." vira { "script-src": ["'self'", "x"], ... } */
function diretivas(politica: string): Record<string, string[]> {
  return Object.fromEntries(
    politica.split(";").map((d) => d.trim()).filter(Boolean).map((d) => {
      const [nome, ...valores] = d.split(/\s+/);
      return [nome, valores];
    }),
  );
}

/** A origem casa com algum item da lista (com o curinga "https://*.dominio") */
function permite(lista: string[], origem: string): boolean {
  const host = new URL(origem).host;
  return lista.some((item) => {
    if (!item.startsWith("https://")) return false;
    const padrao = item.slice("https://".length);
    return padrao.startsWith("*.") ? host.endsWith(padrao.slice(1)) : host === padrao;
  });
}

describe("SEG-16 — CSP valendo, HSTS e Permissions-Policy", () => {
  it("a CSP completa vale (Content-Security-Policy), com o frame-ancestors; sem Report-Only", async () => {
    const h = await cabecalhos();
    expect(h["Content-Security-Policy-Report-Only"]).toBeUndefined();
    const csp = diretivas(h["Content-Security-Policy"] ?? "");
    expect(csp["frame-ancestors"]).toEqual(["'self'"]);
    expect(csp["default-src"]).toEqual(["'self'"]);
    expect(csp["script-src"]).toContain("'self'");
    expect(csp["object-src"]).toEqual(["'none'"]);
    expect(csp["base-uri"]).toEqual(["'self'"]);
    expect(csp["form-action"]).toEqual(["'self'"]);
    expect(csp["worker-src"]).toContain("'self'");
    expect(csp["report-uri"]).toEqual(["/api/csp-relatorio"]);
    // Os que já existiam continuam
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["X-Frame-Options"]).toBe("SAMEORIGIN");
    expect(h["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
  });

  it("HSTS de um ano com subdomínios; câmera, localização e microfone só do próprio sistema", async () => {
    const h = await cabecalhos();
    expect(h["Strict-Transport-Security"]).toBe("max-age=31536000; includeSubDomains");
    expect(h["Permissions-Policy"]).toBe("camera=(self), geolocation=(self), microphone=(self)");
  });

  it("o que o navegador carrega de fora está liberado (mapa, CEP, WhatsApp, arquivos)", async () => {
    const csp = diretivas((await cabecalhos())["Content-Security-Policy"]);
    // Mapa: o CSS e os ícones do Leaflet, os quadros do OpenStreetMap e a busca de endereço
    const mapa = ler("components/ui/mapa-endereco.tsx");
    expect(mapa).toContain("https://unpkg.com/leaflet@1.9.4/dist/leaflet.css");
    expect(permite(csp["style-src"], "https://unpkg.com")).toBe(true);
    expect(permite(csp["img-src"], "https://unpkg.com")).toBe(true);
    for (const s of ["a", "b", "c"]) expect(permite(csp["img-src"], `https://${s}.tile.openstreetmap.org`)).toBe(true);
    expect(permite(csp["connect-src"], "https://nominatim.openstreetmap.org")).toBe(true);
    // CEP consultado pelo navegador
    const cep = ler("lib/cep.ts");
    for (const origem of ["https://viacep.com.br", "https://brasilapi.com.br"]) {
      expect(cep).toContain(origem);
      expect(permite(csp["connect-src"], origem)).toBe(true);
    }
    // WhatsApp (Configurações): o SDK da Meta
    expect(ler("components/config/whatsapp-conectar.tsx")).toContain("https://connect.facebook.net");
    expect(permite(csp["script-src"], "https://connect.facebook.net")).toBe(true);
    expect(permite(csp["frame-src"], "https://www.facebook.com")).toBe(true);
    // Arquivos: URL assinada do Vercel Blob (foto, áudio, PDF/anexo no iframe) e as fotos antigas
    const blob = "https://abc123.public.blob.vercel-storage.com";
    for (const d of ["img-src", "media-src", "frame-src", "connect-src"]) expect(permite(csp[d], blob)).toBe(true);
    expect(permite(csp["img-src"], "https://bucket.s3.amazonaws.com")).toBe(true);
    expect(permite(csp["img-src"], "https://utfs.io")).toBe(true);
    // PDF e anexo em iframe da própria origem ou blob:; foto da câmera em blob:/data:
    expect(csp["frame-src"]).toEqual(expect.arrayContaining(["'self'", "blob:"]));
    expect(csp["img-src"]).toEqual(expect.arrayContaining(["'self'", "data:", "blob:"]));
    // Nada de origem aberta
    for (const valores of Object.values(csp)) expect(valores).not.toContain("*");
  });

  it("a barra da Vercel (vercel.live) só nos previews", async () => {
    const prod = (await cabecalhos({ VERCEL_ENV: "production" }))["Content-Security-Policy"];
    const preview = (await cabecalhos({ VERCEL_ENV: "preview" }))["Content-Security-Policy"];
    expect(prod).not.toContain("vercel.live");
    expect(diretivas(preview)["script-src"]).toContain("https://vercel.live");
  });

  // Antes: o 'unsafe-eval' faltava também no `next dev`, cujo modo de desenvolvimento usa eval: a página não
  // hidratava e o login local não entrava (o formulário ia como GET). Só o dev ganha; produção fica igual.
  it("produção, preview e testes: sem 'unsafe-eval' em nenhuma diretiva", async () => {
    for (const env of [
      { NODE_ENV: "production", VERCEL_ENV: "production" },
      { NODE_ENV: "production", VERCEL_ENV: "preview" },
      { NODE_ENV: "production" },
      { NODE_ENV: "test" },
    ]) {
      const csp = (await cabecalhos(env))["Content-Security-Policy"];
      expect(csp, JSON.stringify(env)).not.toContain("unsafe-eval");
      expect(csp, JSON.stringify(env)).not.toContain("'unsafe-eval'");
    }
    const { politicaDeConteudo } = await import("../../next.config");
    expect(politicaDeConteudo({})).not.toContain("unsafe-eval");
    expect(diretivas(politicaDeConteudo({ NODE_ENV: "production" }))["script-src"]).toEqual(["'self'", "'unsafe-inline'", "https://connect.facebook.net"]);
  });

  it("só no next dev (NODE_ENV=development): 'unsafe-eval' no script-src, e em nada mais", async () => {
    const csp = diretivas((await cabecalhos({ NODE_ENV: "development" }))["Content-Security-Policy"]);
    expect(csp["script-src"]).toContain("'unsafe-eval'");
    for (const [nome, valores] of Object.entries(csp)) if (nome !== "script-src") expect(valores, nome).not.toContain("'unsafe-eval'");
  });
});

/** As rotas (route.ts) que mandam CSP própria: direto ou pelas funções que servem arquivo (todas com sandbox) */
const SERVE_ARQUIVO = /Content-Security-Policy|respostaFoto|respostaAnexo|respostaDoArquivo|respostaAudio|CABECALHOS_IMAGEM_PREMIACAO|foto-servir|respostaFotoClienteDiario|respostaFotoAtendimento|respostaFotoEquipamento/;
function rotasQueServemArquivo(): string[] {
  const { readdirSync, statSync } = require("node:fs") as typeof import("node:fs");
  const achadas: string[] = [];
  const andar = (dir: string) => {
    for (const nome of readdirSync(dir)) {
      const p = path.join(dir, nome);
      if (statSync(p).isDirectory()) andar(p);
      else if (nome === "route.ts" && SERVE_ARQUIVO.test(readFileSync(p, "utf8"))) achadas.push(path.relative(path.join(raiz, "app"), path.dirname(p)));
    }
  };
  andar(path.join(raiz, "app"));
  // app/(publico)/relatorio/[token]/foto/[ref] → /relatorio/x/foto/x
  return achadas.map((d) => "/" + d.split(path.sep).filter((s) => !/^\(.+\)$/.test(s)).map((s) => (/^\[.+\]$/.test(s) ? "x" : s)).join("/"));
}

describe("sandbox dos arquivos: a CSP das páginas não cobre a das rotas de arquivo", () => {
  // Antes: a CSP das páginas ia em "/:path*". O cabeçalho do next.config SUBSTITUI o da rota, então o
  // "default-src 'none'; sandbox" das rotas de arquivo nunca chegava ao navegador (conferido com o next start).
  it("as rotas de arquivo saem sem a CSP do next.config (fica a da rota); os outros cabeçalhos continuam", async () => {
    const arquivos = [
      "/api/ordens/os1/anexos/a1", "/api/clientes/c1/anexos/a1", "/api/equipamentos/e1/foto", "/api/tecnicos/t1/avatar",
      "/api/tecnicos/t1/documentos/d1", "/api/pmocs/p1/art", "/api/anotacoes/n1/imagens/i1",
      "/relatorio/tok/foto/ref", "/relatorio/os/tok/foto/ref", "/relatorio/aceite/tok/foto/ref", "/relatorio/atividade/at1/foto/ref",
      "/obra/diario/foto/f1",
    ];
    for (const c of arquivos) {
      const h = await cabecalhosDaRota(c);
      expect(h["Content-Security-Policy"], c).toBeUndefined();
      expect(h["X-Content-Type-Options"], c).toBe("nosniff");
      expect(h["X-Frame-Options"], c).toBe("SAMEORIGIN");
      expect(h["Strict-Transport-Security"], c).toBe("max-age=31536000; includeSubDomains");
    }
  });

  it("toda rota que serve arquivo com CSP própria fica de fora (uma rota nova também)", async () => {
    const rotas = rotasQueServemArquivo();
    expect(rotas.length).toBeGreaterThan(20);
    expect(rotas).toEqual(expect.arrayContaining(["/relatorio/x/foto/x", "/obra/diario/foto/x", "/api/equipamentos/x/foto"]));
    for (const c of rotas) expect((await cabecalhosDaRota(c))["Content-Security-Policy"], c).toBeUndefined();
  });

  it("as páginas continuam com a CSP completa: app, portal, app do colaborador, links públicos, PDF e login", async () => {
    const paginas = [
      "/", "/dashboard", "/ordens/os1", "/mapa", "/tecnico", "/portal/dashboard", "/login", "/definir-senha/tok",
      "/orcamento/tok", "/relatorio/tok", "/relatorio/atividade/at1", "/relatorio/atividade/at1/pdf", "/relatorio/pmoc/tok",
      "/obra/relatorio/tok/pdf", "/obra/medicao/tok/pdf", "/api/auth/signin", "/api/auth/error",
      // parecidos com os de arquivo, mas são páginas
      "/apis", "/relatorio/fotos", "/obra/diario",
    ];
    for (const c of paginas) {
      const csp = diretivas((await cabecalhosDaRota(c))["Content-Security-Policy"] ?? "");
      expect(csp["default-src"], c).toEqual(["'self'"]);
      expect(csp["frame-ancestors"], c).toEqual(["'self'"]);
    }
  });

  it("a regra compila no Next (path-to-regexp) e não repete chave com a de todas as rotas", async () => {
    const config: any = (await import("../../next.config")).default;
    const grupos = await config.headers();
    const { ROTAS_COM_CSP_DAS_PAGINAS } = await import("../../next.config");
    const csp = grupos.find((g: any) => g.source === ROTAS_COM_CSP_DAS_PAGINAS);
    const todas = grupos.find((g: any) => g.source === "/:path*");
    expect(csp.headers.map((h: any) => h.key)).toEqual(["Content-Security-Policy"]);
    expect(todas.headers.map((h: any) => h.key)).not.toContain("Content-Security-Policy");
  });

  it("as rotas de arquivo mandam a CSP delas, com sandbox (é ela que passa a chegar ao navegador)", async () => {
    const { respostaFoto, respostaAnexo } = await import("@/lib/anexos-server");
    const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    expect(respostaFoto(png).headers.get("Content-Security-Policy")).toBe("default-src 'none'; sandbox");
    const html = "data:text/html;base64," + Buffer.from("<html><script>alert(1)</script></html>").toString("base64");
    const r = respostaAnexo({ nome: "pagina.html", conteudo: html }, true);
    expect(r.headers.get("Content-Security-Policy")).toContain("sandbox");
    expect(r.headers.get("Content-Disposition")).toMatch(/^attachment/);
  });
});

describe("SEG-16 — /api/csp-relatorio", () => {
  beforeAll(() => {
    process.env.AUTH_SECRET ||= "segredo-de-teste-seg16-com-tamanho-suficiente";
  });
  afterEach(() => vi.restoreAllMocks());

  function post(corpo: string, tipo = "application/csp-report") {
    return new NextRequest("http://localhost:3000/api/csp-relatorio", {
      method: "POST",
      headers: { "content-type": tipo },
      body: corpo,
    });
  }

  it("o middleware deixa passar sem login (o portal e os links públicos também mandam aviso)", async () => {
    const middleware = (await import("@/middleware")).default;
    const res = await middleware(post("{}"), {} as any);
    // Sem login, uma rota fechada responde 401 (API) ou redireciona ao login; esta segue para a rota
    expect(res?.status ?? 200).toBe(200);
    expect(res?.headers.get("location") ?? null).toBeNull();
    expect(res?.headers.get("x-middleware-next")).toBe("1");
  });

  it("report-uri: 204 e uma linha no log sem o token do link público", async () => {
    const { POST } = await import("@/app/api/csp-relatorio/route");
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const token = "tok_9f8e7d6c5b4a3f2e1d0c";
    const res = await POST(post(JSON.stringify({
      "csp-report": {
        "document-uri": `https://app.frivo.com.br/orcamento/${token}?x=1`,
        "effective-directive": "script-src-elem",
        "blocked-uri": `https://malicioso.exemplo/carrega.js?ref=${token}`,
      },
    })));
    expect(res.status).toBe(204);
    expect(log).toHaveBeenCalledTimes(1);
    const linha = String(log.mock.calls[0][0]);
    expect(linha).toBe("[csp] /orcamento script-src-elem https://malicioso.exemplo");
    expect(linha).not.toContain(token);
  });

  it("Reporting API (lista de avisos): uma linha por aviso; inline e eval ficam como vieram", async () => {
    const { POST } = await import("@/app/api/csp-relatorio/route");
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await POST(post(JSON.stringify([
      { type: "csp-violation", body: { documentURL: "https://app.frivo.com.br/portal/documentos", effectiveDirective: "script-src-elem", blockedURL: "inline" } },
      { type: "csp-violation", body: { documentURL: "https://app.frivo.com.br/tecnico?aba=agenda", effectiveDirective: "connect-src", blockedURL: "https://api.exemplo/x" } },
    ]), "application/reports+json"));
    expect(res.status).toBe(204);
    expect(log.mock.calls.map((c) => c[0])).toEqual([
      "[csp] /portal script-src-elem inline",
      "[csp] /tecnico connect-src https://api.exemplo",
    ]);
  });

  it("corpo grande ou lixo: 204 sem log (a leitura para em 16 KB)", async () => {
    const { POST } = await import("@/app/api/csp-relatorio/route");
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const grande = JSON.stringify({ "csp-report": { "document-uri": "https://a/x", "blocked-uri": "x".repeat(20 * 1024) } });
    expect((await POST(post(grande))).status).toBe(204);
    expect((await POST(post("não é json"))).status).toBe(204);
    expect((await POST(post(JSON.stringify({ outro: 1 })))).status).toBe(204);
    expect(log).not.toHaveBeenCalled();
  });
});
