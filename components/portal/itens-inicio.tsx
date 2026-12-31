"use client";

import Link from "next/link";
import { PontoEstado } from "@/components/tecnico/estado-linha";
import { useLotes, VerMaisLote } from "@/components/ui/em-lotes";
import type { ItemAguardando } from "@/lib/portal/inicio";

/**
 * As linhas dos blocos do Início que pedem uma ação: o que falta aprovar ou assinar, os boletos em aberto e os avisos.
 * Uma linha por item, com o link da ação à direita. `limite`: o resto abre em "Ver mais", na própria tela.
 */

function Conteudo({ item }: { item: ItemAguardando }) {
  return (
    <div className="flex items-center justify-between gap-3 px-5 py-3">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-ink break-words">{item.principal}</p>
        {(item.apoio.length > 0 || item.estado) && (
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-ink-muted">
            {item.estado && <PontoEstado tom={item.estado.tom} rotulo={item.estado.rotulo} />}
            {item.apoio.map((a) => <span key={a} className="min-w-0 break-words">{a}</span>)}
          </p>
        )}
      </div>
      <div className="shrink-0 flex items-center gap-4 text-sm">
        {item.valor && <span className="tabular-nums text-ink" data-valor-aguardando>{item.valor}</span>}
        {item.acao && <span className="font-medium text-acento" data-acao-aguardando>{item.acao}</span>}
      </div>
    </div>
  );
}

export function ItensInicio({ itens, limite }: { itens: ItemAguardando[]; limite?: number }) {
  const lote = useLotes(itens.length, "", { tamanho: limite ?? Math.max(itens.length, 1) });
  return (
    <>
      <ul>
        {itens.slice(0, lote.mostrados).map((i) => (
          <li key={i.chave} className="border-b border-surface-linha last:border-0" data-item-aguardando={i.tipo}>
            {!i.href ? <Conteudo item={i} />
              : i.externo ? <a href={i.href} target="_blank" rel="noopener noreferrer" className="block hover:bg-surface-page transition-colors"><Conteudo item={i} /></a>
                : <Link href={i.href} className="block hover:bg-surface-page transition-colors"><Conteudo item={i} /></Link>}
          </li>
        ))}
      </ul>
      <VerMaisLote {...lote} className="border-t border-surface-linha px-5 py-3" />
    </>
  );
}
