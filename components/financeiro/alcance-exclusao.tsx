"use client";

import { useId } from "react";
import {
  ALCANCES_EXCLUIR, ocorrenciasDoAlcance, rotuloAlcanceExcluir, type AlcanceExcluir, type ParcelaExcluir, type RepeticaoExcluir,
} from "@/lib/financeiro/excluir-lancamento";
import { cn, formatarData, formatarMoeda, LABELS_STATUS_CONTA_RECEBER } from "@/lib/utils";
import { LABELS_STATUS_CONTA_PAGAR } from "@/lib/financeiro-status";

/** O que sai: as parcelas do lançamento ou as ocorrências do alcance, cada uma com o porquê de impedir ou de ficar */
export function ListaDoQueSai({ lado, linhas, ocorrencias }: { lado: "receber" | "pagar"; linhas: ParcelaExcluir[]; ocorrencias?: boolean }) {
  const situacoes = lado === "receber" ? LABELS_STATUS_CONTA_RECEBER : LABELS_STATUS_CONTA_PAGAR;
  return (
    <ul className="max-h-72 overflow-y-auto divide-y divide-surface-border text-sm border border-surface-border rounded-lg" {...{ [ocorrencias ? "data-ocorrencias-excluir" : "data-parcelas-excluir"]: "" }}>
      {linhas.map((p) => (
        <li key={p.id} className="px-3 py-2" {...{ [ocorrencias ? "data-ocorrencia-excluir" : "data-parcela-excluir"]: p.rotulo }}>
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="min-w-7 sm:w-10 shrink-0 tabular-nums text-ink-muted">{p.rotulo}</span>
            <span className="shrink-0 tabular-nums text-ink-muted">{p.vencimento ? formatarData(p.vencimento) : "—"}</span>
            <span className="min-w-0 truncate text-ink-muted">{situacoes[p.status] ?? p.status}</span>
            <span className={cn("ml-auto tabular-nums font-medium", p.status === "CANCELADO" ? "text-ink-muted line-through" : "text-ink")}>{formatarMoeda(p.valor)}</span>
          </div>
          {p.impede && <p className="mt-1 text-atrasado-texto" data-parcela-impede>{ocorrencias ? "Não sai:" : "Impede a exclusão:"} {p.impede}</p>}
        </li>
      ))}
    </ul>
  );
}

const ocorrencias = (n: number) => `${n} ${n === 1 ? "ocorrência" : "ocorrências"}`;

/** "3 ocorrências saem, 1 fica." */
export function resumoDoAlcance(r: RepeticaoExcluir, a: AlcanceExcluir): string {
  const pegas = ocorrenciasDoAlcance(r.ocorrencias, a), ficam = pegas.filter((o) => o.impede).length, saem = pegas.length - ficam;
  return `${ocorrencias(saem)} ${saem === 1 ? "sai" : "saem"}${ficam ? `, ${ficam} ${ficam === 1 ? "fica" : "ficam"}` : ""}.`;
}

/**
 * Até onde vai a exclusão do lançamento que se repete: os alcances do Cancelar e do Editar, mais todas. A lista mostra as
 * ocorrências que saem e, na que tem baixa, conciliação ou nota, por que ela fica. A mesma nas cinco telas do financeiro.
 */
export function AlcanceDaExclusao({ lado, repeticao, valor, onChange }: {
  lado: "receber" | "pagar"; repeticao: RepeticaoExcluir; valor: AlcanceExcluir; onChange: (a: AlcanceExcluir) => void;
}) {
  const nome = useId();
  const encerra = repeticao.encerra ? "Encerra a repetição. " : "";
  return (
    <div className="space-y-3" data-alcance-exclusao>
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm text-ink">Este lançamento se repete. Até onde vai a exclusão?</legend>
        {ALCANCES_EXCLUIR.map((a) => (
          <label key={a} className="flex items-start gap-2 text-sm cursor-pointer">
            <input type="radio" name={nome} className="mt-1" checked={valor === a} onChange={() => onChange(a)} data-alcance={a} />
            <span className="min-w-0">
              <span className="font-medium text-ink">{rotuloAlcanceExcluir(lado, a)}</span>
              <span className="block text-xs text-ink-muted">{a === "esta" ? "As outras ocorrências continuam." : `${encerra}${resumoDoAlcance(repeticao, a)}`}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {valor !== "esta" && <ListaDoQueSai lado={lado} linhas={ocorrenciasDoAlcance(repeticao.ocorrencias, valor)} ocorrencias />}
    </div>
  );
}

/** "5 ocorrências excluídas. 1 ficou." */
export function avisoDoAlcance(excluidas: number, ficaram: number): string {
  return `${ocorrencias(excluidas)} ${excluidas === 1 ? "excluída" : "excluídas"}.${ficaram ? ` ${ficaram} ${ficaram === 1 ? "ficou" : "ficaram"}.` : ""}`;
}
