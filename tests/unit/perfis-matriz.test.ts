// @vitest-environment happy-dom
/**
 * CONFIGURAÇÕES LIMPAS — Perfis de acesso em matriz (módulos × Ver/Criar/Editar/Excluir + especiais recolhidas).
 * TRAVA: a troca de tela não concede nem retira permissão nenhuma.
 *  - abrir e salvar sem mexer grava EXATAMENTE o que o editor antigo gravava ({...vazias, ...gravadas}), inclusive
 *    chaves que a tela não mostra (módulo removido) e marcas restritivas;
 *  - cada (módulo, ação) do catálogo tem UMA caixa na matriz, e só ela: nenhuma some, nenhuma inventada;
 *  - clicar uma caixa muda só aquela chave; marcar linha/coluna mexe só no que o módulo tem;
 *  - a busca filtra módulos e abre a linha quando casa numa ação especial; o resumo conta o que está ligado.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MODULOS, PRESETS, SECOES, ehRestritiva, montarPermissoes, permissoesTotais, permissoesVazias, type Permissoes } from "@/lib/permissoes";
import { COLUNAS_MATRIZ, especiais, estadoColuna, estadoLinha, filtrarMatriz, marcarAcao, marcarColuna, marcarLinha, resumoDoPerfil } from "@/lib/perfis/matriz";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), back: vi.fn() }), usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
const salvo = vi.hoisted(() => ({ corpo: null as any }));
vi.mock("@/components/cadastros/cadastro-padrao", () => ({
  salvarCadastro: vi.fn(async (_e: string, _id: string | null, corpo: any) => { salvo.corpo = JSON.parse(JSON.stringify(corpo)); return { ok: true, item: { id: "p1", ...corpo } }; }),
}));

let root: Root | null = null, caixa: HTMLDivElement | null = null;
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); root = null; caixa = null; salvo.corpo = null; });

async function abrir(permissoes: Permissoes) {
  const { EditorPerfil } = await import("@/components/cadastros/editores/editor-perfil");
  const item = { id: "p1", nome: "Perfil", tipo: "PERSONALIZADO", cor: "#8B5CF6", descricao: "", permissoes };
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(EditorPerfil, { item, aberto: true, onFechar: () => {}, onSalvo: () => {} } as any)); });
}
const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string) => [...document.body.querySelectorAll<T>(s)];
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); };
async function salvar() {
  const b = $$("button").find((x) => x.textContent?.includes("Salvar"));
  await clicar(b!);
  return salvo.corpo.permissoes as Permissoes;
}
/** O que o editor ANTIGO gravava: as vazias por cima das gravadas, módulo a módulo */
const comoAntes = (p: Permissoes) => JSON.parse(JSON.stringify({ ...permissoesVazias(), ...p }));

// Perfis de amostra: os modelos do sistema, tudo, nada, e um perfil "bagunçado" (chave de módulo removido,
// restritiva ligada, ação desconhecida, módulo parcial)
const AMOSTRAS: [string, Permissoes][] = [
  ...Object.entries(PRESETS).map(([k, v]) => [`modelo ${k}`, v] as [string, Permissoes]),
  ["todas", permissoesTotais()],
  ["vazias", permissoesVazias()],
  ["antigo", {
    ...montarPermissoes({ ordens: ["visualizar", "verSoProprios"], orcamentos: ["visualizar", "criar", "verSoProprios"], financeiro: ["fiscal"] }),
    licitacoes: { visualizar: true, gerenciar: true },
    clientes: { visualizar: true, algoQueNaoExiste: true } as any,
  }],
];

describe("matriz de perfis: abrir e salvar sem mexer não muda nada", () => {
  for (const [nome, p] of AMOSTRAS) {
    it(nome, async () => {
      await abrir(JSON.parse(JSON.stringify(p)));
      expect(await salvar()).toEqual(comoAntes(p));
    });
  }
});

describe("matriz de perfis: uma caixa por permissão do catálogo", () => {
  it("cada (módulo, ação) de SECOES tem exatamente uma caixa, e nada além", async () => {
    await abrir(permissoesVazias());
    const naTela = $$<HTMLInputElement>("[data-permissao]").map((c) => c.dataset.permissao).sort();
    const catalogo = SECOES.flatMap((s) => s.modulos.flatMap((m) => m.acoes.map((a) => `${m.id}.${a}`))).sort();
    expect(naTela).toEqual(catalogo);
  });

  it("as especiais ficam recolhidas e abrem na linha; Ver/Criar/Editar/Excluir são colunas", async () => {
    await abrir(permissoesVazias());
    expect($$("thead th").map((t) => t.textContent!.trim()).slice(1, 5)).toEqual(["Ver", "Criar", "Editar", "Excluir"]);
    expect(($("[data-especiais='orcamentos']") as HTMLElement).hidden).toBe(true);
    await clicar($("[data-abrir-especiais='orcamentos']"));
    expect(($("[data-especiais='orcamentos']") as HTMLElement).hidden).toBe(false);
    expect($("[data-especiais='orcamentos']")!.textContent).toContain("Trocar vendedor");
    // Módulo sem especiais não tem o botão
    expect($("[data-abrir-especiais='clientes']")).toBeNull();
  });

  it("clicar uma caixa muda só aquela chave", async () => {
    const p = montarPermissoes({ clientes: ["visualizar"] });
    await abrir(JSON.parse(JSON.stringify(p)));
    await clicar($("[data-permissao='clientes.editar']"));
    await clicar($("[data-permissao='financeiro.fiscal']"));
    const esperado = comoAntes(p); esperado.clientes.editar = true; esperado.financeiro.fiscal = true;
    expect(await salvar()).toEqual(esperado);
  });

  it("marcar a coluna Excluir liga Excluir em todo módulo que tem, e só isso", async () => {
    const p = permissoesVazias();
    await abrir(JSON.parse(JSON.stringify(p)));
    await clicar($("[data-coluna='excluir']"));
    const gravado = await salvar();
    for (const m of MODULOS) for (const a of m.acoes) expect(gravado[m.id][a], `${m.id}.${a}`).toBe(a === "excluir" || (m.id === "dashboard")); // o painel é sempre liberado (fora da matriz)
  });

  it("a busca filtra os módulos; casando numa especial, a linha abre", async () => {
    await abrir(permissoesVazias());
    const input = $<HTMLInputElement>("[data-busca-permissao]")!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      set.call(input, "trocar vend"); input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect($$("[data-modulo-linha]").map((l) => l.getAttribute("data-modulo-linha"))).toEqual(["orcamentos"]);
    expect(($("[data-especiais='orcamentos']") as HTMLElement).hidden).toBe(false);
  });

  it("resumo: conta as permissões ligadas e os módulos visíveis", async () => {
    await abrir(montarPermissoes({ clientes: ["visualizar", "criar"], ordens: ["visualizar", "verSoProprios"] }));
    const r = $("[data-resumo-visibilidade]")!;
    expect(r.getAttribute("data-resumo-permissoes")).toBe("3");
    expect(r.textContent).toMatch(/3 permissões em 2 módulos/);
    expect(r.textContent).toContain("Clientes");
    expect($("[data-modulo-linha='ordens'] [data-limitado]")).not.toBeNull();
  });
});

describe("matriz de perfis: regras puras", () => {
  const orc = SECOES.flatMap((s) => s.modulos).find((m) => m.id === "orcamentos")!;
  it("marcarLinha liga tudo menos a restritiva; desmarcar desliga tudo; chaves alheias intactas", () => {
    const base = { ...permissoesVazias(), licitacoes: { visualizar: true } } as Permissoes;
    const n = marcarLinha(base, orc, true);
    for (const a of orc.acoes) expect(n.orcamentos[a]).toBe(!ehRestritiva(a));
    expect(estadoLinha(n, orc)).toBe("todas");
    expect(n.licitacoes).toEqual({ visualizar: true });
    expect(n.clientes).toBe(base.clientes); // o resto nem é copiado
    expect(estadoLinha(marcarLinha(n, orc, false), orc)).toBe("nenhuma");
    expect(estadoLinha(marcarAcao(base, "orcamentos", "criar", true), orc)).toBe("algumas");
  });
  it("marcarColuna respeita os módulos dados (os da busca)", () => {
    const so = filtrarMatriz("clientes").flatMap((g) => g.modulos.map((x) => x.modulo));
    const n = marcarColuna(permissoesVazias(), "visualizar", so, true);
    expect(n.clientes.visualizar).toBe(true);
    expect(n.ordens.visualizar).toBe(false);
    expect(estadoColuna(n, "visualizar", so)).toBe("todas");
  });
  it("as colunas são as 4 de base e as especiais são o resto, sem perder nenhuma", () => {
    for (const m of MODULOS) {
      const base = m.acoes.filter((a) => COLUNAS_MATRIZ.some((c) => c.acao === a));
      expect([...base, ...especiais(m)].sort()).toEqual([...m.acoes].sort());
    }
  });
  it("resumo ignora a restritiva na contagem e marca o módulo como limitado", () => {
    const r = resumoDoPerfil(montarPermissoes({ orcamentos: ["visualizar", "verSoProprios"] }));
    expect(r.permissoes).toBe(1);
    expect(r.modulos).toEqual([{ id: "orcamentos", label: "Orçamentos", acoes: ["Ver"], limitado: true }]);
  });
});
