/**
 * T1 (14) — a IDENTIDADE da OS (tipo com o ponto na cor do tipo, localização inteira, cliente e equipamentos), um
 * desenho só para a linha do Meu dia/Agenda e para o topo da OS. A regra (o que vai em cada linha) é pura:
 * lib/tecnico/linha-os › identidadeDaOs.
 */
import { cn } from "@/lib/utils";
import type { identidadeDaOs } from "@/lib/tecnico/linha-os";

type Identidade = ReturnType<typeof identidadeDaOs>;

/** O ponto na cor do tipo de OS (a do cadastro Tipos de OS); sem cor válida, nada */
export function PontoTipo({ cor, className }: { cor: string | null; className?: string }) {
  if (!cor) return null;
  return <span className={cn("inline-block w-2.5 h-2.5 shrink-0 rounded-full", className)} style={{ backgroundColor: cor }} aria-hidden data-cor-tipo={cor} />;
}

/**
 * As três linhas: o tipo (peso), a localização inteira e, menor, o cliente e os equipamentos. `grande`: o topo da OS;
 * `destaque`: a próxima OS do dia (peso maior); `apagada`: concluída/cancelada; `recuo`: o espaço dos ícones da linha.
 */
export function LinhasIdentidadeOs({ id, grande, destaque, apagada, recuo, titulo }: {
  id: Identidade; grande?: boolean; destaque?: boolean; apagada?: boolean; recuo?: string;
  /** O nome inteiro no toque longo (o título da OS, quando o tipo é outro) */ titulo?: string;
}) {
  const cor = apagada ? "text-ink-muted" : "text-ink";
  return (
    <span className="block min-w-0 leading-snug" data-identidade-os>
      <span className={cn("flex items-center gap-2 min-w-0", recuo)} data-tipo-os-linha>
        <PontoTipo cor={id.cor} className={grande ? "w-3 h-3" : undefined} />
        <span className={cn("min-w-0 break-words", grande ? "text-2xl font-bold leading-tight" : destaque ? "text-base font-bold" : "text-[15px] font-semibold", cor)} title={titulo} data-tipo-os-texto>
          {id.tipo}
        </span>
      </span>
      {id.local && (
        <span className={cn("block break-words", recuo, grande ? "text-lg font-semibold" : "text-sm font-semibold", cor)} data-local-os title={id.local}>{id.local}</span>
      )}
      {(id.cliente || id.equip) && (
        <span className={cn("flex flex-wrap items-baseline gap-x-3 text-ink-muted", grande ? "text-base" : "text-sm")} data-cliente-linha>
          {id.cliente && <span className="min-w-0 break-words" data-cliente-os>{id.cliente}</span>}
          {id.cliente && id.equip && " "}
          {id.equip && <span className="shrink-0 tabular-nums" data-equipamentos-os>{id.equip}</span>}
        </span>
      )}
    </span>
  );
}
