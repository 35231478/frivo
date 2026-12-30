"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Copy, Download, ExternalLink, FileUp, Inbox, PackageCheck, Pencil, Repeat, ShoppingCart, Tag, Trash2, Undo2 } from "lucide-react";
import { BarraFiltros, FiltroCanceladosUrl, textoEtiqueta, type FiltroDef } from "@/components/listagem/barra-filtros";
import { AcaoSelecao, BarraSelecao } from "@/components/listagem/barra-selecao";
import { BotaoNovo, BotoesTopo, CabecalhoLista, MaisAcoes, acoesDosBotoes, type AcaoLista, type BotaoDoTopo } from "@/components/listagem/cabecalho-lista";
import { FaixaQuantidade } from "@/components/listagem/faixa-quantidade";
import { BuscaSimplesUrl, ConteudoUrl, FiltroSelectUrl, ListaUrl, PaginacaoUrl, useListaUrl } from "@/components/listagem/lista-url";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { CheckboxSelecao, CheckboxSelecaoPagina, SelecaoLinhasProvider, useSelecaoLinhas } from "@/components/listagem/selecao-linhas";
import { TabelaPro, type LinhaPro } from "@/components/listagem/tabela-pro";
import { PainelDaLista } from "@/components/listagem/painel-lista";
import { ItemExcluirRegistro } from "@/components/exclusao/excluir-registro";
import { ImportarNota } from "@/components/compras/importar-nota";
import { EnviarNaLinha } from "@/components/compras/enviar-pedido";
import { OrigemPedido, StatusPedidoBadge } from "@/components/compras/pedido-painel";
import { MSG_EXCLUIR_RECORRENTE, useRecorrente } from "@/components/compras/recorrente-na-lista";
import { confirmar, toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import { Drawer } from "@/components/ui/drawer";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { temFiltro } from "@/lib/listagem/tem-filtro";
import { AcoesComBotao, ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { etiquetaNota } from "@/lib/compras/rotulos";
import { FAIXAS_COMPRA, LABEL_FAIXA, LABEL_MOVIMENTO, SEM_CUSTOS, totaisDaCompra, type FaixaCompra, type MovimentoTela } from "@/lib/compras/movimento";
import { CICLO_PEDIDO, LABEL_STATUS_PEDIDO } from "@/lib/compras/pedido";
import type { LinhaCompra } from "@/lib/compras/lista-server";
import { textoFrequencia } from "@/lib/compras/recorrencia";
import type { RecorrenciaTela } from "@/lib/compras/recorrencia-server";
import { urlDoAtalho, type PeriodoTela } from "@/lib/periodo";
import { PLANILHA } from "@/lib/planilha";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";

const AJUDA = "Cotações, pedidos e compras, os da OS e do orçamento também. A Compra entra no estoque e gera as contas a pagar.";
const TOM: Record<MovimentoTela, TomStatus> = { COTACAO: "atencao", PEDIDO: "acento", COMPRA: "ok", CANCELADA: "previsto" };
const COR_FAIXA: Record<FaixaCompra, string> = {
  COTACAO: "text-atencao-texto", RECORRENTE: "text-ink", PEDIDO: "text-acento", COMPRA: "text-ok-texto", CANCELADA: "text-ink-muted", TODOS: "text-acento",
};
const STATUS = CICLO_PEDIDO.map((s) => ({ value: s, label: LABEL_STATUS_PEDIDO[s] }));
const ORIGENS = [{ value: "OS", label: "OS" }, { value: "ORCAMENTO", label: "Orçamento" }, { value: "OBRA", label: "Obra" }, { value: "AVULSO", label: "Avulso" }];
const TIPOS = [{ value: "PRODUTO", label: "Produto" }, { value: "SERVICO", label: "Serviço" }];
const NOVO = "/compras/pedidos/novo?movimento=";
const NOTA = "/estoque/notas/";
/** A nota sem pedido abre em Notas de compras */
const hrefDa = (l: LinhaCompra) => (l.avulsa ? `${NOTA}${l.id}` : `/compras/pedidos/${l.id}`);
const semMoeda = (v: number) => formatarMoeda(v).replace("R$", "").trim();
const encerrada = (r: RecorrenciaTela) => !!r.fimEm && r.proximaEm > r.fimEm;

export interface ListaComprasProps {
  linhas: LinhaCompra[]; regras: RecorrenciaTela[]; faixas: Record<FaixaCompra, number>; faixa: FaixaCompra;
  total: number; pagina: number; porPagina: number; periodo: PeriodoTela; q: string; hoje: string;
  compradores: { id: string; nome: string }[]; podeCriar: boolean; podeImportar: boolean; verRecebidas: boolean;
}

/** COMPRAS como no Conta Azul: período e busca, a faixa por tipo de movimento, a seleção com Excluir e o Ações de cada linha */
export function ListaCompras(props: ListaComprasProps) {
  // Só entra na seleção o que a pessoa pode excluir
  const { linhas, regras, podeCriar } = props;
  const ids = useMemo(() => [...(podeCriar ? regras.map((r) => `r-${r.id}`) : []), ...linhas.filter((l) => l.podeExcluir).map((l) => l.id)], [linhas, regras, podeCriar]);
  return (
    <ListaUrl chave="compras" paramBusca="q" qAtual={props.q}>
      <SelecaoLinhasProvider idsPagina={ids}><Corpo {...props} /></SelecaoLinhasProvider>
    </ListaUrl>
  );
}

function Topo({ total, podeCriar, podeImportar, verRecebidas }: Pick<ListaComprasProps, "total" | "podeCriar" | "podeImportar" | "verRecebidas">) {
  const { pendente } = useListaUrl();
  const [importando, setImportando] = useState(false);
  const pelaNota: AcaoLista[] = [
    ...(verRecebidas ? [{ id: "automatico", rotulo: "Importar automaticamente", icone: Inbox, href: "/estoque/notas?tipo=nfe" }] : []),
    { id: "xml", rotulo: "Importar XML manualmente", icone: FileUp, onClick: () => setImportando(true) },
  ];
  const botoes: BotaoDoTopo[] = podeImportar ? [{ id: "pela-nota", rotulo: "Gerar compra pela nota", icone: FileUp, opcoes: pelaNota }] : [];
  return (
    <>
      <CabecalhoLista
        titulo="Compras" total={total} carregando={pendente} ajuda={<Dica texto={AJUDA} rotulo="Compras" lado="direita" />}
        maisAcoes={<><BotoesTopo botoes={botoes} /><MaisAcoes acoes={[]} soCelular={acoesDosBotoes(botoes)} /></>}
        novo={podeCriar ? (
          <BotaoNovo rotulo="Nova compra" href={`${NOVO}COMPRA`} dados={{ "data-nova-compra": "" }} opcoes={[
            { id: "compra", rotulo: "Compra", icone: ShoppingCart, href: `${NOVO}COMPRA` },
            { id: "pedido", rotulo: "Pedido de compra", icone: PackageCheck, href: `${NOVO}PEDIDO` },
            { id: "cotacao", rotulo: "Cotação de compra", icone: Tag, href: `${NOVO}COTACAO` },
          ]} />
        ) : null}
      />
      {podeImportar && (
        <Drawer aberto={importando} onFechar={() => setImportando(false)} titulo="Importar XML da nota">
          <ImportarNota />
        </Drawer>
      )}
    </>
  );
}

function Filtros({ periodo, compradores }: Pick<ListaComprasProps, "periodo" | "compradores">) {
  const { navegar } = useListaUrl();
  const sp = useSearchParams();
  const seletor = (param: string, label: string, vazio: string, opcoes: { value: string; label: string }[]): FiltroDef => ({
    id: param, label, params: [param], etiqueta: () => textoEtiqueta(label, opcoes.find((o) => o.value === sp.get(param))?.label),
    render: () => <FiltroSelectUrl param={param} vazio={vazio} rotulo={label} className="w-full" opcoes={opcoes} />,
  });
  return (
    <BarraFiltros
      periodo={<BarraPeriodo periodo={periodo} navegar={navegar} permitirTodos dica="Pela data da compra. O pedido recorrente aparece enquanto a repetição vale." />}
      busca={<BuscaSimplesUrl placeholder="Pesquisar" rotulo="Pesquisar nº, item, fornecedor, valor ou nota no período selecionado" />}
      paramBusca="q" navegar={navegar}
      filtros={[
        seletor("tipo", "Tipo", "Produto e serviço", TIPOS),
        seletor("status", "Situação", "Todas as situações", STATUS),
        seletor("origem", "Origem", "Toda origem", ORIGENS),
        ...(compradores.length ? [seletor("compradorId", "Comprador", "Todos os compradores", compradores.map((c) => ({ value: c.id, label: c.nome })))] : []),
        { id: "abertos", label: "Só abertos", params: ["abertos"], render: () => <FiltroCanceladosUrl navegar={navegar} param="abertos" rotulo="Só abertos" /> },
      ]}
    />
  );
}

/** Exclui as marcadas (compras e recorrentes), uma a uma: a que não pode fica, com o motivo */
function useExcluirMarcadas(linhas: LinhaCompra[], regras: RecorrenciaTela[]) {
  const router = useRouter();
  const { selecionados, limpar } = useSelecaoLinhas();
  const [ocupado, setOcupado] = useState(false);
  /** `uma`: o Excluir do Ações da nota sem pedido, com a mesma pergunta e o mesmo aviso do que ficou */
  async function excluir(uma?: LinhaCompra) {
    const recorrentes = uma ? [] : regras.filter((r) => selecionados.has(`r-${r.id}`)).map((r) => ({ numero: r.nome, url: `/api/compras/recorrentes/${r.id}` }));
    const marcadas = uma ? [uma] : linhas.filter((l) => selecionados.has(l.id));
    const compras = marcadas.map((l) => (l.avulsa ? { numero: etiquetaNota(l.notas[0]), url: `/api/compras/notas/${l.id}/lancar` } : { numero: l.numero, url: `/api/exclusao/pedido-compra/${l.id}` }));
    const alvo = [...recorrentes, ...compras];
    const varias = alvo.length > 1;
    if (!(await confirmar({
      titulo: varias ? `Excluir ${alvo.length} compras?` : `Excluir ${alvo[0].numero}?`,
      mensagem: [recorrentes.length > 0 && MSG_EXCLUIR_RECORRENTE, compras.length > 0 && "Na compra já recebida, a entrada no estoque e as contas a pagar saem junto. Não dá para desfazer.", marcadas.some((l) => l.notas.some((n) => !n.servico)) && "A nota volta a ficar por lançar em Notas de compras."].filter(Boolean).join("\n"),
      confirmarTexto: "Excluir", cancelarTexto: "Voltar", perigo: true,
    }))) return;
    setOcupado(true);
    const ficou: string[] = [];
    for (const l of alvo) {
      try {
        const r = await fetch(l.url, { method: "DELETE" });
        if (!r.ok) ficou.push(`${l.numero}: ${(await r.json().catch(() => ({}))).erro ?? "não foi possível excluir."}`);
      } catch { ficou.push(`${l.numero}: sem conexão.`); }
    }
    setOcupado(false);
    const feitas = alvo.length - ficou.length;
    if (feitas) toast(feitas === 1 ? "Compra excluída." : `${feitas} compras excluídas.`);
    if (!uma) limpar();
    router.refresh();
    if (ficou.length) await confirmar({ titulo: ficou.length === 1 ? "1 compra não foi excluída" : `${ficou.length} compras não foram excluídas`, mensagem: ficou.join("\n"), confirmarTexto: "Fechar", soAviso: true });
  }
  return { excluir: () => excluir(), excluirUma: (l: LinhaCompra) => excluir(l), ocupado, n: selecionados.size, limpar };
}

function PilulaMovimento({ l }: { l: LinhaCompra }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5" data-movimento-linha={l.movimento}>
      <StatusPill tom={TOM[l.movimento]} tamanho="sm">{LABEL_MOVIMENTO[l.movimento]}</StatusPill>
      {l.status === "PARCIAL" && <span className="text-[11px] text-ink-muted">recebida em parte</span>}
    </span>
  );
}
const PilulaRecorrente = ({ r }: { r: RecorrenciaTela }) => (
  <span className="inline-flex flex-wrap items-center gap-x-1.5" data-movimento-linha="RECORRENTE">
    <StatusPill tom="previsto" tamanho="sm"><Repeat className="w-3 h-3" aria-hidden /> Pedido recorrente</StatusPill>
    {(!r.ativo || encerrada(r)) && <span className="text-[11px] text-ink-muted">{r.ativo ? "encerrado" : "pausado"}</span>}
  </span>
);

function Corpo(props: ListaComprasProps) {
  const { linhas, regras, faixas, faixa, total, pagina, porPagina, periodo, podeCriar, hoje } = props;
  const router = useRouter();
  const sp = useSearchParams();
  const { navegar, setBusca } = useListaUrl();
  const { ativa } = useSelecaoLinhas();
  const lote = useExcluirMarcadas(linhas, regras);
  const { excluirUma } = lote;
  const recorrente = useRecorrente(hoje);
  const comSelecao = ativa && podeCriar;

  /** A nota sem pedido também é compra: Editar, Clonar e Excluir como nas outras, e as ações da nota */
  const acoesDaNota = (l: LinhaCompra) => (
    <MenuAcoes rotulo={`Ações da ${etiquetaNota(l.notas[0])}`} largura="min-w-48">
      {(fechar) => (
        <>
          {l.podeAlterar && <ItemMenu id="editar" icone={Pencil} href={`/compras/pedidos/novo?nota=${l.id}`}>Editar</ItemMenu>}
          {l.podeDuplicar && <ItemMenu id="clonar" icone={Copy} href={`/compras/pedidos/novo?clonarNota=${l.id}`}>Clonar</ItemMenu>}
          <ItemMenu id="abrir" icone={ExternalLink} href={hrefDa(l)}>Abrir a nota</ItemMenu>
          {l.podeDevolver && <ItemMenu id="devolver" icone={Undo2} href={`${hrefDa(l)}?devolver=1`}>Devolver ao fornecedor</ItemMenu>}
          <ItemMenu id="pdf" icone={Download} href={`/api/compras/notas/${l.id}/danfe`} novaAba onClick={fechar}>Baixar PDF</ItemMenu>
          <ItemMenu id="xml" icone={Download} href={`/api/compras/notas/${l.id}/xml`} download onClick={fechar}>Baixar XML</ItemMenu>
          {l.podeExcluir && <ItemMenu id="excluir" icone={Trash2} perigo onClick={() => { fechar(); void excluirUma(l); }}>Excluir</ItemMenu>}
        </>
      )}
    </MenuAcoes>
  );
  const acoes = (l: LinhaCompra) => (l.avulsa ? acoesDaNota(l) :
    <MenuAcoes rotulo={`Ações de ${l.numero}`} largura="min-w-48">
      {(fechar) => (
        <>
          {l.podeAlterar && <ItemMenu id="editar" icone={Pencil} href={`/compras/pedidos/${l.id}/editar`}>Editar</ItemMenu>}
          {l.podeReceber && <ItemMenu id="receber" icone={PackageCheck} href={`/compras/pedidos/${l.id}?receber=1`} desabilitado={!l.fornecedor} motivo="Escolha o fornecedor em Editar antes de receber.">Receber</ItemMenu>}
          {l.podeDuplicar && <ItemMenu id="clonar" icone={Copy} href={`/compras/pedidos/novo?duplicar=${l.id}`}>Clonar</ItemMenu>}
          <ItemExcluirRegistro tipo="pedido-compra" id={l.id} nome={l.numero} permitido={l.podeExcluir} fechar={fechar} />
        </>
      )}
    </MenuAcoes>
  );
  const temAcoes = (l: LinhaCompra) => l.avulsa || l.podeAlterar || l.podeReceber || l.podeDuplicar || l.podeExcluir;
  const enviar = (l: LinhaCompra) => l.podeEnviar && <EnviarNaLinha compra={l} aoEnviar={() => router.refresh()} />;
  const barra = (celular = false) => (
    <BarraSelecao n={lote.n} onLimpar={lote.limpar} celular={celular}>
      <AcaoSelecao perigo onClick={lote.excluir} data-excluir-marcadas="" motivo={lote.n === 0 ? "Marque as compras na lista." : lote.ocupado ? "Excluindo…" : null}>Excluir</AcaoSelecao>
    </BarraSelecao>
  );

  const valorRegra = (r: RecorrenciaTela) => totaisDaCompra(r.itens, SEM_CUSTOS).total;
  const linhasTabela: LinhaPro[] = [
    ...regras.map((r): LinhaPro => ({
      id: `r-${r.id}`, atributos: { "data-recorrente": r.id }, aoAbrir: podeCriar ? () => recorrente.editar(r) : undefined,
      titulos: { numero: r.nome, fornecedor: r.fornecedor?.nome },
      celulas: {
        sel: podeCriar ? <CheckboxSelecao id={`r-${r.id}`} rotulo={r.nome} /> : null,
        numero: <span className="text-ink font-medium">{r.nome}</span>,
        data: <span className={PLANILHA.apagado}>{textoFrequencia(r.frequencia, r.intervalo)}</span>,
        previsao: <span className={cn(PLANILHA.data, r.ativo && r.proximaEm <= hoje ? "text-atencao-texto" : PLANILHA.apagado)}>{r.ativo && !encerrada(r) ? formatarData(r.proximaEm) : "—"}</span>,
        nf: <span className={PLANILHA.apagado}>—</span>,
        fornecedor: <span className="text-ink-muted">{r.fornecedor?.nome ?? "—"}</span>,
        tipo: <span className="text-ink-muted">Produto</span>,
        valor: <span className={cn(PLANILHA.numero, "font-semibold text-ink")}>{valorRegra(r) ? semMoeda(valorRegra(r)) : "—"}</span>,
        movimento: <PilulaRecorrente r={r} />,
        itens: <span className="text-ink-muted">{r.itens.map((i) => i.descricao).join(", ")}</span>,
        acoes: podeCriar ? <AcoesComBotao>{recorrente.acoes(r)}</AcoesComBotao> : null,
      },
    })),
    ...linhas.map((l): LinhaPro => ({
      id: l.id, atributos: { "data-linha": l.id }, href: hrefDa(l), titulos: { fornecedor: l.fornecedor?.nome, itens: l.itens, nf: l.notas.map(etiquetaNota).join(", ") },
      celulas: {
        sel: l.podeExcluir ? <CheckboxSelecao id={l.id} rotulo={l.avulsa ? etiquetaNota(l.notas[0]) : l.numero} /> : null,
        numero: l.avulsa ? <span className={PLANILHA.apagado}>—</span> : <Link prefetch={false} href={hrefDa(l)} className={cn(PLANILHA.codigo, "text-primary-600 hover:underline")}>{l.numero}</Link>,
        data: <span className={cn(PLANILHA.data, PLANILHA.apagado)}>{formatarData(l.data)}</span>,
        previsao: <span className={cn(PLANILHA.data, PLANILHA.apagado)}>{l.previsao ? formatarData(l.previsao) : "—"}</span>,
        nf: l.notas.length ? <span className="tabular-nums text-ink-muted" data-notas>{l.avulsa ? <Link prefetch={false} href={hrefDa(l)} className="text-primary-600 hover:underline">{etiquetaNota(l.notas[0])}</Link> : l.notas.map(etiquetaNota).join(", ")}</span> : <span className={PLANILHA.apagado}>—</span>,
        fornecedor: <span className="text-ink-muted">{l.fornecedor?.nome ?? "—"}</span>,
        tipo: <span className="text-ink-muted">{l.tipoCompra === "SERVICO" ? "Serviço" : "Produto"}</span>,
        valor: <span className={cn(PLANILHA.numero, "font-semibold text-ink")} data-valor>{l.valor == null ? "—" : semMoeda(l.valor)}</span>,
        movimento: <PilulaMovimento l={l} />,
        itens: <span className="text-ink-muted">{l.itens}</span>,
        origem: <OrigemPedido pedido={l} />,
        comprador: <span className="text-ink-muted">{l.comprador ?? "—"}</span>,
        status: <StatusPedidoBadge status={l.status} desde={l.statusEm} />,
        enviar: enviar(l),
        acoes: temAcoes(l) ? <AcoesComBotao>{acoes(l)}</AcoesComBotao> : null,
      },
    })),
  ];
  const verTodo = periodo.tipo !== "todos" && <button type="button" onClick={() => navegar(urlDoAtalho("todos"))} className="text-sm text-primary-600 hover:underline" data-ver-todo-periodo>Ver todo o período</button>;
  const vazia = temFiltro(Object.fromEntries(sp.entries()), ["tipo"])
    ? <SemResultado filtros={["tipo"]} busca={sp.get("q")} acao={verTodo} />
    : periodo.tipo !== "todos"
      ? <SemResultado frase={`Nenhuma compra em ${periodo.rotulo.toLowerCase()}.`} acao={verTodo} />
      : <PrimeiraVez frase="Nenhuma compra cadastrada." acao={podeCriar && <AcaoVazio rotulo="Nova compra" href={`${NOVO}COMPRA`} />} />;

  return (
    <div className="space-y-3" data-lista-compras>
      <Topo total={total} podeCriar={podeCriar} podeImportar={props.podeImportar} verRecebidas={props.verRecebidas} />
      <PainelDaLista>
      <Filtros periodo={periodo} compradores={props.compradores} />
      <FaixaQuantidade rotuloAcessivel="Compras por tipo de movimento" ativa={faixa}
        onEscolher={(id) => navegar({ mov: id === "TODOS" || id === faixa ? null : id.toLowerCase() })}
        partes={FAIXAS_COMPRA.map((f) => ({ id: f, rotulo: LABEL_FAIXA[f], cor: COR_FAIXA[f], q: faixas[f] }))} />
      {/* Sem overflow-hidden: o cabeçalho da tabela fica preso no alto ao rolar */}
      <div className="card">
        <ConteudoUrl>
          <TabelaPro
            tela="compras" colunasNoCabecalho cabecalhoPreso quebra="md" atributos={{ "data-tabela-pedidos": true }} vazia={vazia} barra={comSelecao ? barra() : null}
            colunas={[
              ...(comSelecao ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxSelecaoPagina />, classe: "pl-3" }] : []),
              { id: "numero", titulo: "Nº do pedido", largura: 160, obrigatoria: true, classe: "truncate" },
              { id: "data", titulo: "Compra", largura: 100, dica: "A data da compra. No pedido antigo, o dia em que foi criado." },
              { id: "previsao", titulo: "Previsão", largura: 100 },
              { id: "nf", titulo: "Nº da NF", largura: 180, classe: "truncate" },
              { id: "fornecedor", titulo: "Fornecedor", minimo: 170, obrigatoria: true, classe: "truncate" },
              { id: "tipo", titulo: "Tipo", largura: 90 },
              { id: "valor", titulo: "Valor (R$)", largura: 120, alinhar: "direita", obrigatoria: true },
              { id: "movimento", titulo: "Tipo de movimento", largura: 180, obrigatoria: true },
              { id: "itens", titulo: "Itens", largura: 240, oculta: true, classe: "truncate" },
              { id: "origem", titulo: "Origem", largura: 160, oculta: true },
              { id: "comprador", titulo: "Comprador", largura: 150, oculta: true, classe: "truncate" },
              { id: "status", titulo: "Situação", largura: 190, oculta: true },
              { id: "enviar", titulo: "Enviar", fixa: true, largura: 44, semTitulo: true, alinhar: "centro", classe: "py-0.5" },
              { id: "acoes", titulo: "Ações", fixa: true, largura: 96, semTitulo: true, alinhar: "direita", classe: "py-0.5" },
            ]}
            linhas={linhasTabela}
          />
          {lote.n > 0 && <div className="md:hidden px-3 py-2 border-b border-surface-border">{barra(true)}</div>}
          <ul className="md:hidden divide-y divide-surface-border" data-cartoes>
            {linhasTabela.length === 0 && <li>{vazia}</li>}
            {regras.map((r) => (
              <li key={r.id} className="px-4 py-3 flex items-start gap-2" data-cartao-recorrente={r.id}>
                {comSelecao && <CheckboxSelecao id={`r-${r.id}`} rotulo={r.nome} className="mt-0.5" />}
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-sm font-semibold text-ink truncate">{r.nome}</p>
                  <PilulaRecorrente r={r} />
                  <p className="text-xs text-ink-muted">{textoFrequencia(r.frequencia, r.intervalo)}{r.ativo && !encerrada(r) && <> · próximo {formatarData(r.proximaEm)}</>}{r.fornecedor && <> · {r.fornecedor.nome}</>}</p>
                </div>
                {valorRegra(r) > 0 && <span className="text-sm font-semibold tabular-nums">{formatarMoeda(valorRegra(r))}</span>}
                {podeCriar && recorrente.acoes(r)}
              </li>
            ))}
            {linhas.map((l) => (
              <li key={l.id} className="px-4 py-3 flex items-start gap-2" data-cartao={l.id}>
                {comSelecao && l.podeExcluir && <CheckboxSelecao id={l.id} rotulo={l.avulsa ? etiquetaNota(l.notas[0]) : l.numero} className="mt-0.5" />}
                <Link prefetch={false} href={hrefDa(l)} className="min-w-0 flex-1 space-y-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={cn(PLANILHA.codigo, "text-primary-600")}>{l.avulsa ? etiquetaNota(l.notas[0]) : l.numero}</span>
                    <span className="text-sm font-semibold text-ink tabular-nums">{l.valor == null ? "—" : formatarMoeda(l.valor)}</span>
                  </span>
                  <span className="block text-sm text-ink truncate">{l.fornecedor?.nome ?? "Sem fornecedor"}</span>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
                    <PilulaMovimento l={l} /><span className="tabular-nums">{formatarData(l.data)}</span>{!l.avulsa && l.notas.length > 0 && <span>{l.notas.map(etiquetaNota).join(", ")}</span>}
                  </span>
                </Link>
                {temAcoes(l) && acoes(l)}
              </li>
            ))}
          </ul>
        </ConteudoUrl>
        <div className="px-4 py-3 border-t border-surface-border bg-surface-alt/40">
          <PaginacaoUrl total={total} pagina={pagina} porPagina={porPagina} rotulo="compras" />
        </div>
      </div>
      </PainelDaLista>
      {recorrente.janela}
    </div>
  );
}
