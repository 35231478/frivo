// @vitest-environment happy-dom
/**
 * "OS do que já foi feito", a tela num DOM de verdade: o que não foi dito aparece marcado e nada é enviado sem ele; as opções
 * parecidas são botões; o checklist proposto pede conferência; dois toques em Registrar OS criam uma OS só.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { JaFeitaClient } from "@/components/os/ja-feita/ja-feita-client";
import { JaFeitosPorConferir } from "@/components/os/ja-feita/por-conferir";
import { CARTAO_VAZIO } from "@/lib/os/ja-feita/cartao";
import { guardar } from "@/lib/os/ja-feita/guardadas";

vi.mock("next/navigation", () => {
  const r = { push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }, q = new URLSearchParams();
  return { useRouter: () => r, usePathname: () => "/ordens/ja-feita", useSearchParams: () => q };
});
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const CHEIO = {
  ...CARTAO_VAZIO, clienteId: "c1", unidadeId: "u1", tipoOsId: "to1", descricao: "limpeza do split", equipamentos: [{ id: "q1", nome: "Split UTI", detalhe: "" }],
  tecnicos: [{ id: "t1", nome: "Rafael Lima" }], responsavelId: "t1", dia: "2026-01-05", inicio: "14:00", diaFim: "2026-01-05", fim: "15:30", nomes: { c1: "Santa Clara", u1: "Bloco A", to1: "Preventiva" },
};
const CONTADO = {
  equipamentoId: "q1", nome: "Split UTI", campos: [], pecas: [], observacao: null, parado: null, tudoNormal: null, perguntas: [],
  itens: [{ itemId: "i1", texto: "Limpeza dos filtros", status: "OK", valor: null, unidade: null, trecho: "limpei os filtros", tipoResposta: "OK_ATENCAO_NA", obrigatorio: false }],
  faltam: [{ itemId: "i2", texto: "Pressão de sucção", tipoResposta: "MEDICAO", unidade: "psi" }],
};

let lido: Record<string, any>;
let caixa: HTMLDivElement;
let root: Root;
const pedidos: { url: string; corpo: any }[] = [];
const de = (u: string) => pedidos.filter((p) => p.url === u);
beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  pedidos.length = 0;
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "Content-Type": "application/json" } });
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    if (init.method && init.method !== "GET") pedidos.push({ url, corpo });
    if (url === "/api/ordens/ja-feita/ler") return json(lido);
    if (url === "/api/ordens/ja-feita/checklist") return json({ equipamentos: [CONTADO], semEquipamento: [] });
    if (url === "/api/ordens" && init.method === "POST") return json({ id: "os1", numero: "OS-900", atividadeId: "a1" }, 201);
    if (url === "/api/tecnico/sync") return json({ resultados: corpo.operacoes.map((o: any) => ({ id: o.id, ok: true })) });
    if (url.startsWith("/api/tipos-os")) return json([{ id: "to1", nome: "Preventiva" }]);
    if (url.startsWith("/api/unidades")) return json([{ id: "u1", nome: "Bloco A" }, { id: "u2", nome: "Bloco B" }]);
    if (url.startsWith("/api/tecnicos")) return json([{ id: "t1", nome: "Rafael Lima", ativo: true, competencias: [{ id: "to1" }] }]);
    return json([]);
  }));
});
afterEach(() => {
  act(() => root.unmount());
  caixa.remove();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const esperar = (ms = 0) => act(async () => { for (let i = 0; i < 14; i++) await new Promise((r) => setTimeout(r, ms)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
const clicar = async (el: HTMLElement | null) => { await act(async () => { el!.click(); }); await esperar(); };
async function ateOCartao(fala: string) {
  const tela = createElement(ModulosProvider, { desligados: [], children: createElement(JaFeitaClient) });
  await act(async () => root.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), usuarioId: "u-1", children: tela })));
  await esperar();
  const campo = $<HTMLTextAreaElement>("[data-fala-ja-feita]")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(campo, fala);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await clicar($("[data-montar-os]"));
}

describe("OS do que já foi feito, na tela", () => {
  it("o que não foi dito fica marcado; sem preencher, nada é enviado e cada campo diz o que falta", async () => {
    lido = { cartao: CARTAO_VAZIO, trechos: {}, opcoes: {}, avisos: {}, eu: null };
    await ateOCartao("limpei o ar da sala");
    expect($$("[data-nao-informado]").map((e) => e.dataset.naoInformado).sort()).toEqual(["cliente", "dia", "diaFim", "equipamentos", "executor", "fim", "inicio", "local", "servico", "tipo"]);
    await clicar($("[data-registrar-os]"));
    const cartao = $("[data-cartao-ja-feito]")!.textContent!;
    for (const m of ["Selecione o cliente.", "Informe a data de início.", "Informe a hora de início.", "Informe a data de conclusão.", "Informe a hora de conclusão.", "Escreva a descrição da conclusão.", "Informe quem fez o serviço."]) expect(cartao).toContain(m);
    expect(de("/api/ordens")).toHaveLength(0);
  });

  it("o trecho da fala aparece no campo, e a opção tocada vai com a leitura já feita", async () => {
    const leitura = { cliente: { valor: "Santa Clara", trecho: "no Santa Clara" } };
    lido = { cartao: { ...CARTAO_VAZIO, clienteId: "c1", nomes: { c1: "Santa Clara" } }, trechos: { cliente: "no Santa Clara" }, opcoes: { executor: ["Rafael Lima", "Rafael Nunes"] }, avisos: {}, eu: null, leitura };
    await ateOCartao("fui no Santa Clara com o Rafael");
    expect($("[data-trecho-do-campo=cliente]")!.textContent).toBe("“no Santa Clara”");
    await clicar($$("[data-opcoes-do-campo=executor] button")[1]);
    expect(de("/api/ordens/ja-feita/ler").at(-1)!.corpo).toMatchObject({ escolhas: { executor: "Rafael Nunes" }, leitura });
  });

  it("o checklist proposto pede conferência; dois toques em Registrar OS criam uma OS", async () => {
    lido = { cartao: CHEIO, trechos: {}, opcoes: {}, avisos: {}, eu: null };
    await ateOCartao("limpei os filtros do split da uti");
    await clicar($("[data-registrar-os]"));
    expect($("[data-erro-checklist]")!.textContent).toBe("Confira o checklist: Split UTI.");
    expect(de("/api/ordens")).toHaveLength(0);
    await clicar($("[data-conferir-checklist]"));
    await clicar($$("[data-folha-checklist] button").find((b) => /^(Confirmar|Gravar)/.test(b.textContent!.trim())) ?? null);
    expect($("[data-erro-checklist]")).toBeNull();
    const botao = $("[data-registrar-os]")!;
    await act(async () => { botao.click(); botao.click(); });
    await esperar(10);
    expect(new Set(de("/api/ordens").map((p) => p.corpo.registroDepois.chave)).size).toBe(1);
    expect(de("/api/ordens")).toHaveLength(1);
    expect(de("/api/ordens")[0].corpo).toMatchObject({ clienteId: "c1", equipamentoIds: ["q1"], execucao: { avisarTecnicos: false } });
    const ops = de("/api/tecnico/sync").flatMap((p) => p.corpo.operacoes);
    expect(ops[0].tipo).toBe("iniciar");
    expect(ops.at(-1).tipo).toBe("concluir");
    expect(ops.filter((o) => o.tipo === "resposta").map((o) => o.itemId)).toEqual(["i1"]);
    expect($("[data-ja-feita-registrada]")!.textContent).toContain("OS-900 registrada.");
    expect($("[data-ja-feita-registrada]")!.textContent).not.toContain("OS OS-900");
  });

  it("Data e Hora de início e de conclusão; a hora das fotos pede ajuste, e a legenda curta não deixa registrar", async () => {
    lido = { cartao: { ...CHEIO, equipamentos: [], dia: "", inicio: "", diaFim: "", fim: "" }, trechos: {}, opcoes: {}, avisos: {}, eu: null };
    const foto = (clientId: string, tiradaEm: string) => ({ clientId, dataUrl: "data:image/jpeg;base64,AA", tiradaEm });
    await guardar({ chave: "k-fotos", usuarioId: "u-1", criadaEm: new Date().toISOString(), fala: "", audios: [], leituras: [], fotos: [foto("f1", "2026-01-05T17:00:00Z"), foto("f2", "2026-01-05T18:30:00Z")] });
    window.sessionStorage.setItem("frivo:ja-feita-aberta", "k-fotos");
    await ateOCartao("limpei o split");
    const rotulos = $("[data-inicio-e-conclusao]")!.textContent!;
    expect(["Data de início", "Hora de início", "Data de conclusão", "Hora de conclusão"].map((r) => rotulos.indexOf(r))).toEqual([...["Data de início", "Hora de início", "Data de conclusão", "Hora de conclusão"].map((r) => rotulos.indexOf(r))].sort((a, b) => a - b));
    expect($$("[data-ajuste-se-necessario]")).toHaveLength(0);
    await clicar($("[data-hora-das-fotos]"));
    expect($$("[data-inicio-e-conclusao] input:not([type=date])").map((e) => (e as HTMLInputElement).value).filter(Boolean)).toEqual(["05/01/2026", "14:00", "05/01/2026", "15:30"]);
    expect($$("[data-ajuste-se-necessario]")).toHaveLength(2);
    const legenda = $$("[data-legenda-foto]")[0] as HTMLTextAreaElement;
    const escrever = (v: string) => act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(legenda, v); legenda.dispatchEvent(new Event("input", { bubbles: true })); });
    await escrever("a");
    await clicar($("[data-registrar-os]"));
    expect($("[data-fotos-ja-feitas] [role=alert]")!.textContent).toBe("Escreva a legenda com pelo menos 2 caracteres.");
    expect(de("/api/ordens")).toHaveLength(0);
    await escrever("Antes da limpeza");
    await clicar($("[data-registrar-os]"));
    await esperar(10);
    expect(de("/api/tecnico/sync").flatMap((p) => p.corpo.operacoes).filter((o) => o.tipo === "fotoOs").map((o) => o.dados.legenda ?? null)).toEqual(["Antes da limpeza", null]);
  });

  it("os itens sem resposta aparecem no cartão antes de registrar, e a conferência reabre como ficou", async () => {
    lido = { cartao: CHEIO, trechos: {}, opcoes: {}, avisos: {}, eu: null };
    await ateOCartao("limpei os filtros do split da uti");
    const faltam = () => $("[data-itens-que-faltam]")?.textContent ?? "";
    const confirmar = () => clicar($$("[data-folha-checklist] button").find((b) => /^Confirmar/.test(b.textContent!.trim())) ?? null);
    expect(faltam()).toBe("Falta 1 item");
    await clicar($("[data-conferir-checklist]"));
    await confirmar();
    // Conferido não quer dizer completo
    expect($("[data-conferir-checklist]")!.textContent).toContain("Conferido: 1 resposta");
    expect(faltam()).toBe("Falta 1 item");
    await clicar($("[data-conferir-checklist]"));
    const campo = $<HTMLInputElement>("[data-faltou-item=i2] [data-valor-medicao]")!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, "118"); campo.dispatchEvent(new Event("input", { bubbles: true })); });
    await clicar($("[data-faltou-item=i2] [data-usar-valor]"));
    await confirmar();
    expect(faltam()).toBe("");
    expect($("[data-conferir-checklist]")!.textContent).toContain("Conferido: 2 respostas");
    // Aberta de novo, a resposta dada à mão continua lá; fechar sem gravar não apaga
    await clicar($("[data-conferir-checklist]"));
    expect($<HTMLInputElement>("[data-faltou-item=i2] [data-valor-medicao]")!.value).toBe("118");
    await clicar($("[data-folha-checklist] [data-pular-contar]"));
    expect($("[data-conferir-checklist]")!.textContent).toContain("Conferido: 2 respostas");
  });

  it("com um equipamento e duas fotos, Antes e Depois são sugeridos, só valem depois do Confirmar e podem ser trocados", async () => {
    const foto = (clientId: string, hora: string) => ({ clientId, dataUrl: "data:image/jpeg;base64,AA", tiradaEm: `2026-01-05T${hora}:00Z` });
    await guardar({ chave: "k-antes", usuarioId: "u-1", criadaEm: new Date().toISOString(), fala: "", audios: [], leituras: [], fotos: [foto("f2", "18:30"), foto("f1", "17:05")] });
    window.sessionStorage.setItem("frivo:ja-feita-aberta", "k-antes");
    lido = { cartao: CHEIO, trechos: {}, opcoes: {}, avisos: {}, eu: null };
    await ateOCartao("limpei o split");
    const marcadas = () => $$("[data-marcar-foto]").map((e) => (e as HTMLSelectElement).value);
    expect(marcadas()).toEqual(["", ""]);
    // Pela hora da foto: a segunda da lista foi tirada antes
    expect($$("[data-sugestao-da-foto]").map((e) => e.textContent)).toEqual(["Sugestão: Depois", "Sugestão: Antes"]);
    await clicar($("[data-confirmar-antes-depois]"));
    expect(marcadas()).toEqual(["DEPOIS|q1", "ANTES|q1"]);
    expect($("[data-sugestao-antes-depois]")).toBeNull();
    const s = $$("[data-marcar-foto]")[0] as HTMLSelectElement;
    await act(async () => { s.value = ""; s.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(marcadas()).toEqual(["", "ANTES|q1"]);
    expect($("[data-sugestao-antes-depois]")).toBeNull();
  });
});

describe("o que ficou guardado no celular aparece no Meu dia até virar OS", () => {
  const base = { usuarioId: "u-dia", criadaEm: new Date().toISOString(), audios: [], leituras: [], fotos: [] };
  const mostrar = async (usuarioId = "u-dia") => { await act(async () => { root.render(createElement(JaFeitosPorConferir, { usuarioId })); }); await esperar(); };
  const linha = () => $("[data-ja-feitos-por-conferir]");

  it("o relato por conferir, o confirmado (sobe sozinho) e o que o servidor não aceitou", async () => {
    await mostrar();
    expect(linha()).toBeNull();
    await guardar({ ...base, chave: "k-subindo", fala: "troquei o capacitor", confirmadaEm: new Date().toISOString() });
    await esperar();
    expect(linha()).toBeNull();
    await guardar({ ...base, chave: "k-relato", fala: "limpei o split" });
    await esperar();
    expect(linha()!.textContent).toBe("Serviço já feitoFalta conferir");
    linha()!.addEventListener("click", (e) => e.preventDefault());
    await clicar(linha());
    expect(window.sessionStorage.getItem("frivo:ja-feita-aberta")).toBe("k-relato");
    await guardar({ ...base, chave: "k-recusado", fala: "x", confirmadaEm: new Date().toISOString(), erro: "Cliente não encontrado." });
    await esperar();
    expect(linha()!.textContent).toBe("2 serviços já feitosFalta conferir");
  });
  it("num aparelho dividido, o de outra pessoa não aparece", async () => {
    await mostrar("u-outro");
    expect(linha()).toBeNull();
  });
});
