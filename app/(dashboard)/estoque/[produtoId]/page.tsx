import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { podeGravarProdutos, podeVerProdutos } from "@/lib/estoque/produtos-acesso";
import { pode } from "@/lib/permissoes";
import { cn, formatarData } from "@/lib/utils";
import { prisma } from "@/lib/prisma";
import { PLANILHA } from "@/lib/planilha";
import { periodoTela } from "@/lib/periodo";
import { extratoProduto, reservadosDe, type LinhaExtrato } from "@/lib/estoque/servidor";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { custosMedios } from "@/lib/estoque/custo";
import { formatarNcm, rotuloOrigem } from "@/lib/compras/rotulos";
import { formatarDelta, formatarQtd, LABEL_ORIGEM_EXTRATO, LABEL_TIPO_EXTRATO, textoSaldoInicial } from "@/lib/estoque/regras";
import { SaldoPorLocal } from "@/components/estoque/saldo-por-local";
import { NovaMovimentacao } from "@/components/estoque/nova-movimentacao";
import { locaisDaEmpresa, saldosPorLocal } from "@/lib/estoque/locais-server";
import { BarraExtrato } from "@/components/estoque/estoque-barra";
import { RecalcularSaldo } from "@/components/estoque/recalcular-saldo";
import { SaldoQtd, SeloSituacao } from "@/components/estoque/situacao";
import { PrecoVenda } from "@/components/estoque/preco-venda";
import { ConteudoUrl, ListaUrl, PaginacaoUrl, TabelaProUrl } from "@/components/listagem/lista-url";
import { HistoricoPreco } from "@/components/historico/historico-preco";
import { PainelDaLista } from "@/components/listagem/painel-lista";
import { Bloco, Campo } from "@/components/financeiro/detalhe/painel-detalhe";
import { Dica } from "@/components/ui/dica";
import { RodapeAcoes } from "@/components/ui/rodape-acoes";
import { RodapeTelaCheia, TelaCheia } from "@/components/ui/tela-cheia";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

export const metadata: Metadata = { title: "Histórico de movimentações" };

const AJUDA = "Do mais novo para o mais antigo, com o saldo depois de cada movimento. A transferência não muda o saldo da empresa. O lançamento manual se edita em Movimentações manuais.";

const dataHora = (d: Date) => formatarData(d, "dd/MM/yyyy, HH:mm"); // Brasília
/** Na transferência, de onde saiu e para onde foi */
const origemDe = (m: LinhaExtrato) => m.locais ?? (m.origem ? LABEL_ORIGEM_EXTRATO[m.origem] : "—");
/** O custo que veio da planilha de saldo diz de quem e de quando é; o resto mostra a observação */
const observacaoDe = (m: LinhaExtrato, veCusto: boolean) => (m.origem === "SALDO_INICIAL" ? textoSaldoInicial({ ...m, quando: dataHora(m.data) }, veCusto) : m.observacao);
const moeda = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/**
 * Histórico de movimentações de um produto (padrão da casa: período + busca/filtros + TabelaPro): cada movimentação
 * (mais recente primeiro) com tipo, quantidade, saldo resultante, origem, quem fez e quando.
 */
export default async function ExtratoEstoquePage({ params, searchParams }: {
  params: Promise<{ produtoId: string }>; searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [{ produtoId }, sp, session] = await Promise.all([params, searchParams, exigirModuloNaPagina("estoque")]);
  const u = session.user;
  const extrato = await extratoProduto(u.empresaId, produtoId, sp);
  if (!extrato) notFound();
  const { produto: p, movimentacoes, total, pagina, porPagina, somaRazao, periodo, busca } = extrato;
  const podeLancar = pode(u.permissoes, "estoque", "gerenciar", u.role);
  const veCusto = usuarioVeCustoDeCompra(u);
  const [extra, custos, reservados, locais, porLocal] = await Promise.all([
    prisma.produto.findFirst({
      where: { id: p.id, empresaId: u.empresaId },
      select: { valorPadrao: true, margemVenda: true, ncm: true, cest: true, gtin: true, origemMercadoria: true, unidadeTributavel: true },
    }),
    custosMedios(u.empresaId, [p.id]),
    reservadosDe(u.empresaId, [p.id]),
    locaisDaEmpresa(u.empresaId),
    saldosPorLocal(u.empresaId, [p.id]),
  ]);
  const reservado = reservados.get(p.id) ?? 0;
  const fiscais = [
    ["NCM", formatarNcm(extra?.ncm)], ["CEST", extra?.cest], ["GTIN/EAN", extra?.gtin],
    ["Origem", rotuloOrigem(extra?.origemMercadoria)], ["Unidade tributável", extra?.unidadeTributavel],
  ] as const;
  const filtrado = periodo.tipo !== "todos" || !!busca || !!extrato.tipo || !!extrato.origem;

  return (
    <ListaUrl chave={`estoque-extrato-${produtoId}`} paramBusca="busca" qAtual={busca}>
      <TelaCheia titulo={p.nome} lista="/estoque" dica={AJUDA} dados={{ "data-tela-produto": p.id }}
        aoLadoDoTitulo={(!p.ativo || !p.controlaEstoque) && <span>{[!p.ativo && "Produto inativo", !p.controlaEstoque && "Não controla estoque"].filter(Boolean).join(" · ")}</span>}>
      <div className="space-y-4">
        {p.situacao === "negativo" && (
          <p role="alert" className="flex items-start gap-2 text-sm text-atrasado-texto bg-atrasado-claro border border-atrasado/20 rounded-lg px-3 py-2">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> Saldo negativo: saiu mais do que entrou. Confira as entradas ou lance um ajuste.
          </p>
        )}
        {somaRazao !== p.saldo && (
          // Não deve acontecer (saldo e lançamento são gravados juntos); se acontecer, fica visível — e quem gerencia corrige pelo histórico
          <div role="alert" data-divergencia className="flex flex-wrap items-center gap-3 text-sm text-atrasado-texto bg-atrasado-claro border border-atrasado/20 rounded-lg px-3 py-2">
            <span>O saldo gravado ({formatarQtd(p.saldo)}) não confere com a soma das movimentações ({formatarQtd(somaRazao)}).{!podeLancar && " Avise quem gerencia o estoque."}</span>
            {podeLancar && <RecalcularSaldo produtoId={p.id} unidade={p.unidade} />}
          </div>
        )}

        <Bloco titulo="Informações do produto">
          <dl className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4">
            <Campo rotulo="Disponível"><SaldoQtd saldo={p.saldo} unidade={p.unidade} situacao={p.situacao} className="text-lg" /></Campo>
            <Campo rotulo="Reservado" dados={{ "data-card-reservado": "" }}>
              <span className="text-lg font-semibold text-ink tabular-nums" data-reservado={reservado}>{formatarQtd(reservado)} <span className="text-xs font-normal text-ink-muted">{p.unidade}</span></span>
            </Campo>
            <Campo rotulo="Estoque mínimo"><span className="text-lg font-semibold text-ink tabular-nums">{p.estoqueMinimo != null ? `${formatarQtd(p.estoqueMinimo)} ${p.unidade}` : "—"}</span></Campo>
            <Campo rotulo="Situação"><SeloSituacao situacao={p.situacao} /></Campo>
          </dl>
        </Bloco>

        <SaldoPorLocal locais={locais} saldos={porLocal.get(p.id) ?? []} unidade={p.unidade} />

        <Bloco titulo="Preço de venda" dados={{ "data-card-preco": "" }}>
            <PrecoVenda
              produtoId={p.id} unidade={p.unidade} custo={custos.get(p.id) ?? null}
              preco={extra?.valorPadrao == null ? null : Number(extra.valorPadrao)}
              margemVenda={extra?.margemVenda == null ? null : Number(extra.margemVenda)}
              podeEditar={podeGravarProdutos(u.permissoes, u.role)}
            />
            {/* A mesma permissão da ficha do produto; remonta quando o preço muda, para já trazer a mudança */}
            {podeVerProdutos(u.permissoes, u.role) && (
              <details className="mt-3 border-t border-surface-border pt-3">
                <summary className="cursor-pointer text-sm font-medium text-primary-700">Histórico de preço</summary>
                <HistoricoPreco key={String(extra?.valorPadrao)} entidade="produtos" id={p.id} semTitulo />
              </details>
            )}
        </Bloco>

        <Bloco titulo="Dados fiscais" acao={<Dica rotulo="Dados fiscais" texto="Vêm do XML da nota de compra quando o produto é criado ou vinculado por ela." />} dados={{ "data-dados-fiscais": "" }}>
          <dl className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4">
            {fiscais.map(([rotulo, valor]) => <Campo key={rotulo} rotulo={rotulo}>{valor || "—"}</Campo>)}
          </dl>
        </Bloco>

        <h2 className="font-display text-base font-semibold text-ink">Histórico de movimentações</h2>
        <PainelDaLista>
        {/* Período (pela data da movimentação) + busca na observação + tipo/origem — padrão da casa */}
        <BarraExtrato
          periodo={periodoTela(periodo)}
          tipos={Object.entries(LABEL_TIPO_EXTRATO).map(([value, label]) => ({ value, label }))}
          origens={Object.entries(LABEL_ORIGEM_EXTRATO).map(([value, label]) => ({ value, label }))}
        />

        <div className="card overflow-hidden">
          <ConteudoUrl>
          {movimentacoes.length === 0 ? (
            filtrado
              ? <SemResultado filtros={["tipo"]} busca={busca} periodo={periodo.tipo !== "todos"} />
              : <PrimeiraVez frase="Nenhuma movimentação registrada." texto={podeLancar ? "A primeira entrada sai em Nova movimentação." : undefined} />
          ) : (
            <>
              <ul className="md:hidden divide-y divide-surface-border" data-cartoes>
                {movimentacoes.map((m) => (
                  <li key={m.id} data-mov={m.id} className="px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-ink">{LABEL_TIPO_EXTRATO[m.tipo]} <span className="text-xs font-normal text-ink-muted">· {origemDe(m)}</span></span>
                      <span className={cn("font-semibold tabular-nums", m.locais ? "text-ink" : m.quantidade < 0 ? "text-atrasado" : "text-success-700")}>{m.locais ? formatarQtd(m.quantidade) : formatarDelta(m.quantidade)}</span>
                    </div>
                    <p className="text-xs text-ink-muted mt-0.5">{dataHora(m.data)} · {m.usuario ?? "—"} · saldo <strong className={cn(m.saldoApos < 0 && "text-atrasado")}>{formatarQtd(m.saldoApos)}</strong></p>
                    {observacaoDe(m, veCusto) && <p className="text-xs text-ink-subtle mt-0.5" data-observacao>{observacaoDe(m, veCusto)}</p>}
                  </li>
                ))}
              </ul>
              <div data-tabela-extrato>
                <TabelaProUrl
                  tela="estoque-extrato" colunasNoCabecalho
                  colunas={[
                    { id: "data", titulo: "Data", largura: 140, obrigatoria: true },
                    { id: "tipo", titulo: "Tipo", largura: 100, obrigatoria: true },
                    { id: "origem", titulo: "Origem", largura: 180, classe: "truncate" },
                    { id: "quantidade", titulo: "Quantidade", alinhar: "direita", largura: 110, obrigatoria: true },
                    { id: "saldo", titulo: "Saldo resultante", alinhar: "direita", largura: 130 },
                    { id: "custo", titulo: "Custo unit. (R$)", alinhar: "direita", largura: 120, oculta: true },
                    { id: "usuario", titulo: "Quem fez", largura: 150, classe: "truncate" },
                    { id: "observacao", titulo: "Observação", classe: "truncate" },
                  ]}
                  linhas={movimentacoes.map((m) => ({
                    id: m.id,
                    atributos: { "data-mov": m.id, "data-tipo-mov": m.tipo },
                    titulos: { origem: m.locais ?? undefined, observacao: observacaoDe(m, veCusto) ?? undefined, usuario: m.usuario ?? undefined },
                    celulas: {
                      data: <span className={cn(PLANILHA.data, "text-ink-muted")}>{dataHora(m.data)}</span>,
                      tipo: <span className="font-medium text-ink">{LABEL_TIPO_EXTRATO[m.tipo]}</span>,
                      origem: <span className="text-ink-muted">{origemDe(m)}</span>,
                      quantidade: <span className={cn(PLANILHA.numero, "font-semibold", m.locais ? "text-ink" : m.quantidade < 0 ? "text-atrasado" : "text-success-700")} data-quantidade>{m.locais ? formatarQtd(m.quantidade) : formatarDelta(m.quantidade)}</span>,
                      saldo: <span className={cn(PLANILHA.numero, m.saldoApos < 0 ? "text-atrasado font-semibold" : "text-ink")} data-saldo-apos>{formatarQtd(m.saldoApos)}</span>,
                      custo: <span className={cn(PLANILHA.numero, "text-ink-muted")}>{m.custoUnitario != null ? moeda(m.custoUnitario) : "—"}</span>,
                      usuario: <span className="text-ink-muted">{m.usuario ?? "—"}</span>,
                      observacao: <span className="text-ink-muted" data-observacao>{observacaoDe(m, veCusto) ?? "—"}</span>,
                    },
                  }))}
                />
              </div>
            </>
          )}
          </ConteudoUrl>
          <div className="px-4 py-3 border-t border-surface-border">
            <PaginacaoUrl total={total} pagina={pagina} porPagina={porPagina} rotulo="movimentações" />
          </div>
        </div>
        </PainelDaLista>
      </div>
      <RodapeTelaCheia>
        <RodapeAcoes>{podeLancar && p.controlaEstoque && <NovaMovimentacao produtoId={p.id} veCusto={veCusto} />}</RodapeAcoes>
      </RodapeTelaCheia>
      </TelaCheia>
    </ListaUrl>
  );
}
