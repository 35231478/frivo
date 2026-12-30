// @vitest-environment happy-dom
/**
 * Decisões D10 e D11 (auditoria 05/12, F16) nas telas de contas a pagar (happy-dom, API simulada).
 *
 *  - D11 (no painel "Informar pagamento" do PR C, o do Conta Azul): o Valor pago vai até o saldo; Juros e Multa têm
 *    campos próprios e só entram com o saldo inteiro. Vai ao servidor o valor que saiu (saldo + juros + multa) e a
 *    parte de juros ou multa em `jurosMulta`. Acima do saldo no Valor pago, nada vai e o painel diz o que fazer.
 *  - D10: "Estornar pagamento" só para quem tem Financeiro › Fluxo de caixa, em conta com pagamento e não cancelada
 *    (também na quitada). O modal lista só os pagamentos que valem, exige o motivo, e o erro do servidor fica na tela.
 *    O histórico mostra o estornado riscado, com quem, quando e o motivo, e os juros de cada pagamento.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: () => {} }) }));
const avisos = vi.hoisted(() => ({ lista: [] as [string, string][] }));
vi.mock("@/components/ui/avisos", async (orig) => ({
  ...(await orig<typeof import("@/components/ui/avisos")>()),
  toast: (m: string, t = "sucesso") => { avisos.lista.push([m, t]); },
}));

let root: Root;
let caixa: HTMLDivElement;
/** Respostas por "MÉTODO url" exato */
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

// Desde o P0 a conta a pagar tem conta de pagamento: vem marcada no "Informar pagamento"
const CONTA = { id: "cp1", numero: "CP-2026-0118", fornecedor: "Clima Peças", valorTotal: 1000, valorPago: 0, saldoRestante: 1000, status: "PENDENTE", contaBancariaId: "cb1" };
const QUITADA = { ...CONTA, valorPago: 1000, saldoRestante: 0, status: "PAGO_TOTAL" };
const SO_VE = montarPermissoes({ financeiro: ["visualizar"] });

const PAGAMENTOS = [
  { id: "p3", valor: 650, dataPagamento: "2026-11-20T00:00:00.000Z", formaPagamento: "PIX", banco: null, jurosMulta: 50, estornadoEm: null, estornadoPor: null, motivoEstorno: null, observacao: null, comprovante: null },
  { id: "p2", valor: 400, dataPagamento: "2026-11-10T00:00:00.000Z", formaPagamento: "BOLETO", banco: "Banco X", jurosMulta: null, estornadoEm: null, estornadoPor: null, motivoEstorno: null, observacao: null, comprovante: null },
  { id: "p1", valor: 400, dataPagamento: "2026-11-05T00:00:00.000Z", formaPagamento: null, banco: null, jurosMulta: null, estornadoEm: "2026-11-06T13:30:00.000Z", estornadoPor: "Ana Souza", motivoEstorno: "Lançado em dobro", observacao: null, comprovante: null },
];

beforeEach(() => {
  chamadas.length = 0; avisos.lista.length = 0;
  nav.push.mockClear(); nav.refresh.mockClear();
  respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo: init.body ? JSON.parse(String(init.body)) : null });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

async function montar(permissoes: Permissoes, props: Record<string, unknown> = {}) {
  const { ContaPagarAcoes } = await import("@/components/financeiro/conta-pagar-acoes");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  const acoes = createElement(ContaPagarAcoes, { conta: CONTA, ...props } as any);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: acoes })); });
  await esperar();
}

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/ | /g, " ").replace(/\s+/g, " ").trim();
const semNbsp = (t: string) => t.replace(/ | /g, " ");
// PR C: o ⋮ da lista é o mesmo menu do Outras ações ▾ do detalhe; abre e devolve o item
const naFicha = async (id: string) => {
  if (!document.querySelector("[data-menu-acoes]")) await clicar($("[data-acao=menu]"));
  return $(`[data-menu-acoes] [data-item="${id}"]`);
};
const itensDoMenu = () => [...document.querySelectorAll("[data-menu-acoes] [data-item]")].map((e) => e.getAttribute("data-item"));
async function digitar(el: HTMLInputElement | HTMLTextAreaElement, v: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
const POSTS = () => chamadas.filter((c) => c.metodo === "POST");

describe("D11: juros e multa no Informar pagamento", () => {
  // Sem a lista (sem onPainel), o ⋮ › Informar pagamento abre o painel ali mesmo
  const abrirPagamento = async () => {
    await montar(permissoesTotais());
    await clicar(await naFicha("pagar"));
    expect($("[data-painel-informar=despesa]")).not.toBeNull();
  };
  const campo = (sel: string) => $<HTMLInputElement>(sel)!;

  it("até o saldo: nada de juros, vai sem jurosMulta e o toast é o de sempre", async () => {
    await abrirPagamento();
    await digitar(campo("[data-valor-informar]"), "400,00");
    respostas["POST /api/contas-pagar/cp1/pagamentos"] = { status: 201, corpo: {} };
    await clicar($("[data-confirmar-informar]"));
    expect(POSTS().at(-1)!.corpo).toMatchObject({ valor: 400, jurosMulta: null, contaBancariaId: "cb1" });
    expect(semNbsp(avisos.lista.at(-1)![0])).toBe("Pagamento de R$ 400,00 registrado. Saldo de R$ 600,00.");
  });

  it("Valor pago acima do saldo: o painel manda lançar a diferença em Juros ou Multa e nada vai ao servidor", async () => {
    await abrirPagamento();
    await digitar(campo("[data-valor-informar]"), "1.050,00");
    expect(txt($("[data-motivo-informar]"))).toBe("O valor pago passa do saldo (R$ 1.000,00). Lance a diferença em Juros ou Multa.");
    expect($<HTMLButtonElement>("[data-confirmar-informar]")!.disabled).toBe(true);
    expect(POSTS()).toEqual([]);
  });

  it("com o saldo inteiro: juros e multa somam, vão em jurosMulta e o toast diz juros e quitação", async () => {
    await abrirPagamento();
    await digitar(campo("[data-encargo=juros]"), "50,00");
    await digitar(campo("[data-encargo=multa]"), "30,50");
    respostas["POST /api/contas-pagar/cp1/pagamentos"] = { status: 201, corpo: {} };
    await clicar($("[data-confirmar-informar]"));
    expect(POSTS().at(-1)!.corpo).toMatchObject({ valor: 1080.5, jurosMulta: 80.5 });
    expect(semNbsp(avisos.lista.at(-1)![0])).toBe("Pagamento de R$ 1.080,50 registrado, com R$ 80,50 de juros ou multa. Conta quitada.");
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("o servidor recusa (saldo mudou): o erro fica no painel, sem toast", async () => {
    await abrirPagamento();
    respostas["POST /api/contas-pagar/cp1/pagamentos"] = { status: 409, corpo: { erro: "O saldo da conta mudou. Confira o valor e tente de novo." } };
    await clicar($("[data-confirmar-informar]"));
    expect(txt($("[data-erro-informar]"))).toBe("O saldo da conta mudou. Confira o valor e tente de novo.");
    expect($("[data-painel-informar]")).not.toBeNull();
    expect(avisos.lista).toEqual([]);
    expect(nav.refresh).not.toHaveBeenCalled();
  });
});

describe("D10: quem vê o estorno", () => {
  it("na ficha: conta quitada com Fluxo de caixa tem o botão; só visualizar, não", async () => {
    await montar(permissoesTotais(), { conta: QUITADA });
    expect(await naFicha("estornar")).not.toBeNull();
    act(() => root.unmount()); caixa.remove();
    await montar(SO_VE, { conta: QUITADA });
    expect(await naFicha("estornar")).toBeNull();
  });

  it("sem pagamento ou cancelada: não aparece", async () => {
    await montar(permissoesTotais());
    expect(await naFicha("estornar")).toBeNull();
    act(() => root.unmount()); caixa.remove();
    await montar(permissoesTotais(), { conta: { ...CONTA, valorPago: 400, saldoRestante: 600, status: "CANCELADO" } });
    expect(await naFicha("estornar")).toBeNull();
  });

  it("no ⋮ da lista: quitada mostra 'estornar' logo depois do histórico; parcial também", async () => {
    await montar(permissoesTotais(), { conta: QUITADA });
    await clicar($("button[aria-label^='Ações']"));
    expect(itensDoMenu()).toEqual(["editar", "detalhes", "clonar-lancamento", "historico", "recibo", "estornar", "tornar-recorrente", "cancelar", "excluir"]);
    act(() => root.unmount()); caixa.remove(); document.body.innerHTML = "";
    await montar(permissoesTotais(), { conta: { ...CONTA, valorPago: 400, saldoRestante: 600, status: "PAGO_PARCIAL" } });
    await clicar($("button[aria-label^='Ações']"));
    expect(itensDoMenu()).toEqual(["pagar", "editar", "agendar", "detalhes", "clonar-lancamento", "historico", "estornar", "tornar-recorrente", "cancelar", "excluir"]);
    // O dinheiro saiu: cancelar só depois de estornar o pagamento
    const cancelar = $<HTMLButtonElement>("[data-menu-acoes] [data-item='cancelar']")!;
    expect(cancelar.disabled || cancelar.getAttribute("aria-disabled") === "true").toBe(true);
  });
});

describe("D10: o modal de estorno", () => {
  const abrir = async () => {
    respostas["GET /api/contas-pagar/cp1/pagamentos"] = { status: 200, corpo: PAGAMENTOS };
    await montar(permissoesTotais(), { conta: QUITADA });
    await clicar(await naFicha("estornar"));
  };

  it("lista só os pagamentos que valem, com os juros de cada um; com dois, nenhum vem escolhido", async () => {
    await abrir();
    const opcoes = [...document.querySelectorAll("[data-opcao-estorno]")].map((e) => e.getAttribute("data-opcao-estorno"));
    expect(opcoes).toEqual(["p3", "p2"]);
    expect(txt($("[data-opcao-estorno=p3]"))).toContain("Inclui R$ 50,00 de juros ou multa, que saem do total da conta.");
    expect($<HTMLButtonElement>("[data-confirmar-estorno]")!.disabled).toBe(true);
  });

  it("motivo obrigatório: sem ele, nada vai ao servidor", async () => {
    await abrir();
    await clicar($("[data-opcao-estorno=p2] input"));
    await clicar($("[data-confirmar-estorno]"));
    expect(POSTS()).toEqual([]);
    expect(txt($("[role='dialog']"))).toContain("Informe o motivo do estorno.");
  });

  it("escolhido e com motivo: envia pagamento e motivo, toast e a tela atualiza", async () => {
    await abrir();
    await clicar($("[data-opcao-estorno=p2] input"));
    expect(txt($("[data-confirmar-estorno]"))).toBe("Estornar R$ 400,00");
    await digitar($<HTMLTextAreaElement>("textarea[aria-label='Motivo do estorno']")!, "  Pagamento lançado na conta errada ");
    respostas["POST /api/contas-pagar/cp1/pagamentos/estornar"] = { status: 200, corpo: { ok: true } };
    await clicar($("[data-confirmar-estorno]"));
    expect(POSTS()).toEqual([{ url: "/api/contas-pagar/cp1/pagamentos/estornar", metodo: "POST", corpo: { pagamentoId: "p2", motivo: "Pagamento lançado na conta errada" } }]);
    expect(semNbsp(avisos.lista.at(-1)![0])).toBe("Estorno de R$ 400,00 em CP-2026-0118. O valor volta a faltar.");
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("o servidor recusa (403): o erro fica no modal, sem toast e sem refresh", async () => {
    await abrir();
    await clicar($("[data-opcao-estorno=p3] input"));
    await digitar($<HTMLTextAreaElement>("textarea[aria-label='Motivo do estorno']")!, "Multa cobrada por engano");
    respostas["POST /api/contas-pagar/cp1/pagamentos/estornar"] = { status: 403, corpo: { erro: "Sem permissão para esta ação. Fale com o administrador." } };
    await clicar($("[data-confirmar-estorno]"));
    expect(txt($("[role='dialog']"))).toContain("Sem permissão para esta ação. Fale com o administrador.");
    expect(avisos.lista).toEqual([]);
    expect(nav.refresh).not.toHaveBeenCalled();
  });
});

describe("Conciliação: o estorno do pagamento conciliado com o extrato do banco", () => {
  it("409 CONCILIADO: mostra a linha do banco; 'Desfazer conciliação e estornar' reenvia com desfazerConciliacao", async () => {
    respostas["GET /api/contas-pagar/cp1/pagamentos"] = { status: 200, corpo: PAGAMENTOS };
    await montar(permissoesTotais(), { conta: QUITADA });
    await clicar(await naFicha("estornar"));
    await clicar($("[data-opcao-estorno=p2] input"));
    await digitar($<HTMLTextAreaElement>("textarea[aria-label='Motivo do estorno']")!, "Pagamento lançado na conta errada");
    respostas["POST /api/contas-pagar/cp1/pagamentos/estornar"] = { status: 409, corpo: {
      erro: "Conciliado com o extrato do banco.", codigo: "CONCILIADO", podeDesfazer: true,
      linhasBanco: [{ itemId: "it2", dia: "2026-11-20", valor: -400, descricao: "BOLETO FORNECEDOR", conta: "Inter PJ", contaId: "cb1" }],
    } };
    await clicar($("[data-confirmar-estorno]"));
    expect(txt($("[data-linhas-banco]"))).toBe("20/11/2026 · Inter PJ · BOLETO FORNECEDORR$ 400,00Ver no extrato");
    expect(avisos.lista).toEqual([]);
    respostas["POST /api/contas-pagar/cp1/pagamentos/estornar"] = { status: 200, corpo: { ok: true } };
    await clicar($("[data-desfazer-conciliacao]"));
    expect(POSTS().map((c) => c.corpo)).toEqual([
      { pagamentoId: "p2", motivo: "Pagamento lançado na conta errada" },
      { pagamentoId: "p2", motivo: "Pagamento lançado na conta errada", desfazerConciliacao: true },
    ]);
    expect(semNbsp(avisos.lista.at(-1)![0])).toBe("Estorno de R$ 400,00 em CP-2026-0118. A linha do banco voltou para as pendentes da conciliação. O valor volta a faltar.");
  });
});

describe("D10 e D11: o histórico de pagamentos", () => {
  it("o estornado aparece riscado com quem, quando e o motivo; o pagamento com juros diz quanto", async () => {
    respostas["GET /api/contas-pagar/cp1/pagamentos"] = { status: 200, corpo: PAGAMENTOS };
    await montar(SO_VE, { conta: QUITADA });
    await clicar(await naFicha("historico"));
    const est = $("[data-pagamento=p1]")!;
    expect(est.querySelector(".line-through")).not.toBeNull();
    expect(txt(est.querySelector("[data-estornado]"))).toBe("Estornado em 06/11/2026 às 10:30 por Ana Souza. Motivo: Lançado em dobro");
    expect($("[data-pagamento=p2] [data-estornado]")).toBeNull();
    expect(txt($("[data-pagamento=p3] [data-juros-pagamento]"))).toBe("Inclui R$ 50,00 de juros ou multa");
  });
});
