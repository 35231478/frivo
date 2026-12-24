// @vitest-environment happy-dom
/**
 * Agendador de relatórios, a tela (Relatórios › Agendador de relatórios):
 *  - vazio: o convite ("Programe o envio automático de relatórios") com "Novo agendamento", que abre a tela cheia;
 *  - a lista em tabela: Nome, Relatórios, Recorrência, Próximo envio em, Último envio, Criado em; ordem pelo título,
 *    pesquisa, seleção com Excluir em lote e o menu Ações (Editar, Clonar, Pausar, Enviar agora, Histórico, Excluir);
 *  - somente leitura e o agendamento de quem vê mais relatórios: só o histórico; sem e-mail configurado: o aviso;
 *  - o formulário: cada relatório com tipo de período e período, a recorrência com a data do próximo envio ao vivo, a
 *    mensagem do e-mail; o erro do servidor aparece no campo.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { AgendamentoTela, DadosAgendamento, EnvioAgendadoTela, RelatorioAgendavel } from "@/lib/relatorios/agendador";
import { RELATORIOS_AGENDAVEIS } from "@/lib/relatorios/agendador";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const rota = vi.hoisted(() => ({ foi: [] as string[] }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: (u: string) => { rota.foi.push(u); }, replace: () => {}, refresh: () => {}, back: () => {} }), usePathname: () => "/financeiro/agendador", useSearchParams: () => new URLSearchParams(),
}));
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
  rota.foi = []; avisos.perguntas = []; avisos.toasts = []; avisos.confirmou = true;
  vi.unstubAllGlobals();
});
const esperar = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector<T>(s);
const $$ = (s: string) => [...document.body.querySelectorAll<HTMLElement>(s)];
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json" } });
function digitar(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, valor: string) {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, valor);
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
}

const ENVIO: EnvioAgendadoTela = {
  id: "v1", periodo: "Novembro de 2026", situacao: "PARCIAL", destinatarios: ["renata@contabil.exemplo"], arquivos: ["dre-2026-11.pdf", "recebimentos-2026-11.pdf"],
  tamanho: 420 * 1024, pendencias: ["Margem: Rui não tem acesso a este relatório"], erro: null, automatico: true, enviadoPor: null, criadoEm: "2026-12-01T09:51:00.000Z",
};
const AG: AgendamentoTela = {
  id: "a1", nome: "Fechamento do mês", itens: [{ relatorio: "dre", periodo: "mes-anterior" }, { relatorio: "baixas", periodo: "ultimos-30" }], formato: "PDF",
  frequencia: "MENSAL", intervalo: 1, diaSemana: null, diasSemana: [], diaMes: 1, modoMes: null, semanaMes: null, mesAno: null, inicio: null, mensagem: null,
  destinatarios: ["renata@contabil.exemplo", "socia@climatotal.exemplo"], nomes: { dre: "DRE Gerencial", baixas: "Análise de pagamentos e recebimentos" },
  criadoEm: "2026-10-05T12:00:00.000Z", ativo: true, responsavel: "Marina", proximo: "2027-01-01", podeEditar: true, envios: [ENVIO],
};
const B: AgendamentoTela = { ...AG, id: "b1", nome: "Contas da semana", frequencia: "SEMANAL", diasSemana: [1, 4], diaMes: null, itens: [{ relatorio: "relacao-contas", periodo: "semana-atual" }], nomes: { "relacao-contas": "Relação de contas" }, proximo: "2026-12-24", criadoEm: "2026-11-20T12:00:00.000Z", envios: [] };
const PARADO: AgendamentoTela = { ...AG, id: "c1", nome: "Balanço", ativo: false, proximo: null, criadoEm: "2026-12-01T12:00:00.000Z", envios: [] };

async function montar(el: any) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(el); });
  await esperar();
}
async function tela(p: Partial<{ inicial: AgendamentoTela[]; somenteLeitura: boolean; emailConfigurado: boolean }> = {}) {
  const { AgendadorRelatorios } = await import("@/components/financeiro/agendador-relatorios");
  await montar(createElement(AgendadorRelatorios, { inicial: p.inicial ?? [], somenteLeitura: p.somenteLeitura ?? false, emailConfigurado: p.emailConfigurado ?? true, hoje: "2026-12-23" }));
}
const linhas = () => $$("tr[data-agendamento]").map((e) => e.dataset.agendamento);
const abrirMenu = async (id: string) => { await clicar($(`tr[data-agendamento] [data-acoes-agendamento='${id}']`)); };

describe("Relatórios › Agendador de relatórios", () => {
  it("vazio: o convite com Novo agendamento; volta para Relatórios", async () => {
    await tela();
    expect($("[data-agendador-vazio]")?.textContent).toContain("Programe o envio automático de relatórios");
    expect($$("[data-novo-agendamento]").map((a) => a.getAttribute("href"))).toEqual(["/financeiro/agendador/novo"]);
    expect($<HTMLAnchorElement>("[data-voltar]")!.getAttribute("href")).toBe("/financeiro/relatorios");
    expect($("[data-sem-email]")).toBeNull();
  });

  it("a tabela: os títulos, o que cada linha mostra, a ordem pelo próximo envio e a troca pelo título", async () => {
    await tela({ inicial: [PARADO, AG, B] });
    expect($$("thead th").map((t) => t.textContent?.trim()).filter(Boolean)).toEqual(expect.arrayContaining(["Nome", "Relatórios", "Recorrência", "Próximo envio em", "Último envio", "Criado em"]));
    expect(linhas()).toEqual(["b1", "a1", "c1"]); // o pausado, sem data, no fim
    const l = $("tr[data-agendamento='a1']")!;
    for (const t of ["Fechamento do mês", "DRE Gerencial, Análise de pagamentos e recebimentos", "Todo mês, no dia 1", "01/01/2027", "01/12/2026", "Enviado em parte", "05/10/2026"]) expect(l.textContent).toContain(t);
    expect($("tr[data-agendamento='b1']")!.textContent).toContain("Toda semana, segunda-feira e quinta-feira");
    expect($("tr[data-agendamento='b1'] [data-proximo]")!.textContent).toBe("Amanhã");
    expect($("tr[data-agendamento='c1'] [data-proximo]")!.textContent).toBe("Pausado");
    const { ordenarAgendamentos } = await import("@/components/financeiro/agendador-relatorios");
    const ids = (por: any, dir: any) => ordenarAgendamentos([AG, B, PARADO], por, dir).map((a) => a.id);
    expect([ids("nome", "asc"), ids("nome", "desc"), ids("criadoEm", "desc"), ids("proximo", "desc")]).toEqual([["c1", "b1", "a1"], ["a1", "b1", "c1"], ["c1", "b1", "a1"], ["a1", "b1", "c1"]]);
  });

  it("a pesquisa acha pelo nome, pelo relatório e pelo destinatário, sem ligar para acento", async () => {
    await tela({ inicial: [AG, B, PARADO] });
    const campo = $<HTMLInputElement>("input[aria-label='Pesquisar agendamentos'], input[type='search']")!;
    await act(async () => { digitar(campo, "balanco"); });
    expect(linhas()).toEqual(["c1"]);
    await act(async () => { digitar(campo, "relação de contas"); });
    expect(linhas()).toEqual(["b1"]);
    await act(async () => { digitar(campo, "nada disso"); });
    expect($("[data-pesquisa-vazia]")?.textContent).toContain("Nenhum resultado para “nada disso”.");
  });

  it("Ações: Editar e Clonar abrem a tela cheia; Pausar troca a linha; Histórico abre os envios", async () => {
    const pedidos: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => { pedidos.push({ url, metodo: init.method, corpo: JSON.parse(init.body) }); return json({ agendamento: { ...AG, ativo: false, proximo: null } }); }));
    await tela({ inicial: [AG] });
    await abrirMenu("a1");
    expect($$("[data-item]").map((e) => e.dataset.item)).toEqual(["editar", "clonar", "ativo", "enviar", "historico", "excluir"]);
    expect($("[data-item='editar']")!.getAttribute("href")).toBe("/financeiro/agendador/a1");
    expect($("[data-item='clonar']")!.getAttribute("href")).toBe("/financeiro/agendador/novo?copiar=a1");
    await clicar($("[data-item='ativo']"));
    expect(pedidos).toEqual([{ url: "/api/relatorios/agendamentos/a1", metodo: "PATCH", corpo: { ativo: false } }]);
    expect($("[data-proximo]")?.textContent).toBe("Pausado");
    await abrirMenu("a1");
    await clicar($("[data-item='historico']"));
    const e = $("[data-envio='v1']")!;
    for (const t of ["Novembro de 2026", "Enviado em parte", "01/12/2026 às 06:51 (automático) · 2 arquivos · 420 KB", "Margem: Rui não tem acesso a este relatório"]) expect(e.textContent).toContain(t);
  });

  it("Enviar agora: pergunta antes (cancelar não envia); confirmado, o envio vai para o topo do histórico", async () => {
    const pedidos: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => {
      pedidos.push({ url, corpo: JSON.parse(init.body) });
      return json({ envio: { ...ENVIO, id: "v2", situacao: "ENVIADO", pendencias: [], automatico: false, enviadoPor: "Marina", criadoEm: "2026-12-22T13:00:00.000Z" } }, 201);
    }));
    await tela({ inicial: [AG] });
    avisos.confirmou = false;
    await abrirMenu("a1"); await clicar($("[data-item='enviar']"));
    expect(avisos.perguntas[0]).toMatchObject({ titulo: "Enviar agora", confirmarTexto: "Enviar", mensagem: 'Enviar "Fechamento do mês" para 2 destinatários? O período conta de hoje.' });
    expect(pedidos).toEqual([]);
    avisos.confirmou = true;
    await abrirMenu("a1"); await clicar($("[data-item='enviar']"));
    expect(pedidos).toEqual([{ url: "/api/relatorios/agendamentos/a1", corpo: { acao: "enviar" } }]);
    expect(avisos.toasts).toContain("Relatórios enviados.");
    await abrirMenu("a1"); await clicar($("[data-item='historico']"));
    expect($$("[data-envio]").map((e) => e.dataset.envio)).toEqual(["v2", "v1"]);
  });

  it("seleção: marca dois, a barra conta e exclui de uma vez; cancelar não exclui", async () => {
    const pedidos: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => { pedidos.push({ url, metodo: init.method, corpo: JSON.parse(init.body) }); return json({ excluidos: 2 }); }));
    await tela({ inicial: [AG, B, PARADO] });
    expect($("[data-barra-selecao]")).toBeNull();
    for (const id of ["a1", "c1"]) await clicar($(`tr[data-agendamento='${id}'] input[type='checkbox'], tr[data-agendamento='${id}'] [role='checkbox']`));
    expect($("[data-barra-selecao]")?.textContent).toContain("2 selecionados");
    avisos.confirmou = false;
    await clicar($("[data-excluir-selecionados]"));
    expect(pedidos).toEqual([]);
    avisos.confirmou = true;
    await clicar($("[data-excluir-selecionados]"));
    expect(avisos.perguntas.at(-1)).toMatchObject({ titulo: "Excluir 2 agendamentos", perigo: true });
    expect(pedidos).toEqual([{ url: "/api/relatorios/agendamentos", metodo: "DELETE", corpo: { ids: ["a1", "c1"] } }]);
    expect(linhas()).toEqual(["b1"]);
    expect($("[data-barra-selecao]")).toBeNull();
  });

  it("somente leitura ou sem ver todos os relatórios: só o histórico; sem e-mail, o aviso e nada sai", async () => {
    await tela({ inicial: [AG], somenteLeitura: true, emailConfigurado: false });
    expect($("[data-novo-agendamento]")).toBeNull();
    expect($("tr input[type='checkbox']")).toBeNull();
    expect($("[data-sem-email]")?.textContent).toContain("nada sai");
    await abrirMenu("a1");
    expect($$("[data-item]").map((e) => e.dataset.item)).toEqual(["historico"]);
    act(() => root!.unmount()); document.body.innerHTML = "";
    await tela({ inicial: [{ ...AG, podeEditar: false }, B] });
    await abrirMenu("a1");
    expect($$("[data-item]").map((e) => e.dataset.item)).toEqual(["historico"]);
  });
});

describe("Novo agendamento e Editar agendamento", () => {
  const NOVO: DadosAgendamento = {
    nome: "", itens: [], formato: "PDF", frequencia: "MENSAL", intervalo: 1, diaSemana: 1, diasSemana: [1], diaMes: 1, modoMes: "DIA", semanaMes: 1, mesAno: 1, inicio: "2026-12-24", mensagem: "", destinatarios: [],
  };
  async function form(p: Partial<{ inicial: DadosAgendamento; id: string | null; agendaveis: RelatorioAgendavel[] }> = {}) {
    const { AgendamentoForm } = await import("@/components/financeiro/agendamento-form");
    const { TelaCheia } = await import("@/components/ui/tela-cheia");
    await montar(createElement(TelaCheia, { titulo: "Novo agendamento", lista: "/financeiro/agendador" } as any,
      createElement(AgendamentoForm, { inicial: p.inicial ?? NOVO, id: p.id ?? null, agendaveis: p.agendaveis ?? [...RELATORIOS_AGENDAVEIS], desde: "2026-12-24" })));
  }
  const campo = <T extends Element = HTMLSelectElement>(n: string, i = 0) => $$(`[data-campo='${n}']`)[i] as unknown as T;
  const muda = async (n: string, v: string, i = 0) => { await act(async () => { digitar(campo<any>(n, i), v); }); };
  const faixa = () => $("[data-proximo-envio]")!.textContent;

  it("três blocos; cada relatório com o seu período; a faixa acompanha a recorrência; manda o escolhido", async () => {
    const pedidos: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => { pedidos.push({ url, metodo: init.method, corpo: JSON.parse(init.body) }); return json({ agendamento: AG }, 201); }));
    await form();
    expect($$("[data-bloco]").map((e) => e.dataset.bloco)).toEqual(["relatorios", "recorrencia", "envio"]);
    expect($("[data-salvar-agendamento]")?.textContent).toBe("Ativar agendamento");
    expect(faixa()).toBe("Todo mês, no dia 1. Próximo envio: sexta-feira, 01/01/2027, de manhã.");

    await muda("relatorio", "baixas");
    expect([campo("tipoPeriodo").value, campo("periodo").value]).toEqual(["MES", "mes-anterior"]);
    await muda("tipoPeriodo", "INTERVALO");
    expect([...campo("periodo").options].map((o) => o.value)).toEqual(["ultimos-7", "ultimos-30", "proximos-7", "proximos-30"]);
    await muda("periodo", "proximos-7");
    await clicar($("[data-adicionar-relatorio]"));
    await muda("relatorio", "inadimplentes", 1); // posição do dia: sem período
    expect($$("[data-campo='periodo']")).toHaveLength(1);
    expect($$("[data-nota-periodo]").at(-1)!.textContent).toMatch(/dia do envio/i);

    await muda("frequencia", "SEMANAL");
    await muda("intervalo", "2");
    await clicar($("[data-dia-semana='4']"));
    expect(faixa()).toBe("A cada 2 semanas, segunda-feira e quinta-feira. Próximo envio: quinta-feira, 24/12/2026, de manhã.");
    await muda("intervalo", "");
    expect(faixa()).toBe("Informe um número de 1 a 52.");
    await muda("intervalo", "2");

    await muda("nome", "Recebimentos");
    await muda("mensagem", "Segue.");
    const email = $<HTMLInputElement>("[data-bloco='envio'] input:not([data-campo])")!;
    await act(async () => { digitar(email, "renata@contabil.exemplo"); email.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    await clicar($("[data-salvar-agendamento]"));
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0]).toMatchObject({ url: "/api/relatorios/agendamentos", metodo: "POST", corpo: {
      nome: "Recebimentos", itens: [{ relatorio: "baixas", periodo: "proximos-7" }, { relatorio: "inadimplentes", periodo: "mes-anterior" }],
      formato: "PDF", frequencia: "SEMANAL", intervalo: 2, diasSemana: [1, 4], inicio: "2026-12-24", mensagem: "Segue.", destinatarios: ["renata@contabil.exemplo"],
    } });
    expect(avisos.toasts).toContain("Agendamento ativado.");
  });

  it("mês pela semana e ano: a faixa mostra a data", async () => {
    await form();
    await muda("modoMes", "SEMANA"); await muda("semanaMes", "5"); await muda("diaSemana", "5");
    expect(faixa()).toBe("Todo mês, na última sexta-feira. Próximo envio: sexta-feira, 25/12/2026, de manhã.");
    await muda("frequencia", "ANUAL"); await muda("modoMes", "DIA"); await muda("diaMes", "31"); await muda("mesAno", "3");
    expect(faixa()).toBe("Todo ano, no dia 31 de março. Próximo envio: quarta-feira, 31/03/2027, de manhã.");
  });

  it("e-mail que não é de usuário da empresa: avisa quais antes de gravar; Voltar não grava, confirmar grava", async () => {
    const corpos: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: any) => {
      const c = JSON.parse(init.body); corpos.push(c.conferirDestinatarios);
      return c.conferirDestinatarios ? json({ erro: "x", deFora: ["fora@contabil.exemplo"] }, 409) : json({ agendamento: AG }, 201);
    }));
    await form({ inicial: { ...NOVO, nome: "Fechamento", itens: AG.itens } });
    avisos.confirmou = false;
    await clicar($("[data-salvar-agendamento]"));
    expect(corpos).toEqual([true]);
    expect(avisos.perguntas[0]).toMatchObject({ titulo: "E-mail fora da empresa", confirmarTexto: "Ativar agendamento", cancelarTexto: "Voltar" });
    expect(avisos.perguntas[0].mensagem).toContain("fora@contabil.exemplo");
    expect(avisos.toasts).toEqual([]);
    expect($("[data-erro-agendamento]")).toBeNull();
    avisos.confirmou = true;
    await clicar($("[data-salvar-agendamento]"));
    expect(corpos).toEqual([true, true, false]);
    expect(avisos.toasts).toContain("Agendamento ativado.");
  });

  it("o erro do servidor aparece no campo e no rodapé; editar usa PATCH e Salvar agendamento", async () => {
    const pedidos: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => { pedidos.push([url, init.method]); return json({ erro: "Confira os campos.", campos: { destinatarios: "Informe ao menos um e-mail.", relatorios: "Escolha ao menos um relatório." } }, 400); }));
    await form({ id: "a1", inicial: { ...NOVO, nome: "Fechamento", itens: AG.itens } });
    expect($("[data-salvar-agendamento]")?.textContent).toBe("Salvar agendamento");
    expect($$("[data-item-agendado]").map((e) => e.dataset.itemAgendado)).toEqual(["dre", "baixas"]);
    await clicar($$("[data-remover-item]")[0]);
    expect($$("[data-item-agendado]").map((e) => e.dataset.itemAgendado)).toEqual(["baixas"]);
    await clicar($("[data-salvar-agendamento]"));
    expect(pedidos).toEqual([["/api/relatorios/agendamentos/a1", "PATCH"]]);
    expect($("[data-bloco='envio']")?.textContent).toContain("Informe ao menos um e-mail.");
    expect($("[data-erro-relatorios]")?.textContent).toBe("Escolha ao menos um relatório.");
    expect($("[data-erro-agendamento]")?.textContent).toBe("Confira os campos.");
  });

  it("só oferece o que a pessoa vê, por grupo, com os personalizados no fim", async () => {
    const agendaveis: RelatorioAgendavel[] = [...RELATORIOS_AGENDAVEIS.filter((r) => ["baixas", "relacao-contas"].includes(r.id)), { ...RELATORIOS_AGENDAVEIS[0], id: "personalizado:p1", nome: "Só a pagar", grupo: "Personalizados" }];
    await form({ agendaveis });
    expect([...campo("relatorio").options].map((o) => o.value)).toEqual(["", "baixas", "relacao-contas", "personalizado:p1"]);
    expect([...campo("relatorio").querySelectorAll("optgroup")].at(-1)!.label).toBe("Personalizados");
  });
});
