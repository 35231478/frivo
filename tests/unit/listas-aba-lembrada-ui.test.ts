// @vitest-environment happy-dom
/**
 * Edione, 17/12: "a lista de orçamentos lembrando o ?aba=". Com o orçamento aberto por cima da lista (painel), o
 * endereço é o do orçamento (/orcamentos/<id>?aba=historico) e a lista, montada por baixo, guardava a `aba` dele como
 * filtro lembrado; aberto por um link, a lista por baixo restaurava o lembrado no endereço do orçamento e a ficha abria
 * na aba lembrada (não na do link). Agora as listas com o registro num painel por cima dizem o seu endereço (`rota`) e,
 * fora dele, os filtros lembrados param (como a lista de OS). Na própria lista nada muda: sem parâmetros restaura o
 * lembrado; com parâmetros, a URL vence e passa a ser o lembrado.
 * O mesmo código serve Clientes, Equipamentos e Colaboradores: as duas listas do cliente (Equipamentos, Colaboradores)
 * testadas aqui com a tela de verdade.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { permissoesTotais } from "@/lib/permissoes";
import { instanteBR } from "@/lib/fuso";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 40_000 });

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), qs: "", pathname: "/orcamentos" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: () => {}, replace: nav.replace, back: () => {} }),
  usePathname: () => nav.pathname, useSearchParams: () => new URLSearchParams(nav.qs),
  redirect: (url: string) => { throw new Error(`REDIRECT ${url}`); },
}));
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");
const chave = (tela: string) => `frivo:filtros:e1:u1:${tela}`;
const guardado = (tela: string) => JSON.parse(window.localStorage.getItem(chave(tela)) ?? "null");
const lembrar = (tela: string, q: string) => window.localStorage.setItem(chave(tela), JSON.stringify({ q, dia: "2026-11-27" }));

let root: Root | undefined;
let tela: () => ReactElement;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(instanteBR(2026, 10, 27, 12)); // 27/11/2026, meio-dia em Brasília
  nav.replace.mockClear(); nav.push.mockClear(); nav.qs = ""; nav.pathname = "/orcamentos";
  window.localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } })));
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = undefined;
  vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks();
  document.body.innerHTML = "";
});

async function render() {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { ModulosProvider } = await import("@/components/providers/modulos-provider");
  await act(async () => {
    root!.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), usuarioId: "u1", empresaId: "e1" } as any,
      createElement(ModulosProvider as any, { desligados: [] }, tela())));
  });
}
/** Abre a tela do zero (montagem nova) no endereço dado */
async function abrir(pathname: string, qs = "") {
  nav.pathname = pathname; nav.qs = qs;
  if (root) act(() => root!.unmount());
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await render();
}
/** O endereço mudou com a tela montada (a lista continua por baixo, como no app) */
async function irPara(pathname: string, qs = "") {
  nav.pathname = pathname; nav.qs = qs;
  await render();
}

/* ───────── Orçamentos: o <ListaUrl> com a rota da lista ───────── */
async function listaOrcamentos() {
  const { ListaUrl } = await import("@/components/listagem/lista-url");
  tela = () => createElement(ListaUrl, { chave: "orcamentos", paramBusca: "busca", qAtual: "", rota: "/orcamentos", children: createElement("span", { "data-lista": "" }) });
}

describe("lista de Orçamentos: a aba do orçamento não vira filtro lembrado", () => {
  it("a página da lista e a lista por baixo do orçamento aberto por link dizem a rota", () => {
    expect(fonte("app/(dashboard)/orcamentos/page.tsx")).toContain('<ListaUrl chave="orcamentos" paramBusca="busca" qAtual={busca} rota="/orcamentos">');
  });

  it("na lista, sem parâmetros: restaura o lembrado (numa troca só de URL)", async () => {
    await listaOrcamentos();
    lembrar("orcamentos", "situacoes=ENVIADO&periodo=todos");
    await abrir("/orcamentos");
    expect(nav.replace.mock.calls).toEqual([["/orcamentos?situacoes=ENVIADO&periodo=todos", { scroll: false }]]);
  });

  it("na lista, com parâmetros: a URL vence o lembrado e passa a ser o lembrado", async () => {
    await listaOrcamentos();
    lembrar("orcamentos", "situacoes=ENVIADO&periodo=todos");
    await abrir("/orcamentos", "situacoes=APROVADO");
    expect(nav.replace).not.toHaveBeenCalled();
    expect(guardado("orcamentos").q).toBe("situacoes=APROVADO");
  });

  it("orçamento aberto pela lista: trocar de aba não mexe no lembrado; fechado, o lembrado é o da URL da lista", async () => {
    await listaOrcamentos();
    await abrir("/orcamentos", "situacoes=ENVIADO&pagina=2");
    expect(guardado("orcamentos").q).toBe("situacoes=ENVIADO");
    // o painel abre e a pessoa troca de aba (o endereço acompanha: ?aba=)
    await irPara("/orcamentos/o1");
    await irPara("/orcamentos/o1", "aba=itens");
    await irPara("/orcamentos/o1", "aba=historico");
    expect(guardado("orcamentos").q).toBe("situacoes=ENVIADO");
    expect(nav.replace).not.toHaveBeenCalled();
    // fechou: de volta na lista, a URL e o lembrado são os mesmos
    await irPara("/orcamentos", "situacoes=ENVIADO&pagina=2");
    expect(guardado("orcamentos").q).toBe("situacoes=ENVIADO");
    // e saindo e voltando, a lista abre com o filtro dela, sem `aba`
    await abrir("/orcamentos");
    expect(nav.replace.mock.calls).toEqual([["/orcamentos?situacoes=ENVIADO", { scroll: false }]]);
  });

  it("orçamento aberto por link: a lista por baixo não restaura o lembrado no endereço do orçamento", async () => {
    await listaOrcamentos();
    lembrar("orcamentos", "situacoes=ENVIADO");
    await abrir("/orcamentos/o1");
    expect(nav.replace).not.toHaveBeenCalled();
    // com ?aba=itens, a ficha fica na aba do link e o lembrado continua o da lista
    await abrir("/orcamentos/o1", "aba=itens");
    expect(nav.replace).not.toHaveBeenCalled();
    expect(guardado("orcamentos").q).toBe("situacoes=ENVIADO");
  });

  it("lembrado antigo com a aba de um orçamento: o orçamento aberto por link não herda a aba", async () => {
    // o que ficou guardado antes da correção (a aba do orçamento como filtro da lista)
    await listaOrcamentos();
    lembrar("orcamentos", "aba=historico");
    await abrir("/orcamentos/o1");
    expect(nav.replace.mock.calls.some(([u]) => String(u).includes("aba="))).toBe(false);
  });
});

/* ───────── O mesmo código nas outras listas com o registro por cima ───────── */
describe("as outras listas do mesmo código continuam lembrando e respeitando a URL", () => {
  it("Clientes, Equipamentos e Colaboradores dizem a rota da lista", () => {
    // (tela única: a aba ?perfil= é navegação, não filtro lembrado)
    expect(fonte("app/(dashboard)/clientes/page.tsx")).toContain('<ListaUrl chave="clientes" paramBusca="busca" qAtual={busca} rota="/clientes" navegacao={NAVEGACAO_CLIENTES}>');
    expect(fonte("app/(dashboard)/equipamentos/equipamentos-lista-client.tsx")).toContain('useListagemUrl({ chave: "equipamentos", qAtual: f.q, rota: "/equipamentos" })');
    expect(fonte("app/(dashboard)/colaboradores/colaboradores-lista-client.tsx")).toContain('useListagemUrl({ chave: "colaboradores", qAtual: f.q, rota: "/colaboradores" })');
  });

  async function listaEquipamentos() {
    const { SelecaoMassaProvider } = await import("@/components/acoes-massa/selecao");
    const { EquipamentosListaClient } = await import("@/app/(dashboard)/equipamentos/equipamentos-lista-client");
    const { lerFiltros } = await import("@/lib/equipamento-listagem");
    tela = () => createElement(SelecaoMassaProvider as any, { entidade: "equipamentos", idsPagina: [], total: 0 },
      createElement(EquipamentosListaClient, {
        itens: [], total: 0, filtros: lerFiltros(Object.fromEntries(new URLSearchParams(nav.qs))), usaSituacao: true,
        opcoes: { clientes: [], unidades: [], setores: [], fluidos: [], tipos: [] },
        resumo: { ativos: 0, vencendo: 0, vencidas: 0, semQr: 0, parados: 0, emAtencao: 0 },
      }));
  }
  async function listaColaboradores() {
    const { SelecaoMassaProvider } = await import("@/components/acoes-massa/selecao");
    const { ColaboradoresListaClient } = await import("@/app/(dashboard)/colaboradores/colaboradores-lista-client");
    const FILTROS = { q: "", status: "ativo", funcoes: [], cargo: "", equipe: "", aviso: "", ordem: "nome", dir: "asc", pagina: 1, porPagina: 50 };
    const RESUMO = { ativos: 0, inativos: 0, demitidos: 0, tecnicos: 0, semEquipe: 0, ausentes: 0, docVencido: 0, docVencendo: 0, semNotificacoes: 0 };
    tela = () => createElement(SelecaoMassaProvider as any, { entidade: "colaboradores", idsPagina: [], total: 0 },
      createElement(ColaboradoresListaClient, { itens: [], total: 0, filtros: FILTROS as any, resumo: RESUMO, opcoes: { funcoes: [], cargos: [], equipes: [] } }));
  }

  for (const [nome, montar, rota, filtro, outro] of [
    ["Equipamentos", listaEquipamentos, "/equipamentos", "cliente=c1&situacao=PARADO", "cliente=c2"],
    ["Colaboradores", listaColaboradores, "/colaboradores", "status=inativo&equipe=e1", "equipe=e2"],
  ] as const) {
    const tela_ = rota.slice(1);
    it(`${nome}: sem parâmetros, restaura o lembrado; com parâmetros, a URL vence e vira o lembrado`, async () => {
      await montar();
      lembrar(tela_, filtro);
      await abrir(rota);
      expect(nav.replace.mock.calls).toEqual([[`${rota}?${filtro}`, { scroll: false }]]);
      nav.replace.mockClear();
      await abrir(rota, outro);
      expect(nav.replace).not.toHaveBeenCalled();
      expect(guardado(tela_).q).toBe(outro);
    });

    it(`${nome}: com o registro aberto por cima, a aba dele não vira filtro e nada é restaurado no endereço dele`, async () => {
      await montar();
      await abrir(rota, filtro);
      expect(guardado(tela_).q).toBe(filtro);
      await irPara(`${rota}/r1`, "aba=historico");
      expect(guardado(tela_).q).toBe(filtro);
      await abrir(`${rota}/r1`);
      expect(nav.replace).not.toHaveBeenCalled();
      // de volta na lista, sem parâmetros: o filtro dela
      await abrir(rota);
      expect(nav.replace.mock.calls).toEqual([[`${rota}?${filtro}`, { scroll: false }]]);
    });
  }
});
