import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** As peças de dentro sem moldura própria: a faixa de quadros e o cartão da tabela encostam nas bordas do painel */
const SEM_MOLDURA = [
  "[&>.card]:border-x-0 [&>.card]:border-b-0 [&>.card]:shadow-none [&>.card]:rounded-none [&>.card:last-child]:rounded-b-card [&>.card:first-child]:rounded-t-card",
  "[&>.card[data-barra-filtros]]:border-t-0 [&>[data-barra-filtros]]:p-3 [&>[data-cards]]:p-3",
  "[&_[data-faixa-resumo]]:border-0 [&_[data-faixa-resumo]]:rounded-none [&_[data-faixa-quantidade]]:border-0 [&_[data-faixa-quantidade]]:rounded-none [&>[data-faixa-resumo]:first-child]:!rounded-t-card [&>[data-faixa-quantidade]:first-child]:!rounded-t-card [&>:first-child_[data-faixa-quantidade]]:!rounded-t-card",
  // Aviso solto entre as peças (Contratos: vigência vencida): a linha inteira, com o mesmo respiro da barra da tabela
  "[&>button]:w-full [&>button]:align-top [&>button]:px-3 [&>button]:py-2 [&>button]:text-left",
].join(" ");

/**
 * O painel branco único das listas do financeiro e do comercial, como no Conta Azul: filtros, faixa de quadros, barra de
 * seleção e tabela numa peça só, sem vão entre elas (auditoria, linha 682). Quem usa põe as peças de sempre como filhas
 * diretas. Sem overflow-hidden: os menus da barra abrem por cima das linhas. No papel, sem a moldura.
 */
export function PainelDaLista({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div data-painel-lista className={cn("card [&>*+*]:border-t [&>*+*]:border-surface-border", SEM_MOLDURA, "print:border-0 print:shadow-none print:rounded-none", className)}>
      {children}
    </div>
  );
}
