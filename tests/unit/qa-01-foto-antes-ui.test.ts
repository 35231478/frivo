// @vitest-environment happy-dom
/**
 * QA-01 (docs/varredura/qa.md, Alto) — "Iniciar limpeza" aceitava 0 foto de antes, a câmera passava a só tirar Depois, o
 * equipamento mostrava "20 de 20" com a barra cheia e o Concluir travava sem saída visível. Agora, com o banco do aparelho
 * e o motor reais (sem sinal), no tipo de OS que pede foto de antes:
 *  - faltando a foto de antes, o passo é "Tirar foto de antes" (abre a câmera em Antes), no lugar de "Iniciar limpeza";
 *  - a câmera do rodapé fica em Antes enquanto faltar a foto de antes, também com a limpeza já iniciada e de volta ao
 *    equipamento que só tem foto de depois;
 *  - o progresso conta as fotos pedidas: o checklist completo sem foto de antes não fica com a barra cheia e verde;
 *  - sem mínimo de foto no tipo, tudo como antes (A1).
 * O contador da OS e o chip ("Sem foto de antes", "N atendidos com pendência", g2-01/g2-02) estão em
 * tests/unit/app-fotos-minimas-ui.test.ts.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { botaoDoPasso, momentoDaCamera } from "@/lib/tecnico/camera-antes-depois";
import { progressoComFotos } from "@/lib/tecnico/contagem-equipamento";
import type { FotosMinimas } from "@/lib/tecnico/fotos-minimas";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/imagem-cliente", async () => {
  const { vi: v } = await import("vitest");
  return {
    FOTO_GALERIA: { ladoMax: 1280, qualidade: 0.8 },
    reduzirImagem: v.fn(async (f: Blob) => ({ imagem: { dataUrl: "data:image/jpeg;base64,/9j/FOTO", largura: 10, altura: 10, bytes: f.size }, qualidade: {} })),
    aplicarMarcaDagua: async (d: string) => d,
    dataUrlParaArquivo: (_d: string, nome: string) => new File([new Uint8Array([1])], nome, { type: "image/jpeg" }),
  };
});

const MEIO_DIA = Date.parse("2026-11-12T15:00:00.000Z");
const HOJE = "2026-11-12";
const ok = (id: string, texto: string, ordem: number) => ({ id, texto, tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null });
const ITENS = [ok("i1", "Limpeza dos filtros", 1), ok("i2", "Dreno e bandeja", 2)];
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const equip = (id: string, titulo: string) => ({ id, titulo, descricao: "Split", fabricante: "Marca", tag: null, numeroSerie: null, local: "Sala", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" }, garantiaAte: null });
const fotoDepois = { id: "fD", clientId: null, itemId: null, momento: "DEPOIS", legenda: null, podeMexer: true };

let minimas: FotosMinimas | null = { antes: 1, depois: 1 };
let fotosEqA: unknown[] = [];
let limpezaEqA: string | null = null;
let checklistFeito = false;
const retrato = (): RetratoAtividade => {
  const tipoOs = { id: "tLq", nome: "Limpeza química", cor: "#0ea5e9", etapasEquipamento: "ANTES_DEPOIS", abaMateriais: true, checklistGeral: true, ...(minimas && { fotosMinimas: minimas }) };
  const respostas = checklistFeito ? { i1: { status: "OK", observacao: null, valor: null }, i2: { status: "OK", observacao: null, valor: null } } : {};
  return {
    cartao: {
      atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Limpeza química", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
      duracaoMin: 60, cliente: "Cliente Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Limpeza", equipamentos: 1, atendidos: 0, adicionais: 0, avisos: {},
    },
    execucao: {
      atividade: { id: "aA", titulo: "Limpeza química", status: "EM_ANDAMENTO", tipoOs }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: false, adicionais: [], avisos: {}, materiais: [], comentarios: [],
      equipamentos: [
        { vinculoId: "v-eqA", feito: checklistFeito, observacao: null, equipamento: equip("eqA", "Split Sala 1"), itens: ITENS, respostas, fotos: fotosEqA, formulario: null, faltas: vazio,
          completo: checklistFeito, ...(limpezaEqA && { limpezaIniciadaEm: limpezaEqA }) },
      ],
      conclusao: { ok: false, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null, dispensa: null },
    },
    equipamentosUnidade: [{ ...equip("eqA", "Split Sala 1"), tipoEquipamentoId: "te1", qr: null }],
    checklistsPorTipo: { te1: ITENS }, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
  } as unknown as RetratoAtividade;
};
const fetchApp = vi.fn(async () => { throw new TypeError("Failed to fetch"); });

let root: Root | null = null; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear();
  minimas = { antes: 1, depois: 1 }; fotosEqA = []; limpezaEqA = null; checklistFeito = false;
  vi.stubGlobal("fetch", fetchApp);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
  (Element.prototype as any).scrollIntoView = function () {};
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchApp as unknown as typeof fetch, online: () => false, agora: () => Date.now() });
  vi.spyOn(await import("@/components/ui/avisos"), "toast").mockImplementation(() => {});
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  caixa?.remove(); document.body.innerHTML = ""; root = null;
  banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks();
});

const esperar = async (k = 8) => { for (let i = 0; i < k; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") { for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function foto(input: Element | null) {
  expect(input).not.toBeNull();
  await act(async () => {
    Object.defineProperty(input, "files", { configurable: true, value: [new File([new Uint8Array([1, 2, 3])], "foto.jpg", { type: "image/jpeg" })] });
    input!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await esperar();
}
const fotosNaFila = async () => (await banco.fila()).filter((o: any) => o.tipo === "foto").map((o: any) => o.dados.momento);
const camera = () => $("[data-camera-equipamento]")?.getAttribute("data-camera-equipamento");

async function abrir() {
  await banco.guardarRetrato(retrato(), Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e, fim: v.fim }) : null; }
  window.history.replaceState(null, "", "/tecnico?ver=os&a=aA&e=eqA");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true }, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(Vistas) })); });
  await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") === "equipamento", "equipamento aberto");
  await esperar();
}

describe("QA-01: as regras", () => {
  const NADA = { antes: 0, depois: 0 };
  it("faltando a foto de antes que o tipo pede, a câmera fica em Antes em qualquer passo; sem mínimo, como no A1", () => {
    expect(momentoDaCamera({ limpezaIniciada: true, aoAbrir: NADA, antesAgora: 0, antesMinimo: 1 })).toBe("ANTES");
    expect(momentoDaCamera({ limpezaIniciada: false, aoAbrir: { antes: 0, depois: 2 }, antesAgora: 0, antesMinimo: 1 })).toBe("ANTES");
    expect(momentoDaCamera({ limpezaIniciada: true, aoAbrir: NADA, antesAgora: 1, antesMinimo: 1 })).toBe("DEPOIS");
    expect(momentoDaCamera({ limpezaIniciada: false, aoAbrir: { antes: 1, depois: 0 }, antesAgora: 1, antesMinimo: 2 })).toBe("ANTES");
    expect(momentoDaCamera({ limpezaIniciada: true, aoAbrir: NADA, antesAgora: 0, antesMinimo: 0 })).toBe("DEPOIS");
    expect(momentoDaCamera({ limpezaIniciada: true, aoAbrir: NADA })).toBe("DEPOIS");
  });
  it("o botão do passo: 'Tirar foto de antes' enquanto falta; 'Iniciar limpeza' na primeira passagem com o antes feito; nada depois", () => {
    expect(botaoDoPasso({ limpezaIniciada: false, aoAbrir: NADA, antesAgora: 0, antesMinimo: 1 })).toBe("foto-antes");
    expect(botaoDoPasso({ limpezaIniciada: true, aoAbrir: NADA, antesAgora: 0, antesMinimo: 1 })).toBe("foto-antes");
    expect(botaoDoPasso({ limpezaIniciada: false, aoAbrir: NADA, antesAgora: 1, antesMinimo: 1 })).toBe("iniciar-limpeza");
    expect(botaoDoPasso({ limpezaIniciada: false, aoAbrir: NADA, antesAgora: 0, antesMinimo: 0 })).toBe("iniciar-limpeza");
    expect(botaoDoPasso({ limpezaIniciada: true, aoAbrir: NADA, antesAgora: 1, antesMinimo: 1 })).toBeNull();
    expect(botaoDoPasso({ limpezaIniciada: false, aoAbrir: { antes: 1, depois: 0 }, antesAgora: 1, antesMinimo: 1 })).toBeNull();
  });
  it("o progresso conta cada lado pedido; só fica pronto com o checklist completo e as fotos", () => {
    const c = { total: 20, prontos: 20 };
    const r = { antes: 1, depois: 1 };
    const antes = { itemId: null, momento: "ANTES" }, depois = { itemId: null, momento: "DEPOIS" };
    expect(progressoComFotos(c, { completo: true, fotos: [depois] }, r)).toEqual({ total: 22, prontos: 21, pronto: false });
    expect(progressoComFotos(c, { completo: true, fotos: [antes, depois] }, r)).toEqual({ total: 22, prontos: 22, pronto: true });
    expect(progressoComFotos({ total: 20, prontos: 18 }, { completo: false, fotos: [antes, depois] }, r)).toEqual({ total: 22, prontos: 20, pronto: false });
    expect(progressoComFotos(c, { completo: true, fotos: [] }, { antes: 1, depois: 0 })).toEqual({ total: 21, prontos: 20, pronto: false });
    expect(progressoComFotos(c, { completo: true, fotos: [] }, null)).toEqual({ total: 20, prontos: 20, pronto: true });
  });
});

describe("QA-01: na tela do equipamento", () => {
  it("sem foto de antes, o passo é 'Tirar foto de antes' (não 'Iniciar limpeza'); a foto vai para Antes e aí aparece 'Iniciar limpeza'", async () => {
    await abrir();
    expect($("[data-iniciar-limpeza]")).toBeNull();
    expect(texto($("[data-tirar-foto-antes]"))).toBe("Tirar foto de antes");
    expect(camera()).toBe("ANTES");
    await foto($("[data-tirar-foto-antes] input[data-foto-input]"));
    expect(await fotosNaFila()).toEqual(["ANTES"]);
    await esperarAte(() => !!$("[data-iniciar-limpeza]"), "o Iniciar limpeza depois da foto de antes");
    expect($("[data-tirar-foto-antes]")).toBeNull();
    await clicar($("[data-iniciar-limpeza]"));
    await esperarAte(() => camera() === "DEPOIS", "câmera em Depois depois da limpeza");
  });

  it("limpeza já iniciada sem foto de antes (outro aparelho, ou antes desta versão): a câmera oferece Antes e o passo continua visível", async () => {
    limpezaEqA = "2026-11-12T14:20:00.000Z";
    fotosEqA = [fotoDepois];
    await abrir();
    expect(camera()).toBe("ANTES");
    await clicar($("[data-etapa='antesDepois']"));
    expect(texto($("[data-tirar-foto-antes]"))).toBe("Tirar foto de antes");
    await foto($("[data-camera-equipamento] input[data-foto-input]"));
    expect(await fotosNaFila()).toEqual(["ANTES"]);
    // com a foto de antes, a câmera volta para Depois
    await esperarAte(() => camera() === "DEPOIS", "câmera em Depois com o antes feito");
    expect($("[data-tirar-foto-antes]")).toBeNull();
  });

  it("checklist completo sem foto de antes: a barra não fica cheia nem verde, e o progresso conta as fotos (3 de 4)", async () => {
    checklistFeito = true;
    fotosEqA = [fotoDepois];
    await abrir();
    expect(texto($("[data-progresso]"))).toBe("3 de 4");
    expect($("[data-barra-progresso]")).toBeNull();
    await foto($("[data-camera-equipamento] input[data-foto-input]"));
    await esperarAte(() => texto($("[data-progresso]")) === "4 de 4", "4 de 4 com a foto de antes");
    expect($("[data-barra-progresso]")!.getAttribute("data-barra-progresso")).toBe("pronto");
  });

  it("tipo sem mínimo de fotos: como no A1 (Iniciar limpeza sem foto, a câmera vai para Depois, o progresso só com os itens)", async () => {
    minimas = { antes: 0, depois: 0 };
    checklistFeito = true;
    await abrir();
    expect(texto($("[data-progresso]"))).toBe("2 de 2");
    await clicar($("[data-etapa='antesDepois']"));
    expect(texto($("[data-iniciar-limpeza]"))).toBe("Iniciar limpeza");
    expect($("[data-tirar-foto-antes]")).toBeNull();
    await clicar($("[data-iniciar-limpeza]"));
    await esperarAte(() => camera() === "DEPOIS", "câmera em Depois");
  });
});
