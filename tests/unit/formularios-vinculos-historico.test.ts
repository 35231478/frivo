// @vitest-environment happy-dom
/**
 * Formulários no padrão do Field, passo 4: Vínculos e Histórico.
 *  - Vínculos: tipos de equipamento com o tipo de OS e a obrigatoriedade; vincular, trocar, ligar todos e desvincular
 *    gravam no vínculo que o app do técnico lê (tipo de equipamento × tipo de OS).
 *  - Histórico: as alterações por data, com antes e depois; os preenchimentos continuam numa aba própria.
 *  - Lista: filtros por data de criação e de atualização.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import { linhasDasPerguntas, mudancaDasPerguntas, mudancaDoVinculo, mudancasGerais } from "@/lib/formularios/historico";
import { dentroDoPeriodo } from "@/lib/formularios/filtros";
import { instanteBR } from "@/lib/fuso";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", async (original) => {
  const real = await original<typeof import("@/components/ui/avisos")>();
  return { ...real, toast: vi.fn(real.toast), confirmar: vi.fn(async () => true) };
});

/* ───────── Regras puras ───────── */

describe("histórico: o que vira entrada", () => {
  const base = { nome: "Preventiva", descricao: null, visibilidade: "PUBLICO" as const, avaliado: false, ativo: true };
  it("definições gerais: só o que veio e mudou, com antes e depois", () => {
    expect(mudancasGerais(base, { nome: "Preventiva", descricao: "" })).toEqual([]);
    expect(mudancasGerais(base, { nome: "Preventiva split", visibilidade: "INTERNO", avaliado: true })).toEqual([
      { acao: "nome", descricao: "alterou o nome do formulário", antes: "Preventiva", depois: "Preventiva split" },
      { acao: "visibilidade", descricao: "alterou a visibilidade do formulário", antes: "Público", depois: "Interno" },
      { acao: "avaliado", descricao: "alterou o formulário avaliado", antes: "Não", depois: "Sim" },
    ]);
    expect(mudancasGerais(base, { ativo: false })).toEqual([{ acao: "arquivado", descricao: "arquivou o formulário" }]);
    expect(mudancasGerais({ ...base, ativo: false }, { ativo: true })).toEqual([{ acao: "desarquivado", descricao: "desarquivou o formulário" }]);
  });
  it("perguntas: uma entrada com a lista antes e depois; nada quando não muda", () => {
    const a = [{ label: "Dreno ok", tipo: "SIM_NAO", obrigatorio: true }, { label: "Obs", tipo: "TEXTO_LONGO", obrigatorio: false }];
    expect(linhasDasPerguntas(a)).toEqual(["1. Dreno ok (Sim / Não) *", "2. Obs (Resposta longa)"]);
    expect(mudancaDasPerguntas(a, [...a])).toBeNull();
    expect(mudancaDasPerguntas(a, [a[1], a[0]])).toMatchObject({ acao: "perguntas", depois: ["1. Obs (Resposta longa)", "2. Dreno ok (Sim / Não) *"] });
  });
  it("vínculo: incluído, alterado e excluído", () => {
    const v = { tipoEquipamento: "Split", tipoOs: "Preventiva", obrigatorioConcluir: false, obrigatorioImpedimento: false };
    expect(mudancaDoVinculo(null, v)).toMatchObject({ acao: "vinculo_incluido", descricao: "vinculou o tipo de equipamento Split", antes: null });
    expect(mudancaDoVinculo(v, { ...v })).toBeNull();
    expect(mudancaDoVinculo(v, { ...v, obrigatorioConcluir: true })).toMatchObject({
      acao: "vinculo_alterado", antes: expect.arrayContaining(["Obrigatório ao concluir: Não"]), depois: expect.arrayContaining(["Obrigatório ao concluir: Sim"]),
    });
    expect(mudancaDoVinculo(v, null)).toMatchObject({ acao: "vinculo_excluido", descricao: "desvinculou o tipo de equipamento Split", depois: null });
  });
});

describe("filtro por data", () => {
  const agora = instanteBR(2026, 11, 22, 15, 0);
  it("hoje, 7 dias, ano; sem período tudo entra; sem data só sem período", () => {
    expect(dentroDoPeriodo(instanteBR(2026, 11, 22, 8, 0).toISOString(), "hoje", agora)).toBe(true);
    expect(dentroDoPeriodo(instanteBR(2026, 11, 21, 23, 0).toISOString(), "hoje", agora)).toBe(false);
    expect(dentroDoPeriodo(instanteBR(2026, 11, 16, 0, 1).toISOString(), "7d", agora)).toBe(true);
    expect(dentroDoPeriodo(instanteBR(2026, 11, 15, 23, 0).toISOString(), "7d", agora)).toBe(false);
    expect(dentroDoPeriodo(instanteBR(2026, 0, 1, 0, 0).toISOString(), "ano", agora)).toBe(true);
    expect(dentroDoPeriodo(instanteBR(2025, 11, 31).toISOString(), "ano", agora)).toBe(false);
    expect(dentroDoPeriodo(undefined, "", agora)).toBe(true);
    expect(dentroDoPeriodo(undefined, "30d", agora)).toBe(false);
  });
});

/* ───────── Telas (DOM real, API simulada) ───────── */

const GERENCIA = montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] });
let root: Root, caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = <T extends Element = HTMLElement>(sel: string, dentro: ParentNode = document) => dentro.querySelector(sel) as T | null;
const todos = (sel: string, dentro: ParentNode = document) => [...dentro.querySelectorAll(sel)] as HTMLElement[];
async function clicar(el: Element | null | undefined) {
  expect(el, "elemento a clicar").toBeTruthy();
  await act(async () => { (el as HTMLElement).click(); });
  await esperar();
}
async function digitar(el: Element | null | undefined, v: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function sair(el: Element | null | undefined, v: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
    el!.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  });
  await esperar();
}
async function escolher(el: Element | null | undefined, v: string) {
  await act(async () => { (el as HTMLSelectElement).value = v; el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
async function montar(el: ReactElement, permissoes: Permissoes = GERENCIA) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
  await esperar();
}
const gravacoes = () => chamadas.filter((c) => c.metodo !== "GET" && !c.url.startsWith("/api/preferencias"));
const gaveta = () => todos('[role="dialog"]').at(-1) ?? null;
const cartoes = (g: ParentNode) => todos("[data-lista-perguntas] [data-campo-formulario]", g);

const F2 = { id: "f2", nome: "Corretiva antiga", descricao: "", visibilidade: "PUBLICO", avaliado: false, criadoEm: "2025-03-01T13:05:00Z", atualizadoEm: "2025-03-02T13:05:00Z", campos: [] };
const F1 = {
  id: "f1", nome: "Corretiva", descricao: "", visibilidade: "PUBLICO", avaliado: false, criadoEm: new Date().toISOString(), atualizadoEm: new Date().toISOString(),
  campos: [
    { id: "c1", label: "Foi resolvido?", tipo: "SIM_NAO", obrigatorio: true, ordem: 1, opcoes: null, condicoes: [] },
    { id: "c2", label: "Por que não foi resolvido", tipo: "TEXTO_LONGO", obrigatorio: true, ordem: 2, opcoes: null, condicoes: [{ campoOrigemId: "c1", operador: "IGUAL", valor: "Não" }] },
  ],
};

beforeAll(async () => {
  await import("@/components/ui/avisos");
  await import("@/components/providers/permissoes-provider");
  await import("@/components/config/telas/formularios");
  await import("@/components/os/execucao-equipamento");
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  respostas = { "GET /api/formularios": { status: 200, corpo: [F1, F2] }, "GET /api/formularios?inativos=1": { status: 200, corpo: [] } };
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
  await montar(createElement(TelaFormularios));
}


const VINCULOS = [
  { id: "m1", tipoEquipamento: { id: "te1", nome: "Split" }, tipoOs: { id: "to1", nome: "Preventiva", cor: "#0a0" }, obrigatorioConcluir: true, obrigatorioImpedimento: false },
  { id: "m2", tipoEquipamento: { id: "te2", nome: "Cassete" }, tipoOs: { id: "to1", nome: "Preventiva", cor: "#0a0" }, obrigatorioConcluir: false, obrigatorioImpedimento: false },
];
const TIPOS_EQ = [{ id: "te1", nome: "Split", ativo: true }, { id: "te2", nome: "Cassete", ativo: true }, { id: "te3", nome: "VRF", ativo: true }, { id: "te9", nome: "Janela", ativo: false }];
const TIPOS_OS = [{ id: "to1", nome: "Preventiva", ativo: true }, { id: "to2", nome: "Corretiva", ativo: true }];

async function abrirAba(rotulo: "Vínculos" | "Histórico") {
  await abrirTela();
  await clicar($("[data-formulario='f1'] [data-abrir-formulario]"));
  const g = gaveta()!;
  await clicar([...g.querySelectorAll("nav button")].find((b) => txt(b) === rotulo) as HTMLElement);
  return g;
}

describe("lista: filtros por data", () => {
  it("Data de criação e Data de atualização filtram a lista", async () => {
    await abrirTela();
    const linhas = () => todos("[data-formulario]").map((l) => l.getAttribute("data-formulario")).filter((v, i, a) => a.indexOf(v) === i);
    expect(new Set(linhas())).toEqual(new Set(["f1", "f2"]));
    await escolher($("[data-filtro-criacao]"), "30d");
    expect(linhas()).toEqual(["f1"]);
    await escolher($("[data-filtro-criacao]"), "");
    await escolher($("[data-filtro-atualizacao]"), "hoje");
    expect(linhas()).toEqual(["f1"]);
    await escolher($("[data-filtro-atualizacao]"), "");
    expect(new Set(linhas())).toEqual(new Set(["f1", "f2"]));
  });

  it("Limpar filtros tira também as datas", async () => {
    await abrirTela();
    const select = (s: string) => ($(s) as HTMLSelectElement);
    await escolher($("[data-filtro-criacao]"), "30d");
    await escolher($("[data-filtro-visibilidade]"), "INTERNO");
    expect(todos("[data-formulario]")).toEqual([]);
    await clicar([...document.querySelectorAll("[data-lista-vazia] button")].find((b) => txt(b) === "Limpar filtros") as HTMLElement);
    expect([select("[data-filtro-criacao]").value, select("[data-filtro-visibilidade]").value]).toEqual(["", ""]);
    expect(new Set(todos("[data-formulario]").map((l) => l.getAttribute("data-formulario")))).toEqual(new Set(["f1", "f2"]));
  });
});

describe("aba Vínculos", () => {
  beforeEach(() => {
    respostas["GET /api/formularios/f1/vinculos"] = { status: 200, corpo: VINCULOS };
    respostas["GET /api/tipos-equipamento"] = { status: 200, corpo: TIPOS_EQ };
    respostas["GET /api/tipos-os"] = { status: 200, corpo: TIPOS_OS };
  });

  it("tabela com tipo de OS e obrigatoriedade; trocar o tipo de OS e ligar um interruptor gravam o vínculo", async () => {
    const g = await abrirAba("Vínculos");
    expect(txt($("[data-chip-vinculos='TIPO_EQUIPAMENTO']", g))).toBe("Tipos de equipamentos (2)");
    const tabela = $("[data-tabela-vinculos]", g)!;
    expect(todos("tbody tr td:first-child", tabela).map(txt)).toEqual(["Split", "Cassete"]);
    respostas["PUT /api/tipos-equipamento/te1/formularios/m1"] = { status: 200, corpo: { ...VINCULOS[0], tipoOs: { id: "to2", nome: "Corretiva", cor: "#a00" } } };
    await escolher($("[data-vinculo='m1'] [data-vinculo-tipo-os]", tabela), "to2");
    respostas["PUT /api/tipos-equipamento/te2/formularios/m2"] = { status: 200, corpo: { ...VINCULOS[1], obrigatorioConcluir: true } };
    await clicar($("[data-vinculo='m2'] [data-flag-vinculo='obrigatorioConcluir']", tabela));
    expect(gravacoes().map((c) => [c.metodo, c.url, c.corpo])).toEqual([
      ["PUT", "/api/tipos-equipamento/te1/formularios/m1", { tipoOsId: "to2" }],
      ["PUT", "/api/tipos-equipamento/te2/formularios/m2", { obrigatorioConcluir: true }],
    ]);
    expect(($("[data-vinculo='m1'] [data-vinculo-tipo-os]", tabela) as HTMLSelectElement).value).toBe("to2");
    expect(($("[data-vinculo='m2'] [data-flag-vinculo='obrigatorioConcluir']", tabela) as HTMLInputElement).checked).toBe(true);
    // 24/12: "Obrigatório ao impedir" não tinha efeito e saiu da tela
    expect(txt(g)).not.toContain("ao impedir");
  });

  it("o interruptor muda na hora; se o servidor recusar, volta e avisa", async () => {
    const { toast } = await import("@/components/ui/avisos");
    const g = await abrirAba("Vínculos");
    respostas["PUT /api/tipos-equipamento/te2/formularios/m2"] = { status: 500, corpo: { erro: "Falha ao gravar." } };
    await clicar($("[data-tabela-vinculos] [data-vinculo='m2'] [data-flag-vinculo='obrigatorioConcluir']", g));
    expect(($("[data-tabela-vinculos] [data-vinculo='m2'] [data-flag-vinculo='obrigatorioConcluir']", g) as HTMLInputElement).checked).toBe(false);
    expect(toast).toHaveBeenLastCalledWith("Falha ao gravar.", "erro");
  });

  it("a caixa do cabeçalho liga em todos os que estão desligados", async () => {
    const g = await abrirAba("Vínculos");
    respostas["PUT /api/tipos-equipamento/te2/formularios/m2"] = { status: 200, corpo: { ...VINCULOS[1], obrigatorioConcluir: true } };
    await clicar($("[data-todos='obrigatorioConcluir']", g));
    expect(gravacoes().map((c) => [c.url, c.corpo])).toEqual([["/api/tipos-equipamento/te2/formularios/m2", { obrigatorioConcluir: true }]]);
    expect(($("[data-todos='obrigatorioConcluir']", g) as HTMLInputElement).checked).toBe(true);
  });

  it("Vincular tipo: escolhe o tipo de equipamento (só ativos) e o tipo de OS; o vínculo entra na lista", async () => {
    const g = await abrirAba("Vínculos");
    await clicar($("[data-vincular-tipo]", g));
    expect(todos("[data-novo-tipo-equipamento] option", g).map(txt)).toEqual(["Escolha", "Split", "Cassete", "VRF"]);
    await clicar($("[data-confirmar-vinculo]", g));
    expect(gravacoes()).toEqual([]); // sem escolher, nada é enviado
    await escolher($("[data-novo-tipo-equipamento]", g), "te3");
    await escolher($("[data-novo-tipo-os]", g), "to2");
    respostas["POST /api/tipos-equipamento/te3/formularios"] = { status: 201, corpo: { id: "m3", tipoOs: { id: "to2", nome: "Corretiva", cor: "#a00" }, obrigatorioConcluir: false, obrigatorioImpedimento: false } };
    await clicar($("[data-confirmar-vinculo]", g));
    expect(gravacoes()).toEqual([{ url: "/api/tipos-equipamento/te3/formularios", metodo: "POST", corpo: { formularioTemplateId: "f1", tipoOsId: "to2" } }]);
    expect(txt($("[data-chip-vinculos='TIPO_EQUIPAMENTO']", g))).toBe("Tipos de equipamentos (3)");
    expect($("[data-novo-vinculo]", g)).toBeNull();
  });

  it("Vincular tipo já usado nesse tipo de OS: o aviso do servidor aparece e a lista não muda", async () => {
    const { toast } = await import("@/components/ui/avisos");
    const g = await abrirAba("Vínculos");
    await clicar($("[data-vincular-tipo]", g));
    await escolher($("[data-novo-tipo-equipamento]", g), "te1");
    await escolher($("[data-novo-tipo-os]", g), "to1");
    respostas["POST /api/tipos-equipamento/te1/formularios"] = { status: 409, corpo: { erro: "Este tipo de equipamento já tem um formulário vinculado para esse tipo de OS." } };
    await clicar($("[data-confirmar-vinculo]", g));
    expect(toast).toHaveBeenLastCalledWith("Este tipo de equipamento já tem um formulário vinculado para esse tipo de OS.", "erro");
    expect(txt($("[data-chip-vinculos='TIPO_EQUIPAMENTO']", g))).toBe("Tipos de equipamentos (2)");
    expect($("[data-novo-vinculo]", g)).not.toBeNull();
  });

  it("desvincular pede confirmação e tira a linha", async () => {
    const g = await abrirAba("Vínculos");
    respostas["DELETE /api/tipos-equipamento/te2/formularios/m2"] = { status: 200, corpo: { ok: true } };
    await clicar($("[data-tabela-vinculos] [data-vinculo='m2'] [data-desvincular]", g));
    const { confirmar } = await import("@/components/ui/avisos");
    expect(confirmar).toHaveBeenCalled();
    expect(gravacoes()).toEqual([{ url: "/api/tipos-equipamento/te2/formularios/m2", metodo: "DELETE", corpo: null }]);
    expect(todos("[data-tabela-vinculos] tbody tr", g)).toHaveLength(1);
  });

  it("só leitura: sem Vincular tipo, sem desvincular e com os controles travados", async () => {
    const { TelaFormularios } = await import("@/components/config/telas/formularios");
    await montar(createElement(TelaFormularios), montarPermissoes({ configuracoes: ["visualizar"] }));
    await clicar($("[data-formulario='f1'] [data-abrir-formulario]"));
    const g = gaveta()!;
    await clicar([...g.querySelectorAll("nav button")].find((b) => txt(b) === "Vínculos") as HTMLElement);
    expect($("[data-vincular-tipo]", g)).toBeNull();
    expect($("[data-desvincular]", g)).toBeNull();
    expect(todos("[data-tabela-vinculos] select, [data-tabela-vinculos] input", g).every((e) => (e as HTMLInputElement).disabled)).toBe(true);
  });
});

describe("aba Histórico", () => {
  it("alterações por dia; o botão mostra antes e depois; Preenchimentos continua", async () => {
    respostas["GET /api/formularios/f1/alteracoes"] = { status: 200, corpo: [
      { id: "h2", acao: "nome", descricao: "alterou o nome do formulário", autor: "Ana Souza", criadoEm: "2026-12-22T14:10:00Z", antes: "Corretiva", depois: "Corretiva split" },
      { id: "h1", acao: "criado", descricao: "criou o formulário", autor: null, criadoEm: "2026-12-20T12:00:00Z", antes: null, depois: ["1. Resolvido? (Sim / Não) *"] },
    ] };
    respostas["GET /api/formularios/f1/historico"] = { status: 200, corpo: [{ ordemId: "o1", ordemNumero: "OS-12", equipamentoNome: "Split sala", tecnicoNome: "João", respondidoEm: "2026-12-21T10:00:00Z" }] };
    const g = await abrirAba("Histórico");
    expect(todos("[data-dia-historico] h3", g).map(txt)).toEqual(["22 de dezembro de 2026", "20 de dezembro de 2026"]);
    expect(todos("[data-texto-alteracao]", g).map((p) => txt(p).replace(/\d{2}:\d{2}$/, "").trim())).toEqual(["Ana Souza alterou o nome do formulário", "Sistema criou o formulário"]);
    expect($("[data-antes-depois]", g)).toBeNull();
    await clicar($("[data-alteracao='nome'] [data-ver-alteracao]", g));
    expect(todos("[data-alteracao='nome'] [data-caixa]", g).map((c) => [txt($("p", c)), txt($("li", c))])).toEqual([["Antes", "Corretiva"], ["Depois", "Corretiva split"]]);
    await clicar($("[data-aba-historico='preenchimentos']", g));
    expect(txt($("[data-historico-formulario]", g))).toContain("OS-12");
  });

  it("sem alterações: estado vazio", async () => {
    respostas["GET /api/formularios/f1/alteracoes"] = { status: 200, corpo: [] };
    const g = await abrirAba("Histórico");
    expect(txt($("[data-sem-alteracoes]", g))).toBe("Nenhuma alteração registrada.");
  });
});
