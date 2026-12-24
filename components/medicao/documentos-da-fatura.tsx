import Link from "next/link";
import { Download, FolderCheck } from "lucide-react";
import { StatusPill } from "@/components/ui/status-pill";
import { resumoDosDocumentos, type DocumentoDaFatura, type SituacaoDaFatura } from "@/lib/faturamento/documentos-fatura";

const PILULA: Record<SituacaoDaFatura, { tom: "ok" | "atencao" | "atrasado"; texto: string }> = {
  PRONTO: { tom: "ok", texto: "Pronto" }, VENCENDO: { tom: "atencao", texto: "Vencendo" }, FALTA: { tom: "atrasado", texto: "Falta" },
};

/** O que vai junto da fatura do contrato público: cada documento com a validade, e o zip com os que estão em dia */
export function DocumentosDaFatura({ medicaoId, documentos }: { medicaoId: string; documentos: DocumentoDaFatura[] }) {
  const r = resumoDosDocumentos(documentos);
  return (
    <div className="card-padded" data-documentos-da-fatura>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="card-title flex items-center gap-2"><FolderCheck className="w-4 h-4 text-primary-600" aria-hidden /> Documentos da fatura</h2>
        {r.prontos > 0 && (
          <a href={`/api/medicoes/${medicaoId}/documentos`} className="btn-secondary" data-baixar-documentos>
            <Download className="w-4 h-4" aria-hidden /> Baixar {r.prontos === 1 ? "1 documento" : `${r.prontos} documentos`}
          </a>
        )}
      </div>
      <ul className="divide-y divide-surface-border">
        {documentos.map((d) => (
          <li key={d.chave} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2" data-documento-da-fatura={d.chave} data-situacao={d.situacao}>
            <span className="min-w-0 text-sm text-ink">{d.nome}</span>
            <span className="flex items-center gap-3 text-xs text-ink-muted">
              {d.situacao !== "PRONTO" && d.href ? <Link href={d.href} className="text-acento hover:underline">{d.detalhe}</Link> : d.detalhe}
              <StatusPill tom={PILULA[d.situacao].tom}>{PILULA[d.situacao].texto}</StatusPill>
            </span>
          </li>
        ))}
      </ul>
      {r.faltam > 0 && <p className="mt-2 text-xs text-ink-muted" data-documentos-faltam>{r.faltam === 1 ? "O que falta fica" : `Os ${r.faltam} que faltam ficam`} fora do arquivo.</p>}
    </div>
  );
}
