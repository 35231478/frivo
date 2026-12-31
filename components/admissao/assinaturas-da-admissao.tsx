import { StatusPill } from "@/components/ui/status-pill";
import { ROTULO_DOCUMENTO, type ItemDaFila } from "@/lib/admissao/fila";
import { formatarData } from "@/lib/utils";

/** Para o RH: o contrato e os documentos da admissão, com o que falta assinar e o que foi recusado */
export function AssinaturasDaAdmissao({ itens }: { itens: ItemDaFila[] }) {
  if (!itens.length) return null;
  return (
    <div data-assinaturas-admissao>
      <p className="text-xs uppercase tracking-wider text-ink-muted mb-1">Assinaturas</p>
      <ul className="divide-y divide-surface-linha border border-surface-border rounded-lg">
        {itens.map((i) => (
          <li key={i.id ?? i.titulo} className="flex items-center justify-between gap-3 px-3 py-2" data-assinatura-item={i.situacao}>
            <span className="min-w-0">
              <span className="block text-sm text-ink break-words">{i.titulo}</span>
              <span className="block text-xs text-ink-muted break-words">
                {i.obrigatorio ? "Obrigatório" : "Voluntário"}{i.em && ` · ${formatarData(i.em, "dd/MM/yyyy HH:mm")}`}{i.motivo && ` · ${i.motivo}`}
              </span>
            </span>
            <StatusPill tom={i.situacao === "ASSINADO" ? "ok" : i.situacao === "PENDENTE" && i.obrigatorio ? "atencao" : "previsto"} className="shrink-0">{ROTULO_DOCUMENTO[i.situacao]}</StatusPill>
          </li>
        ))}
      </ul>
    </div>
  );
}
