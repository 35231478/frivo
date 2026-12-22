import type { Metadata } from "next";
import Link from "next/link";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { PERMISSOES_EXPORTACAO, temRequisito } from "@/lib/importacao/servidor";
import { hrefSecaoConfig, itemConfig, podeVerItemConfig } from "@/lib/navegacao/configuracoes";
import { cn } from "@/lib/utils";
import { CADASTROS } from "@/lib/cadastros/registro";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { ABAS_ESTOQUE, contarAlertas, FILTROS_SITUACAO, listarEstoque } from "@/lib/estoque/servidor";
import { formatarQtd } from "@/lib/estoque/regras";
import { LancarEstoque } from "@/components/estoque/lancar-estoque";
import { AbasEstoque, ContadoresEstoque, TopoListaEstoque } from "@/components/estoque/estoque-barra";
import { SaldoQtd, SeloSituacao } from "@/components/estoque/situacao";
import { ConteudoUrl, LimparBuscaUrl, ListaUrl, PaginacaoUrl, TabelaProUrl } from "@/components/listagem/lista-url";
import { Dica } from "@/components/ui/dica";
import { LABEL_USO, USOS } from "@/lib/estoque/categoria";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import type { ColunaPro } from "@/components/listagem/tabela-pro";
import { BarraDaLista } from "@/components/listagem/filtros-lista";
import { AbasDaTela } from "@/components/layout/abas-da-tela";
import { controlaEstoqueVeiculo } from "@/lib/estoque/veiculo";

export const metadata: Metadata = { title: "Estoque" };

const DICA_CUSTO_MEDIO = "Custo médio ponderado de cada unidade, refeito a cada entrada com custo. Saídas e ajustes não mudam o custo médio; “—” quer dizer nenhuma entrada com custo.";
const DICA_ORIGEM = "Código do produto no sistema anterior. Preencha no cadastro do produto ou pela planilha de produtos (coluna codigo_origem).";
const DICA_LOCAL = "Onde o produto fica guardado (cadastro do produto ou planilha de produtos, coluna local_estoque).";
const DICA_DISPONIVEL = "O que está na prateleira para usar ou vender. O separado para OS já saiu daqui e aparece em Reservado.";
const DICA_RESERVADO = "Separado para OS e ainda não usado nem devolvido. Volta ao disponível na devolução ou no cancelamento da OS.";
const DICA_CUSTO_TOTAL = "Disponível mais reservado, vezes o custo médio.";
const DICA_PRECO = "Preço de venda do cadastro do produto.";
/** Disponível + reservado (o que a empresa tem), sem negativo, vezes o custo médio; sem custo = null */
const custoTotal = (p: { saldo: number; reservado: number; custoMedio?: number | null }) =>
  p.custoMedio == null ? null : Math.round(Math.max(0, p.saldo + p.reservado) * p.custoMedio * 100) / 100;
/** Custo por unidade: 2 casas na célula; as 4 do custo no hover */
const custo4 = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 });

const AJUDA = "O saldo de cada produto que controla estoque, com destaque para os sem estoque, abaixo do mínimo ou negativos. Nenhum movimento é apagado: para corrigir, lance um ajuste.";

/**
 * Estoque (padrão da casa: barra de busca/filtros + TabelaPro): o saldo de cada produto que
 * controla estoque (cache da soma do razão), com destaque de quem está no mínimo ou abaixo /
 * negativo, e o lançamento manual (entrada, saída, ajuste) para quem gerencia.
 * O acesso à rota já é barrado no middleware (Estoque › visualizar).
 */
export default async function EstoquePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("estoque");
  const u = session.user;
  const podeLancar = pode(u.permissoes, "estoque", "gerenciar", u.role);
  // Custo médio: só para quem pode ver custo de compra (para os outros a coluna nem existe e o dado nem é calculado)
  const veCusto = usuarioVeCustoDeCompra(u);
  const [lista, alertas, comVeiculos] = await Promise.all([listarEstoque(u.empresaId, sp, { comCusto: veCusto }), contarAlertas(u.empresaId), controlaEstoqueVeiculo(u.empresaId)]);
  const { itens, total, pagina, porPagina, busca, contagemAbas } = lista;
  /**
   * ANOTAÇÕES 02/12: uma informação por coluna. Visíveis por padrão: Cód., Produto, Categoria, Un., Saldo, Custo médio,
   * Local e Situação; no menu "Colunas" (escondidas por padrão, cada uma no lugar natural): Cód. origem, Descrição, Uso
   * e Mínimo. A chave da preferência mudou ("estoque-saldos"): a tabela é outra, e a preferência antiga (que não
   * conhece as colunas novas) mostraria as escondidas por padrão.
   */
  const colunas: ColunaPro[] = [
    { id: "codigo", titulo: "Cód.", largura: 72, ordenar: "codigo", dica: "Código do produto no Frivo" },
    { id: "origem", titulo: "Cód. origem", largura: 110, ordenar: "origem", oculta: true, classe: "truncate", dica: DICA_ORIGEM },
    { id: "nome", titulo: "Produto", ordenar: "nome", obrigatoria: true, classe: "truncate" },
    { id: "descricao", titulo: "Descrição", largura: 220, oculta: true, classe: "truncate" },
    { id: "categoria", titulo: "Categoria", largura: 150, ordenar: "categoria", classe: "truncate" },
    { id: "uso", titulo: "Uso", largura: 90, oculta: true },
    { id: "unidade", titulo: "Un.", largura: 64, ordenar: "unidade", dica: "Unidade do estoque" },
    { id: "saldo", titulo: "Disponível", alinhar: "direita", largura: 110, ordenar: "saldo", obrigatoria: true, dica: DICA_DISPONIVEL },
    { id: "reservado", titulo: "Reservado", alinhar: "direita", largura: 100, dica: DICA_RESERVADO },
    { id: "minimo", titulo: "Mínimo", alinhar: "direita", largura: 90, ordenar: "minimo", oculta: true },
    ...(veCusto ? [
      { id: "custoMedio", titulo: "Custo médio (R$)", alinhar: "direita", largura: 130, dica: DICA_CUSTO_MEDIO } as ColunaPro,
      { id: "custoTotal", titulo: "Custo total (R$)", alinhar: "direita", largura: 130, dica: DICA_CUSTO_TOTAL } as ColunaPro,
    ] : []),
    { id: "preco", titulo: "Preço (R$)", alinhar: "direita", largura: 110, dica: DICA_PRECO },
    { id: "local", titulo: "Local", largura: 170, ordenar: "local", classe: "truncate", dica: DICA_LOCAL },
    { id: "situacao", titulo: "Situação", largura: 150 },
    // ES-10 (varredura 16/12): a linha e o nome já abrem o extrato; a coluna de ações fica só com o "Lançar"
    ...(podeLancar ? [{ id: "acoes", titulo: "Ações", fixa: true, largura: 104, semTitulo: true, alinhar: "direita", classe: "py-0.5" } as ColunaPro] : []),
  ];
  const vazio = <span className="text-ink-subtle">—</span>;
  const contadores = <ContadoresEstoque negativo={alertas.negativo} semEstoque={alertas.semEstoque} abaixo={alertas.abaixo} />;

  return (
    <ListaUrl chave="estoque" paramBusca="busca" qAtual={busca}>
      <div className="space-y-3">
        <TopoListaEstoque
          total={total} podeLancar={podeLancar} podeInventario={pode(u.permissoes, "estoque", "aprovarContagem", u.role)} podeExportar={temRequisito(PERMISSOES_EXPORTACAO.estoque, u.permissoes, u.role)} ajuda={<Dica texto={AJUDA} rotulo="Estoque" lado="direita" />}
          situacoes={Object.entries(FILTROS_SITUACAO).map(([value, label]) => ({ value, label }))}
          usos={USOS.map((value) => ({ value, label: LABEL_USO[value] }))}
        />
        {/* Frente F, item 2: com o estoque do veículo ligado, a outra aba é o estoque de cada veículo */}
        {comVeiculos && <AbasDaTela abas={[{ href: "/estoque", label: "Almoxarifado", exata: true }, { href: "/estoque/veiculos", label: "Veículos" }]} />}

        <AbasEstoque abas={ABAS_ESTOQUE} contagem={contagemAbas} />

        <div className="card overflow-hidden">
          <ConteudoUrl>
            {/* Os contadores (o antigo aviso do topo) na faixa de cima: no celular e na lista vazia numa faixa própria */}
            <BarraDaLista esquerda={contadores} className={itens.length ? "md:hidden" : undefined} />
            {itens.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-12 text-center" data-lista-vazia>
                <p className="text-sm font-medium text-ink">Nenhum produto encontrado</p>
                {busca ? <p className="text-xs text-ink-muted">Nada combina com “{busca}”.</p>
                  : <p className="text-xs text-ink-muted">Os produtos vêm do cadastro em {podeVerItemConfig(itemConfig("produtos")!, u.permissoes, u.role)
                    ? <Link prefetch={false} href={hrefSecaoConfig("produtos")} className="font-semibold text-primary-600 hover:underline" data-link-cadastro-produtos>Configurações › Produtos</Link>
                    : "Configurações › Produtos"} (os que controlam estoque).</p>}
                {/* Teste de usuário novo (22/12): a empresa sem produto ganha o caminho direto para o primeiro cadastro */}
                {!busca && total === 0 && !sp.situacao && !sp.uso && !sp.categoria && !sp.inativos && temRequisito(CADASTROS.produtos.permissoes.criar, u.permissoes, u.role) && (
                  <Link href={`${hrefSecaoConfig("produtos")}&novo=1`} className="btn-secondary inline-flex items-center justify-center gap-1.5 min-h-[44px] mt-2" data-cadastrar-produto>
                    Cadastrar produto
                  </Link>
                )}
                <LimparBuscaUrl />
              </div>
            ) : (
              <>
                {/* Celular: um cartão por produto, com o que a tabela mostra por padrão (código, nome, saldo, custo médio, categoria, local) */}
                <ul className="md:hidden divide-y divide-surface-border" data-cartoes>
                  {itens.map((p) => (
                    <li key={p.id} data-cartao={p.id} className={cn("flex items-start gap-3 px-4 py-3", p.situacao === "negativo" && "bg-atrasado-claro", !p.ativo && "opacity-60")}>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2 min-w-0">
                          {p.codigo != null && <span className={cn(PLANILHA.codigo, "shrink-0 text-ink-muted")} data-codigo-cartao>{p.codigo}</span>}
                          <Link prefetch={false} href={`/estoque/${p.id}`} className="font-semibold text-ink hover:text-primary-600 truncate" title={p.nome}>{p.nome}</Link>
                          {!p.ativo && <span className="shrink-0 text-[10px] font-bold bg-surface-linha text-ink-muted px-2 py-0.5 rounded-full">Inativo</span>}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                          <SaldoQtd saldo={p.saldo} unidade={p.unidade} situacao={p.situacao} />
                          {p.situacao !== "ok" && <SeloSituacao situacao={p.situacao} />}
                          {p.reservado > 0 && <span className="text-ink-muted tabular-nums" data-reservado-cartao>reservado {formatarQtd(p.reservado)}</span>}
                          {veCusto && p.custoMedio != null && <span className="text-ink-subtle tabular-nums" data-custo-medio-cartao>médio R$ {valorSemMoeda(p.custoMedio)}/{p.unidade}</span>}
                          {p.preco != null && <span className="text-ink-subtle tabular-nums" data-preco-cartao>preço R$ {valorSemMoeda(p.preco)}</span>}
                        </div>
                        {(p.categoria || p.localEstoque) && (
                          <p className="mt-0.5 text-xs text-ink-subtle truncate" data-categoria-local>{[p.categoria, p.localEstoque].filter(Boolean).join(" · ")}</p>
                        )}
                      </div>
                      {podeLancar && <LancarEstoque compacto produto={{ id: p.id, nome: p.nome, unidade: p.unidade, saldo: p.saldo, ...(veCusto && { custoMedio: p.custoMedio ?? null }) }} />}
                    </li>
                  ))}
                </ul>
                {/* Desktop: a tabela profissional (colunas redimensionáveis, menu "Colunas", preferência por usuário) */}
                <div data-tabela-estoque>
                  <TabelaProUrl
                    tela="estoque-saldos" padrao="nome" barra={contadores}
                    colunas={colunas}
                    linhas={itens.map((p) => ({
                      id: p.id,
                      atributos: { "data-linha": p.id, "data-situacao-linha": p.situacao }, href: `/estoque/${p.id}`,
                      // Negativo: linha vermelha (como a conta vencida no financeiro); inativo apagado
                      classe: cn(p.situacao === "negativo" && "even:bg-atrasado-claro bg-atrasado-claro hover:bg-atrasado-claro/70", !p.ativo && "opacity-60"),
                      // A descrição (coluna escondida por padrão) também aparece no hover do nome
                      titulos: {
                        nome: p.descricao ? `${p.nome} — ${p.descricao}` : p.nome, descricao: p.descricao ?? undefined,
                        categoria: p.categoria ?? undefined, local: p.localEstoque ?? undefined, origem: p.codigoOrigem ?? undefined,
                        custoMedio: p.custoMedio != null ? `R$ ${custo4(p.custoMedio)} por ${p.unidade}` : undefined,
                      },
                      celulas: {
                        codigo: <span className={cn(PLANILHA.codigo, "text-ink-muted")} data-codigo>{p.codigo ?? "—"}</span>,
                        origem: p.codigoOrigem ? <span className="text-ink-muted" data-codigo-origem>{p.codigoOrigem}</span> : vazio,
                        nome: <Link prefetch={false} href={`/estoque/${p.id}`} className={cn(PLANILHA.nome, "text-ink hover:text-primary-600")} data-nome-produto>{p.nome}</Link>,
                        descricao: p.descricao ? <span className="text-ink-muted">{p.descricao}</span> : vazio,
                        categoria: p.categoria ? <span className="text-ink-muted" data-categoria>{p.categoria}</span> : vazio,
                        uso: <span className="text-ink-muted" data-uso-produto={p.uso}>{LABEL_USO[p.uso]}</span>,
                        unidade: <span className="text-ink-muted">{p.unidade}</span>,
                        saldo: <SaldoQtd saldo={p.saldo} unidade="" situacao={p.situacao} />,
                        minimo: <span className={cn(PLANILHA.numero, "text-ink-muted")}>{p.estoqueMinimo != null ? formatarQtd(p.estoqueMinimo) : "—"}</span>,
                        reservado: <span className={cn(PLANILHA.numero, p.reservado > 0 ? "text-ink" : "text-ink-subtle")} data-reservado={p.reservado}>{p.reservado > 0 ? formatarQtd(p.reservado) : "—"}</span>,
                        custoMedio: <span className={PLANILHA.numero} data-custo-medio={p.custoMedio ?? ""}>{p.custoMedio != null ? valorSemMoeda(p.custoMedio) : "—"}</span>,
                        custoTotal: <span className={PLANILHA.numero} data-custo-total={custoTotal(p) ?? ""}>{custoTotal(p) != null ? valorSemMoeda(custoTotal(p)!) : "—"}</span>,
                        preco: <span className={cn(PLANILHA.numero, "text-ink-muted")} data-preco={p.preco ?? ""}>{p.preco != null ? valorSemMoeda(p.preco) : "—"}</span>,
                        local: p.localEstoque ? <span className="text-ink-muted" data-local>{p.localEstoque}</span> : vazio,
                        // A situação do saldo; o produto inativo (só com "Mostrar inativos") diz isso aqui também
                        situacao: (
                          <span className="flex items-center gap-1.5">
                            <SeloSituacao situacao={p.situacao} />
                            {!p.ativo && <span className="shrink-0 text-[10px] font-bold bg-surface-linha text-ink-muted px-2 py-0.5 rounded-full" data-inativo>Inativo</span>}
                          </span>
                        ),
                        ...(podeLancar && {
                          acoes: (
                            <div className="flex items-center justify-end whitespace-nowrap">
                              <LancarEstoque compacto produto={{ id: p.id, nome: p.nome, unidade: p.unidade, saldo: p.saldo, ...(veCusto && { custoMedio: p.custoMedio ?? null }) }} />
                            </div>
                          ),
                        }),
                      },
                    }))}
                  />
                </div>
              </>
            )}
          </ConteudoUrl>
          <div className="px-4 py-3 border-t border-surface-border">
            <PaginacaoUrl total={total} pagina={pagina} porPagina={porPagina} rotulo="produtos" />
          </div>
        </div>
      </div>
    </ListaUrl>
  );
}
