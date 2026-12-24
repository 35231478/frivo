/**
 * Fornecedores para quem vê o financeiro sem ver Clientes (o contador). Desde a tela única (22/12), o menu
 * Financeiro › Fornecedores e o endereço antigo levavam a /clientes, e o portão pedia Clientes: terminavam em "sem
 * permissão", embora a página já saiba mostrar só o lado dos fornecedores.
 */
import { describe, expect, it, vi } from "vitest";
import { PRESETS, montarPermissoes, portaoBarra } from "@/lib/permissoes";
import { abaPerfil, podeVerClientes, podeVerFornecedores } from "@/lib/clientes/perfis";
import { pode, type Acao } from "@/lib/permissoes";

const destino = vi.hoisted(() => ({ url: "" }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { destino.url = u; } }));

describe("portão da tela única Clientes e fornecedores", () => {
  const contador = PRESETS.CONTADOR;

  it("quem vê só fornecedores entra na lista e cai na aba Fornecedores, sem Clientes", () => {
    expect(portaoBarra("/clientes", contador, "OPERADOR")).toBe(false);
    expect(portaoBarra("/clientes/fornecedor/f1", contador, "OPERADOR")).toBe(false);
    const p = (m: string, a: Acao) => pode(contador, m, a, "OPERADOR");
    const ve = { clientes: podeVerClientes(p), fornecedores: podeVerFornecedores(p) };
    expect(ve).toEqual({ clientes: false, fornecedores: true });
    expect(abaPerfil("", ve)).toBe("fornecedores");
    expect(abaPerfil("clientes", ve)).toBe("fornecedores");
  });

  it("a ficha do cliente continua pedindo Clientes", () => {
    for (const r of ["/clientes/c1", "/clientes/c1/editar", "/clientes/importar"]) expect(portaoBarra(r, contador, "OPERADOR"), r).toBe(true);
  });

  it("sem Clientes e sem nada que veja fornecedores, a lista não abre", () => {
    const so = montarPermissoes({ equipamentos: ["visualizar"], ordens: ["visualizar"] });
    for (const r of ["/clientes", "/clientes/novo", "/clientes/fornecedor/f1"]) expect(portaoBarra(r, so, "OPERADOR"), r).toBe(true);
    expect(portaoBarra("/clientes", montarPermissoes({ clientes: ["visualizar"] }), "OPERADOR")).toBe(false);
  });

  it("o endereço antigo leva o nome pesquisado no topo", async () => {
    const { default: Pagina } = await import("@/app/(dashboard)/financeiro/fornecedores/page");
    await Pagina({ searchParams: Promise.resolve({ q: "Gelo Peças" }) });
    expect(destino.url).toBe("/clientes?perfil=fornecedores&busca=Gelo+Pe%C3%A7as");
    await Pagina({ searchParams: Promise.resolve({}) });
    expect(destino.url).toBe("/clientes?perfil=fornecedores");
  });
});
