// @vitest-environment happy-dom
/** Biblioteca de climatização na tela: marcar, produtos que vão junto, o que já está no cadastro, importar e permissão. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/servicos", useSearchParams: () => new URLSearchParams("") }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: vi.fn(), confirmar: vi.fn(async () => true) }));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root, caixa: HTMLDivElement, Bib: any, Provider: any, toast: any;
const pedidos: any[] = [];
let resposta: any;
const fechar = vi.fn(), importado = vi.fn();
const espera = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const $ = (s: string) => document.querySelector<HTMLElement>(s)!;
const item = (id: string) => $(`[data-item-biblioteca="${id}"]`);
const caixaDe = (id: string) => item(id).querySelector<HTMLInputElement>("input")!;
const clicar = async (el: HTMLElement) => { await act(async () => { el.click(); }); };

const pesquisar = async (v: string) => {
  const c = $("[data-linha-pesquisa]").querySelector<HTMLInputElement>("input")!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(c, v); c.dispatchEvent(new Event("input", { bubbles: true })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 450)); });
};

beforeAll(async () => {
  ({ toast } = await import("@/components/ui/avisos") as any);
  ({ BibliotecaClimatizacao: Bib } = await import("@/components/climatizacao/biblioteca"));
  ({ PermissoesProvider: Provider } = await import("@/components/providers/permissoes-provider") as any);
  await import("@/lib/climatizacao/biblioteca");
}, 120_000);
beforeEach(() => {
  pedidos.length = 0; resposta = { servicos: 1, produtos: 1, jaExistiam: 0, foraDosMateriais: [] };
  for (const f of [fechar, importado, toast]) f.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === "POST") { pedidos.push(JSON.parse(String(init.body))); return new Response(JSON.stringify(resposta), { status: 201 }); }
    return new Response(JSON.stringify({ servicos: { "corretiva-sensor": "ativo", "corretiva-contatora": "inativo" }, produtos: { "sensor-temperatura": "ativo" } }), { status: 200 });
  }));
});
afterEach(async () => { await act(async () => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });
async function abrir(permissoes: any = permissoesTotais(), role = "ADMIN") {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(Provider, { permissoes, role }, createElement(Bib, { aberto: true, onFechar: fechar, onImportado: importado }))); });
  await espera();
}

describe("gaveta da biblioteca", () => {
  it("marca o serviço, leva os produtos dele e importa só o que foi marcado", async () => {
    await abrir();
    expect($("[data-marcados]").textContent).toBe("Nenhum item marcado");
    expect($("[data-importar-biblioteca]").hasAttribute("disabled")).toBe(true);
    await clicar(caixaDe("corretiva-dreno"));
    expect($("[data-marcados]").textContent).toBe("1 serviço e 1 produto");
    await clicar([...document.querySelectorAll<HTMLElement>("nav button")].find((b) => b.textContent!.includes("Produtos"))!);
    expect([caixaDe("pastilha-bandeja").checked, caixaDe("pastilha-bandeja").disabled]).toEqual([true, true]);
    await clicar($("[data-importar-biblioteca]"));
    await espera();
    expect(pedidos).toEqual([{ servicos: ["corretiva-dreno"], produtos: [] }]);
    expect(toast).toHaveBeenCalledWith("Importação: 1 serviço e 1 produto.");
    expect([importado.mock.calls.length, fechar.mock.calls.length]).toEqual([1, 1]);
  });
  it("o que já está no cadastro aparece preso e não entra no Marcar do grupo; o filtro de equipamento vale", async () => {
    await abrir();
    // O que já está no cadastro sai dos Disponíveis e fica no quadro dele
    expect(item("corretiva-sensor")).toBeNull();
    expect($('[data-card="cadastro"]').textContent).toBe("No cadastro2");
    await clicar($('[data-card="cadastro"]'));
    expect(document.querySelectorAll("[data-item-biblioteca]")).toHaveLength(2);
    await clicar($('[data-card="todos"]'));
    expect([caixaDe("corretiva-sensor").checked, caixaDe("corretiva-sensor").disabled, item("corretiva-sensor").textContent!.includes("No cadastro")]).toEqual([true, true, true]);
    expect(item("corretiva-contatora").textContent).toContain("Inativo");
    await clicar($('[data-equipamento-biblioteca="cassete"]'));
    expect(item("instalacao-hi-wall-9")).toBeNull();
    expect(item("instalacao-cassete-36")).not.toBeNull();
    await clicar($('[data-grupo="corretiva"] [data-marcar-grupo]'));
    await clicar($("[data-importar-biblioteca]"));
    await espera();
    expect(pedidos[0].servicos).toContain("corretiva-dreno");
    expect(pedidos[0].servicos).not.toContain("corretiva-sensor");
    expect(pedidos[0].servicos).not.toContain("corretiva-contatora");
    expect(pedidos[0].servicos).not.toContain("corretiva-compressor-12");
  });
  it("pesquisa por palavras em qualquer ordem, sem acento e sem ponto no milhar; os quadros acompanham", async () => {
    await abrir();
    await pesquisar("12000 hi-wall instalacao");
    expect([...document.querySelectorAll("[data-item-biblioteca]")].map((e) => e.getAttribute("data-item-biblioteca"))).toEqual(["instalacao-hi-wall-12"]);
    expect($('[data-card="todos"]').textContent).toBe("Todos1");
    // Marcar tudo vale só para o que está à vista; o marcado continua ao mudar a pesquisa
    await clicar($("[data-marcar-todos]"));
    expect($("[data-barra-contagem]").textContent).toBe("1 registro selecionado");
    await pesquisar("nada parecido");
    expect(item("instalacao-hi-wall-12")).toBeNull();
    expect($("[data-marcados]").getAttribute("data-marcados")).not.toBe("0");
    await clicar($("[data-limpar-sem-resultado]"));
    expect(caixaDe("instalacao-hi-wall-12").checked).toBe(true);
    await clicar($("[data-limpar-escolha]"));
    expect($("[data-marcados]").getAttribute("data-marcados")).toBe("0");
  });
  it("os detalhes mostram a descrição e os materiais; o aviso diz o que ficou fora dos materiais", async () => {
    resposta.foraDosMateriais = [{ nome: "Tubo", motivo: "UNIDADE" }, { nome: "Fita", motivo: "INATIVO" }];
    await abrir();
    await clicar($('[data-detalhes="corretiva-dreno"]'));
    expect($("[data-detalhe-aberto]").textContent).toContain("teste de escoamento");
    expect($("[data-detalhe-aberto]").textContent).toContain("Pastilha bactericida para bandeja1 un");
    await clicar(caixaDe("corretiva-dreno"));
    await clicar($("[data-importar-biblioteca]"));
    await espera();
    expect(toast.mock.calls[0][0]).toBe("Importação: 1 serviço e 1 produto. Fora dos materiais: “Tubo” tem outra unidade e mais 1.");
  });
  it("quem só cadastra produtos vê só os produtos", async () => {
    await abrir({ estoque: { cadastrarProdutos: true } }, "USUARIO");
    expect(item("corretiva-dreno")).toBeNull();
    await clicar(caixaDe("fluido-r32"));
    await clicar($("[data-importar-biblioteca]"));
    await espera();
    expect(pedidos).toEqual([{ servicos: [], produtos: ["fluido-r32"] }]);
  });
});
