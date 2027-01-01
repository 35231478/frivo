"use client";

import { Dica } from "@/components/ui/dica";
import type { ModoVenda } from "@/lib/orcamentos/venda";
import { cn } from "@/lib/utils";

/**
 * Tipo da venda: três botões curtos lado a lado (como no Conta Azul), no mesmo formulário. A recorrente usa o contrato que
 * já existe em Contratos: a proposta vira contrato, não há um segundo cadastro. O Novo contrato pode abrir com ela marcada.
 */
const DICA = "Orçamento: vai ao cliente e aguarda a aprovação. Venda avulsa: cobra uma vez, à vista ou parcelada. Venda recorrente: vira contrato em Contratos e cobra a cada período.";
const DICA_NA_OS = "Orçamento: vai ao cliente e, aprovado, cobra uma vez. Venda recorrente: vai como proposta e, aprovada, vira contrato em Contratos e cobra a cada período.";

export function TipoDaVenda({ valor, onChange, podeAprovar, travado = false, soContrato, semAvulsa = false }: {
  valor: ModoVenda; onChange: (m: ModoVenda) => void; podeAprovar: boolean;
  /** Venda já aprovada ou "Criar venda": o tipo aparece, mas não muda */
  travado?: boolean;
  /** Novo contrato: por que Orçamento e Venda avulsa não se escolhem (módulo desligado ou sem Orçamentos › Criar) */
  soContrato?: string;
  /** Dentro da OS: a venda avulsa se registra em Orçamentos */
  semAvulsa?: boolean;
}) {
  const opcoes: { modo: ModoVenda; titulo: string; bloqueio?: string }[] = [
    { modo: "ORCAMENTO", titulo: "Orçamento", bloqueio: soContrato },
    ...(semAvulsa ? [] : [{ modo: "AVULSA" as const, titulo: "Venda avulsa", bloqueio: soContrato ? soContrato : podeAprovar ? undefined : "Registrar a venda pede a permissão Orçamentos › Aprovar." }]),
    { modo: "RECORRENTE", titulo: "Venda recorrente" },
  ];
  return (
    <div className="min-w-0">
      {/* Na mesma altura dos rótulos de campo ao lado (Situação da negociação) */}
      <p className="mb-1.5 md:mb-1 flex items-center gap-1 text-sm md:text-[13px] md:h-4 md:leading-4 font-medium text-ink">Tipo da venda <Dica rotulo="Tipo da venda" texto={semAvulsa ? DICA_NA_OS : DICA} /></p>
      <div role="radiogroup" aria-label="Tipo da venda" data-tipo-venda={valor}
        className={cn("grid h-10 overflow-hidden rounded-lg border border-surface-border bg-white", semAvulsa ? "grid-cols-2" : "grid-cols-3")}>
        {opcoes.map((o, i) => {
          const ativo = valor === o.modo;
          const desligado = !!o.bloqueio || (travado && !ativo);
          return (
            <label key={o.modo} title={o.bloqueio}
              className={cn("flex min-w-0 items-center justify-center px-1.5 text-center text-xs font-semibold leading-tight transition-colors sm:text-sm focus-within:ring-2 focus-within:ring-inset focus-within:ring-acento/40",
                i > 0 && "border-l border-surface-border",
                ativo ? "bg-acento text-white" : "text-ink hover:bg-surface-alt",
                desligado ? "cursor-not-allowed opacity-60" : "cursor-pointer")}>
              <input type="radio" name="tipo-venda" className="sr-only" checked={ativo} disabled={desligado}
                onChange={() => onChange(o.modo)} data-tipo-venda-opcao={o.modo} />
              {o.titulo}
            </label>
          );
        })}
      </div>
    </div>
  );
}
