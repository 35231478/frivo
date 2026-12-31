import Link from "next/link";
import { Dica } from "@/components/ui/dica";
import { formatarData } from "@/lib/utils";
import { AVISO_EXPERIENCIA_DIAS, ROTULO_PERIODO, textoFaltam } from "@/lib/admissao/experiencia";
import type { NaExperiencia } from "@/lib/admissao/experiencia-server";

/** Quantos aparecem abertos; o resto fica em "Ver os outros" */
const ABERTOS = 5;

/** Quem está perto do fim da experiência. Sem ninguém na janela, o painel não existe. */
export function PainelExperiencia({ itens, abreFicha }: { itens: NaExperiencia[]; abreFicha: boolean }) {
  if (!itens.length) return null;
  const linhas = (lista: NaExperiencia[]) => (
    <ul className="divide-y divide-surface-linha">
      {lista.map((i) => (
        <li key={i.id} className="flex items-center justify-between gap-3 px-4 py-2.5" data-experiencia={i.id}>
          <div className="min-w-0">
            {abreFicha
              ? <Link prefetch={false} href={`/colaboradores/${i.id}/editar`} className="block truncate text-sm font-medium text-ink hover:text-primary-600">{i.nome}</Link>
              : <span className="block truncate text-sm font-medium text-ink">{i.nome}</span>}
            <span className="block text-xs text-ink-muted break-words">{[i.cargo, `${ROTULO_PERIODO[i.periodo]}, ${i.dias} dias`].filter(Boolean).join(" · ")}</span>
          </div>
          <div className="shrink-0 text-right">
            <span className={`block text-sm font-medium ${i.faltam <= 3 ? "text-atrasado" : "text-atencao-texto"}`}>{textoFaltam(i.faltam)}</span>
            <span className="block text-xs text-ink-muted">{formatarData(i.fim)}</span>
          </div>
        </li>
      ))}
    </ul>
  );
  const resto = itens.length - ABERTOS;
  return (
    <section id="experiencia" aria-labelledby="experiencia-titulo" className="scroll-mt-20 bg-white rounded-card shadow-card border border-surface-border" data-painel-experiencia={itens.length}>
      <h2 id="experiencia-titulo" className="flex items-center gap-2 px-4 pt-3 pb-1.5 text-sm font-semibold text-ink">
        Fim da experiência
        <Dica
          rotulo="Fim da experiência"
          texto={`Colaboradores ativos com a experiência ou a prorrogação terminando nos próximos ${AVISO_EXPERIENCIA_DIAS} dias. A conta parte da data de admissão e dos prazos em Configurações › Admissão digital.`}
        />
        <span className="font-normal text-ink-muted">{itens.length}</span>
      </h2>
      {linhas(itens.slice(0, ABERTOS))}
      {resto > 0 && (
        <details className="border-t border-surface-linha">
          <summary className="cursor-pointer px-4 py-2.5 text-sm text-primary-700">{resto === 1 ? "Ver mais 1" : `Ver mais ${resto}`}</summary>
          {linhas(itens.slice(ABERTOS))}
        </details>
      )}
    </section>
  );
}
