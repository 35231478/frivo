import { FileText, FileCode } from "lucide-react";
import { PortalSecao } from "@/components/portal/portal-ui";
import { StatusPill } from "@/components/ui/status-pill";
import { formatarMoeda } from "@/lib/utils";
import { NOTAS_NO_PORTAL, TITULO_NOTAS, VAZIO_NOTAS, type LinhaNota } from "@/lib/portal/notas-portal";
import { PrimeiraVez } from "@/components/ui/sem-dado";

/** Alvo de 44 px no celular (docs/padrao-celular.md, item 6) */
const LINK = "inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[64px] md:min-h-[36px] rounded-lg border border-surface-border bg-white px-3 text-sm font-medium text-ink hover:bg-surface-page transition-colors";

/** PC2-18: as notas fiscais emitidas para o cliente, cada uma com o PDF e o XML */
export function NotasFiscaisPortal({ notas, verValores }: { notas: LinhaNota[]; verValores: boolean }) {
  return (
    <PortalSecao titulo={TITULO_NOTAS} apoio={notas.length >= NOTAS_NO_PORTAL ? `últimas ${NOTAS_NO_PORTAL}` : notas.length || undefined}
      corpo="lista" data-notas-portal>
      {notas.length === 0 ? (
        <PrimeiraVez compacto frase={VAZIO_NOTAS} texto="O PDF e o XML de cada nota aparecem aqui." />
      ) : (
        <div className="divide-y divide-surface-linha">
          {notas.map((n) => (
            <div key={n.id} className="px-5 py-3.5 flex items-start justify-between gap-3" data-nota-portal={n.id}>
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-medium text-ink flex items-center gap-2 flex-wrap">
                  <span data-nota-titulo>{n.titulo}</span>
                  {n.situacao && <StatusPill tom={n.situacao.tom} tamanho="sm">{n.situacao.texto}</StatusPill>}
                </p>
                <p className="text-xs text-ink-muted" data-nota-apoio>{n.apoio}</p>
                <div className="flex items-center gap-2 flex-wrap pt-1">
                  <a href={n.pdf} target="_blank" rel="noopener" className={LINK} data-nota-pdf>
                    <FileText className="w-4 h-4 text-ink-muted" aria-hidden /> PDF
                  </a>
                  <a href={n.xml} className={LINK} data-nota-xml>
                    <FileCode className="w-4 h-4 text-ink-muted" aria-hidden /> XML
                  </a>
                </div>
              </div>
              {verValores && <p className="text-sm font-semibold text-ink tabular-nums shrink-0" data-nota-valor>{formatarMoeda(n.valor)}</p>}
            </div>
          ))}
        </div>
      )}
    </PortalSecao>
  );
}
