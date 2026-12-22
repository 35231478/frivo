// @vitest-environment happy-dom
/**
 * App do técnico (PR6) — VOZ NOS CAMPOS DE TEXTO: o "Ditar" é um jeito só (useDitado, em components/tecnico/captura).
 *  - BotaoDitar: soma o que foi falado ao que já estava escrito, respeita o limite do campo, para no 2º toque;
 *  - sem sinal ou sem suporte no aparelho: o botão não aparece (o campo segue no teclado);
 *  - o sinal cai no meio: o aviso diz o que fazer;
 *  - ObservacaoVoz (observações, resumo da conclusão) usa o mesmo ditado e salva ao terminar;
 *  - os campos que ganharam o Ditar: comentário para o escritório, observação da pausa, descrição da despesa e o
 *    porteiro (observação do veículo e motivo de não usar).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

/** O reconhecimento de voz do aparelho, de mentira: o teste "fala" e encerra */
class ReconhecedorFalso {
  static ultimo: ReconhecedorFalso | null = null;
  lang = ""; interimResults = false; continuous = true;
  onresult: ((e: any) => void) | null = null; onend: (() => void) | null = null; onerror: ((e: any) => void) | null = null;
  ativo = false;
  constructor() { ReconhecedorFalso.ultimo = this; }
  start() { this.ativo = true; }
  stop() { this.ativo = false; this.onend?.(); }
  falar(...partes: string[]) { this.onresult?.({ results: partes.map((t) => [{ transcript: t }]) }); }
  erro(error: string) { this.onerror?.({ error }); this.ativo = false; this.onend?.(); }
}

let root: Root; let caixa: HTMLDivElement; let online = true;
beforeEach(() => {
  online = true; ReconhecedorFalso.ultimo = null;
  (window as any).SpeechRecognition = ReconhecedorFalso;
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
});
afterEach(() => {
  act(() => root.unmount()); caixa.remove(); document.body.innerHTML = "";
  delete (window as any).SpeechRecognition; delete (window as any).webkitSpeechRecognition;
});

const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); };
const agir = async (f: () => void) => { await act(async () => { f(); }); };

async function campoComDitar(inicial = "", max = 500) {
  const { BotaoDitar } = await import("@/components/tecnico/captura");
  function Campo() {
    const [v, setV] = useState(inicial);
    return createElement("div", null,
      createElement("textarea", { value: v, onChange: (e: any) => setV(e.target.value), "data-campo": true }),
      createElement(BotaoDitar, { valor: v, onChange: (t: string) => setV(t.slice(0, max)), rotulo: "comentário" }));
  }
  await act(async () => { root.render(createElement(Campo)); });
}
const campo = () => $<HTMLTextAreaElement>("[data-campo]")!;

describe("BotaoDitar", () => {
  it("dita em pt-BR e SOMA ao que já estava escrito; o 2º toque para de ouvir", async () => {
    await campoComDitar("Cliente pediu");
    const botao = $("[data-ditar]")!;
    // g2-47: só o ícone do microfone (sem a palavra), redondo, 44 px de toque; o nome vai no aria-label
    expect(texto(botao)).toBe("");
    expect(botao.querySelector("svg")).toBeTruthy();
    expect(botao.className).toContain("touch-target");
    expect(botao.className).toContain("w-11 h-11");
    expect(botao.getAttribute("aria-label")).toBe("Ditar: comentário");
    expect($("[data-ouvindo]")).toBeNull();
    await clicar(botao);
    const r = ReconhecedorFalso.ultimo!;
    expect([r.lang, r.ativo]).toEqual(["pt-BR", true]);
    // ouvindo: o microfone em vermelho, pulsando, e "Ouvindo" curto ao lado (sem "toque para parar")
    expect(texto($("[data-ditar]"))).toBe("");
    expect($("[data-ditar]")!.className).toContain("bg-atrasado");
    expect($("[data-ditar]")!.className).toContain("animate-pulse");
    expect(texto($("[data-ouvindo]"))).toBe("Ouvindo");
    expect($("[data-ditar]")!.getAttribute("aria-label")).toBe("Parar de ouvir");
    expect($("[data-ditar]")!.getAttribute("aria-pressed")).toBe("true");
    await agir(() => r.falar("retorno ", "na sexta"));
    expect(campo().value).toBe("Cliente pediu retorno na sexta");
    await clicar($("[data-ditar]"));
    expect(r.ativo).toBe(false);
    expect($("[data-ouvindo]")).toBeNull();
    expect($("[data-ditar]")!.getAttribute("aria-label")).toBe("Ditar: comentário");
    expect($("[data-ditar]")!.className).not.toContain("bg-atrasado");
  });

  it("g2-47: nenhum Ditar escreve a palavra no botão (todos os usos passam pelo mesmo BotaoMicrofone)", () => {
    const fonte = readFileSync("components/tecnico/captura.tsx", "utf8");
    expect(fonte).not.toContain("toque para parar");
    expect(fonte.match(/<BotaoMicrofone /g)).toHaveLength(2); // BotaoDitar e ObservacaoVoz
    for (const arquivo of ["comentarios", "pausa", "despesas", "porteiro", "continuidade", "precisa-orcamento", "execucao", "equipamento", "situacao-equipamento"]) {
      expect(readFileSync(`components/tecnico/${arquivo}.tsx`, "utf8"), arquivo).not.toMatch(/>\s*Ditar\s*</);
    }
  });

  it("respeita o limite do campo", async () => {
    await campoComDitar("", 10);
    await clicar($("[data-ditar]"));
    await agir(() => ReconhecedorFalso.ultimo!.falar("uma frase bem mais longa que o campo"));
    expect(campo().value).toBe("uma frase ");
  });

  it("sem suporte no aparelho ou sem sinal: o botão não aparece (fica o teclado)", async () => {
    delete (window as any).SpeechRecognition;
    await campoComDitar();
    expect($("[data-ditar]")).toBeNull();
    act(() => root.unmount()); root = createRoot(caixa);
    (window as any).webkitSpeechRecognition = ReconhecedorFalso; // o nome do Chrome/Android também vale
    await campoComDitar();
    expect($("[data-ditar]")).not.toBeNull();
    online = false;
    await act(async () => { window.dispatchEvent(new Event("offline")); });
    expect($("[data-ditar]")).toBeNull();
  });

  it("o sinal cai no meio do ditado: o aviso diz o que fazer", async () => {
    await campoComDitar();
    await clicar($("[data-ditar]"));
    await agir(() => ReconhecedorFalso.ultimo!.erro("network"));
    expect(texto($("[data-ditar-campo] [role=status]"))).toBe("Sem sinal para ditar: digite.");
  });
});

describe("ObservacaoVoz (o mesmo ditado)", () => {
  it("dita e SALVA ao terminar de ouvir", async () => {
    const { ObservacaoVoz } = await import("@/components/tecnico/captura");
    const onSalvar = vi.fn();
    await act(async () => { root.render(createElement(ObservacaoVoz, { valor: "", onSalvar, rotulo: "Observação" })); });
    // g2-47: o mesmo ícone do BotaoDitar, com o nome do campo no aria-label
    expect(texto($("[data-ditar]"))).toBe("");
    expect($("[data-ditar]")!.getAttribute("aria-label")).toBe("Ditar: Observação");
    await clicar($("[data-ditar]"));
    await agir(() => ReconhecedorFalso.ultimo!.falar("dreno entupido"));
    expect($<HTMLTextAreaElement>("[data-observacao-voz] textarea")!.value).toBe("dreno entupido");
    expect(onSalvar).not.toHaveBeenCalled();
    await clicar($("[data-ditar]"));
    expect(onSalvar).toHaveBeenCalledWith("dreno entupido");
  });

  it("varredura do app (22/12): fechar o app no meio da digitação salva o texto (o celular sai da tela antes do campo)", async () => {
    const { ObservacaoVoz } = await import("@/components/tecnico/captura");
    const onSalvar = vi.fn();
    await act(async () => { root.render(createElement(ObservacaoVoz, { valor: "", onSalvar, rotulo: "Observação" })); });
    const ta = $<HTMLTextAreaElement>("[data-observacao-voz] textarea")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(ta, "serpentina com sujeira pesada");
      ta.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(onSalvar).not.toHaveBeenCalled();
    // o app sai da tela (bloqueio, troca de app, fechar): sem o "sair do campo"
    const vis = Object.getOwnPropertyDescriptor(Document.prototype, "visibilityState") ?? Object.getOwnPropertyDescriptor(document, "visibilityState");
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    try {
      await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    } finally {
      if (vis) Object.defineProperty(document, "visibilityState", vis); else delete (document as any).visibilityState;
    }
    expect(onSalvar).toHaveBeenCalledWith("serpentina com sujeira pesada");
    // e no pagehide (fechar a aba), sem gravar de novo o mesmo texto
    await act(async () => { window.dispatchEvent(new Event("pagehide")); });
    expect(onSalvar).toHaveBeenCalledTimes(1);
  });

  it("com gravação de áudio, o aviso de sem sinal oferece o áudio", async () => {
    const { ObservacaoVoz } = await import("@/components/tecnico/captura");
    (window as any).MediaRecorder = function () {};
    Object.defineProperty(window.navigator, "mediaDevices", { configurable: true, value: { getUserMedia: vi.fn() } });
    try {
      await act(async () => { root.render(createElement(ObservacaoVoz, { valor: "", onSalvar: vi.fn(), onAudio: vi.fn() })); });
      await clicar($("[data-ditar]"));
      await agir(() => ReconhecedorFalso.ultimo!.erro("network"));
      expect(texto($("[data-observacao-voz]"))).toContain("Sem sinal para ditar: grave um áudio ou digite.");
    } finally { delete (window as any).MediaRecorder; }
  });
});

describe("os campos de texto que ganharam o Ditar", () => {
  it.each([
    ["components/tecnico/comentarios.tsx", "setTexto(t.slice(0, TEXTO_MAX))"],
    ["components/tecnico/pausa.tsx", "setObservacao(t.slice(0, OBSERVACAO_MAX))"],
    ["components/tecnico/despesas.tsx", "setDescricao(t.slice(0, DESCRICAO_MAX))"],
    ["components/tecnico/porteiro.tsx", "setObservacao(t.slice(0, 2000))"],
    ["components/tecnico/porteiro.tsx", "setMotivo(t.slice(0, MAX_MOTIVO))"],
  ])("%s: %s", (arquivo, trecho) => {
    const fonte = readFileSync(arquivo, "utf8");
    expect(fonte).toContain(`<BotaoDitar valor=`);
    expect(fonte).toContain(trecho);
  });

  it("um jeito só: nenhum componente do app cria o reconhecimento de voz por conta própria", () => {
    for (const arquivo of ["comentarios", "pausa", "despesas", "porteiro", "execucao", "equipamento"]) {
      expect(readFileSync(`components/tecnico/${arquivo}.tsx`, "utf8"), arquivo).not.toMatch(/SpeechRecognition/);
    }
  });
});
