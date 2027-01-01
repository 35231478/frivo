/**
 * Loja de Módulos — PR 4, as regras puras: o "Novo ▾" da ficha do cliente não oferece criar em módulo
 * desligado, e o cadastro genérico decide pelo requisito (basta um requisito fora de módulo desligado).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { itensDoNovo } from "@/lib/clientes/cabecalho";
import { moduloDaPermissao, permissaoDeModuloDesligado } from "@/lib/modulos/catalogo";

const ler = (arq: string) => readFileSync(path.resolve(__dirname, "../..", arq), "utf8");
const comModulos = (desligados: string[]) => (m: string, a: string) => !permissaoDeModuloDesligado(new Set(desligados), m, a);

describe("Novo ▾ do cliente", () => {
  it("tudo ligado: os cinco itens", () => {
    expect(itensDoNovo("c1", true, comModulos([]) as any).map((i) => i.id)).toEqual(["os", "equipamento", "orcamento", "contrato", "documentacao"]);
  });

  it("Documentação ao cliente desligada: o envio de documentação some; o resto fica", () => {
    expect(itensDoNovo("c1", true, comModulos(["documentacao-equipe"]) as any).map((i) => i.id)).toEqual(["os", "equipamento", "orcamento", "contrato"]);
  });

  it("a ficha do cliente passa a permissão pelo filtro de módulo (um jeito só)", () => {
    const src = ler("components/forms/cliente-form.tsx");
    expect(src).toContain("permissaoDeModuloDesligado(new Set(desligados), m, a)");
    expect(src).toContain("itensDoNovo(initialData!.id, ativoVal, podeNoModuloLigado, ocorrenciasLigadas)");
  });
});

describe("os pares de RBAC caem no módulo certo", () => {
  it("Admissão, Documentos e Documentação", () => {
    expect(moduloDaPermissao("admissao", "gerenciar")).toBe("admissao");
    for (const a of ["criar", "gerenciar", "disciplinar"]) expect(moduloDaPermissao("documentos", a)).toBe("documentos");
    expect(moduloDaPermissao("documentos", "enviar")).toBe("documentacao-equipe");
  });

  it("o cadastro genérico só barra gravação, e só quando TODO requisito é de módulo desligado", () => {
    const src = ler("lib/cadastros/rotas.ts");
    const fn = src.slice(src.indexOf("export async function exigirCadastro"), src.indexOf("async function resolver"));
    expect(fn).toContain('acao !== "listar"');
    expect(fn).toContain("barra.every(Boolean)");
    expect(fn).toContain("req?.length");
  });
});
