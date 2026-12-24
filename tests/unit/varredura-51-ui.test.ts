// @vitest-environment happy-dom
/**
 * Varredura de 23/12: Configurações › Admissão, "Adicionar" com o campo vazio ou com um documento repetido; e
 * Configurações › Contador sem o bloco do pacote do mês quando o módulo Financeiro está desligado.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, isValidElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const m = vi.hoisted(() => ({ toast: vi.fn(), temModulo: vi.fn(), historico: vi.fn(async () => []) }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: m.toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "u1", empresaId: "e1", role: "ADMIN", permissoes: {} } }) }));
vi.mock("@/lib/prisma", () => ({ prisma: { empresa: { findUnique: async () => ({ nome: "Clima", nomeFantasia: null }) } } }));
vi.mock("@/lib/contador/acessos-server", () => ({ listarContadores: async () => [], limiteDeContadores: async () => ({}), perfilDoContador: async () => null }));
vi.mock("@/lib/contador/pacote-server", () => ({ historicoDoPacote: m.historico }));
vi.mock("@/lib/email", () => ({ emailConfigAtiva: async () => false }));
vi.mock("@/lib/modulos/servidor", () => ({ temModulo: m.temModulo }));

let root: Root | null = null; let caixa: HTMLDivElement | null = null;
beforeEach(() => { vi.clearAllMocks(); });
afterEach(() => { if (root) act(() => root!.unmount()); caixa?.remove(); root = null; caixa = null; vi.unstubAllGlobals(); });
const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 10)); });

describe("documentos da admissão: Adicionar", () => {
  it("vazio, leva ao campo; repetido, avisa; novo, entra na lista", async () => {
    const config = {
      contratoModelo: "", orientacoes: "", documentos: [{ id: "rg", rotulo: "RG", obrigatorio: true }],
      validadeDias: 7, experienciaDias: 45, experienciaProrrogacaoDias: 45, camposDesconhecidos: [],
    };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(config), { status: 200 })));
    const { AdmissaoConfigClient } = await import("@/components/config/admissao-config-client");
    caixa = document.body.appendChild(document.createElement("div")); root = createRoot(caixa);
    await act(async () => { root!.render(createElement(AdmissaoConfigClient)); });
    await esperar();
    const campo = caixa.querySelector<HTMLInputElement>("[data-novo-doc]")!;
    const adicionar = () => act(async () => { caixa!.querySelector<HTMLElement>("[data-add-doc]")!.click(); });
    const digitar = (v: string) => act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, v);
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const quantos = () => caixa!.querySelectorAll("[data-tirar-doc]").length;

    await adicionar();
    expect(document.activeElement).toBe(campo);
    await digitar("rg"); await adicionar();
    expect(m.toast).toHaveBeenCalledWith("Este documento já está na lista.", "info");
    expect(quantos()).toBe(1);
    await digitar("Certificado NR-10"); await adicionar();
    expect(quantos()).toBe(2);

    // Sem nenhum documento, a lista diz isso em vez de mostrar só a borda
    expect(caixa.querySelector("[data-sem-documentos]")).toBeNull();
    while (quantos()) await act(async () => { caixa!.querySelector<HTMLElement>("[data-tirar-doc]")!.click(); });
    expect(caixa.querySelector("[data-sem-documentos]")?.textContent).toBe("Nenhum documento pedido.");
  });
});

describe("Configurações › Contador: o pacote do mês", () => {
  const nomes = (no: ReactNode): string[] => {
    if (Array.isArray(no)) return no.flatMap(nomes);
    if (!isValidElement<{ children?: ReactNode }>(no)) return [];
    const nome = typeof no.type === "function" ? [(no.type as { name: string }).name] : [];
    return [...nome, ...nomes(no.props.children)];
  };

  it.each([[true, true], [false, false]])("financeiro ligado = %s: o bloco aparece = %s", async (ligado, aparece) => {
    m.temModulo.mockResolvedValue(ligado);
    const { TelaContador } = await import("@/components/config/telas/contador");
    const tela = nomes(await TelaContador());
    expect(tela).toContain("AcessosContador");
    expect(tela.includes("PacoteContador")).toBe(aparece);
    expect(m.temModulo).toHaveBeenCalledWith("e1", "financeiro");
    expect(m.historico).toHaveBeenCalledTimes(ligado ? 1 : 0);
  });
});
