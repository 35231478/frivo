import { somaDasNegociacoes } from "@/lib/orcamentos/valor-da-negociacao-server";
import { ignorarAcento } from "@/lib/busca-sem-acento";
import { valorDaNegociacao } from "@/lib/orcamentos/valor-da-negociacao";
import { SelecaoMassaProvider, CheckboxLinha, CheckboxPagina } from "@/components/acoes-massa/selecao";
import { comEscopo, filtroOrcamentos, filtroOrdens } from "@/lib/escopo/proprios";
import { FILTRO_VISTORIAS, contarVistoriasSemOrcamento, vistoriasSemOrcamento } from "@/lib/orcamentos/vistorias-lista-server";
import { VistoriasSemOrcamento } from "@/components/orcamento/vistorias-sem-orcamento";
import { BarraAcoesMassa } from "@/components/acoes-massa/barra";
import { temAcaoMassa } from "@/lib/acoes-massa/acoes";
import type { Metadata } from "next";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { prisma } from "@/lib/prisma";
import { logosDaLista } from "@/lib/clientes/logo-da-lista-server";
import { CARDS_PERIODO_ORCAMENTOS, condCardPeriodoOrcamentos, condNegociacao, condPeriodoOrcamentos, whereListaOrcamentos } from "@/lib/listas/filtros";
import { lerPeriodo, periodoTela } from "@/lib/periodo";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { AtalhosOrcamentos, QuadrosOrcamentos, VerTodoPeriodo, type ResumoOrcamentos } from "@/components/orcamento/orcamentos-periodo";
import { PainelTotaisOrcamentos } from "@/components/orcamento/painel-totais-orcamentos";
import { cn, formatarData, formatarMoeda, LABELS_TIPO_ORCAMENTO, CLASSE_TIPO_ORCAMENTO } from "@/lib/utils";
import { tiposDaListaOrcamentos } from "@/lib/orcamentos/tipos-lista-server";
import { FILTRO_VENCENDO, PRAZOS_SEM_RESPOSTA, dataDaEtapa, etapaCiclo, whereSemResposta } from "@/lib/orcamentos/ciclo";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { diasOrcamentoVencendo } from "@/lib/orcamentos/ciclo-server";
import { pode } from "@/lib/permissoes";
import { AvatarCliente } from "@/components/ui/avatar-cliente";
import { notasDosOrcamentos, type NotaDaLinha } from "@/lib/orcamentos/notas-lista-server";
import { temModulo } from "@/lib/modulos/servidor";
import { PilulaEtapa } from "@/components/orcamento/ciclo-orcamento";
import Link from "next/link";
import { TopoListaOrcamentos } from "@/components/orcamento/topo-lista-orcamentos";
import { LugarBarraCartoes } from "@/components/listagem/barra-cartoes";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { Dica } from "@/components/ui/dica";
import { quemDecideDesconto } from "@/lib/orcamentos/aprovacao-desconto-server";
import { motivoNaoDecide, situacaoDoDesconto, travaDoDesconto } from "@/lib/orcamentos/aprovacao-desconto";
import { SeloDesconto } from "@/components/orcamento/decidir-desconto";
import { chaveCatalogo, MOEDAS, OPCOES_DESCONTO, OPCOES_SITUACOES } from "@/lib/orcamentos/filtros-chips";
import type { Prisma } from "@prisma/client";
import { janela, lerOrdem, lerPaginacao, ordemPrisma, paginaValida, TAMANHO_OPERACIONAL } from "@/lib/listagem";
import { ORDEM_ORCAMENTOS, ORDEM_PADRAO_ORCAMENTOS, ORDEM_RETORNOS } from "@/lib/listas/ordenacao";
import { ConteudoUrl, ListaUrl, PaginacaoUrl, TabelaProUrl } from "@/components/listagem/lista-url";
import { pedidoDosOrcamentos, resumoOrcamentosAguardando, usaPedidoCliente } from "@/lib/pedido-cliente/server";
import { EtiquetaPedido } from "@/components/pedido-cliente/etiqueta-pedido";
import { DataDoRetorno } from "@/components/orcamento/retorno-orcamento";
import { FILTRO_RETORNO, whereRetornos } from "@/lib/orcamentos/retorno";
import { AcoesDaNegociacao } from "@/components/orcamento/linha-da-lista";
import { AcaoMassaPedido } from "@/components/pedido-cliente/acao-massa-pedido";
import { AcaoMassaImprimir } from "@/components/orcamento/acao-massa-imprimir";
import { opcoesDeClientes } from "@/lib/clientes/opcoes";
import { opcoesDosClientesEscolhidos } from "@/lib/clientes/opcoes-server";
import { condListaAFaturar } from "@/lib/financeiro/a-faturar";
import { temFiltro } from "@/lib/listagem/tem-filtro";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

export const metadata: Metadata = { title: "Orçamentos" };

const AJUDA = "Cancelar não exclui nada, e o orçamento pode ser reaberto. Aprovado vira OS ou contrato em Gerar OS ou Gerar contrato.";

/** O que a linha é, embaixo do nome do cliente (como no Conta Azul) */
const EtiquetaNegociacao = ({ venda }: { venda: boolean }) => (
  <span className={cn("shrink-0 rounded-full px-2 text-[11px] font-medium leading-4", venda ? "bg-primary-50 text-primary-700" : "bg-surface-alt text-ink-muted")} data-etiqueta-negociacao={venda ? "venda" : "orcamento"}>
    {venda ? "Venda" : "Orçamento"}
  </span>
);

/** As notas autorizadas ou, com produtos e sem NF-e, o atalho para emitir. As duas abrem a aba Cobrança */
function NotaDaLinhaOrcamento({ orcamentoId, notas, podeEmitir }: { orcamentoId: string; notas: NotaDaLinha[]; podeEmitir: boolean }) {
  const emitir = podeEmitir && !notas.some((n) => n.rotulo.startsWith("NF-e"));
  if (!notas.length && !emitir) return <span className="text-ink-muted">—</span>;
  return (
    <Link prefetch={false} href={`/orcamentos/${orcamentoId}?aba=cobranca`} className="text-primary-600 hover:underline" data-nota-orcamento
      title={notas.map((n) => `${n.rotulo}${n.teste ? " (homologação, sem valor fiscal)" : ""}`).join(", ") || undefined}>
      {notas.length ? <>{notas[0].rotulo}{notas.length > 1 && ` +${notas.length - 1}`}{notas[0].teste && <span className="text-ink-muted"> teste</span>}</> : "Emitir NF-e"}
    </Link>
  );
}

export default async function OrcamentosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { busca = "" } = sp;
  const session = await exigirModuloNaPagina("orcamentos"); // Loja de Módulos: desligado, redireciona e explica
  const empresaId = session.user.empresaId;
  const massa = temAcaoMassa(session.user.permissoes, session.user.role, "orcamentos");
  // "Novo orçamento" só para quem pode criar — a mesma regra do POST /api/orcamentos
  const podeCriar = pode(session.user.permissoes, "orcamentos", "criar", session.user.role);
  // A venda já nasce aprovada: Nova venda pede também Orçamentos › Aprovar (a mesma regra do formulário e do menu Novo)
  const podeVender = podeCriar && pode(session.user.permissoes, "orcamentos", "aprovar", session.user.role);
  const { pagina: paginaPedida, porPagina } = lerPaginacao(sp, TAMANHO_OPERACIONAL);
  // Retornos de hoje e atrasados: o mais atrasado primeiro, com a data, a anotação e o WhatsApp na linha
  const vendoRetornos = sp.retorno === FILTRO_RETORNO;
  const orderBy = ordemPrisma(lerOrdem(sp, ORDEM_ORCAMENTOS), ORDEM_ORCAMENTOS, vendoRetornos ? ORDEM_RETORNOS : ORDEM_PADRAO_ORCAMENTOS) as Prisma.OrcamentoOrderByWithRelationInput[];

  const agora = new Date();
  // Período (padrão da casa) pela DATA do orçamento ou da venda: mês com ‹ ›, intervalo ou todo o período — na URL.
  // As datas antigas do painel (dataInicio/dataFim) viraram o período.
  const periodo = lerPeriodo(sp, agora, { permitirTodos: true });
  // "Vencendo" (painel de pendências): o prazo do aviso "vence em X dias" da empresa
  const diasVencendo = sp.validade === FILTRO_VENCENDO ? await diasOrcamentoVencendo(empresaId) : null;
  // COM-1: "Ver só os próprios" — a lista, a contagem e os cards do funil só com os orçamentos em que a pessoa é o vendedor
  const escopo = filtroOrcamentos(session.user);
  // ?faturar=1 (o "A faturar" do Painel financeiro): os orçamentos da mesma função do número (lib/financeiro/a-faturar)
  const aFaturar = await condListaAFaturar(empresaId, sp, agora);
  const lista = comEscopo(await ignorarAcento("Orcamento", empresaId, whereListaOrcamentos(empresaId, sp, periodo, agora, diasVencendo ?? undefined)), escopo);
  const where = aFaturar ? { AND: [lista, aFaturar] } : lista;
  // Quadros da lista: o período, o tipo de negociação e o tipo de item (busca e demais filtros mexem só na lista)
  const noPeriodo = condPeriodoOrcamentos(periodo);
  // A proposta de contrato soma pelo valor da cobrança (lib/orcamentos/valor-da-negociacao)
  const soma = async (c: string) => {
    const r = await somaDasNegociacoes(empresaId, { AND: [noPeriodo ?? {}, ...condNegociacao(sp), condCardPeriodoOrcamentos(c, agora) ?? {}, escopo] as object[] });
    return { v: r.valor, q: r.quantidade };
  };

  // R5: as vistorias sem orçamento viram um filtro à vista (só para quem vê OS; COM-1: no escopo das OS)
  const verVistorias = pode(session.user.permissoes, "ordens", "visualizar", session.user.role);
  const topo = { podeCriar, podeVender, ajuda: <Dica texto={AJUDA} rotulo="Orçamentos" lado="direita" /> };
  if (verVistorias && sp.vistorias === FILTRO_VISTORIAS) {
    const [quantas, v] = await Promise.all([
      contarVistoriasSemOrcamento(empresaId, filtroOrdens(session.user)),
      vistoriasSemOrcamento(empresaId, filtroOrdens(session.user), { busca, pagina: paginaPedida, porPagina }, agora, session.user),
    ]);
    return (
      <ListaUrl chave="orcamentos" paramBusca="busca" qAtual={busca} rota="/orcamentos">
        <div className="space-y-3">
          <TopoListaOrcamentos {...topo} total={v.total} tipos={[]} chips={[]} vistorias atalhos={<AtalhosOrcamentos vistorias={quantas} vendoVistorias />}>
          <div className="card overflow-hidden">
            <ConteudoUrl>
              <VistoriasSemOrcamento linhas={v.linhas} busca={busca} podeCriar={podeCriar} />
            </ConteudoUrl>
            {v.total > 0 && (
              <div className="px-4 py-3 border-t border-surface-border">
                <PaginacaoUrl total={v.total} pagina={v.pagina} porPagina={porPagina} rotulo="vistorias" estilo="field" padrao={TAMANHO_OPERACIONAL} />
              </div>
            )}
          </div>
          </TopoListaOrcamentos>
        </div>
      </ListaUrl>
    );
  }
  // Pedido do cliente (lib/pedido-cliente): a empresa usa? e o filtro rápido "Aguardando pedido" (uma leitura só)
  const usaPedidoP = usaPedidoCliente(empresaId);
  const [total, clientes, aggCards, usaPedido, resumoPedido, vistorias, autores, vendedores, marcadores, contratantes, tipos, servicosUsados, produtosUsados, descontos, comLimite, retornos, semResposta7, semResposta15] = await Promise.all([
    prisma.orcamento.count({ where }),
    opcoesDosClientesEscolhidos(empresaId, sp.clienteId),
    Promise.all(CARDS_PERIODO_ORCAMENTOS.map(soma)),
    usaPedidoP,
    usaPedidoP.then((u) => (u ? resumoOrcamentosAguardando(empresaId, where) : null)),
    verVistorias ? contarVistoriasSemOrcamento(empresaId, filtroOrdens(session.user)) : Promise.resolve(null),
    // Chip "Criado por": quem já criou orçamento na empresa (ativo ou não)
    prisma.usuario.findMany({ where: { empresaId, orcamentosCriados: { some: {} } }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    // Chip "Vendedor": quem já é o vendedor de algum orçamento
    prisma.orcamento.findMany({ where: { empresaId, vendedorId: { not: null } }, distinct: ["vendedorId"], select: { vendedor: { select: { id: true, nome: true } } } })
      .then((l) => l.flatMap((o) => o.vendedor ?? []).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))),
    // Parte 18e: chip "Marcadores" (a lista da empresa, a mesma da OS; o desativado ainda em uso continua) e
    // chip "Contratante" (só quem já é contratante de algum orçamento)
    prisma.osMarcador.findMany({ where: { empresaId, OR: [{ ativo: true }, { vinculosOrcamento: { some: {} } }, { vinculosCliente: { some: {} } }] }, select: { id: true, nome: true, _count: { select: { vinculosOrcamento: true } } }, orderBy: { nome: "asc" } }),
    prisma.cliente.findMany({ where: { empresaId, orcamentosContratados: { some: {} } }, select: { id: true, nome: true, nomeFantasia: true }, orderBy: { nome: "asc" } }),
    // CO-21: o filtro e a coluna Tipo só com alguma proposta de contrato na empresa
    tiposDaListaOrcamentos(empresaId),
    // Filtro Produto/Serviço: só os itens do catálogo que estão em algum orçamento
    prisma.servico.findMany({ where: { empresaId, orcamentoItens: { some: {} } }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    prisma.produto.findMany({ where: { empresaId, orcamentoItens: { some: {} } }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    // Desconto acima do limite à espera de aprovação, de qualquer período
    prisma.orcamento.count({ where: { AND: [{ empresaId, status: { not: "CANCELADO" }, descontoAprovacao: "AGUARDANDO" }, escopo] } }),
    prisma.perfilAcesso.count({ where: { empresaId, limiteDesconto: { not: null } } }),
    prisma.orcamento.count({ where: { empresaId, AND: [whereRetornos(agora), escopo] } }),
    // Sem resposta há 7 e 15 dias: de qualquer período, no escopo de quem vê
    ...PRAZOS_SEM_RESPOSTA.map((dias) => prisma.orcamento.count({ where: { empresaId, AND: [whereSemResposta(dias, agora), escopo] } })),
  ]);
  const resumo = Object.fromEntries(CARDS_PERIODO_ORCAMENTOS.map((k, i) => [k, aggCards[i]])) as ResumoOrcamentos;
  const pagina = paginaValida(paginaPedida, porPagina, total);
  const orcamentos = total ? await prisma.orcamento.findMany({
    where,
    include: {
      cliente: { select: { id: true, nome: true, nomeFantasia: true } },
      vendedor: { select: { nome: true } },
      // Colunas do Field (op04): Contratante, Marcadores e a OS, com o link
      contratante: { select: { nome: true, nomeFantasia: true } },
      marcadores: { select: { marcador: { select: { id: true, nome: true, cor: true } } }, orderBy: { criadoEm: "asc" } },
      osGerada: { select: { id: true, numero: true } },
      _count: { select: { produtos: true } },
      ordensServico: { select: { ordemServico: { select: { id: true, numero: true } } }, orderBy: { ordemServico: { criadoEm: "asc" } } },
    },
    orderBy,
    ...janela(pagina, porPagina),
  }) : [];
  const [pedidos, logos] = await Promise.all([
    pedidoDosOrcamentos(empresaId, orcamentos.map((o) => o.id)), logosDaLista(empresaId, orcamentos.map((o) => o.cliente.id), session.user),
  ]);
  // Nota fiscal (como no Conta Azul): para quem vê o Financeiro, com o módulo ligado; "Emitir NF-e" só para quem emite
  const u = session.user;
  const verNotas = pode(u.permissoes, "financeiro", "visualizar", u.role) && (await temModulo(empresaId, "financeiro"));
  const podeNfe = verNotas && pode(u.permissoes, "financeiro", "emitirNfe", u.role);
  const notas = verNotas ? await notasDosOrcamentos(empresaId, orcamentos.map((o) => o.id)) : null;
  // A barra da seleção, sempre à vista no computador (no celular ela só aparece com algo marcado)
  const extra = (celular?: boolean) => <><AcaoMassaImprimir celular={celular} />{usaPedido && <AcaoMassaPedido />}</>;
  const barraSelecao = massa ? <BarraAcoesMassa lugar="tabela" extra={extra()} /> : undefined;
  // Limite de desconto: quem está olhando decide? (a mesma regra da rota)
  const quemDecide = await quemDecideDesconto(u);
  const descontoDe = (o: (typeof orcamentos)[number]) => {
    const situacao = o.status === "CANCELADO" ? null : situacaoDoDesconto(o.descontoAprovacao);
    return situacao && { situacao, naoDecide: motivoNaoDecide({ situacao, pedidoPorId: o.descontoPedidoPorId }, quemDecide) };
  };
  const presoNoDesconto = (o: (typeof orcamentos)[number]) => (o.status === "RASCUNHO" && travaDoDesconto(o) ? situacaoDoDesconto(o.descontoAprovacao) : null);
  const algumPreso = orcamentos.some(presoNoDesconto);
  const situacaoDaLinha = (o: (typeof orcamentos)[number], compacta: boolean) => {
    const preso = presoNoDesconto(o);
    return preso ? <SeloDesconto situacao={preso} /> : <PilulaEtapa etapa={etapaCiclo(o, agora)} desde={dataDaEtapa(o, agora)} venda={!!o.dataVenda} compacta={compacta} />;
  };
  const linhaDaAcao = (o: (typeof orcamentos)[number]) => ({
    id: o.id, codigo: o.codigo, tokenPublico: o.tokenPublico, status: o.status, etapa: etapaCiclo(o, agora), venda: !!o.dataVenda, proposta: o.tipo !== "COMUM", desconto: descontoDe(o),
    retorno: o.status === "ENVIADO" ? { em: o.retornoEm?.toISOString() ?? null, nota: o.retornoNota } : null,
  });

  const novoNoVazio = sp.negociacao === "VENDA" && podeVender
    ? <AcaoVazio rotulo="Nova venda" href="/orcamentos/novo?venda=avulsa" />
    : <AcaoVazio rotulo="Novo orçamento" href="/orcamentos/novo" />;

  const atalhos = { resumoPedido, vistorias, retornos, descontos: descontos || sp.desconto === "AGUARDANDO" ? descontos : null, semResposta: { 7: semResposta7, 15: semResposta15 } };

  return (
    <SelecaoMassaProvider entidade="orcamentos" idsPagina={orcamentos.map((o) => o.id)} total={total}>
    <ListaUrl chave="orcamentos" paramBusca="busca" qAtual={busca} rota="/orcamentos">
    <div className="space-y-3">
      <TopoListaOrcamentos
        {...topo} total={total} diasVencendo={diasVencendo} periodo={periodoTela(periodo)}
        atalhos={<AtalhosOrcamentos {...atalhos} naBarra={massa} />}
        tipos={tipos}
        chips={[
          { param: "situacoes", rotulo: "Situações", opcoes: OPCOES_SITUACOES },
          // Só na empresa que usa o Limite de desconto do perfil
          ...(comLimite || descontos || sp.desconto ? [{ param: "desconto" as const, rotulo: "Desconto", opcoes: OPCOES_DESCONTO }] : []),
          { param: "moeda", rotulo: "Moeda", opcoes: [...MOEDAS] },
          { param: "clienteId", rotulo: "Cliente", opcoes: clientes, busca: true, clientes: true },
          { param: "marcadorId", rotulo: "Marcadores", opcoes: marcadores.map((m) => ({ value: m.id, label: m.nome })), busca: true, vazio: "Nenhum marcador. Cadastre em Configurações › Marcadores." },
          { param: "marcadorClienteId", rotulo: "Marcadores do cliente", opcoes: marcadores.map((m) => ({ value: m.id, label: m.nome })), busca: true, vazio: "Nenhum marcador. Cadastre em Configurações › Marcadores." },
          { param: "contratanteId", rotulo: "Contratante", opcoes: opcoesDeClientes(contratantes), busca: true, vazio: "Nenhum orçamento com contratante." },
          { param: "criadoPorId", rotulo: "Criado por", opcoes: autores.map((a) => ({ value: a.id, label: a.nome })), busca: true },
          { param: "vendedorId", rotulo: "Vendedor", opcoes: vendedores.map((v) => ({ value: v.id, label: v.nome })), busca: true, vazio: "Nenhum orçamento com vendedor." },
          { param: "catalogo", rotulo: "Produto/Serviço", busca: true, vazio: "Nenhum produto ou serviço em orçamento.", opcoes: [
            ...produtosUsados.map((p) => ({ value: chaveCatalogo("PRODUTO", p.id), label: p.nome })),
            ...servicosUsados.map((s) => ({ value: chaveCatalogo("SERVICO", s.id), label: s.nome })),
          ] },
        ]}
      >
      <div className="card overflow-hidden">
        <ConteudoUrl>
        <QuadrosOrcamentos resumo={resumo} />
        {/* Celular: um cartão por orçamento */}
        <LugarBarraCartoes tela="orcamentos" className="md:hidden" />
        <ul className="md:hidden divide-y divide-surface-border" data-cartoes>
          {orcamentos.map((o) => (
            <li key={o.id} data-cartao={o.id} className="flex items-start gap-3 px-4 py-3">
              {massa && <span className="pt-0.5"><CheckboxLinha id={o.id} rotulo={o.codigo} /></span>}
              <Link prefetch={false} href={`/orcamentos/${o.id}`} className="min-w-0 flex-1">
                {/* O número e o cliente em cima, como em Contratos: a data e a validade cabem inteiras embaixo. Na lista de
                    orçamentos, só a venda diz o que é */}
                <p className="text-sm truncate" title={nomeExibido(o.cliente)}><span className="font-mono font-semibold text-primary-600">{o.codigo}</span> <span className="text-ink font-medium" data-cliente-orcamento>{nomeExibido(o.cliente)}</span></p>
                <p className="text-sm text-ink truncate" title={o.nome} data-nome-orcamento>{o.nome}</p>
                <p className="text-xs text-ink-muted truncate">{o.dataVenda && "Venda · "}{formatarData(o.dataOrcamento ?? o.criadoEm)}{o.validadeEm && ` · válido até ${formatarData(o.validadeEm)}`}</p>
                {vendoRetornos && o.retornoEm && (
                  <p className="text-xs text-ink-muted [overflow-wrap:anywhere]" data-retorno-do-cartao>Retorno: <DataDoRetorno em={o.retornoEm} />{o.retornoNota && `. ${o.retornoNota}`}</p>
                )}
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {situacaoDaLinha(o, false)}
                  <EtiquetaPedido situacao={pedidos.get(o.id)} alvo={{ orcamentoIds: [o.id] }} />
                  <span className="text-sm font-semibold text-ink ml-auto tabular-nums">{formatarMoeda(valorDaNegociacao(o))}</span>
                </div>
              </Link>
              <AcoesDaNegociacao linha={linhaDaAcao(o)} cartao retornos={vendoRetornos} />
            </li>
          ))}
        </ul>
        {/* Desktop: a tabela profissional (components/listagem/tabela-pro — colunas redimensionáveis, menu "Colunas", preferência por usuário) */}
        <div data-tabela-orcamentos>
          <TabelaProUrl
            tela="orcamentos" colunasNoCabecalho padrao="data" dirPadrao="desc" barra={barraSelecao} barraDireita={massa ? <AtalhosOrcamentos {...atalhos} lugar="barra" /> : undefined}
            colunas={[
              ...(massa ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxPagina />, classe: "pl-3" }] : []),
              { id: "data", titulo: "Data", largura: 88, ordenar: "data", obrigatoria: true },
              { id: "codigo", titulo: "Número", largura: 88, ordenar: "codigo", obrigatoria: true, classe: "truncate" },
              // Na ordem do Field. Contratante e Marcadores: abertas só na empresa que usa (as duas seguem em "Colunas")
              { id: "cliente", titulo: "Cliente", largura: 180, ordenar: "cliente", classe: "truncate" },
              { id: "contratante", titulo: "Contratante", largura: 108, oculta: contratantes.length === 0, classe: "truncate" },
              { id: "nome", titulo: "Nome", ordenar: "nome", obrigatoria: true, classe: "truncate" },
              { id: "marcadores", titulo: "Marcadores", largura: 100, saiSemEspaco: 2, oculta: !marcadores.some((m) => m._count.vinculosOrcamento > 0), classe: "truncate" },
              { id: "os", titulo: "OS", largura: 80, saiSemEspaco: 3, classe: "truncate" },
              ...(tipos.length ? [{ id: "tipo", titulo: "Tipo", largura: 128, oculta: true, classe: "truncate" }] : []),
              // COM-1: quem vendeu (escondida por padrão; liga em "Colunas")
              { id: "vendedor", titulo: "Vendedor", largura: 160, oculta: true, classe: "truncate" },
              { id: "valor", titulo: "Valor (R$)", alinhar: "direita", largura: 108, ordenar: "valor", obrigatoria: true },
              // Mais larga só quando algum da página tem a etiqueta do pedido ao lado da situação
              { id: "status", titulo: "Situação", largura: pedidos.size ? 196 : algumPreso ? 164 : 124, ordenar: "status" },
              ...(notas ? [{ id: "nota", titulo: "Nota fiscal", largura: 100, classe: "truncate" }] : []),
              { id: "validade", titulo: "Validade", largura: 90, saiSemEspaco: 1 },
              ...(vendoRetornos ? [{ id: "retorno", titulo: "Retorno", largura: 220, classe: "truncate" }] : []),
              { id: "criado", titulo: "Criado em", largura: 90, ordenar: "criado", oculta: true },
              { id: "acoes", titulo: "Ações", fixa: true, largura: vendoRetornos ? 156 : 124, alinhar: "direita", classe: "py-0.5" },
            ]}
            linhas={orcamentos.map((o) => {
              const cliente = nomeExibido(o.cliente);
              const contratante = o.contratante ? nomeExibido(o.contratante) : "";
              // A OS gerada pela aprovação primeiro; sem ela, as vinculadas
              const ordens = [...new Map([...(o.osGerada ? [o.osGerada] : []), ...o.ordensServico.map((v) => v.ordemServico)].map((os) => [os.id, os])).values()];
              return {
                id: o.id,
                atributos: { "data-linha-orcamento": o.id }, href: `/orcamentos/${o.id}`,
                titulos: { nome: o.nome, cliente, contratante, marcadores: o.marcadores.map((m) => m.marcador.nome).join(", "), os: ordens.map((os) => os.numero).join(", "), ...(o.retornoNota && { retorno: o.retornoNota }) },
                celulas: {
                  sel: massa ? <CheckboxLinha id={o.id} rotulo={o.codigo} /> : null,
                  data: <span className={cn(PLANILHA.data, "text-ink")} data-data-orcamento>{formatarData(o.dataOrcamento ?? o.criadoEm)}</span>,
                  codigo: <Link prefetch={false} href={`/orcamentos/${o.id}`} title={o.codigo} className={cn(PLANILHA.codigo, "text-primary-600 hover:underline")}>{o.codigo}</Link>,
                  // Uma linha só: o texto inteiro aparece no hover
                  nome: <span className={PLANILHA.nome} data-nome-orcamento>{o.nome}</span>,
                  cliente: (
                    <span className="flex min-w-0 items-center gap-2 text-ink" data-cliente-orcamento>
                      <AvatarCliente nome={cliente} logoUrl={logos.get(o.cliente.id)} size={20} />
                      <span className="flex min-w-0 flex-col items-start gap-0.5 leading-tight">
                        <span className="max-w-full truncate">{cliente}</span>
                        <EtiquetaNegociacao venda={!!o.dataVenda} />
                      </span>
                    </span>
                  ),
                  contratante: <span className="text-ink">{contratante || "—"}</span>,
                  marcadores: o.marcadores.length ? (
                    <span className="inline-flex items-center gap-1" data-marcadores-linha>
                      {o.marcadores.map(({ marcador: m }) => (
                        <span key={m.id} className="inline-flex items-center gap-1 rounded-full bg-surface-alt px-2 py-0.5 text-xs text-ink">
                          <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: m.cor }} aria-hidden />{m.nome}
                        </span>
                      ))}
                    </span>
                  ) : <span className="text-ink-muted">—</span>,
                  tipo: <span className={CLASSE_TIPO_ORCAMENTO[o.tipo]}>{LABELS_TIPO_ORCAMENTO[o.tipo]}</span>,
                  vendedor: <span className="text-ink" data-vendedor-orcamento>{o.vendedor?.nome ?? "—"}</span>,
                  status: <span className="inline-flex flex-wrap items-center gap-1">{situacaoDaLinha(o, true)}<EtiquetaPedido situacao={pedidos.get(o.id)} alvo={{ orcamentoIds: [o.id] }} /></span>,
                  valor: <span className={cn(PLANILHA.numero, "font-semibold text-ink")} data-valor>{valorSemMoeda(valorDaNegociacao(o))}</span>,
                  nota: <NotaDaLinhaOrcamento orcamentoId={o.id} notas={notas?.get(o.id) ?? []} podeEmitir={podeNfe && o._count.produtos > 0 && (o.status === "APROVADO" || o.status === "CONVERTIDA")} />,
                  validade: <span className={cn(PLANILHA.data, PLANILHA.apagado)} data-validade>{o.validadeEm ? formatarData(o.validadeEm) : "—"}</span>,
                  ...(vendoRetornos && { retorno: o.retornoEm ? <span data-retorno-da-tabela><DataDoRetorno em={o.retornoEm} />{o.retornoNota && <span className="text-ink-muted">. {o.retornoNota}</span>}</span> : null }),
                  os: ordens.length ? (
                    <span data-os-da-linha>
                      <Link prefetch={false} href={`/ordens/${ordens[0].id}`} className={cn(PLANILHA.codigo, "text-primary-600 hover:underline")}>{ordens[0].numero}</Link>
                      {ordens.length > 1 && <span className="text-ink-muted"> +{ordens.length - 1}</span>}
                    </span>
                  ) : <span className="text-ink-muted">—</span>,
                  criado: <span className={cn(PLANILHA.data, PLANILHA.apagado)}>{formatarData(o.criadoEm)}</span>,
                  // Como no Conta Azul: o aviãozinho e o botão Ações
                  acoes: <AcoesDaNegociacao linha={linhaDaAcao(o)} retornos={vendoRetornos} />,
                },
              };
            })}
          />
        </div>
        {/* Sem nenhum, o cabeçalho da tabela continua à vista, como no Conta Azul */}
        {orcamentos.length === 0 && (temFiltro(sp, ["tipo"])
          ? <SemResultado filtros={["tipo"]} busca={busca} acao={periodo.tipo !== "todos" && <VerTodoPeriodo />} />
          : periodo.tipo !== "todos"
            ? <SemResultado frase={`Nenhum orçamento em ${periodo.tipo === "mes" ? periodo.rotulo.toLowerCase() : "o período"}.`} acao={<><VerTodoPeriodo />{podeCriar && novoNoVazio}</>} />
            : <PrimeiraVez frase="Nenhum orçamento cadastrado." acao={podeCriar && novoNoVazio} />)}
        </ConteudoUrl>
        {orcamentos.length > 0 && (
          <PainelTotaisOrcamentos periodo={periodoTela(periodo)} resumo={resumo}
            itens={orcamentos.map((o) => ({ id: o.id, status: o.status, validadeEm: o.validadeEm ? new Date(o.validadeEm).toISOString() : null, totalGeral: valorDaNegociacao(o) }))} />
        )}
        {total > 0 && (
          <div className="px-4 py-3 border-t border-surface-border">
            <PaginacaoUrl total={total} pagina={pagina} porPagina={porPagina} rotulo="orçamentos" estilo="field" padrao={TAMANHO_OPERACIONAL} />
          </div>
        )}
      </div>
      </TopoListaOrcamentos>
    </div>
    </ListaUrl>
    <BarraAcoesMassa lugar="celular" extra={extra(true)} />
    </SelecaoMassaProvider>
  );
}
