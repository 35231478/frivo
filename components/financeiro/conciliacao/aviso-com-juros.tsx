"use client";

import { createContext, useContext } from "react";
import Link from "next/link";
import { formatarMoeda } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import type { CandidatoFrivo, LinhaBanco } from "@/lib/financeiro/conciliacao";
import { MSG_COM_JUROS, type SugestaoComJuros } from "@/lib/financeiro/conciliacao-juros";

/** As sugestões da aba (o débito que parece uma conta vencida paga com juros) e quem abre o Revisar valores */
export const ComJuros = createContext<{ sugestoes: Record<string, SugestaoComJuros>; onRevisar: (linha: LinhaBanco, conta: CandidatoFrivo) => void } | null>(null);

const br = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;

/** Na linha sem par: a conta que parece ser, quanto faltou de juros e o botão que abre o Revisar valores já preenchido */
export function AvisoComJuros({ linha, travado, motivo }: { linha: LinhaBanco; travado: boolean; motivo?: string }) {
  const tela = useContext(ComJuros), s = tela?.sugestoes[linha.id];
  if (!s) return null;
  return (
    <div className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-atencao/40 bg-atencao-claro px-3 py-2 text-sm" data-com-juros={s.conta.chave}>
      <div className="min-w-0">
        <p className="font-medium text-atencao-texto">{MSG_COM_JUROS.titulo}</p>
        <p className="text-ink break-words"><Link href={s.conta.href} className="hover:underline">{[s.conta.numero, s.conta.nome].filter(Boolean).join(" · ")}</Link></p>
        <p className="text-xs text-ink-muted tabular-nums">Venceu em {br(s.conta.dia)}. {formatarMoeda(s.conta.valor)} + {formatarMoeda(s.juros)} de juros</p>
      </div>
      <Button variant="outline" size="sm" className="max-md:min-h-11 max-md:w-full" onClick={() => tela.onRevisar(linha, s.conta)} disabled={travado} title={motivo} data-revisar-juros>{MSG_COM_JUROS.botao}</Button>
    </div>
  );
}
