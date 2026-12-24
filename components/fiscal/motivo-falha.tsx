"use client";

import Link from "next/link";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { atalhosDoMotivo, explicarMotivo } from "@/lib/nfse/motivo";

const ROTULO_ORIGINAL = "Resposta recebida:";

/**
 * Frente F, item 3a: o motivo da falha da NFS-e no TOPO, com o atalho para onde se corrige (lib/nfse/motivo).
 * Campo conhecido: o que está errado em português, o botão que abre o cadastro nele e a resposta original embaixo.
 * Usado na nota recusada (gaveta da central e cartão da fatura ou da OS) e no erro do envio (janela de emissão).
 * Quem pode: os atalhos de configuração pedem Financeiro › Fiscal sem somente leitura; o do cliente, Clientes › Editar.
 */
export function MotivoFalha({ motivo, titulo = "Não foi possível emitir a NFS-e", clienteId, servicoId, dica, dados }: {
  motivo: string; titulo?: string; clienteId?: string | null; servicoId?: string | null; dica?: string | null;
  dados?: Record<`data-${string}`, string | boolean>;
}) {
  const { pode, somenteLeitura } = usePermissoes();
  const atalhos = atalhosDoMotivo(motivo, {
    clienteId, servicoId,
    podeConfigurar: !somenteLeitura && pode("financeiro", "fiscal"),
    podeEditarCliente: !somenteLeitura && pode("clientes", "editar"),
  });
  const explicacoes = explicarMotivo(motivo);
  return (
    <div role="alert" className="rounded-lg border border-atrasado/30 bg-atrasado-claro text-atrasado-texto px-3 py-2.5 flex gap-2.5" data-motivo-falha {...dados}>
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
      <div className="min-w-0 space-y-1.5">
        <p className="font-semibold">{titulo}</p>
        {explicacoes.length > 0 ? (
          <>
            {explicacoes.map((e) => <p key={`${e.area}-${e.campo}`} data-motivo-explicado={e.campo ?? e.area}>{e.texto}</p>)}
            <p className="text-xs break-words opacity-80" data-motivo-original>{ROTULO_ORIGINAL} {motivo}</p>
          </>
        ) : <p className="break-words">{motivo}</p>}
        {dica && <p className="text-xs">{dica}</p>}
        {atalhos.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-0.5">
            {atalhos.map((a) => (
              <Link key={a.href} href={a.href} data-atalho-motivo={a.area}
                className="inline-flex items-center gap-1.5 min-h-9 max-md:min-h-11 px-3 rounded-lg border border-atrasado/40 bg-white text-sm font-semibold text-atrasado-texto hover:bg-atrasado-claro">
                {a.rotulo} <ArrowRight className="w-3.5 h-3.5" aria-hidden />
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
