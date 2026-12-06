// @vitest-environment happy-dom
/**
 * A21 — VÁRIAS FOTOS de uma vez no chat:
 *  - as regras: uma mensagem por foto, na ordem, com o texto e a citação na primeira; o equipamento do lote vale para
 *    todas, a de cada foto vale acima, e a foto com QR segue as regras (o QR); o limite de 10 por envio;
 *  - a caixa de escrever (a mesma do escritório e do app): a fila de miniaturas com o X, o contador, o que passa de 10
 *    fica de fora com o aviso; o equipamento do lote e o de uma foto só ("Todas" volta); o envio uma a uma, e a que não
 *    foi aceita fica na fila com as seguintes;
 *  - de onde vêm as fotos: sem configuração (escritório), a galeria com várias; com galeria e câmera, um menu (em
 *    portal no body) com as duas; só câmera, a câmera direto (sem galeria); a câmera em sequência põe cada foto na
 *    fila na hora; a câmera do sistema que devolve foto antiga, com "só câmera", é recusada;
 *  - o app: a configuração da empresa decide (galeria ou só câmera) e a câmera é a das fotos gerais (limite de 10).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { enviosDoLote, escolhaDaFoto, MAX_FOTOS_POR_ENVIO, msgFotosDeFora, vagasNaFila, type EnvioMensagem, type FotoNaFila } from "@/lib/chat/lote-fotos";
import type { OrigemFotosChat } from "@/components/chat/botao-fotos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
// A foto preparada: cada arquivo vira uma foto com o nome dele (a ordem fica à vista)
vi.mock("@/lib/chat/foto-cliente", () => ({
  prepararFoto: vi.fn(async (f: File) => (f.name === "ruim.jpg" ? { ok: false, erro: "Não foi possível ler esta foto. Tente outra." }
    : { ok: true, foto: `data:image/jpeg;base64,F-${f.name}`, miniatura: `data:image/jpeg;base64,M-${f.name}` })),
}));
vi.mock("@/components/chat/use-novidades", () => ({ useNovidades: () => {}, avisarNovidades: vi.fn() }));

const F = (id: string, extra: Partial<FotoNaFila> = {}): FotoNaFila => ({ id, foto: `F-${id}`, miniatura: `M-${id}`, qr: null, ...extra });

describe("as regras do lote", () => {
  it("sem foto: só o texto (vazio: nada); com fotos: uma mensagem por foto, na ordem, o texto e a citação na primeira", () => {
    expect(enviosDoLote({ texto: "", fotos: [] })).toEqual([]);
    expect(enviosDoLote({ texto: "Oi", fotos: [], respostaA: { id: "m1" } })).toEqual([{ texto: "Oi", respostaA: { id: "m1" } }]);
    const envios = enviosDoLote({ texto: "Antes da limpeza", fotos: [F("a"), F("b"), F("c")], respostaA: { id: "m1" } });
    expect(envios).toEqual([
      { texto: "Antes da limpeza", foto: "F-a", miniatura: "M-a", respostaA: { id: "m1" } },
      { texto: "", foto: "F-b", miniatura: "M-b" },
      { texto: "", foto: "F-c", miniatura: "M-c" },
    ]);
  });

  it("o equipamento: o do lote em todas; o da foto acima do lote; a foto com QR segue as regras (o QR vai junto)", () => {
    const envios = enviosDoLote({ texto: "", lote: "eA", fotos: [F("a"), F("b", { escolha: null }), F("c", { qr: "tok" }), F("d", { qr: "tok", escolha: "eB" })] });
    expect(envios.map((e) => [e.equipamentoId, e.qr])).toEqual([["eA", undefined], [null, undefined], [undefined, "tok"], ["eB", "tok"]]);
    expect(envios[2]).not.toHaveProperty("equipamentoId");
    // ninguém escolheu: nada (as regras decidem no servidor)
    expect(enviosDoLote({ texto: "", fotos: [F("a")] })[0]).not.toHaveProperty("equipamentoId");
    expect(escolhaDaFoto({ qr: null }, null)).toBeNull();
    expect(escolhaDaFoto({ qr: null, escolha: "eB" }, "eA")).toBe("eB");
  });

  it("o limite: 10 por envio", () => {
    expect(MAX_FOTOS_POR_ENVIO).toBe(10);
    expect([vagasNaFila(0), vagasNaFila(7), vagasNaFila(10), vagasNaFila(12)]).toEqual([10, 3, 0, 0]);
    expect(msgFotosDeFora(1)).toBe("Até 10 fotos por envio: 1 foto ficou de fora.");
    expect(msgFotosDeFora(2)).toBe("Até 10 fotos por envio: 2 fotos ficaram de fora.");
  });
});

/* ───────── a caixa de escrever ───────── */
let root: Root | undefined;
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; document.body.innerHTML = ""; vi.restoreAllMocks(); });
const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const $$ = (s: string) => [...document.querySelectorAll(s)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
async function clicar(el: Element | null) { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); }
async function digitar(el: HTMLElement | null, valor: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); });
}
const arquivo = (nome: string, lastModified = Date.now()) => new File(["x"], nome, { type: "image/jpeg", lastModified });
async function escolher(seletor: string, arquivos: File[]) {
  const input = $(seletor) as HTMLInputElement;
  expect(input).toBeTruthy();
  Object.defineProperty(input, "files", { configurable: true, value: arquivos });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
const naFila = () => $$("[data-foto-escolhida] img").map((i) => i.getAttribute("src")!.replace("data:image/jpeg;base64,M-", ""));
/** O que o chip do equipamento mostra (A27: o chip abre o seletor, em portal no body) */
const marcados = () => { const v = $("[data-equipamento-da-foto] [data-chip-equipamento]")?.getAttribute("data-chip-equipamento"); return v ? [v] : []; };
async function escolherNoChip(id: string) {
  await clicar($("[data-equipamento-da-foto] [data-abrir-seletor-equipamento]"));
  await clicar($(`[data-seletor-equipamento] [data-opcao-equipamento='${id}']`));
}
const A = { id: "eA", titulo: "Split sala 3" }, B = { id: "eB", titulo: "Split sala 4" };

async function caixa(props: Record<string, unknown> = {}) {
  const { ConversaChat } = await import("@/components/chat/conversa");
  const onEnviar = vi.fn(async (_d: EnvioMensagem) => null as string | null);
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => { root!.render(createElement(ConversaChat, { mensagens: [], onEnviar, urlFoto: () => "", ...props })); });
  await esperar();
  return onEnviar;
}

describe("a fila de fotos na caixa de escrever", () => {
  it("escolher várias: a fila na ordem, o contador, o X tira uma; o envio é uma mensagem por foto, na ordem, com o texto na primeira", async () => {
    const onEnviar = await caixa();
    expect(($("[data-input-foto]") as HTMLInputElement).multiple).toBe(true);
    await escolher("[data-input-foto]", [arquivo("1.jpg"), arquivo("2.jpg"), arquivo("3.jpg")]);
    expect(naFila()).toEqual(["1.jpg", "2.jpg", "3.jpg"]);
    expect(txt($("[data-contador-fila]"))).toBe("3 de 10");
    await clicar($$("[data-tirar-foto]")[1]);
    expect(naFila()).toEqual(["1.jpg", "3.jpg"]);
    await escolher("[data-input-foto]", [arquivo("4.jpg")]);
    expect(naFila()).toEqual(["1.jpg", "3.jpg", "4.jpg"]);
    await digitar($("[data-texto-mensagem]"), "Antes da limpeza");
    await clicar($("[data-enviar-mensagem]"));
    expect(onEnviar.mock.calls.map((c) => [c[0].texto, c[0].foto])).toEqual([
      ["Antes da limpeza", "data:image/jpeg;base64,F-1.jpg"], ["", "data:image/jpeg;base64,F-3.jpg"], ["", "data:image/jpeg;base64,F-4.jpg"],
    ]);
    expect($("[data-fila-fotos]")).toBeNull();
    expect(($("[data-texto-mensagem]") as HTMLTextAreaElement).value).toBe("");
  });

  it("passou de 10: as 10 primeiras entram e o resto fica de fora, com o aviso; cheia, o botão desliga", async () => {
    await caixa();
    await escolher("[data-input-foto]", Array.from({ length: 12 }, (_, i) => arquivo(`${i + 1}.jpg`)));
    expect(naFila()).toEqual(Array.from({ length: 10 }, (_, i) => `${i + 1}.jpg`));
    expect(txt($("[data-aviso-chat]"))).toBe("Até 10 fotos por envio: 2 fotos ficaram de fora.");
    expect(($("[data-anexar-foto]") as HTMLButtonElement).disabled).toBe(true);
  });

  it("a foto que não dá: o aviso, e as outras entram", async () => {
    await caixa();
    await escolher("[data-input-foto]", [arquivo("1.jpg"), arquivo("ruim.jpg"), arquivo("3.jpg")]);
    expect(naFila()).toEqual(["1.jpg", "3.jpg"]);
    expect(txt($("[data-aviso-chat]"))).toMatch(/Não foi possível ler esta foto/);
  });

  it("o equipamento do lote vale para todas; tocar numa foto dá a ela o seu; \"Todas\" volta ao lote; a foto com QR segue o QR", async () => {
    const lerQr = vi.fn(async (f: File) => (f.name === "qr.jpg" ? "tok-eA" : null));
    const onEnviar = await caixa({ origem: "APP", osDaMensagem: "os1", equipamentosDaOs: () => ({ equipamentos: [A, B], emAndamento: null }), lerQr,
      resolverQr: () => ({ equipamentoId: "eA", mesmoCliente: true, titulo: "Split sala 3" }) });
    await escolher("[data-input-foto]", [arquivo("1.jpg"), arquivo("2.jpg"), arquivo("qr.jpg")]);
    expect($("[data-equipamento-da-foto]")!.getAttribute("data-equipamento-do")).toBe("lote");
    expect(txt($("[data-equipamento-da-foto] [data-rotulo-chip]"))).toBe("Escolher equipamento");
    expect(txt($("[data-alvo-equipamento]"))).toBe("Todas");
    expect($("[data-foto-escolhida][data-qr-lido]")).not.toBeNull();
    // o lote: eB
    await escolherNoChip("eB");
    expect(marcados()).toEqual(["eB"]);
    // a foto 2: "Sem equipamento", só ela
    await clicar($$("[data-foto-escolhida] button[aria-pressed]")[1]);
    expect($("[data-equipamento-da-foto]")!.getAttribute("data-equipamento-do")).toBe("foto");
    expect($("[data-foto-escolhida][data-alvo]")).toBe($$("[data-foto-escolhida]")[1]);
    expect(txt($("[data-alvo-equipamento]"))).toBe("Foto 2");
    expect(marcados()).toEqual(["eB"]); // começa no do lote
    await escolherNoChip("sem");
    expect(marcados()).toEqual(["sem"]);
    expect($$("[data-foto-escolhida]")[1].hasAttribute("data-equipamento-proprio")).toBe(true);
    // a foto 3 (QR): o do QR marcado, com o porquê
    await clicar($$("[data-foto-escolhida] button[aria-pressed]")[2]);
    expect(marcados()).toEqual(["eA"]);
    // "Todas": volta ao lote
    await clicar($("[data-voltar-lote]"));
    expect($("[data-equipamento-da-foto]")!.getAttribute("data-equipamento-do")).toBe("lote");
    expect(marcados()).toEqual(["eB"]);
    await clicar($("[data-enviar-mensagem]"));
    expect(onEnviar.mock.calls.map((c) => [c[0].equipamentoId, c[0].qr])).toEqual([["eB", undefined], [null, undefined], [undefined, "tok-eA"]]);
  });

  it("uma foto só: a escolha é do lote e vale para as que entrarem depois", async () => {
    const onEnviar = await caixa({ osDaMensagem: "os1", equipamentosDaOs: () => ({ equipamentos: [A, B], emAndamento: null }) });
    await escolher("[data-input-foto]", [arquivo("1.jpg")]);
    expect($("[data-foto-escolhida] button[aria-pressed]")).toBeNull(); // uma só: nada a escolher na foto
    await escolherNoChip("eA");
    await escolher("[data-input-foto]", [arquivo("2.jpg")]);
    expect(marcados()).toEqual(["eA"]);
    await clicar($("[data-enviar-mensagem]"));
    expect(onEnviar.mock.calls.map((c) => c[0].equipamentoId)).toEqual(["eA", "eA"]);
  });

  it("a que não foi aceita para o envio: as que já foram saem da fila; ela e as seguintes ficam, com o aviso; o texto foi com a primeira", async () => {
    const onEnviar = await caixa();
    onEnviar.mockResolvedValueOnce(null).mockResolvedValueOnce("Sem espaço no aparelho.");
    await escolher("[data-input-foto]", [arquivo("1.jpg"), arquivo("2.jpg"), arquivo("3.jpg")]);
    await digitar($("[data-texto-mensagem]"), "Legenda");
    await clicar($("[data-enviar-mensagem]"));
    expect(onEnviar).toHaveBeenCalledTimes(2);
    expect(naFila()).toEqual(["2.jpg", "3.jpg"]);
    expect(txt($("[data-aviso-chat]"))).toBe("Sem espaço no aparelho.");
    expect(($("[data-texto-mensagem]") as HTMLTextAreaElement).value).toBe("");
    await clicar($("[data-enviar-mensagem]"));
    expect(onEnviar.mock.calls.slice(2).map((c) => [c[0].texto, c[0].foto])).toEqual([["", "data:image/jpeg;base64,F-2.jpg"], ["", "data:image/jpeg;base64,F-3.jpg"]]);
    expect($("[data-fila-fotos]")).toBeNull();
  });
});

describe("de onde vêm as fotos (uma entrada só)", () => {
  /** A câmera em sequência de mentira: "Tirar" põe uma foto, "Concluir" fecha */
  const cameraFalsa = ({ vagas, onFoto, onFechar }: { vagas: number; onFoto: (d: string) => Promise<void>; onFechar: () => void }) =>
    createElement("div", { "data-camera-falsa": vagas },
      createElement("button", { type: "button", "data-tirar": "", onClick: () => void onFoto("data:image/jpeg;base64,QUJD") }),
      createElement("button", { type: "button", "data-concluir": "", onClick: onFechar }));

  it("galeria e câmera: o botão abre um menu no body (portal) com Câmera e Galeria; a câmera põe cada foto na fila na hora", async () => {
    const origemFotos: OrigemFotosChat = { galeria: true, camera: cameraFalsa };
    await caixa({ origemFotos });
    await clicar($("[data-anexar-foto]"));
    const menu = $("[data-menu-acoes]")!;
    expect(menu.parentElement).toBe(document.body);
    expect($$("[data-menu-acoes] [data-item]").map((i) => [i.getAttribute("data-item"), txt(i)])).toEqual([["camera", "Câmera"], ["galeria", "Galeria"]]);
    const clique = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    await clicar($("[data-item='galeria']"));
    expect(clique.mock.contexts[0]).toBe($("[data-input-foto]"));
    clique.mockClear();
    await clicar($("[data-anexar-foto]"));
    await clicar($("[data-item='camera']"));
    expect(clique).not.toHaveBeenCalled();
    expect($("[data-camera-falsa]")!.getAttribute("data-camera-falsa")).toBe("10");
    await clicar($("[data-tirar]"));
    await clicar($("[data-tirar]"));
    expect($$("[data-foto-escolhida]")).toHaveLength(2);
    expect($("[data-camera-falsa]")!.getAttribute("data-camera-falsa")).toBe("10"); // a câmera conta as dela
    await clicar($("[data-concluir]"));
    expect($("[data-camera-falsa]")).toBeNull();
    expect($$("[data-foto-escolhida]")).toHaveLength(2);
  });

  it("só câmera: sem galeria, o botão abre a câmera direto (sem menu)", async () => {
    await caixa({ origemFotos: { galeria: false, camera: cameraFalsa } satisfies OrigemFotosChat });
    expect($("[data-input-foto]")).toBeNull();
    await clicar($("[data-anexar-foto]"));
    expect($("[data-menu-acoes]")).toBeNull();
    expect($("[data-camera-falsa]")).not.toBeNull();
  });

  it("sem câmera ao vivo: a câmera do sistema; com \"só câmera\", a foto antiga é recusada com o aviso e nada entra", async () => {
    const conferir = vi.fn((f: File) => (f.lastModified < Date.now() - 60 * 60_000 ? "A empresa só aceita foto tirada na hora, pela câmera. Fotos da galeria ficam bloqueadas." : null));
    await caixa({ origemFotos: { galeria: false, camera: null, conferir } satisfies OrigemFotosChat });
    const clique = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    await clicar($("[data-anexar-foto]"));
    expect(clique.mock.contexts[0]).toBe($("[data-input-camera]"));
    expect($("[data-input-camera]")!.getAttribute("capture")).toBe("environment");
    await escolher("[data-input-camera]", [arquivo("velha.jpg", Date.now() - 24 * 60 * 60_000)]);
    expect(txt($("[data-aviso-chat]"))).toMatch(/só aceita foto tirada na hora/);
    expect($("[data-fila-fotos]")).toBeNull();
    await escolher("[data-input-camera]", [arquivo("agora.jpg")]);
    expect(naFila()).toEqual(["agora.jpg"]);
    expect($("[data-aviso-chat]")).toBeNull();
  });
});

describe("o app: a configuração da empresa decide", () => {
  const config = vi.hoisted(() => ({ fotoSomenteCamera: false }));
  vi.mock("@/components/tecnico/contexto", () => ({ useTecnico: () => ({ config }) }));
  vi.mock("@/components/tecnico/camera-sequencia", () => ({
    cameraAoVivoDisponivel: () => true,
    CameraSequencia: (p: any) => createElement("div", { "data-camera-sequencia": "", "data-limite": JSON.stringify(p.limite), "data-passos": JSON.stringify(p.passos.map((x: any) => [x.chave, x.varias])), "data-titulo": p.titulo }),
  }));
  async function origem(osNumero: string | null) {
    const { useOrigemFotosChat } = await import("@/components/tecnico/fotos-chat");
    let o!: OrigemFotosChat;
    function Sonda() { o = useOrigemFotosChat(osNumero); return o.camera?.({ vagas: 7, onFoto: async () => {}, onFechar: () => {} }) ?? null; }
    root = createRoot(document.body.appendChild(document.createElement("div")));
    await act(async () => { root!.render(createElement(Sonda)); });
    await esperar();
    return o;
  }

  it("galeria liberada: galeria e a câmera das fotos gerais (várias, limite de 10 contando a fila); foto antiga não é recusada", async () => {
    config.fotoSomenteCamera = false;
    const o = await origem("OS-4477");
    expect(o.galeria).toBe(true);
    const cam = $("[data-camera-sequencia]")!;
    expect(JSON.parse(cam.getAttribute("data-limite")!)).toEqual({ usadas: 3, max: 10, aviso: "Até 10 fotos por envio" });
    expect(JSON.parse(cam.getAttribute("data-passos")!)).toEqual([["chat", true]]);
    expect(cam.getAttribute("data-titulo")).toBe("OS-4477");
    expect(o.conferir!(arquivo("velha.jpg", Date.parse("2026-01-01T12:00:00Z")))).toBeNull();
  });

  it("\"Foto somente pela câmera\": sem galeria, e o arquivo antigo da câmera do sistema é recusado", async () => {
    config.fotoSomenteCamera = true;
    const o = await origem(null);
    expect(o.galeria).toBe(false);
    expect(o.conferir!(arquivo("velha.jpg", Date.parse("2026-01-01T12:00:00Z")))).toMatch(/só aceita foto tirada na hora/);
    expect(o.conferir!(arquivo("agora.jpg"))).toBeNull();
    expect($("[data-camera-sequencia]")!.getAttribute("data-titulo")).toBe("Chat");
  });
});
