// @vitest-environment happy-dom
/**
 * Pontas soltas do escritório (05/12), PR 2, Financeiro: as telas num DOM de verdade (API simulada, dados fictícios).
 *  - F4: histórico de pagamentos com falha mostra o erro e "Tentar de novo" (não "Nenhum pagamento registrado");
 *  - F5: o comprovante anexado aparece como link em cada pagamento do histórico;
 *  - F6: "Repetir lançamento" sugere o dia civil do vencimento, também no fuso do Brasil (1º de janeiro não vira 31/12);
 *  - F7: a mensagem do boleto (WhatsApp/e-mail) leva o valor do boleto (o que falta receber);
 *  - F10: o card "Em aberto" das notas leva às medições com o mesmo período da central.
 */
process.env.TZ = "America/Sao_Paulo";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/financeiro/contas-pagar", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ toasts: [] as { m: string; tipo?: string }[] }));
vi.mock("@/components/ui/avisos", async (original) => ({
  ...(await original<object>()),
  toast: (m: string, tipo?: string) => { avisos.toasts.push({ m, tipo }); },
  confirmar: async () => true,
}));

let root: Root; let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown } | "rede">;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeAll(async () => {
  await import("@/components/ui/avisos");
  await import("@/components/financeiro/conta-pagar-acoes");
  await import("@/components/providers/permissoes-provider");
}, 120_000);

beforeEach(() => {
  chamadas.length = 0; avisos.toasts = []; respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url: String(url), metodo, corpo: init.body ? JSON.parse(String(init.body)) : null });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: {} };
    if (r === "rede") throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector(s) as T | null;
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const clicarEl = async (el: Element | null | undefined, nome: string) => { expect(el, nome).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const botao = (rotulo: string) => $$("button").find((b) => texto(b) === rotulo) ?? null;

async function montar(el: React.ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: el })); });
  await esperar();
}

const CONTA = { id: "cp9", numero: "CP-9", fornecedor: "Imobiliária Centro", valorTotal: 1200, valorPago: 0, saldoRestante: 1200, status: "PENDENTE", descricao: "Aluguel", dataVencimento: "2027-01-01T00:00:00.000Z" };
const URL_HIST = "GET /api/contas-pagar/cp9/pagamentos";

async function abrirHistorico() {
  const { ContaPagarAcoes } = await import("@/components/financeiro/conta-pagar-acoes");
  await montar(createElement(ContaPagarAcoes, { conta: CONTA, menu: true }));
  await clicarEl($("button[aria-label^='Ações']"), "menu");
  await clicarEl(botao("Histórico de pagamentos"), "Histórico de pagamentos");
}

describe("F4: histórico de pagamentos com falha", () => {
  it("erro do servidor: mensagem e 'Tentar de novo', nunca 'Nenhum pagamento registrado'; tentar de novo busca outra vez", async () => {
    respostas[URL_HIST] = { status: 500, corpo: { erro: "Falha ao buscar os pagamentos." } };
    await abrirHistorico();
    const erro = $("[data-erro-historico-pagamentos]");
    expect(texto(erro)).toContain("Falha ao buscar os pagamentos.");
    expect(texto()).not.toContain("Nenhum pagamento registrado");

    respostas[URL_HIST] = { status: 200, corpo: [] };
    await clicarEl(botao("Tentar de novo"), "Tentar de novo");
    expect(chamadas.filter((c) => c.url === "/api/contas-pagar/cp9/pagamentos")).toHaveLength(2);
    expect($("[data-erro-historico-pagamentos]")).toBeNull();
    expect(texto($("[data-historico-vazio]"))).toBe("Nenhum pagamento registrado.");
  });

  it("queda de rede: erro de conexão (não fica carregando nem vazio)", async () => {
    respostas[URL_HIST] = "rede";
    await abrirHistorico();
    expect(texto($("[data-erro-historico-pagamentos]"))).toContain("Erro de conexão");
    expect(texto()).not.toContain("Carregando");
    expect(texto()).not.toContain("Nenhum pagamento registrado");
  });
});

describe("F5: comprovante no histórico", () => {
  it("cada pagamento com comprovante tem o link para baixar; sem comprovante, nada", async () => {
    const pdf = "data:application/pdf;base64,JVBERi0xLjQK";
    respostas[URL_HIST] = { status: 200, corpo: [
      { id: "p2", valor: 700, dataPagamento: "2026-11-20T00:00:00.000Z", formaPagamento: "PIX", banco: null, observacao: null, comprovante: pdf },
      { id: "p1", valor: 500, dataPagamento: "2026-11-10T00:00:00.000Z", formaPagamento: null, banco: null, observacao: "Sinal", comprovante: null },
    ] };
    await abrirHistorico();
    const links = $$("[data-comprovante-pagamento]");
    expect(links).toHaveLength(1);
    expect(links[0].closest("[data-pagamento]")!.getAttribute("data-pagamento")).toBe("p2");
    expect(links[0].getAttribute("href")).toBe(pdf);
    expect(links[0].getAttribute("download")).toBe("comprovante-2.pdf");
    expect(texto(links[0])).toBe("Comprovante");
  });

  it("nome do arquivo pela extensão do tipo gravado", async () => {
    const { arquivoDoComprovante } = await import("@/components/financeiro/conta-pagar-acoes");
    expect(arquivoDoComprovante("data:image/jpeg;base64,AAAA", "comprovante-1")).toBe("comprovante-1.jpg");
    expect(arquivoDoComprovante("data:image/png;base64,AAAA", "comprovante-1")).toBe("comprovante-1.png");
    expect(arquivoDoComprovante("https://arquivos.exemplo.com/x", "comprovante-1")).toBe("comprovante-1");
  });
});

describe("F6: Repetir lançamento no fuso do Brasil", () => {
  it("vencimento em 1º/01/2027 sugere dia 1, janeiro de 2027 (não 31/12/2026)", async () => {
    expect(new Date(CONTA.dataVencimento).getDate()).toBe(31); // o navegador no Brasil leria o dia anterior
    const { TornarRecorrente } = await import("@/components/financeiro/recorrencia-da-conta");
    await montar(createElement(TornarRecorrente, {
      conta: { id: "cp9", numero: "CP-9", descricao: "Aluguel", valorTotal: 1200, dataVencimento: CONTA.dataVencimento },
      onPronto: () => {}, onCancelar: () => {},
    }));
    expect(($("[data-dia-vencimento]") as HTMLSelectElement).value).toBe("1");
    respostas["POST /api/contas-pagar/cp9/tornar-recorrente"] = { status: 201, corpo: { ok: true } };
    await clicarEl($("[data-confirmar-recorrencia]"), "confirmar");
    const pedido = chamadas.find((c) => c.metodo === "POST" && c.url.endsWith("/tornar-recorrente"));
    expect(pedido?.corpo).toMatchObject({ diaVencimento: 1, inicioAno: 2027, inicioMes: 1 });
  });
});

describe("F7: mensagem do boleto", () => {
  it("conta quitada por fora com o boleto ainda emitido: nunca R$ 0,00", async () => {
    const { mensagemDoBoleto } = await import("@/components/financeiro/conta-receber-acoes");
    const quitada = { clienteNome: "Hospital Santa Clara", valor: 1000, valorRecebido: 1000, status: "RECEBIDO", boletoVencimento: "2026-12-10T00:00:00.000Z" };
    const msg = mensagemDoBoleto(quitada, "x").replace(/\s/g, " ");
    expect(msg).not.toContain("R$ 0,00");
    expect(msg).toContain("no valor de R$ 1.000,00");
  });
  it("leva o valor do boleto (o que falta receber), não o valor cheio da conta", async () => {
    const { mensagemDoBoleto } = await import("@/components/financeiro/conta-receber-acoes");
    const conta = { clienteNome: "Hospital Santa Clara", valor: 1000, valorRecebido: 400, status: "A_RECEBER", boletoVencimento: "2026-12-10T00:00:00.000Z" };
    const msg = mensagemDoBoleto(conta, "23790.00000 00000.000000").replace(/ /g, " ");
    expect(msg).toContain("no valor de R$ 600,00");
    expect(msg).not.toContain("1.000,00");
    expect(mensagemDoBoleto({ ...conta, valorRecebido: 0 }, "x").replace(/ /g, " ")).toContain("no valor de R$ 1.000,00");
  });
});

describe("F10: card 'Em aberto' das notas fiscais", () => {
  it("leva o período da central às medições (sem período na URL: o mês que a central mostra)", async () => {
    const { hrefMedicoesEmAberto } = await import("@/components/fiscal/notas-central");
    const h = (sp: string, mes: string | null = "2026-11") => hrefMedicoesEmAberto(new URLSearchParams(sp), mes);
    // nota=sem: o mesmo recorte do card (medições aprovadas ainda sem nota)
    expect(h("")).toBe("/financeiro/medicoes?status=PC_RECEBIDO&nota=sem&mes=2026-11");
    expect(h("mes=2026-09&q=hospital&situacao=falha")).toBe("/financeiro/medicoes?status=PC_RECEBIDO&nota=sem&mes=2026-09");
    expect(h("periodo=todos")).toBe("/financeiro/medicoes?status=PC_RECEBIDO&nota=sem&periodo=todos");
    expect(h("de=2026-10-05&ate=2026-10-20")).toBe("/financeiro/medicoes?status=PC_RECEBIDO&nota=sem&de=2026-10-05&ate=2026-10-20");
    expect(h("periodo=semana&ref=2026-11-09")).toBe("/financeiro/medicoes?status=PC_RECEBIDO&nota=sem&periodo=semana&ref=2026-11-09");
  });

  it("as duas telas leem o mesmo período dos mesmos parâmetros (a medição pela data de criação)", async () => {
    const { lerPeriodo } = await import("@/lib/periodo");
    const agora = new Date("2026-11-15T15:00:00.000Z");
    for (const sp of ["", "mes=2026-09", "periodo=todos", "de=2026-10-05&ate=2026-10-20", "periodo=semana&ref=2026-11-09"]) {
      const central = lerPeriodo(Object.fromEntries(new URLSearchParams(sp)), agora, { permitirTodos: true });
      const { hrefMedicoesEmAberto } = await import("@/components/fiscal/notas-central");
      const destino = Object.fromEntries(new URL(hrefMedicoesEmAberto(new URLSearchParams(sp), central.mes), "http://x").searchParams);
      const medicoes = lerPeriodo(destino, agora, { permitirTodos: true, padrao: "todos" });
      expect([medicoes.gte?.toISOString(), medicoes.lt?.toISOString()], sp).toEqual([central.gte?.toISOString(), central.lt?.toISOString()]);
    }
  });
});
