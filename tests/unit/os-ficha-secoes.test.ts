/**
 * OS aberta no jeito do Field (docs/os-field/proposta.md, parte 1) — as regras puras das abas e do cartão Valores:
 *  - as abas do Field, na ordem dele, com a Cobrança do Frivo no fim; a Cobrança e as Despesas só para quem vê o financeiro;
 *  - os links (?aba=) de hoje, os das seções e da gaveta e os das abas antigas abrem a aba certa (a tabela da seção 2);
 *    a aba que quem olha não vê vira a Geral;
 *  - as pendências que apontavam para o Resumo ganham um lugar: prazo e etapa atrasada em "Prazos e etapas",
 *    adicional e aceite nos blocos do atendimento; a aba para onde uma pendência aponta ganha o ponto;
 *  - o número de cada aba, como no Field (o selo aparece com 0 nas abas que contam itens);
 *  - "Prazos e etapas" fechada e as linhas do cartão Valores, que levam à aba onde o número se resolve.
 */
import { describe, expect, it } from "vitest";
import {
  ABAS_OS, TITULO_ABA, abasComPendencia, abasVisiveis, conversaDaAncora, destinoDaPendencia, destinoDoLink, destinoPermitido,
  linkDaAba, numeroDaAba,
} from "@/lib/os/abas";
import { linhasDosValores, resumoDosPrazos } from "@/lib/os/ficha/secoes";

const moeda = (s: string) => s.replace(/\s/g, " ");

describe("as abas da OS", () => {
  it("na ordem do Field, com a Cobrança do Frivo no fim", () => {
    expect(ABAS_OS.map((a) => TITULO_ABA[a])).toEqual([
      "Geral", "Formulários", "Vínculos", "Produtos", "Serviços", "Despesas", "Movimentações", "Anexos", "Orçamentos", "Comentários", "Histórico", "Cobrança",
    ]);
  });
  it("a Cobrança e as Despesas só para quem vê o financeiro; as Despesas também pedem o módulo", () => {
    expect(abasVisiveis({ verFinanceiro: true, temFinanceiro: true })).toEqual([...ABAS_OS]);
    expect(abasVisiveis({ verFinanceiro: false, temFinanceiro: true })).toEqual(ABAS_OS.filter((a) => a !== "cobranca" && a !== "despesas"));
    // o Financeiro desligado: a Cobrança fica (o histórico das medições), as Despesas saem
    expect(abasVisiveis({ verFinanceiro: true, temFinanceiro: false })).toEqual(ABAS_OS.filter((a) => a !== "despesas"));
  });
});

describe("os links antigos abrem a aba certa (proposta, seção 2)", () => {
  const abaDe = (id: string | undefined) => destinoDoLink(id).aba;
  it("resumo, geral, nenhum e o que não se conhece: a Geral", () => {
    expect([undefined, "", "resumo", "geral", "xyz"].map((a) => destinoDoLink(a))).toEqual(Array(5).fill({ aba: "geral", foco: null, conversa: null }));
  });
  it("atividades: a Geral, com o atendimento em destaque; formulários: a aba deles (parte 3); prazos: a Geral, com Prazos e etapas", () => {
    expect(destinoDoLink("atividades")).toEqual({ aba: "geral", foco: "atividades", conversa: null });
    expect(destinoDoLink("formularios")).toEqual({ aba: "formularios", foco: null, conversa: null });
    expect(destinoDoLink("checklists")).toEqual({ aba: "formularios", foco: null, conversa: null });
    expect(destinoDoLink("prazos")).toEqual({ aba: "geral", foco: "prazos", conversa: null });
  });
  it("as abas e as seções de antes", () => {
    // Parte 4: Produtos e Serviços separados; os links da aba única de antes abrem Serviços (com a conferência)
    expect(["comercial", "itens", "produtos", "servicos"].map(abaDe)).toEqual(["servicos", "servicos", "produtos", "servicos"]);
    expect(["vinculos", "contrato", "pmoc", "obra"].map(abaDe)).toEqual(Array(4).fill("vinculos"));
    expect(["orcamentos", "orcamento"].map(abaDe)).toEqual(["orcamentos", "orcamentos"]);
    expect(["materiais", "compras", "movimentacoes"].map(abaDe)).toEqual(Array(3).fill("movimentacoes"));
    expect(["financeiro", "cobranca"].map(abaDe)).toEqual(["cobranca", "cobranca"]);
    expect(["relatorios", "anexos"].map(abaDe)).toEqual(["anexos", "anexos"]);
    expect(abaDe("despesas")).toBe("despesas");
    expect(abaDe("historico")).toBe("historico");
    // Vínculos (parte 4): o contrato, o PMOC, a obra e as OS ligadas
    expect(abaDe("vinculos")).toBe("vinculos");
  });
  it("a conversa (a gaveta de antes, ?aba=conversa, as âncoras do celular): Comentários, na conversa certa", () => {
    expect(["conversa", "tecnico", "comentarios", "equipes"].map((a) => destinoDoLink(a))).toEqual([
      { aba: "comentarios", foco: null, conversa: "tecnico" }, { aba: "comentarios", foco: null, conversa: "tecnico" },
      { aba: "comentarios", foco: null, conversa: "tecnico" }, { aba: "comentarios", foco: null, conversa: "equipes" },
    ]);
    expect(["#conversa-os", "#comentarios", "conversa-os", "", null, "#outra"].map(conversaDaAncora)).toEqual(["equipes", "tecnico", "equipes", null, null, null]);
  });
  it("quem não pode ver a aba pedida cai na Geral", () => {
    const semFinanceiro = abasVisiveis({ verFinanceiro: false, temFinanceiro: true });
    expect(destinoPermitido(destinoDoLink("financeiro"), semFinanceiro)).toEqual({ aba: "geral", foco: null, conversa: null });
    expect(destinoPermitido(destinoDoLink("despesas"), semFinanceiro).aba).toBe("geral");
    expect(destinoPermitido(destinoDoLink("materiais"), semFinanceiro).aba).toBe("movimentacoes");
  });
  it("o link que a tela grava volta para a mesma aba (a Geral não grava nada)", () => {
    expect(linkDaAba("geral")).toBe("");
    for (const a of ABAS_OS.filter((x) => x !== "geral")) expect(destinoDoLink(new URLSearchParams(linkDaAba(a)).get("aba")).aba).toBe(a);
    expect(destinoDoLink(new URLSearchParams(linkDaAba("comentarios", "equipes")).get("aba")).conversa).toBe("equipes");
    expect(linkDaAba("comentarios")).toBe("?aba=comentarios");
  });
});

describe("para onde cada pendência leva", () => {
  it("as do Resumo: prazo e etapa atrasada em Prazos e etapas; adicional e aceite nos blocos", () => {
    expect(destinoDaPendencia({ chave: "os-atrasada", aba: "resumo" })).toEqual({ tipo: "aba", aba: "prazos" });
    expect(destinoDaPendencia({ chave: "sla-atrasado", aba: "resumo" })).toEqual({ tipo: "aba", aba: "prazos" });
    expect(destinoDaPendencia({ chave: "adicional", aba: "resumo" })).toEqual({ tipo: "bloco", bloco: "adicionais" });
    expect(destinoDaPendencia({ chave: "aceite", aba: "resumo" })).toEqual({ tipo: "bloco", bloco: "aceite" });
  });
  it("as outras seguem o ?aba= delas", () => {
    expect(destinoDaPendencia({ chave: "sem-data", aba: "atividades" })).toEqual({ tipo: "aba", aba: "atividades" });
    expect(destinoDaPendencia({ chave: "faturar", aba: "comercial" })).toEqual({ tipo: "aba", aba: "comercial" });
  });
  it("a aba para onde uma pendência aponta ganha o ponto; a Geral, que já está na frente, não", () => {
    const falta = [
      { chave: "os-atrasada", aba: "resumo" }, { chave: "separar", aba: "materiais" }, { chave: "aceite", aba: "resumo" },
      { chave: "cobrar", aba: "financeiro" }, { chave: "sem-data", aba: "atividades" },
    ];
    expect([...abasComPendencia(falta)]).toEqual(["movimentacoes", "cobranca"]);
    expect(abasComPendencia([]).size).toBe(0);
  });
});

describe("o número de cada aba (o selo do Field)", () => {
  it("Formulários, Vínculos, Produtos, Serviços, Despesas, Anexos e Orçamentos sempre, inclusive o 0; Comentários só com não lidas; as outras sem número", () => {
    expect(ABAS_OS.map((a) => numeroDaAba(a, { formularios: 4, vinculos: 5, produtos: 6, servicos: 7, anexos: 12, orcamentos: 1, despesas: 2, naoLidas: 3 }))).toEqual([null, 4, 5, 6, 7, 2, null, 12, 1, 3, null, null]);
    expect(ABAS_OS.map((a) => numeroDaAba(a, { formularios: 0, vinculos: 0, produtos: 0, servicos: 0, anexos: 0, orcamentos: 0, despesas: 0, naoLidas: 0 }))).toEqual([null, 0, 0, 0, 0, 0, null, 0, 0, null, null, null]);
    // Sem a contagem (quem chama não mandou), Vínculos, Produtos e Serviços ficam sem selo
    expect(["vinculos", "produtos", "servicos"].map((a) => numeroDaAba(a as never, { formularios: 0, anexos: 0, orcamentos: 0, despesas: 0, naoLidas: 0 }))).toEqual([null, null, null]);
  });
  it("sem a contagem das despesas (quem olha não vê a aba), sem número", () => {
    expect(numeroDaAba("despesas", { formularios: 0, anexos: 0, orcamentos: 0, despesas: null, naoLidas: 0 })).toBeNull();
  });
});

describe("Prazos e etapas fechada", () => {
  it("diz o prazo da OS e acende com o prazo vencido ou a etapa atrasada", () => {
    expect(resumoDosPrazos({ situacao: "NO_PRAZO", diasAtraso: 0, diasRestantes: 3 } as any, [])).toEqual({ texto: "Prazo da OS: faltam 3 dias", alerta: false });
    expect(resumoDosPrazos({ situacao: "SEM_PRAZO" } as any, [])).toEqual({ texto: "Sem prazo", alerta: false });
    expect(resumoDosPrazos({ situacao: "ATRASADO", diasAtraso: 2, diasRestantes: 0 } as any, [{ chave: "os-atrasada", aba: "resumo" }]))
      .toEqual({ texto: "Prazo da OS: atrasada 2 dias", alerta: true });
    expect(resumoDosPrazos({ situacao: "NO_PRAZO", diasAtraso: 0, diasRestantes: 3 } as any, [{ chave: "sla-atrasado", aba: "resumo" }]).alerta).toBe(true);
    expect(resumoDosPrazos({ situacao: "NO_PRAZO", diasAtraso: 0, diasRestantes: 3 } as any, [{ chave: "separar", aba: "materiais" }]).alerta).toBe(false);
  });
});

describe("o cartão Valores", () => {
  const texto = (l: ReturnType<typeof linhasDosValores>) => l.map((x) => `${x.rotulo} ${moeda(x.texto)} > ${x.aba}`);
  it("OS avulsa: orçado, executado, faturado e pagamento", () => {
    expect(texto(linhasDosValores({ contrato: false, orcado: 650, medido: 0, pagamento: "PREVISTO", faturamento: { total: 1180, faturado: 0 } }))).toEqual([
      "Orçado R$ 650,00 > servicos", "Executado R$ 1.180,00 > servicos", "Faturado R$ 0,00 > cobranca", "Pagamento Previsto > cobranca",
    ]);
  });
  it("OS de contrato: orçado, medido e pagamento", () => {
    expect(texto(linhasDosValores({ contrato: true, orcado: 0, medido: 2400, pagamento: "PAGO", faturamento: null }))).toEqual([
      "Orçado R$ 0,00 > servicos", "Medido R$ 2.400,00 > cobranca", "Pagamento Pago > cobranca",
    ]);
  });
  it("OS avulsa faturada por outra origem (sem o faturamento próprio): o faturado vem das medições", () => {
    expect(texto(linhasDosValores({ contrato: false, orcado: 500, medido: 500, pagamento: "A_RECEBER", faturamento: null })).slice(1))
      .toEqual(["Faturado R$ 500,00 > cobranca", "Pagamento Em aberto > cobranca"]);
  });
});
