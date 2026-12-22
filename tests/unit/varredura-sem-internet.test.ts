/**
 * VO-36 (varredura de 22/12): sem internet, o escritório não abria a página "Sem internet" (fallbacks.document),
 * só o erro do navegador (ERR_FAILED).
 *
 * Causa: o `handlerDidError` que o next-pwa põe em cada regra chega ao sw.js transpilado e chama
 * `_async_to_generator`/`_ts_generator`, que não existem no sw.js (ReferenceError). O mesmo acontecia com a regra
 * própria do next-pwa para "/" (start-url). Agora cada regra com opções leva o nosso plugin, sem `async` e sem nada
 * de fora da função, e a regra start-url sai.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { cacheDoServiceWorker, paginaSemInternet } from "../../next.config";

const RAIZ = path.resolve(__dirname, "../..");

describe("a página Sem internet quando a tela não está no aparelho (VO-36)", () => {
  it("toda regra com opções leva o nosso plugin (o next-pwa então não põe o dele)", () => {
    const comOpcoes = cacheDoServiceWorker.filter((r) => r.options);
    expect(comOpcoes.length).toBeGreaterThanOrEqual(5);
    for (const r of comOpcoes) expect(r.options!.plugins, String(r.options!.cacheName)).toContain(paginaSemInternet);
  });

  it("o plugin chama o fallback do worker com a requisição e devolve o que ele devolve", async () => {
    const pagina = new Response("sem internet");
    (globalThis as any).fallback = async (req: any) => (req.destination === "document" ? pagina : Response.error());
    try {
      expect(await paginaSemInternet.handlerDidError({ request: { destination: "document" } as any })).toBe(pagina);
    } finally {
      delete (globalThis as any).fallback;
    }
  });

  it("o plugin vira texto sozinho: sem async (helpers de transpilação) e sem nome de fora", () => {
    const fonte = paginaSemInternet.handlerDidError.toString();
    expect(fonte).not.toMatch(/async|_async_to_generator|_ts_generator|await/);
    expect(fonte).toMatch(/globalThis\.fallback\(/);
  });

  it("a regra start-url do next-pwa está desligada", () => {
    const cfg = fs.readFileSync(path.join(RAIZ, "next.config.ts"), "utf8");
    expect(cfg).toMatch(/cacheStartUrl: false/);
    expect(cfg).toMatch(/dynamicStartUrl: false/);
  });

  it("no build local, quando existe, o sw.js não chama helpers que não tem", () => {
    const sw = path.join(RAIZ, "public/sw.js");
    if (!fs.existsSync(sw)) return;
    const src = fs.readFileSync(sw, "utf8");
    for (const h of ["_async_to_generator", "_ts_generator"]) {
      const usadoSemDefinicao = src.includes(h) && !new RegExp(`function ${h}|${h}=`).test(src);
      expect(usadoSemDefinicao, `${h} usado sem definição no sw.js`).toBe(false);
    }
  });
});
