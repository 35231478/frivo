// @vitest-environment happy-dom
/**
 * Inventários como no Conta Azul (linhas 603 a 619), num DOM de verdade. Dados fictícios.
 *  - a lista: título, os dois botões do alto, período de criação, a faixa por situação, a tabela com as datas e o menu Ações;
 *  - o Novo inventário em etapas: descrição e data obrigatórias, produtos um a um ou todos, e criar;
 *  - no computador, as quantidades numa tabela: Enter grava e desce, Salvar para depois, Continuar para o resumo;
 *  - o resumo com todos os produtos, Exportar planilha e Concluir inventário.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { chaveHojeBR } from "@/lib/fuso";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/estoque/contagens", useSearchParams: () => new URLSearchParams() }));
const avisos = vi.hoisted(() => ({ toasts: [] as string[], confirmar: vi.fn(async () => true) }));
vi.mock("@/components/ui/avisos", () => ({ toast: (m: string) => avisos.toasts.push(m), confirmar: avisos.confirmar }));

let root: Root; let caixa: HTMLDivElement;
let pedidos: { url: string; metodo: string; corpo: any }[];
const PRODUTOS = [
  { id: "p1", nome: "Capacitor 35uF", codigo: 12, sku: null, unidade: "un", categoria: "Elétrica" },
  { id: "p2", nome: "Gás R-410A", codigo: 3, sku: "GAS-410", unidade: "kg", categoria: null },
];
const item = (produtoId: string, nome: string, quantidade: number | null = null) => ({ id: `i-${produtoId}`, produtoId, nome, codigo: 1, gtin: null, unidade: "un", quantidade, recontar: false, incluido: false });
const DADOS = { id: "c1", numero: "CNT-1", nome: "Geral de dezembro", local: "Almoxarifado", categoria: null, situacao: "ABERTA", recontagem: false, comAprovacao: false, itens: [item("p1", "Capacitor 35uF"), item("p2", "Gás R-410A"), item("p3", "Tubo de cobre 1/4")] };

beforeEach(() => {
  localStorage.clear(); pedidos = []; avisos.toasts = []; avisos.confirmar.mockClear();
  for (const f of Object.values(nav)) f.mockClear();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada), metodo = init?.method ?? "GET";
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    pedidos.push({ url, metodo, corpo });
    let r: unknown = {}, status = 200;
    if (url.startsWith("/api/estoque/contagens/produtos")) r = { itens: PRODUTOS, total: 2, pagina: 1, porPagina: 50 };
    else if (url === "/api/estoque/contagens" && metodo === "POST") { r = { id: "c9", numero: "CNT-9" }; status = 201; }
    else if (url.includes("?para=contar")) r = DADOS;
    else if (url.endsWith("/concluir")) r = { ok: true, situacao: "APROVADA" };
    return new Response(JSON.stringify(r), { status, headers: { "content-type": "application/json" } });
  }));
});
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector(s) as T | null;
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = async (ms = 2) => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const escrever = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
const montar = async (el: ReactElement) => {
  caixa = document.body.appendChild(document.createElement("div")); root = createRoot(caixa);
  await act(async () => { root.render(el); }); await esperar();
};

const linha = (id: string, situacao: string, extra: object = {}) => ({
  id, numero: `CNT-${id}`, nome: `Inventário ${id}`, situacao, dataInventario: "2026-12-20T12:00:00Z", concluidoEm: null, local: "Almoxarifado", categoria: null,
  responsavelId: "u1", responsavel: "Caio", minha: false, planilha: false, itens: 3, contados: 0, recontar: 0, ...extra,
});
const lista = async (linhas: object[], extra: object = {}) => {
  const { ListaInventarios } = await import("@/components/estoque/contagem/lista-inventarios");
  await montar(createElement(ListaInventarios, {
    linhas, contagem: { concluidos: 1, andamento: 2, todos: 3 }, aba: "todos", total: linhas.length, pagina: 1, porPagina: 50, periodo: { tipo: "todos", titulo: "Todo o período", de: "", ate: "" },
    q: "", gestor: true, pessoas: [{ id: "u1", nome: "Caio" }], voltar: null, ...extra,
  } as any));
};
const menuDa = async (id: string) => {
  await clicar($(`tr[data-contagem="${id}"] button[aria-label^="Ações de"]`));
  const menus = $$("[data-menu-acoes]");
  const itens = [...menus[menus.length - 1].querySelectorAll("[data-item]")].map((e) => texto(e));
  return itens;
};

describe("a lista de Inventários", () => {
  it("título, os dois botões do alto, a faixa por situação e as colunas do Conta Azul", async () => {
    await lista([linha("1", "APROVADA", { concluidoEm: "2026-12-21T15:00:00Z", contados: 3 }), linha("2", "ABERTA")]);
    expect(texto($("h1"))).toContain("Inventários");
    expect($("[data-novo-inventario]")?.closest("a")?.getAttribute("href") ?? $("[data-novo-inventario]")?.getAttribute("href")).toBe("/estoque/contagens/nova");
    expect($$("a[href='/estoque/contagens/nova?via=planilha']").length).toBeGreaterThan(0);
    expect(document.body.textContent).toMatch(/Concluídos.*Em andamento.*Todos/);
    expect(document.body.textContent).toContain("Período de criação");
    const colunas = $$("thead th").map(texto);
    for (const c of ["Data do inventário", "Data de conclusão", "Descrição", "Situação"]) expect(colunas.some((x) => x.includes(c)), c).toBe(true);
    expect(texto($('tr[data-contagem="1"] [data-conclusao]'))).toBe("21/12/2026");
    expect(texto($('tr[data-contagem="2"] [data-conclusao]'))).toBe("—");
    expect(texto($('tr[data-contagem="1"] [data-situacao]'))).toBe("Concluído");
    expect(texto($('tr[data-contagem="2"] [data-situacao]'))).toBe("Em andamento");
  });

  it("menu Ações: Visualizar e Excluir em todos; o Excluir só vale no aberto sem nada contado; o contado se cancela com o motivo", async () => {
    await lista([linha("1", "APROVADA", { contados: 3 }), linha("2", "ABERTA"), linha("3", "ABERTA", { contados: 1, minha: true })]);
    expect(await menuDa("1")).toEqual(["Visualizar", "Ver resumo", "Exportar planilha", "Excluir"]);
    expect($('[data-item="excluir"]')?.getAttribute("data-desabilitado")).toBe("");
    await clicar(document.body);
    expect(await menuDa("2")).toEqual(["Visualizar", "Exportar planilha", "Trocar quem conta", "Excluir"]);
    await clicar($$('[data-item="excluir"]').at(-1)!);
    expect(pedidos.at(-1)).toMatchObject({ url: "/api/estoque/contagens/2", metodo: "DELETE" });
    expect(await menuDa("3")).toEqual(["Continuar", "Visualizar", "Exportar planilha", "Trocar quem conta", "Cancelar inventário", "Excluir"]);
    await clicar($('[data-item="cancelar"]'));
    expect($("[data-form-cancelar-contagem]")).toBeTruthy();
  });

  it("quem só conta não vê os botões do alto e entra direto nas quantidades", async () => {
    await lista([linha("2", "ABERTA", { minha: true })], { gestor: false });
    expect($("[data-novo-inventario]")).toBeNull();
    expect($("[data-novo-inventario-planilha]")).toBeNull();
    expect($('tr[data-contagem="2"] a')?.getAttribute("href")).toBe("/estoque/contagens/2/contar");
    expect(await menuDa("2")).toEqual(["Contar"]);
  });
});

describe("Novo inventário em etapas", () => {
  const form = async (usuarioId = "u1", extra: Record<string, unknown> = {}) => {
    const { FormInventario } = await import("@/components/estoque/contagem/form-inventario");
    await montar(createElement(FormInventario, { planilha: false, usuarioId, locais: [{ id: "", tipo: "ALMOXARIFADO", nome: "Almoxarifado" }, { id: "l2", tipo: "LOCAL", nome: "Filial" }] as any,
      pessoas: [{ id: "u1", nome: "Caio" }, { id: "u2", nome: "Bia" }], categorias: [{ id: "c1", nome: "Elétrica" }], ...extra }));
  };
  const local = async (v: string) => { const s = $<HTMLSelectElement>("[data-local-inventario]")!; await act(async () => { s.value = v; s.dispatchEvent(new Event("change", { bubbles: true })); }); await esperar(); };

  it("com o estoque do veículo desligado, o campo Local diz como contar um veículo, com o atalho", async () => {
    await form("u1", { veiculosDesligados: true });
    expect($("[data-veiculos-desligados]")?.textContent).toBe("Para contar veículo, ligue o estoque do veículo.");
    expect($("[data-veiculos-desligados] a")?.getAttribute("href")).toBe("/configuracoes?aba=operacao&secao=materiais-campo");
  });

  it("a descrição é obrigatória; um produto por vez ou todos; criar manda os escolhidos e abre as quantidades", async () => {
    await form();
    await clicar($("[data-continuar]"));
    expect($("[data-etapa-dados]")).toBeTruthy();
    expect(document.body.textContent).toContain("Informe a descrição.");
    await escrever($("[data-descricao]"), "Geral de dezembro");
    await local("LOCAL:l2");
    await clicar($("[data-continuar]"));
    await esperar(60);
    // Sem produto não cria
    await clicar($("[data-criar-inventario]"));
    expect(document.body.textContent).toContain("Adicione ao menos um produto.");
    await clicar($('[data-produto-inventario="p2"]'));
    expect(texto($("[data-total-escolhidos]"))).toBe("1 produto adicionado");
    await clicar($("[data-adicionar-todos]"));
    expect(texto($("[data-total-escolhidos]"))).toBe("2 produtos adicionados");
    expect(pedidos.some((p) => p.url.includes("todos=1"))).toBe(true);
    await clicar($('[data-produto-inventario="p1"]'));
    await clicar($("[data-criar-inventario]"));
    expect(pedidos.find((p) => p.metodo === "POST")?.corpo).toEqual({
      descricao: "Geral de dezembro", dataInventario: chaveHojeBR(), observacao: null, localTipo: "LOCAL", veiculoId: "l2", responsavelId: "u1", produtoIds: ["p2"],
    });
    expect(nav.replace).toHaveBeenCalledWith("/estoque/contagens/c9/contar");
  });

  it("para outra pessoa contar: cria, avisa e volta para a lista", async () => {
    await form("u9");
    await escrever($("[data-descricao]"), "Furgão");
    await clicar($("[data-continuar]"));
    expect(document.body.textContent).toContain("Escolha quem vai contar.");
    const s = $<HTMLSelectElement>("[data-quem-conta]")!;
    await act(async () => { s.value = "u2"; s.dispatchEvent(new Event("change", { bubbles: true })); });
    await clicar($("[data-continuar]")); await esperar(60);
    await clicar($("[data-adicionar-todos]"));
    expect(texto($("[data-criar-inventario]"))).toBe("Criar inventário");
    await clicar($("[data-criar-inventario]"));
    expect(avisos.toasts).toContain("Inventário criado para Bia.");
    expect(nav.push).toHaveBeenCalledWith("/estoque/contagens");
  });
});

describe("as quantidades no computador", () => {
  const abrir = async (podeCancelar: boolean) => {
    const { Contar } = await import("@/components/estoque/contagem/contar");
    await montar(createElement(Contar, { contagemId: "c1", voltar: "/estoque/contagens", podeCancelar }));
  };
  const campo = (id: string) => $<HTMLInputElement>(`[data-quantidade-inventariada="${id}"]`);

  it("todos os produtos na tela, sem o saldo; Enter desce e grava; quantidade errada fica marcada", async () => {
    await abrir(true);
    expect($$("[data-item]")).toHaveLength(3);
    expect(document.body.textContent).not.toMatch(/saldo|sistema/i);
    await act(async () => { campo("p1")!.focus(); });
    await escrever(campo("p1"), "2,5");
    await act(async () => { campo("p1")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    await esperar();
    expect(document.activeElement).toBe(campo("p2"));
    expect(pedidos.find((p) => p.metodo === "POST")?.corpo.itens).toEqual([{ produtoId: "p1", quantidade: 2.5, contadoEm: expect.any(String) }]);
    expect(texto($("[data-progresso]"))).toBe("1/3 contados");
    await escrever(campo("p2"), "abc");
    await clicar($("[data-continuar]"));
    expect(document.body.textContent).toContain("Quantidade inválida.");
    expect(nav.replace).not.toHaveBeenCalled();
    await escrever(campo("p2"), "0");
    await clicar($("[data-continuar]"));
    expect(nav.replace).toHaveBeenCalledWith("/estoque/contagens/c1");
  });

  it("Salvar para depois grava o que está escrito e volta para a lista", async () => {
    await abrir(true);
    await escrever(campo("p3"), "4");
    await clicar($("[data-salvar-depois]"));
    expect(pedidos.find((p) => p.metodo === "POST")?.corpo.itens).toEqual([expect.objectContaining({ produtoId: "p3", quantidade: 4 })]);
    expect(avisos.toasts.join()).toMatch(/Inventário salvo/);
    expect(nav.push).toHaveBeenCalledWith("/estoque/contagens", { scroll: false });
  });

  it("quem só conta conclui na própria tela e o saldo é ajustado", async () => {
    await abrir(false);
    await escrever(campo("p1"), "4");
    await clicar($("[data-concluir]"));
    expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ mensagem: "2 produtos não contados ficam fora do ajuste. Concluir e ajustar o saldo?" }));
    expect(pedidos.at(-1)?.url).toBe("/api/estoque/contagens/c1/concluir");
    expect(avisos.toasts).toContain("Inventário concluído. Saldo ajustado.");
  });
});

describe("o resumo", () => {
  const l = (id: string, quantidade: number | null, saldoSistema: number | null, extra: object = {}) => ({
    id, nome: `Produto ${id}`, codigo: 1, unidade: "un", quantidade, saldoSistema, diferenca: quantidade == null ? null : quantidade - (saldoSistema ?? 0), valor: quantidade == null ? null : (quantidade - (saldoSistema ?? 0)) * 10,
    situacao: "PENDENTE", incluido: false, recontagens: 0, aprovadoEm: null, aprovadoPor: null, ...extra,
  });
  const abrir = async (extra: object = {}, souQuemConta = true) => {
    const { Conferencia } = await import("@/components/estoque/contagem/conferencia");
    await montar(createElement(Conferencia, { souQuemConta, dados: {
      id: "c1", numero: "CNT-1", nome: "Geral de dezembro", local: "Almoxarifado", categoria: null, responsavelId: "u1", responsavel: "Caio", situacao: "ABERTA", observacao: null, criadoEm: "2026-12-22T12:00:00Z",
      concluidaEm: null, aprovadaEm: null, canceladaEm: null, cancelamentoMotivo: null, abertaPor: "Ana", aprovadaPor: null, canceladaPor: null, comAprovacao: false,
      resumo: { contados: 2, naoContados: 1, iguais: 1, sobras: 0, faltas: 1, semCusto: 0, valorSobra: 0, valorFalta: -20, valorLiquido: -20 },
      linhas: [l("a", 8, 10), l("b", 5, 5), l("c", null, null)], ...extra,
    } as any }));
  };

  it("todos os produtos, com a quantidade inicial, a inventariada e o ajuste; a faixa filtra; Exportar planilha", async () => {
    await abrir();
    expect($$("[data-linha]")).toHaveLength(3);
    const celulas = (id: string) => ["inicial", "inventariada", "ajuste"].map((c) => texto($(`[data-linha="${id}"] [data-celula=${c}]`)));
    expect(celulas("a")).toEqual(["Inicial 10 un", "Inventariada 8 un", "Ajuste −2"]);
    expect(celulas("b")).toEqual(["Inicial 5 un", "Inventariada 5 un", "Ajuste 0"]);
    expect(celulas("c")).toEqual(["Inicial —", "Inventariada —", "Ajuste —"]);
    expect($$("[data-situacao-ajuste]").map(texto)).toEqual(["A ajustar", "Sem diferença", "Não contado"]);
    await clicar($("[data-outras-acoes]"));
    expect($("[data-exportar-resumo]")?.getAttribute("href")).toBe("/api/estoque/contagens/c1/exportar");
    await clicar($$("button").find((b) => /Com diferença/.test(texto(b))));
    expect($$("[data-linha]").map((x) => x.dataset.linha)).toEqual(["a"]);
  });

  it("Concluir inventário avisa os não contados e ajusta; quem não conta não conclui o que está em andamento", async () => {
    await abrir();
    await clicar($("[data-concluir]"));
    expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ mensagem: "1 produto não contado fica fora do ajuste. Concluir e ajustar o saldo?" }));
    expect(pedidos.at(-1)).toMatchObject({ url: "/api/estoque/contagens/c1/concluir", metodo: "POST" });
    expect(avisos.toasts).toContain("Inventário concluído. Saldo ajustado.");
    await act(async () => root.unmount());
    await abrir({}, false);
    expect($("[data-concluir]")).toBeNull();
    expect(texto($("[data-contando]"))).toContain("Em contagem por Caio.");
  });

  it("concluído: sem botões, com a data de conclusão; à espera sem a aprovação ligada, o botão é Concluir inventário", async () => {
    await abrir({ situacao: "APROVADA", aprovadaEm: "2026-12-22T15:00:00Z", aprovadaPor: "Caio" });
    await clicar($("[data-outras-acoes]"));
    expect($("[data-exportar-resumo]")).toBeTruthy();
    expect($("[data-aprovar-tudo]") ?? $("[data-cancelar]") ?? $("[data-concluir]")).toBeNull();
    expect(texto($("[data-conferencia]"))).toMatch(/Concluído por\s*Caio em 22\/12\/2026/);
    await act(async () => root.unmount());
    await abrir({ situacao: "CONFERENCIA" });
    expect(texto($("[data-aprovar-tudo]"))).toBe("Concluir inventário");
    await act(async () => root.unmount());
    await abrir({ situacao: "CONFERENCIA", comAprovacao: true });
    expect(texto($("[data-aprovar-tudo]"))).toBe("Aprovar tudo");
  });
});
