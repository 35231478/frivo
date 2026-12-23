/**
 * Volume e tempo: nenhum corte calado volta. Todo take ou LIMIT de 10 para cima no código tem de estar em
 * tests/util/limites-de-leitura.ts, com o tratamento. Limite novo reprova até a tela paginar, avisar ou contar no banco.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { LIMITES } from "../util/limites-de-leitura";

const RAIZ = path.resolve(__dirname, "../..");
const TEM_LIMITE = /\btake:\s*(\d{2,}|[A-Z][A-Z_]{3,})|\bLIMIT\s+(\d{2,}|\$\{[A-Z])/;
const COMENTARIO = /^\s*(\/\/|\*|\/\*)/;

export const contarLimites = (texto: string) => texto.split("\n").filter((l) => !COMENTARIO.test(l) && TEM_LIMITE.test(l)).length;

it("o detector pega take fixo, take por constante e LIMIT, e não pega página nem comentário", () => {
  expect(contarLimites("take: 200,\n  take: LIMITE_X,\nLIMIT 500\nLIMIT ${TETO}")).toBe(4);
  expect(contarLimites("take: porPagina,\n// take: 200\ntake: 1,\n ...janela(pagina, porPagina)")).toBe(0);
});

it("todo limite de leitura está na lista, com o tratamento", () => {
  const achados: Record<string, number> = {};
  for (const pasta of ["app", "lib", "components"]) {
    for (const f of readdirSync(path.join(RAIZ, pasta), { recursive: true }) as string[]) {
      if (!/\.tsx?$/.test(f)) continue;
      const rel = `${pasta}/${f.split(path.sep).join("/")}`;
      const n = contarLimites(readFileSync(path.join(RAIZ, rel), "utf8"));
      if (n) achados[rel] = n;
    }
  }
  expect(achados).toEqual(Object.fromEntries(Object.entries(LIMITES).map(([f, [n]]) => [f, n])));
});
