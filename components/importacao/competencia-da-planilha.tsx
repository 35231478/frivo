"use client";

import { Dica } from "@/components/ui/dica";
import { COMPETENCIA, emissaoNoLugarDaCompetencia, emissaoVale } from "@/lib/importacao/competencia-emissao";
import { plural } from "@/lib/texto/plural";
import type { ColunaImportacao, LigacaoColunas, Ligacoes } from "@/lib/importacao/motor";

/** Planilha de contas sem coluna de competência: de onde vem a data, com a troca na própria conferência */
export function CompetenciaDaPlanilha({ ligar, colunas, linhas, ocupado, onTrocar }: { ligar: LigacaoColunas; colunas: ColunaImportacao[]; linhas: { status: string; tipo?: string; valores: Record<string, string> }[]; ocupado: boolean; onTrocar: (l: Ligacoes) => void }) {
  const emissao = emissaoNoLugarDaCompetencia(ligar, colunas);
  const ligada = ligar.ligadas[COMPETENCIA] ?? "";
  // Ligada a outra coluna pela pessoa: a escolha dela já está em "Ligar colunas"
  if (!emissao || (ligada && ligada !== emissao)) return null;
  const comContrato = emissaoVale(ligar, colunas) ? linhas.filter((l) => l.status === "criar" && l.tipo !== "DESPESA" && l.valores.contrato?.trim()).length : 0;
  return (
    <div className="space-y-1">
      <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3 text-sm text-ink" data-competencia-da-planilha>
        <span className="inline-flex items-center gap-1 font-medium">
          Data de competência
          <Dica rotulo="Data de competência" lado="direita" texto="A planilha não tem coluna de competência. A data escolhida define o mês da conta na DRE." />
        </span>
        <select value={ligada} disabled={ocupado} onChange={(e) => onTrocar({ ...ligar.ligadas, [COMPETENCIA]: e.target.value || null })}
          aria-label="Data de competência" className="input-base text-sm sm:w-72" data-campo="competencia-da-planilha">
          <option value={emissao}>Coluna “{emissao}”</option>
          <option value="">Data de vencimento</option>
        </select>
      </div>
      {comContrato > 0 && <p className="text-sm text-ink" data-contrato-pelo-vencimento>{plural(comContrato, "linha com contrato segue", "linhas com contrato seguem")} a data de vencimento.</p>}
    </div>
  );
}
