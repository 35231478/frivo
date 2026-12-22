"use client";

import Link from "next/link";
import { Pencil, Eye } from "lucide-react";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { cn } from "@/lib/utils";
import { ALVO_TOQUE } from "@/lib/listas/alvo-toque";

/**
 * Ação da linha do cadastro na lista (tela única, 22/12, decisão do Edione): só "Editar". O resto (Orçar, Vender,
 * Imprimir, Inativar ou Reativar e Excluir) fica em "Mais ações" do cadastro aberto (components/clientes/mais-acoes-cliente).
 * Quem pode editar vai direto à edição pelo lápis; quem não pode abre a ficha em consulta pelo olho.
 */
export function ClienteAcoes({ id, nome }: { id: string; nome?: string }) {
  const { pode } = usePermissoes();
  const podeEditar = pode("clientes", "editar");
  const fichaHref = podeEditar ? `/clientes/${id}/editar` : `/clientes/${id}`;
  const alvo = nome ?? "cliente";
  // QA-62: no celular o ícone tem 44 px de área de toque (lib/listas/alvo-toque)
  const btn = cn(ALVO_TOQUE, "p-1.5 rounded text-ink-muted hover:text-primary-600 hover:bg-primary-50 transition-colors");
  return (
    <span className="inline-flex items-center justify-end" data-acoes-cliente={id}>
      <Link prefetch={false} href={fichaHref} aria-label={`${podeEditar ? "Editar" : "Ver"} ${alvo}`} title={podeEditar ? "Editar" : "Ver"} className={btn} data-abrir-cliente>
        {podeEditar ? <Pencil className="w-4 h-4" aria-hidden /> : <Eye className="w-4 h-4" aria-hidden />}
      </Link>
    </span>
  );
}
