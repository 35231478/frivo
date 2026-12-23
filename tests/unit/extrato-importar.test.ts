/**
 * Extrato e Competência › Importar ▾ (docs/financeiro/paridade-passagem.md, item 3): no Conta Azul o Importar ▾ tem
 * "Com ajuda da IA" e "Por planilha manualmente" (não é OFX). O Frivo liga o "Por planilha manualmente" à planilha
 * única de receitas e despesas, voltando para a tela de origem; a IA fica para depois.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { hrefImportarReceitas, URL_IMPORTAR_RECEITAS, voltarDaImportacao } from "@/lib/importacao/receitas";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");

describe("a importação sabe de onde veio", () => {
  it("o link leva a origem; sem origem, o endereço de sempre", () => {
    expect(hrefImportarReceitas()).toBe(URL_IMPORTAR_RECEITAS);
    expect(hrefImportarReceitas("extrato")).toBe("/financeiro/contas-receber/importar?de=extrato");
    expect(hrefImportarReceitas("competencia")).toBe("/financeiro/contas-receber/importar?de=competencia");
  });

  it("o voltar: Extrato, Competência ou (sem origem conhecida) o Contas a receber", () => {
    expect(voltarDaImportacao("extrato")).toEqual({ href: "/financeiro/extrato", rotulo: "Ver extrato", acao: "ver-extrato" });
    expect(voltarDaImportacao("competencia")).toEqual({ href: "/financeiro/competencia", rotulo: "Ver competência", acao: "ver-competencia" });
    for (const de of [undefined, "", "toString", "https://fora.exemplo"]) {
      expect(voltarDaImportacao(de).href).toBe("/financeiro/contas-receber");
    }
  });
});

describe("o Importar ▾ nas duas telas", () => {
  const casos = [
    ["components/financeiro/extrato-view.tsx", "extrato"],
    ["components/financeiro/competencia-view.tsx", "competencia"],
  ] as const;

  it.each(casos)("%s: só 'Por planilha manualmente', para quem lança um dos dois lados", (arquivo, de) => {
    const src = ler(arquivo);
    // o perfil somente leitura (Contador) não importa (acesso e contador, PR 3)
    expect(src).toMatch(/\{\(p\.podeReceber \|\| p\.podeVerPagar\) && !somenteLeitura && \(\s*<MenuAcoes rotulo="Importar"/);
    expect(src).toContain(`<ItemMenu id="importar-planilha" icone={FileSpreadsheet} href={hrefImportarReceitas("${de}")}>Por planilha manualmente</ItemMenu>`);
    expect(src).not.toMatch(/OFX|ajuda da IA<\/ItemMenu>/);
  });

  it("na ordem do Conta Azul: no Extrato depois do Imprimir; na Competência entre Relatórios e Exportar", () => {
    const ext = ler("components/financeiro/extrato-view.tsx");
    expect(ext.indexOf("data-imprimir-extrato")).toBeLessThan(ext.indexOf('rotulo="Importar"'));
    const comp = ler("components/financeiro/competencia-view.tsx");
    expect(comp.indexOf('rotulo="Relatórios"')).toBeLessThan(comp.indexOf('rotulo="Importar"'));
    expect(comp.indexOf('rotulo="Importar"')).toBeLessThan(comp.indexOf("data-exportar-competencia"));
  });
});
