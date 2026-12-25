// @vitest-environment happy-dom
/**
 * NOVO CADASTRO igual ao do Conta Azul (23/12): uma página só com seções que recolhem, nome fantasia primeiro e obrigatório,
 * razão social em Informações fiscais, código, RG, data de nascimento ou de abertura, "Consultar dados", e no rodapé só
 * Cancelar e Salvar. O cadastro só de fornecedor tem endereço e informações fiscais.
 */
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { nomesAoTrocarTipo, nomesNoFormulario, nomesParaGravar } from "@/lib/clientes/nomes-formulario";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<typeof import("@/components/ui/avisos")>()), toast: () => {} }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(), usePathname: () => "/",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }),
}));

let rotas: Record<string, { status?: number; corpo: unknown }> = {};
let chamadas: { metodo: string; url: string; corpo?: any }[] = [];
let root: Root; let caixa: HTMLDivElement;
const flush = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
async function clicar(el: Element | null | undefined) { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await flush(); }
async function digitar(el: Element | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await flush();
}
const erroDe = (nome: string) => txt($(`[data-campo-nome="${nome}"] [data-erro-campo]`));

async function montar(props: Record<string, unknown> = {}) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { ClienteForm } = await import("@/components/forms/cliente-form");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(ClienteForm, props as any) })); });
  await flush();
}

beforeEach(() => {
  rotas = {}; chamadas = [];
  globalThis.fetch = vi.fn(async (u: any, init?: RequestInit) => {
    const metodo = (init?.method ?? "GET").toUpperCase();
    const url = String(u);
    chamadas.push({ metodo, url, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    const r = rotas[`${metodo} ${url}`];
    return new Response(JSON.stringify(r?.corpo ?? {}), { status: r?.status ?? 200, headers: { "Content-Type": "application/json" } });
  }) as any;
});
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; });

const secoes = () => [...caixa.querySelectorAll("[data-secao-cadastro]")].map((s) => s.getAttribute("data-secao-cadastro"));
const aberta = (id: string) => $(`button[data-aba="${id}"]`)?.getAttribute("aria-expanded") === "true";
const post = () => chamadas.find((c) => c.metodo === "POST");
const semSair = () => { const a = vi.spyOn(window.location, "assign").mockImplementation(() => {}); onTestFinished(() => a.mockRestore()); };

describe("os nomes: regra pura", () => {
  it("na empresa, sem razão social o fantasia vale pelos dois; na pessoa física, nada muda", () => {
    expect(nomesParaGravar("JURIDICA", { nome: " ", nomeFantasia: "Clínica" })).toEqual({ nome: "Clínica", nomeFantasia: "Clínica" });
    expect(nomesParaGravar("JURIDICA", { nome: "Clínica Ltda", nomeFantasia: "Clínica" })).toEqual({ nome: "Clínica Ltda", nomeFantasia: "Clínica" });
    expect(nomesParaGravar("FISICA", { nome: "Maria", nomeFantasia: "" })).toEqual({ nome: "Maria", nomeFantasia: "" });
  });
  it("o cadastro que só tem razão social aparece com ela no fantasia, e salvar sem trocar o nome não grava fantasia", () => {
    const c = { nome: "Clínica Ltda", nomeFantasia: null };
    expect(nomesNoFormulario("JURIDICA", c)).toEqual({ nome: "Clínica Ltda", nomeFantasia: "Clínica Ltda" });
    expect(nomesParaGravar("JURIDICA", nomesNoFormulario("JURIDICA", c), c)).toEqual({ nome: "Clínica Ltda", nomeFantasia: "" });
    expect(nomesParaGravar("JURIDICA", { nome: "Clínica Ltda", nomeFantasia: "Clínica" }, c).nomeFantasia).toBe("Clínica");
  });
  it("sem documento, a razão social copiada acompanha o fantasia; com documento ou nomes diferentes, fica", () => {
    const copia = { ...nomesParaGravar("JURIDICA", { nome: "", nomeFantasia: "Padaria" }), cpfCnpj: null };
    const f = nomesNoFormulario("JURIDICA", copia);
    expect(f).toEqual({ nome: "", nomeFantasia: "Padaria" });
    // salvar sem mexer não muda nada; trocar o fantasia troca os dois
    expect(nomesParaGravar("JURIDICA", f, copia)).toEqual({ nome: "Padaria", nomeFantasia: "Padaria" });
    expect(nomesParaGravar("JURIDICA", { ...f, nomeFantasia: "Padaria Nova" }, copia)).toEqual({ nome: "Padaria Nova", nomeFantasia: "Padaria Nova" });
    expect(nomesNoFormulario("JURIDICA", { ...copia, cpfCnpj: "11222333000181" }).nome).toBe("Padaria");
    expect(nomesNoFormulario("JURIDICA", { nome: "Padaria Ltda", nomeFantasia: "Padaria" }).nome).toBe("Padaria Ltda");
  });
  it("trocar o tipo leva o nome já digitado para o campo obrigatório", () => {
    expect(nomesAoTrocarTipo("FISICA", { nome: "", nomeFantasia: "Maria" })).toEqual({ nome: "Maria", nomeFantasia: "" });
    expect(nomesAoTrocarTipo("JURIDICA", { nome: "Clínica", nomeFantasia: "" })).toEqual({ nome: "", nomeFantasia: "Clínica" });
    expect(nomesAoTrocarTipo("JURIDICA", { nome: "Clínica Ltda", nomeFantasia: "Clínica" })).toBeNull();
  });
});

describe("o formulário", () => {
  it("uma página só, na ordem do Conta Azul; o título recolhe e abre a seção sem perder o que foi digitado", async () => {
    await montar();
    expect(secoes()).toEqual(["geral", "adicionais", "fiscais", "endereco", "contatos", "enderecos", "cobranca", "observacoes", "documentos"]);
    expect($("[role=tablist]")).toBeNull();
    expect(aberta("geral")).toBe(true);
    await digitar($('input[name="nomeFantasia"]'), "Clínica");
    await clicar($('button[data-aba="geral"]'));
    expect(aberta("geral")).toBe(false);
    expect($('[data-aba-painel="geral"]')!.classList.contains("hidden")).toBe(true);
    await clicar($('button[data-aba="geral"]'));
    expect($<HTMLInputElement>('input[name="nomeFantasia"]')!.value).toBe("Clínica");
  });

  it("nome fantasia obrigatório nos Dados gerais; razão social opcional em Informações fiscais", async () => {
    semSair(); rotas["POST /api/clientes"] = { status: 201, corpo: { id: "novo" } };
    await montar();
    expect($('[data-aba-painel="geral"] input[name="nomeFantasia"]')).toBeTruthy();
    expect($('[data-aba-painel="fiscais"] input[name="nome"]')).toBeTruthy();
    await clicar($("[data-salvar-cliente]"));
    expect(erroDe("nomeFantasia")).toBe("Informe o nome fantasia.");
    expect(post()).toBeUndefined();
    await digitar($('input[name="nomeFantasia"]'), "Clínica Nova");
    await digitar($('input[name="codigo"]'), "C-1");
    await clicar($("[data-salvar-cliente]"));
    expect(post()!.corpo).toMatchObject({ nome: "Clínica Nova", nomeFantasia: "Clínica Nova", codigo: "C-1", cpfCnpj: null });
  });

  it("pessoa física: nome completo nos Dados gerais, RG e nascimento nas adicionais, sem razão social", async () => {
    await montar({ initialData: { id: "c1", tipoPessoa: "FISICA", nome: "Maria", rg: "123", dataNascimento: new Date("1990-05-20T00:00:00Z"), unidades: [], contatosCliente: [], anexos: [], ativo: true } });
    expect($('[data-aba-painel="geral"] input[name="nome"]')).toBeTruthy();
    expect($('[data-aba-painel="fiscais"] input[name="nome"]')).toBeNull();
    expect($<HTMLInputElement>('[data-aba-painel="adicionais"] input[name="rg"]')!.value).toBe("123");
    expect($<HTMLInputElement>('[data-aba-painel="adicionais"] input[aria-label="Data de nascimento"]')!.value).toBe("20/05/1990");
  });

  it("Consultar dados: preenche razão social, fantasia e abertura e abre Informações fiscais", async () => {
    rotas["GET /api/cnpj/11222333000181"] = { corpo: { nome: "Clinica Exemplo Ltda", nomeFantasia: "", dataAbertura: "2010-01-15", cidade: "Goiânia", estado: "GO", endereco: "Rua A", cep: "74000-000" } };
    await montar();
    expect(txt($("[data-consultar-cnpj]"))).toBe("Consultar dados");
    expect(aberta("fiscais")).toBe(false);
    await digitar($('input[name="cpfCnpj"]'), "11.222.333/0001-81");
    await clicar($("[data-consultar-cnpj]"));
    expect(aberta("fiscais")).toBe(true);
    expect($<HTMLInputElement>('input[name="nome"]')!.value).toMatch(/Clinica Exemplo Ltda/i);
    expect($<HTMLInputElement>('input[name="nomeFantasia"]')!.value).toMatch(/Clinica Exemplo Ltda/i);
    expect($<HTMLInputElement>('input[aria-label="Data de abertura"]')!.value).toBe("15/01/2010");
  });

  it("rodapé: Cancelar e um Salvar só", async () => {
    await montar();
    expect($("[data-cancelar-cliente], [data-sair-da-tela]")).toBeTruthy();
    expect(caixa.querySelectorAll("[data-salvar-cliente]")).toHaveLength(1);
    expect(caixa.textContent).not.toContain("Salvar e continuar");
  });

  it("só fornecedor: endereço, informações fiscais e contatos no formulário e no que grava; as seções do cliente não aparecem", async () => {
    semSair(); rotas["POST /api/cadastros-perfis/fornecedor"] = { status: 201, corpo: { id: "f1", href: "/clientes/fornecedor/f1" } };
    await montar({ perfilInicial: "fornecedor" });
    expect(secoes()).toEqual(["geral", "adicionais", "fiscais", "endereco", "contatos", "padrao-fornecedor", "observacoes"]);
    expect($("[data-marcadores-os]")).toBeTruthy();
    await clicar($("[data-salvar-cliente]"));
    expect(erroDe("nomeFantasia")).toBe("Informe o nome fantasia.");
    await digitar($('input[name="nomeFantasia"]'), "Peças");
    await digitar($('input[name="nome"]'), "Peças Ltda");
    await digitar($('input[name="inscricaoEstadual"]'), "123");
    await digitar($('input[name="endereco"]'), "Rua A");
    await clicar($("[data-salvar-cliente]"));
    expect(post()!.corpo).toMatchObject({ nome: "Peças", razaoSocial: "Peças Ltda", inscricaoEstadual: "123", endereco: "Rua A", tipoPessoa: "JURIDICA", contatos: [], marcadorIds: [] });
  });

  it("fornecedor: a categoria e o centro de custo padrão aparecem com o código, e no salvar vai só o que mudou", async () => {
    semSair(); rotas["PUT /api/cadastros-perfis/fornecedor/f1"] = { corpo: { id: "f1" } };
    rotas["GET /api/cadastros/centros-custo?ativo=todos"] = { corpo: [{ id: "c1", nome: "Frota", codigo: "10.01", ativo: true }, { id: "c2", nome: "Obras", codigo: "2.02", ativo: true }] };
    rotas["GET /api/cadastros/categorias-financeiras?ativo=todos"] = { corpo: [{ id: "k1", nome: "Peças", tipo: "DESPESA", grupo: false, ativo: true }] };
    await montar({ fornecedorAvulso: { id: "f1", nome: "Peças", documento: null, telefone: null, email: null, observacoes: null, perfilFornecedor: true, categoriaPadraoId: "k1", centroCustoPadraoId: "c1" } });
    const campo = $("[data-padrao-fornecedor] [data-seletor-cadastro='centros-custo']")!;
    expect(txt($("[data-padrao-fornecedor]"))).toContain("Peças");
    expect(txt(campo)).toContain("10.01 Frota");
    await clicar(campo.querySelector("button"));
    await clicar(campo.querySelector("[data-opcao='c2']"));
    await clicar($("[data-salvar-cliente]"));
    expect(chamadas.find((c) => c.metodo === "PUT")!.corpo.padraoFornecedor).toEqual({ centroCustoId: "c2" });
  });

  it("só fornecedor (editar): os contatos e os marcadores gravados aparecem, e no salvar vai só a lista em que a pessoa mexeu (#1762); desmarcar Cliente não esconde os do cadastro", async () => {
    semSair(); rotas["PUT /api/cadastros-perfis/fornecedor/f1"] = { corpo: { id: "f1" } };
    await montar({ fornecedorAvulso: { id: "f1", nome: "Peças", documento: null, telefone: null, email: null, observacoes: null, perfilFornecedor: true,
      contatos: [{ id: "ct1", nome: "Leo", cargo: null, tipo: "OUTRO", telefone: "(62) 3333-4444", whatsapp: null, email: null, principal: true }], marcadores: [{ id: "m1", nome: "Importado", cor: "#2563eb" }] } });
    expect(txt($("[data-secao-contatos]"))).toContain("Leo");
    expect($('[data-marcador-os="m1"]')).toBeTruthy();
    await clicar($('[data-marcador-os="m1"] button'));
    await clicar($("[data-salvar-cliente]"));
    const put = chamadas.find((c) => c.metodo === "PUT")!;
    expect(put.corpo.marcadorIds).toEqual([]);
    expect(put.corpo).not.toHaveProperty("contatos"); // sem mexer, o contato que outra pessoa pôs enquanto isso continua
  });

  it("cadastro com a etiqueta Cliente desmarcada: Contatos e Marcadores continuam no formulário", async () => {
    await montar({ initialData: { id: "c1", tipoPessoa: "JURIDICA", nome: "Clínica Ltda", perfilCliente: false, fornecedor: { id: "f1", nome: "Clínica", perfilFornecedor: true }, unidades: [], contatosCliente: [], anexos: [], ativo: true } });
    expect(secoes()).toContain("contatos");
    expect(secoes()).not.toContain("enderecos");
    expect($("[data-marcadores-os]")).toBeTruthy();
  });

  it("?aba= na edição abre a seção pedida", async () => {
    await montar({ abaInicial: "documentos", initialData: { id: "c1", tipoPessoa: "JURIDICA", nome: "Clínica Ltda", unidades: [], contatosCliente: [], anexos: [], ativo: true } });
    expect(aberta("documentos")).toBe(true);
    expect(aberta("historico")).toBe(false);
    expect(secoes().slice(-4)).toEqual(["documentos", "portal", "historico", "comunicacao"]);
  });
});
