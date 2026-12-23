/**
 * O build do navegador trata o código do Frivo como sem efeito ao importar (regraSemEfeitoColateral, next.config).
 * Quem é importado só pelo efeito (import "x", sem usar nada dele) precisa estar em SO_PELO_EFEITO, senão some do
 * bundle sem erro nenhum.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { SO_PELO_EFEITO, regraSemEfeitoColateral } from "../../next.config";

const RAIZ = path.resolve(__dirname, "../..");
function arquivos(pasta: string): string[] {
  return readdirSync(pasta).flatMap((n) => {
    const p = path.join(pasta, n);
    return statSync(p).isDirectory() ? arquivos(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}

describe("JavaScript da tela: módulo sem uso não entra", () => {
  it("todo import só pelo efeito está na lista (ou é CSS, ou pacote)", () => {
    const fora: string[] = [];
    let vistos = 0;
    for (const a of ["app", "components", "lib"].flatMap((d) => arquivos(path.join(RAIZ, d)))) {
      for (const m of readFileSync(a, "utf8").matchAll(/^import ["']([^"']+)["'];?/gm)) {
        if (!/^(@\/|\.)/.test(m[1]) || m[1].endsWith(".css")) continue;
        vistos++;
        const alvo = (m[1].startsWith("@/") ? path.join(RAIZ, m[1].slice(2)) : path.resolve(path.dirname(a), m[1])).replace(/(\.tsx?)?$/, ".ts");
        if (!SO_PELO_EFEITO.some((r) => r.test(alvo))) fora.push(`${path.relative(RAIZ, a)} → ${m[1]}`);
      }
    }
    expect(vistos).toBeGreaterThan(0);
    expect(fora).toEqual([]);
  });

  it("a regra não alcança CSS, node_modules nem as mensagens do zod", () => {
    const r = regraSemEfeitoColateral(RAIZ);
    const pega = (p: string) => r.test.test(p) && p.startsWith(r.include) && !r.exclude.some((e) => e.test(p));
    expect(pega(path.join(RAIZ, "lib/nfse/nota.ts"))).toBe(true);
    expect(pega(path.join(RAIZ, "app/globals.css"))).toBe(false);
    expect(pega(path.join(RAIZ, "node_modules/zod/index.js"))).toBe(false);
    expect(pega(path.join(RAIZ, "lib/forms/zod-ptbr.ts"))).toBe(false);
  });
});
