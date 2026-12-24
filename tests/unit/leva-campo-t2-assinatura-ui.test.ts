// @vitest-environment happy-dom
/**
 * Leva de campo 05/12, T2 (22) — Perfil › "Minha assinatura": o colaborador desenha uma vez, vê a que está gravada e
 * refaz quando quiser. O react-signature-canvas é trocado por um quadro falso (o happy-dom não desenha canvas).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const quadro = vi.hoisted(() => ({ dados: [] as unknown[][], props: null as any }));
vi.mock("react-signature-canvas", async () => {
  const React = await import("react");
  class QuadroFalso extends React.Component<any> {
    canvas: HTMLCanvasElement | null = null;
    componentDidMount() { quadro.props = this.props; }
    getCanvas() { return this.canvas!; }
    isEmpty() { return quadro.dados.length === 0; }
    clear() { quadro.dados = []; }
    toData() { return quadro.dados; }
    fromData(d: unknown[][]) { quadro.dados = d; }
    render() { return React.createElement("canvas", { ...this.props.canvasProps, ref: (c: HTMLCanvasElement | null) => { this.canvas = c; } }); }
  }
  return { default: QuadroFalso };
});
const ASSINATURA = `data:image/png;base64,${"A".repeat(200)}`;
const NOVA = `data:image/png;base64,${"B".repeat(200)}`;
vi.mock("@/lib/assinatura-quadro", async (orig) => ({ ...(await orig<typeof import("@/lib/assinatura-quadro")>()), exportarAssinatura: () => NOVA }));
const avisos = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/avisos", () => ({ toast: avisos.toast, confirmar: vi.fn(async () => true) }));

let root: Root; let caixa: HTMLDivElement;
let atual: string | null; let respostaPut: { status: number; corpo: unknown };
const chamadas: { metodo: string; corpo: any }[] = [];
beforeEach(() => {
  atual = null; respostaPut = { status: 200, corpo: { ok: true } }; chamadas.length = 0; quadro.dados = []; avisos.toast.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ metodo, corpo: init.body ? JSON.parse(String(init.body)) : null });
    if (metodo === "GET") return new Response(JSON.stringify({ assinatura: atual }), { status: 200 });
    return new Response(JSON.stringify(respostaPut.corpo), { status: respostaPut.status });
  }));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function montar() {
  const { MinhaAssinatura } = await import("@/components/tecnico/minha-assinatura");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(MinhaAssinatura)); });
  await esperar();
}
const assinarNoQuadro = async () => { quadro.dados = [[{ x: 10, y: 10 }, { x: 40, y: 30 }]]; await act(async () => { quadro.props.onEnd(); }); };

describe("T2 (22): Minha assinatura", () => {
  it("sem assinatura: o quadro; salvar só depois de assinar; grava a do PRÓPRIO colaborador e mostra a gravada", async () => {
    await montar();
    expect($("[data-quadro-minha-assinatura]")).toBeTruthy();
    expect($<HTMLButtonElement>("[data-salvar-minha-assinatura]")!.disabled).toBe(true);
    await assinarNoQuadro();
    expect($<HTMLButtonElement>("[data-salvar-minha-assinatura]")!.disabled).toBe(false);
    await clicar($("[data-salvar-minha-assinatura]"));
    expect(chamadas.at(-1)).toEqual({ metodo: "PUT", corpo: { assinatura: NOVA } });
    expect($<HTMLImageElement>("[data-assinatura-atual]")!.getAttribute("src")).toBe(NOVA);
    expect(avisos.toast).toHaveBeenCalledWith("Assinatura salva.");
  });

  it("com assinatura: mostra a gravada; 'Refazer' abre o quadro (com Cancelar); o servidor recusa → o motivo aparece", async () => {
    atual = ASSINATURA;
    await montar();
    expect($<HTMLImageElement>("[data-assinatura-atual]")!.getAttribute("src")).toBe(ASSINATURA);
    expect(document.body.textContent).toContain("Executado por");
    await clicar($("[data-refazer-assinatura]"));
    expect($("[data-quadro-minha-assinatura]")).toBeTruthy();
    await clicar([...document.querySelectorAll("[data-quadro-minha-assinatura] button")].find((b) => b.textContent === "Cancelar")!);
    expect($<HTMLImageElement>("[data-assinatura-atual]")!.getAttribute("src")).toBe(ASSINATURA);
    await clicar($("[data-refazer-assinatura]"));
    await assinarNoQuadro();
    respostaPut = { status: 400, corpo: { erro: "Assine no quadro." } };
    await clicar($("[data-salvar-minha-assinatura]"));
    expect($("[data-erro-minha-assinatura]")!.textContent).toBe("Assine no quadro.");
    expect($("[data-assinatura-atual]")).toBeNull();
  });

  it("g4-35: sem sinal ao salvar, o texto verdadeiro (nada foi para a fila) e o desenho fica, também ao sair e voltar", async () => {
    (await import("@/components/tecnico/minha-assinatura")).esquecerRascunhoAssinatura();
    await montar();
    await assinarNoQuadro();
    const comSinal = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
      if (String(init.method ?? "GET") === "PUT") throw new TypeError("Failed to fetch");
      return (comSinal as typeof fetch)(url, init);
    }));
    await clicar($("[data-salvar-minha-assinatura]"));
    expect($("[data-erro-minha-assinatura]")!.textContent).toBe("Sem sinal. Tente de novo quando o sinal voltar.");
    expect(quadro.dados.length).toBe(1);
    expect($<HTMLButtonElement>("[data-salvar-minha-assinatura]")!.disabled).toBe(false);
    // Saiu da tela e voltou: o quadro novo começa vazio e recebe o desenho guardado
    act(() => root.unmount()); caixa.remove();
    quadro.dados = [];
    vi.stubGlobal("fetch", comSinal);
    await montar();
    expect(quadro.dados).toEqual([[{ x: 10, y: 10 }, { x: 40, y: 30 }]]);
    expect($<HTMLButtonElement>("[data-salvar-minha-assinatura]")!.disabled).toBe(false);
    await clicar($("[data-salvar-minha-assinatura]"));
    expect(chamadas.at(-1)).toEqual({ metodo: "PUT", corpo: { assinatura: NOVA } });
    // Salva: o rascunho some (abrir de novo mostra a gravada, sem desenho guardado)
    act(() => root.unmount()); caixa.remove();
    quadro.dados = [];
    atual = null;
    await montar();
    expect(quadro.dados).toEqual([]);
    expect($<HTMLButtonElement>("[data-salvar-minha-assinatura]")!.disabled).toBe(true);
  });

  it("g4-36: sem sinal para mostrar a assinatura: \"Sem sinal.\" (o mesmo nome do resto do app) e Tentar de novo", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await montar();
    expect($("[data-minha-assinatura-erro]")!.textContent).toContain("Sem sinal.");
    expect($("[data-minha-assinatura-erro] button")!.textContent).toContain("Tentar de novo");
  });
});
