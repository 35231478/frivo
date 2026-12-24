import Link from "next/link";
import { ClipboardList } from "lucide-react";

/** A recusa de concluir por falta de resposta (PUT da atividade, 422) traz as pendências ou a falta de equipamento */
export const faltaResponder = (resposta: { pendencias?: unknown[]; semEquipamento?: boolean } | null | undefined): boolean =>
  !!resposta?.pendencias?.length || !!resposta?.semEquipamento;

/**
 * Ao lado do aviso "Para concluir, falta…": leva direto à tela em que se responde o checklist e o formulário.
 * `novaAba`: em Editar atividade, para não perder o que já foi alterado.
 */
export function ResponderOQueFalta({ osId, atividadeId, novaAba = false }: { osId: string; atividadeId: string; novaAba?: boolean }) {
  return (
    <Link href={`/ordens/${osId}/atividades/${atividadeId}/executar`} data-responder-o-que-falta={atividadeId} {...(novaAba && { target: "_blank", rel: "noopener" })}
      className="inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-surface-border bg-white px-3 py-2 max-md:min-h-11 text-sm font-semibold text-ink hover:border-primary-300 hover:text-primary-600">
      <ClipboardList className="w-4 h-4" aria-hidden /> Responder o que falta
    </Link>
  );
}
