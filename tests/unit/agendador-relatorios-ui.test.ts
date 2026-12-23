// @vitest-environment happy-dom
/**
 * Agendador de relatórios, a tela (Relatórios › Agendador de relatórios):
 *  - vazio: o convite do Conta Azul ("Programe o envio automático de relatórios") com "Novo agendamento";
 *  - o cartão: frequência, formato, destinatários, os relatórios, o próximo envio e o último; o histórico abre;
 *  - novo: o editor manda o que foi escolhido (só os relatórios que a pessoa vê) e o cartão entra na lista; o erro
 *    do servidor aparece no campo;
 *  - Enviar agora pergunta antes e põe o envio no topo do histórico; Pausar, Excluir;
 *  - somente leitura e o agendamento de quem vê mais relatórios: sem os botões; sem e-mail configurado: o aviso.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { AgendamentoTela, EnvioAgendadoTela, RelatorioAgendavel } from "@/lib/relatorios/agendador";
import { RELATORIOS_AGENDAVEIS } from "@/lib/relatorios/agendador";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/link", () => ({ default: ({ href, children, ...p }: any) => createElement("a", { href, ...p }, children) }));
const avisos = vi.hoisted(() => ({ confirmou: true, perguntas: [] as any[], toasts: [] as string[] }));
vi.mock("@/components/ui/avisos", async (orig) => ({
  ...(await orig<typeof import("@/components/ui/avisos")>()),
  confirmar: vi.fn(async (o: any) => { avisos.perguntas.push(o); return avisos.confirmou; }),
  toast: vi.fn((t: string) => { avisos.toasts.push(t); }),
}));

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
afterEach(() => {
  act(() => root?.unmount());
  caixa?.remove(); root = null; caixa = null;
  document.body.innerHTML = "";
  avisos.perguntas = []; avisos.toasts = []; avisos.confirmou = true;
  vi.unstubAllGlobals();
});
const esperar = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector<T>(s);
const $$ = (s: string) => [...document.body.querySelectorAll<HTMLElement>(s)];
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json" } });
function digitar(el: HTMLInputElement | HTMLSelectElement, valor: string) {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, valor);
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
}

const ENVIO: EnvioAgendadoTela = {
  id: "v1", periodo: "Novembro de 2026", situacao: "PARCIAL", destinatarios: ["renata@contabil.exemplo"], arquivos: ["dre-2026-11.pdf", "recebimentos-2026-11.pdf"],
  tamanho: 420 * 1024, pendencias: ["Margem: Rui não tem acesso a este relatório"], erro: null, automatico: true, enviadoPor: null, criadoEm: "2026-12-01T09:51:00.000Z",
};
const AG: AgendamentoTela = {
  id: "a1", nome: "Fechamento do mês", relatorios: ["dre", "baixas"], formato: "PDF", frequencia: "MENSAL", diaSemana: null, diaMes: 1,
  destinatarios: ["renata@contabil.exemplo", "socia@climatotal.exemplo"], ativo: true, responsavel: "Marina", proximo: "2027-01-01", podeEditar: true, envios: [ENVIO],
};

async function tela(p: Partial<{ inicial: AgendamentoTela[]; agendaveis: RelatorioAgendavel[]; somenteLeitura: boolean; emailConfigurado: boolean }> = {}) {
  const { AgendadorRelatorios } = await import("@/components/financeiro/agendador-relatorios");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(AgendadorRelatorios, {
      inicial: p.inicial ?? [], agendaveis: p.agendaveis ?? [...RELATORIOS_AGENDAVEIS], somenteLeitura: p.somenteLeitura ?? false,
      emailConfigurado: p.emailConfigurado ?? true, hoje: "2026-12-22",
    }));
  });
  await esperar();
}

describe("Relatórios › Agendador de relatórios", () => {
  it("vazio: o convite com Novo agendamento; volta para Relatórios", async () => {
    await tela();
    expect($("[data-agendador-vazio]")?.textContent).toContain("Programe o envio automático de relatórios");
    expect($$("[data-novo-agendamento]")).toHaveLength(1);
    expect($<HTMLAnchorElement>("[data-voltar-relatorios]")!.getAttribute("href")).toBe("/financeiro/relatorios");
    expect($("[data-sem-email]")).toBeNull();
  });

  it("o cartão: frequência, formato, destinatários, relatórios, próximo e último envio; o histórico abre", async () => {
    await tela({ inicial: [AG] });
    const c = $("[data-agendamento='a1']")!;
    expect(c.querySelector("[data-frequencia]")?.textContent).toBe("Todo mês, no dia 1 · PDF · 2 destinatários");
    expect(c.querySelector("[data-relatorios]")?.textContent).toBe("DRE Gerencial, Análise de pagamentos e recebimentos");
    expect(c.querySelector("[data-proximo]")?.textContent).toBe("Próximo envio: 01/01/2027, com o mês anterior · Último: 01/12/2026, enviado em parte");
    expect($("[data-historico]")).toBeNull();
    await clicar($("[data-abrir-historico='a1']"));
    const e = $("[data-envio='v1']")!;
    expect(e.textContent).toContain("Novembro de 2026");
    expect(e.textContent).toContain("Enviado em parte");
    expect(e.textContent).toContain("01/12/2026 às 06:51 (automático) · 2 arquivos · 420 KB");
    expect(e.textContent).toContain("Margem: Rui não tem acesso a este relatório");
  });

  it("novo: o editor só oferece o que a pessoa vê, manda o escolhido e o cartão entra na lista", async () => {
    const pedidos: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => {
      pedidos.push({ url, metodo: init.method, corpo: JSON.parse(init.body) });
      return json({ agendamento: { ...AG, id: "novo", nome: "Recebimentos", relatorios: ["baixas"], frequencia: "SEMANAL", diaSemana: 1, diaMes: null, envios: [] } }, 201);
    }));
    const agendaveis = RELATORIOS_AGENDAVEIS.filter((r) => ["baixas", "relacao-contas"].includes(r.id));
    await tela({ agendaveis });
    await clicar($("[data-novo-agendamento]"));
    expect($$("[data-relatorio-opcao]").map((e) => e.dataset.relatorioOpcao)).toEqual(["baixas", "relacao-contas"]);
    await act(async () => { digitar($<HTMLInputElement>("[data-campo='nome']")!, "Recebimentos"); });
    await clicar($("[data-relatorio-opcao='baixas']"));
    await act(async () => { digitar($<HTMLSelectElement>("[data-campo='frequencia']")!, "SEMANAL"); });
    expect($<HTMLSelectElement>("[data-campo='diaSemana']")!.value).toBe("1");
    expect($("[data-campo='diaMes']")).toBeNull();
    expect($("[data-texto-periodo]")?.textContent).toBe("Cada envio leva a semana anterior (segunda a domingo), de manhã cedo.");
    const email = $<HTMLInputElement>("[data-editor-agendamento] input[type='email'], [data-editor-agendamento] input:not([type='checkbox']):not([data-campo])")!;
    await act(async () => { digitar(email, "renata@contabil.exemplo"); email.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    await clicar($("[data-salvar-agendamento]"));
    expect(pedidos).toEqual([{ url: "/api/relatorios/agendamentos", metodo: "POST", corpo: {
      nome: "Recebimentos", relatorios: ["baixas"], formato: "PDF", frequencia: "SEMANAL", diaSemana: 1, diaMes: 1, destinatarios: ["renata@contabil.exemplo"],
    } }]);
    expect($("[data-editor-agendamento]")).toBeNull();
    expect($("[data-agendamento='novo']")).toBeTruthy();
    expect(avisos.toasts).toContain("Agendamento criado.");
  });

  it("o erro do servidor aparece no campo e o editor fica aberto", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ erro: "Confira os campos.", campos: { destinatarios: "Informe ao menos um e-mail." } }, 400)));
    await tela();
    await clicar($("[data-novo-agendamento]"));
    await clicar($("[data-salvar-agendamento]"));
    expect($("[data-editor-agendamento]")?.textContent).toContain("Informe ao menos um e-mail.");
    expect(avisos.toasts).toContain("Confira os campos.");
  });

  it("Enviar agora: pergunta antes (cancelar não envia); confirmado, o envio vai para o topo do histórico", async () => {
    const pedidos: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => {
      pedidos.push({ url, corpo: JSON.parse(init.body) });
      return json({ envio: { ...ENVIO, id: "v2", situacao: "ENVIADO", pendencias: [], automatico: false, enviadoPor: "Marina", criadoEm: "2026-12-22T13:00:00.000Z" } }, 201);
    }));
    await tela({ inicial: [AG] });
    avisos.confirmou = false;
    await clicar($("[data-enviar-agora='a1']"));
    expect(avisos.perguntas[0]).toMatchObject({ titulo: "Enviar agora", confirmarTexto: "Enviar" });
    expect(avisos.perguntas[0].mensagem).toBe('Enviar "Fechamento do mês" agora para 2 destinatários, com o mês anterior?');
    expect(pedidos).toEqual([]);
    avisos.confirmou = true;
    await clicar($("[data-enviar-agora='a1']"));
    expect(pedidos).toEqual([{ url: "/api/relatorios/agendamentos/a1", corpo: { acao: "enviar" } }]);
    expect(avisos.toasts).toContain("Relatórios enviados.");
    await clicar($("[data-abrir-historico='a1']"));
    expect($$("[data-envio]").map((e) => e.dataset.envio)).toEqual(["v2", "v1"]);
  });

  it("Pausar e Excluir pelo menu de ações", async () => {
    const pedidos: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => {
      pedidos.push({ url, metodo: init.method, corpo: init.body ? JSON.parse(init.body) : null });
      return init.method === "PATCH" ? json({ agendamento: { ...AG, ativo: false, proximo: null } }) : json({ ok: true });
    }));
    await tela({ inicial: [AG] });
    await clicar($("[data-acoes-agendamento='a1']"));
    await clicar($("[data-item='ativo']"));
    expect(pedidos[0]).toEqual({ url: "/api/relatorios/agendamentos/a1", metodo: "PATCH", corpo: { ativo: false } });
    expect($("[data-pausado]")?.textContent).toBe("Pausado");
    expect($("[data-proximo]")?.textContent).toContain("Pausado: não sai sozinho");

    await clicar($("[data-acoes-agendamento='a1']"));
    await clicar($("[data-item='excluir']"));
    expect(avisos.perguntas.at(-1)).toMatchObject({ titulo: "Excluir agendamento", perigo: true });
    expect(pedidos[1]).toEqual({ url: "/api/relatorios/agendamentos/a1", metodo: "DELETE", corpo: null });
    expect($("[data-agendamento='a1']")).toBeNull();
    expect($("[data-agendador-vazio]")).toBeTruthy();
  });

  it("somente leitura: vê sem botões; o agendamento com relatório que a pessoa não vê também fica sem; sem e-mail, o aviso", async () => {
    await tela({ inicial: [AG], somenteLeitura: true, emailConfigurado: false });
    expect($("[data-novo-agendamento]")).toBeNull();
    expect($("[data-enviar-agora]")).toBeNull();
    expect($("[data-acoes-agendamento]")).toBeNull();
    expect($("[data-sem-email]")?.textContent).toContain("Configurações › E-mail");
    act(() => root?.unmount()); caixa?.remove();
    await tela({ inicial: [{ ...AG, podeEditar: false }, { ...AG, id: "a2" }] });
    expect($("[data-enviar-agora='a1']")).toBeNull();
    expect($("[data-enviar-agora='a2']")).toBeTruthy();
  });
});
