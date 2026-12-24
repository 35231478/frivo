// @vitest-environment happy-dom
/**
 * OS igual ao Field, parte 3, num DOM de verdade (happy-dom), API simulada:
 *  - aba Formulários: "Tipo de formulário", Responder, a busca, Atualizar, os cartões (situação, pontos, nome, Público
 *    ou Privado, quem respondeu e editou), "Respostas (n)" com as perguntas numeradas, as opções e "(0 pts.)", as fotos;
 *    corrigir as respostas, as fotos e as legendas ali mesmo; a atividade concluída fica só leitura, com o motivo;
 *    Visibilidade + Salvar e Arquivar gravam o estado; "Equipamentos da visita" leva à visita; sem editar, só olha;
 *  - aba Anexos: "Lista de anexos (n/20)", a faixa do limite, a grade com "Sem título" e a assinatura, a busca e o
 *    "Adicionar anexo" com foto ou documento; as fotos por equipamento ficam recolhidas embaixo.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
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
    if (url.startsWith("/api/ordens/os1/reabrir")) return new Response(JSON.stringify({ atividade: { id: "a1", titulo: "Preventiva" }, concluidas: [], impedimentos: [] }), { status: 200 });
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
  await act(async () => { Object.getOwnPropertyDescriptor(el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}

const FOTOS = [{ chave: "EXECUCAO:f1", origem: "EXECUCAO", id: "f1", src: "/f1", baixar: "/b1", legenda: "Filtro antes", equipamentoId: "e1", atividade: null, item: "Filtro limpo", momento: null, enviadoPor: "Thiago", enviadoEm: "2026-12-04T18:40:00.000Z" }] as Galeria["fotos"];

async function montarFormularios(podeEditar = true, permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { FormulariosAba } = await import("@/components/os/ficha/formularios-aba");
  const onVerVisita = vi.fn(); const onContagem = vi.fn();
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(FormulariosAba, { osId: "os1", fotos: FOTOS, podeEditar, onVerVisita, onContagem }) })); });
  await esperar();
  return { onVerVisita, onContagem };
}

describe("aba Formulários (igual ao Field)", () => {
  it("a lista à esquerda e as respostas à direita, com as opções, os pontos e as fotos", async () => {
    const { onContagem } = await montarFormularios();
    expect(onContagem).toHaveBeenCalledWith(2);
    expect($$("[data-cartao-formulario]").map((c) => c.getAttribute("data-cartao-formulario"))).toEqual(["chk:a1:e1", "feq:a1:e2:fv"]);
    const primeiro = $("[data-cartao-formulario='chk:a1:e1']")!;
    expect(txt(primeiro)).toContain("Concluído");
    expect(txt(primeiro)).toContain("Pontos: 0");
    expect(txt(primeiro)).toContain("Split sala 2");
    expect(txt(primeiro)).toContain("Público");
    expect(txt(primeiro)).toContain("Respondido por: Thiago Barros");
    expect(txt(primeiro)).toContain("Última edição por: Thiago Barros");
    expect(txt($("[data-cartao-formulario='feq:a1:e2:fv']"))).toContain("Privado");
    expect(txt($("[data-titulo-respostas]"))).toBe("Respostas (2)");
    expect(txt($("[data-pergunta='1']"))).toContain("1. Filtro limpo");
    // o checklist não pontua: as opções aparecem sem "(0 pts.)"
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

  /** O checklist com o que a edição precisa: um item respondido, uma medição e uma foto */
  function comEditor(extra: Partial<FormularioDaOs> = {}) {
    const [f] = lista;
    f.editavel = true; f.fotosGerais = []; f.fotosRestantes = 39;
    const item = { de: "item" as const, calculada: false, pedirObservacao: false, pedirFoto: true, esperado: null, observacao: null };
    f.perguntas[0].editor = { ...item, tipo: "OK_ATENCAO_NA", status: "OK", valor: null, unidade: null };
    f.perguntas[1].editor = { ...item, tipo: "MEDICAO", status: null, valor: 22.4, unidade: "A", pedirFoto: false };
    Object.assign(f, extra);
  }

  it("corrige as respostas ali mesmo: a opção, a medição e a legenda vão no Salvar, num pedido só de respostas", async () => {
    comEditor();
    await montarFormularios();
    expect($<HTMLButtonElement>("[data-salvar-formulario]")!.disabled).toBe(true);
    await clicar($("[data-pergunta='1'] [data-opcao='Atenção']"));
    expect(txt($("[data-pergunta='1'] [data-opcao-marcada]"))).toBe("Atenção");
    // a Atenção pede a observação
    expect($("[data-pergunta='1'] [data-observacao-editar]")).not.toBeNull();
    await digitar($("[data-valor-medicao]"), "23,1");
    await digitar($("[data-pergunta='1'] [data-legenda-foto]"), "Filtro antes da limpeza");
    await clicar($("[data-salvar-formulario]"));
    expect(chamadas.find((c) => c.metodo === "PATCH")).toMatchObject({ url: "/api/ordens/os1/fotos/f1?origem=EXECUCAO", corpo: { legenda: "Filtro antes da limpeza" } });
    // gravada: continua na tela, sem esperar a OS recarregar as fotos
    expect($<HTMLTextAreaElement>("[data-pergunta='1'] [data-legenda-foto]")!.value).toBe("Filtro antes da limpeza");
    expect($<HTMLButtonElement>("[data-salvar-formulario]")!.disabled).toBe(true);
    expect(chamadas.filter((c) => c.metodo === "PUT")).toEqual([
      { url: "/api/ordens/os1/formularios/respostas", metodo: "PUT", corpo: { chave: "chk:a1:e1", respostas: [{ id: "i1", status: "ATENCAO" }, { id: "i2", valor: 23.1 }] } },
    ]);
    // a lista se refaz no servidor
    expect(chamadas.filter((c) => c.url === "/api/ordens/os1/formularios")).toHaveLength(2);
    expect(avisos.toast).toHaveBeenCalledWith("Formulário salvo.");
  });

  it("equipamento sem checklist: o cartão é o formulário, responde ali e traz as fotos do equipamento", async () => {
    lista = [{
      chave: "feq:a1:e2:fv", origem: "formulario_equipamento", tipo: "Vistoria", nome: "Split biblioteca", detalhe: "Vistoria · Preventiva",
      atividade: { id: "a1", titulo: "Preventiva" }, equipamentoId: "e2", situacao: "NAO_RESPONDIDO", pontos: 0, privado: false, arquivado: false, editavel: true, motivoTravado: null,
      respondido: null, editado: null, fotosGerais: ["f1"], fotosRestantes: 39,
      perguntas: [{ id: "c1", texto: "Estado", resposta: null, opcoes: [{ texto: "Bom", pontos: 0, marcada: false }, { texto: "Ruim", pontos: 0, marcada: false }], observacao: null, fotos: [], alerta: false, arquivo: null, numero: 1,
        editor: { de: "campo", tipo: "SELECAO_UNICA", opcoes: ["Bom", "Ruim"], descricao: null, obrigatorio: false, condicao: null, resposta: null, arquivoUrl: null } }],
    }];
    await montarFormularios();
    expect(document.body.textContent!.toLowerCase()).not.toContain("checklist");
    expect(txt($("[data-fotos-gerais]"))).toContain("Fotos do equipamento (1)");
    await clicar($$("[data-pergunta='1'] button").find((b) => txt(b).startsWith("Bom")) ?? null);
    await clicar($("[data-salvar-formulario]"));
    expect(chamadas.find((c) => c.url.endsWith("/formularios/respostas"))?.corpo).toEqual({ chave: "feq:a1:e2:fv", respostas: [{ id: "c1", resposta: "Bom" }] });
  });

  it("número inválido não sai da tela: o aviso fica na pergunta e nada é gravado", async () => {
    comEditor();
    await montarFormularios();
    await digitar($("[data-valor-medicao]"), "vinte");
    await clicar($("[data-salvar-formulario]"));
    expect(txt($("[data-pergunta='2'] [data-erro-pergunta]"))).toContain("Informe um número");
    expect(chamadas.some((c) => c.metodo === "PUT")).toBe(false);
  });

  it("excluir a foto pede confirmação e grava na hora; trocar de cartão com resposta sem salvar pergunta antes", async () => {
    comEditor();
    await montarFormularios();
    expect(txt($("[data-pergunta='1'] [data-imagens-restantes]"))).toBe("Você ainda pode adicionar 39 imagens.");
    await clicar($("[data-foto-pergunta='f1'] [data-excluir-imagem]"));
    expect(chamadas.find((c) => c.metodo === "DELETE")?.url).toBe("/api/ordens/os1/fotos/f1?origem=EXECUCAO");
    await clicar($("[data-pergunta='1'] [data-opcao='Não se aplica']"));
    avisos.confirmar.mockResolvedValueOnce(false);
    await clicar($("[data-cartao-formulario='feq:a1:e2:fv']"));
    expect(txt($("[data-titulo-respostas]"))).toBe("Respostas (2)");
    await clicar($("[data-cartao-formulario='feq:a1:e2:fv']"));
    expect(txt($("[data-titulo-respostas]"))).toBe("Respostas (1)");
  });

  it("atividade concluída: só leitura, com o motivo e o caminho para a atividade", async () => {
    comEditor({ editavel: false, motivoTravado: "Atividade concluída." });
    // A faixa aparece também na resposta só leitura: a cor sozinha não diz por que a medição está em alerta
    const medicao = lista[0].perguntas[1]; if (medicao.editor?.de === "item") medicao.editor.esperado = "Esperado: ≤ 20 A";
    const { onVerVisita } = await montarFormularios();
    expect(txt($("[data-motivo-travado]"))).toContain("Atividade concluída.");
    expect($<HTMLButtonElement>("[data-pergunta='1'] [data-opcao='Atenção']")!.disabled).toBe(true);
    expect($("[data-valor-medicao]")).toBeNull();
    expect(txt($("[data-pergunta='2'] [data-esperado]"))).toBe("Esperado: ≤ 20 A");
    expect($("[data-excluir-imagem]")).toBeNull();
    await clicar($("[data-ver-atividade]"));
    expect(onVerVisita).toHaveBeenCalledWith("a1");
    // 24/12: "Reabrir" ali mesmo, com a janela do motivo desta atividade
    await clicar($("[data-reabrir-do-formulario]"));
    expect(chamadas.some((c) => c.url === "/api/ordens/os1/reabrir?atividadeId=a1")).toBe(true);
    expect(document.body.textContent).toContain("Reabrir a atividade");
  });

  it("atividade concluída, perfil sem Reabrir: só o motivo e o caminho para a atividade", async () => {
    comEditor({ editavel: false, motivoTravado: "Atividade concluída." });
    await montarFormularios(true, montarPermissoes({ ordens: ["visualizar", "editar"] }));
    expect($("[data-ver-atividade]")).not.toBeNull();
    expect($("[data-reabrir-do-formulario]")).toBeNull();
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
    // 24/12: abre direto a escolha do arquivo; a janela vem depois, com a foto
    const input = $<HTMLInputElement>("[data-escolher-foto]")!;
    const clique = vi.spyOn(input, "click").mockImplementation(() => {});
    await clicar($("[data-menu-adicionar-anexo] [data-adicionar-foto]"));
    expect(clique).toHaveBeenCalledTimes(1);
    const jpg = new File([new Uint8Array([0xff, 0xd8, 0xff])], "IMG_1.jpg", { type: "image/jpeg" });
    await act(async () => { Object.defineProperty(input, "files", { value: [jpg], configurable: true }); input.dispatchEvent(new Event("change", { bubbles: true })); });
    await vi.waitFor(() => expect(document.body.textContent).toContain("Adicionar foto do serviço"));
  });
});
