"use client";

import { useMemo, useRef, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AcoesProdutoEstoque } from "@/components/estoque/acoes-produto";
import { BarraEdicao, useEditarNaLista } from "@/components/estoque/editar-na-lista";
import { AJUDA_ESTOQUE, AbasEstoque, ContadoresEstoque, TopoListaEstoque, type TopoEstoqueProps } from "@/components/estoque/estoque-barra";
import { ImportarNoVazio } from "@/components/importacao/importar-no-vazio";
import { SaldoQtd, SeloSituacao } from "@/components/estoque/situacao";
import { AcaoSelecao, BarraSelecao } from "@/components/listagem/barra-selecao";
import { BarraDaLista } from "@/components/listagem/filtros-lista";
import { ConteudoUrl, ListaUrl, PaginacaoUrl, TabelaProUrl, useListaUrl } from "@/components/listagem/lista-url";
import { CheckboxSelecao, CheckboxSelecaoPagina, SelecaoLinhasProvider, useComSelecao, useSelecaoLinhas } from "@/components/listagem/selecao-linhas";
import type { ColunaPro } from "@/components/listagem/tabela-pro";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { Dica } from "@/components/ui/dica";
import { CabecalhoRelatorio } from "@/components/relatorios/cabecalho-relatorio";
import { ExportarDaTela } from "@/components/relatorios/exportar-da-tela";
import { AtualizarRelatorio } from "@/components/relatorios/periodo-ano";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { useAvisoSairSemSalvar } from "@/components/ui/proteger-saida";
import { hrefComprar } from "@/lib/compras/sugestao-compra";
import { LABEL_USO } from "@/lib/estoque/categoria";
import { localPadrao, temMaisDeUmLocal, textoSaldoNoLocal, type LocalDaEmpresa } from "@/lib/estoque/locais";
import { formatarQtd } from "@/lib/estoque/regras";
import type { AbaEstoque, LinhaEstoque } from "@/lib/estoque/servidor";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { codigoDoProduto } from "@/lib/produtos/codigo";
import { cn, formatarMoeda } from "@/lib/utils";

const DICA_CUSTO_MEDIO = "Custo médio ponderado, refeito a cada entrada com custo; saídas e ajustes não mudam. “—” é produto sem entrada com custo.";
const DICA_ORIGEM = "Código do produto no sistema anterior. Preencha no cadastro do produto ou pela planilha de produtos (coluna codigo_origem).";
const DICA_LOCAL = "Os locais em que o produto tem saldo. Com um local só, o endereço escrito no cadastro do produto.";
const DICA_DISPONIVEL = "O que está na prateleira para usar ou vender. O separado para OS já saiu daqui e aparece em Reservado.";
const DICA_RESERVADO = "Separado para OS e ainda não usado nem devolvido. Volta ao disponível na devolução ou no cancelamento da OS.";
const DICA_CUSTO_TOTAL = "Disponível mais reservado, vezes o custo médio.";
/** Custo por unidade: 2 casas na célula; as 4 do custo no hover */
const custo4 = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 });

export interface ListaEstoqueProps extends Omit<TopoEstoqueProps, "total"> {
  itens: LinhaEstoque[]; total: number; pagina: number; porPagina: number; busca: string;
  contagemAbas: Record<AbaEstoque, number>; abaPadrao: AbaEstoque;
  totais: { disponivel: number; custo: number | null };
  alertas: { negativo: number; semEstoque: number; abaixo: number };
  locais: LocalDaEmpresa[]; local: LocalDaEmpresa | null;
  /** O link da lista vazia para o cadastro de produtos; null = sem permissão */
  hrefCadastro: string | null;
  /** Aberta pela página Relatórios (`?voltar=relatorios`): o topo dos relatórios no lugar do da lista */
  deRelatorios?: boolean;
  /** Compras › Gerenciar, com o módulo ligado: Comprar na seleção e no Ações do produto */
  podeComprar?: boolean;
  /** As abas Almoxarifado e Veículos */
  abasDaTela?: ReactNode;
}

/** SITUAÇÃO DE ESTOQUE como no Conta Azul: as abas com a contagem, a seleção sempre à vista, a edição na lista e o Ações de cada produto */
export function ListaEstoque(props: ListaEstoqueProps) {
  const ids = useMemo(() => (props.podeLancar || props.podeComprar ? props.itens.map((i) => i.id) : []), [props.itens, props.podeLancar, props.podeComprar]);
  return (
    <ListaUrl chave="estoque" paramBusca="busca" qAtual={props.busca}>
      <SelecaoLinhasProvider idsPagina={ids}><Corpo {...props} /></SelecaoLinhasProvider>
    </ListaUrl>
  );
}

/** "Almoxarifado", "Almoxarifado e mais 2": onde o produto está; a quantidade de cada um no hover */
function ondeEsta(p: LinhaEstoque, locais: readonly LocalDaEmpresa[]): { texto: string; titulo?: string } | null {
  if (!p.locais) return p.localEstoque ? { texto: p.localEstoque } : { texto: localPadrao(locais)?.nome ?? "—" };
  if (!p.locais.length) return p.localEstoque ? { texto: p.localEstoque } : null;
  const [primeiro, ...resto] = p.locais;
  return {
    texto: resto.length ? `${primeiro.nome} e mais ${resto.length}` : primeiro.nome,
    titulo: [...p.locais.map((l) => `${l.nome}: ${textoSaldoNoLocal(l, p.unidade)}`), ...(p.localEstoque ? [p.localEstoque] : [])].join("\n"),
  };
}

const vazio = <span className="text-ink-subtle">—</span>;
const Inativo = () => <span className="shrink-0 text-[10px] font-bold bg-surface-linha text-ink-muted px-2 py-0.5 rounded-full" data-inativo>Inativo</span>;

function Corpo(props: ListaEstoqueProps) {
  const { itens, total, pagina, porPagina, busca, contagemAbas, abaPadrao, totais, alertas, locais, local, podeLancar, veCusto, podeComprar } = props;
  const sp = useSearchParams();
  const router = useRouter();
  const { navegar } = useListaUrl();
  const selecao = useSelecaoLinhas();
  const comSelecao = useComSelecao() && (podeLancar || !!podeComprar);
  const edicao = useEditarNaLista(itens, local?.id ?? null);
  const raiz = useRef<HTMLDivElement>(null);
  useAvisoSairSemSalvar(raiz);
  const variosLocais = temMaisDeUmLocal(locais);

  const colunas: ColunaPro[] = [
    ...(comSelecao && !edicao.ativa ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxSelecaoPagina />, classe: "pl-3" } as ColunaPro] : []),
    { id: "nome", titulo: "Produto", ordenar: "nome", minimo: 180, obrigatoria: true, classe: "truncate" },
    { id: "codigo", titulo: "SKU", largura: 96, ordenar: "sku", classe: "truncate", dica: "O Código (SKU) do cadastro ou, sem ele, o número do produto no Frivo" },
    { id: "local", titulo: "Local", largura: 150, ...(!variosLocais && { ordenar: "local" }), classe: "truncate", dica: DICA_LOCAL },
    { id: "unidade", titulo: "U.M", largura: 64, ordenar: "unidade", dica: "Unidade de medida" },
    { id: "reservado", titulo: "Reservado", alinhar: "direita", largura: 104, ordenar: "reservado", dica: DICA_RESERVADO },
    { id: "saldo", titulo: "Disponível", alinhar: "direita", largura: 110, ordenar: "saldo", obrigatoria: true, dica: DICA_DISPONIVEL },
    ...(veCusto ? [
      { id: "custoMedio", titulo: "Custo médio (R$)", alinhar: "direita", largura: 130, ordenar: "custoMedio", dica: DICA_CUSTO_MEDIO } as ColunaPro,
      { id: "custoTotal", titulo: "Custo total (R$)", alinhar: "direita", largura: 130, ordenar: "custoTotal", dica: DICA_CUSTO_TOTAL } as ColunaPro,
    ] : []),
    { id: "preco", titulo: "Preço de venda (R$)", alinhar: "direita", largura: 140, ordenar: "preco", dica: "O preço de venda do cadastro do produto" },
    { id: "situacao", titulo: "Situação", largura: 140, saiSemEspaco: 1 },
    { id: "categoria", titulo: "Categoria", largura: 150, ordenar: "categoria", oculta: true, classe: "truncate" },
    { id: "minimo", titulo: "Mínimo", alinhar: "direita", largura: 90, ordenar: "minimo", oculta: true },
    { id: "uso", titulo: "Uso", largura: 90, oculta: true },
    { id: "descricao", titulo: "Descrição", largura: 220, oculta: true, classe: "truncate" },
    { id: "origem", titulo: "Cód. origem", largura: 110, ordenar: "origem", oculta: true, classe: "truncate", dica: DICA_ORIGEM },
    { id: "acoes", titulo: "Ações", fixa: true, largura: 104, semTitulo: true, alinhar: "direita", classe: "py-0.5" },
  ];
  const contadores = <ContadoresEstoque negativo={alertas.negativo} semEstoque={alertas.semEstoque} abaixo={alertas.abaixo} />;
  const temContador = alertas.negativo > 0 || alertas.semEstoque > 0 || alertas.abaixo > 0 || ["negativo", "zerado", "abaixo"].includes(sp.get("situacao") ?? "");
  const semMarcas = !edicao.ativa && selecao.selecionados.size === 0;
  const editarNaLista = <AcaoSelecao onClick={edicao.comecar} data-editar-na-lista="">Editar na lista</AcaoSelecao>;
  const avisoEdicao = !local && variosLocais ? `A diferença do disponível entra em ${localPadrao(locais)?.nome}.` : null;
  const barra = (celular = false) => edicao.ativa ? <BarraEdicao edicao={edicao} aviso={avisoEdicao} celular={celular} /> : (
    <BarraSelecao n={selecao.selecionados.size} onLimpar={selecao.limpar} celular={celular}>
      {podeLancar && editarNaLista}
      {podeComprar && (
        <AcaoSelecao onClick={() => router.push(hrefComprar([...selecao.selecionados]))} motivo={selecao.selecionados.size ? null : "Selecione os produtos."} data-comprar-selecionados="">Comprar</AcaoSelecao>
      )}
    </BarraSelecao>
  );
  // Durante a edição, trocar de filtro, aba ou página perderia o que foi digitado: ficam parados até Salvar ou Cancelar
  const parado = edicao.ativa ? { inert: true, className: "opacity-60" } : {};
  const semProduto = contagemAbas.todos === 0 && !busca && !["situacao", "uso", "categoria", "local", "inativos"].some((k) => sp.get(k));

  return (
    <div className="space-y-3" ref={raiz} {...(!edicao.ativa && { "data-sem-aviso": "" })} data-situacao-estoque>
      {props.deRelatorios && (
        <CabecalhoRelatorio id="posicao-estoque" cartaoUnico={false} titulo="Posição de estoque" ajuda={AJUDA_ESTOQUE}
          acoes={<>{props.podeExportar && <ExportarDaTela id="posicao-estoque" />}<AtualizarRelatorio /></>} />
      )}
      <TopoListaEstoque {...props} soFiltros={props.deRelatorios} parado={parado} entre={!props.deRelatorios && props.abasDaTela}>
      <div {...parado}><AbasEstoque contagem={contagemAbas} padrao={abaPadrao} /></div>

      <div className="card overflow-hidden">
        <ConteudoUrl>
          {/* Os contadores (saldo negativo, sem estoque, abaixo do mínimo): no celular e na lista vazia numa faixa própria */}
          {/* No celular, sem nada marcado, a mesma faixa tem o Editar na lista; a contagem e o Comprar vêm com a marcação */}
          <BarraDaLista esquerda={contadores} className={cn(itens.length > 0 && "md:hidden", !temContador && (!itens.length || !semMarcas || !podeLancar) && "hidden")}
            direita={itens.length > 0 && semMarcas && podeLancar && comSelecao && <span className="text-sm">{editarNaLista}</span>} />
          {itens.length === 0 ? (
            semProduto ? (
              <PrimeiraVez
                frase="Nenhum produto no estoque."
                texto={props.hrefCadastro
                  ? <>Entram aqui os produtos que controlam estoque, do cadastro em <Link prefetch={false} href={props.hrefCadastro} className="font-semibold text-primary-600 hover:underline" data-link-cadastro-produtos>Estoque › Produtos</Link>.</>
                  // Sem a permissão do cadastro, a tela de Produtos responde Sem permissão: diz quem cadastra
                  : "O cadastro de produtos é de quem tem acesso a Configurações."}
                // A empresa sem produto ganha o caminho direto para o primeiro cadastro
                acao={props.podeCadastrar && (
                  <div className="flex flex-wrap justify-center gap-2">
                    <AcaoVazio rotulo="Novo produto" href="/estoque/produtos?novo=1" data-cadastrar-produto />
                    <ImportarNoVazio entidade="produtos" plural="produtos" />
                  </div>
                )}
              />
            ) : (
              <SemResultado
                busca={busca} frase={!busca && contagemAbas.todos > 0 ? "Nenhum produto nesta aba." : undefined}
                acao={contagemAbas.todos > 0 && (
                  <button type="button" onClick={() => navegar({ aba: "todos" })} className="text-sm text-primary-600 hover:underline" data-ver-todos>
                    Ver em Todos ({contagemAbas.todos.toLocaleString("pt-BR")})
                  </button>
                )}
              />
            )
          ) : (
            <>
              {comSelecao && !semMarcas && <div className="md:hidden px-3 py-2 border-b border-surface-border">{barra(true)}</div>}
              {/* Celular: um cartão por produto, com o que a tabela mostra por padrão */}
              <ul className="md:hidden divide-y divide-surface-border" data-cartoes>
                {itens.map((p) => {
                  const codigo = codigoDoProduto(p), onde = ondeEsta(p, locais);
                  const [saldo, custo] = [edicao.campoSaldo(p.id), veCusto ? edicao.campoCusto(p.id) : null];
                  return (
                    <li key={p.id} data-cartao={p.id} className={cn("flex items-start gap-3 px-4 py-3", p.situacao === "negativo" && "bg-atrasado-claro", !p.ativo && "opacity-60")}>
                      {comSelecao && !edicao.ativa && <CheckboxSelecao id={p.id} rotulo={p.nome} className="mt-0.5" />}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2 min-w-0">
                          {codigo != null && <span className={cn(PLANILHA.codigo, "shrink-0 text-ink-muted")} data-codigo-cartao>{codigo}</span>}
                          <Link prefetch={false} href={`/estoque/${p.id}`} className="text-sm font-semibold text-ink hover:text-primary-600 min-w-0 break-words line-clamp-2" title={p.nome}>{p.nome}</Link>
                          {!p.ativo && <Inativo />}
                        </div>
                        {saldo ? (
                          <div className="mt-2 grid grid-cols-2 gap-3 text-xs text-ink-muted">
                            <div className="space-y-1"><span>Disponível ({p.unidade})</span>{saldo}</div>
                            {custo && <div className="space-y-1"><span>Custo médio (R$)</span>{custo}</div>}
                          </div>
                        ) : (
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                            <SaldoQtd saldo={p.saldo} unidade={p.unidade} situacao={p.situacao} />
                            {p.situacao !== "ok" && <SeloSituacao situacao={p.situacao} />}
                            {p.reservado > 0 && <span className="text-ink-muted tabular-nums" data-reservado-cartao>reservado {formatarQtd(p.reservado)}</span>}
                            {veCusto && p.custoMedio != null && <span className="text-ink-subtle tabular-nums" data-custo-medio-cartao>médio R$ {valorSemMoeda(p.custoMedio)}/{p.unidade}</span>}
                          </div>
                        )}
                        {/* O preço na linha do local: junto do custo, ele descia sozinho para outra linha */}
                        {(p.categoria || onde || p.preco != null) && !saldo && (
                          <p className="mt-0.5 text-xs text-ink-subtle truncate">
                            {p.preco != null && <span className="tabular-nums" data-preco-cartao>preço R$ {valorSemMoeda(p.preco)}</span>}
                            {p.preco != null && (p.categoria || onde) && " · "}
                            <span data-categoria-local>{[p.categoria, onde?.texto].filter(Boolean).join(" · ")}</span>
                          </p>
                        )}
                        {saldo && (p.categoria || onde) && <p className="mt-0.5 text-xs text-ink-subtle truncate" data-categoria-local>{[p.categoria, onde?.texto].filter(Boolean).join(" · ")}</p>}
                      </div>
                      {!edicao.ativa && <AcoesProdutoEstoque id={p.id} nome={p.nome} podeLancar={podeLancar} veCusto={veCusto} podeComprar={podeComprar} />}
                    </li>
                  );
                })}
              </ul>
              {/* Computador: a tabela com as colunas na ordem do Conta Azul; o resto liga no menu Colunas */}
              <div data-tabela-estoque>
                <TabelaProUrl
                  tela="situacao-estoque" padrao="nome" colunasNoCabecalho
                  barra={<div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">{comSelecao && barra()}{!edicao.ativa && contadores}</div>}
                  colunas={colunas}
                  linhas={itens.map((p) => {
                    const onde = ondeEsta(p, locais);
                    return {
                      id: p.id,
                      atributos: { "data-linha": p.id, "data-situacao-linha": p.situacao }, href: edicao.ativa ? undefined : `/estoque/${p.id}`,
                      // Negativo: linha vermelha (como a conta vencida no financeiro); inativo apagado
                      classe: cn(p.situacao === "negativo" && "even:bg-atrasado-claro bg-atrasado-claro hover:bg-atrasado-claro/70", !p.ativo && "opacity-60"),
                      titulos: {
                        nome: p.descricao ? `${p.nome} — ${p.descricao}` : p.nome, descricao: p.descricao ?? undefined,
                        categoria: p.categoria ?? undefined, local: onde?.titulo ?? onde?.texto, origem: p.codigoOrigem ?? undefined,
                        custoMedio: p.custoMedio != null ? `R$ ${custo4(p.custoMedio)} por ${p.unidade}` : undefined,
                      },
                      celulas: {
                        sel: comSelecao ? <CheckboxSelecao id={p.id} rotulo={p.nome} /> : null,
                        nome: <Link prefetch={false} href={`/estoque/${p.id}`} className={cn(PLANILHA.nome, "text-ink hover:text-primary-600")} data-nome-produto>{p.nome}</Link>,
                        codigo: <span className={cn(PLANILHA.codigo, "text-ink-muted")} data-codigo>{codigoDoProduto(p) ?? "—"}</span>,
                        local: onde ? <span className="text-ink-muted" data-local>{onde.texto}</span> : vazio,
                        unidade: <span className="text-ink-muted">{p.unidade}</span>,
                        reservado: <span className={cn(PLANILHA.numero, p.reservado > 0 ? "text-ink" : "text-ink-subtle")} data-reservado={p.reservado}>{formatarQtd(p.reservado)}</span>,
                        saldo: edicao.campoSaldo(p.id) ?? <SaldoQtd saldo={p.saldo} unidade="" situacao={p.situacao} />,
                        custoMedio: edicao.campoCusto(p.id) ?? <span className={PLANILHA.numero} data-custo-medio={p.custoMedio ?? ""}>{p.custoMedio != null ? valorSemMoeda(p.custoMedio) : "—"}</span>,
                        custoTotal: <span className={PLANILHA.numero} data-custo-total={p.custoTotal ?? ""}>{p.custoTotal != null ? valorSemMoeda(p.custoTotal) : "—"}</span>,
                        preco: <span className={cn(PLANILHA.numero, "text-ink-muted")} data-preco={p.preco ?? ""}>{p.preco != null ? valorSemMoeda(p.preco) : "—"}</span>,
                        // O produto inativo (só com "Mostrar inativos") diz isso aqui também
                        situacao: <span className="flex items-center gap-1.5"><SeloSituacao situacao={p.situacao} />{!p.ativo && <Inativo />}</span>,
                        categoria: p.categoria ? <span className="text-ink-muted" data-categoria>{p.categoria}</span> : vazio,
                        minimo: <span className={cn(PLANILHA.numero, "text-ink-muted")}>{p.estoqueMinimo != null ? formatarQtd(p.estoqueMinimo) : "—"}</span>,
                        uso: <span className="text-ink-muted" data-uso-produto={p.uso}>{LABEL_USO[p.uso]}</span>,
                        descricao: p.descricao ? <span className="text-ink-muted">{p.descricao}</span> : vazio,
                        origem: p.codigoOrigem ? <span className="text-ink-muted" data-codigo-origem>{p.codigoOrigem}</span> : vazio,
                        acoes: edicao.ativa ? null : <AcoesProdutoEstoque comBotao id={p.id} nome={p.nome} podeLancar={podeLancar} veCusto={veCusto} podeComprar={podeComprar} />,
                      },
                    };
                  })}
                />
              </div>
              <div className="flex flex-wrap items-center justify-end gap-x-6 gap-y-1 px-4 py-2.5 border-t border-surface-border text-sm text-ink-muted" data-totais-estoque>
                <span className="inline-flex items-center gap-1.5 mr-auto">Total dos filtrados <Dica texto="A soma de todos os produtos do filtro, desta página e das outras. O disponível soma unidades de medida diferentes." rotulo="Total dos filtrados" /></span>
                <span>Disponível <strong className="ml-1 text-ink tabular-nums" data-total-disponivel>{formatarQtd(totais.disponivel)}</strong></span>
                {totais.custo != null && <span>Custo total <strong className="ml-1 text-ink tabular-nums" data-total-custo>{formatarMoeda(totais.custo)}</strong></span>}
              </div>
            </>
          )}
        </ConteudoUrl>
        <div {...parado}>
          <div className="px-4 py-3 border-t border-surface-border">
            <PaginacaoUrl total={total} pagina={pagina} porPagina={porPagina} rotulo="produtos" irPara />
          </div>
        </div>
      </div>
      </TopoListaEstoque>
    </div>
  );
}
