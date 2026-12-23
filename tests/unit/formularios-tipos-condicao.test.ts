// @vitest-environment happy-dom
/**
 * Formulários no padrão do Field, passo 3: os tipos de pergunta que faltavam e a condição.
 *
 *  - O painel tem os 15 tipos do Field, na ordem dele, e o Sim / Não do Frivo.
 *  - Múltipla seleção grava a lista das marcadas; telefone, e-mail, hora e moeda são conferidos e gravados formatados.
 *  - A condição: a pergunta só aparece quando outra (anterior, de seleção) é ou não é a resposta escolhida. A escondida
 *    não é cobrada na conclusão.
 *  - O editor: cartões recolhidos como no Field, "Adicionar condição" e a chave que liga a condição à pergunta nova.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import {
  TIPOS_PERGUNTA, camposVisiveis, gravarMultiplos, normalizarResposta, perguntaVisivel, problemaDaCondicao, trocarTipo, valoresMultiplos,
  type CampoPergunta, type CondicaoPergunta,
} from "@/lib/formularios/perguntas";
import { copiarPerguntas } from "@/components/config/formularios/construtor";
import { faltasEquipamento, type EquipamentoParaPendencia } from "@/lib/execucao/pendencias";
import { campoFormularioSchema } from "@/lib/formulario-schema";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams(),
}));

/* ───────── Regras puras ───────── */

describe("tipos de pergunta", () => {
  it("o painel: os 15 tipos do Field na ordem dele e, no fim, o Sim / Não do Frivo", () => {
    expect(TIPOS_PERGUNTA.map((t) => t.rotulo)).toEqual([
      "Resposta curta", "Resposta longa", "Numérica", "Múltipla seleção", "Seleção única", "Lista", "Data", "Hora", "Assinatura",
      "Imagem", "Múltiplas imagens", "Telefone", "Moeda", "E-mail", "Documento", "Sim / Não", "Sim / Não / Atenção",
    ]);
  });

  it("a API aceita a condição e recusa operador desconhecido", () => {
    const base = { label: "P", tipo: "TEXTO_CURTO", obrigatorio: false, ordem: 2 };
    expect(campoFormularioSchema.safeParse({ ...base, chave: "p1", condicao: { origem: "c1", operador: "DIFERENTE", valor: "Sim" } }).success).toBe(true);
    expect(campoFormularioSchema.safeParse({ ...base, condicao: { origem: "c1", operador: "MAIOR", valor: "Sim" } }).success).toBe(false);
    expect(campoFormularioSchema.safeParse({ ...base, condicao: null }).success).toBe(true);
  });

  it("múltipla seleção: grava a lista das marcadas; vazio quando nada está marcado", () => {
    expect(gravarMultiplos(["A", "C"])).toBe('["A","C"]');
    expect(gravarMultiplos([])).toBe("");
    expect(valoresMultiplos('["A","C"]')).toEqual(["A", "C"]);
    expect(valoresMultiplos("A")).toEqual(["A"]);
    expect(valoresMultiplos(null)).toEqual([]);
  });

  it("telefone, e-mail, hora e moeda: conferidos e gravados formatados; vazio apaga", () => {
    expect(normalizarResposta("TELEFONE", "11987654321")).toEqual({ ok: true, valor: "(11) 98765-4321" });
    expect(normalizarResposta("TELEFONE", "(62) 3456-7890")).toEqual({ ok: true, valor: "(62) 3456-7890" });
    expect(normalizarResposta("TELEFONE", "1234").ok).toBe(false);
    expect(normalizarResposta("EMAIL", " Joao@Empresa.com.br ")).toEqual({ ok: true, valor: "joao@empresa.com.br" });
    expect(normalizarResposta("EMAIL", "joao@").ok).toBe(false);
    expect(normalizarResposta("HORA", "08:30")).toEqual({ ok: true, valor: "08:30" });
    expect(normalizarResposta("HORA", "25:00").ok).toBe(false);
    expect(normalizarResposta("MOEDA", "1.234,5")).toEqual({ ok: true, valor: "R$ 1.234,50" });
    expect(normalizarResposta("MOEDA", "abc").ok).toBe(false);
    expect(normalizarResposta("TELEFONE", "  ")).toEqual({ ok: true, valor: "" });
  });

  it("trocar entre seleções mantém as opções", () => {
    const c: CampoPergunta = { label: "Gás", tipo: "SELECAO_UNICA", obrigatorio: false, ordem: 1, opcoes: ["R-410A", "R-32"] };
    expect(trocarTipo(c, "MULTIPLA_ESCOLHA")).toMatchObject({ tipo: "MULTIPLA_ESCOLHA", opcoes: ["R-410A", "R-32"] });
    expect(trocarTipo(c, "LISTA")).toMatchObject({ tipo: "LISTA", opcoes: ["R-410A", "R-32"] });
  });
});

describe("condição", () => {
  const cond = (origem: string, operador: "IGUAL" | "DIFERENTE", valor: string): CondicaoPergunta => ({ origem, operador, valor });
  const campos = [
    { id: "a", tipo: "SIM_NAO" },
    { id: "b", tipo: "TEXTO_LONGO", condicao: cond("a", "IGUAL", "Não") },
    { id: "c", tipo: "MULTIPLA_ESCOLHA" },
    { id: "d", tipo: "TEXTO_CURTO", condicao: cond("c", "IGUAL", "Filtro") },
    { id: "e", tipo: "TEXTO_CURTO", condicao: cond("c", "DIFERENTE", "Filtro") },
  ];
  const visiveis = (r: Record<string, string>) =>
    camposVisiveis(campos, Object.fromEntries(Object.entries(r).map(([k, v]) => [k, { resposta: v }]))).map((c) => c.id);

  it("a condicional só aparece depois que a pergunta de origem é respondida", () => {
    expect(visiveis({})).toEqual(["a", "c"]);
    expect(visiveis({ a: "Sim" })).toEqual(["a", "c"]);
    expect(visiveis({ a: "Não" })).toEqual(["a", "b", "c"]);
  });

  it("múltipla seleção: IGUAL quando o valor está entre as marcadas; DIFERENTE quando não está", () => {
    expect(visiveis({ c: '["Filtro","Dreno"]' })).toEqual(["a", "c", "d"]);
    expect(visiveis({ c: '["Dreno"]' })).toEqual(["a", "c", "e"]);
  });

  it("origem escondida esconde a dependente; ciclo esconde as duas", () => {
    const enc = new Map<string, { tipo: string; condicao?: CondicaoPergunta | null }>([
      ["a", { tipo: "SIM_NAO" }],
      ["b", { tipo: "SELECAO_UNICA", condicao: cond("a", "IGUAL", "Sim") }],
      ["c", { tipo: "TEXTO_CURTO", condicao: cond("b", "IGUAL", "X") }],
      ["x", { tipo: "SELECAO_UNICA", condicao: cond("y", "IGUAL", "1") }],
      ["y", { tipo: "SELECAO_UNICA", condicao: cond("x", "IGUAL", "1") }],
    ]);
    const r: Record<string, string> = { a: "Não", b: "X", x: "1", y: "1" };
    expect(perguntaVisivel(enc.get("c")!, enc, (k) => r[k])).toBe(false);
    expect(perguntaVisivel(enc.get("x")!, enc, (k) => r[k])).toBe(false);
  });

  it("no construtor: a origem precisa ser uma pergunta de seleção anterior, com a resposta existente", () => {
    const q = (chave: string, tipo: string, condicao?: CondicaoPergunta, opcoes?: unknown): CampoPergunta =>
      ({ chave, label: chave, tipo, obrigatorio: false, ordem: 1, opcoes, condicao });
    const lista = [q("a", "SELECAO_UNICA", undefined, ["X", "Y"]), q("b", "TEXTO_CURTO", cond("a", "IGUAL", "X")), q("c", "TEXTO_CURTO", cond("d", "IGUAL", "Sim")), q("d", "SIM_NAO")];
    expect(problemaDaCondicao(lista[1], 1, lista)).toBeNull();
    expect(problemaDaCondicao(lista[2], 2, lista)).toBe("A condição precisa usar uma pergunta anterior.");
    expect(problemaDaCondicao({ ...lista[1], condicao: cond("a", "IGUAL", "Z") }, 1, lista)).toBe("Escolha a resposta da condição.");
    expect(problemaDaCondicao({ ...lista[3], condicao: cond("b", "IGUAL", "x") }, 3, lista)).toBe("A condição precisa usar uma pergunta de seleção ou Sim / Não.");
  });

  it("duplicar o formulário: a condição da cópia aponta para a cópia da origem", () => {
    const copia = copiarPerguntas([
      { id: "c1", label: "Resolvido?", tipo: "SIM_NAO", obrigatorio: true, ordem: 1 },
      { id: "c2", label: "Por quê?", tipo: "TEXTO_LONGO", obrigatorio: true, ordem: 2, condicoes: [{ campoOrigemId: "c1", operador: "IGUAL", valor: "Não" }] },
    ]);
    expect(copia.every((c) => !c.id)).toBe(true);
    expect(copia[1].condicao).toEqual({ origem: copia[0]._k, operador: "IGUAL", valor: "Não" });
    expect(copia[0]._k).not.toBe("c1");
  });

  it("conclusão: a condicional escondida e a não obrigatória não são cobradas", () => {
    const entrada = (respostas: Record<string, string>): EquipamentoParaPendencia => ({
      equipamentoId: "e1", titulo: "Split", feito: true, itens: [], respostas: {}, fotosPorItem: {},
      formulario: {
        id: "f1", nome: "Corretiva", obrigatorioConcluir: true,
        campos: [
          { id: "a", label: "Resolvido?", tipo: "SIM_NAO", ativo: true, obrigatorio: true },
          { id: "b", label: "Por quê?", tipo: "TEXTO_LONGO", ativo: true, obrigatorio: true, condicao: cond("a", "IGUAL", "Não") },
          { id: "c", label: "Observações", tipo: "TEXTO_LONGO", ativo: true, obrigatorio: false },
        ],
        respostas: Object.fromEntries(Object.entries(respostas).map(([k, v]) => [k, { resposta: v, arquivoUrl: null }])),
      },
    });
    expect(faltasEquipamento(entrada({})).formulario?.campos).toEqual(["Resolvido?"]);
    expect(faltasEquipamento(entrada({ a: "Sim" })).formulario).toBeNull();
    expect(faltasEquipamento(entrada({ a: "Não" })).formulario?.campos).toEqual(["Por quê?"]);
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

const F1 = {
  id: "f1", nome: "Corretiva", descricao: "", visibilidade: "PUBLICO", avaliado: false, criadoEm: "2026-12-01T13:05:00Z", atualizadoEm: "2026-12-20T17:36:00Z",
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
  respostas = { "GET /api/formularios": { status: 200, corpo: [F1] }, "GET /api/formularios?inativos=1": { status: 200, corpo: [] } };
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

describe("o editor no padrão do Field", () => {
  it("lista com data e hora; a gaveta mostra quando foi atualizado; nome e descrição com contador", async () => {
    await abrirTela();
    expect(txt($("[data-formulario='f1']"))).toMatch(/\d{2}\/12\/2026 \d{2}:\d{2}/);
    await clicar($("[data-formulario='f1'] [data-abrir-formulario]"));
    const g = gaveta()!;
    expect(txt($("[data-atualizado-em]", g))).toMatch(/^Atualizado em 20\/12\/2026 \d{2}:\d{2}$/);
    expect(txt($("[data-contador-nome]", g))).toBe("9 / 255");
    expect(txt($("[data-contador-descricao]", g))).toBe("0 / 5000");
  });

  it("as perguntas gravadas vêm recolhidas (número, título, selo da condicional); abrir mostra a condição", async () => {
    await abrirTela();
    await clicar($("[data-formulario='f1'] [data-abrir-formulario]"));
    const g = gaveta()!;
    expect(cartoes(g).map((c) => txt($("[data-titulo-cartao]", c)))).toEqual(["1. Foi resolvido?*", "2. Por que não foi resolvido*Condicional"]);
    expect($("[data-texto-pergunta]", g)).toBeNull();
    await clicar($("[data-abrir-pergunta]", cartoes(g)[1]));
    const c2 = cartoes(g)[1];
    expect(($("[data-condicao-origem]", c2) as HTMLSelectElement).value).toBe("c1");
    expect(($("[data-condicao-operador]", c2) as HTMLSelectElement).value).toBe("IGUAL");
    expect(($("[data-condicao-valor]", c2) as HTMLSelectElement).value).toBe("Não");
    await escolher($("[data-condicao-operador]", c2), "DIFERENTE");
    await clicar($("[data-salvar-formulario]", g));
    const campos = gravacoes()[0].corpo.campos;
    expect(campos[0]).not.toHaveProperty("condicao");
    expect(campos[0]).not.toHaveProperty("chave"); // a origem gravada é achada pelo próprio id
    expect(campos[1].condicao).toEqual({ origem: "c1", operador: "DIFERENTE", valor: "Não" });
  });

  it("pergunta nova com condição: a origem nova vai com a chave; excluir a origem tira a condição", async () => {
    await abrirTela();
    await clicar($("[data-novo-formulario]"));
    const g = gaveta()!;
    await clicar($("[data-modelo-formulario='branco']", g));
    await digitar($("[data-nome-formulario]", g), "Instalação");
    await clicar($("[data-adicionar-pergunta='SELECAO_UNICA']", g));
    // a 1ª pergunta não tem pergunta anterior: sem "Adicionar condição"
    expect($("[data-adicionar-condicao]", cartoes(g)[0])).toBeNull();
    await digitar($("[data-texto-pergunta]", cartoes(g)[0]), "Local");
    await digitar(todos("[data-opcao-escolha]", cartoes(g)[0])[0], "Sala");
    await digitar(todos("[data-opcao-escolha]", cartoes(g)[0])[1], "Telhado");
    await clicar($("[data-adicionar-pergunta='TEXTO_CURTO']", g));
    await digitar($("[data-texto-pergunta]", cartoes(g)[1]), "Altura do telhado");
    await clicar($("[data-adicionar-condicao]", cartoes(g)[1]));
    await escolher($("[data-condicao-valor]", cartoes(g)[1]), "Telhado");
    await clicar($("[data-salvar-formulario]", g));
    expect(txt($("[data-erro-formulario]", g))).toBe("");
    const campos = gravacoes()[0].corpo.campos;
    expect(campos[0].chave).toMatch(/^p\d+$/);
    expect(campos[1].condicao).toEqual({ origem: campos[0].chave, operador: "IGUAL", valor: "Telhado" });
    // excluir a origem: a dependente perde a condição
    await clicar($("[data-excluir-pergunta]", cartoes(g)[0]));
    expect(cartoes(g)).toHaveLength(1);
    expect($("[data-condicao-pergunta]", cartoes(g)[0])).toBeNull();
    expect($("[data-selo-condicao]", cartoes(g)[0])).toBeNull();
  });

  it("opções com o marcador do tipo: caixa na múltipla seleção, círculo na seleção única", async () => {
    await abrirTela();
    await clicar($("[data-novo-formulario]"));
    const g = gaveta()!;
    await clicar($("[data-modelo-formulario='branco']", g));
    await clicar($("[data-adicionar-pergunta='MULTIPLA_ESCOLHA']", g));
    await clicar($("[data-adicionar-pergunta='SELECAO_UNICA']", g));
    expect(todos("[data-marcador-opcao]", cartoes(g)[0]).map((m) => m.getAttribute("data-marcador-opcao"))).toEqual(["caixa", "caixa"]);
    expect(todos("[data-marcador-opcao]", cartoes(g)[1]).map((m) => m.getAttribute("data-marcador-opcao"))).toEqual(["radio", "radio"]);
    expect(txt($("[data-opcoes-escolha] p", cartoes(g)[0]))).toBe("Opções (2)");
  });
});

describe("app do técnico: os tipos novos", () => {
  async function campo(c: Record<string, unknown>, valor?: string) {
    const { CampoFormulario } = await import("@/components/os/execucao-equipamento");
    const salvos: any[] = [];
    await montar(createElement(CampoFormulario, {
      campo: { id: "x", label: "P", obrigatorio: false, ordem: 1, ativo: true, opcoes: null, ...c } as any,
      valor: valor === undefined ? undefined : { resposta: valor, arquivoUrl: null }, somenteLeitura: false, onSalvar: (v: unknown) => salvos.push(v),
    }));
    return salvos;
  }

  it("seleção única: um toque escolhe a opção", async () => {
    const salvos = await campo({ tipo: "SELECAO_UNICA", opcoes: ["Sala", "Telhado"] });
    expect(todos("[data-opcao-unica]").map(txt)).toEqual(["Sala", "Telhado"]);
    await clicar($("[data-opcao-unica='Telhado']"));
    expect(salvos).toEqual([{ resposta: "Telhado" }]);
  });

  it("múltipla seleção: marca e desmarca; grava a lista na ordem das opções", async () => {
    const salvos = await campo({ tipo: "MULTIPLA_ESCOLHA", opcoes: ["Filtro", "Dreno", "Gás"] }, '["Gás"]');
    expect($("[data-opcao-multipla='Gás']")!.getAttribute("aria-checked")).toBe("true");
    await clicar($("[data-opcao-multipla='Filtro']"));
    await clicar($("[data-opcao-multipla='Gás']"));
    expect(salvos).toEqual([{ resposta: '["Filtro","Gás"]' }, { resposta: "" }]);
  });

  it("telefone inválido avisa e não grava; válido grava formatado", async () => {
    const salvos = await campo({ tipo: "TELEFONE" });
    await sair($("[data-resposta-telefone]"), "1234");
    expect(txt($("[data-erro-campo]"))).toBe("Informe o telefone com DDD (10 ou 11 dígitos).");
    expect(salvos).toEqual([]);
    await sair($("[data-resposta-telefone]"), "62987654321");
    expect($("[data-erro-campo]")).toBeNull();
    expect(salvos).toEqual([{ resposta: "(62) 98765-4321" }]);
  });

  it("moeda, e-mail e hora", async () => {
    const moeda = await campo({ tipo: "MOEDA" });
    await sair($("[data-resposta-moeda]"), "1234,5");
    expect(moeda).toEqual([{ resposta: "R$ 1.234,50" }]);
    act(() => root.unmount()); caixa.remove();
    const email = await campo({ tipo: "EMAIL" });
    await sair($("[data-resposta-email]"), "joao@");
    expect(txt($("[data-erro-campo]"))).toBe("Informe um e-mail válido.");
    expect(email).toEqual([]);
    act(() => root.unmount()); caixa.remove();
    const hora = await campo({ tipo: "HORA" });
    // campo de hora da casa (sem o nativo): digita, sai, grava; "9" completa para 09:00
    const digitarHora = async (v: string) => {
      const el = $("[data-resposta-hora] input") as HTMLInputElement;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
        el.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await act(async () => { el.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
      await esperar();
    };
    expect($("[data-resposta-hora] input[type='time']")).toBeNull();
    await digitarHora("14:30");
    expect(hora).toEqual([{ resposta: "14:30" }]);
    act(() => root.unmount()); caixa.remove();
    const horaCurta = await campo({ tipo: "HORA" });
    await digitarHora("9");
    expect(horaCurta).toEqual([{ resposta: "09:00" }]);
  });

  it("múltiplas imagens e documento: sem resposta, o botão de anexar", async () => {
    await campo({ tipo: "MULTIPLAS_IMAGENS" });
    expect($("[data-adicionar-imagem]")).not.toBeNull();
    act(() => root.unmount()); caixa.remove();
    await campo({ tipo: "DOCUMENTO" });
    expect(txt($("[data-anexar-documento]"))).toBe("Anexar documento");
  });
});
