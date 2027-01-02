/**
 * ORÇAMENTOS 18c: a aba Itens em Produtos, Serviços e Despesas.
 *  - o cálculo único soma as despesas no total geral, sem desconto e sem ISS;
 *  - a versão do cliente mostra as despesas como foram lançadas e fecha no mesmo total;
 *  - a fatura do orçamento leva cada despesa como linha "Despesa — ..." e fecha no total geral;
 *  - a aba Itens (tela) tem as três tabelas, o fecho Subtotal/Desconto/Total e os botões que funcionam.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { calcularOrcamento, versaoCliente } from "@/lib/orcamentos/calculo";
import { faturaDoOrcamento } from "@/lib/faturamento/fatura";
import { despesaOrcamentoSchema } from "@/lib/validations";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");

const base = {
  servicos: [{ quantidade: 2, valorUnitario: 100, valorTotal: 200 }],
  produtos: [{ quantidade: 1, valorUnitario: 50, valorTotal: 50 }],
  descontoServicos: 10, tipoDescontoServicos: "PERCENTUAL" as const,
  descontoProdutos: 5, tipoDescontoProdutos: "VALOR" as const,
  issAliquota: 5,
};

describe("Cálculo com despesas", () => {
  it("sem despesas, nada muda (orçamentos de antes)", () => {
    const t = calcularOrcamento(base);
    expect(t.totalDespesas).toBe(0);
    // serviços 200 − 20 = 180 + ISS 9 = 189; produtos 50 − 5 = 45
    expect(t.totalGeral).toBe(234);
  });

  it("as despesas somam no total como vieram: sem desconto e sem ISS", () => {
    const t = calcularOrcamento({ ...base, despesas: [{ quantidade: 2, valorUnitario: 35.5 }, { quantidade: 1, valorUnitario: 120 }] });
    expect(t.totalDespesas).toBe(191);
    expect(t.valorIss).toBe(9);
    expect(t.descontoTotal).toBe(25);
    expect(t.totalGeral).toBe(425);
  });

  it("a versão do cliente leva as despesas e fecha no mesmo total geral", () => {
    const e = { ...base, despesas: [{ quantidade: 3, valorUnitario: 10, valorTotal: 30 }] };
    const v = versaoCliente(e);
    expect(v.despesas).toEqual([{ quantidade: 3, valorUnitario: 10, valorTotal: 30 }]);
    expect(v.totalDespesas).toBe(30);
    expect(v.totalGeral).toBe(calcularOrcamento(e).totalGeral);
    const soma = v.servicos.reduce((s, i) => s + i.valorTotal, 0) - v.descontoServicos + v.produtos.reduce((s, i) => s + i.valorTotal, 0) - v.descontoProdutos + v.totalDespesas;
    expect(Math.round(soma * 100) / 100).toBe(v.totalGeral);
  });
});

describe("Fatura do orçamento com despesas", () => {
  const orc = {
    id: "o1", ...base,
    servicos: [{ descricao: "Instalação de split", quantidade: 2, valorUnitario: 100, valorTotal: 200, ordem: 0 }],
    produtos: [{ descricao: "Suporte", quantidade: 1, valorUnitario: 50, valorTotal: 50, ordem: 0 }],
    despesas: [
      { descricao: "Pedágio", quantidade: 2, valorUnitario: 12.4, valorTotal: 24.8, ordem: 1 },
      { descricao: " Deslocamento ", quantidade: 1, valorUnitario: 80, valorTotal: 80, ordem: 0 },
    ],
  };
  it("cada despesa vira uma linha 'Despesa — ...', na ordem, e o total fecha no total geral", () => {
    const f = faturaDoOrcamento(orc);
    const desp = f.linhas.filter((l) => l.descricao.startsWith("Despesa — "));
    expect(desp.map((l) => [l.descricao, l.quantidade, l.valorUnitario, l.valorTotal])).toEqual([
      ["Despesa — Deslocamento", 1, 80, 80],
      ["Despesa — Pedágio", 2, 12.4, 24.8],
    ]);
    expect(desp.every((l) => l.tipo === "SERVICO" && l.orcamentoId === "o1")).toBe(true);
    expect(f.valorLiquido).toBe(calcularOrcamento(orc).totalGeral);
    expect(f.valorLiquido).toBe(338.8);
    const somaLinhas = Math.round(f.linhas.reduce((s, l) => s + l.valorTotal, 0) * 100) / 100;
    expect(Math.round((somaLinhas - f.descontoValor) * 100) / 100).toBe(f.valorLiquido);
  });
  it("sem despesas, a fatura é a de sempre", () => {
    const f = faturaDoOrcamento({ ...orc, despesas: [] });
    expect(f.linhas.some((l) => l.descricao.startsWith("Despesa"))).toBe(false);
    expect(f.valorLiquido).toBe(234);
  });
});

describe("Validação da despesa", () => {
  it("pede descrição, quantidade maior que zero e valor não negativo; não aceita campo a mais", () => {
    expect(despesaOrcamentoSchema.safeParse({ descricao: "Estadia", quantidade: 2, valorUnitario: 180 }).success).toBe(true);
    expect(despesaOrcamentoSchema.safeParse({ descricao: "  ", quantidade: 1, valorUnitario: 1 }).success).toBe(false);
    expect(despesaOrcamentoSchema.safeParse({ descricao: "X", quantidade: 0, valorUnitario: 1 }).success).toBe(false);
    expect(despesaOrcamentoSchema.safeParse({ descricao: "X", quantidade: 1, valorUnitario: -1 }).success).toBe(false);
    expect(despesaOrcamentoSchema.safeParse({ descricao: "X", quantidade: 1, valorUnitario: 1, valorTotal: 9 }).success).toBe(false);
  });
});

describe("Aba Itens (tela)", () => {
  const pagina = ler("app/(dashboard)/orcamentos/[id]/page.tsx");
  const itens = ler("components/orcamento/itens-orcamento.tsx");
  const desp = ler("components/orcamento/despesas-orcamento.tsx");
  it("a aba Itens é a do Field: as três tabelas, na ordem Produtos, Serviços e Despesas, e o fecho", () => {
    expect(pagina).toMatch(/<ItensOrcamento orcamento=\{orcamento\} podeEditar=\{podeEditar\}/);
    expect(pagina).toMatch(/travado=\{vencido \? MOTIVO_REABRA : null\}/);
    const ordem = ["data-grupo-itens=\"produtos\"", "data-grupo-itens=\"servicos\"", "data-grupo-itens=\"despesas\"", "data-resumo-itens"].map((m) => itens.indexOf(m));
    expect(ordem.every((i) => i > 0)).toBe(true);
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
    for (const r of ["Subtotal", "Desconto", "Total"]) expect(itens).toContain(`>${r}</dt>`);
  });
  it("a contagem da aba e o valor do Faturar contam as despesas; a OS continua só com serviços e produtos", () => {
    expect(pagina).toMatch(/\{ id: "itens", total: totalComDespesas \}/);
    expect(pagina).toMatch(/valorLiquido\} itens=\{totalComDespesas\}/);
    expect(pagina).toMatch(/<GerarOs[\s\S]*?itens=\{totalItens\}/);
  });
  it("cada botão grava de verdade: produtos e serviços abrem o formulário; a despesa vai às rotas dela", () => {
    expect(itens).toContain("href={`/orcamentos/${o.id}/editar`}");
    expect(desp).toContain("`/api/orcamentos/${orcamentoId}/despesas`, \"POST\"");
    expect(desp).toMatch(/enviar\(url, "DELETE"\)/);
    expect(desp).toMatch(/enviar\(url, "PATCH", corpo\)/);
    expect(desp).toContain("router.refresh()");
  });
  it("vencido ou fora do rascunho: sem incluir e sem lápis", () => {
    expect(itens).toMatch(/const incluir = podeEditar && !travado;/);
    expect(itens).toMatch(/linkFormulario = \(rotulo: string, chave: string\) => incluir \?/);
    expect(itens).toMatch(/acaoLinha=\{travado \? undefined :/);
  });
  it("o documento do cliente (link, PDF) mostra as despesas e o link público lê as despesas", () => {
    expect(ler("components/orcamento/orcamento-documento.tsx")).toContain('grupoComFaixa("despesa", "Despesas", despesas');
    expect(ler("lib/orcamentos/documento-server.ts")).toMatch(/despesas: \{ orderBy:/);
    expect(ler("app/api/publico/orcamentos/[token]/route.ts")).toMatch(/despesas: \{ orderBy: \{ ordem: "asc" \}/);
  });
});
