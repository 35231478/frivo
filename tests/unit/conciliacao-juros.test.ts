/** O débito com juros não registrados: quando sugere, quando não sugere e que nada concilia por ela (regra pura) */
import { describe, expect, it } from "vitest";
import { combina, paresSugeridos, type CandidatoFrivo, type LinhaBanco } from "@/lib/financeiro/conciliacao";
import { jurosDoDebito, sugestoesComJuros } from "@/lib/financeiro/conciliacao-juros";

const linha = (o: Partial<LinhaBanco> = {}): LinhaBanco => ({ id: "l1", dia: "2026-12-10", valor: -512.4, descricao: "PAGTO BOLETO POLAR PECAS", documento: null, ...o });
const conta = (o: Partial<CandidatoFrivo> = {}): CandidatoFrivo => ({
  chave: "cp:1", origem: "PAGAR_ABERTA", tipo: "SAIDA", dia: "2026-12-01", valor: 500, descricao: "Compressores", nome: "Polar Peças Ltda", numero: "CP-1", href: "/x", contaBancariaId: null, ...o,
});

describe("quando o débito parece a conta com juros", () => {
  it("fornecedor escrito na linha, conta vencida e diferença de multa e juros: diz quanto, em centavos", () => {
    expect(jurosDoDebito(linha(), conta())).toBe(1240);
    expect(jurosDoDebito(linha({ valor: -500.01 }), conta())).toBe(1);
  });
  it.each([
    ["entrada no banco", linha({ valor: 512.4 }), conta()],
    ["mesmo valor (é o par de sempre)", linha({ valor: -500 }), conta()],
    ["banco menor que a conta", linha({ valor: -490 }), conta()],
    ["conta que ainda não venceu", linha(), conta({ dia: "2026-12-12" })],
    ["conta que vence no dia do débito", linha(), conta({ dia: "2026-12-10" })],
    ["atraso de mais de 60 dias", linha(), conta({ dia: "2026-10-10" })],
    ["diferença grande demais para ser juros", linha({ valor: -580 }), conta()],
    ["banco sem o nome de ninguém", linha({ descricao: "PAGAMENTO DE BOLETO" }), conta()],
    ["nome de outro fornecedor", linha({ descricao: "PAGTO BOLETO CASA DO ELETRICISTA" }), conta()],
    ["conta já paga", linha(), conta({ origem: "PAGAMENTO", chave: "p:1" })],
    ["conta a receber", linha(), conta({ origem: "RECEBER_ABERTA", chave: "cr:1" })],
    ["folha para quem não a vê", linha(), conta({ folha: true })],
  ])("não sugere: %s", (_caso, l, c) => { expect(jurosDoDebito(l, c)).toBeNull(); });

  it("a menor diferença ganha; a mesma conta não vai para duas linhas", () => {
    const linhas = [linha(), linha({ id: "l2", valor: -530, dia: "2026-12-11" })];
    const r = sugestoesComJuros(linhas, [conta(), conta({ chave: "cp:2", valor: 510 })]);
    expect([...r].map(([id, s]) => [id, s.conta.chave, s.juros])).toEqual([["l1", "cp:2", 2.4], ["l2", "cp:1", 30]]);
    expect([...sugestoesComJuros(linhas, [conta()]).keys()]).toEqual(["l1"]);
  });
  it("continua sem par: a regra do valor igual não afrouxou, e o lote e a automática só levam par", () => {
    const prefs = { exata: true, aproximada: true };
    expect(combina(linha({ dia: "2026-12-01" }), conta(), prefs)).toBe(false);
    expect(paresSugeridos([linha({ dia: "2026-12-01" })], [conta()], prefs).size).toBe(0);
  });
});
