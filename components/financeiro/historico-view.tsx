"use client";

import Link from "next/link";
import { History } from "lucide-react";
import { cn, formatarDataHora } from "@/lib/utils";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { USUARIO_FRIVO, type LinhaHistorico } from "@/lib/financeiro/historico";
import { useListagemUrl } from "@/components/listagem/use-listagem-url";
import { BarraPeriodo, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { BarraFiltros } from "@/components/listagem/barra-filtros";
import { CampoBusca, Paginacao } from "@/components/listagem/listagem-ui";
import { TabelaPro } from "@/components/listagem/tabela-pro";

export interface HistoricoViewProps {
  linhas: LinhaHistorico[];
  periodo: PeriodoTela;
  q: string;
  dir: "asc" | "desc";
  total: number;
  pagina: number;
  porPagina: number;
  /** Abrir a receita (Contas a receber) e a despesa (Contas a pagar): sem a permissão, a ação fica só texto */
  podeReceber: boolean;
  podeVerPagar: boolean;
}

/** O antes e o depois, um por linha; do 4º em diante, abre com um toque */
function Mudancas({ itens }: { itens: string[] }) {
  const linha = (m: string, i: number) => <span key={i} className="block break-words">{m}</span>;
  const resto = itens.slice(3);
  return itens.length ? (
    <span className="block text-xs text-ink-muted" data-detalhe>
      {itens.slice(0, 3).map(linha)}
      {resto.length > 0 && (
        <details>
          <summary className="cursor-pointer text-ink underline">Mais {resto.length}</summary>
          {resto.map(linha)}
        </details>
      )}
    </span>
  ) : null;
}

/**
 * Financeiro › Histórico (lib/financeiro/historico.ts): Período e "Pesquisar no período selecionado" em cima; Data e
 * hora (ordena), Usuário, Ação e Valor (R$). Somente leitura, como no Conta Azul. O que só o Frivo tem: a ação abre o
 * lançamento, e embaixo dela vem o detalhe (o que mudou, o motivo do estorno, a linha do banco).
 */
export function HistoricoView(p: HistoricoViewProps) {
  const { linhas, periodo, total, pagina, porPagina } = p;
  const { busca, setBusca, navegar, pendente } = useListagemUrl({ chave: "historico-financeiro", qAtual: p.q });
  const hrefDe = (l: LinhaHistorico) =>
    !l.href ? undefined : l.lado === "receber" ? (p.podeReceber ? l.href : undefined) : (p.podeVerPagar ? l.href : undefined);
  const quem = (l: LinhaHistorico) => l.usuario ?? USUARIO_FRIVO;
  const valorCls = (l: LinhaHistorico) => (l.sentido === "SAIDA" ? "text-atrasado" : "text-ink");
  const valor = (l: LinhaHistorico) => l.valor == null ? <span className={PLANILHA.apagado}>—</span>
    : <span className={cn(PLANILHA.numero, valorCls(l))} data-valor>{(l.sentido === "SAIDA" ? "-" : "") + valorSemMoeda(l.valor)}</span>;
  const Acao = ({ l }: { l: LinhaHistorico }) => (
    <span className="block min-w-0">
      <span className="block text-ink" data-acao>{l.acao}</span>
      {l.mudancas ? <Mudancas itens={l.mudancas} /> : l.detalhe && <span className="block text-xs text-ink-muted truncate" title={l.detalhe} data-detalhe>{l.detalhe}</span>}
    </span>
  );
  const ordenar = () => navegar({ dir: p.dir === "desc" ? "asc" : null });

  return (
    <div className="space-y-3" data-historico-financeiro>
      <div className="flex items-center gap-3">
        <div className="p-2 bg-surface-alt rounded-lg"><History className="w-5 h-5 text-ink-muted" aria-hidden /></div>
        <h1 className="page-title">Histórico</h1>
      </div>

      <BarraFiltros
        periodo={<BarraPeriodo periodo={periodo} navegar={navegar} dica="Pela data e hora em que cada ação foi feita." />}
        busca={<CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar no período selecionado" rotulo="Pesquisar no período selecionado" carregando={pendente} />}
        navegar={navegar}
      />

      <div className="card overflow-hidden">
        {linhas.length === 0 ? (
          <p className="text-sm text-ink-muted text-center py-10" data-lista-vazia>
            {p.q ? "Nenhuma ação com esta busca no período" : "Nenhuma ação no período"}
          </p>
        ) : (
          <TabelaPro
            tela="historico-financeiro"
            atributos={{ "data-tabela-historico": true }}
            ordenacao={{ ativa: "quando", dir: p.dir, onOrdenar: ordenar }}
            colunas={[
              { id: "quando", titulo: "Data e hora", largura: 160, obrigatoria: true, ordenar: "quando" },
              { id: "usuario", titulo: "Usuário", largura: 200 },
              { id: "acao", titulo: "Ação", obrigatoria: true },
              { id: "valor", titulo: "Valor (R$)", alinhar: "direita", largura: 130, obrigatoria: true },
            ]}
            cartoes={(
              <ul className="divide-y divide-surface-border" data-cartoes-historico>
                {linhas.map((l) => {
                  const corpo = (
                    <>
                      <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                        <span className="tabular-nums">{formatarDataHora(l.quando)}</span>
                        <span className="truncate">{quem(l)}</span>
                      </div>
                      <div className="flex items-start justify-between gap-3 text-sm">
                        <Acao l={l} />
                        <span className="shrink-0 font-semibold">{valor(l)}</span>
                      </div>
                    </>
                  );
                  const href = hrefDe(l);
                  return (
                    <li key={l.id} data-cartao-historico={l.id}>
                      {href ? <Link prefetch={false} href={href} className="block px-4 py-3 space-y-1">{corpo}</Link> : <div className="px-4 py-3 space-y-1">{corpo}</div>}
                    </li>
                  );
                })}
              </ul>
            )}
            linhas={linhas.map((l) => ({
              id: l.id,
              href: hrefDe(l),
              atributos: { "data-linha-historico": l.id, "data-fonte": l.fonte },
              celulas: {
                quando: <span className={cn(PLANILHA.data, PLANILHA.apagado)}>{formatarDataHora(l.quando)}</span>,
                usuario: <span className={l.usuario ? "text-ink" : PLANILHA.apagado} data-usuario>{quem(l)}</span>,
                acao: <Acao l={l} />,
                valor: valor(l),
              },
            }))}
          />
        )}
        <div className="px-4 py-3 border-t border-surface-border bg-surface-alt/40">
          <Paginacao total={total} pagina={pagina} porPagina={porPagina} onNavegar={navegar} rotulo="ações" />
        </div>
      </div>
    </div>
  );
}
