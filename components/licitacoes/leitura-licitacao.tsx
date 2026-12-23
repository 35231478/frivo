"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ExternalLink, FileText, FolderOpen, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatarData, formatarMoeda } from "@/lib/utils";
import { chaveDiaBR, horaBR } from "@/lib/fuso";
import { ROTULO_ETAPA, ROTULO_MODALIDADE, ROTULO_MOTIVO, ROTULO_REGULAMENTO } from "@/lib/licitacoes/regras";
import type { LicitacaoLinha } from "@/lib/licitacoes/servidor";

const rotulo = (mapa: Record<string, string>, v: string | null) => (v ? mapa[v] ?? v : null);

function Linha({ titulo, children, largo, dado }: { titulo: string; children: ReactNode; largo?: boolean; dado: string }) {
  if (children == null || children === "") return null;
  return (
    <div className={largo ? "sm:col-span-2" : undefined} data-leitura-campo={dado}>
      <dt className="text-xs text-ink-muted">{titulo}</dt>
      <dd className="text-sm text-ink break-words whitespace-pre-line">{children}</dd>
    </div>
  );
}

/**
 * CO-05 (decisão do Edione): clicar na licitação abre em LEITURA, para quem vê Licitações. Alterar é só pelo Editar
 * (aqui no rodapé ou no menu do cartão), com a permissão de editar de sempre.
 */
export function LeituraLicitacao({ l, podeEditar, onEditar, onFechar, semRodape = false }: {
  l: LicitacaoLinha; podeEditar: boolean; onEditar: () => void; onFechar: () => void;
  /** Na ficha: só os dados (o Editar fica no cabeçalho da ficha) */
  semRodape?: boolean;
}) {
  const encerrada = l.encerradaEm != null;
  return (
    <div className="space-y-4" data-leitura-licitacao={l.id}>
      <dl className="grid gap-3 sm:grid-cols-2">
        <Linha titulo="Número" dado="numero">{l.numero}</Linha>
        <Linha titulo="Etapa" dado="etapa">{ROTULO_ETAPA[l.etapa as keyof typeof ROTULO_ETAPA] ?? l.etapa}</Linha>
        <Linha titulo="Órgão" dado="orgao" largo>{l.orgao}</Linha>
        <Linha titulo="Objeto" dado="objeto" largo>{l.objeto}</Linha>
        <Linha titulo="Modalidade" dado="modalidade">{rotulo(ROTULO_MODALIDADE, l.modalidade)}</Linha>
        <Linha titulo="Regulamento" dado="regulamento">{rotulo(ROTULO_REGULAMENTO, l.regulamento)}</Linha>
        <Linha titulo="Sessão" dado="sessao">{l.sessaoEm ? `${formatarData(chaveDiaBR(l.sessaoEm))} às ${horaBR(l.sessaoEm)}` : null}</Linha>
        <Linha titulo="Responsável" dado="responsavel">{l.responsavelNome}</Linha>
        <Linha titulo="Valor estimado" dado="valor-estimado">{l.valorEstimado != null ? formatarMoeda(l.valorEstimado) : null}</Linha>
        <Linha titulo="Valor da proposta" dado="valor-proposta">{l.valorProposta != null ? formatarMoeda(l.valorProposta) : null}</Linha>
        <Linha titulo="Portal" dado="portal">{l.portal}</Linha>
        <Linha titulo="Observação" dado="observacao" largo>{l.observacao}</Linha>
        {encerrada && (
          <>
            <Linha titulo="Encerrada em" dado="encerrada-em">{formatarData(l.encerradaEm)}</Linha>
            <Linha titulo="Nossa posição" dado="posicao">{l.posicao ? `${l.posicao}º lugar` : null}</Linha>
            <Linha titulo="Vencedor" dado="vencedor">{l.vencedor}</Linha>
            <Linha titulo="Valor do vencedor" dado="valor-vencedor">{l.valorVencedor != null ? formatarMoeda(l.valorVencedor) : null}</Linha>
            <Linha titulo="Motivo" dado="motivo">{rotulo(ROTULO_MOTIVO, l.motivo)}</Linha>
            <Linha titulo="Observação do resultado" dado="resultado-obs" largo>{l.resultadoObs}</Linha>
          </>
        )}
      </dl>
      {(l.arquivo || l.linkEdital) && (
        <div className="flex flex-wrap gap-3 text-sm">
          {l.arquivo && (
            <a href={`/api/licitacoes/${l.id}/arquivo?inline=1`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-acento hover:underline" data-leitura-edital>
              <FileText className="w-4 h-4" aria-hidden /> Ver o edital
            </a>
          )}
          {l.linkEdital && (
            <a href={l.linkEdital} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-acento hover:underline" data-leitura-link>
              <ExternalLink className="w-4 h-4" aria-hidden /> Abrir o link
            </a>
          )}
        </div>
      )}
      {!semRodape && <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onFechar}>Fechar</Button>
        <Link href={`/licitacoes/${l.id}`} className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-1.5 text-xs font-medium text-acento hover:bg-acento-claro" data-abrir-ficha>
          <FolderOpen className="w-4 h-4" aria-hidden /> Abrir ficha
        </Link>
        {podeEditar && (
          <Button size="sm" onClick={onEditar} data-editar-da-leitura>
            <Pencil className="w-4 h-4" aria-hidden /> Editar
          </Button>
        )}
      </div>}
    </div>
  );
}
