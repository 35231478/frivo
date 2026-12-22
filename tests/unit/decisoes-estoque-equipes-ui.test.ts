// @vitest-environment happy-dom
/**
 * Decisões D19 e D20 (auditoria 05/12) num DOM de verdade:
 *  - D19: a gaveta "Equipes" de Colaboradores é o lugar das equipes. Abre já com a busca que veio de `/equipes`,
 *    mostra as equipes inativas (ficha para quem gerencia; só o nome para quem visualiza) e não tem mais link para a
 *    lista `/equipes`. Fechar a gaveta limpa os parâmetros dela do endereço;
 *  - D20: "Concluir sem NF" no pedido de compra: só aparece quando a regra deixa, pede o motivo (obrigatório), manda
 *    o POST e recarrega o pedido; o erro da rota vira aviso.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import type { PedidoTela } from "@/lib/compras/pedido";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const nav = vi.hoisted(() => ({ replace: vi.fn(), busca: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: nav.replace, back: () => {} }),
  usePathname: () => "/colaboradores", useSearchParams: () => new URLSearchParams(nav.busca),
}));
const avisos = vi.hoisted(() => ({ toasts: [] as [string, string][] }));
vi.mock("@/components/ui/avisos", async (orig) => ({
  ...(await orig<typeof import("@/components/ui/avisos")>()),
  toast: (m: string, t = "sucesso") => { avisos.toasts.push([m, t]); },
}));

const EQUIPES = {
  equipes: [
    { chave: "eqA", id: "eqA", nome: "Alfa", cor: "#0EA5E9", liderId: null, membros: [], veiculos: [] },
    { chave: "eqB", id: "eqB", nome: "Beta", cor: "#22C55E", liderId: null, membros: [], veiculos: [] },
  ],
  colaboradores: [{ id: "t1", nome: "Ana Exemplo", funcao: "Técnica", ausente: null, foto: null }],
  inativas: [{ id: "eqVelha", nome: "Gama antiga", cor: "#999999" }],
};

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
beforeEach(() => {
  chamadas.length = 0; nav.busca = ""; nav.replace.mockReset(); avisos.toasts = [];
  respostas = { "GET /api/equipes/montador": { status: 200, corpo: EQUIPES } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo: typeof init.body === "string" ? JSON.parse(init.body) : null });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); root = null; caixa = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null | undefined, v: string) {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}

async function montar(el: ReactElement, permissoes: Permissoes) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
  await esperar();
}

const GERENCIA = montarPermissoes({ equipes: ["visualizar", "gerenciar"] });
const SO_VE = montarPermissoes({ equipes: ["visualizar"] });

async function abrirColaboradores(permissoes = GERENCIA) {
  const { ColaboradoresListaClient } = await import("@/app/(dashboard)/colaboradores/colaboradores-lista-client");
  const { SelecaoMassaProvider } = await import("@/components/acoes-massa/selecao");
  const FILTROS = { q: "", status: "todos", funcoes: [], cargo: "", equipe: "", aviso: "", ordem: "nome", dir: "asc", pagina: 1, porPagina: 50 };
  const RESUMO = { ativos: 0, inativos: 0, semEquipe: 0, ausentes: 0, docVencido: 0, docVencendo: 0 };
  await montar(createElement(SelecaoMassaProvider, { entidade: "colaboradores", idsPagina: [], total: 0, children: createElement(ColaboradoresListaClient, {
    itens: [], total: 0, filtros: FILTROS as any, opcoes: { funcoes: [], cargos: [], equipes: [] }, resumo: RESUMO,
  }) }), permissoes);
}
const nomesEquipes = () => $$("[data-equipe]").map((e) => e.getAttribute("data-equipe-nome"));

describe("D19 — equipes só na gaveta de Colaboradores", () => {
  it("vindo de /equipes com busca e inativas: a gaveta abre filtrada e com as inativas à mostra; fechar limpa o endereço", async () => {
    nav.busca = "equipes=1&buscaEquipe=Alf&inativas=1&q=ana";
    await abrirColaboradores();
    expect($("[data-gaveta-equipes]")).toBeTruthy();
    expect(nomesEquipes()).toEqual(["Alfa"]);
    expect($<HTMLInputElement>('input[aria-label="Pesquisar equipe"]')!.value).toBe("Alf");
    // Inativas: abertas, com a ficha (quem gerencia reativa por lá)
    expect($("[data-ver-inativas]")!.getAttribute("aria-expanded")).toBe("true");
    expect(txt($("[data-ver-inativas]"))).toBe("Equipes inativas (1)");
    expect($<HTMLAnchorElement>('[data-equipe-inativa="eqVelha"] a')!.getAttribute("href")).toBe("/equipes/eqVelha/editar");
    // Sem link para a lista antiga
    expect($("[data-lista-equipes]")).toBeNull();
    expect($$("a").map((a) => a.getAttribute("href"))).not.toContain("/equipes");
    expect(txt($("[data-rodape-equipes]"))).toBe("Veículos e observações ficam na ficha de cada equipe.");
    await clicar($('[role="dialog"] button[aria-label="Fechar"]'));
    expect(nav.replace).toHaveBeenCalledWith("/colaboradores?q=ana", { scroll: false });
  });

  it("vindo de /equipes?aba=campo: a busca vira a de colaborador", async () => {
    nav.busca = "equipes=1&buscaPessoa=Ana";
    await abrirColaboradores();
    expect($<HTMLInputElement>('input[aria-label="Pesquisar colaborador no montador"]')!.value).toBe("Ana");
    expect(nomesEquipes()).toEqual(["Alfa", "Beta"]);
  });

  it("abrir pelo botão: inativas fechadas; abrir mostra a lista. Quem só visualiza vê o nome, sem a ficha", async () => {
    await abrirColaboradores(SO_VE);
    await clicar($("[data-mais-acoes]"));
    await clicar($("[data-menu-acoes] [data-abrir-equipes]"));
    expect(nomesEquipes()).toEqual(["Alfa", "Beta"]);
    expect($("[data-ver-inativas]")!.getAttribute("aria-expanded")).toBe("false");
    expect($("[data-equipe-inativa]")).toBeNull();
    await clicar($("[data-ver-inativas]"));
    expect(txt($('[data-equipe-inativa="eqVelha"]'))).toBe("Gama antiga");
    expect($('[data-equipe-inativa="eqVelha"] a')).toBeNull();
  });

  it("sem equipe inativa, a seção não aparece", async () => {
    respostas["GET /api/equipes/montador"] = { status: 200, corpo: { ...EQUIPES, inativas: [] } };
    nav.busca = "equipes=1";
    await abrirColaboradores();
    expect($("[data-gaveta-equipes]")).toBeTruthy();
    expect($("[data-equipes-inativas]")).toBeNull();
  });
});

const PEDIDO: PedidoTela = {
  id: "pc1", numero: "PCI-2026-0009", status: "COTANDO", statusEm: "2026-11-27T12:00:00Z", criadoEm: "2026-11-27T12:00:00Z",
  prazoNecessario: null, observacao: null, motivo: "Reposição de estoque", tokenPublico: "tok1", versao: "v1",
  solicitante: { id: "u1", nome: "Ana" }, comprador: null, fornecedor: null,
  origem: { tipo: "AVULSO", os: null, orcamento: null },
  itens: [{ id: "i1", produtoId: null, produtoNome: null, descricao: "Fita isolante", quantidade: 2, unidade: "un", valorEstimado: 9.9, valorReal: null, recebido: 0 }],
  eventos: [{ id: "e1", tipo: "CRIADO", detalhe: "1 item", criadoEm: "2026-11-27T12:00:00Z", usuarioNome: "Ana" }],
  notas: [], podeEditar: true, podeEnviar: true, podeDesvincular: true, podeConcluirSemNf: true,
};

async function abrirPedido(p: PedidoTela) {
  const { PedidoPainel } = await import("@/components/compras/pedido-painel");
  await montar(createElement(PedidoPainel, { inicial: p, semNumero: true }), montarPermissoes({ compras: ["visualizar", "gerenciar"] }));
}

describe("D20 — Concluir sem NF no pedido de compra", () => {
  it("o botão só aparece quando a regra deixa", async () => {
    await abrirPedido({ ...PEDIDO, podeConcluirSemNf: false });
    expect($("[data-concluir-sem-nf]")).toBeNull();
    act(() => root?.unmount()); root = null;
    await abrirPedido(PEDIDO);
    expect(txt($("[data-concluir-sem-nf]"))).toBe("Concluir sem NF");
  });

  it("o motivo é obrigatório; concluir manda o motivo, avisa e recarrega o pedido (histórico com o motivo)", async () => {
    const concluido: PedidoTela = {
      ...PEDIDO, status: "CONCLUIDO", podeEditar: false, podeConcluirSemNf: false,
      eventos: [{ id: "e2", tipo: "CONCLUIDO_SEM_NF", detalhe: "Compra no balcão", criadoEm: "2026-11-28T12:00:00Z", usuarioNome: "Paulo" }, ...PEDIDO.eventos],
    };
    respostas["POST /api/pedidos-compra/pc1/concluir-sem-nf"] = { status: 200, corpo: { ok: true, status: "CONCLUIDO" } };
    respostas["GET /api/pedidos-compra/pc1"] = { status: 200, corpo: concluido };
    await abrirPedido(PEDIDO);
    await clicar($("[data-concluir-sem-nf]"));
    expect($("[data-modal-concluir-sem-nf]")).toBeTruthy();
    const confirmar = $<HTMLButtonElement>("[data-confirmar-concluir-sem-nf]")!;
    expect(confirmar.disabled).toBe(true);
    await digitar($("[data-motivo-sem-nf]"), "abc");
    expect(confirmar.disabled).toBe(true);
    await digitar($("[data-motivo-sem-nf]"), "  Compra no balcão  ");
    expect(confirmar.disabled).toBe(false);
    await clicar(confirmar);
    expect(chamadas.find((c) => c.metodo === "POST")).toEqual({ url: "/api/pedidos-compra/pc1/concluir-sem-nf", metodo: "POST", corpo: { motivo: "Compra no balcão" } });
    expect(avisos.toasts).toContainEqual(["Pedido concluído sem NF.", "sucesso"]);
    expect($("[data-modal-concluir-sem-nf]")).toBeNull();
    expect($("[data-status-pedido]")!.getAttribute("data-status-pedido")).toBe("CONCLUIDO");
    const ev = $('[data-evento="CONCLUIDO_SEM_NF"]');
    expect(txt(ev)).toContain("Concluído sem NF");
    expect(txt(ev)).toContain("Paulo");
    expect(txt(ev)).toContain("Compra no balcão");
    expect($("[data-concluir-sem-nf]")).toBeNull();
  });

  it("a recusa da rota vira aviso e o pedido fica como estava", async () => {
    respostas["POST /api/pedidos-compra/pc1/concluir-sem-nf"] = { status: 409, corpo: { erro: "Este pedido tem NF vinculada. Ele conclui pela NF." } };
    await abrirPedido(PEDIDO);
    await clicar($("[data-concluir-sem-nf]"));
    await digitar($("[data-motivo-sem-nf]"), "Compra no balcão");
    await clicar($("[data-confirmar-concluir-sem-nf]"));
    expect(avisos.toasts).toContainEqual(["Este pedido tem NF vinculada. Ele conclui pela NF.", "erro"]);
    expect($("[data-status-pedido]")!.getAttribute("data-status-pedido")).toBe("COTANDO");
    expect($("[data-modal-concluir-sem-nf]")).toBeTruthy();
  });
});
