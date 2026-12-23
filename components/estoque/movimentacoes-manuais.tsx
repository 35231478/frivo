"use client";

import { useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, CircleDollarSign, Eye, Pencil, Scale, Trash2 } from "lucide-react";
import { BarraFiltros } from "@/components/listagem/barra-filtros";
import { BotaoNovo, CabecalhoLista, type AcaoLista } from "@/components/listagem/cabecalho-lista";
import { FaixaQuantidade } from "@/components/listagem/faixa-quantidade";
import { BuscaSimplesUrl, ConteudoUrl, FiltroSelectUrl, ListaUrl, PaginacaoUrl, useListaUrl } from "@/components/listagem/lista-url";
import { ListaVazia } from "@/components/listagem/listagem-ui";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { confirmar, toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import { Drawer } from "@/components/ui/drawer";
import { AcoesComBotao, ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import type { LocalDaEmpresa } from "@/lib/estoque/locais";
import type { LinhaManual } from "@/lib/estoque/movimentacoes-lista-server";
import { ABAS_MANUAIS, LABEL_TIPO_MANUAL, type AbaManual, type TipoManual } from "@/lib/estoque/movimentacao-manual";
import { formatarDelta, formatarQtd } from "@/lib/estoque/regras";
import { urlDoAtalho, type PeriodoTela } from "@/lib/periodo";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { cn, formatarDataHora, formatarMoeda } from "@/lib/utils";

const AJUDA = "Entradas, saídas, transferências e ajustes lançados à mão. O que vem de compra, venda, OS e inventário fica no histórico do produto.";
const COR: Record<AbaManual, string> = { entradas: "text-ok-texto", saidas: "text-atrasado", transferencias: "text-acento", custo: "text-ink", todos: "text-ink" };
const NOVA = "/estoque/movimentacoes/nova?tipo=";

/** Nova movimentação ▾: os tipos do Conta Azul, com a transferência e o ajuste de saldo do Frivo. `sufixo`: o produto da linha */
export function opcoesNovaMovimentacao(veCusto: boolean, sufixo = ""): AcaoLista[] {
  return [
    { id: "entrada", rotulo: "Entrada", icone: ArrowDownToLine, href: `${NOVA}ENTRADA${sufixo}` },
    { id: "saida", rotulo: "Saída", icone: ArrowUpFromLine, href: `${NOVA}SAIDA${sufixo}` },
    { id: "transferencia", rotulo: "Transferência", icone: ArrowLeftRight, href: `${NOVA}TRANSFERENCIA${sufixo}` },
    ...(veCusto ? [{ id: "custo", rotulo: "Ajuste de custo médio", icone: CircleDollarSign, href: `${NOVA}CUSTO_MEDIO${sufixo}` }] : []),
    { id: "ajuste", rotulo: "Ajuste de saldo", icone: Scale, href: `${NOVA}AJUSTE${sufixo}` },
  ];
}

export interface MovimentacoesManuaisProps {
  linhas: LinhaManual[]; contagem: Record<AbaManual, number>; aba: AbaManual; total: number; pagina: number; porPagina: number;
  periodo: PeriodoTela; q: string; produtoId: string; locais: LocalDaEmpresa[]; podeLancar: boolean; veCusto: boolean;
}

export function MovimentacoesManuais(props: MovimentacoesManuaisProps) {
  return <ListaUrl chave="movimentacoes-manuais" paramBusca="q" qAtual={props.q}><Corpo {...props} /></ListaUrl>;
}

const quantidadeDe = (l: LinhaManual) => (l.tipo === "CUSTO_MEDIO" ? "—" : l.tipo === "TRANSFERENCIA" ? formatarQtd(l.quantidade) : formatarDelta(l.quantidade));
const corDe = (l: LinhaManual) => (l.tipo === "TRANSFERENCIA" || l.quantidade === 0 ? "text-ink" : l.quantidade < 0 ? "text-atrasado" : "text-ok-texto");
const localDe = (l: LinhaManual) => (l.tipo === "CUSTO_MEDIO" ? "—" : l.paraLocal ? `${l.local} → ${l.paraLocal}` : l.local);

function Corpo({ linhas, contagem, aba, total, pagina, porPagina, periodo, produtoId, locais, podeLancar, veCusto }: MovimentacoesManuaisProps) {
  const router = useRouter();
  const sp = useSearchParams();
  const { navegar, setBusca, pendente } = useListaUrl();
  const [detalhe, setDetalhe] = useState<LinhaManual | null>(null);
  const editavel = (t: TipoManual) => t !== "AJUSTE" && (t !== "CUSTO_MEDIO" || veCusto);

  async function excluir(l: LinhaManual) {
    if (!(await confirmar({
      titulo: "Excluir a movimentação?", perigo: true, confirmarTexto: "Excluir", cancelarTexto: "Voltar",
      mensagem: `${LABEL_TIPO_MANUAL[l.tipo]} de ${l.produto}, ${formatarDataHora(l.data)}. ${l.tipo === "TRANSFERENCIA" ? "O material volta para o local de saída." : l.tipo === "CUSTO_MEDIO" ? "O custo médio volta ao de antes." : "O saldo do produto volta ao de antes."}`,
    }))) return;
    try {
      const r = await fetch(`/api/estoque/movimentacoes/${l.id}`, { method: "DELETE" });
      if (!r.ok) { toast((await r.json().catch(() => ({}))).erro ?? "Não foi possível excluir.", "erro"); return; }
      toast("Movimentação excluída"); setDetalhe(null); router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); }
  }
  const acoes = (l: LinhaManual) => (
    <MenuAcoes rotulo={`Ações de ${l.produto}`} largura="min-w-44">
      {(fechar) => (
        <>
          <ItemMenu id="detalhes" icone={Eye} onClick={() => { fechar(); setDetalhe(l); }}>Detalhes</ItemMenu>
          {podeLancar && editavel(l.tipo) && <ItemMenu id="editar" icone={Pencil} href={`/estoque/movimentacoes/${l.id}/editar`}>Editar</ItemMenu>}
          {podeLancar && <ItemMenu id="excluir" icone={Trash2} perigo onClick={() => { fechar(); void excluir(l); }}>Excluir</ItemMenu>}
        </>
      )}
    </MenuAcoes>
  );
  const vazia = (
    <ListaVazia mensagem={periodo.tipo === "todos" ? "Nenhuma movimentação encontrada." : `Nenhuma movimentação em ${periodo.rotulo.toLowerCase()}.`} busca={sp.get("q") || undefined}
      onLimpar={() => { setBusca(""); navegar({ q: null }); }}
      acao={periodo.tipo !== "todos" ? <button type="button" onClick={() => navegar(urlDoAtalho("todos"))} className="text-sm text-primary-600 hover:underline" data-ver-todo-periodo>Ver todo o período</button> : undefined} />
  );
  return (
    <div className="space-y-3" data-movimentacoes-manuais>
      <CabecalhoLista titulo="Movimentações manuais" total={total} carregando={pendente} ajuda={<Dica texto={AJUDA} rotulo="Movimentações manuais" lado="direita" />}
        novo={podeLancar ? <BotaoNovo rotulo="Nova movimentação" href="/estoque/movimentacoes/nova" opcoes={opcoesNovaMovimentacao(veCusto)} dados={{ "data-nova-movimentacao": "" }} /> : null} />
      <BarraFiltros
        periodo={<BarraPeriodo periodo={periodo} navegar={navegar} permitirTodos dica="Pela data da movimentação." />}
        busca={<BuscaSimplesUrl placeholder="Pesquisar no período selecionado" rotulo="Pesquisar produto ou observação no período selecionado" />}
        paramBusca="q" navegar={navegar}
        filtros={[
          { id: "produto", label: "Produto", params: ["produto"], render: () => <SeletorCadastro entidade="produtos" valor={produtoId} vazio="Todos os produtos" semCriar onChange={(v) => navegar({ produto: v || null, pagina: null })} /> },
          { id: "local", label: "Local", params: ["local"], render: () => <FiltroSelectUrl param="local" vazio="Todos os locais" rotulo="Local" className="w-full" opcoes={locais.map((l) => ({ value: l.id, label: l.nome }))} /> },
        ]}
      />
      <FaixaQuantidade rotuloAcessivel="Movimentações por tipo" ativa={aba} onEscolher={(id) => navegar({ aba: id === "todos" || id === aba ? null : id, pagina: null })}
        partes={ABAS_MANUAIS.map((a) => ({ id: a.id, rotulo: a.label, cor: COR[a.id], q: contagem[a.id] }))} />
      <div className="card overflow-hidden">
        <ConteudoUrl>
          <TabelaPro
            tela="movimentacoes-manuais" quebra="md" vazia={vazia}
            colunas={[
              { id: "data", titulo: "Data", largura: 140, obrigatoria: true },
              { id: "tipo", titulo: "Tipo", largura: 170, obrigatoria: true },
              { id: "produto", titulo: "Produto", minimo: 200, obrigatoria: true, classe: "truncate" },
              { id: "local", titulo: "Local", largura: 230, classe: "truncate" },
              { id: "quantidade", titulo: "Quantidade", largura: 110, alinhar: "direita", obrigatoria: true },
              { id: "unidade", titulo: "U.M", largura: 64, dica: "Unidade de medida" },
              ...(veCusto ? [{ id: "custo", titulo: "Custo (R$)", largura: 110, alinhar: "direita" as const }] : []),
              { id: "observacao", titulo: "Observação", largura: 220, classe: "truncate" },
              { id: "por", titulo: "Lançado por", largura: 150, oculta: true, classe: "truncate" },
              { id: "acoes", titulo: "Ações", fixa: true, largura: 96, semTitulo: true, alinhar: "direita", classe: "py-0.5" },
            ]}
            linhas={linhas.map((l) => ({
              id: l.id, atributos: { "data-linha": l.id, "data-tipo-manual": l.tipo }, aoAbrir: () => setDetalhe(l),
              titulos: { produto: l.produto, local: localDe(l), observacao: l.observacao ?? undefined },
              celulas: {
                data: <span className={cn(PLANILHA.data, "text-ink-muted")}>{formatarDataHora(l.data)}</span>,
                tipo: <span className="text-ink font-medium">{LABEL_TIPO_MANUAL[l.tipo]}</span>,
                produto: <span className="text-ink">{l.produto}</span>,
                local: <span className="text-ink-muted" data-local>{localDe(l)}</span>,
                quantidade: <span className={cn(PLANILHA.numero, "font-semibold", corDe(l))} data-quantidade>{quantidadeDe(l)}</span>,
                unidade: <span className="text-ink-muted">{l.unidade}</span>,
                custo: <span className={cn(PLANILHA.numero, "text-ink-muted")}>{l.custo != null ? valorSemMoeda(l.custo) : "—"}</span>,
                observacao: <span className="text-ink-muted">{l.observacao ?? "—"}</span>,
                por: <span className="text-ink-muted">{l.por ?? "—"}</span>,
                acoes: <AcoesComBotao>{acoes(l)}</AcoesComBotao>,
              },
            }))}
          />
          <ul className="md:hidden divide-y divide-surface-border" data-cartoes>
            {linhas.length === 0 && <li>{vazia}</li>}
            {linhas.map((l) => (
              <li key={l.id} className="px-4 py-3 flex items-start gap-2" data-cartao={l.id}>
                <button type="button" onClick={() => setDetalhe(l)} className="min-w-0 flex-1 text-left space-y-0.5">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-ink truncate">{l.produto}</span>
                    <span className={cn("text-sm font-semibold tabular-nums shrink-0", corDe(l))}>{l.tipo === "CUSTO_MEDIO" ? (l.custo != null ? formatarMoeda(l.custo) : "") : `${quantidadeDe(l)} ${l.unidade}`}</span>
                  </span>
                  <span className="block text-xs text-ink-muted">{LABEL_TIPO_MANUAL[l.tipo]} · {formatarDataHora(l.data)}</span>
                  {l.tipo !== "CUSTO_MEDIO" && <span className="block text-xs text-ink-muted truncate">{localDe(l)}</span>}
                </button>
                {acoes(l)}
              </li>
            ))}
          </ul>
        </ConteudoUrl>
        <div className="px-4 py-3 border-t border-surface-border bg-surface-alt/40"><PaginacaoUrl total={total} pagina={pagina} porPagina={porPagina} rotulo="movimentações" /></div>
      </div>
      <Drawer aberto={!!detalhe} onFechar={() => setDetalhe(null)} titulo="Detalhes da movimentação">
        {detalhe && <Detalhes l={detalhe} veCusto={veCusto} />}
      </Drawer>
    </div>
  );
}

function Detalhes({ l, veCusto }: { l: LinhaManual; veCusto: boolean }) {
  const campos: [string, ReactNode][] = [
    ["Tipo", LABEL_TIPO_MANUAL[l.tipo]], ["Data", formatarDataHora(l.data)], ["Produto", l.produto],
    ...(l.tipo === "CUSTO_MEDIO" ? [] : [
      [l.paraLocal ? "Local de saída" : "Local", l.local] as [string, ReactNode], ...(l.paraLocal ? [["Local de entrada", l.paraLocal] as [string, ReactNode]] : []),
      ["Quantidade", `${quantidadeDe(l)} ${l.unidade}`] as [string, ReactNode],
    ]),
    ...(veCusto && l.custo != null ? [[l.tipo === "CUSTO_MEDIO" ? "Custo médio" : "Custo unitário", formatarMoeda(l.custo)] as [string, ReactNode]] : []),
    ["Observação", l.observacao ?? "—"], ["Lançado por", l.por ?? "—"],
  ];
  return (
    <dl className="divide-y divide-surface-border" data-detalhes-movimentacao={l.id}>
      {campos.map(([r, v]) => <div key={r} className="py-2.5 flex justify-between gap-4 text-sm"><dt className="text-ink-muted shrink-0">{r}</dt><dd className="text-ink text-right break-words min-w-0">{v}</dd></div>)}
    </dl>
  );
}
