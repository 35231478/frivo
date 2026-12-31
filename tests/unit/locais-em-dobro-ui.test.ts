// @vitest-environment happy-dom
import { createElement } from "react";
import { act } from "react-dom/test-utils";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ refresh: vi.fn(), toast: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: h.refresh }) }));
vi.mock("@/components/ui/avisos", () => ({ toast: h.toast }));
import { JuntarLocais } from "@/components/localizacoes/juntar-locais";

const par = (id: string, extra = {}) => ({
  id, clienteId: `c${id}`, cliente: `Cliente ${id}`, endereco: "Rua Fictícia, 1 · Cidade", fica: "Matriz", ficaId: id,
  principal: { id: `p${id}`, nome: "Principal", usos: [] }, outro: { id, nome: "Matriz", usos: ["3 equipamentos"] }, contratos: [], ...extra,
});
let raiz: Root, casa: HTMLElement, pares: unknown[], deOutro: unknown[], postados: unknown[];
const $ = (s: string) => document.querySelector<HTMLElement>(s);
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  postados = []; deOutro = []; h.refresh.mockClear(); h.toast.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (_: string, o?: RequestInit) => {
    if (o?.method === "POST") { postados.push(JSON.parse(String(o.body))); return Response.json({ juntados: 1, naoJuntados: 0 }); }
    return Response.json({ pares, deOutro });
  }));
  casa = document.body.appendChild(document.createElement("div")); raiz = createRoot(casa);
});
afterEach(() => { act(() => raiz.unmount()); casa.remove(); vi.unstubAllGlobals(); });
const abrir = async (onFechar = vi.fn()) => { await act(async () => { raiz.render(createElement(JuntarLocais, { aberto: true, onFechar })); }); return onFechar; };

describe("juntar locais em dobro: a janela", () => {
  it("mostra o que cada local tem e quem fica; junta só os marcados", async () => {
    pares = [par("1"), par("2"), par("3", { fica: null, ficaId: null, principal: { id: "p3", nome: "Principal", usos: ["2 OS"] } })];
    const fechar = await abrir();
    expect($("[data-par='1']")!.textContent).toContain("Principal (sem registros)");
    expect($("[data-par='1']")!.textContent).toContain("Matriz (3 equipamentos)");
    expect($("[data-par='3']")).toBeNull();
    expect($("[data-pares-travados]")!.textContent).toContain("Cliente 3");
    await act(async () => $("[data-par='2'] input")!.click());
    expect($("[data-confirmar-juntar]")!.textContent).toBe("Juntar (1)");
    await act(async () => $("[data-confirmar-juntar]")!.click());
    expect(postados).toEqual([{ ids: ["1"] }]);
    expect(h.toast).toHaveBeenCalledWith("1 local em dobro resolvido.");
    expect(fechar).toHaveBeenCalled(); expect(h.refresh).toHaveBeenCalled();
  });
  it("diz que o contrato passa e lista, só para conferir, o local que parece de outro cliente", async () => {
    pares = [par("1", { contratos: ["CT-1"] }), par("2", { contratos: ["CT-2", "CT-3"] }), par("3")];
    deOutro = [{ id: "l9", nome: "Padaria Fictícia", clienteId: "c1", cliente: "Cliente 1", parece: { id: "c9", nome: "Padaria Fictícia Ltda" }, igual: true }];
    await abrir();
    expect($("[data-par='1'] [data-passa-contrato]")!.textContent).toBe("O contrato CT-1 passa para Matriz.");
    expect($("[data-par='2'] [data-passa-contrato]")!.textContent).toBe("Os contratos CT-2, CT-3 passam para Matriz.");
    expect($("[data-par='3'] [data-passa-contrato]")).toBeNull();
    expect($("[data-local-de-outro='l9']")!.textContent).toBe("Padaria FictíciaCadastrado em Cliente 1Nome igual ao cliente Padaria Fictícia Ltda");
    expect($("[data-local-de-outro='l9'] a")!.getAttribute("href")).toBe("/localizacoes/l9");
    expect($("[data-local-de-outro='l9'] input, [data-local-de-outro='l9'] button")).toBeNull();
  });
  it("nenhum em dobro: só diz isso", async () => {
    pares = [];
    await abrir();
    expect($("[data-sem-dobro]")!.textContent).toContain("Nenhum local em dobro.");
    expect($("[data-confirmar-juntar]")).toBeNull();
  });
});
