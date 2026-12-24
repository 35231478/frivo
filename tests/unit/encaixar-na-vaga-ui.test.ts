// @vitest-environment happy-dom
/** CLIENTE CANCELOU EM CIMA DA HORA: dois toques encaixam outra visita (components/os/ficha/encaixar-na-vaga) */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { EncaixarNaVaga, temVaga } from "@/components/os/ficha/encaixar-na-vaga";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav }));
let root: Root, caixa: HTMLDivElement;
const posts: any[] = [];
let lido: any;
beforeEach(() => {
  posts.length = 0; nav.refresh.mockClear();
  const o = { cliente: "Loja (fictícia)", local: null, telefone: "(11) 90000-0000", servico: "Preventiva", urgente: false, texto: "a 2,3 km" };
  lido = { vaga: { dia: "2027-03-15", hora: "09:00", tecnico: "Rita" }, total: 2, opcoes: [{ ...o, id: "a", os: "OS-0001", urgente: true, quando: null, atrasada: false }, { ...o, id: "b", os: "OS-0002", quando: "2027-03-10T12:00:00Z", atrasada: true }] };
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
    if (init?.method === "POST") { posts.push(JSON.parse(String(init.body))); return new Response(JSON.stringify({ ok: true, os: "OS-0002", hora: "09:00" }), { status: 200 }); }
    return new Response(JSON.stringify(lido), { status: 200 });
  }));
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); });
const $ = (s: string) => document.querySelector<HTMLElement>(s);
const clicar = (s: string) => act(async () => { $(s)!.click(); for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });

it("abre com quem cabe, o telefone ao lado, e encaixa em um toque; o cliente só é avisado se marcar", async () => {
  await act(async () => { root.render(createElement(EncaixarNaVaga, { atividadeId: "v1" })); });
  await clicar("[data-encaixar]");
  const texto = $("[data-janela-encaixe]")!.textContent!.replace(/\s+/g, " ");
  expect(texto).toContain("Rita, 15/03 às 09:00");
  expect(texto).toContain("Urgente · Sem data");
  expect(texto).toContain("Atrasada desde 10/03");
  expect($('a[href="tel:11900000000"]')).toBeTruthy();
  await clicar('[data-opcao-encaixe="b"] [data-encaixar-esta]');
  expect(posts).toEqual([{ vagaId: "v1", atividadeId: "b", avisarCliente: false }]);
  expect($("[data-janela-encaixe]")).toBeNull();
  expect(nav.refresh).toHaveBeenCalled();
});

it("só aparece no horário que ainda dá para aproveitar", () => {
  const agora = Date.parse("2027-03-15T12:30:00Z");
  const v = { tecnicoId: "t", dataAgendada: "2027-03-15T12:00:00Z", duracaoMin: 60 };
  expect(temVaga(v, agora)).toBe(true);
  expect(temVaga({ ...v, duracaoMin: 15 }, agora)).toBe(false);
  expect(temVaga({ ...v, semHorario: true }, agora)).toBe(false);
  expect(temVaga({ ...v, tecnicoId: null }, agora)).toBe(false);
});
