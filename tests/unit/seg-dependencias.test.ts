/**
 * SEG-04 (varredura de segurança 18/12) — as versões instaladas de Next.js e Auth.js têm as correções de segurança.
 *
 * `npm audit` em 18/12 apontou, na versão que estava instalada:
 *  - next 15.5.18: execução remota de código no otimizador de imagens (SVG/AVIF), negação de serviço nas Server Actions,
 *    cache de resposta trocada entre pedidos e outras (corrigidas até 15.5.31, a última da linha 15.5);
 *  - next-auth 5.0.0-beta.31 / @auth/core 0.41.2: erro de configuração fazendo `auth()` "abrir" (sessão preenchida com o
 *    erro — o Frivo confere `if (!session)`), e-mail com caractere Unicode parecido com @ e getToken() derrubado por
 *    cabeçalho malformado (corrigidas em beta.32 / 0.41.3).
 * Este teste falha se alguém voltar a uma versão sem essas correções (o lockfile é o que vai para a Vercel).
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const RAIZ = path.resolve(__dirname, "../..");
const lock = JSON.parse(fs.readFileSync(path.join(RAIZ, "package-lock.json"), "utf8"));
const versao = (pacote: string): string => lock.packages[`node_modules/${pacote}`]?.version ?? "";

/** "15.5.31" → [15, 5, 31, Infinity]; "5.0.0-beta.32" → [5, 0, 0, 32] (o beta conta como 4º número) */
function partes(v: string): number[] {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-[a-z]+\.(\d+))?$/.exec(v);
  if (!m) return [];
  return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? Infinity : Number(m[4])];
}
function peloMenos(v: string, minimo: string): boolean {
  const a = partes(v), b = partes(minimo);
  if (!a.length) return false;
  for (let i = 0; i < 4; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return true;
}

describe("SEG-04: Next.js e Auth.js com as correções de segurança", () => {
  it("a comparação de versões", () => {
    expect(peloMenos("15.5.31", "15.5.31")).toBe(true);
    expect(peloMenos("15.5.18", "15.5.31")).toBe(false);
    expect(peloMenos("5.0.0-beta.31", "5.0.0-beta.32")).toBe(false);
    expect(peloMenos("5.0.0-beta.32", "5.0.0-beta.32")).toBe(true);
    expect(peloMenos("5.0.0", "5.0.0-beta.32")).toBe(true);
  });

  it("next ≥ 15.5.31 (o pacote e o compilador do lockfile andam juntos)", () => {
    expect(peloMenos(versao("next"), "15.5.31"), `next ${versao("next")}`).toBe(true);
    expect(versao("@next/env")).toBe(versao("next"));
  });

  it("next-auth ≥ 5.0.0-beta.32 e @auth/core ≥ 0.41.3", () => {
    expect(peloMenos(versao("next-auth"), "5.0.0-beta.32"), `next-auth ${versao("next-auth")}`).toBe(true);
    expect(peloMenos(versao("@auth/core"), "0.41.3"), `@auth/core ${versao("@auth/core")}`).toBe(true);
  });
});
