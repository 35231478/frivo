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
import { MSG, type RespostaManual } from "@/lib/manuais/regras";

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

const FONTE = { manualId: "m1", nome: "Cassete ATNQ", tipo: "PDF" as const, pagina: 7, href: "/api/manuais/m1/arquivo?inline=1#page=7" };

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
      if (url === "/api/manuais") return { ok: true, status: 201, json: async () => ({ manuais: [{ id: "m1" }] }) };
      const achou = chamadas.some((c) => c.url === "/api/manuais");
      return { ok: true, status: 200, json: async () => (achou
        ? { tipo: "codigo", mensagem: null, codigos: [{ codigo: "E4", descricao: "Falha no sensor.", causa: null, solucao: null, fonte: FONTE }], trechos: [], manuais: [], perigoso: false }
        : { tipo: "sem_manual", mensagem: MSG.semManual, codigos: [], trechos: [], manuais: [], perigoso: false }) };
    });
    await montar(true);
    await perguntar("E4");
    const entrada = caixa.querySelector<HTMLInputElement>("[data-manual-arquivo]")!;
    const arquivo = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])], "manual.pdf", { type: "application/pdf" });
    Object.defineProperty(entrada, "files", { value: [arquivo] });
    await act(async () => { entrada.dispatchEvent(new Event("change", { bubbles: true })); });
    await esperar(); await esperar();
    const envio = chamadas.find((c) => c.url === "/api/manuais")!;
    const form = envio.init.body as FormData;
    expect([form.get("marca"), form.get("modelo"), (form.get("arquivo") as File).name]).toEqual(["LG", "ATNQ24GPLE7", "manual.pdf"]);
    expect(caixa.querySelector("[data-manual-codigo='E4']")).not.toBeNull();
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
