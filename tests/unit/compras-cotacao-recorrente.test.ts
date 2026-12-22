/**
 * Frente F, item 3 — as regras puras da COTAÇÃO DE COMPRA e do PEDIDO RECORRENTE.
 *   npx vitest run tests/unit/compras-cotacao-recorrente
 */
import { describe, expect, it } from "vitest";
import { compararCotacoes, cotacaoAberta, erroDaResposta, mensagemCotacao, respostaCotacaoSchema, totalDaCotacao } from "@/lib/compras/cotacao";
import { proximaDepoisDe, recorrenciaSchema, somarPeriodo, textoFrequencia, venceHoje } from "@/lib/compras/recorrencia";

const itens = [
  { id: "i1", descricao: "Gás", quantidade: 2, unidade: "kg" },
  { id: "i2", descricao: "Filtro", quantidade: 3, unidade: "un" },
];

describe("Cotação: total e comparação", () => {
  it("total = soma de preço × quantidade dos itens com preço, mais o frete", () => {
    const t = totalDaCotacao(itens, { frete: 10, precos: [{ pedidoItemId: "i1", valorUnitario: 50, disponivel: true }, { pedidoItemId: "i2", valorUnitario: 4, disponivel: true }] });
    expect(t).toEqual({ total: 122, cobertos: 2, completa: true });
  });

  it("item sem preço ou que o fornecedor não tem não entra no total e a cotação fica incompleta", () => {
    const t = totalDaCotacao(itens, { frete: null, precos: [{ pedidoItemId: "i1", valorUnitario: 50, disponivel: true }, { pedidoItemId: "i2", valorUnitario: null, disponivel: false }] });
    expect(t).toEqual({ total: 100, cobertos: 1, completa: false });
  });

  it("menor preço por item e menor total, só entre as respondidas; a completa ganha da incompleta mais barata", () => {
    const r = compararCotacoes(itens, [
      { id: "A", situacao: "RESPONDIDA", frete: 0, precos: [{ pedidoItemId: "i1", valorUnitario: 50, disponivel: true }, { pedidoItemId: "i2", valorUnitario: 5, disponivel: true }] },
      { id: "B", situacao: "RESPONDIDA", frete: 0, precos: [{ pedidoItemId: "i1", valorUnitario: 45, disponivel: true }, { pedidoItemId: "i2", valorUnitario: null, disponivel: false }] },
      { id: "C", situacao: "AGUARDANDO", frete: null, precos: [{ pedidoItemId: "i1", valorUnitario: 1, disponivel: true }] },
      { id: "D", situacao: "DESCARTADA", frete: null, precos: [{ pedidoItemId: "i1", valorUnitario: 1, disponivel: true }] },
    ]);
    expect(r.menorPorItem.get("i1")).toEqual(["B"]);
    expect(r.menorPorItem.get("i2")).toEqual(["A"]);
    expect(r.melhor).toBe("A");
  });

  it("aberta só enquanto ninguém escolheu e o pedido não encerrou", () => {
    expect(cotacaoAberta("AGUARDANDO", false)).toBe(true);
    expect(cotacaoAberta("RESPONDIDA", false)).toBe(true);
    expect(cotacaoAberta("ESCOLHIDA", false)).toBe(false);
    expect(cotacaoAberta("DESCARTADA", false)).toBe(false);
    expect(cotacaoAberta("RESPONDIDA", true)).toBe(false);
  });

  it("a resposta aceita '12,50', pede um preço (ou o “Não tenho”) e recusa preço negativo", () => {
    const p = respostaCotacaoSchema.safeParse({ precos: [{ pedidoItemId: "i1", valorUnitario: "12,50", disponivel: true }] });
    expect(p.success && p.data.precos[0].valorUnitario).toBe(12.5);
    expect(respostaCotacaoSchema.safeParse({ precos: [{ pedidoItemId: "i1", valorUnitario: -1, disponivel: true }] }).success).toBe(false);
    expect(erroDaResposta({ precos: [{ pedidoItemId: "i1", valorUnitario: null, disponivel: true }] })).toMatch(/pelo menos um/i);
    // "Não tenho nenhum" também é resposta (o fornecedor avisou)
    expect(erroDaResposta({ precos: [{ pedidoItemId: "i1", valorUnitario: null, disponivel: false }] })).toBeNull();
    expect(erroDaResposta({ precos: [{ pedidoItemId: "i1", valorUnitario: 3, disponivel: true }] })).toBeNull();
  });

  it("a mensagem do WhatsApp leva a empresa, o número, o prazo e o link", () => {
    expect(mensagemCotacao({ numero: "PCI-2027-0004", empresa: "Clima Total", link: "https://x/cotacao/t", prazo: "10/01/2027" }))
      .toBe("Olá! A Clima Total pede uma cotação para o pedido PCI-2027-0004. Precisamos até 10/01/2027. Responda pelo link: https://x/cotacao/t");
  });
});

describe("Pedido recorrente: datas", () => {
  it("semana, 15 dias e mês (o mês fica no último dia quando o dia não existe)", () => {
    expect(somarPeriodo("2027-01-05", "SEMANAL")).toBe("2027-01-12");
    expect(somarPeriodo("2027-01-05", "SEMANAL", 2)).toBe("2027-01-19");
    expect(somarPeriodo("2027-01-05", "QUINZENAL")).toBe("2027-01-20");
    expect(somarPeriodo("2027-01-31", "MENSAL")).toBe("2027-02-28");
    expect(somarPeriodo("2028-01-31", "MENSAL")).toBe("2028-02-29");
    expect(somarPeriodo("2027-11-15", "MENSAL", 3)).toBe("2028-02-15");
  });

  it("depois de gerar, a próxima data passa de hoje (um cron atrasado não gera dois pedidos) e o mês volta ao dia 31", () => {
    expect(proximaDepoisDe("2027-01-31", "2027-01-31", "MENSAL")).toBe("2027-02-28");
    expect(proximaDepoisDe("2027-01-31", "2027-03-02", "MENSAL")).toBe("2027-03-31");
    expect(proximaDepoisDe("2027-01-01", "2027-01-20", "SEMANAL")).toBe("2027-01-22");
  });

  it("vence hoje: ativa, na data ou atrasada, e dentro do fim", () => {
    expect(venceHoje({ ativo: true, proximaEm: "2027-01-10", fimEm: null }, "2027-01-10")).toBe(true);
    expect(venceHoje({ ativo: true, proximaEm: "2027-01-08", fimEm: null }, "2027-01-10")).toBe(true);
    expect(venceHoje({ ativo: true, proximaEm: "2027-01-11", fimEm: null }, "2027-01-10")).toBe(false);
    expect(venceHoje({ ativo: false, proximaEm: "2027-01-10", fimEm: null }, "2027-01-10")).toBe(false);
    expect(venceHoje({ ativo: true, proximaEm: "2027-01-10", fimEm: "2027-01-09" }, "2027-01-10")).toBe(false);
  });

  it("o texto da frequência", () => {
    expect(textoFrequencia("MENSAL", 1)).toBe("Todo mês");
    expect(textoFrequencia("MENSAL", 2)).toBe("A cada 2 meses");
    expect(textoFrequencia("SEMANAL", 3)).toBe("A cada 3 semanas");
    expect(textoFrequencia("QUINZENAL", 2)).toBe("A cada 30 dias");
  });

  it("o formulário pede nome, item e fim depois da próxima data", () => {
    const base = { nome: "Gás do mês", frequencia: "MENSAL", intervalo: 1, proximaEm: "2027-01-10", itens: [{ descricao: "Gás", quantidade: "2,5", unidade: "kg", valorEstimado: "" }] };
    const ok = recorrenciaSchema.safeParse(base);
    expect(ok.success && ok.data.itens[0]).toMatchObject({ quantidade: 2.5, valorEstimado: null });
    expect(recorrenciaSchema.safeParse({ ...base, itens: [] }).success).toBe(false);
    expect(recorrenciaSchema.safeParse({ ...base, fimEm: "2027-01-09" }).success).toBe(false);
    expect(recorrenciaSchema.safeParse({ ...base, intervalo: 13 }).success).toBe(false);
  });
});
