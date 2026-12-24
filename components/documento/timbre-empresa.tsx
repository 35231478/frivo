import type { ReactNode } from "react";
import { timbreEmpresa, type EmpresaTimbre } from "@/lib/orcamentos/proposta";
import { formatarCpfCnpj, formatarData, formatarTelefone } from "@/lib/utils";
import { neutro } from "@/lib/ui/tokens";

export type EmpresaDocumento = EmpresaTimbre & { logo?: string | null };

/**
 * Timbre dos documentos da empresa: logo, nome, razão social (quando difere), CNPJ/IE/IM, endereço e contatos — do
 * cadastro da empresa. À direita, o bloco do documento (número etc.).
 * A logo ocupa a altura do timbre e a largura que tiver, até o teto: a larga e a alta ficam legíveis (num quadrado, a larga
 * saía com menos de um centímetro de altura).
 * `semIniciais`: sem logo, só o nome (a medição já era assim; o padrão dos demais está na PROP-D4).
 */
export function TimbreEmpresa({ empresa, semIniciais = false, children }: { empresa: EmpresaDocumento; semIniciais?: boolean; children?: ReactNode }) {
  const timbre = timbreEmpresa(empresa, { doc: formatarCpfCnpj, tel: formatarTelefone });
  return (
    <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 sm:gap-6 pb-5 print:pb-3 border-b-2 border-primary-500 break-inside-avoid" data-timbre>
      <div className="flex items-start gap-4 flex-1 min-w-0">
        {empresa.logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={empresa.logo} alt={`Logo ${timbre.titulo}`} className="h-16 sm:h-20 print:h-[5.5rem] w-auto max-w-[8rem] sm:max-w-[10rem] object-contain object-left-top shrink-0" data-logo-empresa />
        ) : !semIniciais && (
          <div className="w-16 h-16 sm:w-20 sm:h-20 shrink-0 rounded-lg bg-acento flex items-center justify-center text-white font-display text-2xl font-bold" aria-hidden>
            {timbre.titulo.slice(0, 2).toUpperCase()}
          </div>
        )}
        <div className="min-w-0 space-y-0.5">
          <p className="text-lg sm:text-xl font-bold text-ink leading-tight" data-timbre-nome>{timbre.titulo}</p>
          {timbre.razaoSocial && <p className="text-xs print:text-[11px] text-ink-muted">{timbre.razaoSocial}</p>}
          {timbre.documentos && <p className="text-xs print:text-[11px] text-ink-muted" data-timbre-documentos>{timbre.documentos}</p>}
          {timbre.endereco && <p className="text-xs print:text-[11px] text-ink-muted">{semCepSolto(timbre.endereco)}</p>}
          {timbre.contato && <p className="text-xs print:text-[11px] text-ink-muted [overflow-wrap:anywhere]" data-timbre-contato><EmPartes texto={timbre.contato} /></p>}
        </div>
      </div>
      {children}
    </header>
  );
}

/** O endereço em uma linha, com "CEP 78000-000" sempre inteiro (não parte no fim da linha) */
export function semCepSolto(endereco: string): ReactNode {
  const i = endereco.lastIndexOf("CEP ");
  return i < 0 ? endereco : <>{endereco.slice(0, i)}<span className="whitespace-nowrap">{endereco.slice(i)}</span></>;
}

/**
 * "Telefone · e-mail · site": cada parte inteira na linha, e o ponto só entre duas partes da mesma linha (o da primeira de
 * cada linha fica fora da caixa e não aparece). Antes o ponto sobrava no fim da linha.
 */
export function EmPartes({ texto }: { texto: string }) {
  return (
    <span className="block overflow-hidden">
      <span className="-ml-2.5 flex flex-wrap">
        {texto.split(" · ").map((p, i, todas) => (
          <span key={i} className="relative min-w-0 pl-2.5 [overflow-wrap:anywhere]">
            {i > 0 && <span className="absolute left-1">· </span>}{p}{i < todas.length - 1 ? " " : ""}
          </span>
        ))}
      </span>
    </span>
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
      {titulo && <h1 className="text-center text-base font-bold tracking-wide text-ink my-5 print:mt-4 print:mb-1" data-titulo-documento>{titulo.toLocaleUpperCase("pt-BR")}</h1>}
    </>
  );
}

const curto = (texto: string, max: number) => (texto.length > max ? `${texto.slice(0, max - 1).trimEnd()}…` : texto);

/**
 * O CABEÇALHO DA 2ª FOLHA EM DIANTE (a 1ª tem o timbre): à esquerda a empresa, o CNPJ e o contato; à direita o documento, o
 * número e o cliente. Fica na margem do `@page`, como o rodapé: não tira lugar do conteúdo nem muda onde a folha vira. O
 * Chrome e o Edge desenham; no Safari o documento sai como antes.
 * `folha`: o nome da folha, para a impressão com vários documentos dar a cada um o seu cabeçalho e o seu rodapé.
 */
export function CabecalhoDasFolhas({ empresa, documento, cliente, folha }: { empresa: EmpresaTimbre; documento: string; cliente: string; folha: string }) {
  const e = timbreEmpresa(empresa, { doc: formatarCpfCnpj, tel: formatarTelefone });
  const linhas = (de: (string | null | undefined)[]) => de.filter((l): l is string => !!l?.trim()).map((l) => textoCss(curto(l.trim(), 74))).join("\\a ");
  const cnpj = empresa.cnpj?.trim() ? `CNPJ ${formatarCpfCnpj(empresa.cnpj)}` : null;
  const letra = `font: 8pt/1.35 sans-serif; color: ${neutro.secundario}; vertical-align: middle; white-space: pre-line;`;
  return (
    <style data-cabecalho-das-folhas>{`@page ${folha} { @top-left { content: "${linhas([e.titulo, [cnpj, e.contato].filter(Boolean).join(" · ")])}"; text-align: left; width: 58%; ${letra} } @top-right { content: "${linhas([documento, `Cliente: ${cliente}`])}"; text-align: right; width: 42%; ${letra} } }
@page ${folha}:first { @top-left { content: none; } @top-right { content: none; } }
@media print { [data-folha="${folha}"] { page: ${folha}; } }`}</style>
  );
}

/** O nome da folha no CSS, a partir do código do documento: "ORC-2026-0015" → "folha-ORC-2026-0015" */
export const nomeDaFolha = (codigo: string) => `folha-${codigo.replace(/[^A-Za-z0-9-]/g, "-")}`;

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
 * eletrônico", "Versão interna — não enviar ao cliente"). Na impressão, o pé de CADA folha tem, à esquerda, "Documento ·
 * Empresa · CNPJ" e, à direita, "Página x de y" (caixas de margem do `@page`; o Chrome desenha, o Safari ainda não).
 * `documento` ("Orçamento Nº 2026-0042"): só no pé da folha; no fim do documento ele chegava a abrir uma folha só para si.
 */
export function RodapeDocumento({ empresa, documento, folha, children }: { empresa: Pick<EmpresaTimbre, "nome" | "nomeFantasia" | "cnpj">; documento?: string; /** Ver CabecalhoDasFolhas */ folha?: string; children?: ReactNode }) {
  const texto = textoRodape(empresa);
  // O documento e o CNPJ não se partem quando o nome da empresa é longo
  const pe = [documento?.replace(/ /g, "\u00a0"), texto.replace(/CNPJ .*$/, (c) => c.replace(/ /g, "\u00a0").replace(/-/g, "\u2011"))].filter(Boolean).join(" · ");
  const letra = `font: 8pt sans-serif; color: ${neutro.secundario}; vertical-align: middle;`;
  return (
    <>
      <style>{`@page ${folha ? `${folha} ` : ""}{ @bottom-left { content: "${textoCss(pe)}"; text-align: left; width: 82%; ${letra} } @bottom-right { content: "Página " counter(page) " de " counter(pages); text-align: right; white-space: nowrap; ${letra} } }`}</style>
      <footer className={`mt-8 pt-3 border-t border-surface-border text-[11px] text-ink-subtle flex flex-wrap justify-between gap-x-4 gap-y-1 break-inside-avoid print:justify-end ${children ? "" : "print:hidden"}`} data-rodape-documento>
        <span className="print:hidden" data-rodape-empresa>{texto}</span>
        {documento && <span className="print:hidden" data-rodape-numero>{documento}</span>}
        {children && <span data-rodape-extra>{children}</span>}
      </footer>
    </>
  );
}
