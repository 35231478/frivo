// @vitest-environment happy-dom
/**
 * Formulários no padrão do Field, passo 5: Exportar modelo, Importar e Exportar para Excel.
 *  - O modelo exportado volta igual ao importar (perguntas, opções, pontos e condição pela chave).
 *  - Importar abre um formulário novo já preenchido: nada é gravado sem Salvar; arquivo inválido avisa.
 *  - Exportar para Excel baixa a planilha das respostas; falha avisa. Quem só vê também exporta.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import { MSG_MODELO_INVALIDO, lerArquivoDeModelo, linhasDaPlanilha, modeloParaArquivo, nomeDoArquivo, textoDaResposta } from "@/lib/formularios/exportacao";
import { copiarPerguntas } from "@/components/config/formularios/construtor";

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

const FORM = {
  nome: "Corretiva Split", descricao: "Atendimento", visibilidade: "INTERNO" as const, avaliado: true,
  campos: [
    { id: "c9", label: "Por quê?", tipo: "TEXTO_LONGO", obrigatorio: true, ordem: 2, condicoes: [{ campoOrigemId: "c1", operador: "IGUAL", valor: "Não" }] },
    { id: "c1", label: "Resolvido?", tipo: "SIM_NAO", obrigatorio: true, ordem: 1, opcoes: { atencao: true } },
    { id: "c3", label: "Gás", tipo: "SELECAO_UNICA", obrigatorio: false, ordem: 3, opcoes: ["R-410A", "R-32"], pontos: { "R-410A": 2, "R-32": 1 }, descricao: "Veja a etiqueta" },
  ],
};

/* ───────── Regras puras ───────── */

describe("modelo: exportar e importar", () => {
  it("o arquivo usa a chave da pergunta (nunca o id do banco) e sai na ordem", () => {
    const a = modeloParaArquivo(FORM);
    expect(a).toMatchObject({ formato: "frivo-formulario", versao: 1, nome: "Corretiva Split", visibilidade: "INTERNO", avaliado: true });
    expect(a.perguntas.map((p) => [p.chave, p.label])).toEqual([["p1", "Resolvido?"], ["p2", "Por quê?"], ["p3", "Gás"]]);
    expect(a.perguntas[1].condicao).toEqual({ origem: "p1", operador: "IGUAL", valor: "Não" });
    expect(JSON.stringify(a)).not.toContain("c1");
  });

  it("importar o exportado devolve as mesmas perguntas; a cópia liga a condição à pergunta nova", () => {
    const lido = lerArquivoDeModelo(JSON.stringify(modeloParaArquivo(FORM)));
    expect(lido.ok).toBe(true);
    if (!lido.ok) return;
    expect(lido.formulario).toMatchObject({ nome: "Corretiva Split", descricao: "Atendimento", visibilidade: "INTERNO", avaliado: true });
    expect(lido.formulario.campos.map((c) => [c.label, c.tipo, c.obrigatorio])).toEqual([["Resolvido?", "SIM_NAO", true], ["Por quê?", "TEXTO_LONGO", true], ["Gás", "SELECAO_UNICA", false]]);
    expect(lido.formulario.campos[2]).toMatchObject({ opcoes: ["R-410A", "R-32"], pontos: { "R-410A": 2, "R-32": 1 }, descricao: "Veja a etiqueta" });
    const telas = copiarPerguntas(lido.formulario.campos);
    expect(telas.every((t) => !t.id)).toBe(true);
    expect(telas[1].condicao).toEqual({ origem: telas[0]._k, operador: "IGUAL", valor: "Não" });
  });

  it("arquivo inválido: não é JSON, outro formato, versão futura, pergunta de tipo desconhecido, chave repetida", () => {
    const ok = modeloParaArquivo(FORM);
    expect(lerArquivoDeModelo("isto não é json")).toEqual({ ok: false, erro: MSG_MODELO_INVALIDO });
    expect(lerArquivoDeModelo(JSON.stringify({ ...ok, formato: "outro" }))).toEqual({ ok: false, erro: MSG_MODELO_INVALIDO });
    expect(lerArquivoDeModelo(JSON.stringify({ ...ok, versao: 2 }))).toEqual({ ok: false, erro: MSG_MODELO_INVALIDO });
    expect(lerArquivoDeModelo(JSON.stringify({ ...ok, perguntas: [ok.perguntas[0], { ...ok.perguntas[1], tipo: "MEDICAO" }] })))
      .toEqual({ ok: false, erro: "A pergunta 2 do arquivo é inválida. Exporte o modelo de novo." });
    expect(lerArquivoDeModelo(JSON.stringify({ ...ok, perguntas: [ok.perguntas[0], { ...ok.perguntas[2], chave: "p1" }] })))
      .toEqual({ ok: false, erro: 'A pergunta 2 do arquivo repete a chave "p1".' });
  });

  it("condição para uma pergunta que não está no arquivo: a condição sai, a pergunta fica", () => {
    const a = modeloParaArquivo(FORM);
    const lido = lerArquivoDeModelo(JSON.stringify({ ...a, perguntas: a.perguntas.slice(1) }));
    expect(lido.ok && lido.formulario.campos.map((c) => [c.label, c.condicoes])).toEqual([["Por quê?", []], ["Gás", []]]);
  });

  it("nome do arquivo sem acento nem símbolo", () => {
    expect(nomeDoArquivo("Manutenção Preventiva / Split", "json")).toBe("manutencao-preventiva-split.json");
    expect(nomeDoArquivo("***", "xlsx")).toBe("formulario.xlsx");
  });
});

describe("planilha das respostas", () => {
  it("texto de cada tipo: múltipla junta, foto e documento viram texto", () => {
    expect(textoDaResposta("MULTIPLA_ESCOLHA", '["Limpeza","Carga de gás"]', null)).toBe("Limpeza, Carga de gás");
    expect(textoDaResposta("FOTO", null, "data:image/png;base64,AAAA")).toBe("Foto anexada");
    expect(textoDaResposta("DOCUMENTO", "laudo.pdf", "data:application/pdf;base64,AAAA")).toBe("Documento: laudo.pdf");
    expect(textoDaResposta("MULTIPLAS_IMAGENS", "2 imagens", "[]")).toBe("2 imagens");
    expect(textoDaResposta("ASSINATURA", "Maria Souza", "Maria Souza")).toBe("Maria Souza");
    expect(textoDaResposta("TEXTO_CURTO", null, null)).toBe("");
  });
  it("cabeçalho fixo e uma coluna por pergunta; pergunta sem resposta fica vazia", () => {
    const linhas = linhasDaPlanilha([{ id: "a", label: "Resolvido?", tipo: "SIM_NAO" }, { id: "b", label: "Obs", tipo: "TEXTO_LONGO" }], [
      { os: "OS-1", cliente: "Cliente", equipamento: "Split", tecnico: "João", respondidoEm: "22/12/2026 10:00", respostas: new Map([["a", { resposta: "Sim", arquivoUrl: null }]]) },
    ]);
    expect(linhas).toEqual([
      ["OS", "Cliente", "Equipamento", "Técnico", "Respondido em", "Resolvido?", "Obs"],
      ["OS-1", "Cliente", "Split", "João", "22/12/2026 10:00", "Sim", ""],
    ]);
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


let baixados: { nome: string; blob: Blob }[] = [];
beforeEach(() => {
  baixados = [];
  vi.stubGlobal("URL", Object.assign(Object.create(URL), URL, { createObjectURL: (b: Blob) => { baixados.push({ nome: "", blob: b }); return "blob:teste"; }, revokeObjectURL: () => {} }));
  const clique = HTMLAnchorElement.prototype.click;
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    if (this.href.startsWith("blob:")) { baixados[baixados.length - 1].nome = this.download; return; }
    clique.call(this);
  });
});

async function escolherArquivo(conteudo: string, nome = "modelo.json") {
  const input = $("[data-arquivo-modelo]") as HTMLInputElement;
  const arq = new File([conteudo], nome, { type: "application/json" });
  Object.defineProperty(input, "files", { value: [arq], configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}

describe("Exportar modelo e Exportar para Excel", () => {
  it("Exportar modelo baixa o .json do formulário gravado", async () => {
    await abrirTela();
    await clicar($("[data-formulario='f1'] [data-abrir-formulario]"));
    await clicar($("[data-exportar-modelo]", gaveta()!));
    expect(baixados.map((b) => b.nome)).toEqual(["corretiva.json"]);
    const arquivo = JSON.parse(await baixados[0].blob.text());
    expect(arquivo.perguntas.map((p: any) => [p.chave, p.label, p.condicao ?? null])).toEqual([
      ["p1", "Foi resolvido?", null], ["p2", "Por que não foi resolvido", { origem: "p1", operador: "IGUAL", valor: "Não" }],
    ]);
    expect(gravacoes()).toEqual([]);
  });

  it("Exportar para Excel baixa a planilha; falha avisa", async () => {
    const { toast } = await import("@/components/ui/avisos");
    await abrirTela();
    await clicar($("[data-formulario='f1'] [data-abrir-formulario]"));
    respostas["GET /api/formularios/f1/excel"] = { status: 200, corpo: "planilha" };
    await clicar($("[data-exportar-excel]", gaveta()!));
    expect(chamadas.some((c) => c.url === "/api/formularios/f1/excel")).toBe(true);
    expect(baixados.map((b) => b.nome)).toEqual(["corretiva.xlsx"]);
    respostas["GET /api/formularios/f1/excel"] = { status: 500, corpo: { erro: "Falha ao gerar a planilha." } };
    await clicar($("[data-exportar-excel]", gaveta()!));
    expect(toast).toHaveBeenLastCalledWith("Falha ao gerar a planilha.", "erro");
    expect(baixados).toHaveLength(1);
  });

  it("quem só vê também exporta, mas não duplica, não arquiva e não importa", async () => {
    const { TelaFormularios } = await import("@/components/config/telas/formularios");
    await montar(createElement(TelaFormularios), montarPermissoes({ configuracoes: ["visualizar"] }));
    expect($("[data-arquivo-modelo]")).toBeNull();
    expect($("[aria-label='Mais opções']")).toBeNull();
    await clicar($("[data-formulario='f1'] [data-abrir-formulario]"));
    const g = gaveta()!;
    expect($("[data-exportar-modelo]", g)).not.toBeNull();
    expect($("[data-exportar-excel]", g)).not.toBeNull();
    expect($("[data-duplicar-gaveta]", g)).toBeNull();
  });
});

describe("Importar", () => {
  it("abre um formulário novo preenchido; Salvar manda as perguntas com a condição ligada à pergunta nova", async () => {
    await abrirTela();
    await escolherArquivo(JSON.stringify(modeloParaArquivo(FORM)));
    const g = gaveta()!;
    expect(gravacoes()).toEqual([]);
    expect(($("[data-nome-formulario]", g) as HTMLInputElement).value).toBe("Corretiva Split");
    expect(cartoes(g).map((c) => txt($("[data-titulo-cartao]", c)))).toEqual(["1. Resolvido?*", "2. Por quê?*Condicional", "3. Gás"]);
    await clicar($("[data-salvar-formulario]", g));
    const post = gravacoes()[0];
    expect(post).toMatchObject({ url: "/api/formularios", metodo: "POST" });
    expect(post.corpo).toMatchObject({ nome: "Corretiva Split", visibilidade: "INTERNO", avaliado: true });
    const [p1, p2] = post.corpo.campos;
    expect(p1.chave).toBeTruthy();
    expect(p2.condicao).toEqual({ origem: p1.chave, operador: "IGUAL", valor: "Não" });
    expect(post.corpo.campos.every((c: any) => !c.id)).toBe(true);
  });

  it("arquivo inválido avisa e não abre nada", async () => {
    const { toast } = await import("@/components/ui/avisos");
    await abrirTela();
    await escolherArquivo("{\"formato\":\"outro\"}");
    expect(toast).toHaveBeenLastCalledWith(MSG_MODELO_INVALIDO, "erro");
    expect(gaveta()).toBeNull();
  });
});
