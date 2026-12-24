import { BellRing, CheckCircle2, Circle, Eye, Mail, MessageCircle, Link2, Send, XCircle, Clock, FilePen, ArrowRightLeft, Tag, Tags, UserRound, Building2, ShieldCheck, ShieldQuestion, ShieldX } from "lucide-react";
import { cn, formatarData } from "@/lib/utils";
import { motivoDoEvento, mudancasDoEvento } from "@/lib/orcamentos/historico-campos";
import {
  CLASSE_ETAPA, ROTULO_EVENTO, rotuloEtapa, etapaCiclo, marcosCiclo, type EtapaCiclo, type OrcamentoCiclo,
} from "@/lib/orcamentos/ciclo";
import { PrimeiraVez } from "@/components/ui/sem-dado";

export interface EventoLinha {
  id: string;
  tipo: string;
  detalhe: string | null;
  ip: string | null;
  criadoEm: Date | string;
  usuario?: { nome: string } | null;
}

/** As etapas do caminho feliz, na ordem (Recusado/Vencido/Cancelado substituem o fim). */
const TRILHA: EtapaCiclo[] = ["RASCUNHO", "ENVIADO", "VISUALIZADO", "APROVADO"];

const ICONE_EVENTO: Record<string, typeof Circle> = {
  ENVIADO: Send, ENVIADO_EMAIL: Mail, ENVIADO_WHATSAPP: MessageCircle, LINK_COPIADO: Link2,
  LEMBRETE_EMAIL: BellRing, VISUALIZADO: Eye, APROVADO: CheckCircle2, RECUSADO: XCircle, STATUS: ArrowRightLeft, PRECO_TABELA: Tag, VENDEDOR: UserRound,
  // Parte 18e
  MARCADORES: Tags, CONTRATANTE: Building2,
  DESCONTO_PEDIDO: ShieldQuestion, DESCONTO_APROVADO: ShieldCheck, DESCONTO_RECUSADO: ShieldX, DESCONTO_LIBERADO: ShieldCheck,
};

/** Pílula da etapa do ciclo (lista e tela) */
export function PilulaEtapa({ etapa, desde, compacta, venda }: {
  etapa: EtapaCiclo; desde?: Date | string | null;
  /** A venda é "Aprovada"; o orçamento, "Aprovado" */
  venda?: boolean;
  /** Tabela densa (planilha): uma linha só — o "desde" vai para o hover */
  compacta?: boolean;
}) {
  const quando = desde ? `desde ${formatarData(desde, etapa === "EXPIRADO" ? "dd/MM" : "dd/MM HH:mm")}` : null;
  if (compacta) return <span className={CLASSE_ETAPA[etapa]} title={quando ?? undefined} data-etapa={etapa}>{rotuloEtapa(etapa, venda)}</span>;
  return (
    <span className="inline-flex flex-col items-start gap-0.5" data-etapa={etapa}>
      <span className={CLASSE_ETAPA[etapa]}>{rotuloEtapa(etapa, venda)}</span>
      {quando && <span className="text-[11px] text-ink-subtle tabular-nums whitespace-nowrap">{quando}</span>}
    </span>
  );
}

/**
 * Ciclo do orçamento na tela interna: a trilha (Rascunho → Enviado → Visualizado → Aprovado, ou o
 * fim que aconteceu: Recusado/Vencido/Cancelado) com a data de cada marco, e o histórico em linhas:
 * quem mudou cada campo, com o antes e o depois, junto dos envios e respostas (canal, IP do cliente).
 */
export function CicloOrcamento({ orcamento, eventos, agora = new Date() }: { orcamento: OrcamentoCiclo & { dataVenda?: Date | string | null }; eventos: EventoLinha[]; agora?: Date }) {
  const venda = !!orcamento.dataVenda;
  const etapa = etapaCiclo(orcamento, agora);
  const marcos = marcosCiclo(orcamento, agora);
  const dataDe = (e: EtapaCiclo | "CRIADO") => marcos.find((m) => m.etapa === e);
  const fim: EtapaCiclo | null = ["RECUSADO", "EXPIRADO", "CANCELADO"].includes(etapa) ? etapa : null;
  const trilha: (EtapaCiclo)[] = fim ? [...TRILHA.slice(0, 3), fim] : TRILHA;
  const indiceAtual = Math.max(0, trilha.indexOf(etapa === "CONVERTIDO" ? "APROVADO" : etapa));

  return (
    <section className="space-y-5" data-ciclo-orcamento aria-labelledby="titulo-ciclo">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="titulo-ciclo" className="card-title flex items-center gap-2"><Clock className="w-4 h-4 text-primary-600" aria-hidden /> {venda ? "Andamento da venda" : "Andamento do orçamento"}</h2>
        <PilulaEtapa etapa={etapa} venda={venda} />
      </div>

      <ol className="grid grid-cols-2 sm:grid-cols-4 gap-2" aria-label="Etapas">
        {trilha.map((e, i) => {
          const m = e === "RASCUNHO" ? dataDe("CRIADO") : dataDe(e);
          // Feito = aconteceu (tem data); etapa pulada (ex.: recusou sem abrir o link) fica sem ✓
          const feito = !!m && i <= indiceAtual;
          const atual = i === indiceAtual;
          const ruim = e === "RECUSADO" || e === "EXPIRADO" || e === "CANCELADO";
          return (
            <li
              key={e}
              className={cn(
                "rounded-lg border px-3 py-2",
                atual ? (ruim ? "border-atrasado/40 bg-atrasado-claro" : "border-acento/40 bg-acento-claro") : feito ? "border-surface-border bg-white" : "border-dashed border-surface-border bg-surface-alt/50",
              )}
              aria-current={atual ? "step" : undefined}
              data-marco={e}
            >
              <p className={cn("flex items-center gap-1.5 text-xs font-semibold", feito || atual ? "text-ink" : "text-ink-subtle")}>
                {feito ? <CheckCircle2 className={cn("w-3.5 h-3.5", ruim ? "text-atrasado" : "text-ok")} aria-hidden /> : <Circle className="w-3.5 h-3.5" aria-hidden />}
                {e === "RASCUNHO" ? (venda ? "Criada" : "Criado") : rotuloEtapa(e, venda)}
              </p>
              <p className="text-[11px] text-ink-muted tabular-nums mt-0.5">{m ? formatarData(m.em, e === "EXPIRADO" ? "dd/MM/yyyy" : "dd/MM/yyyy HH:mm") : "—"}</p>
              {m?.detalhe && <p className="text-[11px] text-ink-muted [overflow-wrap:anywhere]" data-marco-detalhe>{m.detalhe}</p>}
            </li>
          );
        })}
      </ol>

      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted mb-2">Histórico de alterações</p>
        {eventos.length === 0 ? (
          <PrimeiraVez compacto frase="Nenhum envio registrado." data-sem-eventos />
        ) : (
          <div className="text-sm">
            <div className={cn(COLUNAS, "hidden md:grid border-b border-surface-border pb-1.5 text-xs font-semibold text-ink-muted")} aria-hidden data-cabecalho-historico>
              <span>Data</span><span>Quem</span><span className={SUBCOLUNAS}><span>O que mudou</span><span>Antes</span><span>Depois</span></span>
            </div>
            <ul className="divide-y divide-surface-border" data-linha-do-tempo>{eventos.map((ev) => <LinhaDoHistorico key={ev.id} ev={ev} />)}</ul>
          </div>
        )}
      </div>
    </section>
  );
}

/** Data, Quem e, na terceira parte, O que mudou, Antes e Depois. No celular, um embaixo do outro */
const COLUNAS = "md:grid md:grid-cols-[8.5rem_10rem_minmax(0,1fr)] md:gap-x-4";
const SUBCOLUNAS = "md:grid md:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_minmax(0,1fr)] md:gap-x-4";

/** Um evento: uma linha por campo que mudou, com o antes e o depois; envio, aprovação e OS gerada mostram o detalhe */
function LinhaDoHistorico({ ev }: { ev: EventoLinha }) {
  const Icone = ICONE_EVENTO[ev.tipo] ?? FilePen;
  const mudancas = mudancasDoEvento(ev.tipo, ev.detalhe);
  const motivo = motivoDoEvento(ev.tipo, ev.detalhe);
  const valor = (rotulo: string, texto: string, classe: string) => (
    <span className={cn("block min-w-0 [overflow-wrap:anywhere]", classe)} data-valor-historico={rotulo.toLowerCase()}>
      <span className="text-xs text-ink-subtle md:sr-only">{rotulo}: </span>{texto || "—"}
    </span>
  );
  return (
    <li className={cn(COLUNAS, "py-2.5 space-y-1 md:space-y-0")} data-evento={ev.tipo}>
      <p className="text-xs md:text-sm text-ink-muted tabular-nums md:whitespace-nowrap">{formatarData(ev.criadoEm, "dd/MM/yyyy HH:mm")}</p>
      <p className="text-ink min-w-0 [overflow-wrap:anywhere]" data-quem>
        {ev.usuario?.nome ?? (ev.tipo === "LEMBRETE_EMAIL" ? "Sistema" : ev.detalhe?.includes(", no aparelho de ") ? "Cliente" : "Cliente, pelo link")}
        {ev.ip && <span className="block text-xs text-ink-subtle tabular-nums">IP {ev.ip}</span>}
      </p>
      <div className="min-w-0 space-y-2">
        {mudancas.length ? mudancas.map((m, i) => (
          <div key={i} className={SUBCOLUNAS} data-mudanca={m.campo}>
            <span className="block font-medium text-ink [overflow-wrap:anywhere]">{m.campo}</span>
            {valor("Antes", m.antes, "text-ink-muted")}
            {valor("Depois", m.depois, "text-ink")}
          </div>
        )) : (
          <p className="flex items-start gap-2 text-ink [overflow-wrap:anywhere]">
            <Icone className="w-4 h-4 mt-0.5 shrink-0 text-ink-subtle" aria-hidden />
            <span className="min-w-0"><span className="font-medium">{ROTULO_EVENTO[ev.tipo] ?? ev.tipo}</span>{ev.detalhe && <span className="text-ink-muted">: {ev.detalhe}</span>}</span>
          </p>
        )}
        {motivo && <p className="text-xs text-ink-muted" data-motivo-historico>Motivo: {motivo}</p>}
      </div>
    </li>
  );
}
