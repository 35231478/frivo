// @vitest-environment happy-dom
/**
 * Loja de Módulos — PR 2: a matriz de Perfis conhece os módulos da EMPRESA.
 *  - a permissão de um módulo desligado SOME da matriz (linha inteira, ou só a ação dele numa linha mista);
 *  - o valor fica GUARDADO: abrir e salvar sem mexer devolve exatamente o perfil gravado, com as escondidas;
 *  - marcar a coluna ou a linha nunca mexe numa permissão escondida;
 *  - a tela avisa quantas ficaram guardadas e que voltam ao religar;
 *  - com tudo ligado (o caso de quase todo mundo), a matriz é a mesma de antes, caixa por caixa.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { SECOES, montarPermissoes, permissoesVazias, type Acao, type Permissoes } from "@/lib/permissoes";
import { guardadasEmModuloDesligado, resumoDoPerfil, secoesVisiveis } from "@/lib/perfis/matriz";
import { permissaoDeModuloDesligado } from "@/lib/modulos/catalogo";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), back: vi.fn() }), usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
const salvo = vi.hoisted(() => ({ corpo: null as any }));
vi.mock("@/components/cadastros/cadastro-padrao", () => ({
  salvarCadastro: vi.fn(async (_e: string, _id: string | null, corpo: any) => { salvo.corpo = JSON.parse(JSON.stringify(corpo)); return { ok: true, item: { id: "p1", ...corpo } }; }),
}));

let root: Root | null = null, caixa: HTMLDivElement | null = null;
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); root = null; caixa = null; salvo.corpo = null; });

async function abrir(permissoes: Permissoes, desligados: string[]) {
  const { EditorPerfil } = await import("@/components/cadastros/editores/editor-perfil");
  const { ModulosProvider } = await import("@/components/providers/modulos-provider");
  const item = { id: "p1", nome: "Perfil", tipo: "PERSONALIZADO", cor: "#8B5CF6", descricao: "", permissoes };
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(ModulosProvider, { desligados, children: createElement(EditorPerfil, { item, aberto: true, onFechar: () => {}, onSalvo: () => {} } as any) }));
  });
}
const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string) => [...document.body.querySelectorAll<T>(s)];
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); };
async function salvar() {
  await clicar($$("button").find((x) => x.textContent?.includes("Salvar"))!);
  return salvo.corpo.permissoes as Permissoes;
}
const caixasNaTela = () => $$<HTMLInputElement>("[data-permissao]").map((c) => c.dataset.permissao!).sort();
const catalogo = () => SECOES.flatMap((s) => s.modulos.flatMap((m) => m.acoes.map((a) => `${m.id}.${a}`))).sort();

const PERFIL = montarPermissoes({
  clientes: ["visualizar", "criar"], estoque: ["visualizar", "separar"], compras: ["visualizar", "gerenciar"], ordens: ["visualizar"],
});

describe("matriz de Perfis com módulos desligados", () => {
  it("tudo ligado: a matriz é a de antes, caixa por caixa (nada muda para quem não mexeu)", async () => {
    await abrir(PERFIL, []);
    expect(caixasNaTela()).toEqual(catalogo());
    expect($("[data-guardadas-modulo-desligado]")).toBeNull();
  });

  it("Estoque e Compras desligados: as linhas somem — e o resto da matriz fica", async () => {
    await abrir(PERFIL, ["estoque", "compras"]);
    expect($("[data-modulo-linha='estoque']")).toBeNull();
    expect($("[data-modulo-linha='compras']")).toBeNull();
    expect(caixasNaTela().some((c) => c.startsWith("estoque.") || c.startsWith("compras."))).toBe(false);
    expect(caixasNaTela()).toEqual(catalogo().filter((c) => !c.startsWith("estoque.") && !c.startsWith("compras.")));
  });

  it("abrir e salvar sem mexer devolve o perfil gravado — as permissões escondidas inclusive", async () => {
    await abrir(PERFIL, ["estoque", "compras"]);
    const gravado = await salvar();
    expect(gravado.estoque).toEqual(PERFIL.estoque);
    expect(gravado.compras).toEqual(PERFIL.compras);
    expect(gravado).toEqual(JSON.parse(JSON.stringify({ ...permissoesVazias(), ...PERFIL })));
  });

  it("marcar a coluna Ver nunca liga a permissão escondida; desmarcar nunca desliga", async () => {
    const semVer = montarPermissoes({ clientes: ["criar"], estoque: ["separar"], compras: ["gerenciar"] });
    await abrir(semVer, ["estoque", "compras"]);
    await clicar($("[data-coluna='visualizar']"));
    let g = await salvar();
    expect(g.clientes.visualizar).toBe(true);
    expect(g.estoque.visualizar).toBe(false); // escondida: ficou como estava
    expect(g.compras.visualizar).toBe(false);

    await act(async () => root?.unmount()); caixa?.remove();
    await abrir(PERFIL, ["estoque", "compras"]);
    await clicar($("[data-coluna='visualizar']")); // está parcial → marca tudo
    await clicar($("[data-coluna='visualizar']")); // → desmarca tudo o que está na tela
    g = await salvar();
    expect(g.clientes.visualizar).toBe(false);
    expect(g.estoque.visualizar).toBe(true); // escondida: intacta
    expect(g.compras.visualizar).toBe(true);
  });

  it("a tela avisa quantas ficaram guardadas e que voltam ao religar", async () => {
    await abrir(PERFIL, ["estoque", "compras"]);
    const aviso = $("[data-guardadas-modulo-desligado]")!;
    expect(aviso.getAttribute("data-guardadas-modulo-desligado")).toBe("4");
    expect(aviso.textContent).toContain("4 permissões ficam guardadas");
    expect(aviso.textContent).toContain("Religando");
  });

  it("religando, as caixas voltam marcadas como estavam", async () => {
    await abrir(PERFIL, []);
    expect($<HTMLInputElement>("[data-permissao='estoque.separar']")!.checked).toBe(true);
    expect($<HTMLInputElement>("[data-permissao='compras.gerenciar']")!.checked).toBe(true);
  });
});

describe("matriz de Perfis: regras puras", () => {
  const oculta = (desligados: string[]) => (m: string, a: Acao) => permissaoDeModuloDesligado(new Set(desligados), m, a);

  it("secoesVisiveis tira a ação do módulo desligado, a linha vazia e a seção vazia", () => {
    const s = secoesVisiveis(oculta(["veiculos", "estoque", "compras", "equipamentos", "qrcodes", "projetos"]));
    const ids = s.flatMap((x) => x.modulos.map((m) => m.id));
    for (const fora of ["veiculos", "estoque", "compras", "equipamentos", "qrcodes", "projetos"]) expect(ids).not.toContain(fora);
    expect(ids).toContain("ordens");
    expect(s.every((x) => x.modulos.length > 0)).toBe(true);
  });

  it("módulo SEM gate nunca é escondido, nem com linha desligada no banco", () => {
    // os que ainda não têm gate (App do colaborador, Mapa): uma linha desligada deles no banco não esconde
    // nenhuma permissão — a matriz não pode sumir com uma permissão que o sistema ainda confere.
    // O Portal (PR 10) tem gate, mas não reivindica permissão da equipe: desligado, também não esconde nada.
    const semGate = new Set(["app-tecnico", "mapa", "portal"]);
    for (const [m, a] of [["equipes", "visualizar"], ["clientes", "visualizar"], ["ordens", "editar"]] as const) {
      expect(permissaoDeModuloDesligado(semGate, m, a), `${m}.${a}`).toBe(false);
    }
    // e a NFS-e e o Custo de pessoal (PR 8) passaram a esconder as suas
    expect(permissaoDeModuloDesligado(new Set(["fiscal"]), "financeiro", "fiscal")).toBe(true);
    expect(permissaoDeModuloDesligado(new Set(["folha"]), "financeiro", "folha")).toBe(true);
    // núcleo, nunca
    expect(permissaoDeModuloDesligado(new Set(["ordens"]), "ordens", "visualizar")).toBe(false);
  });

  it("o resumo e a contagem das guardadas olham só o que está na tela", () => {
    const o = oculta(["estoque", "compras"]);
    const secoes = secoesVisiveis(o);
    expect(resumoDoPerfil(PERFIL, secoes).modulos.map((m) => m.id)).not.toContain("estoque");
    expect(resumoDoPerfil(PERFIL).modulos.map((m) => m.id)).toContain("estoque"); // sem filtro: como antes
    expect(guardadasEmModuloDesligado(PERFIL, o)).toBe(4);
    expect(guardadasEmModuloDesligado(PERFIL, oculta([]))).toBe(0);
  });
});
