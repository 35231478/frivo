import type { ResponsavelTecnico } from "@/lib/relatorio-os/responsavel-tecnico";

/**
 * R18 (REL-4453): o fecho do relatório da atividade, "Responsável técnico" com o código de verificação (regras em
 * lib/relatorio-os/responsavel-tecnico). A assinatura desenhada só aparece quando foi capturada; sem ela, o bloco
 * fica com o nome, o registro e a conclusão, sem rubrica e sem linha para assinar.
 */
export function BlocoResponsavelTecnico({ responsavel: r, codigo }: { responsavel: ResponsavelTecnico | null; codigo: string | null }) {
  if (!r && !codigo) return null;
  return (
    <section className="mt-8 flex flex-wrap items-end justify-between gap-x-10 gap-y-4" style={{ breakInside: "avoid" }} data-responsavel-tecnico>
      {r && (
        <div className="min-w-0 text-sm" data-responsavel>
          <h2 className="text-[11px] uppercase tracking-wider font-semibold text-ink-muted mb-2">Responsável técnico</h2>
          {r.assinatura && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={r.assinatura} alt={`Assinatura de ${r.nome}`} className="h-14 max-w-[14rem] object-contain mb-1" data-assinatura-responsavel />
          )}
          <p className="font-semibold text-ink" data-nome-responsavel>{r.nome}</p>
          {r.detalhe && <p className="text-xs text-ink-muted" data-detalhe-responsavel>{r.detalhe}</p>}
          {r.conclusao && <p className="text-xs text-ink-subtle" data-conclusao-responsavel>{r.conclusao}</p>}
        </div>
      )}
      {codigo && (
        <p className="text-xs text-ink-subtle" data-codigo-verificacao>Código de verificação <span className="font-mono font-semibold text-ink">{codigo}</span></p>
      )}
    </section>
  );
}
