// @vitest-environment happy-dom
/**
 * Varredura 16/12: salvar um cadastro NOVO abre a ficha dele, venha o "Novo" de onde vier.
 * O router.refresh() logo depois do push/replace cancelava a ida para a ficha (rota interceptada pela camada da lista):
 * sempre que o "Novo orçamento"/"Novo cliente" vinha de fora da lista (link direto, Painel, outra tela) e de vez em
 * quando pela própria lista. O cadastro saía salvo, o formulário ficava na tela e um 2º clique duplicava. Agora a
 * ficha do criado carrega de novo (abrirFichaCriada), venha de onde vier.
 * Edione, 17/12: o Novo equipamento tinha o mesmo problema (ia para a lista; com origem na ficha de outro equipamento,
 * a ida era cancelada): salvo, abre a ficha do equipamento criado, ou a origem do ?de=, pelo mesmo abrirFichaCriada.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: [] as string[], replace: [] as string[], refresh: 0 }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: (u: string) => nav.push.push(u), replace: (u: string) => nav.replace.push(u), refresh: () => { nav.refresh++; }, back: () => {} }),
  usePathname: () => "/orcamentos/novo", useSearchParams: () => new URLSearchParams(),
}));

let root: Root;
let caixa: HTMLDivElement;
let foiPara: { assign: string[]; replace: string[] };
let equipamentosCriados = 0;

const BASE = {
  clientes: [{ id: "c1", nome: "Hospital Santa Clara Ltda", nomeFantasia: "Hospital Santa Clara" }],
  catalogoServicos: [{ id: "s1", nome: "Limpeza de split", descricao: null, unidade: "UN", valorPadrao: 500 }],
  catalogoProdutos: [], tecnicos: [], termoTemplates: [],
};

beforeAll(async () => {
  await Promise.all([import("@/components/forms/orcamento-form"), import("@/components/providers/permissoes-provider")]);
}, 120_000);

beforeEach(() => {
  nav.push = []; nav.replace = []; nav.refresh = 0;
  foiPara = { assign: [], replace: [] }; equipamentosCriados = 0;
  vi.spyOn(window.location, "assign").mockImplementation((u: string | URL) => { foiPara.assign.push(String(u)); });
  vi.spyOn(window.location, "replace").mockImplementation((u: string | URL) => { foiPara.replace.push(String(u)); });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    if (metodo === "POST" && url === "/api/orcamentos") return new Response(JSON.stringify({ id: "o1" }), { status: 201, headers: { "Content-Type": "application/json" } });
    if (metodo === "POST" && url === "/api/equipamentos") { equipamentosCriados++; return new Response(JSON.stringify({ id: "eq1" }), { status: 201, headers: { "Content-Type": "application/json" } }); }
    return new Response(JSON.stringify(metodo === "GET" && !url.includes("tabela-preco") ? [] : null), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 40)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];

async function montarOrcamento(pelaLista: boolean) {
  const [{ OrcamentoForm }, { PermissoesProvider }] = await Promise.all([import("@/components/forms/orcamento-form"), import("@/components/providers/permissoes-provider")]);
  caixa = document.createElement("div");
  // Aberto pela lista, o "Novo orçamento" vem dentro da página fixa no lugar dela (PaginaNoLugarDaLista)
  if (pelaLista) caixa.setAttribute("data-pagina-fixa-orcamentos", "");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(OrcamentoForm as any, { mode: "novo", clienteIdInicial: "c1", ...BASE }) }));
  });
  await esperar();
  const busca = $("input[placeholder='Pesquisar serviço ou produto por nome ou código...']")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(busca, "Limpe");
    busca.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await esperar();
  await act(async () => { $$("button").find((b) => b.textContent?.includes("Limpeza de split"))!.click(); });
  await esperar();
  await act(async () => { $("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
  await esperar();
}

describe("Novo orçamento salvo abre o orçamento criado", () => {
  it("aberto por link, pelo Painel ou por outra tela: a página do orçamento carrega de novo (sem o router)", async () => {
    await montarOrcamento(false);
    expect(foiPara.replace).toEqual(["/orcamentos/o1"]);
    expect(nav.replace).toEqual([]);
    expect(nav.refresh).toBe(0);
  });

  it("aberto pela lista: também carrega de novo (pelo router, às vezes a ida era cancelada)", async () => {
    await montarOrcamento(true);
    expect(foiPara.replace).toEqual(["/orcamentos/o1"]);
    expect(nav.replace).toEqual([]);
  });
});

async function montarEquipamento({ voltar, pelaLista = false, soTipo = false }: { voltar?: string; pelaLista?: boolean; soTipo?: boolean } = {}) {
  const [{ EquipamentoForm }, { PermissoesProvider }] = await Promise.all([import("@/components/forms/equipamento-form"), import("@/components/providers/permissoes-provider")]);
  caixa = document.createElement("div");
  // Aberto pela lista, o "Novo equipamento" vem no lugar dela (PaginaFixaNoLugarDaLista)
  if (pelaLista) caixa.setAttribute("data-pagina-fixa-lista", "");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(EquipamentoForm, { unidadeIdFixo: "u1", voltar }) }));
  });
  await esperar();
  await act(async () => { $("[data-cadastro-novo] [role=combobox]")!.click(); });
  await act(async () => { $$("[role=option]").find((o) => o.textContent?.includes("Split Hi-Wall"))!.click(); });
  for (const [rotulo, valor] of soTipo ? [] : [["Marca", "Marca Fictícia"], ["Modelo", "MF-12"]]) {
    const campo = $(`input[aria-label="${rotulo}"]`)!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, valor);
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }
  const cadastrar = () => $$("button").find((b) => b.textContent?.includes("Cadastrar equipamento"))!;
  await act(async () => { cadastrar().click(); });
  await esperar();
  return cadastrar;
}
/** Desmonta o formulário para montar de novo no mesmo teste */
function desmontarEquipamento() {
  act(() => root.unmount());
  document.body.removeChild(caixa);
  foiPara.assign = [];
}

describe("Novo equipamento salvo abre a ficha do equipamento criado", () => {
  it("aberto por link ou por outra tela: a ficha carrega de novo (sem o router, que cancelava a ida)", async () => {
    const cadastrar = await montarEquipamento();
    expect(equipamentosCriados).toBe(1);
    expect(foiPara.assign).toEqual(["/equipamentos/eq1"]);
    expect([nav.push, nav.replace, nav.refresh]).toEqual([[], [], 0]);
    // enquanto a ficha carrega, o botão continua salvando: um 2º clique não duplica
    expect(cadastrar().hasAttribute("disabled")).toBe(true);
  });

  it("só com o tipo e o local, sem marca nem modelo: cadastra (a etiqueta pode esperar a visita)", async () => {
    await montarEquipamento({ soTipo: true });
    expect(equipamentosCriados).toBe(1);
    expect(foiPara.assign).toEqual(["/equipamentos/eq1"]);
  });

  it("aberto pela lista: também abre a ficha do criado (não cai na lista)", async () => {
    await montarEquipamento({ pelaLista: true });
    expect(foiPara.assign).toEqual(["/equipamentos/eq1"]);
    expect(nav.push).toEqual([]);
  });

  it("com origem (?de=: a ficha da evaporadora, o PMOC): volta a ela, carregando de novo", async () => {
    await montarEquipamento({ voltar: "/equipamentos/eq9" });
    expect(foiPara.assign).toEqual(["/equipamentos/eq9"]);
    expect(nav.push).toEqual([]);
    desmontarEquipamento();
    await montarEquipamento({ voltar: "/pmoc/p1" });
    expect(foiPara.assign).toEqual(["/pmoc/p1"]);
    // endereço de fora do sistema não é aceito: a ficha do criado
    desmontarEquipamento();
    await montarEquipamento({ voltar: "//golpe.example.com" });
    expect(foiPara.assign).toEqual(["/equipamentos/eq1"]);
  });
});

describe("abrirFichaCriada", () => {
  it("assign por padrão; replace com substituir; e o aviso de sair sem salvar não pergunta", async () => {
    const { abrirFichaCriada } = await import("@/components/listagem/painel-sobre-lista");
    const { EVENTO_FORMULARIO_SALVO } = await import("@/lib/ui/sair-sem-salvar");
    let salvos = 0;
    const ouvir = () => { salvos++; };
    window.addEventListener(EVENTO_FORMULARIO_SALVO, ouvir);
    abrirFichaCriada("/clientes/c9?criado=1");
    abrirFichaCriada("/orcamentos/o9", { substituir: true });
    window.removeEventListener(EVENTO_FORMULARIO_SALVO, ouvir);
    expect(foiPara.assign).toEqual(["/clientes/c9?criado=1"]);
    expect(foiPara.replace).toEqual(["/orcamentos/o9"]);
    expect(salvos).toBe(2);
  });
});
