// @vitest-environment happy-dom
/**
 * Decisão do Edione (30/12/2026): a ART que não cobre mais nenhum plano vigente. O aviso nas telas: a lista, a ART
 * aberta (e o item da múltipla) e a janela "Publicar". Encerrar pede confirmação e diz que não dá baixa no CREA.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
const nav = vi.hoisted(() => ({ busca: "", trocas: [] as string[] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: () => {}, replace: (u: string) => { nav.trocas.push(u); }, back: () => {} }), usePathname: () => "/arts", useSearchParams: () => new URLSearchParams(nav.busca) }));
const avisosUi = vi.hoisted(() => ({ confirmar: vi.fn(async (_: any) => true), toast: vi.fn() }));
vi.mock("@/components/ui/avisos", () => avisosUi);

const CLIENTE = "Condomínio Aurora (fictício)";
const aviso = (extra: Record<string, unknown> = {}) => ({ artId: "a1", itemId: null, numero: "SP-1", clienteNome: CLIENTE, item: null, ...extra });
const art = (extra: Record<string, unknown> = {}) => ({
  id: "a1", clienteId: "c1", clienteNome: CLIENTE, clientes: [{ id: "c1", nome: CLIENTE }], clientesResumo: CLIENTE, numero: "SP-1", tipo: "INDIVIDUAL", responsavelTecnicoId: null, rtNome: null, rtRegistroUf: null, rtRnp: null,
  registroRt: null, inicio: "2026-01-01", termino: "2026-12-31", valor: null, observacao: null, arquivoNome: null, encerrada: false, substituidaPor: null, situacao: "VENCIDA", dias: -69, semUso: true, avisosSemUso: [aviso()],
  itens: [], opcoes: { contratos: [], unidades: [], clientes: [] }, envios: [], pmocs: [], orcamentos: [], anteriores: [], ...extra,
});

let root: Root | null = null, caixa: HTMLDivElement | null = null;
let lista: any[] = [], aberta: any = null;
let pedidos: { url: string; metodo: string; acao: string | null }[] = [];
const respostas: Record<string, unknown> = {};
beforeEach(() => {
  nav.busca = ""; nav.trocas = []; lista = []; aberta = null; pedidos = []; avisosUi.confirmar.mockReset().mockResolvedValue(true); avisosUi.toast.mockReset();
  for (const k of Object.keys(respostas)) delete respostas[k];
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} })) as any;
  vi.stubGlobal("fetch", vi.fn(async (entrada: string, init?: RequestInit) => {
    const url = String(entrada), metodo = init?.method ?? "GET";
    if (metodo !== "GET") pedidos.push({ url, metodo, acao: init?.body instanceof FormData ? String(init.body.get("acao")) : null });
    const corpo = respostas[`${metodo} ${url}`] ?? (metodo !== "GET" ? { ok: true } : url.startsWith("/api/arts?") ? lista : url === "/api/arts/a1" ? aberta : {});
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); root = null; vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function montar(el: ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: el })); });
  await esperar();
}
const tela = async (podeEditar = true) => montar(createElement((await import("@/components/arts/arts-tela")).ArtsTela, { clientes: [{ id: "c1", nome: CLIENTE }], rts: [], podeCriar: true, podeEditar, podeExcluir: true }));
const gaveta = async () => montar(createElement((await import("@/components/arts/gaveta-art")).GavetaArt, { artId: "a1", onFechar: () => {}, onAlterada: () => {}, clientes: [], rts: [], podeEditar: true, podeExcluir: true }));

describe("ART sem plano vigente: a lista", () => {
  it("avisa com o cliente; Encerrar confirma dizendo que não dá baixa no CREA e oferece Reabrir na hora", async () => {
    lista = [art(), art({ id: "a2", numero: "SP-2", semUso: false, avisosSemUso: [], situacao: "VIGENTE", dias: 200 })];
    await tela();
    expect(txt($("[data-art-sem-uso='SP-1']"))).toBe(`A ART SP-1 não cobre mais nenhum plano vigente.${CLIENTE}ManterEncerrar`);
    expect(txt($("[data-aviso-art-sem-uso]"))).toContain("Encerrar vale só no Frivo e não dá baixa no CREA.");
    // Na linha, sem "venceu há 69 dias"
    expect($$("[data-situacao-linha]").map((e) => [e.dataset.situacaoLinha, txt(e)])).toEqual([["SEM_USO", "Sem plano vigente"], ["VIGENTE", "Vigente"]]);

    avisosUi.confirmar.mockResolvedValueOnce(false);
    await clicar($("[data-encerrar-sem-uso]"));
    expect(pedidos).toEqual([]);
    expect(avisosUi.confirmar.mock.calls[0][0]).toMatchObject({ titulo: "Encerrar a ART SP-1?", confirmarTexto: "Encerrar" });
    expect(avisosUi.confirmar.mock.calls[0][0].mensagem).toMatch(/^Encerrar vale só no Frivo e não dá baixa no CREA\. .*pode ser reaberta/);

    lista = [lista[1]];
    await clicar($("[data-encerrar-sem-uso]"));
    expect(pedidos).toEqual([{ url: "/api/arts/a1", metodo: "PUT", acao: "encerrar" }]);
    expect(txt($("[data-art-sem-uso='SP-1']"))).toBe(`ART SP-1 encerrada.${CLIENTE}Reabrir`);
    lista = [art(), ...lista];
    await clicar($("[data-reabrir-sem-uso]"));
    expect(pedidos.at(-1)).toEqual({ url: "/api/arts/a1", metodo: "PUT", acao: "reabrir" });
    expect($("[data-encerrar-sem-uso]")).toBeTruthy();
  });

  it("Manter tira o aviso sem perguntar; muitas: três de cada vez; ?semUso=1 filtra; quem não edita só lê", async () => {
    const varias = [1, 2, 3, 4].map((n) => art({ id: `a${n}`, numero: `SP-${n}`, avisosSemUso: [aviso({ artId: `a${n}`, numero: `SP-${n}` })] }));
    lista = [...varias, art({ id: "a9", numero: "SP-9", semUso: false, avisosSemUso: [], situacao: "VIGENTE" })];
    nav.busca = "semUso=1";
    await tela();
    expect($$("[data-art-linha]").map((e) => e.dataset.artLinha)).toEqual(["SP-1", "SP-2", "SP-3", "SP-4"]);
    expect($$("[data-art-sem-uso]")).toHaveLength(3);
    await clicar($("[data-ver-todas-sem-uso]"));
    expect($$("[data-art-sem-uso]")).toHaveLength(4);
    await clicar($("[data-manter-sem-uso]"));
    expect(avisosUi.confirmar).not.toHaveBeenCalled();
    expect(pedidos).toEqual([{ url: "/api/arts/a1", metodo: "PUT", acao: "manter" }]);
    expect($("[data-art-sem-uso='SP-1']")).toBeNull();
    act(() => root!.unmount()); document.body.innerHTML = "";
    await tela(false);
    expect($("[data-aviso-art-sem-uso]")).toBeTruthy();
    expect($("[data-encerrar-sem-uso]")).toBeNull();
  });
});

describe("ART sem plano vigente: a ART aberta", () => {
  it("o aviso no alto; encerrada por ali, o rodapé reabre", async () => {
    aberta = art();
    await gaveta();
    expect(txt($("[data-situacao-art]"))).toBe("Sem plano vigente");
    expect(txt($("[data-dados-art]"))).not.toContain("venceu há");
    aberta = art({ encerrada: true, situacao: "ENCERRADA", semUso: false, avisosSemUso: [] });
    await clicar($("[data-encerrar-sem-uso]"));
    expect($("[data-aviso-art-sem-uso]")).toBeNull();
    await clicar($("[data-reabrir-art]"));
    expect(pedidos.map((p) => p.acao)).toEqual(["encerrar", "reabrir"]);
  });

  it("na múltipla, vale por item: encerra só ele, e o encerrado reabre na lista de encerrados", async () => {
    const item = (extra: Record<string, unknown>) => ({ id: "i1", clienteId: "c1", clienteNome: CLIENTE, contratoId: null, contratoNumero: null, unidadeId: "u1", unidadeNome: "Torre A", contratante: null, inicio: null, termino: null, arquivoNome: null, encerrado: false, substituidoPorArtId: null, situacao: "VENCIDA", dias: -69, semUso: true, ...extra });
    const outro = item({ id: "i2", unidadeId: "u2", unidadeNome: "Torre B", situacao: "VIGENTE", dias: 100, semUso: false });
    aberta = art({ tipo: "MULTIPLA", semUso: false, situacao: "VIGENTE", itens: [item({}), outro], avisosSemUso: [aviso({ itemId: "i1", item: "Torre A" })] });
    await gaveta();
    expect(txt($("[data-art-sem-uso]"))).toBe("Torre A, na ART SP-1: não cobre mais nenhum plano vigente.ManterEncerrar");
    expect(txt($("[data-item-art='i1']"))).toContain("Sem plano vigente");
    expect(txt($("[data-item-art='i1']"))).not.toContain("venceu");
    aberta = { ...aberta, itens: [item({ encerrado: true, semUso: false }), outro], avisosSemUso: [] };
    await clicar($("[data-encerrar-sem-uso]"));
    expect(avisosUi.confirmar.mock.calls[0][0].titulo).toBe("Encerrar o item da ART SP-1?");
    expect(pedidos).toEqual([{ url: "/api/arts/a1/itens/i1", metodo: "DELETE", acao: null }]);
    await clicar($("[data-reabrir-item='i1']"));
    expect(pedidos.at(-1)).toEqual({ url: "/api/arts/a1/itens/i1", metodo: "PUT", acao: "reabrir" });
  });
});

describe("ART sem plano vigente: ao publicar", () => {
  it("a janela Publicar fica aberta com a ART que ficou sem plano, uma vez só; sem aviso, fecha como antes", async () => {
    const [{ LotePmoc }, { SelecaoLinhasProvider, CheckboxSelecaoPagina }] = await Promise.all([import("@/components/pmoc/pmoc-lote"), import("@/components/listagem/selecao-linhas")]);
    const linha = (id: string) => ({ id, nome: `Plano ${id}`, cliente: "C", ativo: true, status: "RASCUNHO", contratoEncerrado: false, vigencia: { dataInicio: "2027-01-01", dataExpiracao: "2027-12-31" },
      proposta: { nome: `Novo ${id}`, dataInicio: "2028-01-01", dataExpiracao: "2028-12-31" }, equipamentos: 3, inativos: 0, novos: 0, renovacao: null, contratoAte: null, faltam: [] });
    respostas["GET /api/pmocs/renovacao?ids=a%2Cb"] = { planos: [linha("a"), linha("b")] };
    respostas["POST /api/pmocs/publicar"] = { osGeradas: 0, jaPublicado: false, avisos: [], artsSemUso: [aviso()] };
    const abrir = async () => {
      await montar(createElement(SelecaoLinhasProvider, { idsPagina: ["a", "b"], children: createElement("div", null, createElement(CheckboxSelecaoPagina), createElement(LotePmoc)) } as any));
      await clicar($("[data-selecao-pagina]")); await clicar($("[data-lote-publicar]")); await clicar($("[data-confirmar-lote-pmoc]"));
    };
    await abrir();
    expect($$("[data-art-sem-uso]")).toHaveLength(1);
    expect($("[data-falhas-lote]")).toBeNull();
    expect($("[data-confirmar-lote-pmoc]")).toBeNull();
    await clicar($("[data-encerrar-sem-uso]"));
    expect(pedidos.at(-1)).toEqual({ url: "/api/arts/a1", metodo: "PUT", acao: "encerrar" });
    expect($("[data-reabrir-sem-uso]")).toBeTruthy();
    act(() => root!.unmount()); document.body.innerHTML = "";
    respostas["POST /api/pmocs/publicar"] = { osGeradas: 0, jaPublicado: false, avisos: [], artsSemUso: [] };
    await abrir();
    expect($("[data-janela-lote-pmoc]")).toBeNull();
  });
});
