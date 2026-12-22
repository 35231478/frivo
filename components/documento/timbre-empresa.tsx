import type { ReactNode } from "react";
import { timbreEmpresa, type EmpresaTimbre } from "@/lib/orcamentos/proposta";
import { formatarCpfCnpj, formatarData, formatarTelefone } from "@/lib/utils";
import { neutro } from "@/lib/ui/tokens";

export type EmpresaDocumento = EmpresaTimbre & { logo?: string | null };

/**
 * Timbre dos documentos da empresa: logo, nome, razão social (quando difere), CNPJ/IE/IM, endereço e contatos — do
 * cadastro da empresa. À direita, o bloco do documento (número etc.).
 * `semIniciais`: sem logo, só o nome (a medição já era assim; o padrão dos demais está na PROP-D4).
 */
export function TimbreEmpresa({ empresa, semIniciais = false, children }: { empresa: EmpresaDocumento; semIniciais?: boolean; children?: ReactNode }) {
  const timbre = timbreEmpresa(empresa, { doc: formatarCpfCnpj, tel: formatarTelefone });
  return (
    <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 sm:gap-6 pb-5 border-b-2 border-primary-500 break-inside-avoid" data-timbre>
      <div className="flex items-start gap-4 flex-1 min-w-0">
        {empresa.logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={empresa.logo} alt={`Logo ${timbre.titulo}`} className="w-16 h-16 sm:w-20 sm:h-20 object-contain shrink-0" data-logo-empresa />
        ) : !semIniciais && (
          <div className="w-16 h-16 sm:w-20 sm:h-20 shrink-0 rounded-lg bg-acento flex items-center justify-center text-white font-display text-2xl font-bold" aria-hidden>
            {timbre.titulo.slice(0, 2).toUpperCase()}
          </div>
        )}
        <div className="min-w-0 space-y-0.5">
          <p className="text-lg sm:text-xl font-bold text-ink leading-tight" data-timbre-nome>{timbre.titulo}</p>
          {timbre.razaoSocial && <p className="text-xs text-ink-muted">{timbre.razaoSocial}</p>}
          {timbre.documentos && <p className="text-xs text-ink-muted" data-timbre-documentos>{timbre.documentos}</p>}
          {timbre.endereco && <p className="text-xs text-ink-muted">{timbre.endereco}</p>}
          {timbre.contato && <p className="text-xs text-ink-muted [overflow-wrap:anywhere]" data-timbre-contato>{timbre.contato}</p>}
        </div>
      </div>
      {children}
    </header>
  );
}

/** DOC-09: a data de emissão de todos os documentos */
export const textoEmissao = (quando: Date | string) => `Emitido em ${formatarData(quando, "dd/MM/yyyy 'às' HH:mm")}`;

/**
 * DOC-09 — O CABEÇALHO ÚNICO dos documentos (relatórios, OS, orçamento, medição, recibo): o timbre da empresa; à direita
 * o rótulo com "Nº", o número e "Emitido em dd/mm/aaaa às hh:mm" (`children` embaixo: a situação, a referência, a marca
 * da versão interna); e o título no centro, em caixa alta.
 */
export function CabecalhoDocumento({ empresa, rotulo, numero, titulo, emitidoEm, textoEmitido, semIniciais, atributosNumero, children }: {
  empresa: EmpresaDocumento;
  /** O "Emitido em …" já escrito (o relatório no idioma do seletor); sem ele, o de sempre, em português */
  textoEmitido?: (quando: Date | string) => string;
  /** "Ordem de serviço", "Relatório", "Orçamento", "Medição", "Recibo" (o "Nº" vem daqui) */
  rotulo: string;
  numero: string;
  titulo?: string | null;
  /** Sem a data, a hora em que o documento é gerado */
  emitidoEm?: Date | string | null;
  semIniciais?: boolean;
  /** Atributos do número (os testes e a impressão acham o número por eles) */
  atributosNumero?: Record<string, string | boolean>;
  children?: ReactNode;
}) {
  return (
    <>
      <TimbreEmpresa empresa={empresa} semIniciais={semIniciais}>
        <div className="sm:text-right shrink-0" data-identificacao-documento>
          <p className="text-xs uppercase tracking-wider text-ink-muted" data-rotulo-documento>{rotulo} Nº</p>
          {/* Números tabulares na fonte normal, sem mono (FIN-47) */}
          <p className="text-2xl font-bold text-primary-600 tabular-nums" data-numero-documento {...atributosNumero}>{numero}</p>
          <p className="text-xs text-ink-muted" data-emissao-documento>{(textoEmitido ?? textoEmissao)(emitidoEm ?? new Date())}</p>
          {children}
        </div>
      </TimbreEmpresa>
      {titulo && <h1 className="text-center text-base font-bold tracking-wide text-ink my-5" data-titulo-documento>{titulo.toLocaleUpperCase("pt-BR")}</h1>}
    </>
  );
}

/** "Empresa · CNPJ …": o começo do rodapé de todos os documentos */
export function textoRodape(empresa: Pick<EmpresaTimbre, "nome" | "nomeFantasia" | "cnpj">): string {
  return `${empresa.nomeFantasia?.trim() || empresa.nome}${empresa.cnpj?.trim() ? ` · CNPJ ${formatarCpfCnpj(empresa.cnpj)}` : ""}`;
}

/** Texto seguro dentro de uma string CSS: o que não for letra, número ou pontuação simples vira escape (\3c etc.) */
export function textoCss(texto: string): string {
  return texto.replace(/[^\p{L}\p{N} .,·\-/()&]/gu, (c) => `\\${c.codePointAt(0)!.toString(16)} `);
}

/**
 * DOC-09 — O RODAPÉ ÚNICO: "Empresa · CNPJ" e, ao lado, o que o documento acrescenta (`children`: "Documento
 * eletrônico", "Versão interna — não enviar ao cliente"). Na impressão, "Empresa · CNPJ · Página x de y" vai no pé de
 * CADA folha (caixa de margem do `@page`; o Chrome desenha, o Safari ainda não) e sai da linha do fim do documento.
 */
export function RodapeDocumento({ empresa, children }: { empresa: Pick<EmpresaTimbre, "nome" | "nomeFantasia" | "cnpj">; children?: ReactNode }) {
  const texto = textoRodape(empresa);
  return (
    <>
      <style>{`@page { @bottom-center { content: "${textoCss(texto)} · Página " counter(page) " de " counter(pages); font: 8pt sans-serif; color: ${neutro.secundario}; } }`}</style>
      <footer className={`mt-8 pt-3 border-t border-surface-border text-[11px] text-ink-subtle flex flex-wrap justify-between gap-x-4 gap-y-1 break-inside-avoid print:justify-end ${children ? "" : "print:hidden"}`} data-rodape-documento>
        <span className="print:hidden" data-rodape-empresa>{texto}</span>
        {children && <span data-rodape-extra>{children}</span>}
      </footer>
    </>
  );
}
