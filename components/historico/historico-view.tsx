"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, History } from "lucide-react";
import { cn, formatarDataHora } from "@/lib/utils";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { USUARIO_FRIVO, type LinhaHistorico } from "@/lib/financeiro/historico";
import { useListagemUrl } from "@/components/listagem/use-listagem-url";
import { BarraPeriodo, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { BarraFiltros } from "@/components/listagem/barra-filtros";
import { CampoBusca, Paginacao, SelectFiltro } from "@/components/listagem/listagem-ui";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { SemResultado } from "@/components/ui/sem-dado";

interface Opcao { value: string; label: string }
export interface HistoricoViewProps {
  /** O nome da lista: guarda as preferências de cada lugar em separado */
  chave: "historico-financeiro" | "historico-configuracoes";
  /** O link de volta, quando a página não está no menu */
  voltar?: string;
  /** A coluna Valor (R$), só onde as ações têm valor */
  comValor?: boolean;
  /** Os filtros Pessoa e Tipo */
  filtros?: { pessoa: string; pessoas: Opcao[]; tipo: string; tipos: Opcao[] };
  linhas: LinhaHistorico[];
  periodo: PeriodoTela;
  q: string;
  dir: "asc" | "desc";
  total: number;
  pagina: number;
  porPagina: number;
  /** Abrir a receita (Contas a receber) e a despesa (Contas a pagar): sem a permissão, a ação fica só texto */
  podeReceber?: boolean;
  podeVerPagar?: boolean;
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

const CLASSE_FILTRO = "h-9 w-full sm:w-48";
const Campo = ({ rotulo, children }: { rotulo: string; children: ReactNode }) => (
  <label className="flex flex-col gap-1"><span className="text-xs font-medium text-ink-muted">{rotulo}</span>{children}</label>
);

const quem = (l: LinhaHistorico) => l.usuario ?? USUARIO_FRIVO;
const valor = (l: LinhaHistorico) => l.valor == null ? <span className={PLANILHA.apagado}>—</span>
  : <span className={cn(PLANILHA.numero, l.sentido === "SAIDA" ? "text-atrasado" : "text-ink")} data-valor>{(l.sentido === "SAIDA" ? "-" : "") + valorSemMoeda(l.valor)}</span>;

function Acao({ l }: { l: LinhaHistorico }) {
  return (
    <span className="block min-w-0">
      <span className="block text-ink" data-acao>{l.acao}</span>
      {l.mudancas ? <Mudancas itens={l.mudancas} /> : l.detalhe && <span className="block text-xs text-ink-muted truncate" title={l.detalhe} data-detalhe>{l.detalhe}</span>}
    </span>
  );
}

/** As ações em cartões: o celular das duas páginas e a ficha do produto ou serviço */
export function CartoesHistorico({ linhas, hrefDe, comValor = false, semMargem = false }: {
  linhas: LinhaHistorico[]; hrefDe?: (l: LinhaHistorico) => string | undefined; comValor?: boolean;
  /** Dentro de uma ficha, que já tem a margem dela */
  semMargem?: boolean;
}) {
  const classe = cn("space-y-1 py-3", !semMargem && "px-4");
  return (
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
              {comValor && <span className="shrink-0 font-semibold">{valor(l)}</span>}
            </div>
          </>
        );
        const href = hrefDe?.(l);
        return (
          <li key={l.id} data-cartao-historico={l.id}>
            {href ? <Link prefetch={false} href={href} className={cn("block", classe)}>{corpo}</Link> : <div className={classe}>{corpo}</div>}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * O histórico, o mesmo componente em Financeiro › Histórico e em Configurações › Histórico (a ficha do produto e do
 * serviço usa só os cartões): Período e pesquisa em cima; Data e hora (ordena), Usuário e Ação; no Financeiro, também o
 * Valor (R$) e o link do lançamento; em Configurações, os filtros Pessoa e Tipo. Somente leitura.
 */
export function HistoricoView(p: HistoricoViewProps) {
  const { linhas, periodo, total, pagina, porPagina, filtros, comValor = false } = p;
  const { busca, setBusca, navegar, pendente } = useListagemUrl({ chave: p.chave, qAtual: p.q });
  const hrefDe = (l: LinhaHistorico) =>
    !l.href ? undefined : l.lado === "receber" ? (p.podeReceber ? l.href : undefined) : (p.podeVerPagar ? l.href : undefined);
  const ordenar = () => navegar({ dir: p.dir === "desc" ? "asc" : null });

  return (
    <div className="space-y-3" data-historico={p.chave}>
      {p.voltar && <Link href={p.voltar} className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="w-4 h-4" aria-hidden /> Configurações</Link>}
      <div className="flex items-center gap-3">
        <div className="p-2 bg-surface-alt rounded-lg"><History className="w-5 h-5 text-ink-muted" aria-hidden /></div>
        <h1 className="page-title">Histórico</h1>
      </div>

      <BarraFiltros
        periodo={<BarraPeriodo periodo={periodo} navegar={navegar} dica="Pela data e hora em que cada ação foi feita." />}
        busca={<CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar no período selecionado" rotulo="Pesquisar no período selecionado" carregando={pendente} />}
        campos={filtros && (
          <>
            <Campo rotulo="Pessoa"><SelectFiltro valor={filtros.pessoa} onChange={(v) => navegar({ pessoa: v || null })} vazio="Todas" rotulo="Pessoa" opcoes={filtros.pessoas} className={CLASSE_FILTRO} /></Campo>
            <Campo rotulo="Tipo"><SelectFiltro valor={filtros.tipo} onChange={(v) => navegar({ tipo: v || null })} vazio="Todos" rotulo="Tipo" opcoes={filtros.tipos} className={CLASSE_FILTRO} /></Campo>
          </>
        )}
        paramsGaveta={filtros ? ["pessoa", "tipo"] : []}
        navegar={navegar}
      />

      <div className="card overflow-hidden">
        {linhas.length === 0 ? (
          p.q || filtros?.pessoa || filtros?.tipo
            ? <SemResultado periodo busca={p.q} onLimpar={() => { setBusca(""); navegar({ q: null, pessoa: null, tipo: null }); }} />
            : <SemResultado periodo frase="Nenhuma ação no período." />
        ) : (
          <TabelaPro
            tela={p.chave}
            atributos={{ "data-tabela-historico": true }}
            ordenacao={{ ativa: "quando", dir: p.dir, onOrdenar: ordenar }}
            colunas={[
              { id: "quando", titulo: "Data e hora", largura: 160, obrigatoria: true, ordenar: "quando" },
              { id: "usuario", titulo: "Usuário", largura: 200 },
              { id: "acao", titulo: "Ação", obrigatoria: true },
              ...(comValor ? [{ id: "valor", titulo: "Valor (R$)", alinhar: "direita" as const, largura: 130, obrigatoria: true }] : []),
            ]}
            cartoes={<CartoesHistorico linhas={linhas} hrefDe={hrefDe} comValor={comValor} />}
            linhas={linhas.map((l) => ({
              id: l.id,
              href: hrefDe(l),
              atributos: { "data-linha-historico": l.id, "data-fonte": l.fonte },
              celulas: {
                quando: <span className={cn(PLANILHA.data, PLANILHA.apagado)}>{formatarDataHora(l.quando)}</span>,
                usuario: <span className={l.usuario ? "text-ink" : PLANILHA.apagado} data-usuario>{quem(l)}</span>,
                acao: <Acao l={l} />,
                ...(comValor && { valor: valor(l) }),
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
