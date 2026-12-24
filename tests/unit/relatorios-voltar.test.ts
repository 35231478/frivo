/**
 * Varredura 16/12 (seções 4 e 5): a volta dos relatórios com o mesmo texto ("← Relatórios", como no DRE e no
 * Cumprimento de prazos), sem o "Acessar outro relatório" que levava ao mesmo lugar; o vazio do relatório de
 * contratos só cita filtros quando há filtro.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const ler = (f: string) => readFileSync(f, "utf8");

describe("volta dos relatórios", () => {
  it("Relação de contas: um link só, '← Relatórios'", () => {
    const s = ler("components/financeiro/relacao-contas-view.tsx");
    expect(s).not.toContain("Voltar para Relatórios");
    expect(s).not.toContain("data-outro-relatorio");
    expect(s).toMatch(/<ArrowLeft className="w-4 h-4" \/> Relatórios\n/);
  });
  it("Contratos: 'com os filtros aplicados' só com filtro", () => {
    expect(ler("components/contratos/relatorio-contratos-client.tsx"))
      .toMatch(/\{fStatus \|\| fTecnico \|\| fCliente\n\s+\? <SemResultado frase="Nenhum contrato neste mês com estes filtros\." onLimpar=[^\n]+\n\s+: <SemResultado periodo frase="Nenhum contrato a atender neste mês\." \/>\}/);
  });
});
