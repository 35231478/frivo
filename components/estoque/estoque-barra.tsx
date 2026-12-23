"use client";

import { acoesDeExportar } from "@/components/relatorios/exportar-da-tela";
import { useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, ClipboardCheck, FileText, FileUp, MinusCircle, PackageX, Sheet } from "lucide-react";
import { BarraFiltros, type FiltroDef } from "@/components/listagem/barra-filtros";
import { BuscaUrl, FiltroCheckUrl, FiltroSelectUrl, useListaUrl } from "@/components/listagem/lista-url";
import { BarraPeriodo, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { CampoBusca, type Opcao } from "@/components/listagem/listagem-ui";
import { CabecalhoLista, MaisAcoes, type AcaoLista } from "@/components/listagem/cabecalho-lista";
import { NovaMovimentacao } from "@/components/estoque/nova-movimentacao";
import { ContadoresLista, FiltrosAplicados, type Contador } from "@/components/listagem/filtros-lista";
import { MaisFiltros } from "@/components/listagem/mais-filtros";
import { GavetaImportacao } from "@/components/importacao/gaveta-importacao";
import { AbasSituacao } from "@/components/listagem/abas-situacao";

/**
 * O ALTO DA TELA ESTOQUE (o cabeçalho padrão das listas): título com o ⓘ, total e busca por produto numa linha; à
 * direita Filtros (situação, uso, inativos), Mais ações (Importar planilha; Exportar para o Excel; Notas de compra para quem não lança) e,
 * para quem lança, o primário Nova movimentação, com o tipo na seta. Os filtros aplicados viram etiquetas logo abaixo. A busca acha
 * pelo nome, descrição, código (número), código de origem e local (lib/estoque/servidor › whereEstoque).
 */
export function TopoListaEstoque({ total, ajuda, podeLancar, veCusto, podeExportar = false, podeInventario = false, situacoes, usos }: {
  total: number; ajuda?: ReactNode; podeLancar: boolean;
  /** Quem vê custo de compra tem o ajuste de custo médio em Nova movimentação */
  veCusto: boolean;
  /** Frente F (item 5): "Novo inventário" (Estoque › Aprovar contagem) abre a Nova contagem, pelo celular ou por planilha */
  podeInventario?: boolean;
  /** Exportar para o Excel: os saldos (o custo só sai para quem vê custo; quem decide é a rota da planilha) */
  podeExportar?: boolean;
  situacoes: Opcao[]; usos: Opcao[];
}) {
  const { navegar, pendente } = useListaUrl();
  const sp = useSearchParams();
  const [importando, setImportando] = useState(false);
  const get = (k: string) => sp.get(k) ?? "";
  const rotuloDe = (ops: Opcao[], v: string) => ops.find((o) => o.value === v)?.label ?? v;
  const filtros: FiltroDef[] = [
    {
      id: "situacao", label: "Situação", params: ["situacao"], etiqueta: () => `Situação: ${rotuloDe(situacoes, get("situacao"))}`,
      render: () => <FiltroSelectUrl param="situacao" vazio="Todas as situações" opcoes={situacoes} rotulo="Situação" className="w-full" />,
    },
    {
      id: "uso", label: "Uso", params: ["uso"], etiqueta: () => `Uso: ${rotuloDe(usos, get("uso"))}`,
      render: () => <FiltroSelectUrl param="uso" vazio="Material e Peça" opcoes={usos} rotulo="Uso" className="w-full" />,
    },
    { id: "inativos", label: "Inativos", params: ["inativos"], etiqueta: () => "Com os inativos", render: () => <FiltroCheckUrl param="inativos" rotulo="Mostrar inativos" /> },
  ];
  // Mais ações: a importação por planilha (antes um botão solto) e, para quem só vê, as Notas de compra
  const maisAcoes: AcaoLista[] = [
    ...(podeInventario ? [{ id: "inventario", rotulo: "Novo inventário", icone: ClipboardCheck, href: "/estoque/contagens?nova=1", dados: { "data-novo-inventario": "" } } satisfies AcaoLista] : []),
    ...(podeLancar ? [{ id: "importar", rotulo: "Importar planilha", icone: FileUp, onClick: () => setImportando(true), dados: { "data-importar": "estoque" } } satisfies AcaoLista] : []),
    // VO-05: a planilha dos saldos já existia no servidor, sem o item na tela
    ...(podeExportar ? acoesDeExportar("posicao-estoque", sp) : []),
    ...(podeExportar ? [{ id: "exportar", rotulo: "Planilha de saldos para importação", icone: Sheet, href: "/api/importacao/estoque/exportar", download: true, dados: { "data-exportar-estoque": "" } } satisfies AcaoLista] : []),
    podeLancar
      ? { id: "notas", rotulo: "Importar NF de compra", icone: FileText, href: "/estoque/notas?importar=1", dados: { "data-ir-notas": "" } }
      : { id: "notas", rotulo: "Notas de compra", icone: FileText, href: "/estoque/notas", dados: { "data-ir-notas": "" } },
  ];
  return (
    <>
      <CabecalhoLista
        titulo="Estoque" ajuda={ajuda} total={total} carregando={pendente}
        busca={<BuscaUrl lista="estoque" placeholder="Pesquisar produtos" rotulo="Pesquisar produtos no estoque (nome, código, código de origem ou local)" />}
        maisFiltros={<MaisFiltros filtros={filtros} navegar={navegar} />}
        maisAcoes={<MaisAcoes acoes={maisAcoes} />}
        // A movimentação é a ação principal de quem lança; as notas de compra ficam no Mais ações.
        // `?importar=1`: as Notas de compra abrem já com a gaveta de importação (TopoListaNotas)
        novo={podeLancar ? <NovaMovimentacao veCusto={veCusto} /> : null}
      />
      {podeLancar && <GavetaImportacao entidade="estoque" aberto={importando} onFechar={() => setImportando(false)} />}
      <FiltrosAplicados unicoAVista filtros={filtros} navegar={navegar} />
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
    id, rotulo, valor, icone, cor, ativo: situacao === id, onClick: () => navegar({ situacao: situacao === id ? null : id }),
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
  return (
    <BarraFiltros
      periodo={<BarraPeriodo rotulo="Movimentação" periodo={periodo} navegar={navegar} permitirTodos dica="Pela data em que a movimentação foi lançada." />}
      busca={<CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar na observação (NF, motivo…)" rotulo="Pesquisar movimentações" carregando={pendente} />}
      paramBusca="busca" navegar={navegar}
      filtros={[
        { id: "tipo", label: "Tipo", params: ["tipo"], render: () => <FiltroSelectUrl param="tipo" vazio="Todos os tipos" opcoes={tipos} rotulo="Tipo" className="w-full" /> },
        { id: "origem", label: "Origem", params: ["origem"], render: () => <FiltroSelectUrl param="origem" vazio="Todas as origens" opcoes={origens} rotulo="Origem" className="w-full" /> },
      ]}
    />
  );
}

/**
 * Lacunas de Compras e Estoque: as abas da lista (Disponível, Reservado, Esgotado, Todos), com a contagem de cada uma,
 * como no Conta Azul. A aba vai na URL (`aba`; Todos = sem o parâmetro) e volta para a página 1.
 */
export function AbasEstoque<T extends string>({ abas, contagem }: { abas: readonly { id: T; label: string }[]; contagem: Record<T, number> }) {
  const { navegar } = useListaUrl();
  const sp = useSearchParams();
  const atual = (sp.get("aba") ?? "todos") as T;
  return (
    <div className="overflow-x-auto" data-abas-estoque>
      <AbasSituacao abas={abas} valor={abas.some((a) => a.id === atual) ? atual : ("todos" as T)} contagem={contagem} rotulo="Situação do estoque"
        onChange={(aba) => navegar({ aba: aba === "todos" ? null : aba, pagina: null })} className="w-full sm:w-auto" />
    </div>
  );
}
