// @vitest-environment happy-dom
/**
 * Cupons da assinatura do Frivo, as telas num DOM de verdade (API simulada):
 *  - Plano e faturamento: "Tenho um cupom", conferir (o código vai em maiúsculas), a prévia no cartão do plano com o preço
 *    cheio, o desconto e até quando vale, ANTES de confirmar; o teste e a assinatura levam o cupom; o motivo da recusa;
 *    o link com o cupom confere sozinho; já no teste, "Aplicar cupom"; com a chave do Asaas, sem a palavra "Simulação";
 *  - o painel do dono: o resumo (teste acabando, recebido por mês), novo cupom, pausar, excluir só sem uso, prorrogar o
 *    teste de uma empresa (com o novo fim antes de confirmar) e o histórico.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { TelaAssinatura } from "@/lib/assinatura/servidor";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/configuracoes/assinatura", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({ default: ({ href, children, ...p }: any) => createElement("a", { href, ...p }, children) }));
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async (_o: any) => true) }));
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<object>()), toast: avisos.toast, confirmar: avisos.confirmar }));

let root: Root | undefined;
let respostas: Record<string, { status: number; corpo: unknown }> = {};
let chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeAll(async () => {
  await Promise.all([import("@/components/assinatura/plano-e-assinatura"), import("@/components/assinatura/painel-assinaturas")]);
}, 120_000);
beforeEach(() => {
  chamadas = [];
  respostas = {};
  avisos.toast.mockClear();
  avisos.confirmar.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : undefined;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url: String(url), metodo, corpo });
    const r = respostas[`${metodo} ${url} ${corpo?.acao ?? ""}`.trim()] ?? respostas[`${metodo} ${url}`] ?? { status: 500, corpo: { erro: "sem resposta" } };
    return new Response(JSON.stringify(r.corpo), { status: r.status });
  }));
});
afterEach(() => { act(() => root?.unmount()); root = undefined; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

async function montar(el: any) {
  const div = document.createElement("div");
  document.body.appendChild(div);
  root = createRoot(div);
  await act(async () => { root!.render(el); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  return div;
}
async function clicar(el: Element | null) {
  expect(el).not.toBeNull();
  await act(async () => { (el as HTMLElement).click(); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
async function digitar(el: Element | null, valor: string) {
  const input = el as HTMLInputElement;
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => { set.call(input, valor); input.dispatchEvent(new Event("input", { bubbles: true })); });
}
const nb = (t: string) => t.replace(/R\$ /g, "R$\u00a0");

const EXTRA = { descricao: null, limiteTecnicos: null, limiteUsuariosEscritorio: null, frivoIa: false, licitacoes: false, limiteIaTeste: null };
const PE = { ...EXTRA, id: "pE", ordem: 1, nome: "Essencial", valorCentavos: 39700, diasTeste: 0, ativo: true, limiteTecnicos: 5, limiteUsuariosEscritorio: 3 };
const PC = { ...EXTRA, id: "pC", ordem: 2, nome: "Completo", valorCentavos: 69700, diasTeste: 30, ativo: true, limiteTecnicos: 15, frivoIa: true, licitacoes: true };
const estado = (o: object = {}) => ({ fase: "SEM_ASSINATURA", pendenteDesde: null, diasAtraso: 0, diasDeTeste: 0, diasAteLeitura: 0, ...o });
const tela = (o: Partial<TelaAssinatura> = {}): TelaAssinatura => ({
  modo: "simulado", estado: estado() as any, rotulo: "Sem assinatura", assinatura: null, planos: [PE, PC], cobrancas: [],
  vagas: { tecnicos: { usados: 2, limite: null }, usuarios: { usados: 3, limite: null } }, iaNoTeste: null,
  hoje: "2027-01-10", resumo: { periodo: null, noTeste: false, valorPagoCentavos: null, valorOriginalCentavos: 69700, proxima: null, cartao: null },
  faturamento: { nome: "", cnpj: "", emailCobranca: "", cep: "", endereco: "", numero: "", complemento: "", bairro: "", cidade: "", estado: "" }, ...o,
});
const PREVIA_FUNDADOR = {
  codigo: "FUNDADOR", resumo: "60 dias de teste no total · preço garantido por 12 meses", aviso: null,
  planos: [
    { planoId: "pE", planoNome: "Essencial", motivo: null, precoCheioCentavos: 39700, valorCentavos: 39700, desconto: "Preço de R$ 397,00 garantido", descontoAte: "2028-02-29", testeAte: "2027-03-01" },
    { planoId: "pC", planoNome: "Completo", motivo: null, precoCheioCentavos: 69700, valorCentavos: 69700, desconto: "Preço de R$ 697,00 garantido", descontoAte: "2028-02-29", testeAte: "2027-03-01" },
  ],
};

describe("Plano e faturamento: o cupom", () => {
  it("Tenho um cupom: confere, mostra a prévia no cartão e o teste leva o cupom", async () => {
    const { PlanoEAssinatura } = await import("@/components/assinatura/plano-e-assinatura");
    const div = await montar(createElement(PlanoEAssinatura, { inicial: tela() }));
    // Completo: usuários de escritório ilimitados
    expect(div.querySelector('[data-plano="2"] [data-inclui]')?.textContent).toContain("Usuários de escritório ilimitados");
    await clicar(div.querySelector("[data-abrir-cupom]"));
    await digitar(div.querySelector("[data-codigo-cupom]"), "fundador");
    expect((div.querySelector("[data-codigo-cupom]") as HTMLInputElement).value).toBe("FUNDADOR");
    respostas["POST /api/assinatura conferir-cupom"] = { status: 200, corpo: PREVIA_FUNDADOR };
    await clicar(div.querySelector("[data-conferir-cupom]"));
    expect(chamadas[0].corpo).toEqual({ acao: "conferir-cupom", cupom: "FUNDADOR" });
    expect(div.querySelector("[data-previa-cupom]")?.textContent).toContain("60 dias de teste no total · preço garantido por 12 meses");
    const c2 = div.querySelector('[data-plano="2"]')!;
    expect(c2.querySelector("[data-desconto-cupom]")?.textContent).toBe("Preço de R$ 697,00 garantido até 29/02/2028");
    expect(c2.querySelector("[data-teste-cupom]")?.textContent).toBe("Teste grátis até 01/03/2027");
    // O Essencial não tem teste próprio, mas com os dias do cupom pode começar o teste
    expect(div.querySelector('[data-plano="1"] [data-comecar-teste]')).not.toBeNull();

    respostas["POST /api/assinatura teste"] = { status: 200, corpo: tela({ rotulo: "Teste grátis", estado: estado({ fase: "TESTE", diasDeTeste: 60 }) as any }) };
    await clicar(c2.querySelector("[data-comecar-teste]"));
    expect(avisos.confirmar.mock.calls[0][0].mensagem).toBe("Cupom FUNDADOR: 60 dias de teste no total · preço garantido por 12 meses. Teste até 01/03/2027, sem cobrança e sem cartão.");
    expect(chamadas[1].corpo).toEqual({ acao: "teste", planoId: "pC", cupom: "FUNDADOR" });
    expect(div.querySelector("[data-previa-cupom]")).toBeNull();
  });

  it("a recusa diz o motivo; o cupom de outro plano avisa no cartão daquele plano", async () => {
    const { PlanoEAssinatura } = await import("@/components/assinatura/plano-e-assinatura");
    const div = await montar(createElement(PlanoEAssinatura, { inicial: tela() }));
    await clicar(div.querySelector("[data-abrir-cupom]"));
    await digitar(div.querySelector("[data-codigo-cupom]"), "velho");
    respostas["POST /api/assinatura conferir-cupom"] = { status: 409, corpo: { erro: "O cupom VELHO venceu em 09/01/2027." } };
    await clicar(div.querySelector("[data-conferir-cupom]"));
    expect(div.querySelector("[data-erro-cupom]")?.textContent).toBe("O cupom VELHO venceu em 09/01/2027.");
    await digitar(div.querySelector("[data-codigo-cupom]"), "soessencial");
    expect(div.querySelector("[data-erro-cupom]")).toBeNull();
    respostas["POST /api/assinatura conferir-cupom"] = { status: 200, corpo: { ...PREVIA_FUNDADOR, codigo: "SOESSENCIAL", planos: [
      { ...PREVIA_FUNDADOR.planos[0], desconto: "20% de desconto", valorCentavos: 31760 },
      { planoId: "pC", planoNome: "Completo", motivo: "O cupom SOESSENCIAL vale só para o plano Essencial.", precoCheioCentavos: null, valorCentavos: null, desconto: null, descontoAte: null, testeAte: null },
    ] } };
    await clicar(div.querySelector("[data-conferir-cupom]"));
    expect(div.querySelector('[data-plano="2"] [data-cupom-nao-vale]')?.textContent).toBe("O cupom SOESSENCIAL vale só para o plano Essencial.");
    const c1 = div.querySelector('[data-plano="1"]')!;
    expect(c1.querySelector("[data-preco-cupom]")?.textContent).toContain(nb("Preço cheio R$ 397,00"));
    expect(c1.querySelector("[data-valor-cupom]")?.textContent).toBe(nb("R$ 317,60 por mês"));
    // Assinar o Essencial leva o cupom; o Completo, não
    await clicar(c1.querySelector("[data-assinar]"));
    respostas["POST /api/assinatura assinar"] = { status: 200, corpo: tela() };
    await clicar(c1.querySelector("[data-confirmar-assinatura]"));
    expect(chamadas.at(-1)!.corpo).toEqual({ acao: "assinar", planoId: "pE", forma: "PIX", cupom: "SOESSENCIAL" });
  });

  it("o link com o cupom confere sozinho; já no teste, Aplicar cupom", async () => {
    const { PlanoEAssinatura } = await import("@/components/assinatura/plano-e-assinatura");
    respostas["POST /api/assinatura conferir-cupom"] = { status: 200, corpo: PREVIA_FUNDADOR };
    const noTeste = tela({ rotulo: "Teste grátis", estado: estado({ fase: "TESTE", diasDeTeste: 20 }) as any,
      assinatura: { situacao: "TESTE", planoId: "pC", planoNome: "Completo", valorCentavos: 69700, formaPagamento: null, testeAte: "2027-01-30", assinou: false, cupom: null, reajuste: null } });
    const div = await montar(createElement(PlanoEAssinatura, { inicial: noTeste, cupomInicial: "FUNDADOR" }));
    expect(chamadas[0].corpo).toEqual({ acao: "conferir-cupom", cupom: "FUNDADOR" });
    expect((div.querySelector("[data-codigo-cupom]") as HTMLInputElement).value).toBe("FUNDADOR");
    respostas["POST /api/assinatura aplicar-cupom"] = { status: 200, corpo: { ...noTeste, assinatura: { ...noTeste.assinatura!, testeAte: "2027-03-01",
      cupom: { codigo: "FUNDADOR", resumo: PREVIA_FUNDADOR.resumo, valorCheioCentavos: null, descontoAte: null, precoGarantidoAte: null } } } };
    await clicar(div.querySelector("[data-aplicar-cupom]"));
    expect(avisos.confirmar.mock.calls[0][0]).toMatchObject({ titulo: "Aplicar o cupom FUNDADOR?", confirmarTexto: "Aplicar cupom" });
    expect(avisos.confirmar.mock.calls[0][0].mensagem).toContain("Teste grátis até 01/03/2027.");
    expect(chamadas[1].corpo).toEqual({ acao: "aplicar-cupom", cupom: "FUNDADOR" });
    expect(div.querySelector('[data-cupom-atual="FUNDADOR"]')?.textContent).toContain("Cupom FUNDADOR: 60 dias de teste no total");
    // Um cupom por empresa: com o cupom em uso, o campo some
    expect(div.querySelector("[data-tenho-cupom]")).toBeNull();
  });

  it("com a chave do Asaas, sem a palavra Simulação; o desconto em uso diz até quando vale", async () => {
    const { PlanoEAssinatura } = await import("@/components/assinatura/plano-e-assinatura");
    const div = await montar(createElement(PlanoEAssinatura, { inicial: tela({ modo: "real", rotulo: "Em dia", estado: estado({ fase: "EM_DIA" }) as any,
      assinatura: { situacao: "ATIVA", planoId: "pC", planoNome: "Completo", valorCentavos: 55760, formaPagamento: "PIX", testeAte: null, assinou: true,
        cupom: { codigo: "VINTE", resumo: "20% de desconto por 3 meses", valorCheioCentavos: 69700, descontoAte: "2027-04-09", precoGarantidoAte: null }, reajuste: null } }) }));
    expect(div.querySelector("[data-simulacao]")).toBeNull();
    expect(div.textContent).not.toContain("Simulação");
    expect(div.querySelector("[data-cupom-atual]")?.textContent).toBe("Cupom VINTE: 20% de desconto por 3 meses. Válido até 09/04/2027");
  });
});

describe("o painel do dono: cupons, resumo e empresas", () => {
  const CUPOM = { id: "k1", codigo: "FUNDADOR", diasTeste: 60, tipoDesconto: "PRECO_GARANTIDO", valorDesconto: null, meses: 12, planoId: null, planoNome: null,
    validoAte: null, limiteUsos: 10, usos: 3, primeiraContratacao: true, pausado: false };
  const linha = { empresaId: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", ativa: true, fase: "TESTE", rotulo: "Teste grátis", testeAte: "2099-01-18",
    planoNome: "Completo", valorCentavos: 69700, formaPagamento: null, proximoVencimento: null, diasAtraso: 0, planoId: "pC", assinou: false, cupom: "FUNDADOR",
    valorCheioCentavos: null, diasDeTeste: 5 };
  const painel = {
    modo: "real" as const, planos: [PE, PC], linhas: [linha], cupons: [CUPOM],
    resumo: { mrrCentavos: 69700, pagantes: 1, emTeste: 1, emAtraso: 0, somenteLeitura: 0, isentas: 0, testesAcabando: 1,
      receitaPorMes: ["2026-08", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01"].map((mes, i) => ({ mes, centavos: i === 5 ? 69700 : 0 })) },
  };

  it("o resumo e os cupons: novo cupom, pausar, excluir só sem uso", async () => {
    const { PainelAssinaturas } = await import("@/components/assinatura/painel-assinaturas");
    const div = await montar(createElement(PainelAssinaturas, { inicial: painel as any }));
    expect(div.querySelector("[data-testes-acabando]")?.textContent).toBe("1");
    expect(div.querySelector('[data-mes="2027-01"]')?.textContent).toBe(nb("jan/27R$ 697,00"));
    await clicar(div.querySelector('[data-aba="cupons"]'));
    const k = div.querySelector('[data-cupom="FUNDADOR"]')!;
    // Copiar link: um botão na linha (para mandar por WhatsApp), não escondido no menu
    const copiar = vi.fn(async (_t: string) => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText: copiar }, configurable: true });
    expect(k.querySelector("[data-copiar-link]")?.textContent).toBe("Copiar link");
    await clicar(k.querySelector("[data-copiar-link]"));
    expect(copiar).toHaveBeenCalledWith(`${window.location.origin}/configuracoes/assinatura?cupom=FUNDADOR`);
    expect(avisos.toast).toHaveBeenCalledWith("Link copiado.");
    expect(k.querySelector("[data-resumo-cupom]")?.textContent).toBe("60 dias de teste no total · preço garantido por 12 meses");
    expect(k.querySelector("[data-usos-cupom]")?.textContent).toBe("3 de 10 empresas");
    // Excluir: só sem uso
    await clicar(k.querySelector("[data-acao=menu]"));
    expect(document.querySelector('[data-item="excluir-cupom"]')?.hasAttribute("data-desabilitado")).toBe(true);
    respostas["PATCH /api/admin/assinaturas/cupons/k1"] = { status: 200, corpo: { cupom: { ...CUPOM, pausado: true } } };
    await clicar(document.querySelector('[data-item="pausar-cupom"]'));
    expect(chamadas.at(-1)).toMatchObject({ metodo: "PATCH", corpo: { pausado: true } });
    expect(div.querySelector('[data-cupom="FUNDADOR"] [data-situacao-cupom]')?.textContent).toBe("Pausado");

    await clicar(div.querySelector("[data-novo-cupom]"));
    const f = document.querySelector("[data-form-cupom]")!;
    await digitar(f.querySelector("[data-cupom-codigo]"), "bemvindo");
    await act(async () => {
      const s = f.querySelector("[data-cupom-tipo]") as HTMLSelectElement;
      s.value = "PERCENTUAL";
      s.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await digitar(f.querySelector("[data-cupom-valor]"), "20");
    await digitar(f.querySelector("[data-cupom-meses]"), "3");
    await digitar(f.querySelector("[data-cupom-limite]"), "50");
    // Vale até: o campo de data do Frivo (dd/mm/aaaa em qualquer idioma), não o do navegador
    // (o input nativo escondido só abre o calendário do aparelho; quem digita vê dd/mm/aaaa)
    expect(f.querySelector('input[type="date"]:not([tabindex="-1"])')).toBeNull();
    expect((f.querySelector("[data-cupom-validade] input[data-input-data]") as HTMLInputElement).placeholder).toBe("dd/mm/aaaa");
    await digitar(f.querySelector("[data-cupom-validade] input[data-input-data]"), "31122027");
    expect((f.querySelector("[data-cupom-validade] input[data-input-data]") as HTMLInputElement).value).toBe("31/12/2027");
    // Rodapé como no resto: Cancelar à esquerda, a ação à direita
    expect([...f.querySelector("[data-salvar-cupom]")!.parentElement!.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Cancelar", "Salvar"]);
    respostas["POST /api/admin/assinaturas/cupons"] = { status: 200, corpo: { cupom: { ...CUPOM, id: "k2", codigo: "BEMVINDO", diasTeste: null, tipoDesconto: "PERCENTUAL", valorDesconto: 20, meses: 3, limiteUsos: 50, usos: 0 } } };
    await clicar(f.querySelector("[data-salvar-cupom]"));
    expect(chamadas.at(-1)).toEqual({ url: "/api/admin/assinaturas/cupons", metodo: "POST", corpo: {
      codigo: "BEMVINDO", diasTeste: "", tipoDesconto: "PERCENTUAL", valorDesconto: "20", meses: "3", planoId: "", validoAte: "2027-12-31", limiteUsos: "50",
      primeiraContratacao: true, pausado: false,
    } });
    expect(div.querySelector('[data-cupom="BEMVINDO"] [data-resumo-cupom]')?.textContent).toBe("20% de desconto por 3 meses");
    await clicar(div.querySelector('[data-cupom="BEMVINDO"] [data-acao=menu]'));
    respostas["DELETE /api/admin/assinaturas/cupons/k2"] = { status: 200, corpo: { ok: true } };
    await clicar(document.querySelector('[data-item="excluir-cupom"]'));
    expect(chamadas.at(-1)).toMatchObject({ url: "/api/admin/assinaturas/cupons/k2", metodo: "DELETE" });
    expect(div.querySelector('[data-cupom="BEMVINDO"]')).toBeNull();
  });

  it("empresa: prorrogar o teste (o novo fim antes de confirmar) e o histórico", async () => {
    const { PainelAssinaturas } = await import("@/components/assinatura/painel-assinaturas");
    const div = await montar(createElement(PainelAssinaturas, { inicial: painel as any }));
    expect(div.querySelector('[data-linha-empresa="e1"] [data-cupom-empresa]')?.textContent).toBe("FUNDADOR");
    await clicar(div.querySelector('[data-linha-empresa="e1"] [data-acao=menu]'));
    // Com cupom em uso, o item aparece desabilitado e diz por quê (um cupom por empresa)
    const item = document.querySelector('[data-item="aplicar-cupom"]')!;
    expect(item.hasAttribute("data-desabilitado")).toBe(true);
    expect(item.getAttribute("title")).toBe("Já usa o cupom FUNDADOR. Vale um cupom por empresa.");
    await clicar(document.querySelector('[data-item="prorrogar"]'));
    await digitar(document.querySelector("[data-prorrogar-dias]"), "10");
    expect([...document.querySelector("[data-confirmar-janela]")!.parentElement!.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Cancelar", "Confirmar"]);
    expect(document.querySelector("[data-novo-fim]")?.textContent).toBe("Hoje o teste vai até 18/01/2099. Passa a ir até 28/01/2099.");
    respostas["PATCH /api/admin/assinaturas/e1"] = { status: 200, corpo: { ...painel, linhas: [{ ...linha, testeAte: "2099-01-28" }] } };
    await clicar(document.querySelector("[data-confirmar-janela]"));
    expect(chamadas.at(-1)).toEqual({ url: "/api/admin/assinaturas/e1", metodo: "PATCH", corpo: { acao: "prorrogar", dias: 10 } });
    expect(div.querySelector('[data-linha-empresa="e1"]')?.textContent).toContain("até 28/01/2099");
    expect(document.querySelector("[data-janela-empresa]")).toBeNull();

    respostas["GET /api/admin/assinaturas/e1/historico"] = { status: 200, corpo: { eventos: [
      { id: "h1", tipo: "PRORROGACAO", descricao: "Teste prorrogado em 10 dias: até 28/01/2099.", autorNome: "Edione", criadoEm: "2027-01-10T15:00:00.000Z" },
    ] } };
    await clicar(div.querySelector('[data-linha-empresa="e1"] [data-acao=menu]'));
    await clicar(document.querySelector('[data-item="historico"]'));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(document.querySelector('[data-evento="PRORROGACAO"]')?.textContent).toContain("Teste prorrogado em 10 dias: até 28/01/2099.");
    expect(document.querySelector('[data-evento="PRORROGACAO"]')?.textContent).toContain("Edione");
  });

  it("o teste que acabou sem assinar: o dia em que acabou, e nunca 'dias de atraso' (não há fatura)", async () => {
    const { PainelAssinaturas } = await import("@/components/assinatura/painel-assinaturas");
    const acabou = { ...linha, empresaId: "ta", nome: "Não assinou", cupom: null, fase: "LEITURA", rotulo: "Somente leitura", testeAte: "2027-01-31", testeAcabou: true, diasAtraso: 31 };
    const div = await montar(createElement(PainelAssinaturas, { inicial: { ...painel, linhas: [acabou] } as any }));
    const t = div.querySelector('[data-linha-empresa="ta"]')?.textContent;
    expect(t).toContain("teste acabou em 31/01/2027");
    expect(t).not.toContain("atraso");
  });

  it("Aplicar cupom no menu da empresa: no teste e assinada, sim; sem assinatura ou já com cupom, desabilitado com o motivo", async () => {
    const { PainelAssinaturas } = await import("@/components/assinatura/painel-assinaturas");
    const casos = [
      { ...linha, empresaId: "t1", nome: "Em teste", cupom: null },
      { ...linha, empresaId: "t2", nome: "Assinada", cupom: null, fase: "EM_DIA", rotulo: "Em dia", testeAte: null, assinou: true, formaPagamento: "PIX" },
      { ...linha, empresaId: "t3", nome: "Em carência", cupom: null, fase: "CARENCIA", rotulo: "Em carência", testeAte: null, assinou: true, diasAtraso: 3 },
      { ...linha, empresaId: "t4", nome: "Sem assinatura", cupom: null, fase: "SEM_ASSINATURA", rotulo: "Sem assinatura", planoNome: null, planoId: null, valorCentavos: null, testeAte: null },
      { ...linha, empresaId: "t5", nome: "Isenta", cupom: null, fase: "ISENTA", rotulo: "Isenta", testeAte: null },
    ];
    const div = await montar(createElement(PainelAssinaturas, { inicial: { ...painel, linhas: casos } as any }));
    const itemDe = async (id: string) => {
      await clicar(div.querySelector(`[data-linha-empresa="${id}"] [data-acao=menu]`));
      const el = document.querySelector('[data-item="aplicar-cupom"]');
      const r = el ? (el.hasAttribute("data-desabilitado") ? `desabilitado: ${el.getAttribute("title")}` : "sim") : "não aparece";
      await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
      return r;
    };
    expect(await itemDe("t1")).toBe("sim");
    expect(await itemDe("t2")).toBe("sim");
    expect(await itemDe("t3")).toBe("sim");
    expect(await itemDe("t4")).toBe("desabilitado: Uso livre: ligue a cobrança ou dê o teste grátis antes.");
    expect(await itemDe("t5")).toBe("não aparece");
    // No teste, aplicar manda o código para a empresa certa
    await clicar(div.querySelector('[data-linha-empresa="t1"] [data-acao=menu]'));
    await clicar(document.querySelector('[data-item="aplicar-cupom"]'));
    await digitar(document.querySelector("[data-aplicar-cupom-codigo]"), "fundador");
    respostas["PATCH /api/admin/assinaturas/t1"] = { status: 200, corpo: painel };
    await clicar(document.querySelector("[data-confirmar-janela]"));
    expect(chamadas.at(-1)).toEqual({ url: "/api/admin/assinaturas/t1", metodo: "PATCH", corpo: { acao: "aplicar-cupom", cupom: "FUNDADOR" } });
  });

  it("reajuste: garantia perto do fim em destaque, reajustar com data do Frivo, cancelar; sem assinar, desabilitado", async () => {
    const { PainelAssinaturas } = await import("@/components/assinatura/painel-assinaturas");
    const { somarDias } = await import("@/lib/assinatura/cupons");
    // O dia de Brasília, como na tela: das 21h à meia-noite, o da máquina (UTC) já é o seguinte
    const { chaveHojeBR } = await import("@/lib/fuso");
    const hoje = chaveHojeBR();
    const br = (iso: string) => iso.split("-").reverse().join("/");
    const garantia = somarDias(hoje, 20);
    const casos = [
      { ...linha, empresaId: "g1", nome: "Garantia acabando", fase: "EM_DIA", rotulo: "Em dia", testeAte: null, assinou: true, formaPagamento: "PIX", precoGarantidoAte: garantia, reajuste: null },
      { ...linha, empresaId: "g2", nome: "Com reajuste", cupom: null, fase: "EM_DIA", rotulo: "Em dia", testeAte: null, assinou: true, formaPagamento: "PIX", precoGarantidoAte: null,
        reajuste: { data: somarDias(hoje, 40), valorCentavos: 79700 } },
      { ...linha, empresaId: "g3", nome: "No teste", precoGarantidoAte: null, reajuste: null },
    ];
    const div = await montar(createElement(PainelAssinaturas, { inicial: { ...painel, linhas: casos, resumo: { ...painel.resumo, garantiasAcabando: 1 } } as any }));
    expect(div.querySelector("[data-garantias-acabando]")?.textContent).toBe("1");
    const g = div.querySelector(`[data-linha-empresa="g1"] [data-garantia-empresa]`)!;
    expect(g.textContent).toBe(`Preço garantido até ${br(garantia)}`);
    expect(g.className).toContain("text-atencao-texto");
    expect(div.querySelector(`[data-linha-empresa="g2"] [data-reajuste-empresa]`)?.textContent).toBe(nb(`Reajuste: R$ 797,00 a partir de ${br(somarDias(hoje, 40))}`));

    // Sem assinar: desabilitado com o motivo
    await clicar(div.querySelector('[data-linha-empresa="g3"] [data-acao=menu]'));
    expect(document.querySelector('[data-item="reajustar"]')?.getAttribute("title")).toBe("Ainda não assinou: o valor sai do plano na hora de assinar.");
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });

    // Reajustar: a data já vem na primeira aceita (hoje + 30, depois da garantia), no campo dd/mm/aaaa
    await clicar(div.querySelector('[data-linha-empresa="g1"] [data-acao=menu]'));
    await clicar(document.querySelector('[data-item="reajustar"]'));
    expect(document.querySelector("[data-preco-atual]")?.textContent).toBe(nb(`Hoje: R$ 697,00 por mês. Preço garantido até ${br(garantia)}.`));
    const campoData = document.querySelector("[data-reajuste-data] input[data-input-data]") as HTMLInputElement;
    expect(campoData.value).toBe(br(somarDias(hoje, 30)));
    expect((document.querySelector("[data-confirmar-janela]") as HTMLButtonElement).disabled).toBe(true);
    await digitar(document.querySelector("[data-reajuste-valor]"), "797,00");
    respostas["PATCH /api/admin/assinaturas/g1 reajustar"] = { status: 200, corpo: painel };
    const rodape = [...document.querySelectorAll('[data-janela-empresa="reajustar"] .justify-end button')].map((b) => b.textContent);
    expect(rodape).toEqual(["Cancelar", "Confirmar"]);
    await clicar(document.querySelector("[data-confirmar-janela]"));
    expect(chamadas.at(-1)).toEqual({ url: "/api/admin/assinaturas/g1", metodo: "PATCH", corpo: { acao: "reajustar", valor: "797,00", data: somarDias(hoje, 30) } });
    expect(avisos.toast).toHaveBeenCalledWith("Reajuste marcado.");
  });

  it("Ligar cobrança: só para quem usa livre (sem assinatura), com confirmação", async () => {
    const { PainelAssinaturas } = await import("@/components/assinatura/painel-assinaturas");
    const livre = { ...linha, empresaId: "u1", nome: "Já usa", cupom: null, fase: "SEM_ASSINATURA", rotulo: "Uso livre", planoNome: null, planoId: null, valorCentavos: null, testeAte: null };
    const emTeste = { ...linha, empresaId: "u2", nome: "Em teste" };
    const div = await montar(createElement(PainelAssinaturas, { inicial: { ...painel, linhas: [livre, emTeste] } as any }));
    expect(div.querySelector('[data-linha-empresa="u1"]')?.textContent).toContain("Uso livre");
    await clicar(div.querySelector('[data-linha-empresa="u2"] [data-acao=menu]'));
    expect(document.querySelector('[data-item="ligar-cobranca"]')).toBeNull();
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    await clicar(div.querySelector('[data-linha-empresa="u1"] [data-acao=menu]'));
    respostas["PATCH /api/admin/assinaturas/u1 ligar-cobranca"] = { status: 200, corpo: painel };
    await clicar(document.querySelector('[data-item="ligar-cobranca"]'));
    expect(avisos.confirmar.mock.calls.at(-1)![0]).toMatchObject({ titulo: "Ligar a cobrança de Já usa?", confirmarTexto: "Ligar cobrança" });
    expect(chamadas.at(-1)).toEqual({ url: "/api/admin/assinaturas/u1", metodo: "PATCH", corpo: { acao: "ligar-cobranca" } });
  });

  it("o menu só oferece o que dá para fazer: cancelada sem prorrogar e com novo teste; sem assinar, nada a cancelar", async () => {
    const { PainelAssinaturas } = await import("@/components/assinatura/painel-assinaturas");
    const base = { ...linha, cupom: null, planoNome: "Completo", cancelada: false, acessoAte: null };
    const linhas = [
      { ...base, empresaId: "m1", fase: "LEITURA", rotulo: "Cancelada", cancelada: true, testeAte: "2027-01-18", acessoAte: "2027-01-18" },
      { ...base, empresaId: "m2", fase: "LEITURA", rotulo: "Somente leitura", testeAte: "2027-01-18" },
      { ...base, empresaId: "m3", fase: "EM_DIA", rotulo: "Em dia", testeAte: null, planoNome: null, planoId: null },
      { ...base, empresaId: "m4", fase: "EM_DIA", rotulo: "Em dia", testeAte: null, assinou: true, formaPagamento: "PIX", descontoAte: "2099-10-03", precoGarantidoAte: null, reajuste: null },
    ];
    const div = await montar(createElement(PainelAssinaturas, { inicial: { ...painel, linhas } as any }));
    const menu = async (id: string) => {
      await clicar(div.querySelector(`[data-linha-empresa="${id}"] [data-acao=menu]`));
      const itens = Object.fromEntries([...document.querySelectorAll("[data-item]")].map((i) => [i.getAttribute("data-item"), !i.hasAttribute("data-desabilitado")]));
      return itens;
    };
    const fechar = async () => act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    const m1 = await menu("m1");
    expect([m1.prorrogar, m1["dar-teste"], m1["cancelar-assinatura"]]).toEqual([undefined, true, undefined]);
    await fechar();
    const m2 = await menu("m2");
    expect([m2.prorrogar, m2["dar-teste"]]).toEqual([true, undefined]);
    await fechar();
    const m3 = await menu("m3");
    expect([m3["cancelar-assinatura"], m3.isentar]).toEqual([false, true]);
    await fechar();
    // O reajuste já abre na 1ª data que vale: depois do desconto do cupom
    await menu("m4");
    await clicar(document.querySelector('[data-item="reajustar"]'));
    expect(document.querySelector('[data-janela-empresa="reajustar"]')?.textContent).toContain("De 03/10/2099 em diante.");
  });

  it("cancelar o reajuste marcado pede confirmação", async () => {
    const { PainelAssinaturas } = await import("@/components/assinatura/painel-assinaturas");
    const l = { ...linha, empresaId: "g2", nome: "Com reajuste", cupom: null, fase: "EM_DIA", rotulo: "Em dia", testeAte: null, assinou: true, formaPagamento: "PIX",
      precoGarantidoAte: null, reajuste: { data: "2099-05-01", valorCentavos: 79700 } };
    const div = await montar(createElement(PainelAssinaturas, { inicial: { ...painel, linhas: [l] } as any }));
    await clicar(div.querySelector('[data-linha-empresa="g2"] [data-acao=menu]'));
    expect(document.querySelector('[data-item="reajustar"]')).toBeNull();
    respostas["PATCH /api/admin/assinaturas/g2 cancelar-reajuste"] = { status: 200, corpo: painel };
    await clicar(document.querySelector('[data-item="cancelar-reajuste"]'));
    expect(avisos.confirmar.mock.calls.at(-1)![0]).toMatchObject({ titulo: "Cancelar o reajuste de Com reajuste?", confirmarTexto: "Cancelar reajuste", cancelarTexto: "Voltar" });
    expect(chamadas.at(-1)).toEqual({ url: "/api/admin/assinaturas/g2", metodo: "PATCH", corpo: { acao: "cancelar-reajuste" } });
  });

  it("Cancelar assinatura: com confirmação; a cancelada mostra até quando usa, sem atraso e sem a ação de novo", async () => {
    const { PainelAssinaturas } = await import("@/components/assinatura/painel-assinaturas");
    const ativa = { ...linha, empresaId: "c1", nome: "Pagante", cupom: null, fase: "EM_DIA", rotulo: "Em dia", testeAte: null, assinou: true, formaPagamento: "PIX", cancelada: false, acessoAte: null };
    const cancelada = { ...linha, empresaId: "c2", nome: "Saiu", cupom: null, fase: "EM_DIA", rotulo: "Cancelada", testeAte: null, assinou: false, formaPagamento: "PIX", cancelada: true, acessoAte: "2099-03-31" };
    const lida = { ...cancelada, empresaId: "c3", nome: "Saiu antes", fase: "LEITURA", diasAtraso: 12, acessoAte: "2099-01-31" };
    const div = await montar(createElement(PainelAssinaturas, { inicial: { ...painel, linhas: [ativa, cancelada, lida] } as any }));
    expect(div.querySelector('[data-linha-empresa="c2"]')?.textContent).toContain("Cancelada");
    expect(div.querySelector('[data-linha-empresa="c2"]')?.textContent).toContain("uso até 31/03/2099");
    expect(div.querySelector('[data-linha-empresa="c3"]')?.textContent).toContain("somente leitura");
    expect(div.querySelector('[data-linha-empresa="c3"]')?.textContent).not.toContain("dias de atraso");
    await clicar(div.querySelector('[data-linha-empresa="c2"] [data-acao=menu]'));
    expect(document.querySelector('[data-item="cancelar-assinatura"]')).toBeNull();
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    await clicar(div.querySelector('[data-linha-empresa="c1"] [data-acao=menu]'));
    respostas["PATCH /api/admin/assinaturas/c1 cancelar"] = { status: 200, corpo: painel };
    await clicar(document.querySelector('[data-item="cancelar-assinatura"]'));
    // "Voltar" e "Cancelar assinatura" em vermelho (não dois "Cancelar")
    expect(avisos.confirmar.mock.calls.at(-1)![0]).toMatchObject({ titulo: "Cancelar a assinatura de Pagante?", confirmarTexto: "Cancelar assinatura", cancelarTexto: "Voltar", perigo: true });
    expect(chamadas.at(-1)).toEqual({ url: "/api/admin/assinaturas/c1", metodo: "PATCH", corpo: { acao: "cancelar" } });
  });

  it("cancelada pela empresa: aviso no resumo e, na linha, quando e o motivo", async () => {
    const { PainelAssinaturas } = await import("@/components/assinatura/painel-assinaturas");
    const saiu = { ...linha, empresaId: "k1", nome: "Saiu", cupom: null, fase: "EM_DIA", rotulo: "Cancelada", testeAte: null, assinou: false, formaPagamento: "PIX",
      cancelada: true, acessoAte: "2099-03-31", cancelamento: { por: "EMPRESA", em: "2099-03-10", motivo: "Preço alto" } };
    const pelo = { ...saiu, empresaId: "k2", nome: "Pelo dono", cancelamento: { por: "FRIVO", em: "2099-03-11", motivo: null } };
    const div = await montar(createElement(PainelAssinaturas, { inicial: { ...painel, resumo: { ...painel.resumo, cancelamentosDaEmpresa: 1 }, linhas: [saiu, pelo] } as any }));
    expect(div.querySelector("[data-aviso-cancelamentos]")?.textContent).toBe("1 empresa cancelou pela própria tela nos últimos 30 dias.");
    expect(div.querySelector('[data-linha-empresa="k1"] [data-cancelada-pela-empresa]')?.textContent).toBe("pela empresa em 10/03/2099. Motivo: Preço alto");
    expect(div.querySelector('[data-linha-empresa="k2"] [data-cancelada-pela-empresa]')).toBeNull();
  });

  it("estorno e contestação: aviso no resumo e o selo na linha da empresa, sem mudar a situação", async () => {
    const { PainelAssinaturas } = await import("@/components/assinatura/painel-assinaturas");
    const est = { ...linha, empresaId: "x1", nome: "Estornou", cupom: null, fase: "EM_DIA", rotulo: "Em dia", testeAte: null, assinou: true, formaPagamento: "CARTAO",
      estorno: { tipo: "ESTORNO", data: "2099-03-01", valorCentavos: 69700 } };
    const cont = { ...est, empresaId: "x2", nome: "Contestou", estorno: { tipo: "CONTESTACAO", data: "2099-04-01", valorCentavos: 69700 } };
    const sem = { ...est, empresaId: "x3", nome: "Normal", estorno: null };
    const div = await montar(createElement(PainelAssinaturas, { inicial: { ...painel, resumo: { ...painel.resumo, estornos: 2 }, linhas: [est, cont, sem] } as any }));
    expect(div.querySelector("[data-aviso-estornos]")?.textContent).toBe("2 empresas com estorno ou contestação nos últimos 90 dias. O acesso não trava.");
    expect(div.querySelector('[data-linha-empresa="x1"] [data-estorno-empresa]')?.textContent).toContain("Estorno");
    expect(div.querySelector('[data-linha-empresa="x1"]')?.textContent).toContain("01/03/2099");
    expect(div.querySelector('[data-linha-empresa="x2"] [data-estorno-empresa]')?.textContent).toContain("Contestação");
    expect(div.querySelector('[data-linha-empresa="x3"] [data-estorno-empresa]')).toBeNull();
    expect(div.querySelector('[data-linha-empresa="x2"]')?.textContent).toContain("Em dia");
  });
});
