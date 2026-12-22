import type { ReactNode } from "react";
import { AutoPrint } from "@/components/orcamento/auto-print";
import { RodapeDocumento, textoEmissao } from "@/components/documento/timbre-empresa";
import { formatarCpfCnpj } from "@/lib/utils";

type Empresa = { nome: string; nomeFantasia: string | null; cnpj: string };

/**
 * A folha dos impressos do financeiro (extrato, fluxo de caixa diário e competência): margem em todas as folhas, a empresa com o
 * CNPJ, a data de emissão e, no pé de cada folha, "Página x de y", como nos outros documentos.
 */
export function FolhaImpressao({ titulo, empresa, dados, children, ...atributos }: {
  titulo: string; empresa: Empresa | null; dados: readonly (readonly [string, string])[]; children: ReactNode;
} & Record<`data-${string}`, boolean | string>) {
  return (
    <div /* largura-propria: impressão: a largura da folha (lib/layout/largura-conteudo.ts) */ className="bg-white p-6 print:p-0 text-[12px] text-ink max-w-5xl mx-auto" {...atributos}>
      <style>{`@page { size: A4; margin: 1.3cm; } @media print { html, body { background: white !important; } }`}</style>
      <header className="flex items-start justify-between gap-4 mb-4">
        <div>
          <h1 className="text-lg font-bold">{titulo}</h1>
          <p className="text-ink-muted">{[empresa?.nomeFantasia || empresa?.nome, empresa?.cnpj && `CNPJ ${formatarCpfCnpj(empresa.cnpj)}`].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="text-right text-ink-muted">
          {dados.map(([rotulo, valor]) => <p key={rotulo}>{rotulo}: <strong className="text-ink">{valor}</strong></p>)}
          <p data-emissao>{textoEmissao(new Date())}</p>
        </div>
      </header>
      {children}
      {empresa && <RodapeDocumento empresa={empresa} />}
      <AutoPrint />
    </div>
  );
}
