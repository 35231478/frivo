/**
 * Virada (ensaio de fevereiro): o relatório de contas a receber e a pagar do sistema anterior entra sem ligar colunas.
 * Parcela paga em parte entra pelo saldo; paga inteira, com a baixa; cancelada e já lançada ficam de fora.
 */
import { describe, expect, it } from "vitest";
import { IMPORTACOES } from "@/lib/importacao/entidades";
import { defLancamentos, leituraSugerida } from "@/lib/importacao/lancamentos";
import { analisar, type ContextoImportacao } from "@/lib/importacao/motor";

const mapa = (o: Record<string, string>) => new Map(Object.entries(o));
const DOC = "11222333000181";
const receitas: ContextoImportacao = {
  existentes: new Map(), podeAtualizar: false,
  refs: { categoria: [{ valor: "cat", rotulo: "Serviços" }], centro_de_custo: [{ valor: "cc", rotulo: "Obras" }], conta_de_recebimento: [{ valor: "bco", rotulo: "Banco Sul" }] },
  mapas: {
    clientes: mapa({ [DOC]: "c1", "nome:ana sem documento": "c2" }), nomesClientes: mapa({ c1: "Clínica Aurora", c2: "Ana sem documento" }),
    clientesNome: mapa({ "clinica aurora": DOC }), clientesNomeAmbiguos: mapa({ "padaria": "2" }), padroes: mapa({ conta: "bco" }),
    contratos: mapa({ "CT-101": "k1" }), clienteDoContrato: mapa({ k1: "c1" }), numeroDoContrato: mapa({ k1: "CT-101" }), cobrancaDoMes: new Map(),
  },
};
const despesas: ContextoImportacao = {
  existentes: new Map(), podeAtualizar: false, refs: { categoria: [{ valor: "alu", rotulo: "Aluguel" }], centro_de_custo: [], conta_de_pagamento: [{ valor: "bco", rotulo: "Banco Sul" }] },
  mapas: { fornecedoresNome: mapa({ "imobiliaria": "f1" }), nomesFornecedores: mapa({ f1: "Imobiliária" }), padroes: mapa({ conta: "bco" }) },
};
const CAB = ["Nome do cliente", "Data de competência", "Data de vencimento", "Descrição", "Origem da conta", "Situação", "Valor original da parcela (R$)", "Valor recebido da parcela (R$)",
  "Valor da parcela em aberto (R$)", "Conta bancária", "Data do último pagamento", "Categoria 1", "Valor na Categoria 1", "Centro de Custo 1"];
const L = (o: Partial<Record<"cliente" | "desc" | "origem" | "sit" | "valor" | "aberto" | "ultimo", string | number | null>> = {}) =>
  [o.cliente === undefined ? "Clínica Aurora" : o.cliente, "15/11/2025", "15/01/2026", o.desc ?? "Instalação - Parcela 3/12", o.origem ?? "Venda", o.sit ?? "Em aberto", o.valor ?? "1.250,00", 0, o.aberto === undefined ? "1.250,00" : o.aberto, "Banco Sul", o.ultimo ?? null, "Serviços", null, "Obras"];

const LADOS = [["planilha única", defLancamentos("SINAL", { receitas, despesas })], ["planilha de receitas", IMPORTACOES.receitas]] as const;
describe.each(LADOS)("contas a receber do sistema anterior: %s", (_, def) => {
  const ler = (...linhas: (string | number | null)[][]) => analisar([CAB, ...linhas], def, receitas).linhas;
  it("acha o cliente pelo nome, a categoria, o centro e o valor sem ligar colunas", () => {
    expect(ler(L())[0]).toMatchObject({ status: "criar", dados: { clienteId: "c1", valor: 1250, vencimento: "2026-01-15", competencia: "2025-11-15", categoriaId: "cat", centroCustoId: "cc", contaBancariaId: "bco" } });
    expect(ler(L({ cliente: "Ana sem documento" }))[0]).toMatchObject({ status: "criar", dados: { clienteId: "c2" } });
  });
  it("paga em parte entra pelo saldo, em aberto; paga inteira entra com a baixa", () => {
    const [parte, paga, semData] = ler(L({ aberto: "400,50", ultimo: "10/01/2026" }), L({ desc: "Outra", aberto: 0, ultimo: "10/01/2026", sit: "Recebido" }), L({ desc: "Mais uma", aberto: 0 }));
    expect(parte).toMatchObject({ status: "criar", dados: { valor: 400.5 } });
    expect(parte.dados?.dataRecebimento).toBeUndefined();
    expect(parte.avisos?.[0].replace(/\s/g, " ")).toBe("Paga em parte: entra o saldo de R$ 400,50 dos R$ 1.250,00.");
    expect(paga).toMatchObject({ status: "criar", dados: { valor: 1250, dataRecebimento: "2026-01-10" } });
    expect(semData.status).toBe("erro");
    expect(semData.erros[0]).toContain("a parcela está paga e falta a data do pagamento");
  });
  it("cancelada fica de fora; cliente que não existe ou repetido é erro", () => {
    const [cancelada, falta, dois] = ler(L({ sit: "Cancelado" }), L({ cliente: "Zeta" }), L({ cliente: "Padaria" }));
    expect(cancelada).toMatchObject({ status: "fora", erros: ["Cancelada no sistema anterior: não entra."] });
    expect(falta.erros).toHaveLength(1);
    expect(falta.erros[0]).toContain("Zeta");
    expect(dois.erros).toHaveLength(1);
    expect(dois.erros[0]).toContain("mais de um cliente com o nome “Padaria”");
  });
  it("mensalidade de contrato: avisa sem a coluna contrato, liga com ela, e o mês não entra duas vezes", () => {
    const [sem] = ler(L({ desc: "Mensalidade 11/2025", origem: "Contrato" }));
    expect(sem.avisos).toEqual(["Parece mensalidade de contrato. Preencha a coluna contrato (CT-101) para o mês não ser cobrado de novo."]);
    const com = analisar([[...CAB, "Contrato"], [...L({ desc: "Mensalidade" }), "101"], [...L({ desc: "Mensalidade de novo" }), "CT-101"]], def, receitas).linhas;
    expect(com[0]).toMatchObject({ status: "criar", dados: { contratoId: "k1", refAno: 2025, refMes: 11 } });
    expect(com[0].avisos).toBeUndefined();
    expect(com[1].status).toBe("erro");
  });
});

describe("contas a pagar do sistema anterior", () => {
  const cab = ["Nome do fornecedor", "Data de vencimento", "Descrição", "Valor original da parcela (R$)", "Valor pago da parcela (R$)", "Valor da parcela em aberto (R$)", "Categoria 1"];
  it("a planilha é só de despesas, e o saldo vale com ou sem o sinal de menos", () => {
    expect(leituraSugerida(cab, ["4.200,00"])).toBe("DESPESAS");
    for (const [def, sinal] of [[defLancamentos("DESPESAS", { receitas, despesas }), ""], [IMPORTACOES.despesas, "-"]] as const) {
      const l = analisar([cab, ["Imobiliária", "05/02/2026", "Aluguel", `${sinal}4.200,00`, "1.200,00", `${sinal}3.000,00`, "Aluguel"]], def, despesas).linhas[0];
      expect(l).toMatchObject({ status: "criar", dados: { valor: 3000, fornecedorId: "f1", categoriaId: "alu" } });
    }
  });
});

it("planilha única: a já lançada fica de fora, e a data em mês/dia/ano não entra calada", () => {
  const def = defLancamentos("SINAL", { receitas: { ...receitas, existentes: mapa({ "rec:c1|instalacao - parcela 3/12|2026-01-15|125000": "r1" }) }, despesas });
  expect(analisar([CAB, L()], def, receitas).linhas[0].status).toBe("fora");
  const cab = ["cliente", "descricao", "valor", "vencimento", "categoria"];
  const a = analisar([cab, ["Clínica Aurora", "A", 10, "03/04/2026", "Serviços"], ["Clínica Aurora", "B", 10, "12/25/2026", "Serviços"]], defLancamentos("SINAL", { receitas, despesas }), receitas);
  expect(a.linhas.map((l) => l.status)).toEqual(["erro", "erro"]);
});
