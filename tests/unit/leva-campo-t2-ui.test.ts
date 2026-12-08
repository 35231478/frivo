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
let fotosServicoA: unknown[] = [];
let geraisOutras = 0;
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const equip = (id: string, titulo: string) => ({ id, titulo, descricao: "Split", fabricante: "Marca", tag: null, numeroSerie: null, local: "Sala", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" }, garantiaAte: null });
const retrato = (): RetratoAtividade => ({
  cartao: {
    atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Serviço", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
    duracaoMin: 60, cliente: "Cliente Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Serviço", equipamentos: 2, atendidos: 0, adicionais: 0, avisos: {},
  },
  execucao: {
    atividade: { id: "aA", titulo: "Serviço", status: "EM_ANDAMENTO", tipoOs }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
    bloqueada: false, adicionais: [], avisos: {}, materiais: [], comentarios: [], fotosServico: fotosServicoA, fotosGeraisOutras: geraisOutras,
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
  fotosServicoA = []; geraisOutras = 0;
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
  desligarAparelho();
});

/* ───────── a câmera ao vivo do aparelho (só nos testes da câmera em sequência) ───────── */
const PROPS_APARELHO: [object, string][] = [
  [window.navigator, "mediaDevices"], [HTMLMediaElement.prototype, "play"], [HTMLMediaElement.prototype, "srcObject"],
  [HTMLVideoElement.prototype, "videoWidth"], [HTMLVideoElement.prototype, "videoHeight"],
  [HTMLCanvasElement.prototype, "getContext"], [HTMLCanvasElement.prototype, "toBlob"],
];
let originais: (PropertyDescriptor | undefined)[] | null = null;
function ligarAparelho() {
  originais = PROPS_APARELHO.map(([o, k]) => Object.getOwnPropertyDescriptor(o, k));
  Object.defineProperty(window.navigator, "mediaDevices", { configurable: true, value: { getUserMedia: async () => ({ getTracks: () => [{ stop: () => undefined }] }) } });
  Object.defineProperty(HTMLMediaElement.prototype, "play", { configurable: true, value: async () => undefined });
  Object.defineProperty(HTMLMediaElement.prototype, "srcObject", { configurable: true, writable: true, value: null });
  Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { configurable: true, get: () => 1920 });
  Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", { configurable: true, get: () => 1080 });
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: () => ({ drawImage: () => undefined }) });
  Object.defineProperty(HTMLCanvasElement.prototype, "toBlob", { configurable: true, value(cb: (b: Blob) => void) { cb(new Blob([new Uint8Array([9])], { type: "image/jpeg" })); } });
}
function desligarAparelho() {
  if (!originais) return;
  PROPS_APARELHO.forEach(([o, k], i) => { const d = originais![i]; if (d) Object.defineProperty(o, k, d); else delete (o as Record<string, unknown>)[k]; });
  originais = null;
}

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
  // Hotfix iPhone (06/12, decisão do Edione): o escolhido neutro não se via no sol. O botão escolhido agora tem a cor do
  // que significa (OK verde, N/A cinza escuro), letra branca e o check; o "Tudo normal" continua sem verde chapado.
  it("'Tudo normal' sem verde chapado; o botão escolhido com a cor do que significa e o check; o estado vira etiqueta ao lado do item", async () => {
    await abrir();
    await clicar($("[data-etapa=checklist]"));
    const tudo = $("[data-tudo-ok]")!;
    expect(tudo.className).not.toMatch(/bg-success/);
    expect($$("[data-item] [data-etiqueta-item]")).toEqual([]); // sem resposta: sem etiqueta
    await clicar(tudo);
    // Item 9 (A22): o "OK" verde não se repete ao lado do item (o estado está no botão escolhido); Atenção e N/A seguem
    await esperarAte(() => $$("[data-item] [data-chip=OK][aria-pressed=true]").length === 2, "os dois OK");
    expect($$("[data-item] [data-etiqueta-item]")).toEqual([]);
    const escolhido = $("[data-item=i1] [data-chip=OK]")!;
    expect(escolhido.getAttribute("aria-pressed")).toBe("true");
    // P-15: o OK escolhido em cinza escuro, sem o verde
    expect(escolhido.className).toMatch(/\bbg-ink\b/);
    expect(escolhido.className).not.toMatch(/\bbg-ok\b/);
    expect(escolhido.className).toMatch(/\btext-white\b/);
    expect(escolhido.querySelector("[data-check-escolhido]")).not.toBeNull();
    // os não escolhidos continuam neutros, sem o check
    const outro = $("[data-item=i1] [data-chip=ATENCAO]")!;
    expect(outro.className).toMatch(/\bbg-white\b/);
    expect(outro.className).not.toMatch(/text-white|bg-atencao\b/);
    expect(outro.querySelector("[data-check-escolhido]")).toBeNull();
    expect($("[data-tudo-ok]")!.className).not.toMatch(/bg-success/);
    await clicar($("[data-item=i2] [data-chip=NAO_SE_APLICA]"));
    await esperarAte(() => texto($("[data-item=i2] [data-etiqueta-item]")) === "Não se aplica", "N/A");
    expect($("[data-item=i2] [data-chip=NAO_SE_APLICA]")!.className).toMatch(/\bbg-previsto\b.*\btext-white\b/);
    expect($("[data-item=i2] [data-chip=OK]")!.className).not.toMatch(/text-white/);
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
    await esperarAte(() => $("[data-item=i1] [data-chip=OK]")?.getAttribute("aria-pressed") === "true", "i1 OK");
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
    // A18: completo, o botão mostra o destino (o próximo ou "Concluir atividade")
    await esperarAte(() => !!$("[data-concluir-equipamento] [data-destino-concluir]"), "completo");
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
    // g3-12: um rótulo só ("Observação (opcional)"), sem o título "Observação do equipamento" em cima
    expect(texto($("[data-painel-etapa=checklist] [data-secao=observacao-equipamento] label"))).toBe("Observação (opcional)");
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

  it("higienização em abas: Antes / Checklist e medições / Depois, e a OS com Materiais; no padrão (A1): Fotos / Checklist", async () => {
    tipoOs = { ...HIGIENIZACAO, etapasEquipamento: "ANTES_DEPOIS_ABAS" };
    await abrir();
    expect($$("[data-etapa]").map((b) => b.getAttribute("data-etapa"))).toEqual(["antes", "checklist", "depois"]);
    expect(texto($("[data-painel-etapa=depois] [data-secao=observacao-equipamento] label"))).toBe("Observação (opcional)");
    act(() => root!.unmount()); root = null; caixa.remove();
    // A1: o padrão de fábrica é o antes e depois automático (uma câmera; a observação fica no fim do checklist)
    tipoOs = HIGIENIZACAO;
    await abrir();
    expect($$("[data-etapa]").map((b) => b.getAttribute("data-etapa"))).toEqual(["antesDepois", "checklist"]);
    expect(texto($("[data-painel-etapa=checklist] [data-secao=observacao-equipamento] label"))).toBe("Observação (opcional)");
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
    ligarAparelho();
    await abrir(null);
    await clicar($("[data-abas-os] [data-aba=fotos]"));
    // P-20: na aba, UM botão, "Tirar foto", neutro (sem a borda tracejada), rótulo curto numa linha só; "Da galeria"
    // saiu da aba (a galeria fica dentro da câmera)
    expect($$("[data-botoes-foto-os] button").map((b) => texto(b))).toEqual(["Tirar foto"]);
    expect($("[data-botoes-foto-os]")!.className).not.toMatch(/dashed/);
    for (const b of $$("[data-botoes-foto-os] button")) {
      expect(b.className).toMatch(/\bwhitespace-nowrap\b/);
      expect(texto(b).length).toBeLessThanOrEqual(10);
    }
    expect($("[data-foto-os-galeria]")).toBeNull();
    expect($("[data-contador-gerais]")).toBeNull(); // g2-23: longe do limite, sem contador
    expect($("input[data-foto-os-camera-input]")!.getAttribute("capture")).toBe("environment");
    await clicar($("[data-foto-os-camera]"));
    await esperarAte(() => $("[data-camera-sequencia]")?.getAttribute("data-fase") === "pronta", "câmera pronta");
    expect($("[data-camera-galeria]")!.getAttribute("aria-label")).toBe("Escolher da galeria");
    const galeria = $<HTMLInputElement>("input[data-camera-galeria-input]")!;
    expect(galeria.multiple).toBe(true);
    expect(galeria.hasAttribute("capture")).toBe(false);

    const ontem = Date.parse("2026-11-11T13:20:00.000Z");
    await escolherArquivos(galeria, [arquivo("a.jpg", ontem), arquivo("b.jpg", ontem + 60_000)]);
    await esperarAte(() => texto($("[data-contador-camera]")) === "2 de 60", "2 da galeria");
    // As fotos ENTRAM NA HORA (fila, sem sinal) como "Geral da OS"; a classificação vem depois, uma vez para o lote
    await clicar($("[data-concluir-camera]"));
    await esperarAte(() => $$("[data-modal-foto-servico] [data-lote-foto]").length === 2, "lote de 2");
    expect($$("[data-foto-servico]")).toHaveLength(2);
    expect($$("[data-lote-foto][data-da-galeria]")).toHaveLength(2);
    expect($<HTMLSelectElement>("[data-modal-foto-servico] [data-referencia]")!.value).toBe("GERAL"); // já escolhido
    expect($<HTMLInputElement>("[data-modal-foto-servico] [data-legenda]")!.value).toBe("");
    expect(texto($("[data-modal-foto-servico]"))).toContain("Legenda (opcional)");
    // Nada do antigo: sem "Para adicionar…", sem "Adicionar à OS", sem botão desligado esperando campo
    expect(texto($("[data-modal]"))).not.toMatch(/Para adicionar|Adicionar à OS|Escolha…/);
    expect($$("[data-modal] button").filter((b) => (b as HTMLButtonElement).disabled)).toEqual([]);
    expect(texto($("[data-salvar-foto-servico]"))).toBe("Pronto");
    // Fechar sem mexer não perde nada: ficam como "Geral da OS", sem legenda, e nenhuma classificação vai para a fila
    await clicar($("[data-modal] button[aria-label=Fechar]"));
    expect($("[data-modal-foto-servico]")).toBeNull();
    expect($$("[data-foto-servico]")).toHaveLength(2);
    expect((await fila()).some((o) => o.tipo === "fotoOsClassificar")).toBe(false);

    const ops = (await fila()).filter((o) => o.tipo === "fotoOs") as any[];
    expect(ops.every((o) => o.estado === "pendente")).toBe(true); // sem sinal: ficam na fila e sobem depois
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

  it("sem câmera ao vivo, a câmera do rodapé usa a do sistema; arquivo antigo vira foto da galeria; o lote ganha equipamento e legenda", async () => {
    await abrir(null);
    await clicar($("[data-abas-os] [data-aba=fotos]"));
    // Sem câmera ao vivo, o toque na câmera do rodapé abre a câmera do sistema (o campo de arquivo com capture)
    const input = $<HTMLInputElement>("input[data-foto-os-camera-input]")!;
    const abriu = vi.fn();
    input.addEventListener("click", abriu);
    await clicar($("[data-barra-interna] [data-camera-gerais]"));
    expect(abriu).toHaveBeenCalledTimes(1);
    await escolherArquivos(input, [arquivo("agora.jpg"), arquivo("velha.jpg", Date.now() - 3 * 3_600_000)]);
    await esperarAte(() => $$("[data-modal-foto-servico] [data-lote-foto]").length === 2, "2 fotos");
    expect($$("[data-lote-foto][data-da-galeria]")).toHaveLength(1);
    // A opção do equipamento no seletor (nativo): nome e marca/modelo, sem a TAG nem o local (não corta a 390 px)
    expect($$("[data-modal-foto-servico] [data-referencia] option").map((o) => texto(o))).toEqual(["Geral da OS", "Split Sala 1 · Marca", "Split Sala 2 · Marca"]);
    await escolherNoSelect($("[data-modal-foto-servico] [data-referencia]"), "eqA");
    const legenda = $<HTMLInputElement>("[data-modal-foto-servico] [data-legenda]")!;
    const digitar = async (v: string) => {
      await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(legenda, v); legenda.dispatchEvent(new Event("input", { bubbles: true })); });
      await esperar();
    };
    // Legenda curta demais: "Pronto" continua ligado; tocar só avisa e não fecha
    await digitar("x");
    expect($<HTMLButtonElement>("[data-salvar-foto-servico]")!.disabled).toBe(false);
    await clicar($("[data-salvar-foto-servico]"));
    expect($("[data-legenda-curta]")).toBeTruthy();
    expect($("[data-modal-foto-servico]")).toBeTruthy();
    await digitar("Placa da condensadora");
    await clicar($("[data-salvar-foto-servico]"));
    expect($("[data-modal-foto-servico]")).toBeNull();
    // As fotos entraram como gerais e a classificação foi atrás, na mesma fila
    const f = await fila();
    const fotosOs = f.filter((o) => o.tipo === "fotoOs") as any[];
    expect(fotosOs.map((o) => [o.dados.equipamentoId, o.dados.legenda, o.dados.origem ?? null])).toEqual([[null, null, null], [null, null, "GALERIA"]]);
    const cls = f.filter((o) => o.tipo === "fotoOsClassificar") as any[];
    expect(cls.map((o) => o.dados)).toEqual([{ fotos: fotosOs.map((o) => ({ clientId: o.dados.clientId })), equipamentoId: "eqA", legenda: "Placa da condensadora" }]);
    expect(f.indexOf(cls[0])).toBeGreaterThan(f.indexOf(fotosOs[1]));
    // A tela já mostra o lote classificado (antes de subir)
    expect($$("[data-foto-servico] [data-referencia-foto]").map((e) => texto(e))).toEqual(["Split Sala 1", "Split Sala 1"]); // g2-14: o rótulo único do equipamento
    // O nome do equipamento quebra a linha em vez de cortar
    for (const e of $$("[data-foto-servico] [data-referencia-foto]")) {
      expect(e.className).not.toMatch(/truncate|line-clamp|text-ellipsis|overflow-hidden|whitespace-nowrap/);
      expect(e.className).toMatch(/\bbreak-words\b/);
    }
    expect(texto($("[data-foto-servico]"))).toContain("Placa da condensadora");
  });

  it("na aba Fotos, a câmera do rodapé (a única da tela) abre a sequência das gerais (12 de 60): várias fotos, 'Concluir' e só então a classificação", async () => {
    ligarAparelho();
    fotosServicoA = [
      { id: "an1", clientId: null, equipamentoId: null, legenda: null }, { id: "an2", clientId: null, equipamentoId: "eqA", legenda: "Placa" },
    ];
    geraisOutras = 10; // outra atividade da OS já mandou 10 gerais: o limite é por OS
    await abrir(null);
    // Fora da aba Fotos, a câmera do rodapé continua a câmera rápida do T1
    expect($("[data-barra-interna] [data-abrir-camera-rapida]")!.getAttribute("aria-label")).toBe("Câmera rápida");
    expect($("[data-barra-interna] [data-camera-gerais]")).toBeNull();
    await clicar($("[data-abas-os] [data-aba=fotos]"));
    expect($("[data-contador-gerais]")).toBeNull(); // g2-23: 49 vagas, longe do limite (a câmera conta "11 de 60")
    // P-20: dois botões de câmera na tela, a mesma câmera: o da barra fina (A18: saiu do rodapé), que aqui tira as fotos
    // gerais, e o "Tirar foto" da aba
    const cameras = $$("button").filter((b) => b.querySelector("svg.lucide-camera") || /câmera|tirar foto/i.test(`${b.getAttribute("aria-label") ?? ""} ${texto(b)}`));
    expect(cameras).toHaveLength(2);
    expect(cameras[0].hasAttribute("data-camera-gerais")).toBe(true);
    expect(cameras[0].closest("[data-barra-interna]")).toBeTruthy();
    expect(cameras[0].getAttribute("aria-label")).toBe("Fotos gerais da OS");
    expect(cameras[1].hasAttribute("data-foto-os-camera")).toBe(true);
    expect(cameras[1].closest("[data-botoes-foto-os]")).toBeTruthy();
    expect(texto(cameras[1])).toBe("Tirar foto");
    await clicar(cameras[0]);
    await esperarAte(() => $("[data-camera-sequencia]")?.getAttribute("data-fase") === "pronta", "câmera pronta");
    expect(texto($("[data-contador-camera]"))).toBe("11 de 60");
    for (let i = 0; i < 3; i++) {
      await clicar($("[data-disparar]"));
      await esperarAte(() => !$<HTMLButtonElement>("[data-disparar]")!.disabled, "foto guardada");
    }
    expect(texto($("[data-contador-camera]"))).toBe("14 de 60");
    expect($("[data-camera-sequencia]")).toBeTruthy(); // a câmera continua aberta: sem voltar à tela a cada foto
    expect($("[data-modal-foto-servico]")).toBeNull(); // a classificação só depois do Concluir
    // Cada foto já está na fila (reduzida no aparelho) e na tela, como "Geral da OS"
    const fotosOs = (await fila()).filter((o) => o.tipo === "fotoOs") as any[];
    expect(fotosOs.map((o) => [o.dados.equipamentoId, o.dados.legenda, o.dados.dataUrl])).toEqual(Array(3).fill([null, null, "data:image/jpeg;base64,/9j/FOTO"]));
    await clicar($("[data-concluir-camera]"));
    expect($("[data-camera-sequencia]")).toBeNull();
    expect($$("[data-modal-foto-servico] [data-lote-foto]")).toHaveLength(3);
    expect($<HTMLSelectElement>("[data-referencia]")!.value).toBe("GERAL");
    // "Pronto" sem mexer: nada a classificar, as fotos ficam gerais
    await clicar($("[data-salvar-foto-servico]"));
    expect($("[data-modal-foto-servico]")).toBeNull();
    expect((await fila()).some((o) => o.tipo === "fotoOsClassificar")).toBe(false);
    expect($$("[data-foto-servico]")).toHaveLength(5);
    expect($("[data-contador-gerais]")).toBeNull(); // g2-23
  });

  it("no limite de fotos gerais (da empresa): a galeria só pega o que cabe; depois a câmera do rodapé e a galeria param, com o aviso", async () => {
    ligarAparelho();
    fotosServicoA = [{ id: "an1", clientId: null, equipamentoId: null, legenda: null }];
    geraisOutras = 1;
    await abrir(null, { ...CONFIG_APP_PADRAO, fotosGeraisLimite: 4 });
    await clicar($("[data-abas-os] [data-aba=fotos]"));
    expect(texto($("[data-contador-gerais]"))).toBe("Restam 2 fotos"); // g2-23: perto do limite
    // A galeria com 3 fotos e 2 vagas (P-20: pelo seletor do aparelho, o do "Tirar foto" sem câmera ao vivo): entram
    // 2, a outra fica de fora com o aviso
    await escolherArquivos($("[data-foto-os-escolher-input]"), [arquivo("a.jpg", Date.now() - 86_400_000), arquivo("b.jpg", Date.now() - 86_400_000), arquivo("c.jpg", Date.now() - 86_400_000)]);
    await esperarAte(() => $$("[data-modal-foto-servico] [data-lote-foto]").length === 2, "2 da galeria");
    expect(texto($("[data-erro-foto]"))).toBe("Limite de 4 fotos gerais desta OS: 1 foto ficou de fora.");
    await clicar($("[data-modal] button[aria-label=Fechar]"));
    expect((await fila()).filter((o) => o.tipo === "fotoOs")).toHaveLength(2);
    // No limite: o aviso no lugar do contador e os botões param
    expect(texto($("[data-limite-gerais]"))).toBe("Limite de 4 fotos gerais desta OS");
    const camera = $<HTMLButtonElement>("[data-barra-interna] [data-camera-gerais]")!;
    expect(camera.disabled).toBe(true);
    expect(camera.getAttribute("aria-label")).toBe("Limite de 4 fotos gerais desta OS");
    expect($<HTMLButtonElement>("[data-foto-os-camera]")!.disabled).toBe(true);
    await clicar(camera);
    expect($("[data-camera-sequencia]")).toBeNull();
    // Nas outras abas, a câmera rápida do rodapé continua ligada (fotos do equipamento não contam no limite)
    await clicar($("[data-abas-os] [data-aba=equipamentos]"));
    expect($<HTMLButtonElement>("[data-barra-interna] [data-abrir-camera-rapida]")!.disabled).toBe(false);
    expect($("[data-barra-interna] [data-camera-gerais]")).toBeNull();
  });

  it("a câmera em sequência chega no limite: o disparo para e o aviso aparece; o que foi tirado fica", async () => {
    ligarAparelho();
    geraisOutras = 2;
    await abrir(null, { ...CONFIG_APP_PADRAO, fotosGeraisLimite: 3 });
    await clicar($("[data-abas-os] [data-aba=fotos]"));
    await clicar($("[data-barra-interna] [data-camera-gerais]"));
    await esperarAte(() => $("[data-camera-sequencia]")?.getAttribute("data-fase") === "pronta", "câmera pronta");
    expect(texto($("[data-contador-camera]"))).toBe("2 de 3");
    expect($("[data-limite-camera]")).toBeNull();
    await clicar($("[data-disparar]"));
    await esperarAte(() => texto($("[data-contador-camera]")) === "3 de 3", "3 de 3");
    expect($<HTMLButtonElement>("[data-disparar]")!.disabled).toBe(true);
    // O aviso numa faixa própria acima dos controles (não espremido ao lado do disparo)
    const aviso = $("[data-limite-camera]")!;
    expect(texto(aviso)).toBe("Limite de 3 fotos gerais desta OS");
    expect(aviso.parentElement!.hasAttribute("data-camera-sequencia")).toBe(true);
    expect(aviso.parentElement!.contains($("[data-disparar]"))).toBe(true);
    expect(aviso.contains($("[data-disparar]"))).toBe(false);
    expect(aviso.nextElementSibling!.contains($("[data-disparar]"))).toBe(true);
    expect(aviso.className).toMatch(/\btext-center\b/);
    expect(aviso.className).not.toMatch(/truncate|line-clamp/);
    await clicar($("[data-disparar]"));
    expect((await fila()).filter((o) => o.tipo === "fotoOs")).toHaveLength(1);
    await clicar($("[data-concluir-camera]"));
    expect($$("[data-modal-foto-servico] [data-lote-foto]")).toHaveLength(1);
  });

  it("P-06: empresa com 'Foto somente pela câmera': as fotos gerais seguem com a galeria; a da galeria fica em Geral da OS", async () => {
    await abrir(null, { ...CONFIG_APP_PADRAO, fotoSomenteCamera: true });
    await clicar($("[data-abas-os] [data-aba=fotos]"));
    expect($$("[data-botoes-foto-os] button").map((b) => texto(b))).toEqual(["Tirar foto"]);
    expect($("[data-barra-interna] [data-camera-gerais]")).toBeTruthy();
    const ontem = Date.now() - 86_400_000;
    // P-20: sem câmera ao vivo, o "Tirar foto" abre o seletor do aparelho (câmera ou galeria)
    await escolherArquivos($("input[data-foto-os-escolher-input]"), [arquivo("a.jpg", ontem)]);
    await esperarAte(() => $$("[data-modal-foto-servico] [data-lote-foto]").length === 1, "1 da galeria");
    expect($("[data-fotos-servico] [data-erro-foto]")).toBeNull();
    // Da galeria, com a chave ligada: só "Geral da OS" (a foto do equipamento é só pela câmera)
    expect($$("[data-modal-foto-servico] [data-referencia] option").map((o) => texto(o))).toEqual(["Geral da OS"]);
    expect(texto($("[data-galeria-so-geral]"))).toBe("Foto da galeria fica em Geral da OS.");
    await clicar($("[data-modal] button[aria-label=Fechar]"));
    // O arquivo antigo que a câmera do sistema devolver entra também, como da galeria
    await escolherArquivos($("input[data-foto-os-camera-input]"), [arquivo("velha.jpg", Date.now() - 3 * 3_600_000)]);
    await esperarAte(() => $$("[data-modal-foto-servico] [data-lote-foto]").length === 1, "a velha no lote");
    expect($("[data-fotos-servico] [data-erro-foto]")).toBeNull();
    expect((await fila()).filter((o) => o.tipo === "fotoOs").map((o: any) => [o.dados.equipamentoId, o.dados.origem])).toEqual([[null, "GALERIA"], [null, "GALERIA"]]);
    // Foto tirada agora (câmera): o equipamento continua no seletor
    await clicar($("[data-modal] button[aria-label=Fechar]"));
    await escolherArquivos($("input[data-foto-os-camera-input]"), [arquivo("agora.jpg")]);
    await esperarAte(() => $$("[data-modal-foto-servico] [data-lote-foto]").length === 1, "a de agora no lote");
    expect($$("[data-modal-foto-servico] [data-referencia] option").map((o) => texto(o))).toEqual(["Geral da OS", "Split Sala 1 · Marca", "Split Sala 2 · Marca"]);
    expect($("[data-galeria-so-geral]")).toBeNull();
  });

  it("P-06: com a chave desligada (padrão), a foto da galeria pode ir para o equipamento", async () => {
    await abrir(null);
    await clicar($("[data-abas-os] [data-aba=fotos]"));
    await escolherArquivos($("input[data-foto-os-escolher-input]"), [arquivo("a.jpg", Date.now() - 86_400_000)]);
    await esperarAte(() => $$("[data-modal-foto-servico] [data-lote-foto]").length === 1, "1 da galeria");
    expect($$("[data-modal-foto-servico] [data-referencia] option").map((o) => texto(o))).toEqual(["Geral da OS", "Split Sala 1 · Marca", "Split Sala 2 · Marca"]);
    expect($("[data-galeria-so-geral]")).toBeNull();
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
    expect($("[data-concluir-equipamento]")!.textContent).toMatch(/^Próximo/);
    expect($("[data-aviso-fotos]")).toBeNull();
  });
});
