// @vitest-environment happy-dom
/**
 * PONTAS SOLTAS DE CADASTRO (leva 4) — as telas:
 *  - a ficha do cliente (consulta e edição) inativa e reativa pelo botão padrão, com o mesmo texto da lista;
 *  - endereço e contato: "Inativar" (não "Excluir"), com o texto padrão (na leva 5, com reativação);
 *  - conta a pagar paga: sem "Cancelar conta" (nem no menu nem nos ícones da ficha);
 *  - colaborador: a opção "Inativo" do status só para quem pode inativar.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: () => {}, back: () => {} }),
  usePathname: () => "/clientes", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", async (original) => {
  const real = await original<typeof import("@/components/ui/avisos")>();
  return { ...real, toast: vi.fn(real.toast) };
});

let root: Root | null = null, caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }> = {};
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = (sel: string, dentro: ParentNode = document) => dentro.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string, dentro: ParentNode = document) => [...dentro.querySelectorAll(sel)] as HTMLElement[];
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const botao = (t: string, dentro: ParentNode = document) => [...dentro.querySelectorAll("button")].filter((b) => txt(b) === t).at(-1) ?? null;
const gravacoes = () => chamadas.filter((c) => c.metodo !== "GET" && !c.url.startsWith("/api/preferencias"));
const toasts = async () => vi.mocked((await import("@/components/ui/avisos")).toast).mock.calls.map((c) => [c[0], c[1] ?? "sucesso"]);

async function montar(el: ReactElement, permissoes: Permissoes) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { Avisos } = await import("@/components/ui/avisos");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: [createElement("div", { key: "tela" }, el), createElement(Avisos, { key: "avisos" })] })); });
  await esperar();
}

beforeAll(async () => {
  await import("@/components/ui/avisos");
  for (const m of [
    () => import("@/components/providers/permissoes-provider"), () => import("@/components/forms/cliente-form"),
    () => import("@/components/forms/unidades-manager"), () => import("@/components/forms/contatos-manager"),
    () => import("@/components/financeiro/conta-pagar-acoes"), () => import("@/components/forms/colaborador-form"),
  ]) await m();
}, 120_000);
beforeEach(async () => {
  chamadas.length = 0; respostas = {}; nav.refresh.mockClear();
  vi.mocked((await import("@/components/ui/avisos")).toast).mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const corpo = typeof init.body === "string" && init.body ? JSON.parse(init.body) : null;
    chamadas.push({ url, metodo, corpo });
    const chave = Object.keys(respostas).find((k) => { const [m, u] = k.split(" "); return m === metodo && url.split("?")[0] === u; });
    const r = chave ? respostas[chave] : { status: 200, corpo: String(url).startsWith("/api/cadastros") ? [] : {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); root = null; vi.unstubAllGlobals(); document.body.innerHTML = ""; });

/* ───────── Ficha do cliente ───────── */

const CLIENTE: any = {
  id: "cl1", nome: "Comercial de Alimentos Silva Ltda", nomeFantasia: "Mercado do Zé", tipoPessoa: "JURIDICA", cpfCnpj: "44.555.666/0001-77",
  ativo: true, statusFinanceiro: "ADIMPLENTE", unidades: [], anexos: [], contatosCliente: [], interacoes: [], _count: { contratos: 0 },
};

describe("edição do cliente por quem só vê", () => {
  const abrir = async (acoes: string[]) => {
    const { ClienteForm } = await import("@/components/forms/cliente-form");
    await montar(createElement(ClienteForm, { initialData: CLIENTE, abaInicial: "documentos" } as any), montarPermissoes({ clientes: acoes } as any));
  };
  const pediuExcluidos = () => chamadas.some((c) => c.url.startsWith("/api/anexos-excluidos"));

  it("sem editar: não oferece enviar anexos, não pede os excluídos e trava a comunicação", async () => {
    await abrir(["visualizar"]);
    expect(txt(document.body)).toContain("Somente leitura");
    expect(botao("Enviar anexos")).toBeNull();
    expect(pediuExcluidos()).toBe(false);
    expect($$("fieldset").some((f) => (f as HTMLFieldSetElement).disabled && f.closest("[data-aba-painel=comunicacao]"))).toBe(true);
  });

  it("com editar: envia anexos e lê os excluídos, como hoje", async () => {
    await abrir(["visualizar", "editar"]);
    expect(botao("Enviar anexos")).not.toBeNull();
    expect(pediuExcluidos()).toBe(true);
  });
});

describe("ficha do cliente: inativar e reativar pelo botão padrão", () => {
  async function ficha(consulta: boolean, permissoes: Permissoes, dados: any = CLIENTE) {
    const { ClienteForm } = await import("@/components/forms/cliente-form");
    await montar(createElement(ClienteForm, { initialData: dados, consulta } as any), permissoes);
  }
  // Leva H (mudança intencional): "Ativo" é o normal e não ocupa espaço; só o cliente inativo ganha o selo "Inativo"
  const status = () => ($('[data-sinal="inativo"]') ? "Inativo" : "Ativo");
  // Tela única (22/12): Inativar e Reativar ficam em "Mais opções" do cadastro aberto
  const itemMais = async (rotulo: string) => {
    await clicar(document.querySelector("[data-mais-acoes-cliente]"));
    return [...document.querySelectorAll<HTMLElement>("[data-inativar-cliente]")].find((b) => b.textContent?.trim() === rotulo) ?? null;
  };

  it("edição: o cabeçalho é só Cancelar / Salvar — Inativar e Reativar ficam na ficha", async () => {
    await ficha(false, permissoesTotais());
    expect($("[data-inativar-registro]")).toBeNull();
  });

  for (const consulta of [true]) {
    it(`${consulta ? "consulta" : "edição"}: Inativar com o texto padrão e o que continua andando; confirmado, o selo vira Inativo`, async () => {
      respostas["GET /api/clientes/cl1/impacto"] = { status: 200, corpo: { bloqueio: null, avisos: ["Tem 1 contrato ativo (CT-L4-001): continua gerando OS e cobrança até o encerramento."] } };
      await ficha(consulta, permissoesTotais());
      expect($('[data-sinal="inativo"]')).toBeNull();
      expect(status()).toBe("Ativo");
      // o antigo seletor de status (com o texto próprio) saiu
      expect($('button[title="Mudar status do cliente"]')).toBeNull();
      await clicar(await itemMais("Inativar"));
      const d = $('[role="dialog"]')!;
      // IN-20 (decisão do Edione, 17/12): o cliente se inativa, como os locais e os contatos (volta pelo filtro Inativos)
      expect(txt(d)).toContain("Inativar cliente Mercado do Zé?");
      expect(txt(d)).toContain("O cadastro sai da lista e fica na situação Inativo. Nada é apagado: as OS, os contratos e o histórico continuam.");
      expect(txt(d)).not.toMatch(/rquiv/);
      expect(txt($("[data-avisos]"))).toContain("Tem 1 contrato ativo (CT-L4-001)");
      // o modal vai para o <body> (portal): dentro do cabeçalho com desfoque da ficha, ele ficava preso
      // ao cabeçalho e cortado pela barra do topo (visto no navegador real)
      expect(caixa.contains(d)).toBe(false);
      expect(d.parentElement).toBe(document.body);
      await clicar(botao("Sim, inativar"));
      expect(gravacoes()).toEqual([{ url: "/api/clientes/cl1", metodo: "DELETE", corpo: { motivo: "" } }]);
      expect(await toasts()).toEqual([["Cliente inativado.", "sucesso"]]);
      expect(status()).toBe("Inativo");
      expect(nav.refresh).toHaveBeenCalled();
      // e o mesmo menu agora reativa
      expect(await itemMais("Reativar")).toBeTruthy();
    });
  }

  it("só visualizar: o status é só um selo, sem Inativar nem Reativar", async () => {
    await ficha(true, montarPermissoes({ clientes: ["visualizar"] }));
    expect(status()).toBe("Ativo");
    expect($("[data-inativar-registro]")).toBeNull();
  });

  it("cliente inativo: Reativar com editar; sem editar, nada", async () => {
    await ficha(true, montarPermissoes({ clientes: ["visualizar", "editar"] }), { ...CLIENTE, ativo: false });
    expect(status()).toBe("Inativo");
    await clicar(await itemMais("Reativar"));
    expect(txt($('[role="dialog"]'))).toContain("Reativar cliente Mercado do Zé?");
    await clicar(botao("Reativar", $('[role="dialog"]')!));
    expect(gravacoes()).toEqual([{ url: "/api/clientes/cl1", metodo: "PATCH", corpo: { ativo: true } }]);
    expect(status()).toBe("Ativo");
    await act(async () => root?.unmount()); caixa.remove();
    await ficha(true, montarPermissoes({ clientes: ["visualizar", "excluir"] }), { ...CLIENTE, ativo: false });
    expect(await itemMais("Reativar")).toBeNull();
  });

  it("recusado pelo servidor: o selo não muda e o motivo aparece", async () => {
    respostas["GET /api/clientes/cl1/impacto"] = { status: 200, corpo: { bloqueio: null, avisos: [] } };
    respostas["DELETE /api/clientes/cl1"] = { status: 403, corpo: { erro: "Sem permissão" } };
    await ficha(true, permissoesTotais());
    await clicar(await itemMais("Inativar"));
    await clicar(botao("Sim, inativar"));
    expect(txt($('[role="dialog"]'))).toContain("Sem permissão");
    expect(status()).toBe("Ativo");
  });
});

/* ───────── Endereço e contato ───────── */

describe("endereço e contato: Inativar, com o texto padrão", () => {
  it("endereço: o botão diz Inativar; a confirmação é a padrão, sem prometer reativação; confirmado, sai da lista", async () => {
    const { UnidadesManager } = await import("@/components/forms/unidades-manager");
    const u = (id: string, nome: string, principal: boolean) => ({ id, nome, principal, logradouro: null, numero: null, complemento: null, bairro: null, cidade: "Osasco", estado: "SP", cep: null, telefone: null, observacoes: null, latitude: null, longitude: null });
    await montar(createElement(UnidadesManager, { clienteId: "cl1", unidadesIniciais: [u("u1", "Loja Centro", true), u("u2", "Depósito", false)] } as any), permissoesTotais());
    // Leva H: lista enxuta — as ações ficam na própria linha (sem abrir a sanfona)
    // Excluir é outro botão (só apaga o local sem uso): o de inativar continua dizendo Inativar
    expect($("[data-excluir-local]")?.getAttribute("data-excluir-local")).toBe("u2");
    // Leva 5: o botão padrão dos cadastros, e o texto voltou a prometer a reativação (agora existe pela tela)
    expect(txt($('[data-inativar-registro="inativar"]'))).toBe("Inativar");
    await clicar($('[data-inativar-registro="inativar"]'));
    const d = $('[role="dialog"]')!;
    expect(txt(d)).toContain("Inativar local Depósito?");
    expect(txt(d)).toContain("Tem certeza? O local sai das listas e seletores; nada é apagado e pode ser reativado depois.");
    expect(txt(d)).toContain("Voltar");
    await clicar(botao("Sim, inativar", d));
    expect(gravacoes()).toEqual([{ url: "/api/unidades/u2", metodo: "DELETE", corpo: { motivo: "" } }]);
    expect($('[data-endereco="u2"]')).toBeNull();
    expect($('[data-endereco="u1"]')).toBeTruthy();
  });

  it("cliente com dezenas de locais: 25 de cada vez, e o local recém-criado aparece mesmo no fim da ordem", async () => {
    const { UnidadesManager } = await import("@/components/forms/unidades-manager");
    const u = (n: number) => ({ id: `l${n}`, nome: `Bloco ${n}`, principal: n === 60, logradouro: null, numero: null, cidade: "Osasco", estado: "SP", latitude: null, longitude: null, ativo: true });
    respostas["POST /api/unidades"] = { status: 201, corpo: { ...u(99), id: "novo", nome: "Zeladoria" } };
    await montar(createElement(UnidadesManager, { clienteId: "cl1", unidadesIniciais: Array.from({ length: 60 }, (_, i) => u(i + 1)) } as any), permissoesTotais());
    const linhas = () => $$("[data-endereco]").map((e) => e.getAttribute("data-endereco"));
    expect([linhas().length, linhas()[0], linhas()[1]]).toEqual([25, "l60", "l1"]);
    expect(txt($("[data-ver-mais-lote]"))).toBe("Mostrando 25 de 60Ver mais 25");
    await clicar($("[data-ver-mais]"));
    expect(linhas()).toHaveLength(50);
    await clicar($("[data-novo-endereco]"));
    const nome = $("[data-formulario-local] input") as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(nome, "Zeladoria"); nome.dispatchEvent(new Event("input", { bubbles: true })); });
    await clicar(botao("Salvar", $("[data-formulario-local]")!));
    expect(linhas()).toHaveLength(61);
    expect(linhas().at(-1)).toBe("novo");
    expect($("[data-ver-mais-lote]")).toBeNull();
  });

  it("contato: o mesmo texto; voltar não grava", async () => {
    const { ContatosManager } = await import("@/components/forms/contatos-manager");
    const c = { id: "k1", nome: "Marta Souza", cargo: "Compras", telefone: null, celular: null, email: "marta@x.com", principal: false, recebeOs: false, recebeFinanceiro: false, observacoes: null };
    await montar(createElement(ContatosManager, { clienteId: "cl1", contatosIniciais: [c] } as any), permissoesTotais());
    await clicar([...document.querySelectorAll("button")].find((b) => txt(b).includes("Marta Souza")));
    await clicar($('[data-inativar-registro="inativar"]'));
    const d = $('[role="dialog"]')!;
    expect(txt(d)).toContain("Inativar contato Marta Souza?");
    expect(txt(d)).toContain("Tem certeza? O contato sai das listas e seletores; nada é apagado e pode ser reativado depois.");
    await clicar(botao("Voltar", d));
    expect(gravacoes()).toEqual([]);
    expect(txt(caixa)).toContain("Marta Souza");
  });
});

/* ───────── Conta a pagar ───────── */

describe("conta a pagar paga: sem Cancelar", () => {
  const conta = { id: "cp1", numero: "CP-1", fornecedor: "Refrigeração Sul", valorTotal: 1000, valorPago: 1000, saldoRestante: 0, status: "PAGO_TOTAL", descricao: "Gás" };
  it("no ⋮ da lista (o mesmo menu do Outras ações ▾ do detalhe); a conta em aberto continua com Cancelar", async () => {
    const { ContaPagarAcoes } = await import("@/components/financeiro/conta-pagar-acoes");
    const itensDoMenu = () => $$("[data-menu-acoes] [data-item]").map((e) => e.getAttribute("data-item"));
    // PR C: a ficha virou o painel do detalhe; o ⋮ da lista e o Outras ações ▾ do painel saem de useAcoesContaPagar().itens
    await montar(createElement(ContaPagarAcoes, { conta }), permissoesTotais());
    await clicar($("[data-acao=menu]"));
    // CE-06: o Cancelar fica à vista, desligado e com o motivo
    expect($("[data-menu-acoes] [data-item=cancelar]")!.getAttribute("aria-disabled")).toBe("true");
    expect($("[data-menu-acoes] [data-item=cancelar]")!.getAttribute("title")).toMatch(/[Ee]storn/);
    expect(itensDoMenu()).toContain("historico");
    await act(async () => root?.unmount()); caixa.remove();
    await montar(createElement(ContaPagarAcoes, { conta: { ...conta, status: "PENDENTE", valorPago: 0, saldoRestante: 1000 } }), permissoesTotais());
    await clicar($("[data-acao=menu]"));
    expect(itensDoMenu()).toContain("cancelar");
  });
});

/* ───────── Colaborador ───────── */

describe("colaborador: o status não inativa (EQ-08: inativar é o botão do cabeçalho e o Demitir)", () => {
  const select = () => document.querySelector('select[name="statusColaborador"]') as HTMLSelectElement | null;
  const opcoes = () => [...select()!.options].map((o) => o.textContent);
  const COLAB: any = { id: "t1", nome: "Carlos Oliveira", cpf: "123", telefone: "1", ativo: true, statusColaborador: "ATIVO", competencias: [], documentos: [] };
  it("ninguém vê Inativo no select, nem quem pode inativar; já inativo, a ficha mostra Inativo (só leitura)", async () => {
    const { ColaboradorForm } = await import("@/components/forms/colaborador-form");
    await montar(createElement(ColaboradorForm, { initialData: COLAB } as any), montarPermissoes({ equipes: ["visualizar", "editar", "gerenciar", "excluir"] }));
    expect(opcoes()).toEqual(["Ativo", "Férias", "Afastado"]);
    await act(async () => root?.unmount()); caixa.remove();
    await montar(createElement(ColaboradorForm, { initialData: COLAB } as any), montarPermissoes({ equipes: ["visualizar", "editar", "gerenciar"] }));
    expect(opcoes()).toEqual(["Ativo", "Férias", "Afastado"]);
    await act(async () => root?.unmount()); caixa.remove();
    for (const inativo of [{ ativo: false, statusColaborador: "INATIVO" }, { ativo: false, statusColaborador: "ATIVO" }]) {
      await montar(createElement(ColaboradorForm, { initialData: { ...COLAB, ...inativo } } as any), montarPermissoes({ equipes: ["visualizar", "editar", "gerenciar", "excluir"] }));
      expect(select()).toBeNull();
      expect((document.querySelector("[data-status-inativo]") as HTMLInputElement).value).toBe("Inativo");
      await act(async () => root?.unmount()); caixa.remove();
    }
  });
});
