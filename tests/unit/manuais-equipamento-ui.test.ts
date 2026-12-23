// @vitest-environment happy-dom
/**
 * Frivo IA › manuais, na ficha do equipamento do app do técnico: o código digitado volta com a linha do manual e o
 * link do documento e da página (que abre o arquivo); sem manual, diz que não tem e oferece enviar (com a permissão)
 * ou pedir ao escritório; elétrico, gás e pressão levam o aviso; sem sinal, a mensagem curta. A regra no servidor está
 * em manuais-equipamento-pg.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ManuaisDoEquipamento, MSG_PECA_ESCRITORIO, MSG_SEM_SINAL_MANUAL } from "@/components/tecnico/manuais-equipamento";
import { BYTES_PARTE, MSG, type RespostaManual } from "@/lib/manuais/regras";
import { enviarManualDaTela, novoEnvio, problemaDoArquivo } from "@/lib/manuais/enviar";
import { ManuaisClient } from "@/components/equipamentos/manuais-client";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }), usePathname: () => "/equipamentos/manuais", useSearchParams: () => new URLSearchParams() }));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let caixa: HTMLDivElement; let root: Root;
beforeEach(() => { caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa); });
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; vi.restoreAllMocks(); });

const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const montar = async (podeEnviar = true) => {
  await act(async () => { root.render(createElement(ManuaisDoEquipamento, { equipamentoId: "eq1", marca: "LG", modelo: "ATNQ24GPLE7", podeEnviar })); });
};
const perguntar = async (texto: string) => {
  const campo = caixa.querySelector<HTMLInputElement>("[data-manual-campo]")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, texto);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => { caixa.querySelector<HTMLFormElement>("[data-manual-pergunta]")!.requestSubmit(); });
  await esperar();
};
const responder = (r: Partial<RespostaManual>) => {
  const corpo: RespostaManual = { tipo: "codigo", mensagem: null, codigos: [], trechos: [], manuais: [], perigoso: false, ...r };
  const f = vi.fn(async () => ({ ok: true, status: 200, json: async () => corpo }));
  (globalThis as any).fetch = f;
  return f;
};

/** O XMLHttpRequest simulado: cada pedido avisa metade e tudo do que subiu e recebe a resposta dada (null = caiu) */
const xhrAntes = globalThis.XMLHttpRequest;
afterEach(() => { (globalThis as any).XMLHttpRequest = xhrAntes; });
type Pedido = { url: string; corpo: any };
function simularEnvio(responda: (p: Pedido, n: number) => { status: number; corpo: unknown } | null, demoraMs = 0) {
  const pedidos: Pedido[] = [];
  (globalThis as any).XMLHttpRequest = class {
    upload: any = {}; onload: any; onerror: any; status = 0; responseText = ""; url = "";
    open(_m: string, url: string) { this.url = url; }
    setRequestHeader() {}
    send(corpo: any) {
      const p = { url: this.url, corpo };
      pedidos.push(p);
      setTimeout(() => {
        const total = corpo instanceof Blob ? corpo.size : 1000;
        this.upload.onprogress?.({ loaded: Math.floor(total / 2) });
        const r = responda(p, pedidos.length);
        if (!r) { this.onerror?.(); return; }
        this.upload.onprogress?.({ loaded: total });
        this.status = r.status; this.responseText = JSON.stringify(r.corpo);
        this.onload?.();
      }, demoraMs);
    }
  };
  return pedidos;
}
const arquivoPdf = (bytes: number, nome = "vrf.pdf") => {
  const b = new Uint8Array(bytes); b.set([0x25, 0x50, 0x44, 0x46, 0x2d]);
  return new File([b], nome, { type: "application/pdf" });
};

const FONTE = { manualId: "m1", nome: "Cassete ATNQ", tipo: "PDF" as const, pagina: 7, href: "/api/manuais/m1/arquivo?inline=1#page=7" };

const MANUAL = {
  id: "m1", marca: "LG", modelo: null, tipo: "PDF" as const, nome: "Cassete ATNQ", arquivoNome: "c.pdf", arquivoTamanho: 22 * 1024 * 1024,
  paginas: 640, codigos: 48, situacao: "PRONTO", criadoEm: "2026-12-20T12:00:00.000Z", criadoPor: "Marina Alves",
};

describe("manuais na ficha do equipamento", () => {
  it("'E4 neste cassete': a linha do manual e o link do documento e da página", async () => {
    const f = responder({ codigos: [{ codigo: "E4", descricao: "Falha no sensor da serpentina.", causa: "Sensor solto.", solucao: "Conferir o conector.", fonte: FONTE }] });
    await montar();
    await perguntar("E4 neste cassete");
    expect(f).toHaveBeenCalledWith("/api/manuais/perguntar", expect.objectContaining({ method: "POST", body: JSON.stringify({ equipamentoId: "eq1", pergunta: "E4 neste cassete" }) }));
    const cartao = caixa.querySelector("[data-manual-codigo='E4']")!;
    expect(cartao.textContent).toContain("E4 · Falha no sensor da serpentina.");
    expect(cartao.textContent).toContain("Causa: Sensor solto.");
    expect(cartao.textContent).toContain("Solução: Conferir o conector.");
    const link = cartao.querySelector<HTMLAnchorElement>("[data-manual-fonte]")!;
    expect(link.textContent).toBe("Cassete ATNQ, p. 7");
    expect(link.getAttribute("href")).toBe("/api/manuais/m1/arquivo?inline=1#page=7");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(caixa.querySelector("[data-manual-literal]")).not.toBeNull();
    expect(caixa.querySelector("[data-manual-perigoso]")).toBeNull();
  });

  it("o trecho literal da página, com o link", async () => {
    responder({ tipo: "trecho", trechos: [{ texto: "Lave o filtro com água corrente.", fonte: { ...FONTE, pagina: 9, href: "/api/manuais/m1/arquivo?inline=1#page=9" } }] });
    await montar();
    await perguntar("limpeza do filtro");
    expect(caixa.querySelector("blockquote")!.textContent).toBe("Lave o filtro com água corrente.");
    expect(caixa.querySelector("[data-manual-fonte='9']")!.textContent).toBe("Cassete ATNQ, p. 9");
  });

  it("sem manual: diz que não tem e oferece enviar; sem permissão, pede ao escritório", async () => {
    responder({ tipo: "sem_manual", mensagem: MSG.semManual });
    await montar(true);
    await perguntar("E4");
    expect(caixa.textContent).toContain(MSG.semManual);
    expect(caixa.querySelector("[data-manual-enviar]")!.textContent).toBe("Enviar manual LG");
    expect(caixa.querySelector<HTMLInputElement>("[data-manual-arquivo]")!.accept).toContain(".pdf");

    act(() => root.unmount()); root = createRoot(caixa);
    responder({ tipo: "sem_manual", mensagem: MSG.semManual });
    await montar(false);
    await perguntar("E4");
    expect(caixa.querySelector("[data-manual-enviar]")).toBeNull();
    expect(caixa.querySelector("[data-manual-pedir]")!.textContent).toBe(MSG_PECA_ESCRITORIO);
  });

  it("enviar o manual pelo app: marca e modelo do equipamento, e a pergunta roda de novo", async () => {
    const chamadas: any[] = [];
    (globalThis as any).fetch = vi.fn(async (url: string, init: any) => {
      chamadas.push({ url, init });
      const achou = pedidos.length > 0;
      return { ok: true, status: 200, json: async () => (achou
        ? { tipo: "codigo", mensagem: null, codigos: [{ codigo: "E4", descricao: "Falha no sensor.", causa: null, solucao: null, fonte: FONTE }], trechos: [], manuais: [], perigoso: false }
        : { tipo: "sem_manual", mensagem: MSG.semManual, codigos: [], trechos: [], manuais: [], perigoso: false }) };
    });
    const pedidos = simularEnvio(() => ({ status: 201, corpo: { manuais: [{ id: "m1" }] } }));
    await montar(true);
    await perguntar("E4");
    const entrada = caixa.querySelector<HTMLInputElement>("[data-manual-arquivo]")!;
    const arquivo = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])], "manual.pdf", { type: "application/pdf" });
    Object.defineProperty(entrada, "files", { value: [arquivo] });
    await act(async () => { entrada.dispatchEvent(new Event("change", { bubbles: true })); });
    await esperar(); await esperar();
    expect(pedidos.map((p) => p.url)).toEqual(["/api/manuais"]);
    const form = pedidos[0].corpo as FormData;
    expect([form.get("marca"), form.get("modelo"), (form.get("arquivo") as File).name]).toEqual(["LG", "ATNQ24GPLE7", "manual.pdf"]);
    expect(caixa.querySelector("[data-manual-codigo='E4']")).not.toBeNull();
  });

  it("PDF grande: em partes, com a barra subindo; a internet cai e continua da parte que faltou, com o mesmo id", async () => {
    let cair = true;
    const pedidos = simularEnvio((p) => {
      if (p.url === "/api/manuais/concluir") return { status: 201, corpo: { manuais: [{ id: "m1" }] } };
      return cair && p.url.includes("parte=1") ? null : { status: 200, corpo: { recebida: 0 } };
    });
    const e = novoEnvio(arquivoPdf(BYTES_PARTE * 2 + 10), "LG", "Multi V");
    const visto: unknown[] = [];
    expect(await enviarManualDaTela(e, (a) => visto.push(a), 0)).toEqual({ ok: false, erro: MSG.parou, tentar: true });
    expect(pedidos.filter((p) => p.url.includes("parte=1"))).toHaveLength(3);
    cair = false; pedidos.length = 0;
    expect(await enviarManualDaTela(e, (a) => visto.push(a), 0)).toMatchObject({ ok: true, dados: { manuais: [{ id: "m1" }] } });
    expect(pedidos.map((p) => new URL(p.url, "http://x").searchParams.get("parte"))).toEqual(["1", "2", null]);
    expect(pedidos.slice(0, 2).map((p) => p.corpo.size)).toEqual([BYTES_PARTE, 10]);
    expect(JSON.parse(pedidos[2].corpo)).toEqual({ envio: e.envio, partes: 3, nomeArquivo: "vrf.pdf", marca: "LG", modelo: "Multi V" });
    expect(visto.at(-1)).toBe("lendo");
    const numeros = visto.slice(-6).filter((v): v is number => typeof v === "number");
    expect(numeros).toEqual([...numeros].sort((a, b) => a - b));
    expect(Math.max(...numeros)).toBeLessThan(100);
  });

  it("recusa antes de gastar a internet: acima de 50 MB, planilha, tabela grande e outro formato", async () => {
    const comTamanho = (f: File, size: number) => Object.defineProperty(f, "size", { value: size });
    expect(await problemaDoArquivo(comTamanho(arquivoPdf(100), 50 * 1024 * 1024 + 1))).toBe(MSG.pdfGrande);
    expect(await problemaDoArquivo(comTamanho(arquivoPdf(100), 50 * 1024 * 1024))).toBeNull();
    expect(await problemaDoArquivo(new File(["x"], "codigos.xlsx"))).toBe(MSG.planilha);
    expect(await problemaDoArquivo(new File(["x"], "foto.png"))).toBe(MSG.tipo);
    expect(await problemaDoArquivo(comTamanho(new File(["a;b"], "c.csv"), 600 * 1024))).toBe(MSG.tabelaGrande);
  });

  it("a tela do escritório: escolhe arrastando, mostra a barra, e nenhum custo em dólar", async () => {
    simularEnvio(() => ({ status: 201, corpo: { manuais: [{ ...MANUAL, id: "m2", nome: "Chiller" }] } }), 60);
    await act(async () => { root.render(createElement(ManuaisClient, { inicial: [MANUAL], podeEnviar: true, podeExcluir: true })); });
    const area = caixa.querySelector("[data-escolher-anexos]")!;
    expect(area.textContent).toBe("Arraste o arquivo aqui ou clique para escolherPDF até 50 MB ou tabela em CSV");
    expect(caixa.querySelector<HTMLInputElement>("[data-input-anexos]")!.className).toBe("sr-only");
    const soltar = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(soltar, "dataTransfer", { value: { files: [arquivoPdf(2000, "chiller.pdf")] } });
    await act(async () => { area.dispatchEvent(soltar); });
    expect(caixa.querySelector("[data-lista-anexos]")!.textContent).toContain("chiller.pdf");
    const enviar = () => act(async () => { caixa.querySelector<HTMLFormElement>("[data-manuais-envio]")!.requestSubmit(); });
    await enviar();
    expect(caixa.querySelector("[data-manual-erro]")!.textContent).toBe(MSG.marca);
    const marca = caixa.querySelector<HTMLInputElement>("[data-manual-marca]")!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(marca, "Trane"); marca.dispatchEvent(new Event("input", { bubbles: true })); });
    await enviar();
    expect(caixa.querySelector("[role='progressbar']")).not.toBeNull();
    await act(async () => { await new Promise((r) => setTimeout(r, 120)); });
    expect([...caixa.querySelectorAll("[data-manual]")].map((l) => l.getAttribute("data-manual"))).toEqual(["m2", "m1"]);
    expect(caixa.querySelector("[data-escolher-anexos]")).not.toBeNull();
    expect(document.body.textContent).not.toMatch(/US\$|custo|dólar/i);
  });

  it("elétrico, gás ou pressão: o aviso fixo; o código que não está: abrir o manual", async () => {
    responder({ tipo: "nao_achou", mensagem: "Os manuais enviados não trazem isto.", perigoso: true, manuais: [{ id: "m1", nome: "Cassete ATNQ", href: "/api/manuais/m1/arquivo?inline=1" }] });
    await montar();
    await perguntar("como recarregar o gás");
    expect(caixa.querySelector("[data-manual-perigoso]")!.textContent).toBe(MSG.perigoso);
    expect(caixa.querySelector<HTMLAnchorElement>("[data-manual-abrir='m1']")!.textContent).toBe("Abrir Cassete ATNQ");
    expect(caixa.querySelector("[data-manual-literal]")).toBeNull();
  });

  it("sem sinal ou campo vazio: a mensagem curta, sem chamar o servidor", async () => {
    const f = responder({});
    await montar();
    await perguntar("   ");
    expect(caixa.querySelector("[data-manual-erro]")!.textContent).toBe(MSG.perguntaVazia);
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    await perguntar("E4");
    expect(caixa.querySelector("[data-manual-erro]")!.textContent).toBe(MSG_SEM_SINAL_MANUAL);
    expect(f).not.toHaveBeenCalled();
  });
});
