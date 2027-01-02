import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { ROTULO_CONFIRMACAO, textoDosIndicados, type ConfirmacaoNaTela, type SituacaoConfirmacao } from "@/lib/visitas/confirmacao";

const TOM: Record<SituacaoConfirmacao, TomStatus> = { A_PEDIR: "previsto", ENVIADO: "acento", CONFIRMADA: "ok", OUTRO_DIA: "atencao" };

/** A situação da confirmação da visita: A pedir, Pedido enviado, Confirmada, Pediu outro dia */
export function SeloConfirmacao({ c }: { c: ConfirmacaoNaTela }) {
  return <StatusPill tom={TOM[c.situacao]} tamanho="sm" data-confirmacao={c.situacao}>{ROTULO_CONFIRMACAO[c.situacao]}</StatusPill>;
}

/** Na visita da OS: a resposta do cliente para o dia marcado e, se pediu outro, os dias indicados */
export function RespostaDaVisita({ c }: { c: ConfirmacaoNaTela | null | undefined }) {
  if (!c) return null;
  const dias = c.situacao === "OUTRO_DIA" ? textoDosIndicados(c) : null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-xs text-ink-muted" data-resposta-da-visita={c.situacao}>
      <SeloConfirmacao c={c} />{dias && <span>Dias indicados: {dias}</span>}
    </span>
  );
}
