// @vitest-environment happy-dom
/**
 * Aplicar listas prontas em todos os tipos de equipamento (24/12): a regra da prévia e a janela (API simulada, dados
 * fictícios). O que a empresa já montou, ativo ou inativo, fica como está; só grava no botão.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { listaSugerida, planejarProntos } from "@/lib/checklist/prontos-em-todos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams() }));

describe("a regra", () => {
  it("a sugestão pelo nome (e pelo modelo do relatório); a preventiva, a higienização e o PMOC ficam no checklist atual", () => {
    const s = (nome: string, modeloRelatorio: string | null = null) => listaSugerida({ id: "x", nome, modeloRelatorio });
    expect(["Instalação", "Desinstalação", "Manutenção corretiva", "Limpeza química", "Orçamento/Vistoria"].map((n) => s(n))).toEqual(["INSTALACAO", "DESINSTALACAO", "CORRETIVA", "LIMPEZA_QUIMICA", "VISTORIA"]);
    expect(["Manutenção preventiva", "Higienização", "PMOC", "Elétrica e dutos", "Visita técnica", "Cadastro de equipamentos"].map((n) => s(n))).toEqual([null, null, null, null, null, null]);
    expect(s("Retirada", "DESINSTALACAO")).toBe("DESINSTALACAO");
  });
  it("dois tipos de OS com a mesma lista: um modelo só; o que já tem modelo, ativo ou não, fica", () => {
    const [split, k7] = planejarProntos([
      { id: "a", nome: "Split", modelos: [{ nome: "Corretiva curta", tiposOsIds: ["corr"], ativo: true }, { nome: "Instalação antiga", tiposOsIds: ["inst"], ativo: false }, { nome: "PMOC", tiposOsIds: ["pmoc"], ativo: true }] },
      { id: "b", nome: "Cassete", modelos: [] },
    ], { corr: "CORRETIVA", emerg: "CORRETIVA", inst: "INSTALACAO" });
    expect(split.novos).toEqual([{ servico: "CORRETIVA", nome: "Manutenção corretiva", tiposOsIds: ["emerg"] }]);
    expect(split.mantidos).toEqual([{ nome: "Corretiva curta", ativo: true }, { nome: "Instalação antiga", ativo: false }]);
    expect(k7.novos.map((n) => n.tiposOsIds)).toEqual([["inst"], ["corr", "emerg"]]);
    expect(k7.mantidos).toEqual([]);
  });
});

describe("a janela", () => {
  let root: Root | null = null;
  afterEach(() => { if (root) act(() => root!.unmount()); root = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });
  const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
  const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector(s) as T | null;
  const texto = (s: string) => ($(s)?.textContent ?? "").replace(/\s+/g, " ").trim();
  const posts: any[] = [];
  async function montar(resposta: { status: number; corpo: unknown } = { status: 201, corpo: { criados: 2, tipos: 1 } }) {
    posts.length = 0;
    vi.stubGlobal("fetch", vi.fn(async (_u: string, i?: RequestInit) => {
      if (i?.method === "POST") { posts.push(JSON.parse(String(i.body))); return new Response(JSON.stringify(resposta.corpo), { status: resposta.status }); }
      return new Response(JSON.stringify({
        tiposOs: [{ id: "corr", nome: "Corretiva", sugestao: "CORRETIVA" }, { id: "inst", nome: "Instalação", sugestao: "INSTALACAO" }, { id: "prev", nome: "Preventiva", sugestao: null }],
        tiposEquipamento: [{ id: "a", nome: "Split", modelos: [{ nome: "Curta", tiposOsIds: ["corr"], ativo: true }] }, { id: "b", nome: "Cassete", modelos: [] }],
      }));
    }));
    const { ListasProntasEmTodos } = await import("@/components/cadastros/editores/listas-prontas-em-todos");
    const aplicado = vi.fn();
    const caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root!.render(createElement(ListasProntasEmTodos, { onFechar: () => {}, onAplicado: aplicado })); });
    await esperar();
    return aplicado;
  }
  const mudar = async (id: string, v: string) => {
    const el = $<HTMLSelectElement>(`[data-lista-do-tipo-os="${id}"]`)!;
    await act(async () => { el.value = v; el.dispatchEvent(new Event("change", { bubbles: true })); });
  };

  it("mostra o que cria e o que fica; nada é gravado antes do botão; o desmarcado não vai", async () => {
    const aplicado = await montar();
    expect(posts).toEqual([]);
    expect(texto("[data-resumo-listas]")).toBe("3 modelos de checklist a criar. Os modelos da empresa não mudam.");
    expect(texto('[data-previa-tipo="a"]')).toBe("SplitNovos: InstalaçãoJá montados: Curta");
    await act(async () => { $('[data-previa-tipo="a"] input')!.click(); });
    expect(texto("[data-aplicar-listas]")).toBe("Criar 2 modelos");
    await act(async () => { $("[data-aplicar-listas]")!.click(); });
    await esperar();
    expect(posts).toEqual([{ escolhas: { corr: "CORRETIVA", inst: "INSTALACAO" }, tiposEquipamentoIds: ["b"] }]);
    expect(aplicado).toHaveBeenCalledOnce();
  });
  it("sem nenhuma lista escolhida, nada a criar; o erro do servidor aparece e a janela fica", async () => {
    const aplicado = await montar({ status: 409, corpo: { erro: "Um tipo de OS mudou. Atualize a página." } });
    await mudar("corr", ""); await mudar("inst", "");
    expect(($("[data-aplicar-listas]") as HTMLButtonElement).disabled).toBe(true);
    expect(texto("[data-resumo-listas]")).toBe("Nenhum modelo a criar com esta escolha.");
    await mudar("prev", "VISTORIA");
    await act(async () => { $("[data-aplicar-listas]")!.click(); });
    await esperar();
    expect(texto("[data-erro-listas]")).toBe("Um tipo de OS mudou. Atualize a página.");
    expect(aplicado).not.toHaveBeenCalled();
  });
  it("na tela Tipos de equipamento, um botão à vista abre a janela; quem não gerencia configurações não vê", async () => {
    vi.stubGlobal("fetch", vi.fn(async (u: string) => new Response(JSON.stringify(
      String(u).includes("listas-prontas") ? { tiposOs: [], tiposEquipamento: [] }
        : String(u).startsWith("/api/cadastros/") ? { itens: [], total: 0, pagina: 1, porPagina: 50, contagens: { ativos: 0, inativos: 0, todos: 0 } } : { valor: null }))));
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const { TelaTiposEquipamento } = await import("@/components/config/telas/tipos-equipamento");
    const { permissoesTotais } = await import("@/lib/permissoes");
    const abrir = async (role: "ADMIN" | "OPERADOR", permissoes: any) => {
      if (root) act(() => root!.unmount());
      const caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
      await act(async () => { root!.render(createElement(PermissoesProvider, { role, permissoes, children: createElement(TelaTiposEquipamento) })); });
      await esperar();
    };
    const todas = permissoesTotais();
    await abrir("OPERADOR", { ...todas, configuracoes: { ...(todas as any).configuracoes, gerenciar: false } });
    expect($("[data-abrir-listas-prontas]")).toBeNull();
    await abrir("OPERADOR", todas);
    expect(texto("[data-cabecalho-lista] [data-abrir-listas-prontas]")).toBe("Aplicar listas prontas");
    await act(async () => { $("[data-abrir-listas-prontas]")!.click(); });
    await esperar();
    expect($("[data-aplicar-listas]")).not.toBeNull();
  });
});
