// @vitest-environment happy-dom
/**
 * PERFIS PRONTOS NOVOS (decisão do Edione, 24/12): Atendimento e Almoxarife, na empresa nova e em Perfis de acesso ›
 * Adicionar perfil pronto. Um teste por perfil (o que abre e o que não abre), as três permissões novas e a janela.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ACOES_LABEL, PRESETS, moduloDaRota, montarPermissoes, permissoesTotais, pode, portaoBarra, type Permissoes } from "@/lib/permissoes";
import { PRESET_ALMOXARIFE, PRESET_ATENDIMENTO, PRESET_PARCEIRO, perfisPadrao } from "@/lib/empresa/padroes";
import { CADASTROS } from "@/lib/cadastros/registro";
import { podeGravarProdutos, podeVerProdutos } from "@/lib/estoque/produtos-acesso";
import { podeLancarNotaDeCompra } from "@/lib/compras/lancar-acesso";
import { podeVerMapa } from "@/lib/operacao/mapa-acesso";
import { podeVerCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { ehTecnicoPuro } from "@/lib/tecnico/modo";
import { soProprios } from "@/lib/escopo/proprios";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

const ligadas = (p: Permissoes) => Object.entries(p).flatMap(([m, a]) => Object.entries(a ?? {}).filter(([, v]) => v).map(([x]) => `${m}.${x}`)).sort();
const entra = (p: Permissoes, url: string) => !portaoBarra(url, p, "OPERADOR");

describe("Atendimento", () => {
  const p = PRESET_ATENDIMENTO;
  it("cliente, OS, agenda, conversas e a consulta ao mapa, e nada além", () => {
    expect(ligadas(p)).toEqual(["atendimento.atender", "calendario.visualizar", "clientes.criar", "clientes.editar", "clientes.visualizar", "conversas.enviar", "conversas.visualizar", "dashboard.visualizar", "equipes.verMapa", "ordens.criar", "ordens.editar", "ordens.visualizar"]);
    for (const url of ["/clientes", "/ordens", "/calendario", "/mapa"]) expect([url, entra(p, url)]).toEqual([url, true]);
    expect(podeVerMapa(p)).toBe(true);
  });
  it("sem financeiro, orçamento, custo, estoque, equipe nem configurações", () => {
    for (const url of ["/financeiro", "/orcamentos", "/contratos", "/estoque", "/compras/pedidos", "/colaboradores", "/equipes", "/configuracoes/perfis-acesso"]) expect([url, entra(p, url)]).toEqual([url, false]);
    expect(podeVerCustoDeCompra((m, a) => pode(p, m, a))).toBe(false);
    expect([podeVerProdutos(p), podeLancarNotaDeCompra(p)]).toEqual([false, false]);
  });
});

describe("Almoxarife", () => {
  const p = PRESET_ALMOXARIFE;
  it("produtos, estoque, compras e o lançamento da nota, e nada além", () => {
    expect(ligadas(p)).toEqual(["compras.gerenciar", "compras.lancarNotas", "compras.visualizar", "dashboard.visualizar", "estoque.cadastrarProdutos", "estoque.contar", "estoque.gerenciar", "estoque.separar", "estoque.visualizar"]);
    for (const url of ["/estoque", "/estoque/produtos", "/estoque/categorias-produto", "/estoque/marcas", "/estoque/unidades", "/estoque/notas", "/compras/pedidos"]) expect([url, entra(p, url)]).toEqual([url, true]);
    expect([podeVerProdutos(p), podeGravarProdutos(p), podeLancarNotaDeCompra(p)]).toEqual([true, true, true]);
  });
  it("sem o resto do financeiro, clientes, OS, equipe, tabelas de preço nem configurações", () => {
    for (const url of ["/financeiro", "/financeiro/contas-pagar", "/ordens", "/orcamentos", "/estoque/tabelas-preco", "/configuracoes/perfis-acesso"]) expect([url, entra(p, url)]).toEqual([url, false]);
    expect(Object.values(p.financeiro ?? {}).some(Boolean)).toBe(false);
    expect(podeVerMapa(p)).toBe(false);
  });
});

describe("Parceiro", () => {
  const p = PRESET_PARCEIRO;
  it("executa e conclui a OS dele no app, com Só os próprios, e nada além", () => {
    expect(ligadas(p)).toEqual(["calendario.visualizar", "dashboard.visualizar", "equipamentos.criar", "equipamentos.editar", "equipamentos.visualizar", "ordens.concluir", "ordens.editar", "ordens.verSoProprios", "ordens.visualizar", "qrcodes.visualizar"]);
    expect(soProprios({ id: "u1", role: "TECNICO", permissoes: p }, "ordens")).toBe(true);
    expect([ehTecnicoPuro("TECNICO", p), ehTecnicoPuro("OPERADOR", p)]).toEqual([true, true]); // cai no app, não no painel
  });
  it("sem abrir OS, clientes, preço, custo, financeiro, equipe nem configurações", () => {
    expect(pode(p, "ordens", "criar")).toBe(false);
    expect(Object.values(p.clientes ?? {}).some(Boolean)).toBe(false); // no app, /clientes leva ao Meu dia
    for (const url of ["/orcamentos", "/contratos", "/financeiro", "/estoque", "/compras/pedidos", "/colaboradores", "/configuracoes/perfis-acesso"]) expect([url, entra(p, url)]).toEqual([url, false]);
    expect(podeVerCustoDeCompra((m, a) => pode(p, m, a))).toBe(false);
  });
  it("não é do tipo Técnico: o acesso ao app sem perfil na ficha nunca cai nele", () => {
    expect(perfisPadrao().filter((x) => x.tipo === "TECNICO").map((x) => x.nome)).toEqual(["Técnico"]);
    expect(perfisPadrao().find((x) => x.nome === "Parceiro")).toMatchObject({ tipo: "PERSONALIZADO", permissoes: PRESET_PARCEIRO });
  });
});

describe("as três permissões novas", () => {
  it("nenhum outro perfil pronto ganha; o administrador tem", () => {
    for (const a of ["verMapa", "cadastrarProdutos", "lancarNotas"] as const) {
      expect(ACOES_LABEL[a]).toBeTruthy();
      const com = perfisPadrao().filter((x) => Object.values(x.permissoes).some((m) => m?.[a])).map((x) => x.nome);
      expect(com).toEqual(["Administrador", a === "verMapa" ? "Atendimento" : "Almoxarife"]);
      expect(Object.keys(PRESETS).filter((t) => Object.values(PRESETS[t]).some((m) => m?.[a]))).toEqual(["ADMINISTRADOR"]);
    }
  });
  it("quem já abria continua: Mapa por Gerenciar equipe, produtos pelas Configurações, nota pelo Fluxo de caixa", () => {
    expect(podeVerMapa(PRESETS.SUPERVISOR)).toBe(true);
    expect(podeVerMapa(PRESETS.TECNICO)).toBe(false);
    expect(podeLancarNotaDeCompra(PRESETS.FINANCEIRO)).toBe(true);
    const verConfig = montarPermissoes({ configuracoes: ["visualizar"] });
    expect([podeVerProdutos(verConfig), podeGravarProdutos(verConfig)]).toEqual([true, false]);
    expect(podeGravarProdutos(montarPermissoes({ configuracoes: ["gerenciar"] }))).toBe(true);
    expect(podeVerProdutos(PRESETS.SUPERVISOR)).toBe(false);
    expect(moduloDaRota("/estoque/tabelas-preco")).toBe("configuracoes");
  });
  it("Cadastrar produtos grava só os cadastros do produto", () => {
    const abre = Object.values(CADASTROS).filter((d) => (d.permissoes.criar ?? []).some(([m, a]) => pode(PRESET_ALMOXARIFE, m, a))).map((d) => d.entidade).sort();
    expect(abre).toEqual(["categorias-produto", "marcas", "produtos", "unidades-medida"]);
  });
});

describe("Adicionar perfil pronto", () => {
  let root: Root | null = null;
  afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });
  const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
  async function abrir(role: string, permissoes: Permissoes, existentes: { nome: string; ativo?: boolean }[]) {
    const gravados: any[] = []; const onCriado = vi.fn();
    vi.stubGlobal("fetch", vi.fn(async (_url: string, op?: RequestInit) => {
      if (op?.method === "POST") { gravados.push(JSON.parse(String(op.body))); return new Response(JSON.stringify({ id: "n" }), { status: 201 }); }
      return new Response(JSON.stringify(existentes), { status: 200 });
    }));
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const { PerfisProntos } = await import("@/components/cadastros/perfis-prontos");
    const caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root!.render(createElement(PermissoesProvider, { role, permissoes, children: createElement(PerfisProntos, { aberto: true, onFechar: () => {}, onCriado }) })); });
    await esperar();
    const redesenhar = () => act(async () => { root!.render(createElement(PermissoesProvider, { role, permissoes: { ...permissoes }, children: createElement(PerfisProntos, { aberto: true, onFechar: () => {}, onCriado }) })); });
    return { gravados, onCriado, redesenhar, nomes: () => [...document.querySelectorAll("[data-perfil-pronto]")].map((e) => e.getAttribute("data-perfil-pronto")) };
  }
  const ANTIGA = ["Administrador", "Gestor", "Financeiro", "Técnico", "Vendas", "Administrativo"].map((nome) => ({ nome }));

  it("a empresa que já existe vê só o que falta; adicionar cria um perfil novo com as permissões de fábrica", async () => {
    const t = await abrir("ADMIN", permissoesTotais(), ANTIGA);
    expect(t.nomes()).toEqual(["Atendimento", "Almoxarife", "Parceiro"]);
    expect(String((fetch as any).mock.calls[0][0])).toContain("ativo=todos"); // o inativo também conta
    await act(async () => { (document.querySelector('[data-adicionar-perfil="Almoxarife"]') as HTMLElement).click(); }); await esperar();
    expect(t.gravados).toHaveLength(1);
    expect(t.gravados[0]).toMatchObject({ nome: "Almoxarife", tipo: "PERSONALIZADO", permissoes: PRESET_ALMOXARIFE });
    expect(t.onCriado).toHaveBeenCalledTimes(1);
    expect(t.nomes()).toEqual(["Atendimento", "Parceiro"]);
  });
  it("a sessão atualizada com a janela aberta não recarrega a lista", async () => {
    const t = await abrir("ADMIN", permissoesTotais(), ANTIGA);
    await t.redesenhar();
    expect(t.nomes()).toEqual(["Atendimento", "Almoxarife", "Parceiro"]);
    expect((fetch as any).mock.calls).toHaveLength(1);
  });
  it("com todos, avisa que não falta nenhum (o nome não olha acento nem caixa)", async () => {
    const t = await abrir("ADMIN", permissoesTotais(), [...ANTIGA, { nome: "ATENDIMENTO", ativo: false }, { nome: "almoxarife" }, { nome: "parceiro" }]);
    expect(t.nomes()).toEqual([]);
    expect(document.querySelector("[data-sem-perfil-pronto]")).toBeTruthy();
  });
  it("quem não é administrador só vê os perfis que cabem no acesso dele", async () => {
    const t = await abrir("OPERADOR", { ...PRESET_ATENDIMENTO, configuracoes: { visualizar: true, gerenciar: true } }, ANTIGA);
    expect(t.nomes()).toEqual(["Atendimento"]);
  });
});
