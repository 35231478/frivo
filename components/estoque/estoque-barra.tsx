"use client";

import { acoesDeExportar } from "@/components/relatorios/exportar-da-tela";
import { useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, ClipboardCheck, FileText, FileUp, MinusCircle, PackagePlus, PackageX, Sheet } from "lucide-react";
import { BarraFiltros, textoEtiqueta, type FiltroDef } from "@/components/listagem/barra-filtros";
import { BuscaUrl, FiltroCheckUrl, FiltroSelectUrl, useListaUrl } from "@/components/listagem/lista-url";
import { BarraPeriodo, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { CampoBusca, type Opcao } from "@/components/listagem/listagem-ui";
import { acoesDosBotoes, BotoesTopo, CabecalhoLista, MaisAcoes, type AcaoLista, type BotaoDoTopo } from "@/components/listagem/cabecalho-lista";
import { NovaMovimentacao } from "@/components/estoque/nova-movimentacao";
import { ContadoresLista, FiltrosAplicados, type Contador } from "@/components/listagem/filtros-lista";
import { MaisFiltros } from "@/components/listagem/mais-filtros";
import { LinhaPesquisa } from "@/components/listagem/linha-pesquisa";
import { PainelDaLista } from "@/components/listagem/painel-lista";
import { GavetaImportacao } from "@/components/importacao/gaveta-importacao";
import { FaixaQuantidade } from "@/components/listagem/faixa-quantidade";
import { Dica } from "@/components/ui/dica";
import { ABAS_ESTOQUE, type AbaEstoque } from "@/lib/estoque/abas";
import { temMaisDeUmLocal, type LocalDaEmpresa } from "@/lib/estoque/locais";
import { etiquetaDeCadastro, etiquetaDeOpcao } from "@/lib/listagem/etiqueta-filtro";

export interface TopoEstoqueProps {
  total: number; podeLancar: boolean;
  /** Quem vê custo de compra tem o ajuste de custo médio em Nova movimentação */
  veCusto: boolean;
  /** Novo inventário (Estoque › Aprovar contagem) */
  podeInventario?: boolean;
  /** Cadastro de produto (a permissão de criar do cadastro) */
  podeCadastrar?: boolean;
  /** Exportar os saldos (o custo só sai para quem vê custo; quem decide é a rota da planilha) */
  podeExportar?: boolean;
  situacoes: Opcao[]; usos: Opcao[]; categorias?: Opcao[]; locais?: readonly LocalDaEmpresa[];
}

const AJUDA = "O saldo de cada produto que controla estoque. Compra, venda, OS e inventário mudam o saldo sozinhos; Nova movimentação é para o que se lança à mão.";
export { AJUDA as AJUDA_ESTOQUE };

/**
 * O ALTO DA SITUAÇÃO DE ESTOQUE, com os botões do Conta Azul à vista: Novo inventário, Cadastro de produto, Exportar ▾ e
 * Nova movimentação ▾. O que é só do Frivo (Importar planilha, Importar NF de compra) fica em Mais ações. No celular os
 * botões entram no mesmo menu. A busca acha pelo nome, descrição, código, código de origem e local.
 */
export function TopoListaEstoque({ total, podeLancar, veCusto, podeExportar = false, podeInventario = false, podeCadastrar = false, situacoes, usos, categorias = [], locais = [], soFiltros = false, parado, entre, children }: TopoEstoqueProps & {
  /** O relatório Posição de estoque: só a pesquisa e os filtros (o título é o topo dos relatórios) */
  soFiltros?: boolean;
  /** Os atributos que param o alto e os filtros durante o Editar na lista */
  parado?: { inert?: boolean; className?: string };
  /** Entre o título e o painel (as abas Almoxarifado e Veículos) */
  entre?: ReactNode;
  /** A lista: fica no mesmo painel dos filtros, como no Conta Azul */
  children?: ReactNode;
}) {
  const { navegar, pendente } = useListaUrl();
  const sp = useSearchParams();
  const [importando, setImportando] = useState(false);
  const seletor = (param: string, label: string, vazio: string, opcoes: Opcao[]): FiltroDef => ({
    id: param, label, params: [param], etiqueta: () => (param === "categoria" || param === "local" ? etiquetaDeCadastro : etiquetaDeOpcao)(label, sp.get(param), opcoes),
    render: () => <FiltroSelectUrl param={param} vazio={vazio} opcoes={opcoes} rotulo={label} className="w-full" />,
  });
  const filtros: FiltroDef[] = [
    ...(categorias.length ? [seletor("categoria", "Categoria", "Todas as categorias", categorias)] : []),
    seletor("situacao", "Saldo de estoque", "Todos os saldos", situacoes),
    ...(temMaisDeUmLocal(locais) ? [seletor("local", "Local de estoque", "Todos os locais", locais.map((l) => ({ value: l.id, label: l.nome })))] : []),
    seletor("uso", "Uso", "Todos os usos", usos),
    { id: "inativos", label: "Inativos", params: ["inativos"], etiqueta: () => "Com os inativos", render: () => <FiltroCheckUrl param="inativos" rotulo="Mostrar inativos" /> },
  ];
  const botoes: BotaoDoTopo[] = [
    ...(podeInventario ? [{ id: "inventario", rotulo: "Novo inventário", icone: ClipboardCheck, href: "/estoque/contagens/nova", dados: { "data-novo-inventario": "" } } satisfies BotaoDoTopo] : []),
    ...(podeCadastrar ? [{ id: "produto", rotulo: "Cadastro de produto", icone: PackagePlus, href: "/estoque/produtos?novo=1", dados: { "data-cadastro-produto": "" } } satisfies BotaoDoTopo] : []),
    ...(podeExportar ? [{
      id: "exportar", rotulo: "Exportar", icone: Sheet, opcoes: [
        // O relatório da lista, com os filtros dela; a planilha é a que volta pela importação
        ...acoesDeExportar("posicao-estoque", sp),
        { id: "exportar", rotulo: "Planilha de saldos para importação", icone: Sheet, href: "/api/importacao/estoque/exportar", download: true, dados: { "data-exportar-estoque": "" } },
      ],
    } satisfies BotaoDoTopo] : []),
  ];
  // As notas de compra: quem lança importa (?importar=1 abre a gaveta de lá), quem só vê consulta
  const maisAcoes: AcaoLista[] = [
    ...(podeLancar ? [{ id: "importar", rotulo: "Importar planilha", icone: FileUp, onClick: () => setImportando(true), dados: { "data-importar": "estoque" } } satisfies AcaoLista] : []),
    podeLancar
      ? { id: "notas", rotulo: "Importar NF de compra", icone: FileText, href: "/estoque/notas?importar=1", dados: { "data-ir-notas": "" } }
      : { id: "notas", rotulo: "Notas de compras", icone: FileText, href: "/estoque/notas", dados: { "data-ir-notas": "" } },
  ];
  return (
    <>
      {!soFiltros && <div {...parado}><CabecalhoLista
        titulo="Situação de estoque" ajuda={<Dica texto={AJUDA} rotulo="Situação de estoque" lado="direita" />} total={total} carregando={pendente}
        maisAcoes={<><BotoesTopo botoes={botoes} /><MaisAcoes acoes={maisAcoes} soCelular={acoesDosBotoes(botoes)} /></>}
        novo={podeLancar ? <NovaMovimentacao veCusto={veCusto} /> : null}
      /></div>}
      {entre}
      {podeLancar && <GavetaImportacao entidade="estoque" aberto={importando} onFechar={() => setImportando(false)} />}
      <PainelDaLista>
      <div {...parado}><div className="p-3 space-y-2 print:hidden">
      <LinhaPesquisa busca={<BuscaUrl lista="estoque" placeholder="Pesquisar" rotulo="Pesquisar produtos no estoque (nome, código, código de origem ou local)" />}
        maisFiltros={<MaisFiltros filtros={filtros} navegar={navegar} />} />
      <FiltrosAplicados comMenu filtros={filtros} navegar={navegar} />
      </div></div>
      {children}
      </PainelDaLista>
    </>
  );
}

/**
 * Os contadores da faixa de cima da tabela (o antigo aviso do topo): saldo negativo, sem estoque e abaixo do mínimo,
 * só os que têm produto (ou o ligado). O clique liga a situação (o mesmo `situacao` do filtro).
 */
export function ContadoresEstoque({ negativo, semEstoque, abaixo }: { negativo: number; semEstoque: number; abaixo: number }) {
  const { navegar } = useListaUrl();
  const sp = useSearchParams();
  const situacao = sp.get("situacao") ?? "";
  const item = (id: string, rotulo: string, valor: number, icone: Contador["icone"], cor: string): Contador => ({
    id, rotulo, valor, icone, cor, ativo: situacao === id, onClick: () => navegar({ situacao: situacao === id ? null : id, aba: null }),
  });
  return (
    <ContadoresLista contadores={[
      item("negativo", "Saldo negativo", negativo, MinusCircle, "text-atrasado"),
      item("zerado", "Sem estoque", semEstoque, PackageX, "text-atrasado"),
      item("abaixo", "Abaixo do mínimo", abaixo, AlertTriangle, "text-atencao-texto"),
    ]} />
  );
}

/** O período do extrato (pela DATA da movimentação; padrão: todo o período) + os filtros de tipo/origem. */
export function BarraExtrato({ periodo, tipos, origens }: { periodo: PeriodoTela; tipos: Opcao[]; origens: Opcao[] }) {
  const { navegar, busca, setBusca, pendente } = useListaUrl();
  const sp = useSearchParams();
  return (
    <BarraFiltros
      periodo={<BarraPeriodo rotulo="Movimentação" periodo={periodo} navegar={navegar} permitirTodos dica="Pela data em que a movimentação foi lançada." />}
      busca={<CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar na observação (NF, motivo…)" rotulo="Pesquisar movimentações" carregando={pendente} />}
      paramBusca="busca" navegar={navegar}
      filtros={[
        { id: "tipo", label: "Tipo", params: ["tipo"], etiqueta: () => textoEtiqueta("Tipo", tipos.find((o) => o.value === sp.get("tipo"))?.label), render: () => <FiltroSelectUrl param="tipo" vazio="Todos os tipos" opcoes={tipos} rotulo="Tipo" className="w-full" /> },
        { id: "origem", label: "Origem", params: ["origem"], etiqueta: () => textoEtiqueta("Origem", origens.find((o) => o.value === sp.get("origem"))?.label), render: () => <FiltroSelectUrl param="origem" vazio="Todas as origens" opcoes={origens} rotulo="Origem" className="w-full" /> },
      ]}
    />
  );
}

const COR_ABA: Record<AbaEstoque, string> = { disponivel: "text-ok-texto", reservado: "text-atencao-texto", esgotado: "text-atrasado-texto", todos: "text-acento" };

/**
 * As abas Disponível, Reservado, Esgotado e Todos com a contagem de cada uma, na faixa do Conta Azul. A aba vai na URL
 * (`aba`; a `padrao` fica sem o parâmetro) e volta para a página 1.
 */
export function AbasEstoque({ contagem, padrao }: { contagem: Record<AbaEstoque, number>; padrao: AbaEstoque }) {
  const { navegar } = useListaUrl();
  const pedida = useSearchParams().get("aba");
  const atual = ABAS_ESTOQUE.find((a) => a.id === pedida)?.id ?? padrao;
  return (
    <div data-abas-estoque>
      <FaixaQuantidade semRolar rotuloAcessivel="Situação do estoque" ativa={atual} onEscolher={(aba) => navegar({ aba: aba === padrao ? null : aba })}
        partes={ABAS_ESTOQUE.map((a) => ({ id: a.id, rotulo: a.label, cor: COR_ABA[a.id], q: contagem[a.id] }))} />
    </div>
  );
}
