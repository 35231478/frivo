// @vitest-environment happy-dom
/**
 * Anotações 01/12 (Frivo) — PR C, equipes na tela de Colaboradores:
 *  - "Equipes" no menu abre a lista (Colaboradores, Desempenho e App do colaborador continuam);
 *  - Colaboradores tem o botão "Equipes", que abre a gaveta lateral com o montador (GET /api/equipes/montador);
 *    ?equipes=1 (o endereço antigo do montador) abre direto e fechar limpa o endereço;
 *  - mover pessoa entre equipes e definir o líder SEM arrastar (menu ⋮ de cada membro, "+" de cada colaborador),
 *    e salvar a composição (varredura 07/12: sem coroa, o líder tem o selo "Líder");
 *  - teclado: as pessoas são alças focáveis do arrastar (KeyboardSensor) com instruções em português; o Esc de um
 *    arrastar pelo teclado não fecha a gaveta (a gaveta ignora o Esc já tratado);
 *  - quem só visualiza vê a gaveta sem mexer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), busca: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/colaboradores", useSearchParams: () => new URLSearchParams(nav.busca),
  redirect: (url: string) => { throw new Error(`REDIRECT ${url}`); },
}));

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");

const DADOS = {
  equipes: [
    { chave: "eqA", id: "eqA", nome: "Alfa", cor: "#0EA5E9", liderId: "t1", membros: ["t1", "t2"], veiculos: [] },
    { chave: "eqB", id: "eqB", nome: "Beta", cor: "#22C55E", liderId: null, membros: [], veiculos: [] },
  ],
  colaboradores: [
    { id: "t1", nome: "João Exemplo", funcao: "Técnico", ausente: null, foto: null },
    { id: "t2", nome: "Bia Exemplo", funcao: "Técnica", ausente: null, foto: null },
    { id: "t3", nome: "Caio Exemplo", funcao: "Ajudante", ausente: null, foto: null },
  ],
};

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
beforeEach(() => {
  chamadas.length = 0; nav.busca = ""; nav.replace.mockReset(); nav.refresh.mockReset();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const metodo = init?.method ?? "GET";
    chamadas.push({ url, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : null });
    const corpo = url === "/api/equipes/montador" && metodo === "GET" ? DADOS : url === "/api/equipes/montador" ? { criadas: {} } : {};
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); root = null; caixa = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = <T extends Element = HTMLElement>(sel: string, dentro: ParentNode = document) => dentro.querySelector(sel) as T | null;
const $$ = (sel: string, dentro: ParentNode = document) => [...dentro.querySelectorAll(sel)] as HTMLElement[];
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const botao = (t: string, dentro: ParentNode = document) => [...dentro.querySelectorAll("button")].filter((b) => txt(b) === t).at(-1) ?? null;
const membros = (eq: string) => $$(`[data-equipe="${eq}"] [data-membro]`).map((m) => m.getAttribute("data-membro"));
const lider = (eq: string) => $(`[data-equipe="${eq}"] [data-membro][data-lider]`)?.getAttribute("data-membro") ?? null;
/** Abre o menu ⋮ de um membro (ou o "+" de um colaborador) e clica no item */
async function noMenu(gatilho: Element | null | undefined, item: string) {
  await clicar(gatilho);
  await clicar($(`[data-menu-acoes] [data-item="${item}"]`));
}

async function montar(el: ReactElement, permissoes: Permissoes) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { Avisos } = await import("@/components/ui/avisos");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: [createElement("div", { key: "tela" }, el), createElement(Avisos, { key: "avisos" })] })); });
  await esperar();
}

/** Equipes fica no menu Mais opções do alto da lista (o cabeçalho padrão das listas) */
async function abrirEquipes() {
  await clicar($("[data-mais-acoes]"));
  await clicar($("[data-menu-acoes] [data-abrir-equipes]"));
}
async function abrirColaboradores(permissoes = montarPermissoes({ equipes: ["visualizar", "gerenciar"] })) {
  const { ColaboradoresListaClient } = await import("@/app/(dashboard)/colaboradores/colaboradores-lista-client");
  const { SelecaoMassaProvider } = await import("@/components/acoes-massa/selecao");
  const FILTROS = { q: "", status: "todos", funcoes: [], cargo: "", equipe: "", aviso: "", ordem: "nome", dir: "asc", pagina: 1, porPagina: 50 };
  const RESUMO = { ativos: 0, inativos: 0, semEquipe: 0, ausentes: 0, docVencido: 0, docVencendo: 0 };
  await montar(createElement(SelecaoMassaProvider, { entidade: "colaboradores", idsPagina: [], total: 0, children: createElement(ColaboradoresListaClient, {
    itens: [], total: 0, filtros: FILTROS as any, opcoes: { funcoes: [], cargos: [], equipes: [] }, resumo: RESUMO,
  }) }), permissoes);
}

describe("menu", () => {
  it("'Equipes' voltou ao menu com a lista, como no Field; as telas do grupo continuam", () => {
    const src = fonte("components/layout/sidebar.tsx");
    expect(src).toMatch(/href: "\/equipes",/);
    for (const href of ["/colaboradores", "/desempenho", "/documentacao-equipe"]) expect(src).toContain(`href: "${href}"`);
  });

  it("o endereço antigo do montador abre Colaboradores com a gaveta; a ficha e a lista de equipes continuam existindo", async () => {
    const { default: Montador } = await import("@/app/(dashboard)/equipes/montador/page");
    expect(() => Montador()).toThrow("REDIRECT /colaboradores?equipes=1");
    for (const f of ["app/(dashboard)/equipes/page.tsx", "app/(dashboard)/equipes/novo/page.tsx", "app/(dashboard)/equipes/[id]/editar/page.tsx", "app/(dashboard)/equipes/app-colaborador/page.tsx"]) {
      expect(fonte(f).length, f).toBeGreaterThan(0);
    }
    // Salvar volta para a origem (`?de=`, conferido na página); sem origem, a lista de equipes
    expect(fonte("components/forms/equipe-form.tsx")).toContain('voltarPara = "/equipes"');
    expect(fonte("components/forms/equipe-form.tsx")).toContain("router.push(voltarPara)");
  });
});

describe("gaveta Equipes na tela de Colaboradores", () => {
  it("o botão abre a gaveta com as equipes (carregadas ao abrir); fechar não deixa nada", async () => {
    await abrirColaboradores();
    expect($("[data-gaveta-equipes]")).toBeNull();
    expect(chamadas.filter((c) => c.url === "/api/equipes/montador")).toHaveLength(0);
    await clicar($("[data-mais-acoes]"));
    const abrir = $("[data-menu-acoes] [data-abrir-equipes]")!;
    expect(abrir.textContent).toContain("Equipes");
    await clicar(abrir);
    expect($("[data-gaveta-equipes]")).toBeTruthy();
    expect(chamadas.filter((c) => c.url === "/api/equipes/montador" && c.metodo === "GET")).toHaveLength(1);
    expect($$("[data-equipe]").map((e) => e.getAttribute("data-equipe-nome"))).toEqual(["Alfa", "Beta"]);
    expect(lider("eqA")).toBe("t1");
    // Decisão D19 (auditoria 05/12): a gaveta é o lugar das equipes; o rodapé não leva mais à lista /equipes
    expect(txt($("[data-rodape-equipes]"))).toContain("ficha de cada equipe");
    expect($("[data-lista-equipes]")).toBeNull();
    expect($<HTMLAnchorElement>('[data-ficha-equipe="eqA"]')!.getAttribute("href")).toBe("/equipes/eqA/editar");
  });

  it("o resumo conta as equipes no singular e no plural (varredura 16/12: \"1 equipes\")", async () => {
    const todas = DADOS.equipes;
    DADOS.equipes = [todas[0]];
    try {
      nav.busca = "equipes=1";
      await abrirColaboradores();
      expect(txt($("[data-resumo-montador] span"))).toBe("1 equipe");
      await clicar(botao("Nova equipe"));
      expect(txt($("[data-resumo-montador] span"))).toBe("2 equipes");
    } finally { DADOS.equipes = todas; }
  });

  it("?equipes=1 abre direto; fechar tira o parâmetro do endereço", async () => {
    nav.busca = "equipes=1&q=ana";
    await abrirColaboradores();
    expect($("[data-gaveta-equipes]")).toBeTruthy();
    await clicar($('[role="dialog"] button[aria-label="Fechar"]') ?? botao("Fechar"));
    expect(nav.replace).toHaveBeenCalledWith("/colaboradores?q=ana", { scroll: false });
  });

  it("mover entre equipes e definir o líder sem arrastar (menu ⋮); salvar manda a composição", async () => {
    await abrirColaboradores();
    await abrirEquipes();
    // Bia: Alfa → Beta; o menu só oferece as outras equipes
    await clicar($('[data-acoes-membro="t2"]'));
    expect($$("[data-menu-acoes] [data-item^='mover-']").map((b) => b.getAttribute("data-item"))).toEqual(["mover-eqB"]);
    await clicar($('[data-menu-acoes] [data-item="mover-eqB"]'));
    expect(membros("eqA")).toEqual(["t1"]);
    // em Beta, Bia vira líder pelo menu
    await noMenu($('[data-equipe="eqB"] [data-acoes-membro="t2"]'), "lider");
    expect(lider("eqB")).toBe("t2");
    expect(txt($('[data-equipe="eqB"] [data-membro="t2"] [data-selo-lider]'))).toBe("Líder");
    // Caio (sem equipe): "+" da lista → Alfa; a equipe em que já está vem desabilitada
    await noMenu($('[data-colab-pool="t3"] button[aria-label="Adicionar Caio Exemplo a uma equipe"]'), "adicionar-eqA");
    expect(membros("eqA")).toEqual(["t1", "t3"]);
    await clicar($('[data-colab-pool="t3"] button[aria-label="Adicionar Caio Exemplo a uma equipe"]'));
    expect($('[data-menu-acoes] [data-item="adicionar-eqA"]')!.hasAttribute("data-desabilitado")).toBe(true);
    await clicar($("[data-menu-acoes] [data-item='adicionar-eqB']"));
    await noMenu($('[data-equipe="eqB"] [data-acoes-membro="t3"]'), "tirar");
    // o líder também se move: João sai de Alfa (que fica sem líder)
    await noMenu($('[data-equipe="eqA"] [data-acoes-membro="t1"]'), "mover-eqB");
    expect(lider("eqA")).toBeNull();
    expect(membros("eqB")).toEqual(["t2", "t1"]);

    await clicar(botao("Salvar composição"));
    const post = chamadas.find((c) => c.metodo === "POST" && c.url === "/api/equipes/montador")!;
    expect(post.corpo.equipes).toEqual([
      { id: "eqA", chave: "eqA", nome: "Alfa", cor: "#0EA5E9", liderId: null, membroIds: ["t3"] },
      { id: "eqB", chave: "eqB", nome: "Beta", cor: "#22C55E", liderId: "t2", membroIds: ["t2", "t1"] },
    ]);
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("teclado: cada pessoa é uma alça focável do arrastar, com as instruções em português", async () => {
    await abrirColaboradores();
    await abrirEquipes();
    const alca = $('[data-colab-pool="t3"] [role="button"][tabindex="0"]');
    expect(alca, "alça do arrastar no quadro").toBeTruthy();
    const instrucoes = document.getElementById(alca!.getAttribute("aria-describedby")!);
    expect(txt(instrucoes)).toContain("aperte espaço ou enter");
    expect($('[data-equipe="eqA"] [data-membro="t2"] [role="button"][tabindex="0"]')).toBeTruthy();
    expect(fonte("components/equipes/montador-equipes.tsx")).toMatch(/useSensor\(KeyboardSensor\)/);
  });

  it("o Esc de um arrastar pelo teclado (já tratado) não fecha a gaveta; o Esc comum fecha", async () => {
    const { Drawer } = await import("@/components/ui/drawer");
    const fechar = vi.fn();
    await montar(createElement(Drawer, { aberto: true, onFechar: fechar, titulo: "Equipes", children: createElement("button", null, "x") }), montarPermissoes({}));
    const tratado = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    tratado.preventDefault();
    await act(async () => { document.dispatchEvent(tratado); });
    expect(fechar).not.toHaveBeenCalled();
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
    await esperar();
    expect(fechar).toHaveBeenCalledTimes(1);
  });

  it("só visualizar: a gaveta abre, sem mover, sem salvar e sem ficha", async () => {
    await abrirColaboradores(montarPermissoes({ equipes: ["visualizar"] }));
    await abrirEquipes();
    expect($("[data-somente-leitura]")).toBeTruthy();
    expect($("[data-acoes-membro]")).toBeNull();
    expect($('button[aria-label^="Adicionar "]')).toBeNull();
    expect($("[data-barra-montador]")).toBeNull();
    expect($("[data-ficha-equipe]")).toBeNull();
    expect($("[data-novo-colaborador]")).toBeNull();
  });
});

describe("Montar equipes sem ninguém na lista", () => {
  const abrir = async (colaboradores: typeof DADOS.colaboradores, gerencia = true) => {
    const { MontadorEquipes } = await import("@/components/equipes/montador-equipes");
    await montar(createElement(MontadorEquipes, { equipesIniciais: [], colaboradores, podeGerenciar: gerencia } as any), montarPermissoes({ equipes: gerencia ? ["visualizar", "gerenciar"] : ["visualizar"] }));
  };

  it("empresa nova: diz que não há colaborador e leva ao cadastro, sem Limpar filtros", async () => {
    await abrir([]);
    expect(txt($("[data-pool]"))).toBe("Nenhum colaborador cadastrado. Novo colaborador");
    expect($("[data-pool] a")!.getAttribute("href")).toBe("/colaboradores/novo");
  });

  it("quem só visualiza não recebe o botão", async () => {
    await abrir([], false);
    expect(txt($("[data-pool]"))).toBe("Nenhum colaborador cadastrado.");
  });
});
