"use client";

import Link from "next/link";
import { TrendingDown } from "lucide-react";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { Dica } from "@/components/ui/dica";

export interface PerdasCliente { qtd: number; /** só para quem vê o financeiro */ valor?: number; ultimaEm: string | Date | null }

/**
 * Inadimplência: o cliente teve cobrança dada como perda nos últimos 12 meses. Só INFORMA (não bloqueia
 * nada) — no cadastro do cliente e antes de atender (Nova OS). Quem tem Contas a Receber abre as cobranças
 * (com o módulo Financeiro ligado: desligado, a tela não abre; varredura 16/12, IN-06).
 */
export function AlertaPerdasCliente({ clienteId, perdas, className }: { clienteId: string; perdas: PerdasCliente | null | undefined; className?: string }) {
  const { pode } = usePermissoes();
  const { tem } = useModulos();
  if (!perdas || perdas.qtd <= 0) return null;
  const verCobrancas = pode("financeiro", "contasReceber") && tem("financeiro");
  return (
    <div role="status" className={cn("bg-atencao-claro border border-atencao/20 text-atencao-texto text-sm rounded-lg px-4 py-3 flex flex-wrap items-center gap-x-2 gap-y-1", className)} data-alerta-perdas={perdas.qtd}>
      <TrendingDown className="w-4 h-4 shrink-0" />
      <span>
        <strong className="font-semibold">Cliente com perda nos últimos 12 meses:</strong>{" "}
        {perdas.qtd} {perdas.qtd === 1 ? "conta" : "contas"}{perdas.valor != null ? ` · ${formatarMoeda(perdas.valor)}` : ""}
        {perdas.ultimaEm ? ` · última em ${formatarData(perdas.ultimaEm)}` : ""}
      </span>
      <Dica rotulo="Perdas do cliente" texto="Contas a receber que a empresa deu como perdidas (o cliente não pagou). Serve de aviso: o atendimento e a cobrança seguem normais." />
      {verCobrancas && (
        <Link href={`/financeiro/contas-receber?clienteId=${clienteId}&status=PERDA&periodo=todos`} className="underline hover:no-underline ml-auto" data-ver-perdas-cliente>Ver contas</Link>
      )}
    </div>
  );
}
