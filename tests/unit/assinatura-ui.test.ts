// @vitest-environment happy-dom
/**
 * Assinatura do Frivo, as telas num DOM de verdade (API simulada):
 *  - Plano e faturamento: sem assinatura, "Começar teste grátis" (confirma) e "Assinar" escolhendo Cartão, Pix ou
 *    boleto (o POST leva o plano e a forma; nada de dado de cartão na tela); a fatura em aberto com "Pagar" para o
 *    link do Asaas; em atraso, a frase da carência; plano sem valor não é contratável; desligada não oferece nada;
 *    a recusa da API aparece e a tela não muda;
 *  - a faixa do topo: o administrador recebe o link; os outros, "Fale com o administrador";
 *  - o painel do dono: salvar o plano (PUT com nome, valor e dias) e mostrar os erros de cada campo.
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
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async () => true) }));
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<object>()), toast: avisos.toast, confirmar: avisos.confirmar }));

let root: Root | undefined;
let resposta: { status: number; corpo: unknown };
let chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeAll(async () => {
  await Promise.all([import("@/components/assinatura/plano-e-assinatura"), import("@/components/assinatura/aviso-assinatura"), import("@/components/assinatura/painel-assinaturas")]);
}, 120_000);
beforeEach(() => {
  chamadas = [];
  avisos.toast.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    chamadas.push({ url: String(url), metodo: String(init.method ?? "GET"), corpo: init.body ? JSON.parse(String(init.body)) : undefined });
    return new Response(JSON.stringify(resposta.corpo), { status: resposta.status });
  }));
});
afterEach(() => { act(() => root?.unmount()); root = undefined; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

async function montar(el: any) {
  const div = document.createElement("div");
  document.body.appendChild(div);
  root = createRoot(div);
  await act(async () => { root!.render(el); });
  return div;
}
async function clicar(el: Element | null) {
  expect(el).not.toBeNull();
  await act(async () => { (el as HTMLElement).click(); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

const EXTRA = { descricao: null, limiteTecnicos: null, limiteUsuariosEscritorio: null, frivoIa: false, licitacoes: false, limiteIaTeste: null };
const P1 = { ...EXTRA, id: "p1", ordem: 1, nome: "Essencial", valorCentavos: 14990, diasTeste: 14, ativo: true, descricao: "Operacional e financeiro.", limiteTecnicos: 5, limiteUsuariosEscritorio: 3 };
const P2 = { ...EXTRA, id: "p2", ordem: 2, nome: "Completo", valorCentavos: null, diasTeste: 0, ativo: true, limiteTecnicos: 15, frivoIa: true, licitacoes: true };
const VAGAS = { tecnicos: { usados: 2, limite: 5 }, usuarios: { usados: 3, limite: 3 } };
const estado = (o: object = {}) => ({ fase: "SEM_ASSINATURA", pendenteDesde: null, diasAtraso: 0, diasDeTeste: 0, diasAteLeitura: 0, ...o });
const tela = (o: Partial<TelaAssinatura> = {}): TelaAssinatura => ({
  modo: "simulado", estado: estado() as any, rotulo: "Sem assinatura", assinatura: null, planos: [P1, P2], cobrancas: [], vagas: VAGAS, iaNoTeste: null, ...o,
});

describe("Plano e faturamento", () => {
  it("sem assinatura: teste grátis (confirma) e Assinar com a forma escolhida; nenhum campo de cartão", async () => {
    const { PlanoEAssinatura } = await import("@/components/assinatura/plano-e-assinatura");
    const div = await montar(createElement(PlanoEAssinatura, { inicial: tela() }));
    expect(div.querySelector("[data-simulacao]")?.textContent).toBe("Simulação");
    expect(div.querySelector("[data-frase-situacao]")?.textContent).toBe("Escolha um plano para começar o teste grátis ou assinar.");
    // Plano sem valor: aparece "A definir" e não tem botão
    const p2 = div.querySelector('[data-plano="2"]')!;
    expect(p2.querySelector("[data-valor-plano]")?.textContent).toBe("A definir");
    expect(p2.querySelectorAll("button")).toHaveLength(0);

    resposta = { status: 200, corpo: tela({ rotulo: "Teste grátis", estado: estado({ fase: "TESTE", diasDeTeste: 14 }) as any,
      assinatura: { situacao: "TESTE", planoId: "p1", planoNome: "Essencial", valorCentavos: null, formaPagamento: null, testeAte: "2027-01-18", assinou: false, cupom: null, reajuste: null } }) };
    await clicar(div.querySelector('[data-plano="1"] [data-comecar-teste]'));
    expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ titulo: "Começar o teste grátis do plano Essencial?" }));
    expect(chamadas).toEqual([{ url: "/api/assinatura", metodo: "POST", corpo: { acao: "teste", planoId: "p1" } }]);
    expect(div.querySelector("[data-frase-situacao]")?.textContent).toBe("Teste grátis até 18/01/2027.");
    expect(div.querySelector("[data-comecar-teste]")).toBeNull();

    await clicar(div.querySelector('[data-plano="1"] [data-assinar]'));
    expect(div.querySelectorAll("[data-forma]")).toHaveLength(3);
    expect(div.querySelector("[data-escolher-forma]")?.textContent).toContain("O Frivo não recebe os dados do cartão.");
    expect(div.querySelectorAll('input:not([type="radio"])')).toHaveLength(0);
    await clicar(div.querySelector('[data-forma="BOLETO"]'));
    resposta = { status: 200, corpo: tela({ rotulo: "Teste grátis", estado: estado({ fase: "TESTE" }) as any,
      assinatura: { situacao: "ATIVA", planoId: "p1", planoNome: "Essencial", valorCentavos: 14990, formaPagamento: "BOLETO", testeAte: "2027-01-18", assinou: true, cupom: null, reajuste: null },
      cobrancas: [{ id: "c1", valorCentavos: 14990, vencimento: "2027-01-18", situacao: "PENDENTE", forma: "BOLETO", link: "https://sandbox.asaas.com/i/1", pagaEm: null }] }) };
    await clicar(div.querySelector("[data-confirmar-assinatura]"));
    expect(chamadas[1]).toEqual({ url: "/api/assinatura", metodo: "POST", corpo: { acao: "assinar", planoId: "p1", forma: "BOLETO" } });
    expect(div.querySelector("[data-plano-atual]")?.textContent?.replace(/\u00a0/g, " ")).toBe("Essencial · R$ 149,90 por mês · Boleto");
    const pagar = div.querySelector("[data-pagar-agora]") as HTMLAnchorElement;
    expect(pagar.textContent?.replace(/\u00a0/g, " ")).toContain("Pagar R$ 149,90");
    expect(pagar.getAttribute("href")).toBe("https://sandbox.asaas.com/i/1");
    expect(pagar.getAttribute("rel")).toBe("noopener noreferrer");
    expect(div.querySelector("[data-link-fatura]")?.textContent).toContain("Pagar");
    expect(div.querySelector("[data-trocar-forma]")).not.toBeNull();
  });

  it("o cartão do plano diz o que inclui; a situação mostra as vagas e, no limite, oferece mudar de plano", async () => {
    const { PlanoEAssinatura } = await import("@/components/assinatura/plano-e-assinatura");
    const p1 = (await montar(createElement(PlanoEAssinatura, { inicial: tela() }))).querySelector('[data-plano="1"] [data-inclui]')!;
    expect(p1.textContent).toContain("Operacional e financeiro.");
    expect([...p1.querySelectorAll("li")].map((l) => l.textContent)).toEqual(["Até 5 técnicos", "Até 3 usuários de escritório"]);
    const div = await montar(createElement(PlanoEAssinatura, { inicial: tela() }));
    expect([...div.querySelectorAll('[data-plano="2"] [data-inclui] li')].map((l) => l.textContent))
      .toEqual(["Até 15 técnicos", "Usuários de escritório ilimitados", "Frivo IA", "Licitações"]);
    // Sem assinatura, não há uso a mostrar
    expect(div.querySelector("[data-uso-plano]")).toBeNull();

    const emTeste = await montar(createElement(PlanoEAssinatura, { inicial: tela({
      rotulo: "Teste grátis", estado: estado({ fase: "TESTE", diasDeTeste: 10 }) as any, iaNoTeste: { usados: 12, limite: 50 },
      assinatura: { situacao: "TESTE", planoId: "p1", planoNome: "Essencial", valorCentavos: 14990, formaPagamento: null, testeAte: "2027-01-24", assinou: false, cupom: null, reajuste: null },
    }) }));
    expect(emTeste.querySelector('[data-vaga="tecnicos"]')?.textContent).toBe("Técnicos:2 de 5");
    expect(emTeste.querySelector('[data-vaga="usuarios"]')?.textContent).toBe("Usuários de escritório:3 de 3");
    expect(emTeste.querySelector('[data-vaga="ia"]')?.textContent).toBe("Frivo IA no teste:12 de 50");
    expect(emTeste.querySelector("[data-no-limite]")?.textContent).toContain("Quem já está cadastrado continua");
  });

  it("em atraso: a frase da carência; somente leitura diz que nada foi apagado", async () => {
    const { PlanoEAssinatura } = await import("@/components/assinatura/plano-e-assinatura");
    const div = await montar(createElement(PlanoEAssinatura, { inicial: tela({ rotulo: "Em atraso", estado: estado({ fase: "CARENCIA", pendenteDesde: "2027-01-05", diasAtraso: 3 }) as any }) }));
    expect(div.querySelector("[data-frase-situacao]")?.textContent).toBe("Fatura em atraso desde 05/01/2027. Pague para não ficar em somente leitura.");
    act(() => root!.unmount());
    const div2 = await montar(createElement(PlanoEAssinatura, { inicial: tela({ rotulo: "Somente leitura", estado: estado({ fase: "LEITURA" }) as any }) }));
    expect(div2.querySelector("[data-frase-situacao]")?.textContent).toMatch(/Nenhum dado foi apagado\.$/);
  });

  it("cancelar pela tela: o botão fica à vista; a janela diz até quando usa, o motivo é opcional, Voltar não cancela", async () => {
    const { PlanoEAssinatura } = await import("@/components/assinatura/plano-e-assinatura");
    const ativa = { situacao: "ATIVA", planoId: "p1", planoNome: "Essencial", valorCentavos: 14990, formaPagamento: "PIX" as const, testeAte: null, assinou: true, cupom: null, reajuste: null,
      cancelar: { ate: "2027-02-28", noTeste: false, perdeCupom: null, garantia: false } };
    const div = await montar(createElement(PlanoEAssinatura, { inicial: tela({ rotulo: "Em dia", estado: estado({ fase: "EM_DIA" }) as any, assinatura: ativa }) }));
    expect(div.querySelector("[data-abrir-cancelar]")?.textContent?.trim()).toBe("Cancelar assinatura");
    await clicar(div.querySelector("[data-abrir-cancelar]"));
    const janela = () => document.querySelector("[data-janela-cancelar]");
    expect(janela()?.querySelector("[data-cancelar-ate]")?.textContent).toBe("A cobrança para. Uso normal até 28/02/2027; depois, somente leitura.");
    expect(janela()?.textContent).toContain("Nada é apagado. É possível assinar de novo a qualquer hora.");
    expect(janela()?.querySelector("[data-cancelar-cupom]")).toBeNull();
    // Voltar: nada é pedido
    await clicar([...janela()!.querySelectorAll("button")].find((b) => b.textContent === "Voltar")!);
    expect(janela()).toBeNull();
    expect(chamadas).toHaveLength(0);
    // Com o motivo
    await clicar(div.querySelector("[data-abrir-cancelar]"));
    const area = janela()!.querySelector("[data-motivo-cancelar]") as HTMLTextAreaElement;
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => { set.call(area, "Vamos parar por uns meses"); area.dispatchEvent(new Event("input", { bubbles: true })); });
    resposta = { status: 200, corpo: tela({ rotulo: "Cancelada", estado: estado({ fase: "EM_DIA" }) as any,
      assinatura: { ...ativa, situacao: "CANCELADA", assinou: false, acessoAte: "2027-02-28", cancelar: null } }) };
    await clicar(janela()!.querySelector("[data-confirmar-cancelar]"));
    expect(chamadas).toEqual([{ url: "/api/assinatura", metodo: "POST", corpo: { acao: "cancelar", motivo: "Vamos parar por uns meses" } }]);
    expect(avisos.toast).toHaveBeenCalledWith("Assinatura cancelada.");
    expect(div.querySelector("[data-frase-situacao]")?.textContent).toBe("Assinatura cancelada. Uso normal até 28/02/2027; depois, somente leitura.");
    expect(div.querySelector("[data-abrir-cancelar]")).toBeNull();
  });

  it("cancelar no teste com o FUNDADOR: nada é cobrado e o aviso de que o preço garantido se perde; sem motivo, só a ação", async () => {
    const { PlanoEAssinatura } = await import("@/components/assinatura/plano-e-assinatura");
    const div = await montar(createElement(PlanoEAssinatura, { inicial: tela({ rotulo: "Teste grátis", estado: estado({ fase: "TESTE", diasDeTeste: 20 }) as any,
      assinatura: { situacao: "TESTE", planoId: "p1", planoNome: "Essencial", valorCentavos: 14990, formaPagamento: null, testeAte: "2027-03-01", assinou: false,
        cupom: { codigo: "FUNDADOR", resumo: "60 dias de teste no total · preço garantido por 12 meses", valorCheioCentavos: null, descontoAte: null, precoGarantidoAte: null }, reajuste: null,
        cancelar: { ate: "2027-03-01", noTeste: true, perdeCupom: "FUNDADOR", garantia: true } } }) }));
    await clicar(div.querySelector("[data-abrir-cancelar]"));
    const j = document.querySelector("[data-janela-cancelar]")!;
    expect(j.querySelector("[data-cancelar-ate]")?.textContent).toBe("No teste grátis nada é cobrado. Uso normal até 01/03/2027; depois, somente leitura.");
    expect(j.querySelector("[data-cancelar-cupom]")?.textContent).toBe("O cupom FUNDADOR perde o preço garantido. Ao assinar de novo, vale o preço do dia.");
    expect((j.querySelector("[data-confirmar-cancelar]") as HTMLButtonElement).className).toContain("btn-danger");
    resposta = { status: 200, corpo: tela() };
    await clicar(j.querySelector("[data-confirmar-cancelar]"));
    expect(chamadas).toEqual([{ url: "/api/assinatura", metodo: "POST", corpo: { acao: "cancelar" } }]);
  });

  it("cancelada e ainda com acesso: Reativar assinatura confirma o valor e o vencimento; sem mês pago, a janela de cancelar avisa", async () => {
    const { PlanoEAssinatura } = await import("@/components/assinatura/plano-e-assinatura");
    const cancelada = { situacao: "CANCELADA", planoId: "p1", planoNome: "Essencial", valorCentavos: 14990, formaPagamento: "PIX" as const, testeAte: null, assinou: false, cupom: null, reajuste: null,
      acessoAte: "2027-02-28", cancelar: null, reativar: { valorCentavos: 14990, vencimento: "2027-03-01" } };
    const div = await montar(createElement(PlanoEAssinatura, { inicial: tela({ rotulo: "Cancelada", estado: estado({ fase: "EM_DIA" }) as any, assinatura: cancelada }) }));
    // Voltar: nada é pedido
    avisos.confirmar.mockResolvedValueOnce(false);
    await clicar(div.querySelector("[data-reativar]"));
    expect(chamadas).toHaveLength(0);
    const pedido = (avisos.confirmar.mock.calls.at(-1) as any)[0];
    expect(pedido).toMatchObject({ titulo: "Reativar a assinatura?", confirmarTexto: "Reativar assinatura", cancelarTexto: "Voltar" });
    expect(pedido.mensagem.replace(/\u00a0/g, " ")).toBe("Plano Essencial: R$ 149,90 por mês, Pix. A próxima fatura vence em 01/03/2027.");
    resposta = { status: 200, corpo: tela({ rotulo: "Em dia", estado: estado({ fase: "EM_DIA" }) as any,
      assinatura: { ...cancelada, situacao: "ATIVA", assinou: true, acessoAte: null, reativar: null, cancelar: { ate: "2026-01-01", semMesPago: true, noTeste: false, perdeCupom: null, garantia: false } } }) };
    await clicar(div.querySelector("[data-reativar]"));
    expect(chamadas).toEqual([{ url: "/api/assinatura", metodo: "POST", corpo: { acao: "reativar" } }]);
    expect(avisos.toast).toHaveBeenCalledWith("Assinatura reativada.");
    expect(div.querySelector("[data-reativar]")).toBeNull();
    await clicar(div.querySelector("[data-abrir-cancelar]"));
    expect(document.querySelector("[data-cancelar-ate]")?.textContent).toBe("A cobrança para. Sem mês pago em vigor, o sistema fica somente leitura a partir de hoje.");
  });

  it("a recusa da API aparece e a tela não muda; desligada não oferece nada; isenta não mostra planos", async () => {
    const { PlanoEAssinatura } = await import("@/components/assinatura/plano-e-assinatura");
    const div = await montar(createElement(PlanoEAssinatura, { inicial: tela() }));
    resposta = { status: 409, corpo: { erro: "A empresa já tem assinatura." } };
    await clicar(div.querySelector("[data-comecar-teste]"));
    expect(avisos.toast).toHaveBeenCalledWith("A empresa já tem assinatura.", "erro");
    expect(div.querySelector("[data-comecar-teste]")).not.toBeNull();
    act(() => root!.unmount());

    const d2 = await montar(createElement(PlanoEAssinatura, { inicial: tela({ modo: "desligado" }) }));
    expect(d2.querySelector("[data-desligada]")?.textContent).toBe("A assinatura pelo Frivo ainda não está disponível.");
    expect(d2.querySelectorAll("[data-plano] button")).toHaveLength(0); // só a Dica do atraso fica
    expect(d2.querySelector("[data-simulacao]")).toBeNull();
    act(() => root!.unmount());

    const d3 = await montar(createElement(PlanoEAssinatura, { inicial: tela({ rotulo: "Isenta", estado: estado({ fase: "ISENTA" }) as any }) }));
    expect(d3.querySelector("[data-planos]")).toBeNull();
    expect(d3.querySelector("[data-frase-situacao]")?.textContent).toBe("Esta empresa usa o Frivo sem cobrança.");
  });
});

describe("a faixa do topo", () => {
  it("administrador recebe o link; os outros, falar com o administrador", async () => {
    const { AvisoAssinatura } = await import("@/components/assinatura/aviso-assinatura");
    const texto = "Fatura em atraso: o sistema fica somente leitura em 5 dias.";
    const div = await montar(createElement(AvisoAssinatura, { fase: "CARENCIA", texto, admin: true }));
    expect(div.textContent).toContain(texto);
    const link = div.querySelector("[data-aviso-assinatura-link]");
    expect(link?.getAttribute("href")).toBe("/configuracoes/assinatura");
    expect(link?.textContent).toBe("Pagar agora");
    act(() => root!.unmount());
    const d2 = await montar(createElement(AvisoAssinatura, { fase: "LEITURA", texto, admin: false }));
    expect(d2.querySelector("a")).toBeNull();
    expect(d2.textContent).toContain("Fale com o administrador.");
    act(() => root!.unmount());
    const d3 = await montar(createElement(AvisoAssinatura, { fase: "TESTE", texto: "O teste grátis vai até 17/01/2027.", admin: true }));
    expect(d3.querySelector("[data-aviso-assinatura-link]")?.textContent).toBe("Escolher plano");
    act(() => root!.unmount());
    // Cancelada: não há fatura a pagar; o atalho é assinar de novo
    const d4 = await montar(createElement(AvisoAssinatura, { fase: "LEITURA", texto: "Assinatura cancelada.", admin: true, cancelada: true }));
    expect(d4.querySelector("[data-aviso-assinatura-link]")?.textContent).toBe("Assinar");
  });
});

describe("o painel do dono", () => {
  const painel = {
    modo: "simulado" as const, planos: [P1],
    linhas: [{ empresaId: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", ativa: true, fase: "TESTE", rotulo: "Teste grátis", testeAte: "2027-01-18",
      planoNome: "Essencial", valorCentavos: null, formaPagamento: null, proximoVencimento: null, diasAtraso: 0,
      planoId: "p1", assinou: false, cupom: null, valorCheioCentavos: null, diasDeTeste: 5 }],
    resumo: { mrrCentavos: 0, pagantes: 0, emTeste: 1, emAtraso: 0, somenteLeitura: 0, isentas: 0, testesAcabando: 1,
      receitaPorMes: [{ mes: "2026-08", centavos: 0 }, { mes: "2026-09", centavos: 0 }, { mes: "2026-10", centavos: 0 }, { mes: "2026-11", centavos: 39700 }, { mes: "2026-12", centavos: 69700 }, { mes: "2027-01", centavos: 0 }] },
    cupons: [],
  };
  const digitar = async (el: Element | null, valor: string) => {
    const input = el as HTMLInputElement;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => { set.call(input, valor); input.dispatchEvent(new Event("input", { bubbles: true })); });
  };

  it("salva o plano (nome, valor, dias) e mostra o erro de cada campo", async () => {
    const { PainelAssinaturas } = await import("@/components/assinatura/painel-assinaturas");
    const div = await montar(createElement(PainelAssinaturas, { inicial: painel as any }));
    expect(div.querySelector("[data-modo-asaas]")?.textContent).toBe("Simulação");
    // Abas: Empresas primeiro (o que se olha todo dia); o resumo fica em cima, fora das abas
    expect([...div.querySelectorAll("[data-aba]")].map((b) => b.textContent?.replace(/\d+$/, ""))).toEqual(["Empresas", "Planos", "Cupons"]);
    expect(div.querySelector("[data-empresas-assinatura]")).not.toBeNull();
    expect(div.querySelector("[data-planos-dono]")).toBeNull();
    expect(div.querySelector("[data-resumo]")).not.toBeNull();
    await clicar(div.querySelector('[data-aba="planos"]'));
    expect(div.querySelector("[data-empresas-assinatura]")).toBeNull();
    const c2 = div.querySelector('[data-cartao-plano="2"]')!;
    await digitar(c2.querySelector("[data-plano-nome]"), "C");
    await digitar(c2.querySelector("[data-plano-dias]"), "200");
    await digitar(c2.querySelector("[data-plano-limite-tecnicos]"), "15");
    await clicar(c2.querySelector("[data-plano-ia]"));
    await clicar(c2.querySelector("[data-plano-licitacoes]"));
    resposta = { status: 400, corpo: { erro: "Confira os campos.", erros: { nome: "Nome com 2 a 60 letras.", diasTeste: "De 0 a 120 dias." } } };
    await clicar(c2.querySelector("[data-salvar-plano]"));
    expect(chamadas[0]).toEqual({ url: "/api/admin/assinaturas/planos/2", metodo: "PUT", corpo: {
      nome: "C", valor: "", diasTeste: 200, ativo: true, descricao: "", frivoIa: true, licitacoes: true,
      limiteTecnicos: "15", limiteUsuariosEscritorio: "", limiteIaTeste: "",
    } });
    expect(c2.textContent).toContain("Nome com 2 a 60 letras.");
    expect(c2.textContent).toContain("De 0 a 120 dias.");

    await digitar(c2.querySelector("[data-plano-nome]"), "Completo");
    await digitar(c2.querySelector("[data-plano-valor]"), "299,00");
    await digitar(c2.querySelector("[data-plano-dias]"), "0");
    resposta = { status: 200, corpo: { plano: { ...EXTRA, id: "p2", ordem: 2, nome: "Completo", valorCentavos: 29900, diasTeste: 0, ativo: true, limiteTecnicos: 15, frivoIa: true } } };
    await clicar(c2.querySelector("[data-salvar-plano]"));
    expect(chamadas[1].corpo).toMatchObject({ nome: "Completo", valor: "299,00", diasTeste: 0, ativo: true, limiteTecnicos: "15", frivoIa: true });
    expect(c2.textContent).not.toContain("Nome com 2 a 60 letras.");
    expect(c2.textContent).toContain("Disponível");
    expect(avisos.toast).toHaveBeenLastCalledWith("Plano salvo.");
    await clicar(div.querySelector('[data-aba="empresas"]'));
    expect(div.querySelector('[data-linha-empresa="e1"]')?.textContent).toContain("até 18/01/2027");
  });
});
