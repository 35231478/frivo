/**
 * D1 do Edione (21/12): a categoria das cobranças do contrato é a do contrato; sem ela, a padrão que a empresa definiu;
 * sem nenhuma, o campo pede para escolher. Nada de "Contrato (sem cadastro)" e nada de categoria criada sozinha.
 */
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  AVISO_SEM_CATEGORIA_CONTRATO, HREF_CATEGORIAS_PADRAO, categoriaDoContrato, textoCategoriaDoContrato, vazioCategoriaDoContrato,
} from "@/lib/contratos/categoria";

describe("de onde vem a categoria das cobranças do contrato", () => {
  it("a do contrato vence a padrão; sem as duas, nenhuma", () => {
    expect(categoriaDoContrato({ nome: "Manutenção" }, { nome: "Mensalidade" })).toEqual({ origem: "CONTRATO", nome: "Manutenção" });
    expect(categoriaDoContrato(null, { nome: "Mensalidade" })).toEqual({ origem: "PADRAO", nome: "Mensalidade" });
    expect(categoriaDoContrato(null, null)).toEqual({ origem: "NENHUMA", nome: null });
  });

  it("a ficha diz qual vale, e sem nenhuma pede para escolher (não promete uma padrão que não existe)", () => {
    expect(textoCategoriaDoContrato(categoriaDoContrato({ nome: "Manutenção" }, null))).toBe("Manutenção");
    expect(textoCategoriaDoContrato(categoriaDoContrato(null, { nome: "Mensalidade" }))).toBe("Mensalidade (padrão da empresa)");
    const nenhuma = textoCategoriaDoContrato(categoriaDoContrato(null, null));
    expect(nenhuma).toMatch(/^Sem categoria: escolha/);
    expect(nenhuma).not.toMatch(/sem cadastro/i);
  });

  it("o vazio do seletor no formulário", () => {
    expect(vazioCategoriaDoContrato({ nome: "Mensalidade" })).toBe("A padrão da empresa: Mensalidade");
    expect(vazioCategoriaDoContrato(null)).toBe("Escolha a categoria");
    expect(HREF_CATEGORIAS_PADRAO).toBe("/financeiro/categorias?padrao=1");
    expect(AVISO_SEM_CATEGORIA_CONTRATO).toMatch(/sem categoria/);
  });
});

describe("a tela de categorias abre a janela das categorias padrão pelo atalho", () => {
  it("?padrao=1 passa abrirPadrao ao plano de categorias", async () => {
    vi.resetModules();
    const recebido: { props: unknown } = { props: null };
    vi.doMock("@/lib/modulos/pagina", () => ({ exigirModuloNaPagina: vi.fn(async () => ({})) }));
    vi.doMock("@/components/financeiro/plano-categorias", () => ({ PlanoCategorias: (p: unknown) => { recebido.props = p; return null; } }));
    const { default: Pagina } = await import("@/app/(dashboard)/financeiro/categorias/page");
    renderToStaticMarkup(await Pagina({ searchParams: Promise.resolve({ padrao: "1" }) }) as never);
    expect(recebido.props).toEqual({ abrirPadrao: true, noTopo: true });
    renderToStaticMarkup(await Pagina({ searchParams: Promise.resolve({}) }) as never);
    expect(recebido.props).toEqual({ abrirPadrao: false, noTopo: true });
    void createElement;
  });
});
