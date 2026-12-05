// @vitest-environment happy-dom
/**
 * Leva de campo 05/12, T2 — na tela, com o banco do aparelho e o motor reais (sem sinal):
 *  - (9) checklist sóbrio: sem o verde chapado; o estado do item numa etiqueta discreta;
 *  - (13) as abas do equipamento e da OS vêm do tipo de OS (vistoria: Fotos / Checklist, sem Materiais);
 *  - (8) com as abas Antes/Depois, o checklist não pede "Foto antes"/"Foto depois";
 *  - (12) item de texto longo;
 *  - (20) aviso (sem travar) ao concluir o equipamento sem foto antes ou depois.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/imagem-cliente", async () => {
  const { vi: v } = await import("vitest");
  return {
    FOTO_GALERIA: { ladoMax: 1280, qualidade: 0.8 },
    FOTO_APP: { ladoMax: 1600, alvoBytes: 200_000 },
    reduzirImagem: v.fn(async (f: Blob) => ({ imagem: { dataUrl: "data:image/jpeg;base64,/9j/FOTO", largura: 10, altura: 10, bytes: f.size }, qualidade: {} })),
    reduzirFotoApp: v.fn(async () => "data:image/jpeg;base64,/9j/FOTO"),
    aplicarMarcaDagua: async (d: string) => d,
    dataUrlParaArquivo: (_d: string, nome: string) => new File([new Uint8Array([1])], nome, { type: "image/jpeg" }),
  };
});

const MEIO_DIA = Date.parse("2026-11-12T15:00:00.000Z");
const HOJE = "2026-11-12";
const ok = (id: string, texto: string, ordem: number, extra: Record<string, unknown> = {}) => ({ id, texto, tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null, ...extra });
let itens: unknown[] = [];
let tipoOs: unknown = null;
let fotosEqA: unknown[] = [];
let respostasEqA: Record<string, unknown> = {};
let completoEqA = false;
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const equip = (id: string, titulo: string) => ({ id, titulo, descricao: "Split", fabricante: "Marca", tag: null, numeroSerie: null, local: "Sala", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" }, garantiaAte: null });
const retrato = (): RetratoAtividade => ({
  cartao: {
    atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Serviço", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
    duracaoMin: 60, cliente: "Cliente Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Serviço", equipamentos: 2, atendidos: 0, adicionais: 0, avisos: {},
  },
  execucao: {
    atividade: { id: "aA", titulo: "Serviço", status: "EM_ANDAMENTO", tipoOs }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
    bloqueada: false, adicionais: [], avisos: {}, materiais: [], comentarios: [], fotosServico: [],
    equipamentos: [
      { vinculoId: "v-eqA", feito: false, observacao: null, equipamento: equip("eqA", "Split Sala 1"), itens, respostas: respostasEqA, fotos: fotosEqA, formulario: null, faltas: vazio, completo: completoEqA },
      { vinculoId: "v-eqB", feito: false, observacao: null, equipamento: equip("eqB", "Split Sala 2"), itens, respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false },
    ],
    conclusao: { ok: false, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null, dispensa: null },
  },
  equipamentosUnidade: [{ ...equip("eqA", "Split Sala 1"), tipoEquipamentoId: "te1", qr: null }, { ...equip("eqB", "Split Sala 2"), tipoEquipamentoId: "te1", qr: null }],
  checklistsPorTipo: { te1: itens }, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
} as unknown as RetratoAtividade);
const fetchApp = vi.fn(async () => { throw new TypeError("Failed to fetch"); });

let root: Root | null = null; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
let confirmou: { titulo?: string; mensagem?: string }[] = [];
let respostaConfirmar = true;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear();
  itens = [ok("i1", "Limpeza dos filtros", 1), ok("i2", "Dreno e bandeja", 2)];
  tipoOs = null; fotosEqA = []; respostasEqA = {}; completoEqA = false; confirmou = []; respostaConfirmar = true;
  vi.stubGlobal("fetch", fetchApp);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
  (Element.prototype as any).scrollIntoView = function () {};
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchApp as unknown as typeof fetch, online: () => false, agora: () => Date.now() });
  const avisos = await import("@/components/ui/avisos");
  vi.spyOn(avisos, "toast").mockImplementation(() => {});
  vi.spyOn(avisos, "confirmar").mockImplementation(async (o) => { confirmou.push(typeof o === "string" ? { mensagem: o } : o); return respostaConfirmar; });
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  caixa?.remove(); document.body.innerHTML = ""; root = null;
  banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks();
});

const esperar = async (k = 8) => { for (let i = 0; i < k; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") { for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll<HTMLElement>(sel)];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const fila = () => banco.fila();

async function abrir(e: string | null = "eqA", config = CONFIG_APP_PADRAO) {
  await banco.guardarRetrato(retrato(), Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e, fim: v.fim }) : null; }
  window.history.replaceState(null, "", `/tecnico?ver=os&a=aA${e ? `&e=${e}` : ""}`);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true }, config, motorPronto: motor, children: createElement(Vistas) })); });
  await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") === (e ? "equipamento" : "os"), "tela aberta");
  await esperar();
}

describe("T2 (9): checklist sem cara de IA", () => {
  it("'Tudo normal' e o botão escolhido sem verde chapado; o estado vira etiqueta discreta ao lado do item", async () => {
    await abrir();
    await clicar($("[data-etapa=checklist]"));
    const tudo = $("[data-tudo-ok]")!;
    expect(tudo.className).not.toMatch(/bg-success/);
    expect($$("[data-item] [data-etiqueta-item]")).toEqual([]); // sem resposta: sem etiqueta
    await clicar(tudo);
    await esperarAte(() => $$("[data-item] [data-etiqueta-item]").length === 2, "etiquetas");
    expect($$("[data-item] [data-etiqueta-item]").map((e) => texto(e))).toEqual(["OK", "OK"]);
    const escolhido = $("[data-item=i1] [data-chip=OK]")!;
    expect(escolhido.getAttribute("aria-pressed")).toBe("true");
    expect(escolhido.className).not.toMatch(/bg-success|bg-atencao\b|text-white/);
    expect($("[data-tudo-ok]")!.className).not.toMatch(/bg-success/);
    await clicar($("[data-item=i2] [data-chip=NAO_SE_APLICA]"));
    await esperarAte(() => texto($("[data-item=i2] [data-etiqueta-item]")) === "Não se aplica", "N/A");
    expect($("[data-item=i2] [data-chip=NAO_SE_APLICA]")!.className).not.toMatch(/text-white/);
  });
});

describe("T2 (12): item de texto longo no app", () => {
  it("o item pede um texto (sem OK/Atenção); escrever responde e completa; 'Tudo normal' não o marca", async () => {
    itens = [ok("i1", "Limpeza dos filtros", 1), ok("tl", "Condição da casa de máquinas", 2, { tipoResposta: "TEXTO_LONGO" })];
    await abrir();
    await clicar($("[data-etapa=checklist]"));
    const linha = $("[data-item=tl]")!;
    expect(linha.querySelector("[data-chip=OK]")).toBeNull();
    expect(linha.querySelector("[data-chip=ATENCAO]")).toBeNull();
    expect(linha.querySelector("[data-texto-longo] textarea")).toBeTruthy();
    await clicar($("[data-tudo-ok]"));
    await esperarAte(() => !!$("[data-item=i1] [data-etiqueta-item]"), "i1 OK");
    expect((await fila()).filter((o) => o.tipo === "resposta")).toEqual([]);
    expect($("[data-concluir-equipamento]")!.textContent).toMatch(/Falta 1/);
    const campo = linha.querySelector<HTMLTextAreaElement>("[data-texto-longo] textarea")!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
      set.call(campo, "Piso úmido perto do dreno.");
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { campo.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); campo.blur(); });
    await esperar();
    const resp = (await fila()).filter((o) => o.tipo === "resposta");
    expect(resp.map((o: any) => [o.itemId, o.dados.observacao])).toEqual([["tl", "Piso úmido perto do dreno."]]);
    await esperarAte(() => /Concluir/.test($("[data-concluir-equipamento]")!.textContent ?? ""), "completo");
  });
});

const VISTORIA = { id: "tv", nome: "Vistoria", cor: "#555555", etapasEquipamento: "FOTOS", abaMateriais: false, checklistGeral: false };
const HIGIENIZACAO = { id: "th", nome: "Higienização", cor: "#555555", etapasEquipamento: "ANTES_DEPOIS", abaMateriais: true, checklistGeral: true };

describe("T2 (13): as abas vêm do tipo de OS", () => {
  it("vistoria: o equipamento abre em Fotos / Checklist e medições (sem Antes e Depois)", async () => {
    tipoOs = VISTORIA;
    await abrir();
    expect($$("[data-etapa]").map((b) => b.getAttribute("data-etapa"))).toEqual(["fotos", "checklist"]);
    expect($$("[data-etapa]").map((b) => texto(b))).toEqual(["Fotos", "Checklist e medições"]);
    expect($("[data-painel-etapa=antes]")).toBeNull();
    expect($("[data-painel-etapa=depois]")).toBeNull();
    // abre na primeira etapa (nada feito): as fotos
    expect($("[data-painel-etapa=fotos]")!.hidden).toBe(false);
    expect($("[data-avancar-etapa=checklist]")).toBeTruthy();
    await clicar($("[data-avancar-etapa=checklist]"));
    // a observação do equipamento fecha o checklist (a última etapa); não há "Continuar"
    expect(texto($("[data-painel-etapa=checklist]"))).toContain("Observação do equipamento");
    expect($("[data-avancar-etapa]")).toBeNull();
    // sem a aba Materiais no tipo, o ⋯ não oferece materiais do equipamento
    await clicar($("[data-mais-acoes-equipamento]"));
    expect($("[data-abrir-materiais-equipamento]")).toBeNull();
  });

  it("vistoria: a OS sem a aba Materiais; higienização e OS sem tipo: as quatro abas de sempre", async () => {
    tipoOs = VISTORIA;
    sessionStorage.setItem("tec:aba-os:aA", "materiais"); // a aba lembrada que o tipo não mostra volta a Equipamentos
    await abrir(null);
    expect($$("[data-abas-os] [data-aba]").map((b) => b.getAttribute("data-aba"))).toEqual(["equipamentos", "fotos", "extras"]);
    expect($("[data-painel=materiais]")).toBeNull();
    expect($("[data-painel=equipamentos]")!.hidden).toBe(false);
  });

  it("higienização: Antes / Checklist e medições / Depois, e a OS com Materiais", async () => {
    tipoOs = HIGIENIZACAO;
    await abrir();
    expect($$("[data-etapa]").map((b) => b.getAttribute("data-etapa"))).toEqual(["antes", "checklist", "depois"]);
    expect(texto($("[data-painel-etapa=depois]"))).toContain("Observação do equipamento");
    act(() => root!.unmount()); root = null; caixa.remove();
    tipoOs = null;
    await abrir(null);
    expect($$("[data-abas-os] [data-aba]").map((b) => b.getAttribute("data-aba"))).toEqual(["equipamentos", "materiais", "fotos", "extras"]);
  });
});

/** Escolhe arquivos num <input type=file> (câmera ou galeria) */
async function escolherArquivos(input: Element | null, arquivos: File[]) {
  expect(input).toBeTruthy();
  await act(async () => {
    Object.defineProperty(input, "files", { configurable: true, value: arquivos });
    input!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await esperar();
}
const arquivo = (nome: string, lastModified = Date.now()) => new File([new Uint8Array([1, 2, 3])], nome, { type: "image/jpeg", lastModified });
const escolherNoSelect = async (el: Element | null, v: string) => {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
};

describe("T2 (20): fotos da OS — tirar ou escolher da galeria, classificar depois", () => {
  it("galeria (várias): a foto primeiro, uma classificação para o lote, legenda opcional; vai com a origem e a data original", async () => {
    await abrir(null);
    await clicar($("[data-abas-os] [data-aba=fotos]"));
    // Dois botões neutros (sem a borda tracejada): "Tirar foto" (só câmera) e "Da galeria" (várias), rótulo curto
    // numa linha só (a 390 px, "Escolher da galeria" quebrava em duas)
    expect($$("[data-botoes-foto-os] button").map((b) => texto(b))).toEqual(["Tirar foto", "Da galeria"]);
    expect($("[data-botoes-foto-os]")!.className).not.toMatch(/dashed/);
    for (const b of $$("[data-botoes-foto-os] button")) {
      expect(b.className).toMatch(/\bwhitespace-nowrap\b/);
      expect(texto(b).length).toBeLessThanOrEqual(10);
    }
    expect($("[data-foto-os-galeria]")!.getAttribute("aria-label")).toBe("Escolher fotos da galeria");
    expect($("[data-fotos-servico] input[data-foto-os-camera-input]")!.getAttribute("capture")).toBe("environment");
    const galeria = $<HTMLInputElement>("[data-fotos-servico] input[data-foto-os-galeria-input]")!;
    expect(galeria.multiple).toBe(true);
    expect(galeria.hasAttribute("capture")).toBe(false);

    const ontem = Date.parse("2026-11-11T13:20:00.000Z");
    await escolherArquivos(galeria, [arquivo("a.jpg", ontem), arquivo("b.jpg", ontem + 60_000)]);
    await esperarAte(() => $$("[data-modal-foto-servico] [data-lote-foto]").length === 2, "lote de 2");
    expect($$("[data-lote-foto][data-da-galeria]")).toHaveLength(2);
    // Dentro do lote, os mesmos botões curtos, numa linha só
    expect($$("[data-modal-foto-servico] [data-botoes-foto-os] button").map((b) => texto(b))).toEqual(["Tirar mais", "Da galeria"]);
    for (const b of $$("[data-modal-foto-servico] [data-botoes-foto-os] button")) expect(b.className).toMatch(/\bwhitespace-nowrap\b/);
    const salvar = () => $<HTMLButtonElement>("[data-salvar-foto-servico]")!;
    expect(salvar().disabled).toBe(true); // falta a referência
    await escolherNoSelect($("[data-modal-foto-servico] [data-referencia]"), "GERAL");
    expect(salvar().disabled).toBe(false); // legenda é opcional
    expect(texto(salvar())).toBe("Adicionar à OS (2)");
    await clicar(salvar());
    await esperarAte(() => $$("[data-foto-servico]").length === 2, "2 fotos na OS");
    expect($("[data-modal-foto-servico]")).toBeNull();

    const ops = (await fila()).filter((o) => o.tipo === "fotoOs") as any[];
    expect(ops.map((o) => [o.dados.equipamentoId, o.dados.legenda, o.dados.origem, o.dados.tiradaEm])).toEqual([
      [null, null, "GALERIA", "2026-11-11T13:20:00.000Z"],
      [null, null, "GALERIA", "2026-11-11T13:21:00.000Z"],
    ]);
    expect(new Set(ops.map((o) => o.dados.clientId)).size).toBe(2);
    // Na lista: sem legenda, a referência é a linha principal; a origem aparece
    expect($$("[data-foto-servico] [data-referencia-foto]").map((e) => texto(e))).toEqual(["Geral da OS", "Geral da OS"]);
    expect(texto($("[data-foto-servico] [data-foto-da-galeria]"))).toMatch(/^Da galeria · tirada em 11\/11\/2026/);
    // A data aparece inteira a 390 px: a linha quebra antes dela, nunca a corta
    const linha = $("[data-foto-servico] [data-foto-da-galeria]")!;
    expect(linha.className).not.toMatch(/truncate|line-clamp|text-ellipsis|overflow-hidden|whitespace-nowrap/);
    const data = linha.querySelector("[data-data-galeria]")!;
    expect(texto(data)).toBe("11/11/2026 às 10:20"); // horário de Brasília
    expect(data.className).toMatch(/\bwhitespace-nowrap\b/);
    expect(data.className).not.toMatch(/truncate|line-clamp|text-ellipsis|overflow-hidden/);
  });

  it("'Tirar foto' com legenda e equipamento; arquivo antigo pela câmera vira foto da galeria (a empresa deixa)", async () => {
    await abrir(null);
    await clicar($("[data-abas-os] [data-aba=fotos]"));
    await escolherArquivos($("[data-fotos-servico] input[data-foto-os-camera-input]"), [arquivo("agora.jpg")]);
    await esperarAte(() => $$("[data-modal-foto-servico] [data-lote-foto]").length === 1, "1 foto");
    expect($("[data-lote-foto][data-da-galeria]")).toBeNull();
    // Mais uma no mesmo lote, por dentro da classificação (arquivo antigo: é da galeria)
    await escolherArquivos($("[data-modal-foto-servico] input[data-foto-os-camera-input]"), [arquivo("velha.jpg", Date.now() - 3 * 3_600_000)]);
    await esperarAte(() => $$("[data-modal-foto-servico] [data-lote-foto]").length === 2, "2 fotos");
    expect($$("[data-lote-foto][data-da-galeria]")).toHaveLength(1);
    await escolherNoSelect($("[data-modal-foto-servico] [data-referencia]"), "eqA");
    const legenda = $<HTMLInputElement>("[data-modal-foto-servico] [data-legenda]")!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(legenda, "x"); legenda.dispatchEvent(new Event("input", { bubbles: true })); });
    await esperar();
    expect($("[data-legenda-curta]")).toBeTruthy();
    expect($<HTMLButtonElement>("[data-salvar-foto-servico]")!.disabled).toBe(true);
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(legenda, "Placa da condensadora"); legenda.dispatchEvent(new Event("input", { bubbles: true })); });
    await esperar();
    await clicar($("[data-salvar-foto-servico]"));
    await esperarAte(() => $$("[data-foto-servico]").length === 2, "2 fotos na OS");
    const ops = (await fila()).filter((o) => o.tipo === "fotoOs") as any[];
    expect(ops.map((o) => [o.dados.equipamentoId, o.dados.legenda, o.dados.origem ?? null])).toEqual([
      ["eqA", "Placa da condensadora", null],
      ["eqA", "Placa da condensadora", "GALERIA"],
    ]);
  });

  it("empresa com 'Foto somente pela câmera': sem o botão da galeria; arquivo antigo pela câmera é recusado", async () => {
    await abrir(null, { ...CONFIG_APP_PADRAO, fotoSomenteCamera: true });
    await clicar($("[data-abas-os] [data-aba=fotos]"));
    expect($$("[data-botoes-foto-os] button").map((b) => texto(b))).toEqual(["Tirar foto"]);
    expect($("[data-foto-os-galeria-input]")).toBeNull();
    await escolherArquivos($("[data-fotos-servico] input[data-foto-os-camera-input]"), [arquivo("velha.jpg", Date.now() - 3 * 3_600_000)]);
    expect(texto($("[data-fotos-servico] [data-erro-foto]"))).toContain("Fotos da galeria ficam bloqueadas");
    expect($("[data-modal-foto-servico]")).toBeNull();
    expect((await fila()).some((o) => o.tipo === "fotoOs")).toBe(false);
  });

  it("concluir o equipamento sem foto de depois (tipo com Antes/Depois) avisa sem travar; vistoria não avisa", async () => {
    const avisos = await import("@/components/ui/avisos");
    tipoOs = HIGIENIZACAO; itens = []; completoEqA = true;
    fotosEqA = [{ id: "f1", clientId: null, itemId: null, momento: "ANTES" }];
    await abrir();
    expect(texto($("[data-concluir-equipamento] [data-aviso-fotos]"))).toBe("Sem foto de depois");
    await clicar($("[data-concluir-equipamento]"));
    await esperarAte(() => (avisos.toast as any).mock.calls.some((c: unknown[]) => c[0] === "Equipamento concluído. Sem foto de depois."), "aviso");
    expect((await fila()).some((o: any) => o.tipo === "equipamento" && o.dados.feito === true)).toBe(true);

    act(() => root!.unmount()); root = null; caixa.remove();
    (globalThis as any).indexedDB = new IDBFactory();
    tipoOs = VISTORIA; fotosEqA = [];
    banco.fechar(); banco = await BancoTecnico.abrir("uT");
    motor = new MotorSync(banco, { fetch: fetchApp as unknown as typeof fetch, online: () => false, agora: () => Date.now() });
    await abrir();
    expect($("[data-concluir-equipamento]")!.textContent).toMatch(/Concluir/);
    expect($("[data-aviso-fotos]")).toBeNull();
  });
});
