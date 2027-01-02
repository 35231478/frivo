"use client";

import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { cn, formatarMoeda } from "@/lib/utils";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";

/**
 * Nova OS: o cliente escolhido tem conta vencida em aberto. Só informa, sem bloquear a abertura. O valor só chega do servidor
 * para quem vê o financeiro do cliente (app/api/clientes/[id]/status-financeiro): sem ele, nada aparece.
 */
export function AlertaContaVencida({ clienteId, valor, className }: { clienteId: string; valor: number | null | undefined; className?: string }) {
  const { pode } = usePermissoes();
  const { tem } = useModulos();
  if (!valor || valor <= 0) return null;
  return (
    <div role="status" className={cn("bg-atencao-claro border border-atencao/20 text-atencao-texto text-sm rounded-lg px-4 py-3 flex flex-wrap items-center gap-x-2 gap-y-1", className)} data-alerta-conta-vencida>
      <TriangleAlert className="w-4 h-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1"><strong className="font-semibold">Cliente com conta vencida:</strong> {formatarMoeda(valor)} em aberto.</span>
      {pode("financeiro", "contasReceber") && tem("financeiro") && (
        <Link href={`/financeiro/contas-receber?clienteId=${clienteId}&card=VENCIDO&periodo=todos`} target="_blank" className="underline hover:no-underline ml-auto" data-ver-contas-vencidas>Ver contas</Link>
      )}
    </div>
  );
}
