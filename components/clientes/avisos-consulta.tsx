"use client";

import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { MudancasDaConsulta } from "@/lib/clientes/consulta-cnpj";

/** O retorno da consulta do CNPJ que pede decisão: situação que não é ativa, razão social e endereço que mudaram */
export function AvisosDaConsulta({ situacao, mudancas, onManterRazao, onUsarEndereco }: {
  situacao: string | null; mudancas: MudancasDaConsulta | null;
  onManterRazao: (era: string) => void; onUsarEndereco: (campos: NonNullable<MudancasDaConsulta["endereco"]>["campos"]) => void;
}) {
  const razao = mudancas?.razaoSocial, endereco = mudancas?.endereco;
  if (!situacao && !razao && !endereco) return null;
  return (
    <div role="status" className="rounded-lg border border-atencao/40 bg-atencao-claro px-3 py-2.5 space-y-2 text-sm text-ink" data-avisos-consulta>
      {situacao && (
        <p className="flex items-start gap-2 font-medium" data-situacao-cnpj><AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-atencao-texto" aria-hidden />{situacao}</p>
      )}
      {razao && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2" data-razao-mudou>
          <p className="min-w-0 flex-1 break-words">Razão social alterada na Receita Federal: era <strong>{razao.era}</strong>, agora <strong>{razao.agora}</strong>.</p>
          <Button type="button" variant="secondary" className="shrink-0 self-start sm:self-auto" onClick={() => onManterRazao(razao.era)}>Manter a anterior</Button>
        </div>
      )}
      {endereco && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2" data-endereco-mudou>
          <p className="min-w-0 flex-1 break-words">Endereço diferente na Receita Federal: <strong>{endereco.agora}</strong>.</p>
          <Button type="button" variant="secondary" className="shrink-0 self-start sm:self-auto" onClick={() => onUsarEndereco(endereco.campos)}>Usar este endereço</Button>
        </div>
      )}
    </div>
  );
}
