import { describe, expect, it } from "vitest";
import { contadorDeQueda } from "@/lib/rotinas/fora-do-ar";

const erro = (status?: number) => Object.assign(new Error("x"), { status });

describe("serviço de fora sem resposta no meio da rotina", () => {
  it("para na terceira seguida", () => {
    const q = contadorDeQueda();
    q.falhou(erro(502)); q.falhou(erro(504));
    expect(q.foraDoAr()).toBe(false);
    q.falhou(erro(502));
    expect(q.foraDoAr()).toBe(true);
  });
  it("uma resposta no meio, ou a recusa de um pedido, zera a contagem", () => {
    const q = contadorDeQueda();
    q.falhou(erro(502)); q.falhou(erro(502)); q.respondeu(); q.falhou(erro(502)); q.falhou(erro(502));
    expect(q.foraDoAr()).toBe(false);
    q.falhou(erro(422)); q.falhou(erro(502)); q.falhou(erro()); q.falhou(erro(502));
    expect(q.foraDoAr()).toBe(false);
  });
});
