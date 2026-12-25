import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { ROTULO_SITUACAO_FOLHA, type SituacaoFolha } from "@/lib/folha/mes";

const TOM: Record<SituacaoFolha, TomStatus> = { A_GERAR: "previsto", EM_ABERTO: "acento", PAGO_PARCIAL: "atencao", PAGO: "ok" };

/** A situação da linha da folha, que sai da conta a pagar */
export const SeloSituacao = ({ situacao }: { situacao: SituacaoFolha | null }) =>
  situacao ? <StatusPill tom={TOM[situacao]} tamanho="sm" data-situacao={situacao}>{ROTULO_SITUACAO_FOLHA[situacao]}</StatusPill> : <span className="text-ink-muted">—</span>;
