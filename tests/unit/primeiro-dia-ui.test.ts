// @vitest-environment happy-dom
/**
 * O PRIMEIRO DIA de uma empresa que acabou de assinar (docs/varredura/primeiro-dia.md): conta vazia, ninguém fica preso.
 *  - o cliente e a conta financeira que faltam nascem dentro da receita e da despesa, sem perder o que foi digitado;
 *  - a lista vazia mostra o primeiro passo;
 *  - o usuário novo pede o perfil; o colaborador novo já segue para o convite do app;
 *  - a Implantação oferece o cadastro pela tela.
 *   npx vitest run tests/unit/primeiro-dia-ui
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais, permissoesVazias } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/x", useSearchParams: () => new URLSearchParams("") }));
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<typeof import("@/components/ui/avisos")>()), toast: vi.fn(), confirmar: async () => true }));

let root: Root | null = null; let caixa: HTMLDivElement;
let chamadas: { url: string; metodo: string; corpo: any }[] = [];
let respostas: Record<string, { status: number; corpo: unknown }> = {};
const flush = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.body.querySelector<T>(s);
const txt = (e: Element | null | undefined) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
const botao = (t: string) => [...document.querySelectorAll("button")].find((b) => txt(b).endsWith(t)) ?? null;
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await flush(); };
const digitar = async (el: HTMLInputElement, v: string) => {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); });
  await flush();
};
const montar = async (el: ReactElement, permissoes = permissoesTotais()) => {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
  await flush();
};
beforeEach(() => {
  chamadas = []; respostas = {}; nav.push.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (u: any, init: any = {}) => {
    const url = String(u); const metodo = init.method ?? "GET";
    chamadas.push({ url, metodo, corpo: typeof init.body === "string" ? JSON.parse(init.body) : null });
    const r = respostas[`${metodo} ${url.split("?")[0]}`] ?? { status: 200, corpo: [] };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); root = null; vi.unstubAllGlobals(); document.body.innerHTML = ""; });

describe("Nova receita sem nenhum cliente", () => {
  const combo = async (props: any = {}, permissoes = permissoesTotais()) => {
    const { ClienteCombobox } = await import("@/components/ui/cliente-combobox");
    const onChange = vi.fn();
    await montar(createElement(ClienteCombobox, { value: "", onChange, ...props }), permissoes);
    const campo = $<HTMLInputElement>('input[aria-label="Pesquisar cliente"]')!;
    return { onChange, campo };
  };
  it("o cliente nasce ali, com o nome pesquisado, e já fica escolhido", async () => {
    respostas["POST /api/clientes"] = { status: 201, corpo: { id: "novo", nome: "Padaria Trigo", nomeFantasia: null, cpfCnpj: null } };
    const { onChange, campo } = await combo();
    await digitar(campo, "Padaria Trigo");
    expect(txt($("[data-novo-cliente]"))).toBe("Criar “Padaria Trigo”");
    await clicar($("[data-novo-cliente]"));
    expect([...document.querySelectorAll<HTMLInputElement>("input")].some((i) => i.value === "Padaria Trigo")).toBe(true);
    await digitar(document.querySelector<HTMLInputElement>("[role=dialog] input")!, "11.222.333/0001-81");
    await clicar(botao("Salvar e selecionar"));
    expect(chamadas.find((c) => c.metodo === "POST")).toMatchObject({ url: "/api/clientes", corpo: { nome: "Padaria Trigo" } });
    expect(onChange).toHaveBeenCalledWith("novo", expect.objectContaining({ id: "novo", nome: "Padaria Trigo" }));
  });
  it("pesquisou o CNPJ: ele vai no documento, não no nome", async () => {
    const { campo } = await combo();
    await digitar(campo, "11.222.333/0001-81");
    await clicar($("[data-novo-cliente]"));
    const valores = [...document.querySelectorAll<HTMLInputElement>("[role=dialog] input")].map((i) => i.value.replace(/\D/g, ""));
    expect(valores).toContain("11222333000181");
    expect([...document.querySelectorAll<HTMLInputElement>("[role=dialog] input")].filter((i) => i.value.includes("11.222.333/0001-81") || i.value === "11222333000181")).toHaveLength(1);
  });
  it("sem permissão de criar cliente, ou onde só se escolhe (semCriar): não oferece", async () => {
    const { campo } = await combo({}, permissoesVazias());
    await digitar(campo, "Padaria");
    expect($("[data-clientes-vazio]")).toBeTruthy();
    expect($("[data-novo-cliente]")).toBeNull();
    await act(async () => root!.unmount()); caixa.remove();
    const b = await combo({ semCriar: true });
    await digitar(b.campo, "Padaria");
    expect($("[data-novo-cliente]")).toBeNull();
  });
});

describe("lista vazia", () => {
  it("mostra o primeiro passo; na busca sem resultado, só o Limpar pesquisa", async () => {
    const [{ PrimeiraVez, SemResultado }, { AcaoVazio }] = await Promise.all([import("@/components/ui/sem-dado"), import("@/components/listagem/acao-vazio")]);
    const acao = createElement(AcaoVazio, { rotulo: "Novo contrato", href: "/contratos/novo" });
    await montar(createElement(PrimeiraVez, { frase: "Nenhum contrato cadastrado.", acao }));
    expect($("[data-acao-vazio]")!.getAttribute("href")).toBe("/contratos/novo");
    await act(async () => root!.unmount()); caixa.remove();
    await montar(createElement(SemResultado, { busca: "abc", rotulo: "Limpar pesquisa", onLimpar: () => {} }));
    expect($("[data-acao-vazio]")).toBeNull();
    expect(botao("Limpar pesquisa")).toBeTruthy();
  });
});

describe("Novo usuário", () => {
  it("pede o perfil de acesso: sem ele não cria nem convida", async () => {
    respostas["GET /api/cadastros/perfis-acesso"] = { status: 200, corpo: [{ id: "p1", nome: "Gestor", ativo: true }] };
    const { criarEditorUsuario } = await import("@/components/cadastros/editores/editor-usuario") as any;
    const Editor = criarEditorUsuario("eu");
    await montar(createElement(Editor, { item: null, aberto: true, onFechar: () => {}, onSalvo: () => {} }));
    const [nome, email] = [...document.querySelectorAll<HTMLInputElement>("[role=dialog] input")];
    await digitar(nome, "Paulo Costa"); await digitar(email, "paulo@ficticio.test");
    await clicar(botao("Criar e enviar convite"));
    expect(chamadas.filter((c) => c.metodo !== "GET")).toEqual([]);
    expect(txt(document.body)).toContain("Escolha o perfil de acesso.");
  });
});

describe("Novo colaborador", () => {
  it("a aba Acesso ao app cadastra e abre a ficha no convite; a ficha aceita abrir nessa aba", async () => {
    const { ColaboradorForm } = await import("@/components/forms/colaborador-form");
    respostas["POST /api/tecnicos"] = { status: 201, corpo: { id: "t9" } };
    await montar(createElement(ColaboradorForm, { podeAcesso: true } as any));
    await digitar($<HTMLInputElement>("input[name='nome']")!, "Tiago Nunes");
    await digitar($<HTMLInputElement>("input[name='cpf']")!, "529.982.247-25");
    await digitar($<HTMLInputElement>("input[name='telefone']")!, "(11) 98888-7777");
    const email = $<HTMLInputElement>("input[name='email']"); if (email) await digitar(email, "tiago@ficticio.test");
    await clicar($("[data-aba='acesso']"));
    await act(async () => { $("[data-cadastrar-e-liberar]")!.closest("form")!; $("[data-cadastrar-e-liberar]")!.click(); });
    await flush();
    expect(chamadas.find((c) => c.metodo === "POST")?.url).toBe("/api/tecnicos");
    expect(nav.push).toHaveBeenCalledWith("/colaboradores/t9/editar?aba=acesso");
  });
});

describe("Novo colaborador que usa o app, em empresa que já trabalha", () => {
  const salvar = async (usaApp: boolean) => {
    const { ColaboradorForm } = await import("@/components/forms/colaborador-form");
    respostas["POST /api/tecnicos"] = { status: 201, corpo: { id: "t9" } };
    nav.push.mockClear();
    await montar(createElement(ColaboradorForm, { podeAcesso: true, comecando: false } as any));
    await digitar($<HTMLInputElement>("input[name='nome']")!, "Marcos Nunes");
    await digitar($<HTMLInputElement>("input[name='cpf']")!, "529.982.247-25");
    await digitar($<HTMLInputElement>("input[name='telefone']")!, "(11) 98888-7777");
    if (!usaApp) await clicar($("[data-usa-app-campo] [role=switch], [data-usa-app-campo] input"));
    await clicar([...document.querySelectorAll("button")].find((b) => /^(Cadastrar|Salvar)/.test(txt(b))) ?? null);
    await flush();
    expect(chamadas.find((c) => c.metodo === "POST")?.url).toBe("/api/tecnicos");
  };
  it("salvar abre a ficha em Acesso ao app, onde sai o convite", async () => {
    await salvar(true);
    expect(nav.push).toHaveBeenCalledWith("/colaboradores/t9/editar?aba=acesso");
  });
});

describe("Implantação", () => {
  it("quem não tem planilha cadastra pela tela; a contagem de um fica no singular", async () => {
    const [{ PainelImplantacao }, { montarEtapas, progresso }] = await Promise.all([import("@/components/implantacao/painel-implantacao"), import("@/lib/implantacao/etapas")]);
    const c: any = { dadosEmpresa: true, logo: true, tiposOs: 7, usuarios: 1, clientes: 0, unidades: 0, contatos: 0, equipamentos: 0, produtosEstoque: 0, produtosComSaldo: 0, colaboradores: 1, colaboradoresComApp: 0, veiculos: 0, contratos: 0, pmocs: 0, servicos: 0, contasFinanceiras: 0, ordens: 0 };
    const etapas = montarEtapas(c, () => true);
    expect(progresso(etapas).total).toBe(7);
    await montar(createElement(PainelImplantacao, { etapas, progresso: progresso(etapas) }));
    const novo = (id: string) => $(`[data-novo-pela-tela="${id}"]`)?.getAttribute("href");
    expect(["clientes", "equipamentos", "colaboradores", "veiculos", "contratos", "primeiraOs"].map(novo))
      .toEqual(["/clientes/novo", "/equipamentos/novo", undefined, "/veiculos/novo", "/contratos/novo", "/ordens/nova"]);
    expect(txt($("[data-etapa='empresa'] [data-situacao-etapa]"))).toContain("1 usuário com acesso");
    expect(txt($("[data-etapa='colaboradores'] [data-item-etapa='Com acesso ao app']"))).toContain("0");
  });
});

describe("cadastro rápido no celular", () => {
  it("a pilha de camadas ouve o voltar antes do formulário: fechar o cadastro não pergunta pelas edições de trás", async () => {
    vi.resetModules();
    const ouvintes: string[] = [];
    const original = window.addEventListener.bind(window);
    vi.spyOn(window, "addEventListener").mockImplementation(((t: string, fn: any, o: any) => { if (t === "popstate") ouvintes.push(fn.name); original(t, fn, o); }) as any);
    await import("@/components/ui/camadas"); // só de carregar, antes de qualquer tela montar
    expect(ouvintes).toEqual(["aoVoltar"]);
    vi.restoreAllMocks();
  });
});
