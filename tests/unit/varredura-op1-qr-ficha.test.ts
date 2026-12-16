/**
 * Varredura do Operacional 1 (16/12), EQ M1 e EQ M3: o "Vincular QR existente" da ficha para quem só cria
 * e a seta da impressão de etiquetas voltando para onde a pessoa estava.
 */
// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/qrcodes/imprimir", useSearchParams: () => new URLSearchParams() }));

let root: Root | undefined;
afterEach(() => { if (root) act(() => root!.unmount()); document.body.innerHTML = ""; root = undefined; });
async function montar(el: ReturnType<typeof createElement>) {
  const caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(el); });
}
const voltar = () => document.querySelector("[data-voltar-impressao]");

describe("EQ M1: a lista de etiquetas livres", () => {
  it("quem pode criar equipamento também lê a lista (é dela que sai o 'Vincular QR existente' da ficha)", () => {
    const rota = readFileSync("app/api/qrcodes/route.ts", "utf8");
    const get = rota.slice(rota.indexOf("export async function GET"), rota.indexOf("export async function POST"));
    expect(get).toContain('["equipamentos", "criar"]');
  });
});

describe("EQ M3: a seta da impressão de etiquetas", () => {
  const props = { etiquetas: [{ id: "q1", codigo: "QR-101", imagem: "data:image/png;base64,AAAA", equipamento: "LG S4", local: "Sede" }], empresa: { nome: "Empresa (fictícia)", telefone: "", email: "", site: "", logo: null } };

  it("aberta pela ficha, volta para o equipamento", async () => {
    const { ImprimirClient } = await import("@/app/(dashboard)/qrcodes/imprimir/imprimir-client");
    await montar(createElement(ImprimirClient, { ...props, voltar: "/equipamentos/eq1", rotuloVoltar: "Voltar ao equipamento" }));
    expect(voltar()?.getAttribute("href")).toBe("/equipamentos/eq1");
    expect(voltar()?.getAttribute("aria-label")).toBe("Voltar ao equipamento");
  });

  it("sem origem, continua voltando para QR Codes", async () => {
    const { ImprimirClient } = await import("@/app/(dashboard)/qrcodes/imprimir/imprimir-client");
    await montar(createElement(ImprimirClient, props));
    expect(voltar()?.getAttribute("href")).toBe("/qrcodes");
    expect(voltar()?.getAttribute("aria-label")).toBe("Voltar para QR Codes");
  });

  it("a página só aceita origem interna (rotaInternaSegura), senão volta para QR Codes", () => {
    const pagina = readFileSync("app/(dashboard)/qrcodes/imprimir/page.tsx", "utf8");
    expect(pagina).toContain('rotaInternaSegura(sp.de) ?? "/qrcodes"');
  });
});
