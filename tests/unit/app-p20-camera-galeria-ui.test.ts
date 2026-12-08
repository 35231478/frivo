// @vitest-environment happy-dom
/**
 * P-20 (g2-21), com o ajuste do Edione (08/12): na aba Fotos da OS, UM botão ("Tirar foto") que abre a câmera do app; a
 * galeria aparece DENTRO da câmera (o atalho ao lado do disparo), onde a galeria é permitida (`podeGaleria`, P-06):
 * fotos gerais da OS, cupom da despesa e anexo do chat. Nas fotos de serviço do equipamento com "Foto somente pela
 * câmera", a câmera abre sem o atalho. Na tela, com o banco do aparelho e o motor reais (sem sinal).
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { join } from "node:path";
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
const ONTEM = Date.parse("2026-11-11T13:20:00.000Z");
const LIGADA = { ...CONFIG_APP_PADRAO, fotoSomenteCamera: true };
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const equip = (id: string, titulo: string) => ({ id, titulo, descricao: "Split", fabricante: "Marca", tag: null, numeroSerie: null, local: "Sala", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" }, garantiaAte: null });
const retrato = (): RetratoAtividade => ({
  cartao: {
    atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Serviço", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
    duracaoMin: 60, cliente: "Cliente Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Serviço", equipamentos: 1, atendidos: 0, adicionais: 0, avisos: {},
  },
  execucao: {
    atividade: { id: "aA", titulo: "Serviço", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
    bloqueada: false, adicionais: [], avisos: {}, materiais: [], comentarios: [], fotosServico: [], fotosGeraisOutras: 0,
    equipamentos: [
      { vinculoId: "v-eqA", feito: false, observacao: null, equipamento: equip("eqA", "Split Sala 1"), itens: [], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false },
    ],
    conclusao: { ok: false, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null, dispensa: null },
  },
  equipamentosUnidade: [{ ...equip("eqA", "Split Sala 1"), tipoEquipamentoId: "te1", qr: null }],
  checklistsPorTipo: { te1: [] }, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
} as unknown as RetratoAtividade);
const fetchApp = vi.fn(async () => { throw new TypeError("Failed to fetch"); });

let root: Root | null = null; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear();
  vi.stubGlobal("fetch", fetchApp);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
  (Element.prototype as any).scrollIntoView = function () {};
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchApp as unknown as typeof fetch, online: () => false, agora: () => Date.now() });
  const avisos = await import("@/components/ui/avisos");
  vi.spyOn(avisos, "toast").mockImplementation(() => {});
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  caixa?.remove(); document.body.innerHTML = ""; root = null;
  banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks();
  desligarAparelho();
});

/* ───────── a câmera ao vivo do aparelho (o navegador de teste não tem câmera) ───────── */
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
const arquivo = (nome: string, lastModified = Date.now()) => new File([new Uint8Array([1, 2, 3])], nome, { type: "image/jpeg", lastModified });
async function escolherArquivos(input: Element | null, arquivos: File[]) {
  expect(input).toBeTruthy();
  await act(async () => {
    Object.defineProperty(input, "files", { configurable: true, value: arquivos });
    input!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await esperar();
}
const cameraPronta = () => esperarAte(() => $("[data-camera-sequencia]")?.getAttribute("data-fase") === "pronta", "câmera pronta");
const fotosOs = async () => ((await banco.fila()).filter((o) => o.tipo === "fotoOs") as any[]).map((o) => [o.dados.equipamentoId, o.dados.origem ?? null, o.dados.tiradaEm ?? null]);

/** Monta o app com o provedor real; `filho` recebe os componentes já importados */
async function montar(filho: () => Promise<React.ReactNode>, config = CONFIG_APP_PADRAO, e: string | null = null) {
  await banco.guardarRetrato(retrato(), Date.now());
  const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
  window.history.replaceState(null, "", `/tecnico?ver=os&a=aA${e ? `&e=${e}` : ""}`);
  const conteudo = await filho();
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true }, config, motorPronto: motor, children: conteudo })); });
  await esperar();
}
async function abrirOs(config = CONFIG_APP_PADRAO, e: string | null = null) {
  await montar(async () => {
    const { useVista } = await import("@/components/tecnico/contexto");
    const { VistaOs } = await import("@/components/tecnico/execucao");
    function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e, fim: v.fim }) : null; }
    return createElement(Vistas);
  }, config, e);
  await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") === (e ? "equipamento" : "os"), "tela aberta");
  await esperar();
}

describe("P-20: a aba Fotos da OS tem um botão só, que abre a câmera", () => {
  it("um botão, 'Tirar foto' (sem 'Da galeria'); abre a câmera das fotos gerais com o atalho da galeria", async () => {
    ligarAparelho();
    await abrirOs();
    await clicar($("[data-abas-os] [data-aba=fotos]"));
    const botoes = $$("[data-botoes-foto-os] button");
    expect(botoes.map((b) => texto(b))).toEqual(["Tirar foto"]);
    expect(botoes[0].hasAttribute("data-foto-os-camera")).toBe(true);
    expect(botoes[0].querySelector("svg.lucide-camera")).toBeTruthy();
    expect($("[data-foto-os-galeria]")).toBeNull();
    expect(texto($("[data-painel=fotos]"))).not.toMatch(/Da galeria/);
    await clicar(botoes[0]);
    await cameraPronta();
    expect(texto($("[data-rotulo-passo]"))).toBe("Fotos gerais");
    expect(texto($("[data-contador-camera]"))).toBe("0 de 60");
    // O atalho da galeria fica na barra da câmera, ao lado do disparo
    const atalho = $("[data-camera-galeria]")!;
    expect(atalho.getAttribute("aria-label")).toBe("Escolher da galeria");
    const barra = $("[data-disparar]")!.parentElement!;
    expect(barra.contains(atalho)).toBe(true);
    expect(atalho.className).toContain("touch-target");
  });

  it("a foto escolhida no atalho entra com origem GALERIA e a data original; a classificação vem no 'Concluir'", async () => {
    ligarAparelho();
    await abrirOs();
    await clicar($("[data-abas-os] [data-aba=fotos]"));
    await clicar($("[data-foto-os-camera]"));
    await cameraPronta();
    await escolherArquivos($("[data-camera-galeria-input]"), [arquivo("a.jpg", ONTEM)]);
    await esperarAte(() => texto($("[data-contador-camera]")) === "1 de 60", "1 da galeria");
    // e uma tirada na câmera, no mesmo lote
    await clicar($("[data-disparar]"));
    await esperarAte(() => texto($("[data-contador-camera]")) === "2 de 60", "1 da câmera");
    expect(await fotosOs()).toEqual([[null, "GALERIA", "2026-11-11T13:20:00.000Z"], [null, null, null]]);
    expect($("[data-modal-foto-servico]")).toBeNull();
    await clicar($("[data-concluir-camera]"));
    expect($$("[data-modal-foto-servico] [data-lote-foto]")).toHaveLength(2);
    expect($$("[data-lote-foto][data-da-galeria]")).toHaveLength(1);
    expect($<HTMLSelectElement>("[data-modal-foto-servico] [data-referencia]")!.value).toBe("GERAL");
  });

  it("com 'Foto somente pela câmera' ligado: o atalho continua nas fotos gerais (P-06) e a foto da galeria fica em Geral da OS", async () => {
    ligarAparelho();
    await abrirOs(LIGADA);
    await clicar($("[data-abas-os] [data-aba=fotos]"));
    expect($$("[data-botoes-foto-os] button").map((b) => texto(b))).toEqual(["Tirar foto"]);
    await clicar($("[data-foto-os-camera]"));
    await cameraPronta();
    expect($("[data-camera-galeria]")).toBeTruthy();
    await escolherArquivos($("[data-camera-galeria-input]"), [arquivo("a.jpg", ONTEM)]);
    await esperarAte(() => texto($("[data-contador-camera]")) === "1 de 60", "1 da galeria");
    await clicar($("[data-concluir-camera]"));
    expect($$("[data-modal-foto-servico] [data-referencia] option").map((o) => texto(o))).toEqual(["Geral da OS"]);
    expect(texto($("[data-galeria-so-geral]"))).toBe("Foto da galeria fica em Geral da OS.");
    expect(await fotosOs()).toEqual([[null, "GALERIA", "2026-11-11T13:20:00.000Z"]]);
  });

  it("sem câmera ao vivo: 'Tirar foto' abre o seletor do aparelho (câmera ou galeria, várias); a foto de agora entra como da câmera e a antiga como da galeria", async () => {
    await abrirOs();
    await clicar($("[data-abas-os] [data-aba=fotos]"));
    const seletor = $<HTMLInputElement>("input[data-foto-os-escolher-input]")!;
    expect(seletor.multiple).toBe(true);
    expect(seletor.hasAttribute("capture")).toBe(false);
    const abriu = vi.fn();
    const camera = vi.fn();
    seletor.addEventListener("click", abriu);
    $("input[data-foto-os-camera-input]")!.addEventListener("click", camera);
    await clicar($("[data-foto-os-camera]"));
    expect(abriu).toHaveBeenCalledTimes(1);
    expect(camera).not.toHaveBeenCalled();
    expect($("[data-camera-sequencia]")).toBeNull();
    await escolherArquivos(seletor, [arquivo("agora.jpg"), arquivo("velha.jpg", ONTEM)]);
    await esperarAte(() => $$("[data-modal-foto-servico] [data-lote-foto]").length === 2, "2 fotos");
    expect(await fotosOs()).toEqual([[null, null, null], [null, "GALERIA", "2026-11-11T13:20:00.000Z"]]);
  });

  it("a câmera da barra, na aba Fotos, abre a mesma câmera (com o atalho da galeria)", async () => {
    ligarAparelho();
    await abrirOs();
    await clicar($("[data-abas-os] [data-aba=fotos]"));
    await clicar($("[data-barra-interna] [data-camera-gerais]"));
    await cameraPronta();
    expect(texto($("[data-rotulo-passo]"))).toBe("Fotos gerais");
    expect($("[data-camera-galeria]")).toBeTruthy();
  });
});

describe("P-20: nas fotos de serviço do equipamento, o atalho segue a P-06", () => {
  it("com 'Foto somente pela câmera' ligado, a câmera do equipamento abre sem o atalho da galeria", async () => {
    ligarAparelho();
    await abrirOs(LIGADA, "eqA");
    await clicar($("[data-botao-camera]"));
    await cameraPronta();
    expect($("[data-camera-galeria]")).toBeNull();
    expect($("[data-camera-galeria-input]")).toBeNull();
    expect($("[data-disparar]")).toBeTruthy();
  });

  it("com a chave desligada (padrão de fábrica), a P-06 deixa a galeria no equipamento: o atalho aparece", async () => {
    ligarAparelho();
    await abrirOs(CONFIG_APP_PADRAO, "eqA");
    await clicar($("[data-botao-camera]"));
    await cameraPronta();
    expect($("[data-camera-galeria]")).toBeTruthy();
  });
});

describe("P-20: o cupom da despesa abre a câmera do app, com o atalho da galeria", () => {
  async function abrirDespesa(config = CONFIG_APP_PADRAO) {
    await montar(async () => {
      const { ModalDespesa } = await import("@/components/tecnico/despesas");
      return createElement(ModalDespesa, { atividadeId: "aA", osNumero: "OS-1", onFechar: () => {} });
    }, config);
    await esperarAte(() => !!$("[data-salvar-despesa]"), "modal da despesa");
  }

  it("um botão, 'Foto do cupom': abre a câmera acima do modal, com o atalho (também com a chave ligada); a foto da galeria vira a foto do cupom", async () => {
    ligarAparelho();
    await abrirDespesa(LIGADA);
    const botao = $("[data-botao-camera]")!;
    expect(texto(botao)).toBe("Foto do cupom"); // a política de fábrica pede a foto
    expect(botao.className).toMatch(/\bw-full\b/);
    expect($("input[data-foto-input]")).toBeNull(); // um botão só: a galeria fica dentro da câmera
    await clicar(botao);
    await cameraPronta();
    const camera = $("[data-camera-sequencia]")!;
    expect(camera.className).toContain("z-[75]"); // acima do modal (z 70)
    expect(camera.className).not.toContain("z-[60]");
    expect(texto($("[data-rotulo-passo]"))).toBe("Foto do cupom");
    const input = $<HTMLInputElement>("[data-camera-galeria-input]")!;
    expect(input.multiple).toBe(false); // uma foto só
    await escolherArquivos(input, [arquivo("cupom.jpg", ONTEM)]);
    await esperarAte(() => !$("[data-camera-sequencia]"), "a câmera fecha com a foto");
    expect($<HTMLImageElement>("img[alt='foto do cupom']")!.getAttribute("src")).toBe("data:image/jpeg;base64,/9j/FOTO");
  });

  it("sem câmera ao vivo: o botão de foto de sempre (o aparelho oferece câmera e galeria)", async () => {
    await abrirDespesa();
    expect($("[data-botao-camera]")).toBeNull();
    const input = $<HTMLInputElement>("input[data-foto-input]")!;
    expect(input.hasAttribute("capture")).toBe(false);
    expect(texto(input.previousElementSibling)).toBe("Foto do cupom");
  });
});

describe("P-20: o anexo do chat abre a câmera direto, com a galeria dentro", () => {
  async function abrirChat(onArquivos: (a: File[]) => void, config = CONFIG_APP_PADRAO) {
    await montar(async () => {
      const { useOrigemFotosChat } = await import("@/components/tecnico/fotos-chat");
      const { BotaoFotosChat } = await import("@/components/chat/botao-fotos");
      function Sonda() {
        const origem = useOrigemFotosChat("OS-1");
        return createElement(BotaoFotosChat, { origem, vagas: 10, preparando: false, desabilitado: false, onArquivos, onFotoDaCamera: async () => {}, onAviso: () => {} });
      }
      return createElement(Sonda);
    }, config);
  }

  it("com câmera ao vivo: o botão abre a câmera (sem o menu Câmera/Galeria); a galeria do atalho vai pelo caminho da galeria do chat e a câmera fecha", async () => {
    ligarAparelho();
    const onArquivos = vi.fn();
    await abrirChat(onArquivos, LIGADA);
    await clicar($("[data-anexar-foto]"));
    expect($("[data-menu-acoes]")).toBeNull();
    await cameraPronta();
    expect(texto($("[data-rotulo-passo]"))).toBe("Fotos do chat");
    const input = $<HTMLInputElement>("[data-camera-galeria-input]")!;
    expect(input.multiple).toBe(true);
    const escolhidos = [arquivo("1.jpg", ONTEM), arquivo("2.jpg", ONTEM)];
    await escolherArquivos(input, escolhidos);
    expect(onArquivos).toHaveBeenCalledTimes(1);
    expect(onArquivos.mock.calls[0][0]).toEqual(escolhidos); // os arquivos como vieram (a fila do chat lê o QR neles)
    expect($("[data-camera-sequencia]")).toBeNull();
  });

  it("sem câmera ao vivo: o menu de sempre, com Câmera e Galeria", async () => {
    await abrirChat(vi.fn());
    await clicar($("[data-anexar-foto]"));
    expect($$("[data-menu-acoes] [data-item]").map((i) => i.getAttribute("data-item"))).toEqual(["camera", "galeria"]);
  });

  it("o escritório (sem origem) segue com a galeria direto, sem câmera", async () => {
    const { BotaoFotosChat } = await import("@/components/chat/botao-fotos");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root!.render(createElement(BotaoFotosChat, { vagas: 10, preparando: false, desabilitado: false, onArquivos: () => {}, onFotoDaCamera: async () => {}, onAviso: () => {} })); });
    expect($("[data-input-foto]")).toBeTruthy();
    expect($("[data-input-camera]")).toBeNull();
  });
});

describe("P-20: no código", () => {
  const fonte = (a: string) => readFileSync(join(process.cwd(), a), "utf8");
  it("a aba Fotos não tem mais o botão 'Da galeria'; o atalho na câmera pergunta à regra (`podeGaleria`)", () => {
    expect(fonte("components/tecnico/fotos-os.tsx")).not.toMatch(/Da galeria|data-foto-os-galeria/);
    expect(fonte("components/tecnico/camera-sequencia.tsx")).toMatch(/const galeria = podeGaleria\(config, onde\);/);
    expect(fonte("components/tecnico/despesas.tsx")).not.toMatch(/<BotaoFoto\b/);
  });
});
