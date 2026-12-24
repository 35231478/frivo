import Link from "next/link";
import { Check, FileText, ScrollText, Wrench } from "lucide-react";
import { cn, CLASSE_STATUS_MEDICAO, formatarData, formatarMoeda, LABELS_STATUS_MEDICAO } from "@/lib/utils";
import type { ItemDentro, PassoDoTempo } from "@/lib/faturamento/fatura-detalhe";
import { LinkSePode } from "@/components/ui/link-se-pode";

/**
 * Faturar o mês (PR2): o topo do detalhe da fatura, no padrão do detalhe do lançamento. Situação, valor e vencimento;
 * a linha do tempo (gerada, enviada, aprovada, nota, boleto, paga); e, embaixo, as ações (o próximo passo em destaque).
 */
export function FaturaSituacao({ status, rotuloSituacao, total, aReceber, recebido = 0, vencimento, cliente, passos, children }: {
  status: string;
  /** O nome da situação na tela (rotuloStatusMedicao: "Liberada", "A emitir"); sem ele, o do status */
  rotuloSituacao?: string;
  /** O valor dos serviços (a base da nota) */
  total: number;
  /** O que ainda falta entrar: o total menos as retenções e o já recebido (na paga, o líquido) */
  aReceber: number;
  /** O que já entrou de uma fatura recebida em parte (0 = nada) */
  recebido?: number;
  vencimento: Date | string | null;
  cliente: { id: string; nome: string };
  passos: PassoDoTempo[];
  /** As ações da fatura (MedicaoAcoes) */
  children: React.ReactNode;
}) {
  return (
    <div className="card-padded space-y-5" data-fatura-situacao={status}>
      <dl className="grid grid-cols-2 md:grid-cols-5 gap-x-6 gap-y-3">
        <div>
          <dt className="text-xs text-ink-muted">Situação</dt>
          <dd className="mt-1"><span className={cn("inline-flex", CLASSE_STATUS_MEDICAO[status])} data-situacao-fatura>{rotuloSituacao ?? LABELS_STATUS_MEDICAO[status] ?? status}</span></dd>
        </div>
        <div>
          <dt className="text-xs text-ink-muted">Cliente</dt>
          <dd className="mt-1 text-sm font-medium truncate">
            <LinkSePode href={`/clientes/${cliente.id}`} className="text-acento hover:underline">{cliente.nome}</LinkSePode>
          </dd>
        </div>
        <div>
          <dt className="text-xs text-ink-muted">Total</dt>
          <dd className="mt-1 text-sm tabular-nums" data-total-fatura>{formatarMoeda(total)}</dd>
        </div>
        <div>
          {/* O líquido cobrado (total − retenções): na fatura paga ele já entrou, não está "a receber" */}
          <dt className="text-xs text-ink-muted">{status === "PAGO" ? "Recebido" : "A receber"}</dt>
          <dd className="mt-1 text-sm font-semibold tabular-nums" data-a-receber-fatura>{formatarMoeda(aReceber)}</dd>
          {recebido > 0 && <dd className="text-xs text-ink-muted tabular-nums" data-recebido-fatura>Recebido {formatarMoeda(recebido)}</dd>}
        </div>
        <div>
          <dt className="text-xs text-ink-muted">Vencimento</dt>
          <dd className="mt-1 text-sm tabular-nums">{vencimento ? formatarData(vencimento) : "—"}</dd>
        </div>
      </dl>

      <LinhaDoTempo passos={passos} />

      <div className="border-t border-surface-border pt-4">{children}</div>
    </div>
  );
}

/**
 * Os passos em linha: feito (marcado, com a data) e o que falta (apagado). No celular, um por linha: os seis não cabem
 * lado a lado em 390 px, e em pé ficam todos à vista, sem rolar para o lado; da largura sm para cima, dividem a linha.
 */
export function LinhaDoTempo({ passos }: { passos: PassoDoTempo[] }) {
  // 390: seis etapas lado a lado não cabem (o rótulo e a data se sobrepunham); no celular a linha fica em pé,
  // uma etapa por linha (bolinha, rótulo e data); do sm para cima, lado a lado como antes
  return (
    <ol className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-0" aria-label="Andamento" data-linha-do-tempo>
      {passos.map((p, i) => (
        <li key={p.chave} className="flex items-center gap-2 sm:block sm:flex-1 sm:min-w-0" data-passo={p.chave} data-feito={p.feito ? "" : undefined}>
          <div className="flex items-center">
            <span className={cn(
              "w-6 h-6 rounded-full flex items-center justify-center shrink-0 border",
              p.chave === "CANCELADA" ? "bg-atrasado-claro border-atrasado/30 text-atrasado-texto"
                : p.feito ? "bg-ok-claro border-ok/30 text-ok-texto" : "bg-surface border-surface-border text-ink-subtle",
            )} aria-hidden>
              {p.feito ? <Check className="w-3.5 h-3.5" /> : <span className="w-1.5 h-1.5 rounded-full bg-current" />}
            </span>
            {i < passos.length - 1 && <span className={cn("hidden sm:block h-px flex-1 mx-2", p.feito ? "bg-ok/40" : "bg-surface-border")} aria-hidden />}
          </div>
          <p className={cn("text-sm sm:mt-1.5", p.feito ? "text-ink font-medium" : "text-ink-muted")}>{p.rotulo}</p>
          <p className="ml-auto sm:ml-0 text-xs text-ink-muted tabular-nums">{p.data ? formatarData(p.data) : p.feito ? "Sem data" : "—"}</p>
        </li>
      ))}
    </ol>
  );
}

const ICONE = { CONTRATO: ScrollText, OS: Wrench, ORCAMENTO: FileText } as const;
const TITULO = { CONTRATO: "Contratos", OS: "Ordens de serviço", ORCAMENTO: "Orçamentos" } as const;

/** O que a fatura cobra: contratos, OS e orçamentos, cada um com o link para a ficha, e o pedido do cliente (só quando há) */
export function FaturaConteudo({ itens, pedido }: { itens: ItemDentro[]; pedido?: string | null }) {
  if (!itens.length) return null;
  const grupos = (["CONTRATO", "OS", "ORCAMENTO"] as const).map((t) => ({ tipo: t, itens: itens.filter((i) => i.tipo === t) })).filter((g) => g.itens.length);
  return (
    <div className="card-padded" data-fatura-conteudo>
      <h2 className="card-title mb-3">O que está nesta fatura</h2>
      <div className="grid gap-4 md:grid-cols-3">
        {grupos.map((g) => {
          const Icone = ICONE[g.tipo];
          return (
            <div key={g.tipo} data-grupo-conteudo={g.tipo}>
              <p className="text-xs text-ink-muted mb-1.5">{TITULO[g.tipo]}</p>
              <ul className="space-y-1">
                {g.itens.map((i) => (
                  <li key={i.id}>
                    <Link href={i.href} className="inline-flex items-center gap-1.5 text-sm text-acento hover:underline" data-item-conteudo={i.tipo}>
                      <Icone className="w-3.5 h-3.5" aria-hidden /> {i.rotulo}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        {pedido && (
          <div data-pedido-da-fatura>
            <p className="text-xs text-ink-muted mb-1.5">Pedido do cliente</p>
            <p className="text-sm text-ink">{pedido}</p>
          </div>
        )}
      </div>
    </div>
  );
}
