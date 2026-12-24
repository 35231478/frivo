// @vitest-environment happy-dom
/** NOVA OS, emergência: "Urgente: agendar para agora" e os livres e perto com um toque (components/os/nova/quem-esta-livre) */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QuemEstaLivre } from "@/components/os/nova/quem-esta-livre";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, caixa: HTMLDivElement;
const urls: string[] = [];
let resposta: unknown;
beforeEach(() => {
  urls.length = 0; resposta = { livres: 1, opcoes: [{ id: "t1", nome: "Rita", texto: "Livre, a 2,3 km", livre: true, km: 2.3, noDia: 1 }] };
  vi.stubGlobal("fetch", vi.fn(async (u: string) => { urls.push(String(u)); return new Response(JSON.stringify(resposta), { status: 200 }); }));
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });
const $ = (s: string) => caixa.querySelector<HTMLElement>(s);
const montar = async (extra: object = {}) => {
  const p = { quando: "2027-03-15T12:00:00.000Z", tipoOsId: "tp", unidadeId: "un", duracaoMin: "60", escolhido: false, urgente: false, onAgora: vi.fn(), onEscolher: vi.fn(), ...extra };
  await act(async () => { root.render(createElement(QuemEstaLivre, p)); });
  await act(async () => { await new Promise((r) => setTimeout(r, 350)); });
  return p;
};

it("mostra os livres com o motivo e escolhe em um toque; escolhido, some", async () => {
  const p = await montar();
  expect(urls[0]).toContain("tipo=tp&unidade=un&duracao=60");
  expect(caixa.textContent).toContain("Livre, a 2,3 km");
  expect($("[data-agendar-agora]")).toBeNull();
  act(() => $('[data-escolher-livre="t1"]')!.click());
  expect(p.onEscolher).toHaveBeenCalledWith("t1");
  await montar({ escolhido: true });
  expect($("[data-quem-esta-livre]")).toBeNull();
});

it("urgente: um toque põe para agora, no próximo quarto de hora; sem ninguém livre, diz isso", async () => {
  resposta = { livres: 0, opcoes: [{ id: "t2", nome: "João", texto: "Ocupado: OS-0001 às 09:00", livre: false, km: 1, noDia: 3 }] };
  const p = await montar({ urgente: true });
  act(() => $("[data-agendar-agora]")!.click());
  const iso = p.onAgora.mock.calls[0][0] as string;
  expect(Date.parse(iso) % (15 * 60_000)).toBe(0);
  expect(Date.parse(iso) - Date.now()).toBeLessThanOrEqual(15 * 60_000);
  expect(caixa.textContent).toContain("Ninguém livre neste horário.");
});

it("sem data ou sem tipo de OS, não pergunta", async () => {
  await montar({ quando: "" }); await montar({ tipoOsId: "" });
  expect(urls).toHaveLength(0);
});
