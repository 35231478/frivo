// @vitest-environment happy-dom
/** VISITA QUE ESTOUROU O HORÁRIO: a regra (lib/despacho/empurrar) e a janela (components/linha-do-tempo/empurrar-seguintes) */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { empurrar } from "@/lib/despacho/empurrar";
import { EmpurrarSeguintes } from "@/components/linha-do-tempo/empurrar-seguintes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const aqui = { lat: -23.5, lng: -46.6 };
const v = (id: string, inicioMin: number, duracaoMin: number | null = 60, local = aqui) => ({ id, inicioMin, duracaoMin, local });

describe("a regra", () => {
  it("empurra em cadeia, de 15 em 15; o vão absorve; o que já cabe não muda", () => {
    const r = empurrar({ terminaMin: 670, local: aqui, seguintes: [v("b", 690), v("a", 630), v("c", 960)], fimExpediente: 1080 });
    expect(r).toEqual([{ id: "a", de: 630, para: 675, fora: false }, { id: "b", de: 690, para: 735, fora: false }]);
    expect(empurrar({ terminaMin: 620, local: aqui, seguintes: [v("a", 630)], fimExpediente: null })).toEqual([]);
  });
  it("conta o deslocamento e marca a que termina depois do expediente; sem hora no dia, fica de fora", () => {
    const longe = { lat: -23.6, lng: -46.6 }; // ~11 km
    const [a] = empurrar({ terminaMin: 1000, local: aqui, seguintes: [v("a", 990, 60, longe)], fimExpediente: 1080 });
    expect(a.para).toBeGreaterThan(1015);
    expect(a.fora).toBe(true);
    expect(empurrar({ terminaMin: 1430, local: aqui, seguintes: [v("a", 1000), v("b", 1100)], fimExpediente: 1080 }).map((x) => x.id)).toEqual([]);
  });
});

describe("a janela", () => {
  let root: Root, caixa: HTMLDivElement;
  afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); });
  const $ = (s: string) => document.querySelector<HTMLElement>(s);
  const clicar = (el: HTMLElement | null) => act(async () => { el!.click(); for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
  it("dois toques: a hora antiga e a nova à vista; a desmarcada fica como está", async () => {
    const posts: any[] = [], urls: string[] = [];
    const atraso = { tecnicoId: "t1", tecnico: "Rita", os: "OS-0001", alemMin: 70, visitas: [{ id: "a", os: "OS-0002", cliente: "Loja (fictícia)", de: "10:30", para: "11:15", fora: false }, { id: "b", os: "OS-0003", cliente: "Hotel (fictício)", de: "17:00", para: "17:45", fora: true }] };
    vi.stubGlobal("fetch", vi.fn(async (u: string, init?: RequestInit) => {
      urls.push(String(u));
      if (init?.method === "POST") { posts.push(JSON.parse(String(init.body))); return new Response(JSON.stringify({ itens: [{ os: "OS-0002", ok: true, avisado: true }] }), { status: 200 }); }
      return new Response(JSON.stringify({ atrasos: posts.length ? [] : [atraso] }), { status: 200 });
    }));
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    const onMudou = vi.fn();
    await act(async () => { root.render(createElement(EmpurrarSeguintes, { vez: "1", onMudou })); for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
    expect($("[data-estourou]")!.textContent).toContain("Rita passou 1 h 10 min do previsto na OS-0001 e atrasa 2 visitas.");
    await clicar($("[data-empurrar]"));
    expect(urls.at(-1)).toBe("/api/despacho/empurrar?tecnicoId=t1&termina=30");
    expect($('[data-empurrada="a"]')!.textContent).toMatch(/10:30.*11:15/);
    expect($('[data-empurrada="b"]')!.textContent).toContain("Termina depois do expediente");
    await clicar($('[data-empurrada="b"] input'));
    await clicar($("[data-confirmar-empurrar]"));
    expect(posts).toEqual([{ tecnicoId: "t1", mudancas: [{ id: "a", hora: "11:15" }], avisarClientes: true }]);
    expect(onMudou).toHaveBeenCalled();
    expect($("[data-estourou]")).toBeNull();
  });
});
