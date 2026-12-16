import { describe, expect, it } from "vitest";
import { whereListaPagar } from "@/lib/listas/filtros";
import { lerPeriodo } from "@/lib/periodo";

/** O período (e o card) somam ao AND dos outros filtros: antes trocavam, e a categoria, o centro e os Mais filtros sumiam */
describe("whereListaPagar: período junto com os outros filtros", () => {
  const agora = new Date("2026-12-10T15:00:00Z");
  const where = (sp: Record<string, string>) => whereListaPagar("e1", sp, lerPeriodo(sp, agora, { permitirTodos: true }), agora) as { AND?: object[] };

  it("categoria, centro e Conta continuam no AND com o mês escolhido", () => {
    const w = where({ mes: "2026-12", categoria: "cat1", centro: "cc1", contas: "cb1" });
    const texto = JSON.stringify(w.AND);
    expect(texto).toContain('"categoriaId":"cat1"');
    expect(texto).toContain('"centroCustoId":"cc1"');
    expect(texto).toContain('"contaBancariaId":{"in":["cb1"]}');
    expect(texto).toContain('"dataVencimento"');
  });

  it("os Mais filtros e o card também", () => {
    const w = where({ mes: "2026-12", card: "VENCIDO", recorrencia: "SIM", boleto: "SIM", valorMin: "10" });
    const texto = JSON.stringify(w.AND);
    expect(texto).toContain('"recorrenciaId":{"not":null}');
    expect(texto).toContain('"linhaDigitavel":{"not":null}');
    expect(texto).toContain('"valorTotal":{"gte":10}');
    expect(texto).toContain('"dataVencimento"');
  });

  it("sem período (todos) e sem card: o AND é só o dos filtros", () => {
    const w = where({ periodo: "todos", categoria: "cat1" });
    expect(w.AND).toHaveLength(1);
  });
});
