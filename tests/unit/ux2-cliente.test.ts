// @vitest-environment happy-dom
/**
 * UX-2 "Achar o cliente e agir" (E1 + E5 da auditoria de UX):
 *  - E1: o form de EQUIPAMENTO usa o MESMO seletor de cliente da Nova OS — busca que filtra
 *    de verdade, "+ Novo cliente" com RBAC (clientes.criar) e o criado já selecionado;
 *  - E5: a ficha do cliente tem "Nova OS" e "Novo orçamento" (RBAC ordens/orcamentos.criar,
 *    só cliente ativo), e salvar um cliente NOVO aterrissa na ficha dele (?criado=1 → toast).
 */
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ sp: new URLSearchParams(), push: [] as string[], replace: [] as string[] }));
// Toast da casa (components/ui/avisos): o host <Avisos/> não está montado no teste — captura as chamadas
const avisos = vi.hoisted(() => ({ lista: [] as [string, string][] }));
vi.mock("@/components/ui/avisos", async (orig) => ({
  ...(await orig<typeof import("@/components/ui/avisos")>()),
  toast: (m: string, t = "sucesso") => { avisos.lista.push([m, t]); },
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => nav.sp,
  usePathname: () => "/",
  useRouter: () => ({ push: (u: string) => nav.push.push(u), replace: (u: string) => nav.replace.push(u), refresh: () => {}, back: () => {} }),
}));

type Resp = unknown | ((init?: RequestInit) => unknown);
let rotas: Record<string, Resp> = {};
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

let root: Root;
let caixa: HTMLDivElement;
const flush = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const $$ = (sel: string) => [...caixa.querySelectorAll(sel)] as HTMLElement[];
async function clicar(el: Element | null | undefined) {
  expect(el).toBeTruthy();
  await act(async () => { (el as HTMLElement).click(); });
  await flush();
}
async function digitar(el: Element | null, valor: string) {
  expect(el).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, valor);
    el!.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await flush();
}
async function montar(el: any, permissoes: Permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
  await flush();
}

const CLIENTES = [
  { id: "c1", nome: "Hospital Santa Clara Ltda", nomeFantasia: "Hospital Santa Clara", cpfCnpj: "11.111.111/0001-11" },
  ...Array.from({ length: 7 }, (_, i) => ({ id: `cx${i}`, nome: `Cliente ${i + 1}`, nomeFantasia: null, cpfCnpj: null })),
];

beforeEach(() => {
  nav.sp = new URLSearchParams();
  nav.push = []; nav.replace = [];
  chamadas.length = 0;
  rotas = {
    "GET /api/clientes": CLIENTES,
    "GET /api/tipos-equipamento": [],
    "GET /api/configuracoes": {},
    "GET /api/unidades?clienteId=c1": [{ id: "u1", nome: "Matriz", cidade: "São Paulo", clienteId: "c1" }],
    "POST /api/clientes": { id: "c-novo", nome: "Clínica Vida Nova", nomeFantasia: null },
  };
  globalThis.fetch = vi.fn(async (u: any, init?: RequestInit) => {
    const metodo = (init?.method ?? "GET").toUpperCase();
    const url = String(u);
    chamadas.push({ url, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : null });
    const r = rotas[`${metodo} ${url}`];
    if (r === undefined) return new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } });
    return new Response(JSON.stringify(typeof r === "function" ? (r as any)(init) : r), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as any;
});
afterEach(async () => {
  await act(async () => root?.unmount());
  caixa?.remove();
});

/* ───────── E1: form de equipamento ───────── */
describe("E1: equipamento usa o seletor de cliente da Nova OS", () => {
  async function montarEquipamento(permissoes: Permissoes = permissoesTotais()) {
    const { EquipamentoForm } = await import("@/components/forms/equipamento-form");
    await montar(createElement(EquipamentoForm, {}), permissoes);
  }

  it("a busca FILTRA de verdade e escolher o cliente carrega as unidades dele", { timeout: 40000 }, async () => {
    await montarEquipamento();
    // o combobox antigo (que não filtrava) sumiu
    expect($('input[placeholder*="2+ letras"]')).toBeNull();
    // abre o seletor novo
    await clicar($$("button").find((b) => b.textContent!.includes("Selecione o cliente")));
    expect($$("button").filter((b) => b.textContent!.startsWith("Cliente ")).length).toBe(7);
    await digitar($('input[placeholder*="Pesquisar cliente"]'), "santa");
    const opcoes = $$("button").filter((b) => b.textContent!.includes("Hospital Santa Clara"));
    expect(opcoes.length).toBe(1);
    expect($$("button").filter((b) => b.textContent!.startsWith("Cliente ")).length).toBe(0);
    await clicar(opcoes[0]);
    expect(chamadas.some((c) => c.url === "/api/unidades?clienteId=c1")).toBe(true);
  });

  it("'+ Novo cliente' cria pela API e JÁ seleciona (RBAC: some sem clientes.criar)", { timeout: 40000 }, async () => {
    await montarEquipamento();
    await clicar($$("button").find((b) => b.textContent!.includes("Selecione o cliente")));
    await clicar($$("button").find((b) => b.textContent!.includes("Novo cliente")));
    // mini-cadastro do CLIENTE (o mesmo da Nova OS)
    const dialogo = $('[role="dialog"]')!;
    expect(dialogo.textContent).toContain("CPF / CNPJ");
    const inputs = [...dialogo.querySelectorAll("input:not([type=radio])")];
    await digitar(inputs[0], "12345678000190"); // CPF/CNPJ
    await digitar(inputs[1], "Clínica Vida Nova"); // Nome / razão social
    await clicar([...dialogo.querySelectorAll("button")].find((b) => b.textContent!.includes("Salvar")));
    expect(chamadas.find((c) => c.metodo === "POST" && c.url === "/api/clientes")?.corpo?.nome).toBe("Clínica Vida Nova");
    // selecionado: o botão do seletor mostra o criado e as unidades dele são buscadas
    expect($$("button").some((b) => b.textContent!.includes("Clínica Vida Nova"))).toBe(true);
    expect(chamadas.some((c) => c.url === "/api/unidades?clienteId=c-novo")).toBe(true);

    // sem clientes.criar: a opção não existe
    await act(async () => root.unmount()); caixa.remove();
    await montarEquipamento(montarPermissoes({ equipamentos: ["visualizar", "criar", "editar"], clientes: ["visualizar"] }));
    await clicar($$("button").find((b) => b.textContent!.includes("Selecione o cliente")));
    expect($$("button").some((b) => b.textContent!.includes("Novo cliente"))).toBe(false);
  });
});

/* ───────── E5: ficha do cliente ───────── */
const CLIENTE_FICHA: any = {
  id: "cl1", nome: "Hospital Santa Clara Ltda", nomeFantasia: "Hospital Santa Clara",
  tipoPessoa: "JURIDICA", cpfCnpj: "11.111.111/0001-11", ativo: true, statusFinanceiro: "ADIMPLENTE",
  unidades: [], anexos: [], contatosCliente: [], interacoes: [], _count: { contratos: 1 },
};

describe("E5: ficha do cliente com 'Nova OS'/'Novo orçamento' e pós-salvar na ficha", () => {
  async function montarCliente(permissoes: Permissoes = permissoesTotais(), initialData?: any, consulta = false) {
    const { ClienteForm } = await import("@/components/forms/cliente-form");
    await montar(createElement(ClienteForm, { initialData, consulta }), permissoes);
  }
  // O menu abre em portal (no <body>), fora da caixa da tela
  const itensDoMenu = () => [...document.querySelectorAll("[data-menu-acoes] [data-item]")].map((a) => [a.getAttribute("data-item"), a.getAttribute("href")]);

  // Leva H (mudança intencional): os atalhos "Nova OS"/"Novo orçamento"/"Enviar documentação" viraram o botão único
  // "Novo ▾" do cabeçalho da ficha (consulta), com os mesmos links e o mesmo RBAC; na edição, o cabeçalho é só salvar
  it("botão único “Novo ▾” com os links certos; RBAC; só cliente ativo; não aparece no 'novo' nem na edição", { timeout: 40000 }, async () => {
    await montarCliente(permissoesTotais(), CLIENTE_FICHA, true);
    expect($$("[data-menu-novo]").length).toBe(1);
    await clicar($("[data-menu-novo]"));
    expect(itensDoMenu()).toEqual([
      ["novo-os", "/ordens/nova?clienteId=cl1"],
      ["novo-equipamento", "/equipamentos/novo?clienteId=cl1&de=%2Fclientes%2Fcl1"],
      ["novo-orcamento", "/orcamentos/novo?clienteId=cl1"],
      ["novo-contrato", "/contratos/novo?clienteId=cl1"],
      ["novo-documentacao", "/documentacao-equipe/novo?clienteId=cl1"],
    ]);
    // os botões repetidos de antes saíram
    expect($("[data-nova-os]")).toBeNull();
    expect($("[data-novo-orcamento]")).toBeNull();
    expect($("[data-atalho-documentacao]")).toBeNull();
    await act(async () => root.unmount()); caixa.remove();

    // só ordens.criar: o menu só oferece a OS
    await montarCliente(montarPermissoes({ clientes: ["visualizar"], ordens: ["criar"] }), CLIENTE_FICHA, true);
    await clicar($("[data-menu-novo]"));
    expect(itensDoMenu()).toEqual([["novo-os", "/ordens/nova?clienteId=cl1"]]);
    await act(async () => root.unmount()); caixa.remove();

    // sem nenhuma permissão de criar: sem botão (a ficha continua)
    await montarCliente(montarPermissoes({ clientes: ["visualizar", "editar"] }), CLIENTE_FICHA, true);
    expect($("[data-menu-novo]")).toBeNull();
    await act(async () => root.unmount()); caixa.remove();

    // cliente inativo: sem "Novo" (não se abre OS para inativo)
    await montarCliente(permissoesTotais(), { ...CLIENTE_FICHA, ativo: false }, true);
    expect($("[data-menu-novo]")).toBeNull();
    await act(async () => root.unmount()); caixa.remove();

    // edição e cadastro novo: sem "Novo"
    await montarCliente(permissoesTotais(), CLIENTE_FICHA);
    expect($("[data-menu-novo]")).toBeNull();
    await act(async () => root.unmount()); caixa.remove();
    await montarCliente(permissoesTotais(), undefined);
    expect($("[data-menu-novo]")).toBeNull();
  });

  it("salvar um cliente NOVO aterrissa na ficha dele (?criado=1), onde está o “Novo ▾”", { timeout: 40000 }, async () => {
    const foiPara: string[] = [];
    const assign = vi.spyOn(window.location, "assign").mockImplementation((u: string | URL) => { foiPara.push(String(u)); });
    onTestFinished(() => assign.mockRestore());
    rotas["POST /api/clientes"] = { id: "c-novo" };
    await montarCliente();
    // CNPJ fictício com o dígito verificador certo: o salvar confere o formato do que foi digitado (Erro no campo)
    await digitar($('input[name="cpfCnpj"]'), "11.222.333/0001-81");
    await digitar($('input[name="nomeFantasia"]'), "Clínica Vida Nova");
    await clicar($$("button").find((b) => b.textContent!.trim() === "Salvar"));
    expect(chamadas.some((c) => c.metodo === "POST" && c.url === "/api/clientes")).toBe(true);
    // Leva H: "Salvar" leva à ficha (consulta, com o "Novo ▾");
    // Aberto fora da lista, a ficha carrega de novo (o router.refresh cancelava a ida: abrirFichaCriada)
    expect(foiPara).toEqual(["/clientes/c-novo?criado=1"]);
    expect(nav.push).toEqual([]);
  });

  it("chegando com ?criado=1: toast de sucesso e a URL é limpa", { timeout: 40000 }, async () => {
    nav.sp = new URLSearchParams("criado=1");
    await montarCliente(permissoesTotais(), CLIENTE_FICHA);
    expect(avisos.lista).toContainEqual(["Cliente cadastrado.", "sucesso"]);
    expect(nav.replace).toEqual(["/clientes/cl1/editar"]);
  });
});
