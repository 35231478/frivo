import type { ReactNode } from "react";
import { AutoPrint } from "@/components/orcamento/auto-print";
import { EstiloFolha } from "@/components/documento/estilo-documento";
import { RodapeDocumento, textoEmissao, TimbreEmpresa, type EmpresaDocumento } from "@/components/documento/timbre-empresa";

/** O que o cabeçalho dos impressos do financeiro lê da empresa */
export const SELECT_EMPRESA_FOLHA = {
  nome: true, nomeFantasia: true, cnpj: true, inscricaoEstadual: true, inscricaoMunicipal: true, email: true, telefone: true, site: true, logo: true,
  endereco: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true,
} as const;

/**
 * A folha dos impressos do financeiro (extrato, fluxo de caixa diário e competência) e da ficha do cliente: o timbre da empresa, à direita o
 * período e a data de emissão, o título no centro e, no pé de cada folha, o documento e "Página X de Y", como nos outros.
 */
export function FolhaImpressao({ titulo, empresa, dados, children, ...atributos }: {
  titulo: string; empresa: EmpresaDocumento | null; dados: readonly (readonly [string, string])[]; children: ReactNode;
} & Record<`data-${string}`, boolean | string>) {
  return (
    <div /* largura-propria: impressão: a largura da folha (lib/layout/largura-conteudo.ts) */ className="bg-white p-4 sm:p-6 print:p-0 text-ink max-w-4xl mx-auto" data-folhas {...atributos}>
      <EstiloFolha />
      {empresa && (
        <TimbreEmpresa empresa={empresa}>
          <dl className="sm:text-right sm:max-w-[45%] text-xs print:text-[11px] text-ink-muted space-y-0.5 [overflow-wrap:anywhere]">
            {dados.map(([rotulo, valor]) => <div key={rotulo}><dt className="inline">{rotulo} </dt><dd className="inline font-semibold text-ink">{valor}</dd></div>)}
            <div data-emissao>{textoEmissao(new Date())}</div>
          </dl>
        </TimbreEmpresa>
      )}
      <h1 className="text-center text-base font-bold tracking-wide text-ink my-5 print:mt-4 print:mb-1">{titulo.toLocaleUpperCase("pt-BR")}</h1>
      {children}
      {empresa && <RodapeDocumento empresa={empresa} documento={[titulo, dados[0]?.[1]].filter(Boolean).join(", ")} />}
      <AutoPrint />
    </div>
  );
}
