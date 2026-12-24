// @vitest-environment happy-dom
/**
 * REEMBOLSO PRONTO PARA PAGAR — as telas do ESCRITÓRIO num DOM de verdade (as regras estão em reembolso-regras e o
 * servidor em reembolso-pg; dados fictícios):
 *  - Financeiro › Despesas de campo: filtros na URL da consulta; o contexto e os sinais na linha; a com sinal fica fora
 *    da marcação em massa; a barra de massa (aprovar, recusar com motivo); a gaveta "Detalhes"; a prévia do reembolso
 *    na aprovação; antecipar só com a permissão (na aprovação e na aprovada), sempre com motivo;
 *  - Configurações › Despesas e reembolso: as opções de "Quando reembolsar", a prévia "Aprovado hoje: reembolso em
 *    dd/mm", só leitura sem Fluxo de caixa e o JSON enviado ao salvar;
 *  - a conta a pagar do reembolso: o favorecido (link da ficha), o destino inteiro × mascarado, os dados pendentes;
 *  - o fechamento: a coluna "Reembolsos (não é remuneração)" fora do Total;
 *  - os alvos de toque (44 px).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { chaveHojeBR } from "@/lib/fuso";
import { diaDoReembolso, REEMBOLSO_PADRAO } from "@/lib/reembolso/config";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
// A URL de verdade da tela: router.replace muda os parâmetros e a tela relê (os filtros vivem na URL, FIN-90)
const nav = vi.hoisted(() => {
  const subs = new Set<() => void>();
  const estado = { sp: new URLSearchParams() };
  const ir = (url: string) => { estado.sp = new URLSearchParams(url.split("?")[1] ?? ""); subs.forEach((f) => f()); };
  return { estado, subs, ir };
});
vi.mock("next/navigation", async () => {
  const React = await import("react");
  return {
    useRouter: () => ({ refresh: vi.fn(), push: nav.ir, replace: nav.ir }), usePathname: () => "/financeiro/despesas-campo",
    useSearchParams: () => React.useSyncExternalStore((f: () => void) => { nav.subs.add(f); return () => { nav.subs.delete(f); }; }, () => nav.estado.sp),
  };
});
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: ({ href, children, ...resto }: any) => React.createElement("a", { href, ...resto }, children) };
});
const avisos = vi.hoisted(() => ({ toast: (() => {}) as any }));
vi.mock("@/components/ui/avisos", async (o) => {
  const { vi: v } = await import("vitest");
  avisos.toast = v.fn();
  return { ...(await o<object>()), toast: (...a: unknown[]) => avisos.toast(...a), confirmar: v.fn(async () => true) };
});

let root: Root | undefined; let caixa: HTMLDivElement | undefined;
let pedidos: { url: string; metodo: string; corpo: any }[];
let respostas: Record<string, { status: number; corpo: unknown }>;
let lista: any[];
/** As excluídas (filtro "Excluídas"), como a rota devolve */
let excluidas: any[];
/** Os números dos cards (FIN-90), como a rota devolve */
function situacoesDe(l: any[]) {
  const s = (f: (d: any) => boolean) => ({ q: l.filter(f).length, v: l.filter(f).reduce((a, d) => a + d.valor, 0) });
  return {
    PENDENTE: s((d) => d.status === "PENDENTE"), APROVADA: s((d) => d.status === "APROVADA"), RECUSADA: s((d) => d.status === "RECUSADA"), TODAS: s(() => true),
    aReembolsar: l.filter((d) => d.status === "PENDENTE" && d.pagamento === "PROPRIO").reduce((a, d) => a + d.valor, 0),
  };
}

beforeEach(() => {
  pedidos = []; respostas = {}; lista = []; excluidas = [];
  nav.estado.sp = new URLSearchParams();
  avisos.toast.mockClear?.();
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const u = String(entrada); const metodo = init?.method ?? "GET";
    pedidos.push({ url: u, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    const r = respostas[`${metodo} ${u}`]
      ?? (metodo === "GET" && u.startsWith("/api/despesas-campo?") ? { status: 200, corpo: { despesas: lista, total: lista.length, qtdExcluidas: excluidas.length, excluidas, situacoes: situacoesDe(lista) } } : undefined)
      ?? (u === "/api/despesas-campo/categorias" ? { status: 200, corpo: CATS } : undefined)
      ?? (u === "/api/tecnicos" ? { status: 200, corpo: [{ id: "t1", nome: "Ana Lima" }, { id: "t2", nome: "Bruno Reis" }] } : undefined)
      ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root!.unmount()); caixa?.remove(); root = undefined; vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const $ = <T extends Element = HTMLElement>(s: string) => (document.body.querySelector(s) as T | null);
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | string | null | undefined) => { const alvo = typeof el === "string" ? $(el) : el; expect(alvo, String(el)).toBeTruthy(); await act(async () => { (alvo as HTMLElement).click(); }); await esperar(); };
async function digitar(alvo: string | Element, valor: string) {
  const el = (typeof alvo === "string" ? $(alvo) : alvo) as HTMLInputElement | HTMLTextAreaElement; expect(el, String(alvo)).toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, valor); el.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function escolher(alvo: string | Element, valor: string) {
  const el = (typeof alvo === "string" ? $(alvo) : alvo) as HTMLSelectElement; expect(el, String(alvo)).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, valor); el.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
async function montar(elemento: React.ReactElement) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(elemento); });
  await esperar();
}
const responder = (chave: string, corpo: unknown, status = 200) => { respostas[chave] = { status, corpo }; };
const posts = (parte = "") => pedidos.filter((p) => p.metodo !== "GET" && p.url.includes(parte));
const ultimaLista = () => pedidos.filter((p) => p.url.startsWith("/api/despesas-campo?")).at(-1)!.url;
const dmA = (d: string) => d.split("-").reverse().join("/");
const alvo44 = (el: Element | null) => !!el && /min-h-\[44px\]/.test(el.getAttribute("class") ?? "");

const CATS = { mapa: {}, ativas: [{ id: "cfC", nome: "Combustível" }, { id: "cfV", nome: "Veículos" }], efetivas: { COMBUSTIVEL: "cfC", PEDAGIO: null, ESTACIONAMENTO: null, ALIMENTACAO: null, HOSPEDAGEM: null, MATERIAL: null, OUTROS: null } };
const SEM_OS = { id: "SEM_OS", texto: "Sem OS", detalhe: "Lançada fora de uma OS." };
const DUP = { id: "POSSIVEL_DUPLICADA", texto: "Possível duplicada", detalhe: "Outra de Estacionamento no mesmo valor, no mesmo dia." };
const ctx = (x: Record<string, unknown> = {}) => ({
  colaborador: { id: "t1", nome: "Ana Lima", equipe: "Campo" },
  os: { id: "osA", numero: "OS-R1", cliente: "Hospital (fictício)", unidade: "Matriz", cidade: "Belo Horizonte/MG", contrato: "CT-9" },
  atividade: { titulo: "Preventiva", status: "EM_ANDAMENTO", iniciadaEm: "2026-11-28T12:00:00.000Z", concluidaEm: null, pausas: 1 },
  lancadaEm: "2026-11-28T13:00:00.000Z", momento: "Lançada durante a atividade", distancia: "1,2 km da OS", temFoto: true,
  destino: "PIX (CPF) ***.982.247-** · titular Ana Lima", semDadosPagamento: false, sinais: [], ...x,
});
const D = (x: Record<string, unknown> = {}) => ({
  id: "d1", colaborador: "Ana Lima", categoria: "COMBUSTIVEL", categoriaNome: "Combustível", valor: 100, data: "2026-11-28", pagamento: "PROPRIO", descricao: null,
  os: { id: "osA", numero: "OS-R1" }, status: "PENDENTE", motivoRecusa: null, decididoPor: null, decididoEm: null, contaPagar: null, criadoEm: "2026-11-28T13:00:00.000Z",
  correcoes: [], reembolso: null, antecipacao: null, contexto: ctx(), ...x,
});
const REEMB = (x: Record<string, unknown> = {}) => ({ id: "cp9", numero: "CP-9", status: "PENDENTE", tipo: "AGRUPADO", dia: "2026-12-07", dadosPendentes: false, ...x });
const APROVADA = (x: Record<string, unknown> = {}) => D({ id: "d3", status: "APROVADA", decididoPor: "Ana Escritório", decididoEm: "2026-11-28T15:00:00.000Z", reembolso: REEMB(), ...x });

async function abrirDespesas(props: { podeDecidir?: boolean; podeAnteciparReembolso?: boolean; podeGerir?: boolean; verFinanceiro?: boolean } = {}) {
  const { DespesasCampoView } = await import("@/components/financeiro/despesas-campo-view");
  await montar(createElement(DespesasCampoView, { ...props, podeDecidir: props.podeDecidir ?? true }));
}

/* ───────── Financeiro › Despesas de campo ───────── */

describe("Despesas de campo para quem só aprova (24/12: o Supervisor, sem o financeiro)", () => {
  const SO_APROVA = { podeDecidir: true, podeGerir: false, verFinanceiro: false };
  const GESTAO = "[data-menu-despesas],[data-reabrir-despesa],[data-desaprovar],[data-gaveta-excluir],[data-gaveta-corrigir],[data-gaveta-reabrir],[data-gaveta-desaprovar],a[href^='/financeiro/'],a[href^='/configuracoes']";
  it("Aprovar e Recusar à vista; nada que o servidor recusaria (menu, excluir, corrigir, reabrir, link do financeiro)", async () => {
    lista = [D({ podeCorrigir: true }), D({ id: "d2", status: "RECUSADA", motivoRecusa: "Sem nota" }), APROVADA()];
    await abrirDespesas(SO_APROVA);
    expect([$$("[data-aprovar]").length, $$("[data-recusar]").length]).toEqual([1, 1]);
    expect($$(GESTAO).map((e) => e.outerHTML.slice(0, 90))).toEqual([]);
    expect(texto($("[data-conta-reembolso]"))).toContain("CP-9");
    // As categorias são do financeiro: nem o pedido sai (voltaria 403)
    expect(pedidos.some((p) => p.url.includes("/categorias"))).toBe(false);
    for (const id of ["d1", "d2", "d3"]) {
      await clicar(`[data-despesa-campo=${id}] [data-ver-detalhes]`);
      expect($$(GESTAO).map((e) => e.outerHTML.slice(0, 90))).toEqual([]);
      await clicar($("[role=dialog] [aria-label='Fechar']"));
    }
  });
  it("a própria despesa: sem Aprovar na lista nem na gaveta, fora da marcação em massa, com o porquê; a do colega segue", async () => {
    lista = [D({ propria: true }), D({ id: "d2" })];
    await abrirDespesas(SO_APROVA);
    const aprovar = (id: string) => $$(`[data-despesa-campo=${id}] [data-aprovar]`).length;
    expect([aprovar("d1"), aprovar("d2")]).toEqual([0, 1]);
    expect([$("[data-marcar=d1]"), !!$("[data-marcar=d2]")]).toEqual([null, true]);
    expect(texto($("[data-despesa-campo=d1] [data-despesa-propria]"))).toBe("Despesa própria: a aprovação é de outra pessoa.");
    expect($$("[data-despesa-propria]")).toHaveLength(1);
    await clicar("[data-marcar-todas]"); await clicar("[data-aprovar-massa]");
    expect(posts("/lote")[0].corpo.ids).toEqual(["d2"]);
    await clicar("[data-despesa-campo=d1] [data-ver-detalhes]");
    expect($("[data-gaveta-aprovar]")).toBeNull();
  });
  it("aprovar pela tela: a prévia sem a escolha de categoria, e a aprovação sai", async () => {
    lista = [D()];
    responder("GET /api/despesas-campo/d1/previa", { quando: "SEMANAL", dia: "2026-12-28", agrupa: false, destino: "Dados de pagamento do cadastro", semDadosPagamento: false, grupo: null });
    await abrirDespesas(SO_APROVA);
    await clicar("[data-aprovar]");
    expect($("[data-categoria-financeira]")).toBeNull();
    await clicar("[data-confirmar-aprovar]");
    expect(posts("/aprovar").map((p) => p.url)).toEqual(["/api/despesas-campo/d1/aprovar"]);
  });
  it("paga pela empresa: escolhe a conta que pagou, sem a lista de categorias (que não viria)", async () => {
    lista = [D({ pagamento: "EMPRESA" })];
    responder("GET /api/despesas-campo/d1/previa", { empresa: { dia: "2026-11-28", meio: null, contas: [{ id: "cb1", nome: "Caixa", tipo: "CAIXA" }], sugerida: "cb1", centros: [], centroPadrao: null } });
    await abrirDespesas(SO_APROVA);
    await clicar("[data-aprovar]");
    expect($("[data-conta-que-pagou]")).toBeTruthy();
    expect($("[data-categoria-financeira]")).toBeNull();
    await clicar("[data-confirmar-aprovar]");
    expect(posts("/aprovar")[0].corpo).toEqual({ contaBancariaId: "cb1", centroCustoId: null });
  });
});

describe("Despesas de campo: filtros, contexto e sinais", () => {
  it("cada filtro vai para a consulta (colaborador, OS, período, categoria, sinal) e 'Limpar filtros' volta ao padrão", async () => {
    await abrirDespesas();
    expect(ultimaLista()).toBe("/api/despesas-campo?status=PENDENTE");
    expect(texto($("[data-vazio]"))).toBe("Nenhuma despesa esperando aprovação.");
    // FIN-90: a barra das outras listas — período (padrão: todo o período), número da OS e "Mais filtros"
    expect(texto($("[data-periodo-rotulo-tela]"))).toBe("Data da despesa");
    expect(texto($("[data-mes-rotulo]"))).toBe("Todo o período");
    expect($("[data-filtro-colaborador]")).toBeNull(); // os controles soltos de antes saíram
    // o colaborador é uma escolha com busca (BuscaSelect, com teste próprio): aqui, pela URL
    await act(async () => { nav.ir("/financeiro/despesas-campo?colaborador=t1"); });
    await esperar();
    expect(ultimaLista()).toBe("/api/despesas-campo?status=PENDENTE&colaborador=t1");
    await digitar('[data-filtro="os"]', " R1 ");
    await act(async () => { await new Promise((r) => setTimeout(r, 350)); }); // a busca espera a digitação parar
    await esperar();
    expect(ultimaLista()).toBe("/api/despesas-campo?status=PENDENTE&colaborador=t1&os=R1");
    // período personalizado na barra de período
    await clicar("[data-periodo-menu]");
    await clicar("[data-alternar-periodo]");
    await digitar('[data-intervalo] [aria-label="De"]', "01/11/2026");
    await digitar('[data-intervalo] [aria-label="Até"]', "30/11/2026");
    await clicar("[data-aplicar-intervalo]");
    // categoria e alerta (FIN-93: "Todas / Com alerta / Sem alerta") no "Mais filtros"
    await clicar("[data-mais-filtros]");
    await clicar('[data-filtro-opcao="categoria"]');
    await escolher('select[data-filtro="categoria"]', "ESTACIONAMENTO");
    await clicar("[data-mais-filtros]");
    await clicar('[data-filtro-opcao="sinal"]');
    expect($$('select[data-filtro="sinal"] option').map((o) => o.textContent)).toEqual(["Todas", "Com alerta", "Sem alerta"]);
    await escolher('select[data-filtro="sinal"]', "com");
    expect(ultimaLista()).toBe("/api/despesas-campo?status=PENDENTE&colaborador=t1&os=R1&categoria=ESTACIONAMENTO&sinal=com&de=2026-11-01&ate=2026-11-30");
    expect(texto($("[data-vazio]"))).toBe("Nenhuma despesa com estes filtros.Limpar filtros");
    // "Limpar filtros" tira os filtros e a busca; o período fica (é navegação, o padrão das listas)
    await clicar("[data-limpar-filtros]");
    expect(ultimaLista()).toBe("/api/despesas-campo?status=PENDENTE&de=2026-11-01&ate=2026-11-30");
    expect($<HTMLButtonElement>("[data-limpar-filtros]")!.disabled).toBe(true);
    // a situação (cards) continua mandando
    await clicar('[data-card="APROVADA"]');
    expect(ultimaLista()).toBe("/api/despesas-campo?status=APROVADA&de=2026-11-01&ate=2026-11-30");
  });

  it("o filtro Reembolso vai para as aprovadas, com o vazio de cada lado", async () => {
    await abrirDespesas();
    await clicar("[data-mais-filtros]");
    await clicar('[data-filtro-opcao="reembolso"]');
    expect($$('select[data-filtro="reembolso"] option').map((o) => o.textContent)).toEqual(["Todos", "A pagar", "Pago"]);
    await escolher('select[data-filtro="reembolso"]', "a-pagar");
    expect(ultimaLista()).toBe("/api/despesas-campo?status=APROVADA&reembolso=a-pagar");
    expect(texto($("[data-vazio]"))).toBe("Nenhum reembolso a pagar.Limpar filtros");
    await clicar("[data-limpar-filtros]");
    expect(ultimaLista()).toBe("/api/despesas-campo?status=PENDENTE");
  });

  it("a linha traz o contexto (equipe, cliente/cidade, momento) e os sinais; a com sinal não entra na marcação em massa", async () => {
    lista = [D(), D({ id: "d2", categoria: "ESTACIONAMENTO", categoriaNome: "Estacionamento", valor: 33, os: null, contexto: ctx({ os: null, atividade: null, momento: "Fora de uma atividade", distancia: null, sinais: [SEM_OS, DUP] }) })];
    await abrirDespesas();
    const l1 = $("[data-despesa-campo=d1]")!, l2 = $("[data-despesa-campo=d2]")!;
    expect([l1.getAttribute("data-com-sinal"), l2.getAttribute("data-com-sinal")]).toEqual(["nao", "sim"]);
    expect(texto(l1.querySelector(".font-semibold"))).toBe("Ana Lima");
    expect(texto(l1.querySelector(".text-xs.text-ink-muted"))).toBe("Campo");
    expect(texto(l1)).toContain("Combustível");
    expect(texto(l1)).toContain("28/11/2026 · Do bolso do colaborador · OS-R1 · Hospital (fictício) (Belo Horizonte/MG)");
    expect(texto(l1.querySelector("[data-momento]"))).toBe("Lançada durante a atividade · 1,2 km da OS");
    expect(l1.querySelector("[data-sinais]")).toBeNull();
    expect($$("[data-despesa-campo=d2] [data-sinal]").map((s) => [s.getAttribute("data-sinal"), texto(s), s.getAttribute("title")])).toEqual([
      ["SEM_OS", "Sem OS", "Lançada fora de uma OS."], ["POSSIVEL_DUPLICADA", "Possível duplicada", DUP.detalhe],
    ]);
    // a marcação: a com sinal fica desligada e diz por quê
    const c1 = $<HTMLInputElement>("[data-marcar=d1]")!, c2 = $<HTMLInputElement>("[data-marcar=d2]")!;
    expect([c1.disabled, c2.disabled]).toEqual([false, true]);
    expect(c2.getAttribute("aria-label")).toBe("Com alerta: decida esta sozinha");
    expect(texto($("[data-barra-massa]"))).toBe("Marcar a despesa sem alerta");
    // o card "A aprovar" continua contando todas as pendentes
    expect(texto($("[data-card=PENDENTE] [data-card-valor]"))).toBe("R$ 133,00");
    expect(texto($("[data-card=PENDENTE] [data-card-qtd]"))).toBe("(2)");
  });

  it("sem dados de pagamento: a linha avisa que a conta nasce incompleta; sem foto, o Cupom fica desligado", async () => {
    lista = [D({ contexto: ctx({ semDadosPagamento: true, destino: "Sem dados de pagamento", temFoto: false }) })];
    await abrirDespesas();
    expect(texto($("[data-sem-dados-pagamento]"))).toBe("Sem dados de pagamento: a conta fica incompleta.");
    expect($<HTMLButtonElement>("[data-ver-cupom]")!.disabled).toBe(true);
  });
});

describe("Despesas de campo: aprovar e recusar em massa (só as sem sinal)", () => {
  it("marcar todas pega só as sem sinal; aprovar manda os ids ao lote e mostra o que ficou de fora", async () => {
    lista = [D(), D({ id: "d4", valor: 20 }), D({ id: "d2", contexto: ctx({ sinais: [DUP] }) })];
    responder("POST /api/despesas-campo/lote", { feitas: ["d1"], puladas: [{ id: "d4", motivo: "Já decidida (ou não encontrada)." }] });
    await abrirDespesas();
    expect($("[data-aprovar-massa]")).toBeNull(); // nada marcado, sem botões
    await clicar("[data-marcar-todas]");
    expect($$("[data-marcar]").filter((c) => (c as HTMLInputElement).checked).map((c) => c.getAttribute("data-marcar"))).toEqual(["d1", "d4"]);
    expect(texto($("[data-barra-massa] label"))).toBe("2 marcadas");
    await clicar("[data-aprovar-massa]");
    expect(posts("/lote")).toEqual([{ url: "/api/despesas-campo/lote", metodo: "POST", corpo: { ids: ["d1", "d4"], acao: "aprovar" } }]);
    expect(avisos.toast).toHaveBeenCalledWith("1 aprovada · 1 ficaram de fora (Já decidida (ou não encontrada).).", "info");
    expect(ultimaLista()).toBe("/api/despesas-campo?status=PENDENTE"); // recarregou
  });

  it("recusar em massa pede o motivo (3+ letras) e manda o mesmo para todas", async () => {
    lista = [D(), D({ id: "d4" })];
    responder("POST /api/despesas-campo/lote", { feitas: ["d1", "d4"], puladas: [] });
    await abrirDespesas();
    await clicar("[data-marcar=d4]");
    expect(texto($("[data-barra-massa] label"))).toBe("1 marcada");
    await clicar("[data-recusar-massa]");
    expect(texto($('[role="dialog"]'))).toContain("Recusar 1 despesa");
    const ok = () => $<HTMLButtonElement>("[data-confirmar-recusar-massa]")!.disabled;
    expect(ok()).toBe(true);
    await digitar("[data-modal-recusar-massa] textarea", "  ab ");
    expect(ok()).toBe(true);
    await digitar("[data-modal-recusar-massa] textarea", "  Sem cupom legível. ");
    await clicar("[data-confirmar-recusar-massa]");
    expect(posts("/lote")[0].corpo).toEqual({ ids: ["d4"], acao: "recusar", motivo: "Sem cupom legível." });
  });

  it("quem só vê: sem barra de massa, sem marcar, sem aprovar", async () => {
    lista = [D()];
    await abrirDespesas({ podeDecidir: false });
    expect($("[data-barra-massa]")).toBeNull();
    expect($("[data-marcar]")).toBeNull();
    expect($("[data-aprovar]")).toBeNull();
    expect($("[data-ver-detalhes]")).not.toBeNull(); // o contexto todo continua à vista
  });
});

describe("Despesas de campo: a gaveta Detalhes", () => {
  it("o cupom grande, os sinais com o detalhe, a OS completa, a atividade, onde estava e para onde vai o reembolso", async () => {
    lista = [D({ contexto: ctx({ sinais: [SEM_OS] }), correcoes: [{ em: "2026-11-28T14:00:00.000Z", detalhes: "Valor: R$ 110,00 → R$ 100,00" }] })];
    await abrirDespesas();
    await clicar("[data-despesa-campo=d1] [data-ver-detalhes]");
    const g = $("[data-gaveta-despesa=d1]")!;
    expect(g).not.toBeNull();
    expect(g.querySelector("[data-cupom-grande] img")!.getAttribute("src")).toBe("/api/despesas-campo/d1/foto");
    expect(texto(g.querySelector("[data-gaveta-sinais]"))).toContain("Sem OS. Lançada fora de uma OS.");
    expect(texto(g.querySelector('[data-linha="os"] dd'))).toBe("OS-R1 · Hospital (fictício) · Matriz (Belo Horizonte/MG) · contrato CT-9");
    expect(texto(g.querySelector('[data-linha="atividade"] dd'))).toMatch(/^Preventiva · em andamento · início .* · 1 pausa$/);
    expect(texto(g.querySelector('[data-linha="onde"]'))).toContain("Lançada durante a atividade");
    expect(texto(g.querySelector('[data-linha="onde"]'))).toContain("1,2 km da OS (posição do app na hora)");
    expect(texto(g.querySelector('[data-linha="destino"] dd'))).toBe("PIX (CPF) ***.982.247-** · titular Ana Lima");
    expect(texto(g.querySelector("[data-correcoes]"))).toContain("Valor: R$ 110,00 → R$ 100,00");
    // decidir pela gaveta
    expect($("[data-gaveta-aprovar]")).not.toBeNull();
    expect($("[data-gaveta-recusar]")).not.toBeNull();
  });

  it("sem foto: a gaveta diz que falta o cupom (nada de imagem quebrada)", async () => {
    lista = [D({ contexto: ctx({ temFoto: false }) })];
    await abrirDespesas();
    await clicar("[data-ver-detalhes]");
    expect($("[data-cupom-grande]")).toBeNull();
    expect(texto($("[data-gaveta-despesa=d1]"))).toContain("Despesa sem a foto do cupom.");
  });
});

describe("Despesas de campo: a prévia na aprovação e antecipar", () => {
  const PREVIA = { quando: "SALARIO", dia: "2026-12-07", agrupa: true, destino: "PIX (CPF) ***.982.247-** · titular Ana Lima", semDadosPagamento: false, grupo: { id: "cp9", numero: "CP-9", valor: 150.25, despesas: 2 } };

  it("aprovar mostra quando e em que conta o reembolso vai, para onde vai; sem a permissão, não há antecipar", async () => {
    lista = [D()];
    responder("GET /api/despesas-campo/d1/previa", PREVIA);
    responder("POST /api/despesas-campo/d1/aprovar", { contaPagarId: "cp9" });
    await abrirDespesas();
    await clicar("[data-aprovar]");
    expect(texto($("[data-previa-reembolso] p"))).toBe("Junto com o pagamento do salário: reembolso em 07/12/2026, na conta CP-9 (2 despesas, R$ 150,25).");
    expect(texto($("[data-previa-destino]"))).toBe("PIX (CPF) ***.982.247-** · titular Ana Lima");
    expect($("[data-categoria-financeira]")).toBeNull(); // no grupo, a categoria é a do grupo
    expect($("[data-antecipar-na-aprovacao]")).toBeNull();
    await clicar("[data-confirmar-aprovar]");
    expect(posts("/aprovar")).toEqual([{ url: "/api/despesas-campo/d1/aprovar", metodo: "POST", corpo: {} }]); // no grupo, não manda categoria (não muda a do grupo)
    expect(avisos.toast).toHaveBeenCalledWith("Aprovada. Reembolso em 07/12/2026 (com as outras do colaborador).");
  });

  it("conta própria (na aprovação) mostra a categoria; sem dados de pagamento, a prévia avisa", async () => {
    lista = [D()];
    responder("GET /api/despesas-campo/d1/previa", { ...PREVIA, quando: "NA_APROVACAO", dia: "2026-11-29", agrupa: false, grupo: null, semDadosPagamento: true, destino: "Sem dados de pagamento" });
    await abrirDespesas();
    await clicar("[data-aprovar]");
    expect(texto($("[data-previa-reembolso] p"))).toBe("Na aprovação: reembolso em 29/11/2026.");
    expect(texto($("[data-previa-destino]"))).toBe("Sem dados de pagamento: a conta fica incompleta (cadastre o PIX ou a conta na ficha do colaborador).");
    await escolher("[data-categoria-financeira]", "cfV");
    await clicar("[data-confirmar-aprovar]");
    expect(posts("/aprovar")[0].corpo).toEqual({ categoriaId: "cfV" });
  });

  it("com a permissão: antecipar na aprovação pede a data e o motivo e vai junto", async () => {
    lista = [D()];
    responder("GET /api/despesas-campo/d1/previa", PREVIA);
    await abrirDespesas({ podeAnteciparReembolso: true });
    await clicar("[data-aprovar]");
    await clicar("[data-marcar-antecipar]");
    expect($("[data-categoria-financeira]")).not.toBeNull(); // conta própria
    expect($<HTMLInputElement>('[data-modal-aprovar] [aria-label="Data do reembolso antecipado"]')!.value).toBe(dmA(chaveHojeBR()));
    const ok = () => $<HTMLButtonElement>("[data-confirmar-aprovar]")!.disabled;
    expect(ok()).toBe(true);
    await digitar("[data-motivo-antecipar]", " Viagem longa ");
    expect(ok()).toBe(false);
    await clicar("[data-confirmar-aprovar]");
    expect(posts("/aprovar")[0].corpo).toEqual({ categoriaId: "cfC", antecipar: { dia: chaveHojeBR(), motivo: "Viagem longa" } });
  });

  it("na aprovada: 'Antecipar' só com a permissão, só na conta não paga e não antecipada; o modal exige o motivo", async () => {
    lista = [APROVADA(), APROVADA({ id: "d5", reembolso: REEMB({ id: "cpA", numero: "CP-10", tipo: "ANTECIPADO", dia: "2026-11-29" }) }), APROVADA({ id: "d6", reembolso: REEMB({ status: "PAGO_TOTAL" }) }), APROVADA({ id: "d7", pagamento: "EMPRESA", reembolso: null })];
    await abrirDespesas();
    expect($("[data-antecipar]")).toBeNull();
    expect(texto($("[data-despesa-campo=d3] [data-conta-reembolso]"))).toBe("Reembolso: CP-9 · vence 07/12/2026 (com as outras do colaborador)");
    expect(texto($("[data-despesa-campo=d5] [data-conta-reembolso]"))).toBe("Reembolso: CP-10 · vence 29/11/2026 (antecipado)");
    expect(texto($("[data-despesa-campo=d6] [data-conta-reembolso]"))).toBe("Reembolso: CP-9 · pago (com as outras do colaborador)");
    act(() => root!.unmount()); caixa!.remove(); root = undefined;

    responder("POST /api/despesas-campo/d3/antecipar", { contaPagarId: "cpN", tipo: "ANTECIPADO", dia: chaveHojeBR() });
    await abrirDespesas({ podeAnteciparReembolso: true });
    expect($$("[data-antecipar]").map((b) => b.closest("[data-despesa-campo]")!.getAttribute("data-despesa-campo"))).toEqual(["d3"]);
    await clicar("[data-antecipar]");
    expect(texto($("[data-modal-antecipar]"))).toContain("previsto para 07/12/2026");
    const ok = () => $<HTMLButtonElement>("[data-confirmar-antecipar]")!.disabled;
    expect(ok()).toBe(true);
    await digitar("[data-modal-antecipar] [data-motivo-antecipar]", "Gasto alto na viagem");
    expect(ok()).toBe(false);
    await clicar("[data-confirmar-antecipar]");
    expect(posts("/antecipar")).toEqual([{ url: "/api/despesas-campo/d3/antecipar", metodo: "POST", corpo: { dia: chaveHojeBR(), motivo: "Gasto alto na viagem" } }]);
    expect(avisos.toast).toHaveBeenCalledWith(`Reembolso antecipado para ${dmA(chaveHojeBR())}. O colaborador vê no app.`);
  });

  it("a gaveta da aprovada oferece antecipar (com a permissão) e mostra a antecipação já feita", async () => {
    lista = [APROVADA(), APROVADA({ id: "d5", reembolso: REEMB({ tipo: "ANTECIPADO" }), antecipacao: { em: "2026-11-28T16:00:00.000Z", motivo: "Urgente" } })];
    await abrirDespesas({ podeAnteciparReembolso: true });
    await clicar("[data-despesa-campo=d3] [data-ver-detalhes]");
    await clicar("[data-gaveta-antecipar]");
    expect($("[data-modal-antecipar]")).not.toBeNull();
    act(() => root!.unmount()); caixa!.remove(); root = undefined; document.body.innerHTML = "";
    await abrirDespesas({ podeAnteciparReembolso: true });
    await clicar("[data-despesa-campo=d5] [data-ver-detalhes]");
    expect($("[data-gaveta-antecipar]")).toBeNull();
    expect(texto($('[data-linha="antecipacao"]'))).toContain(": Urgente");
  });
});

/* ───────── Paga pela empresa → conta a pagar JÁ PAGA (decisão do dono do produto, 12/12) ───────── */

describe("Despesas de campo: aprovar a paga pela empresa escolhe a conta ou o cartão que pagou", () => {
  const CONTAS = [
    { id: "cbCaixa", nome: "Caixa da loja", tipo: "CAIXINHA" }, { id: "cbBanco", nome: "Inter PJ", tipo: "CORRENTE" },
    { id: "cbCartao", nome: "Visa final 1234", tipo: "CARTAO_CREDITO" },
  ];
  const PREVIA_EMPRESA = { empresa: { dia: "2026-11-28", meio: "CARTAO", contas: CONTAS, sugerida: "cbCartao", centros: [{ id: "cc1", nome: "Campo" }, { id: "cc2", nome: "Obras" }], centroPadrao: "cc1" } };
  const EMPRESA = (x: Record<string, unknown> = {}) => D({ pagamento: "EMPRESA", meio: "CARTAO", contaQuePagou: null, ...x });

  it("o cartão sugerido já vem marcado; a prévia diz que entra na fatura; manda a conta, a categoria e o centro", async () => {
    lista = [EMPRESA()];
    responder("GET /api/despesas-campo/d1/previa", PREVIA_EMPRESA);
    responder("POST /api/despesas-campo/d1/aprovar", { contaPagarId: "cp30" });
    await abrirDespesas();
    await clicar("[data-aprovar]");
    expect($("[data-previa-reembolso]")).toBeNull();
    expect(texto($("[data-meio-do-app]"))).toBe("O técnico marcou: pagou com cartão da empresa.");
    const conta = $<HTMLSelectElement>("[data-conta-que-pagou]")!;
    expect(conta.value).toBe("cbCartao");
    expect([...conta.querySelectorAll("optgroup")].map((g) => g.label)).toEqual(["Caixa", "Contas bancárias", "Cartões de crédito"]);
    expect($<HTMLSelectElement>("[data-centro-custo]")!.value).toBe("cc1");
    expect(texto($("[data-previa-empresa]"))).toBe("A conta a pagar é criada como paga no cartão Visa final 1234, em 28/11/2026: entra na fatura do cartão, com o comprovante. O custo da OS-R1 e a conta são o mesmo registro.");
    await clicar("[data-confirmar-aprovar]");
    expect(posts("/aprovar")).toEqual([{ url: "/api/despesas-campo/d1/aprovar", metodo: "POST", corpo: { contaBancariaId: "cbCartao", categoriaId: "cfC", centroCustoId: "cc1" } }]);
    expect(avisos.toast).toHaveBeenCalledWith("Aprovada. A conta a pagar foi criada como paga em Visa final 1234.");
  });

  it("sem conta sugerida: Aprovar fica desligado até escolher; trocar para o caixa muda a prévia; sem centro vai null", async () => {
    lista = [EMPRESA({ meio: "DINHEIRO" })];
    responder("GET /api/despesas-campo/d1/previa", { empresa: { ...PREVIA_EMPRESA.empresa, meio: "DINHEIRO", sugerida: null, centroPadrao: null } });
    await abrirDespesas();
    await clicar("[data-aprovar]");
    const botao = () => $<HTMLButtonElement>("[data-confirmar-aprovar]")!;
    expect(botao().disabled).toBe(true);
    expect(texto($("[data-previa-empresa]"))).toMatch(/^Escolha a conta ou o cartão que pagou\./);
    await escolher("[data-conta-que-pagou]", "cbCaixa");
    expect(botao().disabled).toBe(false);
    expect(texto($("[data-previa-empresa]"))).toMatch(/^A conta a pagar é criada como paga em Caixa da loja, em 28\/11\/2026, com o comprovante\./);
    await clicar(botao());
    expect(posts("/aprovar")[0].corpo).toEqual({ contaBancariaId: "cbCaixa", categoriaId: "cfC", centroCustoId: null });
  });

  it("sem nenhuma conta financeira: diz onde cadastrar e não aprova", async () => {
    lista = [EMPRESA()];
    responder("GET /api/despesas-campo/d1/previa", { empresa: { ...PREVIA_EMPRESA.empresa, contas: [], sugerida: null } });
    await abrirDespesas();
    await clicar("[data-aprovar]");
    expect(texto($("[data-sem-contas]"))).toBe("Nenhuma conta financeira ativa. Cadastre o caixa, a conta ou o cartão em Contas financeiras.");
    expect($("[data-sem-contas] a")!.getAttribute("href")).toBe("/financeiro/contas-financeiras");
    expect($<HTMLButtonElement>("[data-confirmar-aprovar]")!.disabled).toBe(true);
  });

  it("a gaveta da aprovada mostra quem pagou (meio e conta) e a conta a pagar já paga, com o link", async () => {
    lista = [EMPRESA({ id: "d8", status: "APROVADA", decididoPor: "Ana Escritório", decididoEm: "2026-11-28T15:00:00.000Z", contaQuePagou: "Visa final 1234", contaPagar: { id: "cp30", numero: "CP-30", status: "PAGO_TOTAL" } })];
    await abrirDespesas();
    // Na linha: a conta já paga, não "Reembolso"
    expect(texto($("[data-despesa-campo=d8] [data-conta-reembolso]"))).toBe("Conta a pagar: CP-30 · paga em Visa final 1234");
    await clicar("[data-despesa-campo=d8] [data-ver-detalhes]");
    expect(texto($('[data-linha="quem-pagou"] dd'))).toBe("Pago pela empresa · cartão da empresa · Visa final 1234");
    expect(texto($('[data-linha="conta-empresa"] dd'))).toBe("CP-30 · paga em Visa final 1234");
    expect($('[data-linha="conta-empresa"] a')!.getAttribute("href")).toBe("/financeiro/contas-pagar/cp30");
  });
});

describe("Despesas de campo: desaprovar a aprovada estorna a conta gerada (decisão de 12/12, regra 3)", () => {
  const PAGA = () => D({ pagamento: "EMPRESA", meio: "CARTAO", id: "d8", status: "APROVADA", decididoPor: "Ana Escritório", decididoEm: "2026-11-28T15:00:00.000Z", contaQuePagou: "Visa final 1234", contaPagar: { id: "cp30", numero: "CP-30", status: "PAGO_TOTAL" } });
  const AVISO = "A conta a pagar nº CP-30 já está paga (R$ 100,00 no cartão Visa final 1234). O pagamento será estornado e sai da fatura do cartão.";

  it("conta já paga: mostra o que acontece e o aviso; só desaprova com o motivo e a confirmação do estorno", async () => {
    lista = [PAGA()];
    responder("GET /api/despesas-campo/d8/desaprovar", { impacto: {}, aviso: AVISO, efeito: "A conta a pagar nº CP-30 é cancelada e a despesa volta para \"A aprovar\"." });
    await abrirDespesas();
    const botao = $("[data-despesa-campo=d8] [data-desaprovar]");
    expect(alvo44(botao)).toBe(true);
    await clicar(botao);
    expect(texto($("[data-desaprovar-efeito]"))).toBe("A conta a pagar nº CP-30 é cancelada e a despesa volta para \"A aprovar\".");
    expect(texto($("[data-desaprovar-aviso]"))).toContain(AVISO);
    const confirmar = () => $<HTMLButtonElement>("[data-confirmar-desaprovar]")!;
    expect(confirmar().disabled).toBe(true);
    await digitar("[data-motivo-desaprovar]", "Cupom de outra viagem");
    expect(confirmar().disabled).toBe(true); // falta confirmar o estorno
    await clicar("[data-confirmar-estorno]");
    expect(confirmar().disabled).toBe(false);
    const antes = pedidos.filter((p) => p.url.startsWith("/api/despesas-campo?")).length;
    await clicar(confirmar());
    expect(posts("/desaprovar")).toEqual([{ url: "/api/despesas-campo/d8/desaprovar", metodo: "POST", corpo: { motivo: "Cupom de outra viagem", confirmarEstorno: true } }]);
    expect(avisos.toast).toHaveBeenCalledWith("Desaprovada. O pagamento foi estornado e a despesa voltou para \"A aprovar\".");
    expect($("[data-modal-desaprovar]")).toBeNull();
    expect(pedidos.filter((p) => p.url.startsWith("/api/despesas-campo?")).length).toBeGreaterThan(antes);
  });

  it("reembolso em aberto: sem aviso, basta o motivo; a gaveta também oferece; o erro do servidor aparece", async () => {
    lista = [APROVADA()];
    responder("GET /api/despesas-campo/d3/desaprovar", { impacto: {}, aviso: null, efeito: "A despesa sai da conta a pagar nº CP-9 do reembolso, que fica com a outra despesa (R$ 60,00), e volta para \"A aprovar\"." });
    responder("POST /api/despesas-campo/d3/desaprovar", { erro: "A despesa mudou enquanto a tela estava aberta. Abra de novo." }, 409);
    await abrirDespesas();
    await clicar("[data-despesa-campo=d3] [data-ver-detalhes]");
    await clicar("[data-gaveta-desaprovar]");
    expect($("[data-desaprovar-aviso]")).toBeNull();
    expect(texto($("[data-desaprovar-efeito]"))).toContain("fica com a outra despesa (R$ 60,00)");
    await digitar("[data-motivo-desaprovar]", "Lançada em dobro");
    await clicar("[data-confirmar-desaprovar]");
    expect(posts("/desaprovar").at(-1)!.corpo).toEqual({ motivo: "Lançada em dobro", confirmarEstorno: false });
    expect(avisos.toast).toHaveBeenCalledWith("A despesa mudou enquanto a tela estava aberta. Abra de novo.", "erro");
    expect($("[data-modal-desaprovar]")).not.toBeNull();
  });

  it("sem a conta (falha ao ler): diz o porquê e não deixa desaprovar; quem só vê, nem o botão; a pendente, também não", async () => {
    lista = [PAGA()];
    responder("GET /api/despesas-campo/d8/desaprovar", { erro: "Só uma despesa aprovada pode ser desaprovada." }, 409);
    await abrirDespesas();
    await clicar("[data-despesa-campo=d8] [data-desaprovar]");
    expect(texto($("[data-desaprovar-falhou]"))).toBe("Só uma despesa aprovada pode ser desaprovada.");
    await digitar("[data-motivo-desaprovar]", "Qualquer motivo");
    expect($<HTMLButtonElement>("[data-confirmar-desaprovar]")!.disabled).toBe(true);
    act(() => root!.unmount()); root = undefined; caixa?.remove(); document.body.innerHTML = "";

    lista = [PAGA(), D({ id: "d1" })];
    await abrirDespesas({ podeDecidir: false });
    expect($$("[data-desaprovar]")).toHaveLength(0);
    act(() => root!.unmount()); root = undefined; caixa?.remove(); document.body.innerHTML = "";

    await abrirDespesas();
    expect($("[data-despesa-campo=d1] [data-desaprovar]")).toBeNull();
    expect($("[data-despesa-campo=d8] [data-desaprovar]")).not.toBeNull();
  });
});

describe("Despesas de campo: o escritório exclui a despesa (aprovada: a conta gerada é desfeita)", () => {
  it("a gaveta oferece Excluir (qualquer situação); a aprovada já paga mostra o aviso e pede a confirmação do estorno", async () => {
    lista = [APROVADA({ id: "d3", reembolso: REEMB({ status: "PAGO_TOTAL" }) })];
    responder("GET /api/despesas-campo/d3/excluir", { impacto: {}, aviso: "A conta a pagar nº CP-9 já está paga (R$ 100,00 em Inter PJ). O pagamento será estornado.", efeito: "A conta a pagar nº CP-9 do reembolso é cancelada e a despesa é excluída (sai do custo da OS)." });
    await abrirDespesas();
    await clicar("[data-despesa-campo=d3] [data-ver-detalhes]");
    await clicar("[data-gaveta-excluir]");
    expect($("[data-modal-excluir]")).not.toBeNull();
    expect(texto($("[data-excluir-efeito]"))).toBe("A conta a pagar nº CP-9 do reembolso é cancelada e a despesa é excluída (sai do custo da OS).");
    expect(texto($("[data-excluir-aviso]"))).toContain("já está paga");
    await digitar("[data-motivo-excluir]", "Lançada na OS errada");
    const confirmar = () => $<HTMLButtonElement>("[data-confirmar-excluir]")!;
    expect(confirmar().disabled).toBe(true);
    await clicar("[data-confirmar-estorno]");
    expect(texto(confirmar())).toBe("Excluir");
    await clicar(confirmar());
    expect(posts("/excluir")).toEqual([{ url: "/api/despesas-campo/d3/excluir", metodo: "POST", corpo: { motivo: "Lançada na OS errada", confirmarEstorno: true } }]);
    expect(avisos.toast).toHaveBeenCalledWith("Excluída. O pagamento foi estornado e a despesa saiu do custo da OS.");
    expect($("[data-modal-excluir]")).toBeNull();
    expect($("[data-gaveta-despesa]")).toBeNull();
  });

  it("a pendente: Excluir ao lado de Recusar e Aprovar, sem aviso; quem só vê não tem Excluir", async () => {
    lista = [D({ id: "d1" })];
    responder("GET /api/despesas-campo/d1/excluir", { impacto: {}, aviso: null, efeito: "A despesa é excluída (sai do custo da OS). Ela não tem conta a pagar ligada." });
    await abrirDespesas();
    await clicar("[data-despesa-campo=d1] [data-ver-detalhes]");
    expect($("[data-gaveta-recusar]")).not.toBeNull();
    await clicar("[data-gaveta-excluir]");
    expect($("[data-excluir-aviso]")).toBeNull();
    await digitar("[data-motivo-excluir]", "Teste");
    await clicar("[data-confirmar-excluir]");
    expect(posts("/excluir").at(-1)!.corpo).toEqual({ motivo: "Teste", confirmarEstorno: false });
    expect(avisos.toast).toHaveBeenCalledWith("Excluída. A despesa saiu do custo da OS.");
    act(() => root!.unmount()); root = undefined; caixa?.remove(); document.body.innerHTML = "";

    await abrirDespesas({ podeDecidir: false });
    await clicar("[data-despesa-campo=d1] [data-ver-detalhes]");
    expect($("[data-gaveta-excluir]")).toBeNull();
  });

  it("a lista Excluídas diz quem excluiu: o colaborador pelo app, ou o escritório (com o nome)", async () => {
    excluidas = [
      { id: "x1", colaborador: "Ana Lima", em: "2026-12-11T15:00:00.000Z", detalhes: "Lançada na OS errada. Era: Pedágio · R$ 9,90", porEscritorio: true, quem: "Marina Duarte" },
      { id: "x2", colaborador: "Bruno Reis", em: "2026-12-10T15:00:00.000Z", detalhes: "Combustível · R$ 50,00", porEscritorio: false, quem: null },
    ];
    nav.estado.sp = new URLSearchParams("situacao=EXCLUIDAS");
    await abrirDespesas();
    expect(texto($('[data-filtro-rapido="situacao"]'))).toBe("Excluídas2");
    expect(texto($("[data-despesa-excluida=x1] [data-excluida-por]"))).toMatch(/^Excluída pelo escritório \(Marina Duarte\) em /);
    expect(texto($("[data-despesa-excluida=x1]"))).toContain("Lançada na OS errada. Era: Pedágio · R$ 9,90");
    expect(texto($("[data-despesa-excluida=x2] [data-excluida-por]"))).toMatch(/^Excluída pelo colaborador no app em /);
  });
});

/* ───────── Configurações › Despesas e reembolso ───────── */

describe("Configurações: Quando reembolsar e a política", () => {
  const HOJE = "2026-11-29";
  async function abrirConfig(podeEditar = true, inicial: any = REEMBOLSO_PADRAO) {
    const { DespesasReembolsoClient } = await import("@/components/config/despesas-reembolso-client");
    await montar(createElement(DespesasReembolsoClient, { inicial, centros: [{ id: "cc1", nome: "Campo" }], hoje: HOJE, podeEditar }));
  }
  const marcar = async (q: string) => { const r = $<HTMLInputElement>(`[data-quando="${q}"] input`)!; await act(async () => { r.click(); }); await esperar(); };

  it("C-5: dia 25 fixo trocado para 'dia útil' (máximo 20): Salvar marca o campo Dia com o motivo; nada vai ao servidor", async () => {
    await abrirConfig(true, { ...REEMBOLSO_PADRAO, salario: { tipo: "DIA_FIXO", dia: 25 } });
    await escolher('[aria-label="Tipo do dia do salário"]', "DIA_UTIL");
    await clicar("[data-salvar-reembolso]");
    const erro = $('[data-erro-campo="salario.dia"]');
    expect(erro).not.toBeNull();
    expect($('[aria-label="Dia do salário"]')!.getAttribute("aria-invalid")).toBe("true");
    expect(texto(erro)).not.toBe("");
    expect(avisos.toast).toHaveBeenLastCalledWith("Confira os campos marcados.", "erro");
    expect(posts("/api/despesas-campo/politica")).toHaveLength(0);
  });

  it("com a Folha no financeiro configurada, mostra o dia do salário dela no lugar dos campos; o link só para quem abre a folha", async () => {
    const { DespesasReembolsoClient } = await import("@/components/config/despesas-reembolso-client");
    const folha = { mes: "SEGUINTE", tipo: "DIA", dia: 20 } as const;
    const abrir = (podeVerFolha: boolean) => montar(createElement(DespesasReembolsoClient, { inicial: REEMBOLSO_PADRAO, centros: [], hoje: HOJE, podeEditar: true, folha, podeVerFolha }));
    await abrir(true);
    expect($("[data-campos-salario]")).toBeNull();
    expect(texto($("[data-salario-da-folha]"))).toBe("Dia do salário: Dia 20 do mês seguinte, como na Folha no financeiro.");
    expect($("[data-salario-da-folha] a")!.getAttribute("href")).toBe("/financeiro/custo-pessoal/configurar-lancamento");
    expect(texto($("[data-previa-quando]"))).toBe(`Junto com o salário: Dia 20 do mês seguinte. Aprovado hoje: reembolso em ${dmA(diaDoReembolso(REEMBOLSO_PADRAO, HOJE, folha))}.`);
    await act(async () => { root!.unmount(); }); caixa!.remove();
    await abrir(false);
    expect(texto($("[data-salario-da-folha]"))).toContain("Dia 20 do mês seguinte");
    expect($("[data-salario-da-folha] a")).toBeNull();
  });

  it("as quatro opções; o padrão é com o salário; a prévia diz o dia de quem for aprovado hoje e muda com a opção", async () => {
    await abrirConfig();
    expect($$("[data-quando]").map((l) => l.getAttribute("data-quando"))).toEqual(["SALARIO", "DIA_SEMANA", "A_CADA_N_DIAS", "NA_APROVACAO"]);
    expect($<HTMLInputElement>('[data-quando="SALARIO"] input')!.checked).toBe(true);
    expect($("[data-campos-salario]")).not.toBeNull();
    const dia = diaDoReembolso(REEMBOLSO_PADRAO, HOJE);
    expect(dia).toBe("2026-12-07");
    expect(texto($("[data-previa-quando]"))).toMatch(/^Junto com o salário: .*\. Aprovado hoje: reembolso em 07\/12\/2026\.$/);
    await marcar("NA_APROVACAO");
    expect(texto($("[data-previa-quando]"))).toBe("No dia da aprovação, uma conta por despesa. Aprovado hoje: reembolso em 29/11/2026.");
    expect($('[aria-label="Dias de antecedência"]')).toBeNull(); // na aprovação não há fechamento antes
    await marcar("DIA_SEMANA");
    expect(texto($("[data-previa-quando]"))).toBe(`Toda sexta-feira. Aprovado hoje: reembolso em ${dmA(diaDoReembolso({ ...REEMBOLSO_PADRAO, quando: "DIA_SEMANA" }, HOJE))}.`);
    await escolher('[aria-label="Dia da semana do reembolso"]', "2");
    expect(texto($("[data-previa-quando]"))).toBe(`Toda terça-feira. Aprovado hoje: reembolso em ${dmA(diaDoReembolso({ ...REEMBOLSO_PADRAO, quando: "DIA_SEMANA", diaSemana: 2 }, HOJE))}.`);
  });

  it("salvar manda a configuração inteira (com os limites lidos em reais); limite inválido não salva", async () => {
    responder("PUT /api/despesas-campo/politica", { config: {} });
    await abrirConfig();
    await marcar("A_CADA_N_DIAS");
    await digitar('[aria-label="A cada quantos dias"]', "14");
    await escolher('[aria-label="Centro de custo do reembolso"]', "cc1");
    await clicar("[data-secao=politica] button[role=switch], [data-secao=politica] label button");
    await digitar('[aria-label="Limite por despesa de Combustível"]', "abc");
    await clicar("[data-salvar-reembolso]");
    expect(posts("/politica")).toEqual([]);
    expect($('[aria-label="Limite por despesa de Combustível"]')!.getAttribute("aria-invalid")).toBe("true");
    expect(avisos.toast).toHaveBeenCalledWith("Confira os campos marcados.", "erro");
    await digitar('[aria-label="Limite por despesa de Combustível"]', "150,50");
    await digitar('[aria-label="Limite por dia de Alimentação"]', "80");
    await clicar("[data-salvar-reembolso]");
    expect(posts("/politica")).toHaveLength(1);
    expect(posts("/politica")[0].corpo).toEqual({
      ...REEMBOLSO_PADRAO, quando: "A_CADA_N_DIAS", nDias: 14, centroCustoId: "cc1", exigeOs: true,
      limites: { COMBUSTIVEL: { porDespesa: 150.5, porDia: null }, ALIMENTACAO: { porDespesa: null, porDia: 80 } },
      antes: REEMBOLSO_PADRAO,
    });
    expect(avisos.toast).toHaveBeenCalledWith("Salvo. Vale para as próximas despesas e aprovações.");
  });

  it("sem Fluxo de caixa: só leitura (aviso, tudo desligado, sem Salvar), mas a prévia continua", async () => {
    await abrirConfig(false, { ...REEMBOLSO_PADRAO, limites: { PEDAGIO: { porDespesa: 30, porDia: null } } });
    expect(texto($("[data-somente-leitura]"))).toBe("Somente leitura: requer a permissão Financeiro › Fluxo de caixa.");
    expect($("[data-salvar-reembolso]")).toBeNull();
    expect($$("[data-config-reembolso] input, [data-config-reembolso] select").every((el) => (el as HTMLInputElement).disabled || (el as HTMLInputElement).type === "date")).toBe(true);
    expect($<HTMLInputElement>('[aria-label="Limite por despesa de Pedágio"]')!.value).toBe("30,00");
    expect(texto($("[data-previa-quando]"))).toContain("Aprovado hoje: reembolso em 07/12/2026.");
  });
});

/* ───────── a conta a pagar do reembolso ───────── */

describe("A conta a pagar do reembolso: favorecido e destino", () => {
  const DESTINO = { forma: "PIX", pix: { tipo: "CPF", chave: "52998224725" }, titular: { nome: "Ana Lima", documento: "52998224725" } };
  async function abrirConta(p: Record<string, unknown>) {
    const { ReembolsoDaConta } = await import("@/components/financeiro/reembolso-conta");
    await montar(createElement(ReembolsoDaConta, { tecnico: { id: "t1", nome: "Ana Lima" }, tipo: "AGRUPADO", destino: DESTINO, pendentes: false, mostrarInteiro: true, ...p } as any));
  }

  it("o favorecido é o colaborador, com o link da ficha; quem pode ver os dados vê a chave inteira", async () => {
    await abrirConta({});
    const link = $("[data-favorecido-colaborador]")!;
    expect([link.getAttribute("href"), texto(link), link.getAttribute("data-favorecido-colaborador")]).toEqual(["/colaboradores/t1/editar", "Ana Lima", "t1"]);
    expect(texto($("[data-reembolso-conta]"))).toContain("colaborador · Reembolso agrupado do colaborador");
    expect(texto($("[data-destino-pagamento]"))).toBe("Pagar para: PIX (CPF) 52998224725 · titular Ana Lima");
  });

  it("quem não pode ver os dados de pagamento vê a chave mascarada", async () => {
    await abrirConta({ mostrarInteiro: false, tipo: "ANTECIPADO" });
    expect(texto($("[data-destino-pagamento]"))).toBe("Pagar para: PIX (CPF) ***.982.247-** · titular Ana Lima");
    expect(texto($("[data-reembolso-conta]"))).not.toContain("52998224725");
    expect(texto($("[data-reembolso-conta]"))).toContain("Reembolso antecipado");
  });

  it("sem dados: 'Dados de pagamento pendentes' com o atalho para a ficha; conta que não é de colaborador: nada", async () => {
    await abrirConta({ destino: null, pendentes: true });
    expect($("[data-destino-pagamento]")).toBeNull();
    expect(texto($("[data-dados-pendentes]"))).toBe("Dados de pagamento pendentes: cadastre o PIX ou a conta na ficha do colaborador.");
    expect($("[data-dados-pendentes] a")!.getAttribute("href")).toBe("/colaboradores/t1/editar?secao=pagamento");
    act(() => root!.unmount()); caixa!.remove(); root = undefined;
    await abrirConta({ tecnico: null });
    expect($("[data-reembolso-conta]")).toBeNull();
  });
});

/* ───────── o fechamento ───────── */

describe("Fechamento: a coluna dos reembolsos fica fora do Total", () => {
  const MES = "2026-10";
  const folha = { linhas: [
    { tecnicoId: "t1", usuarioId: "uA", nome: "Ana Dias", perfil: "Preventiva", posicao: 1, escore: 90, faixa: "Ouro", valor: 300, comissao: 50 },
    { tecnicoId: "t2", nome: "Bia Reis", perfil: "Preventiva", posicao: 2, escore: 80, faixa: "Prata", valor: 200, comissao: 0 },
  ], total: 500, totalComissao: 50 };
  async function abrir(reembolsos?: Record<string, number>) {
    responder(`GET /api/desempenho/fechamentos?mes=${MES}`, { mes: { competencia: MES, situacao: "ABERTO", bloqueio: null, avisos: [], folha, premios: [], fechamento: null, comissoes: true, bonus: true, ...(reembolsos && { reembolsos }) }, historico: [] });
    const { FechamentoDesempenho } = await import("@/components/desempenho/fechamento-client");
    await montar(createElement(FechamentoDesempenho, { mesInicial: MES, mesAtual: "2026-11", pode: { revisar: true, gerenciar: true } }));
  }

  it("com reembolso no mês: a coluna 'Reembolsos (não é remuneração)' e a nota; o Total do mês não muda", async () => {
    await abrir({ t1: 120.5 });
    expect(texto($("[data-tabela-folha] thead"))).toContain("Reembolsos (não é remuneração)");
    expect($$("[data-tabela-folha] [data-linha-folha]").map((l) => [texto(l.querySelector("[data-folha-total-linha]")), texto(l.querySelector("[data-folha-reembolso]"))].join("|").replace(/\s/g, " "))).toEqual([
      "R$ 350,00|R$ 120,50", "R$ 200,00|R$ 0,00",
    ]);
    expect(texto($("[data-folha-total]")).replace(/\s/g, " ")).toBe("R$ 550,00");
    expect(texto($("[data-folha-nota-reembolso]"))).toContain("Reembolsos ficam fora do total: não são remuneração");
    expect(texto($("[data-folha-reembolso-cartao]")).replace(/\s/g, " ")).toBe("Reembolsos (não é remuneração): R$ 120,50");
  });

  it("sem reembolso no mês: nem coluna nem nota", async () => {
    await abrir({ t9: 10 });
    expect(texto($("[data-tabela-folha] thead"))).not.toContain("Reembolsos");
    expect($("[data-folha-nota-reembolso]")).toBeNull();
    expect(texto($("[data-folha-total]")).replace(/\s/g, " ")).toBe("R$ 550,00");
  });
});

/* ───────── alvos de toque ───────── */

describe("alvos de toque de 44 px nas telas do reembolso", () => {
  it("lista: filtros, marcar, barra de massa, Detalhes, Cupom, Aprovar, Recusar e Antecipar", async () => {
    lista = [D(), APROVADA()];
    await abrirDespesas({ podeAnteciparReembolso: true });
    // FIN-90: os filtros agora são a barra comum das listas (BarraFiltros/BarraPeriodo), com o tamanho dela
    for (const s of ["[data-ver-detalhes]", "[data-ver-cupom]", "[data-aprovar]", "[data-recusar]", "[data-antecipar]"])
      expect(alvo44($(s)), s).toBe(true);
    expect(alvo44($("[data-marcar=d1]")!.closest("label")), "marcar").toBe(true);
    expect(alvo44($("[data-marcar-todas]")!.closest("label")), "marcar todas").toBe(true);
    await clicar("[data-marcar=d1]");
    expect(alvo44($("[data-aprovar-massa]")), "aprovar em massa").toBe(true);
    expect(alvo44($("[data-recusar-massa]")), "recusar em massa").toBe(true);
    responder("GET /api/despesas-campo/d1/previa", { quando: "SALARIO", dia: "2026-12-07", agrupa: true, destino: "x", semDadosPagamento: false, grupo: null });
    await clicar("[data-despesa-campo=d1] [data-aprovar]");
    expect(alvo44($("[data-marcar-antecipar]")!.closest("label")), "antecipar na aprovação").toBe(true);
  });

  it("configurações: as opções de Quando reembolsar, os limites e Salvar", async () => {
    const { DespesasReembolsoClient } = await import("@/components/config/despesas-reembolso-client");
    await montar(createElement(DespesasReembolsoClient, { inicial: REEMBOLSO_PADRAO, centros: [], hoje: "2026-11-29", podeEditar: true }));
    expect($$("[data-quando]").every(alvo44)).toBe(true);
    expect($$("[data-limites] input").every(alvo44)).toBe(true);
    expect(alvo44($("[data-salvar-reembolso]"))).toBe(true);
  });
});
