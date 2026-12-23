"use client";

import Link from "next/link";
import { TabelaPro, type ColunaPro } from "@/components/listagem/tabela-pro";
import { PLANILHA } from "@/lib/planilha";
import { cn, formatarData } from "@/lib/utils";
import {
  ehPausa, ESTADO_DA_SITUACAO, linhaPausada, PRAZOS, ROTULO_ESTADO, ROTULO_SITUACAO_PRAZO,
  type EstadoCumprimento, type LinhaCumprimento, type PrazoRelatado, type SituacaoPrazoRelatado,
} from "@/lib/prazos/cumprimento";
import { TITULO_PRAZO } from "@/lib/relatorios-operacional/tabelas";

/**
 * A cor diz o estado; a palavra, sozinha, já basta (a cor reforça, não substitui).
 * "Causa do cliente" NÃO usa o tom de atraso: não é a equipe que está em falta ali, e pintar de
 * vermelho um prazo que o contrato tira da conta contaria a história errada ao cliente.
 */
export const PILULA: Record<EstadoCumprimento, string> = {
  CUMPRIDO: "pill-ok", DESCUMPRIDO: "pill-atrasado", CAUSA_CLIENTE: "pill-acento", SEM_REGISTRO: "pill-previsto",
};
/** O prazo que ainda corre: em risco pede atenção; dentro do prazo, neutro */
export const pilulaDaSituacao = (s: SituacaoPrazoRelatado) => { const e = ESTADO_DA_SITUACAO[s]; return e ? PILULA[e] : s === "EM_RISCO" ? "pill-atencao" : "pill-previsto"; };

/**
 * A situação de um prazo na célula; sem ela, um traço (o contrato não promete). Na pausa, o motivo vem junto: quem lê a
 * linha não precisa abrir a OS para saber por quê.
 */
function Selo({ linha, prazo, motivo }: { linha: LinhaCumprimento; prazo: PrazoRelatado; motivo?: string }) {
  const s = linha.situacoes[prazo];
  if (!s) return <span className={PLANILHA.apagado}>—</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1 gap-y-0.5">
      <span className={cn(pilulaDaSituacao(s), "text-[11px] px-2")} data-situacao={s} data-estado={linha[prazo] ?? undefined}>{ROTULO_SITUACAO_PRAZO[s]}</span>
      {ehPausa(linha[prazo]) && motivo && <span className="text-[11px] text-ink-muted" data-motivo-pausa>· {motivo}</span>}
    </span>
  );
}

const COLUNAS: ColunaPro[] = [
  { id: "numero", titulo: "OS", largura: 120, obrigatoria: true },
  { id: "cliente", titulo: "Cliente", classe: "truncate" },
  { id: "contrato", titulo: "Contrato", largura: 130, oculta: true },
  { id: "abertura", titulo: "Abertura", largura: 110 },
  ...PRAZOS.map((p) => ({ id: p, titulo: TITULO_PRAZO[p], largura: 180 })),
];

/** As OS com prazo: uma linha por OS, com a situação dos três prazos. A mesma na aba Prazos e na lista de cada número. */
export function TabelaCumprimento({ linhas, abreOs }: { linhas: LinhaCumprimento[]; abreOs: boolean }) {
  const numero = (l: LinhaCumprimento) => (abreOs
    ? <Link prefetch={false} href={`/ordens/${l.id}`} className={cn(PLANILHA.codigo, "text-acento hover:underline")}>{l.numero}</Link>
    : <span className={PLANILHA.codigo}>{l.numero}</span>);
  return (
    <TabelaPro
      tela="cumprimento-prazos"
      colunas={COLUNAS}
      atributos={{ "data-tabela-cumprimento": "1" }}
      linhas={linhas.map((l) => ({
        id: l.id, href: abreOs ? `/ordens/${l.id}` : undefined,
        atributos: { "data-linha-cumprimento": l.numero },
        celulas: {
          numero: numero(l),
          cliente: <span className={PLANILHA.nome}>{l.clienteNome}</span>,
          contrato: <span className={PLANILHA.apagado}>{l.contratoNumero ?? "—"}</span>,
          abertura: <span className={PLANILHA.data}>{formatarData(l.abertura)}</span>,
          comparecer: <Selo linha={l} prazo="comparecer" motivo={l.motivo} />,
          resolver: <Selo linha={l} prazo="resolver" motivo={l.motivo} />,
          execucao: (
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <Selo linha={l} prazo="execucao" motivo={l.motivo} />
              {/* a justificativa sem causa do cliente não pausa nada: continua violado, e o selo diz só isso */}
              {l.justificativa && !linhaPausada(l) && <span className="pill-previsto text-[11px] px-2" title={l.motivo} data-atraso-justificado>Justificado</span>}
            </span>
          ),
        },
        titulos: { cliente: l.clienteNome },
      }))}
      cartoes={
        <div className="p-3 grid grid-cols-1 gap-2">
          {linhas.map((l) => (
            <div key={l.id} className="card p-3" data-cartao-cumprimento={l.numero}>
              <div className="flex items-center justify-between gap-2">{numero(l)}<span className={cn(PLANILHA.data, "text-xs")}>{formatarData(l.abertura)}</span></div>
              <p className="text-sm text-ink mt-0.5 truncate">{l.clienteNome}</p>
              <div className="space-y-1 mt-2">
                {PRAZOS.map((p) => l.situacoes[p] && (
                  <p key={p} className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">{TITULO_PRAZO[p]} <Selo linha={l} prazo={p} /></p>
                ))}
              </div>
              {/* no celular o motivo da pausa vem numa linha só, embaixo: a largura não comporta repetir */}
              {linhaPausada(l) && l.motivo && <p className="text-[11px] text-ink-muted mt-1.5" data-motivo-pausa-cartao>{ROTULO_ESTADO.CAUSA_CLIENTE} · {l.motivo}</p>}
            </div>
          ))}
        </div>
      }
    />
  );
}
