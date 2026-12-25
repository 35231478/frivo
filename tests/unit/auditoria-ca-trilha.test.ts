/**
 * Auditoria de padrão Conta Azul (docs/financeiro/auditoria-padrao-ca.md, G7): o caminho do topo não mostra o pedaço
 * cru da URL ("Competencia" sem acento, "Notas-fiscais" com hífen). Toda pasta do painel com hífen tem um nome próprio.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { gerarBreadcrumb } from "@/components/layout/header";

const pastas = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  if (!statSync(p).isDirectory()) return [];
  return [n, ...pastas(p)];
});

describe("caminho do topo", () => {
  it("Visão de competência (texto da guardiã da linguagem, #1260) e Notas fiscais sem hífen", () => {
    expect(gerarBreadcrumb("/financeiro/competencia").map((i) => i.label)).toEqual(["Financeiro", "Visão de competência"]);
    expect(gerarBreadcrumb("/financeiro/notas-fiscais").map((i) => i.label)).toEqual(["Financeiro", "Notas fiscais"]);
    expect(gerarBreadcrumb("/financeiro/folha-do-mes").map((i) => i.label)).toEqual(["Financeiro", "Folha do mês"]);
    expect(gerarBreadcrumb("/financeiro/notas-recebidas").at(-1)!.label).toBe("Notas de compras");
  });

  it("Inventários e QR Code: o nome da tela, não o do endereço", () => {
    expect(gerarBreadcrumb("/estoque/contagens").map((i) => i.label)).toEqual(["Estoque", "Inventários"]);
    expect(gerarBreadcrumb("/veiculos/qrcode").map((i) => i.label)).toEqual(["Veículos", "QR Code"]);
    expect(gerarBreadcrumb("/configuracoes/qr-code").at(-1)!.label).toBe("QR Code");
  });

  it("Situação de estoque e Movimentações manuais: o caminho termina com o título da tela", () => {
    const caminho = (p: string) => gerarBreadcrumb(p).map((i) => i.label);
    expect(caminho("/estoque")).toEqual(["Situação de estoque"]);
    expect(caminho("/estoque/movimentacoes")).toEqual(["Estoque", "Movimentações manuais"]);
    // O relatório com o mesmo pedaço de endereço é outra tela e fica com o nome dele
    expect(caminho("/estoque/relatorios/movimentacoes").at(-1)).toBe("Movimentações de estoque");
  });

  it("nenhuma pasta do painel com hífen aparece crua no caminho", () => {
    const comHifen = [...new Set(pastas("app/(dashboard)"))].filter((n) => n.includes("-") && !/^[[(@]/.test(n));
    const cru = (seg: string) => seg.charAt(0).toUpperCase() + seg.slice(1);
    const crus = comHifen.filter((seg) => gerarBreadcrumb(`/${seg}`).at(-1)!.label === cru(seg));
    expect(crus).toEqual([]);
  });
});
