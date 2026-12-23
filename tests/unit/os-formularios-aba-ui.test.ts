// @vitest-environment happy-dom
/**
 * OS igual ao Field, parte 3, num DOM de verdade (happy-dom), API simulada:
 *  - aba Formulários: "Tipo de formulário", Responder, a busca, Atualizar, os cartões (situação, pontos, nome, Público
 *    ou Privado, quem respondeu e editou), "Respostas (n)" com as perguntas numeradas, as opções e "(0 pts.)", as fotos;
 *    Visibilidade + Salvar e Arquivar gravam o estado; "Equipamentos da visita" leva à visita; sem editar, só olha;
 *  - aba Anexos: "Lista de anexos (n/20)", a faixa do limite, a grade com "Sem título" e a assinatura, a busca e o
 *    "Adicionar anexo" com foto ou documento; as fotos por equipamento ficam recolhidas embaixo.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import type { FormularioDaOs } from "@/lib/os/ficha/formularios-field";
import type { Galeria } from "@/lib/os/galeria";

const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async () => true) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/ordens/os1", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/avisos", () => ({ toast: avisos.toast, confirmar: avisos.confirmar }));

let root: Root;
let caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let lista: FormularioDaOs[];

beforeAll(async () => {
  await import("@/components/ui/avisos");
  for (const m of [() => import("@/components/os/ficha/formularios-aba"), () => import("@/components/os/os-fotos-anexos"), () => import("@/components/providers/permissoes-provider")]) await m();
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  avisos.toast.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    chamadas.push({ url, metodo, corpo });
    if (url === "/api/ordens/os1/formularios") return new Response(JSON.stringify({ formularios: lista }), { status: 200 });
    if (url === "/api/ordens/os1/formularios/estado") {
      const atual = lista.find((f) => f.chave === corpo.chave)!;
      return new Response(JSON.stringify({ chave: corpo.chave, privado: corpo.privado ?? atual.privado, arquivado: corpo.arquivar ?? atual.arquivado }), { status: 200 });
    }
    return new Response("{}", { status: 200 });
  }));
  lista = [
    {
      chave: "chk:a1:e1", origem: "checklist", tipo: "Checklist do equipamento", nome: "Split sala 2", detalhe: "Split 9.000 · Preventiva",
      atividade: { id: "a1", titulo: "Preventiva" }, equipamentoId: "e1", situacao: "RESPONDIDO", pontos: 0, privado: false, arquivado: false,
      respondido: { nome: "Thiago Barros", em: "2026-12-04T18:42:00.000Z" }, editado: { nome: "Thiago Barros", em: "2026-12-04T18:44:00.000Z" },
      perguntas: [
        { id: "i1", texto: "Filtro limpo", resposta: "OK", opcoes: [{ texto: "OK", pontos: 0, marcada: true }, { texto: "Atenção", pontos: 0, marcada: false }, { texto: "Não se aplica", pontos: 0, marcada: false }], observacao: null, fotos: ["f1"], alerta: false, arquivo: null },
        { id: "i2", texto: "Corrente de operação (A)", resposta: "22,4 A", opcoes: null, observacao: null, fotos: [], alerta: false, arquivo: null },
      ],
    },
    {
      chave: "feq:a1:e2:fv", origem: "formulario_equipamento", tipo: "Vistoria", nome: "Split biblioteca", detalhe: "Vistoria · Preventiva",
      atividade: { id: "a1", titulo: "Preventiva" }, equipamentoId: "e2", situacao: "EM_ANDAMENTO", pontos: 5, privado: true, arquivado: false,
      respondido: { nome: "Igor Nogueira", em: "2026-12-04T19:58:00.000Z" }, editado: null,
      perguntas: [{ id: "c1", texto: "Estado", resposta: "Bom", opcoes: [{ texto: "Bom", pontos: 5, marcada: true }, { texto: "Ruim", pontos: 0, marcada: false }], observacao: null, fotos: [], alerta: false, arquivo: null }],
    },
  ];
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function escolher(el: Element | null, v: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
async function digitar(el: Element | null, v: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}

const FOTOS = [{ chave: "EXECUCAO:f1", origem: "EXECUCAO", id: "f1", src: "/f1", baixar: "/b1", legenda: "Filtro antes", equipamentoId: "e1", atividade: null, item: "Filtro limpo", momento: null, enviadoPor: "Thiago", enviadoEm: "2026-12-04T18:40:00.000Z" }] as Galeria["fotos"];

async function montarFormularios(podeEditar = true) {
  const { FormulariosAba } = await import("@/components/os/ficha/formularios-aba");
  const onVerVisita = vi.fn(); const onContagem = vi.fn();
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(FormulariosAba, { osId: "os1", fotos: FOTOS, podeEditar, onVerVisita, onContagem })); });
  await esperar();
  return { onVerVisita, onContagem };
}

describe("aba Formulários (igual ao Field)", () => {
  it("a lista à esquerda e as respostas à direita, com as opções, os pontos e as fotos", async () => {
    const { onContagem } = await montarFormularios();
    expect(onContagem).toHaveBeenCalledWith(2);
    expect($$("[data-cartao-formulario]").map((c) => c.getAttribute("data-cartao-formulario"))).toEqual(["chk:a1:e1", "feq:a1:e2:fv"]);
    const primeiro = $("[data-cartao-formulario='chk:a1:e1']")!;
    expect(txt(primeiro)).toContain("Respondido");
    expect(txt(primeiro)).toContain("Pontos: 0");
    expect(txt(primeiro)).toContain("Split sala 2");
    expect(txt(primeiro)).toContain("Público");
    expect(txt(primeiro)).toContain("Respondido por: Thiago Barros");
    expect(txt(primeiro)).toContain("Última edição por: Thiago Barros");
    expect(txt($("[data-cartao-formulario='feq:a1:e2:fv']"))).toContain("Privado");
    expect(txt($("[data-titulo-respostas]"))).toBe("Respostas (2)");
    expect(txt($("[data-pergunta='1']"))).toContain("1. Filtro limpo");
    // o checklist não pontua: as opções aparecem sem "(0 pts.)"
    expect(txt($("[data-pergunta='1']"))).toContain("1. Filtro limpoOKAtençãoNão se aplica");
    expect(txt($("[data-pergunta='1']"))).not.toContain("pts.");
    expect($("[data-pergunta='1'] [data-opcao-marcada]")?.textContent).toContain("OK");
    expect($("[data-pergunta='1'] [data-fotos-pergunta] img")?.getAttribute("src")).toBe("/f1");
    expect(txt($("[data-pergunta='2'] [data-resposta]"))).toBe("22,4 A");
    expect(txt($("[data-paginacao-formularios]"))).toContain("1 - 2 de 2 itens.");
    expect($<HTMLAnchorElement>("[data-responder-formulario]")?.getAttribute("href")).toBe("/ordens/os1/atividades/a1/executar");
  });

  it("filtro por tipo, busca, escolher outro cartão, Equipamentos da visita", async () => {
    const { onVerVisita } = await montarFormularios();
    await escolher($("[data-tipo-formulario]"), "Vistoria");
    expect($$("[data-cartao-formulario]")).toHaveLength(1);
    // o formulário que pontua mostra os pontos de todas as opções, também o zero
    expect(txt($("[data-pergunta='1']"))).toContain("Bom(5 pts.)");
    expect(txt($("[data-pergunta='1']"))).toContain("Ruim(0 pts.)");
    await escolher($("[data-tipo-formulario]"), "");
    await digitar($("[data-busca-formulario]"), "nada disso");
    expect($("[data-formularios-vazio]")).not.toBeNull();
    await digitar($("[data-busca-formulario]"), "");
    await clicar($("[data-cartao-formulario='feq:a1:e2:fv']"));
    expect(txt($("[data-titulo-respostas]"))).toBe("Respostas (1)");
    await clicar($("[data-equipamentos-da-visita]"));
    expect(onVerVisita).toHaveBeenCalledWith("a1");
  });

  it("Visibilidade + Salvar e Arquivar gravam o estado; o arquivado sai da lista", async () => {
    await montarFormularios();
    expect($<HTMLButtonElement>("[data-salvar-formulario]")!.disabled).toBe(true);
    await escolher($("[data-visibilidade]"), "privado");
    await clicar($("[data-salvar-formulario]"));
    expect(chamadas.find((c) => c.metodo === "PUT")).toMatchObject({ url: "/api/ordens/os1/formularios/estado", corpo: { chave: "chk:a1:e1", privado: true } });
    expect(txt($("[data-cartao-formulario='chk:a1:e1'] [data-visibilidade-formulario]"))).toBe("Privado");
    await clicar($("[data-arquivar-formulario]"));
    expect(chamadas.filter((c) => c.metodo === "PUT")[1].corpo).toEqual({ chave: "chk:a1:e1", arquivar: true });
    expect($$("[data-cartao-formulario]").map((c) => c.getAttribute("data-cartao-formulario"))).toEqual(["feq:a1:e2:fv"]);
    await act(async () => { $<HTMLInputElement>("[data-mostrar-arquivados]")!.click(); }); await esperar();
    expect($$("[data-cartao-formulario]").map((c) => c.getAttribute("data-cartao-formulario"))).toEqual(["chk:a1:e1"]);
  });

  it("desarquivar o último arquivado não prende a lista no filtro de arquivados", async () => {
    await montarFormularios();
    await clicar($("[data-arquivar-formulario]"));
    await act(async () => { $<HTMLInputElement>("[data-mostrar-arquivados]")!.click(); }); await esperar();
    expect($$("[data-cartao-formulario]").map((c) => c.getAttribute("data-cartao-formulario"))).toEqual(["chk:a1:e1"]);
    await clicar($("[data-arquivar-formulario]"));
    expect($("[data-formularios-vazio]")).not.toBeNull();
    const caixa = $<HTMLInputElement>("[data-mostrar-arquivados]");
    expect(caixa).not.toBeNull();
    await act(async () => { caixa!.click(); }); await esperar();
    expect($$("[data-cartao-formulario]").map((c) => c.getAttribute("data-cartao-formulario"))).toEqual(["chk:a1:e1", "feq:a1:e2:fv"]);
    expect($("[data-mostrar-arquivados]")).toBeNull();
  });

  it("sem editar: só olha (sem Responder, Arquivar e Salvar)", async () => {
    await montarFormularios(false);
    expect($("[data-responder-formulario]")).toBeNull();
    expect($("[data-arquivar-formulario]")).toBeNull();
    expect($("[data-salvar-formulario]")).toBeNull();
    expect($<HTMLSelectElement>("[data-visibilidade]")!.disabled).toBe(true);
  });
});

describe("aba Anexos (igual ao Field)", () => {
  async function montarAnexos() {
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const { OsFotosAnexos } = await import("@/components/os/os-fotos-anexos");
    const galeria: Galeria = {
      equipamentos: [{ id: "e1", titulo: "Split sala 2", detalhe: null }],
      fotos: [...FOTOS, { ...FOTOS[0], chave: "ANEXO:x1", origem: "ANEXO", id: "x1", legenda: "", enviadoEm: "2026-12-05T10:00:00.000Z" }] as Galeria["fotos"],
      documentos: [{ id: "d1", nome: "laudo.pdf", tipo: "application/pdf", tamanho: 10, legenda: null, enviadoPor: null, enviadoEm: "2026-12-03T10:00:00.000Z", src: "/d1", baixar: "/d1" }],
    };
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => {
      root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children:
        createElement(OsFotosAnexos, { osId: "os1", galeria, field: true, aceite: { assinatura: "data:image/png;base64,AA", nome: "Carla", confirmadoEm: "2026-12-06T10:00:00.000Z" } }) }));
    });
    await esperar();
  }

  it("Lista de anexos (n/20), a faixa, a grade com Sem título e a assinatura; a busca; os filtros e o agrupar por equipamento", async () => {
    await montarAnexos();
    expect(txt($("[data-titulo-anexos]"))).toBe("Lista de anexos (4/20)");
    expect(txt($("[data-limite-anexos]"))).toContain("Até 20 anexos por OS");
    expect($$("[data-cartao-anexo]").map((c) => c.getAttribute("data-cartao-anexo"))).toEqual(["foto", "foto", "documento", "assinatura"]);
    expect(txt($$("[data-cartao-anexo]")[0])).toContain("Sem título");
    expect(txt($("[data-cartao-anexo='assinatura']"))).toContain("Assinatura de Carla");
    await digitar($("[data-busca-anexos]"), "laudo");
    expect($$("[data-cartao-anexo]").map((c) => c.getAttribute("data-cartao-anexo"))).toEqual(["documento"]);
    await digitar($("[data-busca-anexos]"), "");
    // Uma lista só: cada foto num lugar, com a legenda, "No relatório" e excluir no próprio cartão
    expect(new Set($$("[data-foto]").map((f) => f.getAttribute("data-foto"))).size).toBe($$("[data-foto]").length);
    expect($$("[data-filtro-anexo]").map(txt)).toEqual(["Todos (4)", "Fotos (2)", "Documentos (2)"]);
    await clicar($("[data-filtro-anexo='documentos']"));
    expect($$("[data-cartao-anexo]").map((c) => c.getAttribute("data-cartao-anexo"))).toEqual(["documento", "assinatura"]);
    expect($("[data-agrupar-anexos]")).toBeNull();
    await clicar($("[data-filtro-anexo='todos']"));
    await clicar($("[data-agrupar-anexos]"));
    expect($$("[data-secao-fotos]").length).toBeGreaterThan(0);
    expect($$("[data-foto]")).toHaveLength(2);
    expect($$("[data-cartao-anexo='documento']")).toHaveLength(1);
  });

  it("Adicionar anexo: foto do serviço (com o equipamento e a legenda), documento ou vídeo", async () => {
    await montarAnexos();
    await clicar($("[data-adicionar-anexo]"));
    expect($$("[data-menu-adicionar-anexo] [role='menuitem']").map(txt)).toEqual(["Foto do serviço", "Documento (PDF, DOC, XLS)", "Vídeo"]);
    await clicar($("[data-menu-adicionar-anexo] [data-adicionar-foto]"));
    expect(document.body.textContent).toContain("Adicionar foto do serviço");
  });
});
