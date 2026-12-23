import { rubrica } from "./fonte-rubrica";
import { textoConclusaoExecutor, textoFuncaoRegistro, type ExecutorRelatorio } from "@/lib/relatorio-os/executado-por";

/**
 * R1 "Executado por": no fim do relatório (OS e atividade), um bloco por técnico que executou. Em cima da linha, a
 * assinatura do cadastro CONGELADA na conclusão (sem distorcer); sem assinatura, o nome em letra de rubrica. Embaixo,
 * o nome em letra normal, a função e o registro, e quando concluiu. Lista vazia (seção desligada): nada sai.
 * Não é a assinatura do cliente (aceite) nem a do responsável técnico do PMOC.
 */
export function ExecutadoPor({ executores }: { executores: ExecutorRelatorio[] }) {
  if (!executores.length) return null;
  return (
    <section className="mt-8" style={{ breakInside: "avoid" }} data-secao="executadoPor">
      <h2 className="text-[11px] uppercase tracking-wider font-semibold text-ink-muted mb-3">Executado por</h2>
      {/* flex e não grid: o Safari não respeita breakInside dentro de grid na impressão */}
      <div className="flex flex-wrap gap-x-10 gap-y-8">
        {executores.map((e) => (
          <figure key={e.tecnicoId} className="w-full sm:w-[calc(50%-1.25rem)] text-center text-xs" style={{ breakInside: "avoid" }} data-executor={e.tecnicoId}>
            <div className="h-16 flex items-end justify-center overflow-hidden">
              {e.assinatura ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={e.assinatura} alt={`Assinatura de ${e.nome}`} className="max-h-16 max-w-full object-contain" data-assinatura-executor />
              ) : (
                <span className={`${rubrica.className} block max-w-full truncate px-1 text-[2rem] leading-[1.15] text-ink`} data-rubrica-executor>{e.nome}</span>
              )}
            </div>
            <figcaption className="border-t border-ink/40 pt-1 mt-1">
              <p className="text-sm font-semibold text-ink" data-nome-executor>{e.nome}</p>
              {textoFuncaoRegistro(e) && <p className="text-ink-muted" data-funcao-executor>{textoFuncaoRegistro(e)}</p>}
              <p className="text-ink-subtle" data-conclusao-executor>{textoConclusaoExecutor(e.concluidoEm)}</p>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

/**
 * As mesmas pessoas dentro do bloco Assinaturas do relatório da OS (23/12: um bloco só, todas lado a lado): cada uma
 * numa célula igual às outras, com "Executado por" embaixo do nome.
 */
export function CelulasExecutadoPor({ executores }: { executores: ExecutorRelatorio[] }) {
  if (!executores.length) return null;
  return (
    <div className="contents" data-secao="executadoPor">
      {executores.map((e) => (
        <figure key={e.tecnicoId} className="min-w-0" data-executor={e.tecnicoId}>
          <div className="flex h-24 items-center justify-center overflow-hidden rounded-lg border border-surface-border bg-white p-2">
            {e.assinatura ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={e.assinatura} alt={`Assinatura de ${e.nome}`} className="max-h-full max-w-full object-contain" data-assinatura-executor />
            ) : (
              <span className={`${rubrica.className} block max-w-full px-1 text-center text-2xl sm:text-[1.75rem] leading-[1.1] text-ink break-words line-clamp-3`} data-rubrica-executor>{e.nome}</span>
            )}
          </div>
          <figcaption className="pt-1.5 text-xs">
            <span className="block font-semibold text-ink break-words" data-nome-executor>{e.nome}</span>
            <span className="block text-ink-muted">Executado por</span>
            {textoFuncaoRegistro(e) && <span className="block text-ink-muted" data-funcao-executor>{textoFuncaoRegistro(e)}</span>}
            <span className="block text-ink-subtle" data-conclusao-executor>{textoConclusaoExecutor(e.concluidoEm)}</span>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
