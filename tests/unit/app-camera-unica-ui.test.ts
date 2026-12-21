// @vitest-environment happy-dom
/**
 * App de campo, item 3 (Edione, 19/12, prints app-03 e app-05): CÂMERA, UM JEITO SÓ, VÁRIAS FOTOS, ZOOM. Antes havia
 * dois jeitos: "Tirar foto de antes", no meio da tela, tirava uma e voltava (a câmera morava dentro do botão, que some
 * depois da primeira foto); o botão pequeno da câmera embaixo tirava várias. Agora, com o banco do aparelho e o motor
 * reais (sem sinal):
 *  - os dois abrem a MESMA câmera (a tela guarda a câmera), que tira várias seguidas sem sair;
 *  - contador, miniaturas (tocar e "Apagar" tira a foto da fila) e "Pronto (N)" no lugar de "Concluir";
 *  - zoom por pinça com atalhos 1x e 2x (o do aparelho quando ele tem; senão digital, com a foto recortada), lanterna
 *    onde o aparelho deixa, troca de câmera e "Usar câmera do celular" (input com capture).
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { atalhoAtivo, atalhosDeZoom, faixaDeZoom, limitarZoom, recorteDoZoom, ROTULO_PRONTO, textoZoom, zoomDaPinca, ZOOM_DIGITAL_MAX } from "@/lib/tecnico/zoom-camera";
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


/* ───────── o "aparelho": câmera ao vivo e canvas ───────── */
let getUserMedia: ReturnType<typeof vi.fn>;
let capacidades: Record<string, unknown> | undefined;
let restricoes: unknown[] = [];
let cameras = 1;
let desenhos: number[][] = [];
function ligarAparelho() {
  Object.defineProperty(window.navigator, "mediaDevices", { configurable: true, value: {
    getUserMedia: (...a: unknown[]) => getUserMedia(...a),
    enumerateDevices: async () => Array.from({ length: cameras }, (_, k) => ({ kind: "videoinput", deviceId: `c${k}` })),
  } });
  Object.defineProperty(HTMLMediaElement.prototype, "play", { configurable: true, value: async () => undefined });
  Object.defineProperty(HTMLMediaElement.prototype, "srcObject", { configurable: true, writable: true, value: null });
  Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { configurable: true, get: () => 1080 });
  Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", { configurable: true, get: () => 1920 });
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: () => ({ drawImage: (...a: unknown[]) => { desenhos.push(a.slice(1).map(Number)); } }) });
  Object.defineProperty(HTMLCanvasElement.prototype, "toBlob", { configurable: true, value(cb: (b: Blob) => void) { cb(new Blob([new Uint8Array([9])], { type: "image/jpeg" })); } });
}

let root: Root | null = null; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear();
  minimas = { antes: 1, depois: 1 }; fotosEqA = []; limpezaEqA = null; checklistFeito = false;
  capacidades = undefined; restricoes = []; cameras = 1; desenhos = [];
  ligarAparelho();
  getUserMedia = vi.fn(async () => {
    const trilha = { stop: vi.fn(), getCapabilities: () => capacidades, applyConstraints: vi.fn(async (c: unknown) => { restricoes.push(c); }) };
    return { getTracks: () => [trilha], getVideoTracks: () => [trilha] };
  });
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
const botaoTexto = (rotulo: string) => [...document.body.querySelectorAll("button")].find((b) => texto(b) === rotulo) ?? null;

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

const cam = () => $("[data-camera-sequencia]");
async function cameraPronta() { await esperarAte(() => cam()?.getAttribute("data-fase") === "pronta", "câmera ao vivo aberta"); }
async function disparar() { await clicar($("[data-disparar]")); await esperar(); }
const fila = async () => (await banco.fila()).map((o: any) => o);

describe("item 3: as regras do zoom", () => {
  it("a faixa: a do aparelho quando ele tem (até 10x); senão, a digital até 4x", () => {
    expect(faixaDeZoom({ min: 1, max: 8 })).toEqual({ min: 1, max: 8, aparelho: true });
    expect(faixaDeZoom({ min: 0.5, max: 30 })).toEqual({ min: 1, max: 10, aparelho: true });
    expect(faixaDeZoom({ min: 1, max: 1 })).toEqual({ min: 1, max: ZOOM_DIGITAL_MAX, aparelho: false });
    expect(faixaDeZoom(undefined)).toEqual({ min: 1, max: 4, aparelho: false });
  });
  it("a pinça multiplica o zoom do começo do gesto, dentro da faixa; os atalhos são 1x e 2x", () => {
    const f = { min: 1, max: 4 };
    expect(zoomDaPinca(1, 100, 200, f)).toBe(2);
    expect(zoomDaPinca(2, 100, 50, f)).toBe(1);
    expect(zoomDaPinca(3, 100, 300, f)).toBe(4);
    expect(zoomDaPinca(1, 0, 300, f)).toBe(1);
    expect(limitarZoom(NaN, f)).toBe(1);
    expect(atalhosDeZoom(f)).toEqual([1, 2]);
    expect(atalhosDeZoom({ min: 1, max: 1.5 })).toEqual([1]);
    expect([textoZoom(1), textoZoom(2), textoZoom(1.55)]).toEqual(["1x", "2x", "1,6x"]);
    expect(atalhoAtivo(2.02, 2)).toBe(true);
    expect(atalhoAtivo(1.5, 2)).toBe(false);
  });
  it("o zoom digital recorta o centro do quadro; 'Pronto (N)'", () => {
    expect(recorteDoZoom(1080, 1920, 2)).toEqual({ sx: 270, sy: 480, sw: 540, sh: 960 });
    expect(recorteDoZoom(1080, 1920, 1)).toEqual({ sx: 0, sy: 0, sw: 1080, sh: 1920 });
    expect(ROTULO_PRONTO(3)).toBe("Pronto (3)");
  });
});

describe("item 3: uma câmera só no equipamento, várias fotos sem sair", () => {
  it("'Tirar foto de antes' abre a câmera e ela FICA aberta depois da primeira foto (o botão vira 'Iniciar limpeza' por trás)", async () => {
    await abrir();
    expect(texto($("[data-tirar-foto-antes]"))).toBe("Tirar foto de antes");
    await clicar($("[data-tirar-foto-antes] button"));
    await cameraPronta();
    expect(texto($("[data-rotulo-passo]"))).toBe("Foto antes");
    expect(texto($("[data-fotos-passo]"))).toBe("0 fotos");
    await disparar();
    // Por trás, o passo já mudou (a foto de antes existe); a câmera continua
    await esperarAte(() => !$("[data-tirar-foto-antes]"), "o passo mudou");
    expect(cam()).toBeTruthy();
    await disparar();
    await disparar();
    expect(texto($("[data-fotos-passo]"))).toBe("3 fotos");
    expect(document.querySelectorAll("[data-miniatura-camera]")).toHaveLength(3);
    expect(texto($("[data-concluir-camera]"))).toBe("Pronto (3)");
    expect(await fotosNaFila()).toEqual(["ANTES", "ANTES", "ANTES"]);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    await clicar($("[data-concluir-camera]"));
    await esperarAte(() => !cam(), "câmera fechou");
  });

  it("a câmera do rodapé abre a mesma câmera (o mesmo grupo, as mesmas regras)", async () => {
    await abrir();
    await clicar($("[data-camera-equipamento] button"));
    await cameraPronta();
    expect(texto($("[data-rotulo-passo]"))).toBe("Foto antes");
    await disparar();
    await disparar();
    expect(texto($("[data-concluir-camera]"))).toBe("Pronto (2)");
    expect(document.querySelectorAll("[data-camera-sequencia]")).toHaveLength(1);
  });

  it("tocar na miniatura e em 'Apagar' tira a foto da fila; o contador e o 'Pronto' descontam; 'Manter' não apaga", async () => {
    await abrir();
    await clicar($("[data-tirar-foto-antes] button"));
    await cameraPronta();
    await disparar();
    await disparar();
    const [primeira, segunda] = [...document.querySelectorAll("[data-miniatura-camera]")];
    await clicar(segunda);
    expect($("[data-apagar-confirmacao]")).toBeTruthy();
    await clicar(botaoTexto("Manter"));
    expect($("[data-apagar-confirmacao]")).toBeNull();
    await clicar(primeira);
    await clicar($("[data-apagar-foto]"));
    await esperarAte(() => document.querySelectorAll("[data-miniatura-camera]").length === 1, "apagou");
    expect(texto($("[data-fotos-passo]"))).toBe("1 foto");
    expect(texto($("[data-concluir-camera]"))).toBe("Pronto (1)");
    const ops = await fila();
    const fotos = ops.filter((o) => o.tipo === "foto");
    const remover = ops.filter((o) => o.tipo === "fotoRemover");
    expect(remover).toHaveLength(1);
    expect(remover[0].dados).toEqual({ clientId: fotos[0].dados.clientId });
  });

  it("sem zoom no aparelho (iPhone no navegador): zoom digital — 2x amplia a prévia e a foto sai com o centro recortado", async () => {
    await abrir();
    await clicar($("[data-tirar-foto-antes] button"));
    await cameraPronta();
    expect([...document.querySelectorAll("[data-zoom-atalho]")].map((b) => texto(b))).toEqual(["1x", "2x"]);
    expect($("[data-camera-lanterna]")).toBeNull(); // o aparelho não oferece
    expect($("[data-camera-trocar]")).toBeNull(); // uma câmera só
    expect(texto($("[data-camera-nativa]"))).toBe("Usar câmera do celular");
    await clicar($('[data-zoom-atalho="2"]'));
    expect($('[data-zoom-atalho="2"]')!.getAttribute("aria-pressed")).toBe("true");
    expect(($("video") as HTMLVideoElement).style.transform).toBe("scale(2)");
    desenhos = [];
    await disparar();
    // O último desenho é o recorte do centro (metade da largura e da altura)
    expect(desenhos.at(-1)).toEqual([270, 480, 540, 960, 0, 0, 540, 960]);
    expect(restricoes).toEqual([]);
  });

  it("com zoom e lanterna no aparelho (Android): a pinça e o 2x pedem o zoom à câmera; a lanterna liga; com duas câmeras, troca", async () => {
    capacidades = { zoom: { min: 1, max: 8 }, torch: true };
    cameras = 2;
    await abrir();
    await clicar($("[data-tirar-foto-antes] button"));
    await cameraPronta();
    await esperarAte(() => !!$("[data-camera-trocar]"), "troca de câmera");
    await clicar($('[data-zoom-atalho="2"]'));
    expect(restricoes).toContainEqual({ advanced: [{ zoom: 2 }] });
    expect(($("video") as HTMLVideoElement).style.transform).toBe(""); // sem zoom digital
    // Pinça: os dedos abrem de 100 para 150 px a partir de 2x → 3x
    const area = $("[data-camera-area]")!;
    const toque = (tipo: string, d: number) => {
      const ev = new Event(tipo, { bubbles: true }) as any;
      ev.touches = [{ clientX: 0, clientY: 0 }, { clientX: d, clientY: 0 }];
      return ev;
    };
    await act(async () => { area.dispatchEvent(toque("touchstart", 100)); area.dispatchEvent(toque("touchmove", 150)); });
    await esperar();
    expect(restricoes).toContainEqual({ advanced: [{ zoom: 3 }] });
    expect(texto($("[data-zoom-atual]"))).toBe("3x");
    await clicar($("[data-camera-lanterna]") ?? $('[aria-label="Ligar a lanterna"]'));
    expect(restricoes).toContainEqual({ advanced: [{ torch: true }] });
    await clicar($("[data-camera-trocar]"));
    await esperarAte(() => getUserMedia.mock.calls.length === 2, "reabriu");
    expect((getUserMedia.mock.calls[1][0] as any).video.facingMode).toEqual({ ideal: "user" });
  });

  it("'Usar câmera do celular': a câmera nativa (capture) — a foto entra na mesma sequência e a câmera do app reabre", async () => {
    await abrir();
    await clicar($("[data-tirar-foto-antes] button"));
    await cameraPronta();
    const input = $<HTMLInputElement>("[data-camera-nativa-input]")!;
    expect(input.getAttribute("capture")).toBe("environment");
    let clicou = false;
    input.click = () => { clicou = true; };
    await clicar($("[data-camera-nativa]"));
    expect(clicou).toBe(true);
    await foto(input);
    await esperarAte(() => cam()?.getAttribute("data-fase") === "pronta" && getUserMedia.mock.calls.length === 2, "reabriu");
    expect(await fotosNaFila()).toEqual(["ANTES"]);
    expect(texto($("[data-concluir-camera]"))).toBe("Pronto (1)");
  });
});
