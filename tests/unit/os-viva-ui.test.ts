// @vitest-environment happy-dom
/**
 * A OS ABERTA SE ATUALIZA SOZINHA, sem apagar o que a pessoa está digitando:
 *  - sem nada em uso, a mudança entra na próxima pergunta; sem mudança, nada acontece;
 *  - com um campo em uso, um texto ainda não gravado ou uma janela aberta, a mudança espera e entra ao terminar;
 *  - a gaveta "Editar OS" aberta: o campo intocado acompanha o que está gravado e o digitado fica.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { INTERVALO_ESPERA_MS, INTERVALO_OS_MS, useOsViva } from "@/components/os/ficha/usar-os-viva";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, caixa: HTMLDivElement, versao = "v1";
const atualizar = vi.fn();

function Tela({ inicial }: { inicial: string }) {
  const [texto, setTexto] = useState("");
  const espera = useOsViva({ osId: "os1", versao: inicial, atualizar });
  return createElement("div", null,
    createElement("textarea", { value: texto, onChange: (e: any) => setTexto(e.target.value) }),
    createElement("p", { id: "espera" }, espera ? "espera" : ""));
}
const montar = (v = "v1") => act(async () => { root.render(createElement(Tela, { inicial: v })); });
const passar = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const campo = () => caixa.querySelector("textarea")!;
const digitar = (v: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(campo(), v);
  campo().dispatchEvent(new Event("input", { bubbles: true }));
});
const esperando = () => caixa.querySelector("#espera")!.textContent === "espera";

beforeEach(async () => {
  versao = "v1"; atualizar.mockClear();
  vi.useFakeTimers();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ versao }), { status: 200 })));
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await montar();
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.querySelectorAll("[role=dialog]").forEach((e) => e.remove()); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("OS aberta — atualiza sozinha", () => {
  it("sem mudança não relê; com mudança relê uma vez só", async () => {
    await passar(INTERVALO_OS_MS * 2);
    expect(atualizar).not.toHaveBeenCalled();
    versao = "v2";
    await passar(INTERVALO_OS_MS * 3);
    expect(atualizar).toHaveBeenCalledTimes(1);
    expect(esperando()).toBe(false);
  });

  it("texto digitado e ainda não gravado: espera, mesmo fora do campo; apagado o texto, a mudança entra", async () => {
    await act(async () => { campo().focus(); });
    await digitar("Trocar o filtro");
    await act(async () => { campo().blur(); });
    versao = "v2";
    await passar(INTERVALO_OS_MS * 2);
    expect(atualizar).not.toHaveBeenCalled();
    expect(esperando()).toBe(true);
    expect(campo().value).toBe("Trocar o filtro");
    await digitar("");
    await passar(INTERVALO_ESPERA_MS);
    expect(atualizar).toHaveBeenCalledTimes(1);
    expect(esperando()).toBe(false);
  });

  it("campo em uso (só com o cursor nele): espera até sair", async () => {
    await act(async () => { campo().focus(); });
    versao = "v2";
    await passar(INTERVALO_OS_MS);
    expect(atualizar).not.toHaveBeenCalled();
    await act(async () => { campo().blur(); });
    await passar(INTERVALO_ESPERA_MS);
    expect(atualizar).toHaveBeenCalledTimes(1);
  });

  it("janela aberta: espera fechar; o Salvar que já trouxe a versão nova tira o aviso sem reler de novo", async () => {
    const janela = document.createElement("div"); janela.setAttribute("role", "dialog");
    janela.getClientRects = () => [{}] as any; document.body.appendChild(janela);
    versao = "v2";
    await passar(INTERVALO_OS_MS);
    expect(atualizar).not.toHaveBeenCalled();
    expect(esperando()).toBe(true);
    await montar("v2");
    expect(esperando()).toBe(false);
    janela.remove();
    await passar(INTERVALO_OS_MS);
    expect(atualizar).not.toHaveBeenCalled();
  });

  it("sem rede, tenta de novo na próxima volta", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new Error("sem rede"));
    versao = "v2";
    await passar(INTERVALO_OS_MS);
    expect(atualizar).not.toHaveBeenCalled();
    await passar(INTERVALO_OS_MS);
    expect(atualizar).toHaveBeenCalledTimes(1);
  });
});
