/** O mapa de calor: azul, verde, amarelo e vermelho conforme a quantidade; onde não há atividade, nada é pintado */
import { expect, it } from "vitest";
import { corDoCalor, pintarCalor } from "@/lib/mapa/escala-calor";

it("a escala vai do azul ao vermelho", () => {
  expect([0, 1 / 3, 2 / 3, 1].map(corDoCalor)).toEqual([[37, 99, 235], [22, 163, 74], [250, 204, 21], [220, 38, 38]]);
  expect([corDoCalor(-1), corDoCalor(2)]).toEqual([[37, 99, 235], [220, 38, 38]]);
});

it("cada ponto troca a força pela cor; o vazio continua transparente", () => {
  const p = new Uint8ClampedArray([0, 0, 0, 0, 0, 0, 0, 255, 0, 0, 0, 10]);
  pintarCalor(p);
  expect([...p.slice(0, 8)]).toEqual([0, 0, 0, 0, 220, 38, 38, 190]);
  expect(p[10]).toBeGreaterThan(200);
  expect(p[11]).toBe(50);
});
