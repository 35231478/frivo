/**
 * FICHA DA OS, parte 3 — as regras puras das seções recolhidas e do cartão Valores:
 *  - os links (?aba=) de hoje e os antigos abrem a seção que absorveu a aba; atividades/formulários, o atendimento;
 *  - as pendências que apontavam para o Resumo ganham um lugar: prazo e etapa atrasada em "Prazos e etapas",
 *    adicional e aceite nos blocos do atendimento;
 *  - o que cada seção diz fechada, sem R$ para quem não vê o financeiro, e o ponto de pendência;
 *  - as linhas do cartão Valores: avulsa (orçado, executado, faturado) e de contrato (orçado, medido), mais o pagamento.
 */
import { describe, expect, it } from "vitest";
import { SECOES_OS, TITULO_SECAO, destinoDaPendencia, destinoDoLink, linkDaSecao } from "@/lib/os/abas";
import { linhasDosValores, resumoDasSecoes, type EntradaSecoes } from "@/lib/os/ficha/secoes";

const moeda = (s: string) => s.replace(/\s/g, " ");

describe("os links e as seções", () => {
  it("cinco seções, com os títulos da ficha (a conversa e o histórico são a gaveta do cabeçalho, parte 4)", () => {
    expect(SECOES_OS.map((s) => TITULO_SECAO[s])).toEqual([
      "Itens e valores", "Materiais e compras", "Cobrança", "Relatório, fotos e anexos", "Prazos e etapas",
    ]);
  });
  it("as abas de hoje e as antigas abrem a seção que as absorveu; o resto abre o topo", () => {
    const secao = (a: string | undefined) => destinoDoLink(a).secao;
    expect(["comercial", "orcamentos", "orcamento"].map(secao)).toEqual(["comercial", "comercial", "comercial"]);
    expect(["materiais", "compras"].map(secao)).toEqual(["materiais", "materiais"]);
    expect(secao("financeiro")).toBe("financeiro");
    expect(["relatorios", "anexos"].map(secao)).toEqual(["relatorios", "relatorios"]);
    expect(secao("prazos")).toBe("prazos");
    // parte 4: a conversa e o histórico saíram das seções para a gaveta (os-central.test)
    expect(secao("historico")).toBeNull();
    expect([undefined, "", "resumo", "geral", "xyz"].map((a) => destinoDoLink(a))).toEqual(Array(5).fill({ secao: null, painel: false, gaveta: null }));
  });
  it("atividades e formulários levam ao atendimento, sem abrir seção", () => {
    expect(destinoDoLink("atividades")).toEqual({ secao: null, painel: true, gaveta: null });
    expect(destinoDoLink("formularios")).toEqual({ secao: null, painel: true, gaveta: null });
  });
  it("o link gravado ao abrir uma seção usa o id da aba antiga", () => {
    expect(linkDaSecao("financeiro")).toBe("?aba=financeiro");
    expect(linkDaSecao(null)).toBe("");
  });
});

describe("para onde cada pendência leva", () => {
  it("as do Resumo: prazo e etapa atrasada em Prazos e etapas; adicional e aceite nos blocos", () => {
    expect(destinoDaPendencia({ chave: "os-atrasada", aba: "resumo" })).toEqual({ tipo: "secao", secao: "prazos" });
    expect(destinoDaPendencia({ chave: "sla-atrasado", aba: "resumo" })).toEqual({ tipo: "secao", secao: "prazos" });
    expect(destinoDaPendencia({ chave: "adicional", aba: "resumo" })).toEqual({ tipo: "bloco", bloco: "adicionais" });
    expect(destinoDaPendencia({ chave: "aceite", aba: "resumo" })).toEqual({ tipo: "bloco", bloco: "aceite" });
    expect(destinoDaPendencia({ chave: "outra", aba: "resumo" })).toEqual({ tipo: "topo" });
  });
  it("as outras seguem a aba: atividades no atendimento, comercial, materiais e financeiro nas seções", () => {
    expect(destinoDaPendencia({ chave: "sem-data", aba: "atividades" })).toEqual({ tipo: "painel" });
    expect(destinoDaPendencia({ chave: "faturar", aba: "comercial" })).toEqual({ tipo: "secao", secao: "comercial" });
    expect(destinoDaPendencia({ chave: "separar", aba: "materiais" })).toEqual({ tipo: "secao", secao: "materiais" });
    expect(destinoDaPendencia({ chave: "cobrar", aba: "financeiro" })).toEqual({ tipo: "secao", secao: "financeiro" });
  });
});

const base = (over: Partial<EntradaSecoes> = {}): EntradaSecoes => ({
  verValores: true, itens: 4, orcamentosVinculados: 1, orcado: 1180,
  materiais: { total: 3, aSeparar: 0, aDevolver: 0, consumoPendente: 0 }, temEstoque: true,
  temFinanceiro: true, pagamento: "A_RECEBER", medicoes: 1, fotos: 10, documentos: 2,
  prazoOs: { situacao: "NO_PRAZO", diasAtraso: 0, diasRestantes: 3 } as any, falta: [],
  ...over,
});

describe("o que cada seção diz fechada", () => {
  it("com tudo: itens com valor, materiais sem pendência, pagamento, fotos e prazo", () => {
    const r = resumoDasSecoes(base());
    expect(moeda(r.comercial.texto)).toBe("4 itens · R$ 1.180,00 · 1 orçamento");
    expect(r.materiais.texto).toBe("3 materiais, nada pendente");
    expect(r.financeiro.texto).toBe("Em aberto · 1 medição");
    expect(r.relatorios.texto).toBe("10 fotos · 2 documentos");
    expect(r.prazos.texto).toBe("Prazo da OS: faltam 3 dias");
    // parte 4: a conversa e o histórico são a gaveta do cabeçalho, não uma seção
    expect(Object.keys(r)).toEqual(["comercial", "materiais", "financeiro", "relatorios", "prazos"]);
    expect(Object.values(r).some((x) => x.alerta)).toBe(false);
  });
  it("quem não vê o financeiro não vê R$ nem a situação do pagamento", () => {
    const r = resumoDasSecoes(base({ verValores: false }));
    expect(r.comercial.texto).toBe("4 itens · 1 orçamento");
    expect(r.financeiro.texto).toBe("1 medição");
  });
  it("vazias dizem que estão vazias; o Financeiro desligado diz isso", () => {
    const r = resumoDasSecoes(base({ itens: 0, orcamentosVinculados: 0, materiais: { total: 0, aSeparar: 0, aDevolver: 0, consumoPendente: 0 }, fotos: 0, documentos: 0, medicoes: 0, temFinanceiro: false, prazoOs: { situacao: "SEM_PRAZO" } as any }));
    expect(r.comercial.texto).toBe("Nenhum item");
    expect(r.materiais.texto).toBe("Nenhum material a separar");
    expect(r.financeiro.texto).toBe("Financeiro desligado");
    expect(r.relatorios.texto).toBe("Nenhuma foto nem documento");
    expect(r.prazos.texto).toBe("Sem prazo");
  });
  it("materiais com pendência; sem Estoque, separar e devolver não aparecem (o consumo fica)", () => {
    const m = { total: 5, aSeparar: 2, aDevolver: 1, consumoPendente: 3 };
    expect(resumoDasSecoes(base({ materiais: m })).materiais.texto).toBe("2 a separar · 3 sem consumo informado · 1 a devolver");
    expect(resumoDasSecoes(base({ materiais: m, temEstoque: false })).materiais.texto).toBe("3 sem consumo informado");
  });
  it("a seção acende quando uma pendência da central aponta para ela", () => {
    const r = resumoDasSecoes(base({
      prazoOs: { situacao: "ATRASADO", diasAtraso: 2, diasRestantes: 0 } as any,
      falta: [{ chave: "os-atrasada", aba: "resumo" }, { chave: "separar", aba: "materiais" }, { chave: "aceite", aba: "resumo" }],
    }));
    expect(r.prazos).toEqual({ texto: "Prazo da OS: atrasada 2 dias", alerta: true });
    expect(r.materiais.alerta).toBe(true);
    expect([r.comercial, r.financeiro, r.relatorios].some((x) => x.alerta)).toBe(false);
  });
});

describe("o cartão Valores", () => {
  const texto = (l: ReturnType<typeof linhasDosValores>) => l.map((x) => `${x.rotulo} ${moeda(x.texto)} > ${x.secao}`);
  it("OS avulsa: orçado, executado, faturado e pagamento", () => {
    expect(texto(linhasDosValores({ contrato: false, orcado: 650, medido: 0, pagamento: "PREVISTO", faturamento: { total: 1180, faturado: 0 } }))).toEqual([
      "Orçado R$ 650,00 > comercial", "Executado R$ 1.180,00 > comercial", "Faturado R$ 0,00 > financeiro", "Pagamento Previsto > financeiro",
    ]);
  });
  it("OS de contrato: orçado, medido e pagamento", () => {
    expect(texto(linhasDosValores({ contrato: true, orcado: 0, medido: 2400, pagamento: "PAGO", faturamento: null }))).toEqual([
      "Orçado R$ 0,00 > comercial", "Medido R$ 2.400,00 > financeiro", "Pagamento Pago > financeiro",
    ]);
  });
  it("OS avulsa faturada por outra origem (sem o faturamento próprio): o faturado vem das medições", () => {
    expect(texto(linhasDosValores({ contrato: false, orcado: 500, medido: 500, pagamento: "A_RECEBER", faturamento: null })).slice(1))
      .toEqual(["Faturado R$ 500,00 > financeiro", "Pagamento Em aberto > financeiro"]);
  });
});
