/** O aditivo pela metade: só o valor do contrato mudou, ou só os equipamentos do plano (lib/contratos/valor-e-equipamentos). Massa fictícia. */
import { describe, expect, it } from "vitest";
import { oQueMudouSo } from "@/lib/contratos/valor-e-equipamentos";

const AGORA = new Date("2028-06-20T15:00:00Z");
const ha = (dias: number) => new Date(AGORA.getTime() - dias * 86_400_000);
const valor = (dias: number, motivo = "Valor: R$ 900,00 → R$ 1.080,00, em todas as próximas parcelas (a partir da 6/12).") => ({ motivo, quando: ha(dias) });
const ver = (x: Partial<Parameters<typeof oQueMudouSo>[0]>) => oQueMudouSo({ historico: [], equipamentos: [], planos: [ha(200)], ...x }, AGORA);

describe("o que mudou sozinho", () => {
  it("só o valor, só os equipamentos, ou os dois", () => {
    expect(ver({ historico: [valor(2)] })).toMatchObject({ mudou: "VALOR", antes: 900, depois: 1080 });
    expect(ver({ equipamentos: [ha(2)] })).toMatchObject({ mudou: "EQUIPAMENTOS", em: ha(2).toISOString() });
    expect(ver({ historico: [valor(2)], equipamentos: [ha(5)] })).toBeNull();
    expect(ver({})).toBeNull();
  });
  it("sai em 30 dias; a outra metade vale até 30 dias antes ou depois", () => {
    expect(ver({ historico: [valor(31)] })).toBeNull();
    expect(ver({ equipamentos: [ha(20)], historico: [valor(45)] })).toBeNull();
    expect(ver({ equipamentos: [ha(20)], historico: [valor(55)] })).toMatchObject({ mudou: "EQUIPAMENTOS" });
  });
  it("o plano novo completa a mudança de valor; o valor só da parcela e o que nasceu sem valor não contam", () => {
    expect(ver({ historico: [valor(2)], planos: [ha(200), ha(1)] })).toBeNull();
    expect(ver({ historico: [valor(2, "Valor só da parcela 6/12: R$ 900,00 → R$ 1.080,00. O contrato e as demais parcelas seguem com R$ 900,00.")] })).toBeNull();
    expect(ver({ historico: [valor(2, "Valor: R$ 0,00 → R$ 1.080,00.")] })).toBeNull();
  });
});
