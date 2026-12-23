import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  LINHAS_MENSAL, SEM_CATEGORIA, anoDoFluxo, anosDoSeletor, hrefFluxoMensal, lerVer, mesesDoAno, montarFluxoMensal, parDaLinha, rotuloMesCurto,
} from "@/lib/financeiro/fluxo-mensal";

/** F6 (docs/fluxo-extrato/proposta.md, Parte 4.2): o fluxo de caixa mensal, regras puras */
const ler = (f: string) => readFileSync(f, "utf8");
const CATS = [
  { id: "srv", nome: "Serviços", cor: "#000", ativo: true },
  { id: "pecas", nome: "Peças", cor: "#000", ativo: true },
  { id: "aluguel", nome: "Aluguel", cor: "#000", ativo: true },
];

describe("F6: montarFluxoMensal", () => {
  const f = montarFluxoMensal({
    ano: 2026, saldoAnterior: 1000, categorias: CATS,
    realizados: [
      { dia: "2026-01-10", tipo: "ENTRADA", valor: 500, origem: "RECEBIMENTO", categoriaId: "srv" },
      { dia: "2026-01-20", tipo: "SAIDA", valor: 200, origem: "PAGAMENTO", categoriaId: "aluguel" },
      { dia: "2026-02-03", tipo: "ENTRADA", valor: 80, origem: "RECEBIDA_ANTIGA", categoria: "Texto antigo" },
      { dia: "2026-02-05", tipo: "ENTRADA", valor: 300, origem: "TRANSFERENCIA" },
      { dia: "2026-02-05", tipo: "SAIDA", valor: 100, origem: "TRANSFERENCIA" },
      { dia: "2026-03-01", tipo: "ENTRADA", valor: 50, origem: "SALDO_INICIAL" },
      { dia: "2025-12-31", tipo: "ENTRADA", valor: 999, origem: "RECEBIMENTO" },
    ],
    previstos: [
      { dia: "2026-01-15", tipo: "ENTRADA", valor: 700, categoriaId: "srv" },
      { dia: "2026-01-15", tipo: "ENTRADA", valor: 40, categoriaId: null },
      { dia: "2026-01-25", tipo: "SAIDA", valor: 200, categoriaId: "aluguel" },
      { dia: "2026-02-10", tipo: "SAIDA", valor: 60.5, categoriaId: "pecas" },
    ],
  });
  const jan = f.meses[0], fev = f.meses[1], mar = f.meses[2];

  it("doze meses do ano; fora do ano não entra", () => {
    expect(f.meses.map((m) => m.mes)).toEqual(mesesDoAno(2026));
    expect(f.total.recebimentos.realizado).toBe(580);
  });
  it("previsto e realizado lado a lado, por categoria; sem categoria vai para o fim", () => {
    expect([jan.recebimentos, jan.pagamentos]).toEqual([{ previsto: 740, realizado: 500 }, { previsto: 200, realizado: 200 }]);
    expect(jan.recebimentosPorCategoria).toEqual({ "Serviços": { previsto: 700, realizado: 500 }, [SEM_CATEGORIA]: { previsto: 40, realizado: 0 } });
    expect(fev.recebimentosPorCategoria["Texto antigo"]).toEqual({ previsto: 0, realizado: 80 });
    expect(f.categoriasRecebimento).toEqual(["Serviços", "Texto antigo", SEM_CATEGORIA]);
    expect(f.categoriasPagamento).toEqual(["Aluguel", "Peças"]);
  });
  it("transferência e saldo inicial não são receita nem despesa: linhas próprias, iguais nas duas colunas", () => {
    expect([fev.transferenciasEntrada, fev.transferenciasSaida, fev.recebimentos.realizado]).toEqual([300, 100, 80]);
    expect(mar.saldoInicial).toBe(50);
    expect(parDaLinha(mar, "saldoInicial")).toEqual({ previsto: 50, realizado: 50 });
  });
  it("o saldo corre mês a mês em cada coluna, partindo do mesmo saldo real", () => {
    expect(jan.saldoAnterior).toEqual({ previsto: 1000, realizado: 1000 });
    expect(jan.saldoFinal).toEqual({ previsto: 1540, realizado: 1300 });
    expect(fev.saldoAnterior).toEqual(jan.saldoFinal);
    expect(fev.saldoFinal).toEqual({ previsto: 1679.5, realizado: 1580 });
    expect(mar.saldoFinal).toEqual({ previsto: 1729.5, realizado: 1630 });
    expect(f.total.saldoAnterior).toEqual({ previsto: 1000, realizado: 1000 });
    expect(f.total.saldoFinal).toEqual(f.meses[11].saldoFinal);
  });
  it("o total do ano soma os meses (e as categorias)", () => {
    expect(f.total.recebimentos).toEqual({ previsto: 740, realizado: 580 });
    expect(f.total.pagamentos).toEqual({ previsto: 260.5, realizado: 200 });
    expect(f.total.pagamentosPorCategoria["Peças"]).toEqual({ previsto: 60.5, realizado: 0 });
    expect([f.total.transferenciasEntrada, f.total.transferenciasSaida, f.total.saldoInicial]).toEqual([300, 100, 50]);
  });
});

describe("Mensal igual ao CA (d03): os grupos do plano de categorias", () => {
  const plano = [
    { id: "g4b", nome: "Despesas administrativas", cor: "#000", ativo: true, grupo: true, tipo: "DESPESA", codigo: "4.10" },
    { id: "g4a", nome: "Custos dos serviços", cor: "#000", ativo: true, grupo: true, tipo: "DESPESA", codigo: "4.02" },
    { id: "pec", nome: "Peças", cor: "#000", ativo: true, grupoId: "g4a", tipo: "DESPESA" },
    { id: "alu", nome: "Aluguel", cor: "#000", ativo: true, grupoId: "g4b", tipo: "DESPESA" },
    { id: "sol", nome: "Avulsa", cor: "#000", ativo: true, tipo: "DESPESA" },
  ];
  it("grupos em ordem de código (4.02 antes de 4.10), cada um com as categorias do ano; fora de grupo vai para 'Sem grupo', no fim", async () => {
    const { gruposDoMensal } = await import("@/lib/financeiro/fluxo-mensal");
    expect(gruposDoMensal(["Aluguel", "Avulsa", "Peças", "Sem categoria"], plano)).toEqual([
      { rotulo: "4.02 Custos dos serviços", categorias: ["Peças"] },
      { rotulo: "4.10 Despesas administrativas", categorias: ["Aluguel"] },
      { rotulo: "Sem grupo", categorias: ["Avulsa", "Sem categoria"] },
    ]);
  });
  it("sem grupo nenhum: um grupo sem rótulo (as categorias direto); sem categorias, nada", async () => {
    const { gruposDoMensal } = await import("@/lib/financeiro/fluxo-mensal");
    expect(gruposDoMensal(["Avulsa"], plano)).toEqual([{ rotulo: "", categorias: ["Avulsa"] }]);
    expect(gruposDoMensal([], plano)).toEqual([]);
  });
  it("a soma do grupo é a das categorias dele", async () => {
    const { parDoGrupo } = await import("@/lib/financeiro/fluxo-mensal");
    expect(parDoGrupo({ A: { previsto: 0.1, realizado: 1 }, B: { previsto: 0.2, realizado: 2 }, C: { previsto: 9, realizado: 9 } }, { rotulo: "x", categorias: ["A", "B", "Z"] }))
      .toEqual({ previsto: 0.3, realizado: 3 });
  });
});

describe("F6: a URL e as linhas", () => {
  it("ano, ver e o link", () => {
    expect(anoDoFluxo({ ano: "2025" }, 2026)).toBe(2025);
    expect(anoDoFluxo({ ano: "abc" }, 2026)).toBe(2026);
    expect(anoDoFluxo({ ano: "1990" }, 2026)).toBe(2026);
    expect(anosDoSeletor(2026, 2026)).toEqual([2024, 2025, 2026, 2027]);
    expect(anosDoSeletor(2026, 2020)).toEqual([2020, 2024, 2025, 2026, 2027]);
    expect(lerVer("realizado")).toBe("realizado");
    expect(lerVer("x")).toBe("ambos");
    expect(hrefFluxoMensal(2026)).toBe("/financeiro/fluxo-caixa?visao=mensal&ano=2026");
    expect(hrefFluxoMensal(2026, "inter,itau", "previsto")).toBe("/financeiro/fluxo-caixa?visao=mensal&ano=2026&contas=inter%2Citau&ver=previsto");
    expect(rotuloMesCurto("2026-03")).toBe("mar/2026");
  });
  it("as linhas na ordem do Conta Azul (o fim é rascunho: transferências e saldo final)", () => {
    expect(LINHAS_MENSAL.map((l) => l.rotulo)).toEqual([
      "Saldo do mês anterior", "Total de recebimentos", "Saldo inicial", "Total de pagamentos",
      "Transferências de entrada", "Transferências de saída", "Saldo final do mês",
    ]);
  });
});

describe("F6: a tela, o Exportar e o extrato", () => {
  it("a página abre o mensal com visao=mensal, com a permissão do fluxo; o Exportar também", () => {
    const pg = ler("app/(dashboard)/financeiro/fluxo-caixa/page.tsx");
    expect(pg).toMatch(/visaoDoFluxo\(sp\) === "mensal"/);
    expect(pg).toMatch(/"fluxoCaixa"/);
    const rota = ler("app/api/financeiro/fluxo-caixa/exportar/route.ts");
    expect(rota).toMatch(/exigirPermissao\("financeiro", "fluxoCaixa"\)/);
    expect(rota).toMatch(/fluxoMensalDaEmpresa/);
  });
  it("Diário | Mensal nas duas visões; o extrato tem Relatórios ▾ com o Fluxo de caixa mensal", () => {
    expect(ler("components/financeiro/fluxo-diario-view.tsx")).toContain('<AlternarVisaoFluxo visao="diario"');
    expect(ler("components/financeiro/fluxo-mensal-view.tsx")).toContain('<AlternarVisaoFluxo visao="mensal"');
    const ext = ler("components/financeiro/extrato-view.tsx");
    expect(ext).toMatch(/rotulo="Relatórios"/);
    expect(ext).toContain(">Fluxo de caixa mensal</ItemMenu>");
  });
  it("o servidor busca só da empresa e o realizado vem do extrato", () => {
    const s = ler("lib/financeiro/fluxo-caixa-server.ts");
    const corpo = s.slice(s.indexOf("export async function movimentosDoMensal"));
    expect(corpo).toMatch(/extratoDaEmpresa\(empresaId/);
    // Toda busca é da empresa
    expect(corpo.match(/findMany\(/g)!.length).toBe(corpo.match(/where: \{ empresaId/g)!.length);
  });
});
