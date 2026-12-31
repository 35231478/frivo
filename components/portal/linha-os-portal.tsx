import Link from "next/link";
import { cn } from "@/lib/utils";
import { PontoEstado } from "@/components/tecnico/estado-linha";
import type { OsDoPortal } from "@/lib/portal/inicio";

/**
 * A OS numa linha do portal (rodada 3, PR 1), a mesma no Início e nos Chamados (docs/padrao-visual-app-tecnico.md):
 *  - o tipo de serviço em negrito, em até 2 linhas (sem tipo: o número);
 *  - o local e o equipamento, cada um no seu espaço (sem "·");
 *  - o estado (ponto e rótulo, sem pílula) com a data da visita ou da abertura; o número à direita, discreto.
 */

/** "03/12/2026" a partir de "AAAA-MM-DD" (o dia civil, sem fuso) */
const dia = (chave: string) => chave.slice(0, 10).split("-").reverse().join("/");

/** "05/12/2026 14:00", ou só "05/12/2026" na visita sem hora marcada (nunca o "12:00" do cronograma) */
export const textoDaVisita = (os: Pick<OsDoPortal, "visita" | "visitaHora">) => (os.visita ? `${dia(os.visita)}${os.visitaHora ? ` ${os.visitaHora}` : ""}` : null);

/** A data que acompanha o estado: a visita marcada; sem visita, a abertura do chamado; encerrada, nenhuma */
export function dataDaLinha(os: Pick<OsDoPortal, "status" | "visita" | "visitaHora" | "aberto" | "natureza">): { rotulo: string; valor: string } | null {
  if (os.status === "CONCLUIDA" || os.status === "CANCELADA") return null;
  if (os.visita) return { rotulo: "Visita", valor: textoDaVisita(os)! };
  return os.natureza === "chamado" ? { rotulo: "Abertura", valor: dia(os.aberto) } : null;
}

/**
 * `quando` (Início): a resposta de quando o técnico vem, em palavras, no lugar do estado e da data
 * (lib/portal/inicio, quandoOTecnicoVem).
 */
export function ConteudoLinhaOs({ os, quando, tecnicos }: { os: OsDoPortal; quando?: { tom: OsDoPortal["estado"]["tom"]; rotulo: string }; tecnicos?: string }) {
  const data = quando ? null : dataDaLinha(os);
  return (
    <div className="min-w-0 flex-1">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-semibold text-ink line-clamp-2 break-words" data-servico-os>{os.servico ?? os.numero}</p>
        <span className="shrink-0 font-mono text-xs text-ink-muted pt-0.5" data-numero-os>{os.numero}</span>
      </div>
      {os.onde.length > 0 && (
        <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-ink-muted" data-onde-os>
          {os.onde.map((o, i) => <span key={o} className={cn("min-w-0 break-words", i === 0 && "font-medium text-ink")}>{o}</span>)}
        </p>
      )}
      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
        {quando
          ? <PontoEstado tom={quando.tom} rotulo={quando.rotulo} data-estado-os={os.status} data-quando-os />
          : <PontoEstado tom={os.estado.tom} rotulo={os.estado.rotulo} data-estado-os={os.status} />}
        {data && (
          <span className={cn("tabular-nums", os.visitaPassou ? "text-atencao-texto font-medium" : "text-ink-muted")} data-data-os>
            {data.rotulo} {data.valor}
          </span>
        )}
        {tecnicos && <span className="min-w-0 break-words text-ink-muted" data-tecnicos-os>{tecnicos}</span>}
      </p>
    </div>
  );
}

/** A linha com o link para o chamado (dentro de uma lista com divisórias) */
export function LinhaOsPortal({ os, quando, tecnicos }: { os: OsDoPortal; quando?: { tom: OsDoPortal["estado"]["tom"]; rotulo: string }; tecnicos?: string }) {
  return (
    <Link href={`/portal/chamados/${os.id}`} className="flex px-5 py-3 border-b border-surface-linha last:border-0 hover:bg-surface-page transition-colors"
      data-linha-os={os.natureza} data-chamado-portal={os.id}>
      <ConteudoLinhaOs os={os} quando={quando} tecnicos={tecnicos} />
    </Link>
  );
}
