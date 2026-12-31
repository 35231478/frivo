// @vitest-environment happy-dom
/**
 * Leva 8A — as ações da conta a pagar num DOM de verdade (happy-dom), API simulada.
 *
 *  - quem só VISUALIZA o financeiro vê os detalhes e o histórico, mas não vê pagar, editar nem cancelar no ⋮
 *    (o mesmo menu do Outras ações ▾ do painel do detalhe, PR C); com Financeiro › fluxo de caixa eles aparecem;
 *  - cancelar pede o motivo (D12), e quando o servidor recusa (403) a TELA NÃO MUDA: sem refresh,
 *    com o erro no próprio modal;
 *  - pagamento: sucesso vira toast com o valor e o saldo que fica (ou "conta quitada"); o erro de
 *    validação fica na tela, e nada é confirmado.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: () => {} }) }));
const avisos = vi.hoisted(() => ({ lista: [] as [string, string][], confirmar: vi.fn(async (_o?: unknown) => true) }));
vi.mock("@/components/ui/avisos", async (orig) => ({
  ...(await orig<typeof import("@/components/ui/avisos")>()),
  toast: (m: string, t = "sucesso") => { avisos.lista.push([m, t]); },
  confirmar: avisos.confirmar,
}));

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

// Desde o P0 a conta a pagar tem conta de pagamento: vem marcada no "Informar pagamento"
const CONTA = { id: "cp1", numero: "CP-2026-0118", fornecedor: "Clima Peças", valorTotal: 1000, valorPago: 0, saldoRestante: 1000, status: "PENDENTE", contaBancariaId: "cb1" };

beforeEach(() => {
  chamadas.length = 0; avisos.lista.length = 0;
  avisos.confirmar.mockClear(); avisos.confirmar.mockImplementation(async () => true);
  nav.push.mockClear(); nav.refresh.mockClear();
  respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    chamadas.push({ url, metodo: String(init.method ?? "GET"), corpo: init.body ? JSON.parse(String(init.body)) : null });
    const r = Object.entries(respostas).find(([k]) => url.startsWith(k))?.[1] ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

async function montar(permissoes: Permissoes, props: Record<string, unknown> = {}) {
  const { ContaPagarAcoes } = await import("@/components/financeiro/conta-pagar-acoes");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  const acoes = createElement(ContaPagarAcoes, { conta: CONTA, ...props } as any);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: acoes }));
  });
  await act(async () => {});
}

const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const $$ = (sel: string) => [...caixa.querySelectorAll(sel)];
const doc = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const clicar = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click(); }); };
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();
/** O menu de ações abre num portal (fora da caixa do teste): os itens vêm pelo id de cada um. */
const itensDoMenu = () => [...document.querySelectorAll("[data-menu-acoes] [data-item]")].map((e) => e.getAttribute("data-item"));
/** formatarMoeda separa "R$" do número com espaço fino. */
const semNbsp = (t: string) => t.replace(/ /g, " ");

const SO_VE = montarPermissoes({ financeiro: ["visualizar"] });
/** PR C: a ficha virou o painel do detalhe (testes em detalhe-pagar-ui); aqui fica o ⋮ da lista, que tem os MESMOS
 * itens do Outras ações ▾ do painel (useAcoesContaPagar().itens). Este helper abre o ⋮. */
const maisAcoes = async () => { await clicar($("[data-acao=menu]")); return itensDoMenu(); };
const itemDoMenu = (id: string) => doc(`[data-menu-acoes] [data-item="${id}"]`);

describe("o que mexe em dinheiro só aparece para quem pode", () => {
  it("quem só visualiza vê ver detalhes e histórico, sem pagar/editar/cancelar", async () => {
    await montar(SO_VE);
    expect(await maisAcoes()).toEqual(["detalhes", "historico"]);
  });

  it("com Financeiro › fluxo de caixa, o menu traz as ações de dinheiro", async () => {
    const onPainel = vi.fn();
    await montar(permissoesTotais(), { onPainel });
    // "tornar-recorrente" é da despesa recorrente e também mexe em dinheiro: entra na mesma guarda
    expect(await maisAcoes()).toEqual(["pagar", "editar", "agendar", "detalhes", "clonar-lancamento", "historico", "tornar-recorrente", "cancelar", "excluir"]);
    // PR E: Editar não navega mais; abre o detalhe com o "Editar lançamento" empilhado
    expect(itemDoMenu("editar")!.getAttribute("href")).toBeNull();
    await clicar(itemDoMenu("editar"));
    expect(onPainel).toHaveBeenCalledWith("editar");
  });

  it("sem boleto: 'Adicionar boleto' no ⋮ abre o Editar empilhado, no campo do boleto (FIN-35, PR E)", async () => {
    const onPainel = vi.fn();
    await montar(permissoesTotais(), { conta: { ...CONTA, semBoleto: true }, onPainel });
    expect(await maisAcoes()).toEqual(["pagar", "editar", "agendar", "detalhes", "clonar-lancamento", "historico", "adicionar-boleto", "tornar-recorrente", "cancelar", "excluir"]);
    expect(itemDoMenu("adicionar-boleto")!.getAttribute("href")).toBeNull();
    await clicar(itemDoMenu("adicionar-boleto"));
    expect(onPainel).toHaveBeenCalledWith("editar");
  });

  it("conta já paga: não se paga de novo; Editar abre (categoria, competência e centro de custo) e Cancelar diz o motivo", async () => {
    const onPainel = vi.fn();
    await montar(permissoesTotais(), { conta: { ...CONTA, status: "PAGO_TOTAL", valorPago: 1000, saldoRestante: 0 }, onPainel });
    // paga: o estorno é de quem pode mexer (D10), e repetir o lançamento continua valendo
    expect(await maisAcoes()).toEqual(["editar", "detalhes", "clonar-lancamento", "historico", "recibo", "estornar", "tornar-recorrente", "cancelar", "excluir"]);
    // CE-06: antes sumia, sem dizer por quê
    expect(itemDoMenu("cancelar")!.getAttribute("aria-disabled")).toBe("true");
    expect(itemDoMenu("cancelar")!.getAttribute("title")).toMatch(/[Ee]storn/);
    // O valor e as datas seguem travados no formulário (editar-despesa-ui); aqui, só abre
    expect(itemDoMenu("editar")!.getAttribute("aria-disabled")).not.toBe("true");
    await clicar(itemDoMenu("editar"));
    expect(onPainel).toHaveBeenCalledWith("editar");
  });
});

// D12 (05/12): cancelar abre um modal que pede o motivo (antes era um confirmar sem motivo).
// O erro do servidor fica no próprio modal, não em toast.
describe("cancelar: pede o motivo e respeita a resposta do servidor", () => {
  const abrirEDigitar = async (motivo: string) => {
    await maisAcoes(); await clicar(itemDoMenu("cancelar"));
    const campo = doc<HTMLTextAreaElement>("textarea[data-motivo-cancelamento]")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(campo, motivo);
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };

  it("403: a tela NÃO muda — sem refresh, com o motivo do servidor no modal", async () => {
    await montar(permissoesTotais());
    respostas["/api/contas-pagar/cp1"] = { status: 403, corpo: { erro: "Sem permissão para esta ação. Fale com o administrador." } };
    await abrirEDigitar("Lançada em duplicidade");
    await clicar(doc("[data-confirmar-cancelar]"));
    expect(chamadas.at(-1)!.metodo).toBe("DELETE");
    expect(chamadas.at(-1)!.corpo).toEqual({ motivo: "Lançada em duplicidade" });
    expect(nav.refresh).not.toHaveBeenCalled();
    expect(txt(doc("[data-erro-cancelar]"))).toBe("Sem permissão para esta ação. Fale com o administrador.");
    expect(avisos.lista).toEqual([]);
  });

  it("sem motivo não chama o servidor", async () => {
    await montar(permissoesTotais());
    await abrirEDigitar("   ");
    await clicar(doc("[data-confirmar-cancelar]"));
    expect(chamadas).toEqual([]);
    expect(doc("[data-erro-cancelar]")).not.toBeNull();
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  it("deu certo: toast com o número da conta e a tela atualiza", async () => {
    await montar(permissoesTotais());
    respostas["/api/contas-pagar/cp1"] = { status: 200, corpo: { ok: true } };
    await abrirEDigitar("Lançada em duplicidade");
    await clicar(doc("[data-confirmar-cancelar]"));
    expect(avisos.lista).toEqual([["Conta CP-2026-0118 cancelada.", "sucesso"]]);
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("o modal pergunta; o que acontece (fica no histórico) fica na (i) (FIN-09b)", async () => {
    await montar(permissoesTotais());
    await maisAcoes(); await clicar(itemDoMenu("cancelar"));
    expect(txt(doc("[data-cancelar-conta-avulsa]"))).toContain("Cancelar a conta CP-2026-0118?");
    const t = document.body.textContent ?? "";
    expect(t).toContain("fica no histórico como cancelada");
    // #1319: conta com pagamento não cancela (estorna antes), então a (i) não fala mais do que foi pago
    expect(t).not.toContain("O que já foi pago não é desfeito");
    expect(avisos.confirmar).not.toHaveBeenCalled();
  });
});

describe("registrar pagamento", () => {
  // PR C: ⋮ › Informar pagamento abre o painel do Conta Azul (PainelInformar, o mesmo do receber)
  const abrirPainel = async () => { await maisAcoes(); await clicar(itemDoMenu("pagar")); };
  const abrir = async () => { await montar(permissoesTotais()); await abrirPainel(); };
  const confirmarPainel = () => clicar(doc("[data-confirmar-informar]"));

  it("parcial: toast com o valor e o saldo que fica", async () => {
    await abrir();
    const valor = doc<HTMLInputElement>("[data-valor-informar]")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(valor, "400,00");
      valor.dispatchEvent(new Event("input", { bubbles: true }));
    });
    respostas["/api/contas-pagar/cp1/pagamentos"] = { status: 201, corpo: { ok: true } };
    await confirmarPainel();
    expect(chamadas.at(-1)!.corpo.valor).toBe(400);
    expect(semNbsp(avisos.lista.at(-1)![0])).toBe("Pagamento de R$ 400,00 registrado. Saldo de R$ 600,00.");
  });

  it("sem conta de pagamento (conta antiga, sem padrão): o erro fica na tela e nada é enviado (pergunta 7)", async () => {
    await montar(permissoesTotais(), { conta: { ...CONTA, contaBancariaId: null } });
    await abrirPainel();
    await confirmarPainel();
    expect(chamadas.filter((c) => c.metodo === "POST")).toHaveLength(0);
    expect(txt(doc("[data-erro-informar]"))).toBe("Informe a conta de pagamento.");
    expect(avisos.lista).toHaveLength(0);
  });

  it("total: o toast diz que a conta foi quitada", async () => {
    await abrir();
    respostas["/api/contas-pagar/cp1/pagamentos"] = { status: 201, corpo: { ok: true } };
    await confirmarPainel();
    expect(semNbsp(avisos.lista.at(-1)![0])).toBe("Pagamento de R$ 1.000,00 registrado. Conta quitada.");
  });

  it("403 do servidor: o erro fica na tela, sem toast e sem refresh", async () => {
    await abrir();
    respostas["/api/contas-pagar/cp1/pagamentos"] = { status: 403, corpo: { erro: "Sem permissão para esta ação. Fale com o administrador." } };
    nav.refresh.mockClear();
    await confirmarPainel();
    expect(txt(doc("[data-erro-informar]"))).toBe("Sem permissão para esta ação. Fale com o administrador.");
    expect(avisos.lista).toEqual([]);
    expect(nav.refresh).not.toHaveBeenCalled();
  });
});
