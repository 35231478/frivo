"use client";

/**
 * FICHA DA OS, parte 3 — o cartão Valores, embaixo da ficha: orçado, executado, faturado (ou medido) e o
 * pagamento. Volta ao topo o que o cabeçalho antigo mostrava nos cartões "Valor (orçado · medido)" e
 * "Pagamento". Só aparece para quem vê o financeiro, com o módulo ligado (a decisão é de quem monta a tela).
 * Cada linha leva à aba onde o número se resolve (Produtos e serviços, Cobrança).
 */
import { ChevronRight, CircleDollarSign } from "lucide-react";
import { Card, CardTitulo } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { AbaOs } from "@/lib/os/abas";
import { linhasDosValores, type EntradaValores } from "@/lib/os/ficha/secoes";

/** Situação do pagamento → cor do texto (status com função: previsto, atenção, atrasado, ok). */
const COR_PAGAMENTO: Record<string, string> = {
  SEM_COBRANCA: "text-ink-muted", PREVISTO: "text-previsto-texto", A_RECEBER: "text-atencao-texto", VENCIDO: "text-atrasado-texto", PAGO: "text-ok-texto", PERDA: "text-ink",
};

export function ValoresOs({ entrada, onIr }: { entrada: EntradaValores; onIr: (aba: AbaOs) => void }) {
  const linhas = linhasDosValores(entrada);
  return (
    <Card as="section" data-valores-os>
      <CardTitulo icone={CircleDollarSign}>Valores</CardTitulo>
      <div className="-mx-2 text-sm">
        {linhas.map((l) => (
          <button key={l.chave} type="button" onClick={() => onIr(l.aba)} data-valor-os={l.chave}
            className="group w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-left hover:bg-surface-alt focus:outline-none focus-visible:ring-2 focus-visible:ring-acento">
            <span className="text-ink-muted flex-1 min-w-0">{l.rotulo}</span>{" "}
            <span className={cn("tabular-nums font-semibold", l.chave === "pagamento" ? COR_PAGAMENTO[entrada.pagamento] : "text-ink")}
              {...(l.chave === "pagamento" ? { "data-pagamento": entrada.pagamento } : {})}>{l.texto}</span>
            <ChevronRight className="w-3.5 h-3.5 text-ink-subtle opacity-0 group-hover:opacity-100 shrink-0" aria-hidden="true" />
          </button>
        ))}
      </div>
    </Card>
  );
}
