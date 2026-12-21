import Link from "next/link";
import type { EquipamentoAtencao } from "@/lib/ocorrencias/portal-server";
import { PortalSecao, diaBR } from "@/components/portal/portal-ui";
import { FotoEquipamento } from "@/components/portal/foto-equipamento";
import { PontoEstado } from "@/components/tecnico/estado-linha";

const dias = (n: number) => (n === 0 ? "hoje" : n === 1 ? "1 dia" : `${n} dias`);

/**
 * A34 — "Equipamentos que precisam de atenção" no portal: os parados e em atenção ainda abertos, cada um com a foto do
 * problema, a situação, desde quando e a etapa (nas palavras do cliente). Sem linhas, nada aparece.
 */
export function AtencaoPortal({ itens, limite }: { itens: EquipamentoAtencao[]; limite?: number }) {
  if (!itens.length) return null;
  const mostrar = limite ? itens.slice(0, limite) : itens;
  return (
    <PortalSecao titulo="Equipamentos que precisam de atenção" apoio={itens.length} corpo="lista" data-portal-atencao={String(itens.length)}>
      {mostrar.map((o) => (
        <Link key={o.id} href={`/portal/equipamentos/${o.equipamentoId}`} data-atencao-linha={o.tipo}
          className="flex items-center gap-3 px-5 py-3 border-b border-surface-linha last:border-0 hover:bg-surface-page transition-colors">
          <FotoEquipamento src={o.foto} nome={o.equipamento} />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-ink break-words" data-atencao-nome>{o.equipamento}</div>
            {/* Jornada 20/12: no iPhone a linha cortava antes da sala ("Colégio Estadual João Carneiro..."); agora quebra */}
            <div className="text-xs text-ink-muted mt-0.5 break-words" data-atencao-local>{[o.unidade, o.local].filter(Boolean).join(" › ")}</div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <PontoEstado tom={o.tipo === "PARADO" ? "atrasada" : "a-fazer"} rotulo={o.situacao} />
              <span className="text-ink-muted tabular-nums">Desde {diaBR(o.desde)} ({dias(o.dias)})</span>
            </div>
          </div>
          <span className="shrink-0 max-w-[40%] text-right text-xs font-medium text-ink-muted" data-atencao-etapa>{o.etapa}</span>
        </Link>
      ))}
      {limite && itens.length > limite && (
        <Link href="/portal/equipamentos" className="block px-5 py-3 text-sm text-acento hover:underline font-medium">Ver todos os equipamentos</Link>
      )}
    </PortalSecao>
  );
}
