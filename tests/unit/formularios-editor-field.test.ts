// @vitest-environment happy-dom
/**
 * Formulários, modelo único (22/12), passo 2: a lista e o editor no padrão do Field Control.
 *  - Lista: Nome, Visibilidade, Perguntas, Criado em, Última atualização; filtro por visibilidade; abas Ativos e Arquivados.
 *  - Editor: abas Formulário, Vínculos e Histórico; no topo, Duplicar e Arquivar; Definições gerais (nome, visibilidade,
 *    descrição, formulário avaliado); cada pergunta com título, descrição, tipo, opções e Obrigatória.
 *  - Painel "Tipos de perguntas" (clicar ou arrastar) e "Usar modelo"; a prévia usa o componente do app do técnico.
 *  - API: visibilidade e avaliado entram; a descrição vazia vira null; os tipos novos ainda não são aceitos.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import { TIPOS_PERGUNTA } from "@/lib/formularios/perguntas";
import { MODELOS_FORMULARIO } from "@/lib/formularios/modelos";
import { campoFormularioSchema, formularioCriarSchema, formularioEditarSchema } from "@/lib/formulario-schema";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", async (original) => {
  const real = await original<typeof import("@/components/ui/avisos")>();
  return { ...real, toast: vi.fn(real.toast) };
});

/** Abre os cartões recolhidos (a pergunta gravada aparece recolhida, como no Field) */
async function abrirTodas(g: Element) {
  for (const b of $$("[data-campo-formulario]:not([data-aberta]) [data-abrir-pergunta]", g)) await clicar(b);
}

describe("API: o que o editor novo grava", () => {
  it("visibilidade e avaliado entram; valor fora da lista é recusado", () => {
    expect(formularioCriarSchema.parse({ nome: "X", visibilidade: "INTERNO", avaliado: true })).toMatchObject({ visibilidade: "INTERNO", avaliado: true });
    expect(formularioCriarSchema.safeParse({ nome: "X", visibilidade: "SECRETO" }).success).toBe(false);
    expect(formularioEditarSchema.parse({ visibilidade: "PUBLICO" })).toEqual({ visibilidade: "PUBLICO" });
  });
  it("descrição da pergunta: vazia vira null, ausente fica ausente (não muda o que está gravado)", () => {
    const base = { label: "Dreno", tipo: "SIM_NAO", obrigatorio: false, ordem: 1 };
    expect(campoFormularioSchema.parse({ ...base, descricao: "  " }).descricao).toBeNull();
    expect(campoFormularioSchema.parse({ ...base, descricao: "Teste com água" }).descricao).toBe("Teste com água");
    expect("descricao" in campoFormularioSchema.parse(base)).toBe(false);
  });
  it("os 15 tipos do Field e o Sim / Não entram pela API; os do checklist de equipamento não", () => {
    for (const tipo of ["TELEFONE", "EMAIL", "MOEDA", "HORA", "LISTA", "SELECAO_UNICA", "MULTIPLA_ESCOLHA", "MULTIPLAS_IMAGENS", "DOCUMENTO", "TEXTO_CURTO"]) {
      expect(campoFormularioSchema.safeParse({ label: "P", tipo, obrigatorio: false, ordem: 1 }).success, tipo).toBe(true);
    }
    for (const tipo of ["OK_ATENCAO_NA", "MEDICAO"]) expect(campoFormularioSchema.safeParse({ label: "P", tipo, obrigatorio: false, ordem: 1 }).success, tipo).toBe(false);
  });
});

/* ───────── Tela (DOM real, API simulada) ───────── */

const GERENCIA = montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] });
let root: Root, caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = <T extends Element = HTMLElement>(sel: string, dentro: ParentNode = document) => dentro.querySelector(sel) as T | null;
const $$ = (sel: string, dentro: ParentNode = document) => [...dentro.querySelectorAll(sel)] as HTMLElement[];
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null | undefined, v: string) {
  expect(el, "campo a preencher").toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function escolher(el: Element | null | undefined, v: string) {
  expect(el, "seletor").toBeTruthy();
  await act(async () => { (el as HTMLSelectElement).value = v; el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
async function montar(el: ReactElement, permissoes: Permissoes) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
  await esperar();
}
const gravacoes = () => chamadas.filter((c) => c.metodo !== "GET" && !c.url.startsWith("/api/preferencias"));
const gaveta = () => $$('[role="dialog"]').filter((d) => !d.hasAttribute("data-modal")).at(-1) ?? null;
const linhas = () => $$("[data-formulario]").map((l) => l.getAttribute("data-formulario"));

const CAMPOS = [
  { id: "c1", label: "Dreno testado", descricao: null, tipo: "SIM_NAO", obrigatorio: true, ordem: 1, opcoes: null },
  { id: "c2", label: "Estado do filtro", descricao: "Olhe contra a luz", tipo: "MULTIPLA_ESCOLHA", obrigatorio: false, ordem: 2, opcoes: ["Limpo", "Sujo"] },
];
const F1 = { id: "f1", nome: "Preventiva split", descricao: "", visibilidade: "PUBLICO", avaliado: false, criadoEm: "2026-12-01T12:00:00.000Z", atualizadoEm: "2026-12-20T12:00:00.000Z", campos: CAMPOS };
const F2 = { id: "f2", nome: "Auditoria interna", descricao: "", visibilidade: "INTERNO", avaliado: true, criadoEm: "2026-11-02T12:00:00.000Z", atualizadoEm: "2026-11-03T12:00:00.000Z", campos: [] };

beforeAll(async () => {
  await import("@/components/ui/avisos");
  await import("@/components/providers/permissoes-provider");
  await import("@/components/config/telas/formularios");
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  respostas = { "GET /api/formularios": { status: 200, corpo: [F2, F1] }, "GET /api/formularios?inativos=1": { status: 200, corpo: [] } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const corpo = typeof init.body === "string" ? JSON.parse(init.body) : null;
    chamadas.push({ url, metodo, corpo });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: metodo === "GET" ? [] : { id: "novo", nome: corpo?.nome ?? "", campos: corpo?.campos ?? [] } };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

async function abrirTela() {
  const { TelaFormularios } = await import("@/components/config/telas/formularios");
  await montar(createElement(TelaFormularios), GERENCIA);
}

describe("Formulários no padrão do Field: a lista", () => {
  it("colunas Nome, Visibilidade, Perguntas, Criado em e Última atualização; Público e Interno à vista", async () => {
    await abrirTela();
    const cab = $$("[data-tabela-pro='config-formularios'] thead th").map(txt).filter(Boolean).slice(0, 6);
    expect(cab).toEqual(["Selecionar", "Nome", "Visibilidade", "Perguntas", "Criado em", "Última atualização"]);
    expect(txt($("[data-formulario='f2'] [data-visibilidade]"))).toBe("Interno");
    expect(txt($("[data-formulario='f1'] [data-visibilidade]"))).toBe("Público");
    expect(txt($("[data-formulario='f1']"))).toContain("01/12/2026");
    expect(txt($("[data-formulario='f1']"))).toContain("20/12/2026");
  });

  it("o clique na linha abre o formulário (como no Field)", async () => {
    await abrirTela();
    await clicar($("[data-formulario='f1'] td:nth-child(2)"));
    expect(txt(gaveta())).toContain("Preventiva split");
  });

  it("25 por página; marcar a página e arquivar em lote pede confirmação e tira só o que o servidor aceitou", async () => {
    const muitos = Array.from({ length: 27 }, (_, i) => ({ ...F1, id: `m${i + 1}`, nome: `Modelo ${String(i + 1).padStart(2, "0")}` }));
    respostas["GET /api/formularios"] = { status: 200, corpo: muitos };
    respostas["DELETE /api/formularios/m27"] = { status: 500, corpo: { erro: "x" } };
    await abrirTela();
    expect(linhas()).toHaveLength(25);
    expect(txt($("[data-paginacao-field] [data-faixa]"))).toBe("1 - 25 de 27");
    expect($("[data-marcados]")).toBeNull();
    await clicar($("[data-pagina-ir='proxima']"));
    expect(linhas()).toEqual(["m26", "m27"]);
    await clicar($("[data-selecao-pagina]"));
    expect(txt($("[data-marcados]"))).toContain("2 selecionados");
    // sem o host dos avisos em volta, a confirmação é a do navegador
    const confirma = vi.fn(() => false);
    window.confirm = confirma;
    await clicar($("[data-arquivar-marcados]"));
    expect(gravacoes()).toHaveLength(0);
    confirma.mockReturnValue(true);
    await clicar($("[data-arquivar-marcados]"));
    expect(confirma).toHaveBeenCalledTimes(2);
    expect(gravacoes().map((c) => `${c.metodo} ${c.url}`)).toEqual(["DELETE /api/formularios/m26", "DELETE /api/formularios/m27"]);
    expect(linhas()).toEqual(["m27"]);
  });

  it("filtro por visibilidade; sem resultado, Limpar volta a mostrar todos", async () => {
    await abrirTela();
    await escolher($("[data-filtro-visibilidade]"), "INTERNO");
    expect(linhas()).toEqual(["f2"]);
    await escolher($("[data-filtro-visibilidade]"), "PUBLICO");
    expect(linhas()).toEqual(["f1"]);
    await escolher($("[data-filtro-visibilidade]"), "");
    expect(linhas()).toEqual(["f2", "f1"]);
  });

  it("abas Ativos e Arquivados", async () => {
    await abrirTela();
    expect($$("[data-formularios] [data-aba]").map(txt)).toEqual(["Ativos (2)", "Arquivados (0)"]);
  });
});

describe("Formulários no padrão do Field: o editor", () => {
  it("abas Formulário, Vínculos e Histórico; no topo, Duplicar e Arquivar", async () => {
    await abrirTela();
    await clicar($("[data-formulario='f1'] [data-abrir-formulario]"));
    const g = gaveta()!;
    expect($$("nav button", g).map(txt)).toEqual(["Formulário", "Vínculos", "Histórico"]);
    const topo = $("[data-acoes-gaveta]", g)!;
    expect(txt(topo)).toContain("Duplicar");
    expect(txt(topo)).toContain("Arquivar");
    // Duplicar do topo: abre um novo com "(cópia)", nada é gravado antes do Salvar
    await clicar($("[data-duplicar-gaveta]", g));
    expect(txt(gaveta()!.querySelector("h3"))).toBe("Novo formulário");
    expect(($("[data-nome-formulario]", gaveta()!) as HTMLInputElement).value).toBe("Preventiva split (cópia)");
    expect(gravacoes()).toEqual([]);
  });

  it("Arquivar do topo: confirma, manda o DELETE, a gaveta fecha e o formulário vai para Arquivados", async () => {
    respostas["GET /api/formularios/f1/impacto"] = { status: 200, corpo: { bloqueio: null, avisos: [] } };
    respostas["DELETE /api/formularios/f1"] = { status: 200, corpo: { ok: true } };
    await abrirTela();
    await clicar($("[data-formulario='f1'] [data-abrir-formulario]"));
    await clicar($("[data-acoes-gaveta] [data-inativar-formulario]", gaveta()!));
    const modal = $$("[data-modal]").at(-1)!;
    expect(txt(modal)).toContain("O formulário sai das próximas OS.");
    await clicar([...modal.querySelectorAll("button")].find((b) => txt(b) === "Sim, arquivar"));
    expect(gravacoes()).toEqual([{ url: "/api/formularios/f1", metodo: "DELETE", corpo: { motivo: "" } }]);
    expect(linhas()).toEqual(["f2"]);
    expect($$("[data-formularios] [data-aba]").map(txt)).toEqual(["Ativos (1)", "Arquivados (1)"]);
  });

  it("Definições gerais: visibilidade, descrição e avaliado vão no PUT; a descrição da pergunta também", async () => {
    await abrirTela();
    await clicar($("[data-formulario='f1'] [data-abrir-formulario]"));
    const g = gaveta()!;
    expect(txt($("[data-definicoes-gerais] legend", g))).toBe("Definições gerais");
    await escolher($("[data-visibilidade-formulario]", g), "INTERNO");
    await digitar($("[data-descricao-formulario]", g), "Rotina mensal");
    await abrirTodas(g);
    // sem avaliado: sem pontos nas opções; ligado, os pontos aparecem
    expect($("[data-pontos-opcao]", g)).toBeNull();
    await clicar($("[data-avaliado-formulario] [role='switch']", g));
    expect($$("[data-pontos-opcao]", g)).toHaveLength(2);
    expect(($$("[data-descricao-pergunta]", g)[1] as HTMLInputElement).value).toBe("Olhe contra a luz");
    await digitar($$("[data-descricao-pergunta]", g)[0], "Jogue água no dreno");
    await clicar($("[data-salvar-formulario]", g));
    const put = gravacoes()[0];
    expect(put).toMatchObject({ url: "/api/formularios/f1", metodo: "PUT" });
    expect(put.corpo).toMatchObject({ nome: "Preventiva split", descricao: "Rotina mensal", visibilidade: "INTERNO", avaliado: true });
    expect(put.corpo.campos.map((c: any) => [c.id, c.descricao])).toEqual([["c1", "Jogue água no dreno"], ["c2", "Olhe contra a luz"]]);
  });

  it("painel Tipos de perguntas: todos os tipos, um clique adiciona; Usar modelo põe as perguntas do modelo no fim", async () => {
    await abrirTela();
    await clicar($("[data-formulario='f1'] [data-abrir-formulario]"));
    const g = gaveta()!;
    expect($$("[data-paleta-perguntas] [data-adicionar-pergunta]", g).map(txt)).toEqual(TIPOS_PERGUNTA.map((t) => t.rotulo));
    await clicar($("[data-adicionar-pergunta='DATA']", g));
    expect($$("[data-campo-formulario]", g).map((p) => p.getAttribute("data-tipo-pergunta"))).toEqual(["SIM_NAO", "MULTIPLA_ESCOLHA", "DATA"]);
    expect(txt($("[data-titulo-perguntas]", g))).toBe("Perguntas (3)");
    await clicar($("[data-usar-modelo]", g));
    const modelo = MODELOS_FORMULARIO.find((m) => m.id === "corretiva")!;
    await clicar($(`[data-usar-modelo-id='corretiva']`));
    expect($$("[data-campo-formulario]", g)).toHaveLength(3 + modelo.campos.length);
    expect(gravacoes()).toEqual([]);
  });

  it("Obrigatória é um interruptor; as opções da seleção têm alça de arrastar", async () => {
    await abrirTela();
    await clicar($("[data-formulario='f1'] [data-abrir-formulario]"));
    const g = gaveta()!;
    await abrirTodas(g);
    const obrig = $$("[data-obrigatoria]", g) as unknown as HTMLInputElement[];
    expect(obrig.map((i) => i.getAttribute("role"))).toEqual(["switch", "switch"]);
    expect(obrig.map((i) => i.checked)).toEqual([true, false]);
    expect($$("[data-arrastar-opcao]", g).map((b) => b.getAttribute("aria-label"))).toEqual(["Arrastar a opção 1 da pergunta 2", "Arrastar a opção 2 da pergunta 2"]);
  });

  it("a prévia mostra a descrição da pergunta como no app do técnico", async () => {
    await abrirTela();
    await clicar($("[data-formulario='f1'] [data-abrir-formulario]"));
    const g = gaveta()!;
    expect($$("[data-previa-celular] [data-descricao-campo]", g).map(txt)).toEqual(["Olhe contra a luz"]);
  });
});
