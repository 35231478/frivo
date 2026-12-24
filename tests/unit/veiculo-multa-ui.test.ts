// @vitest-environment happy-dom
/** Multa no documento do veículo: a consulta de quem usava o veículo não desfaz a data e a hora mudadas enquanto ela não voltava. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MultaDoDocumento } from "@/components/veiculos/multa-do-documento";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const COLABORADORES = [{ id: "t1", nome: "Rafael Teste" }, { id: "t2", nome: "Bruna Teste" }];
const uso = (tecnicoId: string, nome: string) => ({ ok: true, json: async () => ({ quem: { tecnicoId, nome, certeza: "uso", motivo: "usou o veículo no dia" } }) });

describe("multa do documento", () => {
  it("vale a última consulta: a primeira, que voltou depois, não muda a hora nem o condutor", async () => {
    const pedidos: { url: string; responder: (r: unknown) => void }[] = [];
    vi.stubGlobal("fetch", vi.fn((url: string) => new Promise((responder) => pedidos.push({ url, responder }))));
    const visto = { infracaoEm: "2026-12-22", condutorId: "" };
    function Tela() {
      const [m, setM] = useState(visto);
      return createElement(MultaDoDocumento, { veiculoId: "v1", ...m, colaboradores: COLABORADORES, onMudar: (x) => setM((a) => Object.assign(visto, { ...a, ...x }) && { ...a, ...x }) });
    }
    const el = document.body.appendChild(document.createElement("div"));
    root = createRoot(el);
    await act(async () => { root!.render(createElement(Tela)); });
    const hora = async (v: string) => act(async () => {
      const i = el.querySelector<HTMLInputElement>('input[placeholder="hh:mm"]')!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(i, v);
      i.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await hora("08:00"); await hora("14:30");
    expect(pedidos.map((p) => decodeURIComponent(p.url.split("em=")[1]))).toEqual(["2026-12-22T08:00", "2026-12-22T14:30"]);

    await act(async () => { pedidos[1].responder(uso("t2", "Bruna Teste")); });
    await act(async () => { pedidos[0].responder(uso("t1", "Rafael Teste")); });
    expect(visto).toEqual({ infracaoEm: "2026-12-22T14:30", condutorId: "t2" });
    expect(el.querySelector("[data-condutor-achado]")?.textContent).toContain("Bruna Teste");
  });
});
