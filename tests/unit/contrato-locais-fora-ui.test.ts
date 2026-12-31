// @vitest-environment happy-dom
/**
 * "Incluir os locais" nas telas: a faixa da ficha, a aba Planos de manutenção, Pendências e o aviso ao publicar (o
 * servidor é um substituto; a rota de verdade está em contrato-locais-fora-pg). E as regras puras da conferência.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { juntarLocaisFora, locaisForaPorContrato } from "@/lib/contratos/locais";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
const refresh = vi.hoisted(() => vi.fn());
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }), usePathname: () => "/contratos/k", useSearchParams: () => new URLSearchParams() }));

const V = { dataInicio: "2027-01-01", dataExpiracao: "2027-12-31" };
let root: Root | undefined, pedidos: string[], resposta: { status: number; corpo: unknown };
beforeEach(() => {
  refresh.mockClear(); pedidos = []; resposta = { status: 200, corpo: { incluidos: ["Loja 02", "Loja 03"] } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    pedidos.push(`${init?.method ?? "GET"} ${url} ${init?.body ?? ""}`.trim());
    if (url.includes("/renovacao?")) return Response.json({ planos: [{ id: "p2", nome: "PMOC Loja 02", cliente: "Rede Fictícia", ativo: true, status: "RASCUNHO", contratoEncerrado: false, vigencia: V, proposta: { nome: "PMOC Loja 02", ...V }, equipamentos: 1, inativos: 0, novos: 0, renovacao: null, contratoAte: null, faltam: [] }] });
    if (url === "/api/pmocs/publicar") return Response.json({ osGeradas: 1, artsSemUso: [], locaisFora: [{ contratoId: "k", numero: "CT-1", cliente: "Rede Fictícia", locais: [{ id: "u2", nome: "Loja 02" }] }] });
    return Response.json(resposta.corpo, { status: resposta.status });
  }));
});
afterEach(() => { act(() => root?.unmount()); root = undefined; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const $ = (s: string) => document.querySelector<HTMLElement>(s);
const texto = (e: Element | null) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
const espera = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 3)); }); };
const clicar = async (s: string, vezes = 1) => { expect($(s), s).toBeTruthy(); await act(async () => { for (let i = 0; i < vezes; i++) $(s)!.click(); }); await espera(); };
async function abrir(tela: ReactNode, permissoes = permissoesTotais()) {
  const [{ Avisos }, { PermissoesProvider }] = await Promise.all([import("@/components/ui/avisos"), import("@/components/providers/permissoes-provider")]);
  const caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement("div", null, tela, createElement(Avisos)) } as any)); });
  await espera();
}
const LOCAIS = [{ id: "u2", nome: "Loja 02" }, { id: "u3", nome: "Loja 03" }];

describe("a faixa da ficha", () => {
  it("diz quantos e quais, inclui num clique (dois cliques, um pedido) e avisa", async () => {
    const { FaixaLocaisFora } = await import("@/components/contratos/locais-fora");
    await abrir(createElement(FaixaLocaisFora, { contratoId: "k", locais: LOCAIS }));
    expect(texto($("[data-locais-fora='2']"))).toContain("2 locais com plano fora do contrato");
    expect(texto($("[data-locais-fora-nomes]"))).toBe("Loja 02 · Loja 03");
    expect(texto($("[data-incluir-locais]"))).toBe("Incluir os locais");
    await clicar("[data-incluir-locais]", 2);
    expect(pedidos).toEqual(['POST /api/contratos/k/locais {"unidadeIds":["u2","u3"]}']);
    expect(texto($("[data-toast='sucesso'] [data-toast-texto]"))).toBe("2 locais incluídos no contrato.");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("com muitos locais, os primeiros e Ver todos; o botão leva todos", async () => {
    const { FaixaLocaisFora } = await import("@/components/contratos/locais-fora");
    const muitos = Array.from({ length: 23 }, (_, i) => ({ id: `s${i}`, nome: `Loja ${i + 1}` }));
    await abrir(createElement(FaixaLocaisFora, { contratoId: "k", locais: muitos }));
    expect(texto($("[data-locais-fora-nomes]"))).toBe("Loja 1 · Loja 2 · Loja 3 · Loja 4 · Loja 5 · Loja 6 Ver todos (23)");
    await clicar("[data-ver-todos-locais]");
    expect(texto($("[data-locais-fora-nomes]"))).toContain("Loja 23");
    await clicar("[data-incluir-locais='23']");
    expect(JSON.parse(pedidos[0].split(" ").slice(2).join(" ")).unidadeIds).toHaveLength(23);
  });

  it("sem Contratos › Editar, vê sem o botão; a recusa do servidor aparece e nada muda", async () => {
    const { FaixaLocaisFora } = await import("@/components/contratos/locais-fora");
    await abrir(createElement(FaixaLocaisFora, { contratoId: "k", locais: LOCAIS }), montarPermissoes({ contratos: ["visualizar"], pmoc: ["visualizar"] }));
    expect($("[data-locais-fora]")).toBeTruthy(); expect($("[data-incluir-locais]")).toBeNull();
    act(() => root!.unmount()); document.body.innerHTML = "";
    resposta = { status: 409, corpo: { erro: "O contrato está encerrado. Atualize a página." } };
    await abrir(createElement(FaixaLocaisFora, { contratoId: "k", locais: LOCAIS }));
    await clicar("[data-incluir-locais]");
    expect(texto($("[data-erro-incluir-locais]"))).toBe("O contrato está encerrado. Atualize a página.");
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("as outras telas", () => {
  it("aba Planos de manutenção: Incluir e Inativar na ficha; na edição, só Inativar (os locais estão no formulário)", async () => {
    const { PlanosManutencaoDoContrato } = await import("@/components/pmoc/pmoc-do-contrato");
    const props = { novoHref: null, locaisIds: ["u1"], locaisFora: LOCAIS.slice(0, 1), planos: [{ id: "p2", nome: "PMOC Loja 02", status: "PUBLICADO", unidadeId: "u2", dataInicio: "2027-01-01", dataExpiracao: "2998-12-31" }] };
    await abrir(createElement(PlanosManutencaoDoContrato, { ...props, incluirEm: "k" }));
    expect(texto($("[data-planos-fora-do-contrato='1']"))).toContain("1 local com plano fora do contrato.");
    expect(texto($("[data-incluir-locais]"))).toBe("Incluir o local");
    expect($("[data-parar-planos]")).toBeTruthy();
    act(() => root!.unmount()); document.body.innerHTML = "";
    await abrir(createElement(PlanosManutencaoDoContrato, props));
    expect($("[data-planos-fora-do-contrato]")).toBeTruthy(); expect($("[data-incluir-locais]")).toBeNull();
  });

  it("publicar pela lista de PMOC: publica, a janela fica aberta com o aviso e o Incluir o local", async () => {
    const { JanelaLotePmoc } = await import("@/components/pmoc/pmoc-lote");
    const fechar = vi.fn();
    await abrir(createElement(JanelaLotePmoc, { acao: "publicar", ids: ["p2"], onFechar: fechar }));
    await clicar("[data-confirmar-lote-pmoc]");
    expect(fechar).not.toHaveBeenCalled();
    expect(texto($("[data-aviso-locais-fora]"))).toContain("1 local com plano fora do contrato");
    expect(texto($("[data-contrato-com-local-fora='k']"))).toContain("Contrato CT-1 · Rede Fictícia");
    expect(pedidos.filter((p) => p.includes("/locais"))).toEqual([]); // nada é incluído sozinho
    await clicar("[data-incluir-locais]");
    expect(pedidos.at(-1)).toBe('POST /api/contratos/k/locais {"unidadeIds":["u2"]}');
    expect($("[data-aviso-locais-fora]")).toBeNull();
  });
});

describe("a regra pura", () => {
  const c = (id: string, locais: string[], x: object = {}) => ({ id, clienteId: "c1", status: "ATIVO", tipo: "MANUTENCAO_PREVENTIVA", locais, ...x });
  const p = (id: string, unidadeId: string, contratoId: string | null = null) => ({ id, nome: id, clienteId: "c1", unidadeId, contratoId });
  it("o plano ligado é conferido contra o contrato dele, mesmo coberto por outro; suspenso só ao publicar", () => {
    const fora = (cs: ReturnType<typeof c>[], ps: ReturnType<typeof p>[], o = {}) => [...locaisForaPorContrato(cs, ps, o)].map(([id, l]) => [id, l.map((x) => x.unidadeId)]);
    expect(fora([c("a", ["u1"]), c("b", ["u2"])], [p("x", "u2", "a"), p("y", "u2", "a"), p("z", "u9")])).toEqual([["a", ["u2"]]]);
    expect(fora([c("a", ["u1"], { status: "SUSPENSO" })], [p("x", "u2", "a")])).toEqual([]);
    expect(fora([c("a", ["u1"], { status: "SUSPENSO" })], [p("x", "u2", "a")], { comPausado: true })).toEqual([["a", ["u2"]]]);
    expect(fora([c("a", [])], [p("x", "u2", "a"), p("y", "u3")])).toEqual([]);
  });
  it("vários planos publicados juntos: um aviso por contrato, sem repetir o local", () => {
    const a = (contratoId: string, id: string) => ({ contratoId, numero: contratoId, cliente: "X", locais: [{ id, nome: id }] });
    expect(juntarLocaisFora([a("k", "1"), a("k", "2"), a("k", "1"), a("j", "3")]).map((x) => [x.contratoId, x.locais.map((l) => l.id)])).toEqual([["k", ["1", "2"]], ["j", ["3"]]]);
  });
});
