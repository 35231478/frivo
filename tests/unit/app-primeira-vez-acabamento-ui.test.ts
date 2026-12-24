// @vitest-environment happy-dom
/**
 * 23/12 — o dia de quem nunca viu o app: a etiqueta digitada à mão ("2277" por "QR-2277"), a foto já enviada vista sem
 * sinal (não parece perdida) e a senha recebida que dá para conferir. Dados fictícios.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { destinoDoQr, mesmoCodigo, qrConfere } from "@/lib/tecnico/qr-campo";
import { itemObrigatorioFaltando } from "@/lib/veiculos/checklist";

vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/tecnico" }));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null, caixa: HTMLElement | null = null;
const montar = async (el: any) => { caixa = document.createElement("div"); document.body.append(caixa); root = createRoot(caixa); await act(async () => root!.render(el)); };
const $ = (s: string) => document.querySelector<HTMLElement>(s);
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); });

describe("código da etiqueta digitado à mão", () => {
  it("sem o prefixo, sem o traço ou em minúsculas vale; outro número, não", () => {
    for (const v of ["QR-2277", "qr-2277", "QR 2277", "qr2277", "2277", " 2277 "]) expect(mesmoCodigo("QR-2277", v), v).toBe(true);
    for (const v of ["227", "12277", "", "-", "QS2277", "https://x.com/qr/2277"]) expect(mesmoCodigo("QR-2277", v), v).toBe(false);
    expect(mesmoCodigo("QR-0042", "42")).toBe(true);
    // Com o ano no código, só o número não diz qual etiqueta é
    expect(mesmoCodigo("QR-2026-0001", "0001")).toBe(false);
    expect(mesmoCodigo("QR-2026-0001", "qr 2026 0001")).toBe(true);
  });
  it("sem sinal: leva ao equipamento da OS de hoje; o token da etiqueta continua valendo", () => {
    const retrato = { execucao: { atividade: { id: "a1" } }, equipamentosUnidade: [{ id: "e1", titulo: "Sala 01", qr: { tokenPublico: "tok-abc", codigo: "QR-2277" } }] } as any;
    expect(destinoDoQr("2277", [{ retrato, status: "EM_ANDAMENTO", vinculados: ["e1"] }])).toMatchObject({ tipo: "naAtividade", equipamentoId: "e1" });
    expect(qrConfere({ tokenPublico: "tok-abc", codigo: "QR-2277" }, "https://x.com/qr/tok-abc")).toBe(true);
  });
});

it("a foto enviada, sem sinal: diz 'Enviada'; com o sinal de volta, tenta de novo", async () => {
  const { Miniatura } = await import("@/components/tecnico/captura");
  await montar(createElement(Miniatura, { src: "/api/fotos-atendimento/f1?tam=mini", alt: "foto 1" }));
  await act(async () => { $("[data-miniatura] img")!.dispatchEvent(new Event("error")); });
  expect($("[data-miniatura] img")).toBeNull();
  expect($("[data-miniatura-enviada]")!.textContent).toBe("Enviada");
  expect($("[data-miniatura-enviada]")!.getAttribute("aria-label")).toBe("foto 1, enviada");
  await act(async () => { window.dispatchEvent(new Event("online")); });
  expect($("[data-miniatura] img")).not.toBeNull();
});

it("primeira senha: a recebida também tem o olho para conferir", async () => {
  const { TrocarSenhaObrigatoriaForm } = await import("@/components/auth/trocar-senha-obrigatoria-form");
  await montar(createElement(TrocarSenhaObrigatoriaForm, { nome: "Ana Fictícia", email: "ana@exemplo.com", destino: "/tecnico" }));
  const recebida = $("[data-senha-atual]") as HTMLInputElement;
  expect(recebida.type).toBe("password");
  await act(async () => { recebida.parentElement!.querySelector("button")!.click(); });
  expect(recebida.type).toBe("text");
});

it("checklist do veículo: o item que falta, na ordem do modelo", () => {
  const itens = [{ id: "a", tipo: "OK_NOK", obrigatorio: true, descricao: "Pneus" }, { id: "b", tipo: "FOTO", obrigatorio: true, descricao: "Painel" }] as any;
  expect(itemObrigatorioFaltando(itens, {})?.id).toBe("a");
  expect(itemObrigatorioFaltando(itens, { a: { valor: "OK", foto: null } })?.id).toBe("b");
  expect(itemObrigatorioFaltando(itens, { a: { valor: "OK", foto: null }, b: { valor: null, foto: "data:x" } })).toBeNull();
});
