"use client";

import { ExcluirRegistro } from "@/components/exclusao/excluir-registro";
import Link from "next/link";
import { ChevronLeft, X } from "lucide-react";
import { usePainelSobreLista } from "@/components/listagem/painel-sobre-lista";
import { InativarRegistro } from "@/components/ui/inativar-registro";

/**
 * O topo do veículo como nos outros cadastros do Field: a placa, a marca e o modelo, o Inativar (ou Reativar) e o X
 * (no painel sobre a lista; fora dele, a seta para a lista).
 */
export function CabecalhoVeiculo({ id, placa, descricao, ativo }: { id: string; placa: string; descricao: string; ativo: boolean }) {
  const painel = usePainelSobreLista();
  return (
    <header className="flex items-start justify-between mb-6 gap-x-3 gap-y-3 flex-wrap" data-cabecalho-veiculo>
      <div className="flex items-start gap-3 min-w-0 flex-1">
        {!painel && (
          <Link href="/veiculos" aria-label="Voltar" data-voltar className="mt-1 p-2 rounded-lg text-ink-muted hover:text-acento hover:bg-white transition-colors">
            <ChevronLeft className="w-5 h-5" />
          </Link>
        )}
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold text-ink tracking-tight break-words" data-placa-veiculo>Veículo {placa}</h1>
          {descricao && <p className="text-sm text-ink-muted mt-1">{descricao}</p>}
        </div>
      </div>
      {/* No celular as ações descem para a linha de baixo e o X continua no alto, à direita */}
      <div className="flex items-center gap-2 flex-wrap order-3 w-full sm:order-2 sm:w-auto" data-acoes-veiculo-topo>
        <InativarRegistro url={`/api/veiculos/${id}`} modulo="veiculos" acaoReativar="gerenciar" variante="botao" ativo={ativo} nome={placa} entidade="veículo" />
        <ExcluirRegistro tipo="veiculo" id={id} nome={placa} variante="botao" voltarPara="/veiculos" />
      </div>
      {painel && (
        <button type="button" onClick={painel.fechar} aria-label="Fechar e voltar à lista" title="Fechar (Esc)" data-fechar-veiculo
          className="order-2 sm:order-3 shrink-0 inline-flex items-center justify-center w-11 h-11 rounded-lg border border-surface-border bg-white text-ink-muted hover:text-ink hover:border-primary-300">
          <X className="w-5 h-5" aria-hidden />
        </button>
      )}
    </header>
  );
}
