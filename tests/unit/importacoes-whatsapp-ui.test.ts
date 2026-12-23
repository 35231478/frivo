// @vitest-environment happy-dom
/**
 * IMPORTAÇÕES › entrada pelo WhatsApp — o botão "Mandar para Importações" num DOM de verdade: manda, troca pelo link do
 * documento na fila, avisa quando já estava e mostra a recusa do servidor sem sumir com o botão.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const avisos = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast }));

let caixa: HTMLDivElement;
let root: Root;
let resposta: { status: number; corpo: unknown };
const chamadas: string[] = [];
beforeEach(() => {
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  chamadas.length = 0;
  avisos.toast.mockClear();
  globalThis.fetch = vi.fn(async (url: string, init?: RequestInit) => {
    chamadas.push(`${init?.method ?? "GET"} ${url}`);
    return new Response(JSON.stringify(resposta.corpo), { status: resposta.status, headers: { "Content-Type": "application/json" } });
  }) as any;
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); });

async function montar() {
  const { MandarParaImportacoes } = await import("@/components/atendimento/mandar-importacoes");
  await act(async () => { root.render(createElement(MandarParaImportacoes, { mensagemId: "m1" })); });
}
const clicar = () => act(async () => { (caixa.querySelector("[data-mandar-importacoes]") as HTMLButtonElement).click(); await new Promise((r) => setTimeout(r, 0)); });

describe("Mandar para Importações", () => {
  it("manda e troca o botão pelo link do documento na fila", async () => {
    await montar();
    resposta = { status: 201, corpo: { id: "doc9", repetido: false, lido: true } };
    await clicar();
    expect(chamadas).toEqual(["POST /api/atendimento/mensagens/m1/importacoes"]);
    expect(avisos.toast).toHaveBeenLastCalledWith("Foi para Importações. Confira lá antes de lançar.");
    expect(caixa.querySelector("[data-mandar-importacoes]")).toBeNull();
    expect(caixa.querySelector("[data-ver-importacoes]")!.getAttribute("href")).toBe("/financeiro/importacoes?aba=pendentes&doc=doc9");
  });

  it("já estava na fila: avisa e mostra o link", async () => {
    await montar();
    resposta = { status: 200, corpo: { id: "doc9", repetido: true, lido: false } };
    await clicar();
    expect(avisos.toast).toHaveBeenLastCalledWith("Este arquivo já estava em Importações.");
    expect(caixa.querySelector("[data-ver-importacoes]")).not.toBeNull();
  });

  it("a recusa do servidor aparece e o botão fica para tentar de novo", async () => {
    await montar();
    resposta = { status: 409, corpo: { erro: "O arquivo desta mensagem não está disponível. Peça para enviar de novo." } };
    await clicar();
    expect(avisos.toast).toHaveBeenLastCalledWith("O arquivo desta mensagem não está disponível. Peça para enviar de novo.", "erro");
    expect((caixa.querySelector("[data-mandar-importacoes]") as HTMLButtonElement).disabled).toBe(false);
  });
});
