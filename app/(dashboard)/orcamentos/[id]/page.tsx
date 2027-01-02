import { semCobranca, semOs } from "@/lib/orcamentos/aba-vazia";
import { rotuloDaNegociacao, valorDaNegociacao } from "@/lib/orcamentos/valor-da-negociacao";
import { statusReabreAoSalvar } from "@/lib/orcamentos/reabrir";
import { temModulo } from "@/lib/modulos/servidor";
import { NomeNaTrilha } from "@/components/layout/nome-na-trilha";
import { rotuloEquipamentoCoberto } from "@/lib/equipamento-descricao";
import { noEscopo } from "@/lib/escopo/proprios-server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { lerPorPartes } from "@/lib/ler-por-partes";
import { ItensOrcamento } from "@/components/orcamento/itens-orcamento";
import { INCLUDE_DOCUMENTO_ORCAMENTO, SELECT_RELATORIO_CLIENTE_OS } from "@/lib/orcamentos/documento-server";
import { PropostaDocumento } from "@/components/orcamento/proposta-documento";
import { AcoesEnvio } from "@/components/orcamento/acoes-envio";
import { AvisoDepoisDeSalvar } from "@/components/orcamento/aviso-depois-de-salvar";
import { ModeloDocumentoCampo } from "@/components/orcamento/modelo-documento";
import { Dica } from "@/components/ui/dica";
import { ROTULO_MODELO, motivoOpcoesTravadas } from "@/lib/orcamentos/documento-opcoes";
import { ConverterContrato } from "@/components/orcamento/converter-contrato";
import { GerarContrato } from "@/components/orcamento/gerar-contrato";
import { PlanosDaProposta } from "@/components/pmoc/planos-da-proposta";
import { locaisDoContrato } from "@/lib/pmoc-do-contrato-server";
import { GerarObra } from "@/components/orcamento/gerar-obra";
import { obraDoOrcamentoNaTela } from "@/lib/projetos/obra-do-orcamento-server";
import { obrasQueCobram } from "@/lib/projetos/obra-que-cobra-server";
import { ComprasSecao } from "@/components/compras/compras-secao";
import { AnexosProposta } from "@/components/orcamento/anexos-proposta";
import { VersoesDoOrcamento } from "@/components/orcamento/versoes-do-orcamento";
import { CicloOrcamento } from "@/components/orcamento/ciclo-orcamento";
import { GerarOs, type OsDoOrcamento } from "@/components/orcamento/gerar-os";
import { BotaoFaturar } from "@/components/faturamento/botao-faturar";
import { faturamentoDoOrcamento } from "@/lib/faturamento/faturar-server";
import { faturaDoOrcamento } from "@/lib/faturamento/fatura";
import { ContasReceberVinculadas } from "@/components/financeiro/contas-receber-vinculadas";
import { contasVinculadas } from "@/lib/financeiro/conta-receber-server";
import { NotasFiscais } from "@/components/fiscal/nfse-notas";
import { motivoNaoEmitirNota } from "@/lib/faturamento/fatura";
import { DadosDaVendaAberta } from "@/components/orcamento/dados-da-venda";
import { planoQueOClienteLe } from "@/lib/orcamentos/venda";
import { textoDaEntrada } from "@/lib/orcamentos/entrada";
import { dataDaEtapa, etapaCiclo } from "@/lib/orcamentos/ciclo";
import { marcarRespostaVista } from "@/lib/orcamentos/ciclo-server";
import { pode } from "@/lib/permissoes";
import { VendedorDoOrcamento } from "@/components/orcamento/vendedor-orcamento";
import { ContratanteOrcamento, MarcadoresOrcamento } from "@/components/orcamento/marcadores-contratante";
import { PainelOrcamento } from "@/components/orcamento/painel-orcamento";
import { rotuloCondicaoPagamento, rotuloTipoDeVenda } from "@/lib/orcamentos/condicao-pagamento";
import { PilulaEtapa } from "@/components/orcamento/ciclo-orcamento";
import { CartaoRetorno } from "@/components/orcamento/retorno-orcamento";
import { AvisoAjustePedido } from "@/components/orcamento/aviso-ajuste-pedido";
import { AvisoRecusado } from "@/components/orcamento/aviso-recusado";
import { ajusteEmAberto } from "@/lib/orcamentos/ajuste";
import { MOTIVO_REABRA, lerAbaOrcamento, respostaPorFora, travadoPorVencer } from "@/lib/orcamentos/painel";
import { RegistrarAprovacao } from "@/components/orcamento/aprovacao-equipe";
import { LABELS_STATUS_OS, formatarData, formatarMoeda } from "@/lib/utils";
import { pedidoDosOrcamentos } from "@/lib/pedido-cliente/server";
import { EtiquetaPedido } from "@/components/pedido-cliente/etiqueta-pedido";
import { ClipboardList, ExternalLink, CheckCircle2, FileSignature, Pencil } from "lucide-react";
import { ElaborarComIA } from "@/components/orcamento/elaborar-com-ia";
import { MODULO_IA } from "@/lib/ia/ferramentas";
import { MSG_CANCELADO } from "@/lib/ia/orcamento/rota";
import { MSG_SO_RASCUNHO } from "@/lib/ia/orcamento/itens";
import { FaixaDesconto, SeloDesconto } from "@/components/orcamento/decidir-desconto";
import { motivoNaoDecide, situacaoDoDesconto, travaDoDesconto } from "@/lib/orcamentos/aprovacao-desconto";
import { podeAprovarDesconto, quemDecideDesconto } from "@/lib/orcamentos/aprovacao-desconto-server";
import { NfeDaOrigem } from "@/components/fiscal/emitir-nfe";
import { PrimeiraVez } from "@/components/ui/sem-dado";

export const metadata: Metadata = { title: "Orçamento" };

export default async function OrcamentoDetalhePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | undefined>>;
}) {
  const { id } = await params;
  const sp = (await searchParams) ?? {};
  const session = await exigirModuloNaPagina("orcamentos"); // Loja de Módulos: desligado, redireciona e explica
  // COM-1: "Ver só os próprios" — o registro de outro vendedor não existe para esta pessoa
  if (!(await noEscopo(session.user, "orcamento", id))) notFound();
  const empresaId = session.user.empresaId;

  // As relações do orçamento saem juntas, em leituras menores (lib/ler-por-partes): em fila eram mais de 25 idas ao banco
  const [orcamento, empresa] = await Promise.all([
    lerPorPartes({
      where: { id, empresaId },
      include: {
        ...INCLUDE_DOCUMENTO_ORCAMENTO,
        criadoPor: { select: { id: true, nome: true } },
        vendedor: { select: { id: true, nome: true } },
        descontoPedidoPor: { select: { nome: true } }, descontoDecididoPor: { select: { nome: true } },
        // Parte 18e: marcadores e contratante (as "Etiquetas" e o "Contratante" do Field)
        marcadores: { select: { marcador: { select: { id: true, nome: true, cor: true } } }, orderBy: { criadoEm: "asc" } },
        contratante: { select: { id: true, nome: true, nomeFantasia: true, tipoPessoa: true } },
        contratoGerado: { select: { id: true, numero: true } },
        osGerada: { select: { id: true, numero: true, status: true } },
        // R5: a OS de onde o orçamento nasceu (a vistoria)
        osOrigem: { select: { id: true, numero: true, status: true } },
        ordensServico: {
          include: {
            ordemServico: { select: { id: true, numero: true, status: true, descricao: true, criadoEm: true, empresaId: true, relatorios: SELECT_RELATORIO_CLIENTE_OS,
              // Sem visita marcada: o orçamento aprovado oferece agendar
              _count: { select: { atividades: { where: { OR: [{ dataAgendada: { not: null } }, { iniciadaEm: { not: null } }] } } } } } },
          },
        },
      },
    } satisfies Prisma.OrcamentoFindFirstArgs, (a) => prisma.orcamento.findFirst(a)),
    prisma.empresa.findUnique({ where: { id: empresaId } }),
  ]);

  if (!orcamento || !empresa) notFound();

  // auditoria 05/12, O3: editar (e o "Editar" das ações) só com "Orçamentos › Editar", a mesma exigência da API
  const podeEditar = orcamento.status === "RASCUNHO" && pode(session.user.permissoes, "orcamentos", "editar", session.user.role);
  // Já enviado ou recusado: o Editar abre o formulário e o Salvar devolve a Rascunho (os itens da tela seguem travados)
  const podeEditarReabrindo = statusReabreAoSalvar(orcamento.status) && pode(session.user.permissoes, "orcamentos", "editar", session.user.role);
  // A venda aprovada se edita sem nota nem recebimento (a tela de edição confere e diz o motivo quando não dá)
  const podeEditarVenda = orcamento.status === "APROVADO" && !!orcamento.dataVenda
    && pode(session.user.permissoes, "orcamentos", "editar", session.user.role) && pode(session.user.permissoes, "orcamentos", "aprovar", session.user.role);
  const u = session.user;
  const veFinanceiro = pode(u.permissoes, "financeiro", "visualizar", u.role);
  // A OS do orçamento: a que ele gerou ou, se não gerou, a 1ª vinculada (o "Gerar OS" nunca cria outra)
  // A cancelada não conta: com o orçamento aprovado, "Gerar OS" volta e diz qual foi cancelada
  const primeiraVinculada = orcamento.ordensServico.filter((v) => orcamento.status !== "APROVADO" || v.ordemServico.status !== "CANCELADA").sort((a, b) => a.ordemServico.criadoEm.getTime() - b.ordemServico.criadoEm.getTime())[0]?.ordemServico;
  const osCancelada = orcamento.status === "APROVADO" && orcamento.osGerada?.status === "CANCELADA" ? orcamento.osGerada : null;
  const osDoOrcamento: OsDoOrcamento | null = orcamento.osGerada && !osCancelada
    ? { id: orcamento.osGerada.id, numero: orcamento.osGerada.numero, gerada: true }
    : primeiraVinculada ? { id: primeiraVinculada.id, numero: primeiraVinculada.numero, gerada: false } : null;
  const ehProposta = orcamento.tipo === "PROPOSTA_CONTRATO";
  // Faturar: quem fatura medições; já faturado (direto ou pela OS gerada) → mostra a fatura
  // Faturar gera medição e conta: só com o módulo Financeiro ligado (desligado, o histórico de faturas continua)
  const comFinanceiro = await temModulo(empresaId, "financeiro");
  const podeFaturar = pode(u.permissoes, "financeiro", "medicoes", u.role) && comFinanceiro;
  const podeNfe = (orcamento.status === "APROVADO" || orcamento.status === "CONVERTIDA") && orcamento.produtos.length > 0
    && pode(u.permissoes, "financeiro", "emitirNfe", u.role) && (await temModulo(empresaId, "financeiro"));
  const podeTrocarVendedor = pode(u.permissoes, "orcamentos", "trocarVendedor", u.role);
  // OR-07: Gerar contrato no orçamento comum aprovado, sem contrato, com Contratos › Criar e o módulo ligado
  const podeGerarContrato = orcamento.tipo === "COMUM" && orcamento.status === "APROVADO" && !orcamento.contratoGerado
    && pode(u.permissoes, "contratos", "criar", u.role) && (await temModulo(empresaId, "contratos"));
  // Parte 18e: marcadores e contratante (Orçamentos › Editar), a lista de marcadores ativos da empresa
  const podeEditarMarcas = pode(u.permissoes, "orcamentos", "editar", u.role);

  // Tudo o que depende só do orçamento sai junto (docs/performance-abertura-telas.md): eram 13 leituras, uma esperando a
  // outra. Cada uma continua com o mesmo filtro e a mesma condição
  const vePlanos = ehProposta && pode(u.permissoes, "pmoc", "visualizar", u.role) && (await temModulo(empresaId, "pmoc"));
  const cobrancaDaqui = orcamento.tipo === "COMUM" && (podeFaturar || veFinanceiro);
  const [
    , eventos, aprovadorPortal, contatos, enviosPorEmail, pedidos, contasReceber, naAprovacao, faturamento, obraDoOrcamento, obraQueCobra,
    locaisDoPlano, equipamentos, opcoesMarcadores, vendedorOpcoes, dadosDaVenda,
  ] = await Promise.all([
    // Abrir o orçamento respondido pelo cliente = resposta vista (sai do sino)
    marcarRespostaVista(orcamento, empresaId),
    prisma.orcamentoEvento.findMany({
      where: { orcamentoId: id, empresaId },
      orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
      select: { id: true, tipo: true, detalhe: true, ip: true, criadoEm: true, usuario: { select: { nome: true } } },
    }),
    // Acessos por local (#607, item f): o acesso do portal com que o cliente aprovou (vazio = aprovado sem login)
    orcamento.aprovadoPorContatoId
      ? prisma.contatoCliente.findFirst({ where: { id: orcamento.aprovadoPorContatoId, empresaId }, select: { nome: true } }) : null,
    // Cliente aprovou e Assinar agora: os contatos do cliente, com o principal primeiro, para quem aprova ou envia
    !(["aprovar", "editar"] as const).some((a) => pode(u.permissoes, "orcamentos", a, u.role)) ? [] : prisma.contatoCliente.findMany({
      where: { empresaId, clienteId: orcamento.contratante?.id ?? orcamento.clienteId, ativo: true }, select: { nome: true, principal: true },
      orderBy: [{ principal: "desc" }, { nome: "asc" }], take: 4,
    }),
    // QA-18: "Reenviar por e-mail" só depois de um envio por e-mail (copiar o link ou o WhatsApp não contam)
    prisma.orcamentoEvento.count({ where: { orcamentoId: id, empresaId, tipo: "ENVIADO_EMAIL" } }),
    pedidoDosOrcamentos(empresaId, [orcamento.id]),
    // Conta a receber do orçamento aprovado (o outro lado do vínculo): só para quem vê o financeiro
    veFinanceiro ? contasVinculadas(empresaId, { orcamentoId: orcamento.id }) : [],
    // O que a aprovação cria sozinha nesta empresa: os textos das abas OS e Cobrança vazias seguem a configuração
    prisma.configuracao.findUnique({ where: { empresaId }, select: { aprovacaoGeraOs: true, aprovacaoGeraCobranca: true } }),
    // P5: total, faturado, saldo e as faturas (parciais ou não) do orçamento — para quem fatura ou vê o financeiro
    cobrancaDaqui ? faturamentoDoOrcamento(orcamento.id, empresaId) : null,
    obraDoOrcamentoNaTela(empresaId, orcamento, u),
    // O orçamento que virou obra é cobrado por ela: o Faturar daqui cobraria de novo
    cobrancaDaqui ? obrasQueCobram(empresaId, [orcamento.id]).then((m) => m.get(orcamento.id) ?? null) : null,
    // A proposta convertida oferece os planos de manutenção do contrato (em rascunho, já preenchidos): quem vê PMOC, com o módulo
    vePlanos && orcamento.contratoGerado ? locaisDoContrato(empresaId, orcamento.contratoGerado.id) : null,
    ehProposta && orcamento.equipamentosCobertos.length
      ? prisma.equipamento.findMany({
          where: { id: { in: orcamento.equipamentosCobertos }, empresaId },
          select: { id: true, nome: true, tipo: true, marca: true, modelo: true, capacidade: true, numeroSerie: true, tipoEquipamento: { select: { nome: true } }, unidade: { select: { nome: true } } },
        }).then((l) => l.map((e) => ({ id: e.id, rotulo: rotuloEquipamentoCoberto(e) })))
      : [],
    podeEditarMarcas ? prisma.osMarcador.findMany({ where: { empresaId, ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true, cor: true } }) : [],
    podeTrocarVendedor ? prisma.usuario.findMany({ where: { empresaId, ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true } }) : [],
    DadosDaVendaAberta({ orcamento }),
  ]);
  const jaEnviadoPorEmail = enviosPorEmail > 0;
  const planoDaEntrada = planoQueOClienteLe(orcamento);
  const temFaturas = !!faturamento && (faturamento.faturas.length > 0 || !!faturamento.outra);
  const faturaExistente = faturamento?.outra ?? null;
  // NFS-e da venda na própria aba Cobrança: com uma fatura só (em partes, a nota sai de cada fatura)
  const faturaDaNota = orcamento.dataVenda && orcamento.servicos.length > 0 && faturamento?.faturas.length === 1
    && pode(u.permissoes, "financeiro", "fiscal", u.role) ? faturamento.faturas[0] : null;

  // FRIVO IA, Fase 3: "Elaborar com a IA" (módulo frivoIa; quem só vê o orçamento lê a conversa, não pergunta)
  const comIa = await temModulo(empresaId, MODULO_IA);

  const agora = new Date();
  const etapa = etapaCiclo(orcamento, agora);
  const vencido = travadoPorVencer(orcamento, agora);
  const aba = lerAbaOrcamento(sp.aba);
  const podeVerOs = pode(u.permissoes, "ordens", "visualizar", u.role);
  const clienteNome = orcamento.cliente.nomeFantasia || orcamento.cliente.nome;
  const totalItens = orcamento.servicos.length + orcamento.produtos.length;
  // Parte 18c: a aba Itens e a fatura contam também as despesas (a OS leva só serviços e produtos)
  const totalComDespesas = totalItens + orcamento.despesas.length;

  // PC2-13: o cliente pediu ajuste pelo link e o orçamento voltou para rascunho
  const ajuste = ajusteEmAberto(orcamento.status, eventos);

  // A mesma regra do "Cliente aprovou" (Mais ações), para a aba vazia ter o próximo passo
  const podeRegistrarAprovacao = respostaPorFora(etapa, { aprova: pode(u.permissoes, "orcamentos", "aprovar", u.role), edita: pode(u.permissoes, "orcamentos", "editar", u.role), travaDesconto: travaDoDesconto(orcamento) }).aprovou;

  // Pessoa física sem contato cadastrado: quem aprova é o próprio cliente
  const quemAprova = contatos.length || (orcamento.contratante ?? orcamento.cliente).tipoPessoa !== "FISICA" ? contatos : [{ nome: (orcamento.contratante ?? orcamento.cliente).nome, principal: true }];
  // Aprovado e a OS ainda sem visita: o próximo passo é agendar
  const osParaAgendar = orcamento.status === "APROVADO" && podeVerOs && pode(u.permissoes, "ordens", "editar", u.role)
    ? orcamento.ordensServico.find(({ ordemServico: o }) => ["ABERTA", "AGUARDANDO_ATENDIMENTO"].includes(o.status) && !o._count.atividades)?.ordemServico : null;
  const agendarOs = osParaAgendar ? { id: osParaAgendar.id } : null;

  // O desconto que passou do limite do perfil: a situação, quem decide e o que fica travado até lá
  const situacaoDesconto = orcamento.status === "CANCELADO" ? null : situacaoDoDesconto(orcamento.descontoAprovacao);
  const naoDecide = situacaoDesconto ? motivoNaoDecide({ situacao: situacaoDesconto, pedidoPorId: orcamento.descontoPedidoPorId }, await quemDecideDesconto(u)) : null;
  const travaDesconto = travaDoDesconto(orcamento);

  const geral = (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-6" data-aba-conteudo="geral">
      <div className="flex flex-col gap-6 min-w-0">
        {situacaoDesconto && (
          <FaixaDesconto situacao={situacaoDesconto} percentual={Number(orcamento.descontoPedidoPct ?? 0) || null} motivo={orcamento.descontoMotivo}
            {...(situacaoDesconto === "AGUARDANDO"
              ? { por: orcamento.descontoPedidoPor?.nome ?? null, em: orcamento.descontoPedidoEm, observacao: orcamento.descontoPedidoPorId === u.id && podeAprovarDesconto(u) ? naoDecide : null }
              : { por: orcamento.descontoDecididoPor?.nome ?? null, em: orcamento.descontoDecididoEm })} />
        )}
        {orcamento.status === "ENVIADO" && (
          <CartaoRetorno orcamentoId={orcamento.id} codigo={orcamento.codigo} podeEditar={pode(u.permissoes, "orcamentos", "editar", u.role)}
            retorno={{ em: orcamento.retornoEm?.toISOString() ?? null, nota: orcamento.retornoNota }} />
        )}
        {ajuste && <AvisoAjustePedido ajuste={ajuste} />}
        {etapa === "RECUSADO" && orcamento.recusaMotivo && <AvisoRecusado quem={orcamento.recusadoPor} motivo={orcamento.recusaMotivo} em={orcamento.recusadoEm} />}
        {/* Aprovado: o próximo passo (contrato e plano de manutenção) vem antes dos dados, sem rolar a tela para achar */}
        {ehProposta && orcamento.status === "APROVADO" && (
          <>
            {orcamento.assinadoEm && (
              <div className="bg-success-50 border-2 border-success-500 text-success-700 rounded-card px-5 py-3 flex items-center gap-2 text-sm font-semibold">
                <CheckCircle2 className="w-5 h-5 shrink-0" /> Aprovada pelo cliente em {formatarData(orcamento.assinadoEm, "dd/MM/yyyy 'às' HH:mm")}
              </div>
            )}
            {!orcamento.contratoGerado && <ConverterContrato orcamentoId={orcamento.id} />}
          </>
        )}
        {podeGerarContrato && (
          <div className="card-padded" data-secao-gerar-contrato>
            <GerarContrato orcamentoId={orcamento.id} />
          </div>
        )}
        {orcamento.contratoGerado && (
          <Link href={`/contratos/${orcamento.contratoGerado.id}`} data-contrato-do-orcamento={orcamento.contratoGerado.id}
            className="bg-primary-50 border-2 border-primary-300 text-primary-700 rounded-card px-5 py-3 flex items-center gap-2 text-sm font-semibold hover:bg-primary-100 transition-colors">
            <FileSignature className="w-5 h-5 shrink-0" /> {ehProposta ? "Convertida em contrato" : "Contrato gerado a partir deste orçamento:"} {orcamento.contratoGerado.numero}
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        )}
        {orcamento.contratoGerado && locaisDoPlano && locaisDoPlano.length > 0 && (
          <PlanosDaProposta contratoId={orcamento.contratoGerado.id} clienteId={orcamento.clienteId} locais={locaisDoPlano}
            podeCriar={pode(u.permissoes, "pmoc", "criar", u.role)} podeEditar={pode(u.permissoes, "pmoc", "editar", u.role)} />
        )}
        {/* No escritório o botão está no topo; no celular o topo só tem ícones, então o próximo passo fica aqui */}
        {podeRegistrarAprovacao && <div className="lg:hidden"><RegistrarAprovacao orcamentoId={orcamento.id} mostrar contatos={quemAprova} secundario={etapa === "RASCUNHO"} /></div>}
        <section className="card-padded" data-dados-orcamento>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h3 className="card-title">{orcamento.dataVenda ? "Identificação" : "Dados do orçamento"}</h3>
            {/* Um jeito só de editar, como no Conta Azul: o formulário inteiro */}
            {(podeEditar || podeEditarVenda || podeEditarReabrindo) && (
              <Link href={`/orcamentos/${orcamento.id}/editar`} className="btn-outline !px-3 !py-1.5" data-editar-dados><Pencil className="w-3.5 h-3.5" aria-hidden /> Editar</Link>
            )}
          </div>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 text-sm">
            <Campo rotulo="Número"><span className="font-mono">{orcamento.codigo}</span></Campo>
            <Campo rotulo="Nome">{orcamento.nome}</Campo>
            <Campo rotulo="Situação">{travaDesconto && situacaoDesconto && etapa === "RASCUNHO" ? <SeloDesconto situacao={situacaoDesconto} /> : <PilulaEtapa etapa={etapa} desde={dataDaEtapa(orcamento, agora)} venda={!!orcamento.dataVenda} />}</Campo>
            <Campo rotulo={rotuloDaNegociacao(orcamento)}><strong className="tabular-nums" data-total-detalhe>{formatarMoeda(valorDaNegociacao(orcamento))}</strong></Campo>
            {/* A venda não vence: sem validade, o campo não aparece */}
            {(orcamento.validadeEm || !orcamento.dataVenda) && <Campo rotulo="Validade">{orcamento.validadeEm ? formatarData(orcamento.validadeEm) : "Sem validade"}</Campo>}
            <Campo rotulo="Tipo de venda"><span data-tipo-venda-detalhe>{rotuloTipoDeVenda(orcamento.tipo, !!orcamento.dataVenda)}</span></Campo>
            <Campo rotulo="Condição de pagamento"><span data-condicao-pagamento-detalhe>{rotuloCondicaoPagamento(orcamento.tipo, orcamento.parcelas, planoDaEntrada)}</span></Campo>
            {/* Field: o modelo do documento que o cliente vê (link, impressão e PDF) */}
            <Campo rotulo="Modelo" dica="Vale no link do cliente, na impressão e no PDF. Sem a lista de materiais, cada serviço sai em uma linha.">
              {/* Contrato e materiais cobrados à parte não têm lista dentro do serviço: um modelo só */}
              {ehProposta || orcamento.cobrancaMateriais === "A_PARTE" ? <span data-modelo-documento="unico">{ROTULO_MODELO.PADRAO}</span> : (
                <ModeloDocumentoCampo orcamentoId={orcamento.id} inicial={{ mostrarMateriais: orcamento.mostrarMateriais }} podeEditar={podeEditarMarcas}
                  travado={vencido ? MOTIVO_REABRA : motivoOpcoesTravadas(orcamento.status)} />
              )}
            </Campo>
            <Campo rotulo="Criado por">{orcamento.criadoPor.nome} · {formatarData(orcamento.criadoEm)}</Campo>
            <div className="sm:col-span-2">
              <Campo rotulo="Marcadores">
                <MarcadoresOrcamento orcamentoId={orcamento.id} iniciais={orcamento.marcadores.map((v) => v.marcador)} opcoes={opcoesMarcadores} podeEditar={podeEditarMarcas} />
              </Campo>
            </div>
            <div className="sm:col-span-2">
              <Campo rotulo="Descrição">{orcamento.descricao?.trim() ? <span className="whitespace-pre-line">{orcamento.descricao}</span> : <span className="text-ink-muted">Sem descrição</span>}</Campo>
            </div>
          </dl>
          <div className="mt-4 pt-4 border-t border-surface-border">
            <VendedorDoOrcamento orcamentoId={orcamento.id} vendedor={orcamento.vendedor} podeTrocar={podeTrocarVendedor} opcoes={vendedorOpcoes} />
          </div>
        </section>

        {dadosDaVenda}

        {obraDoOrcamento.mostrar && (
          <div className="card-padded" data-secao-gerar-obra>
            <GerarObra
              obra={obraDoOrcamento.obra} usuarios={obraDoOrcamento.usuarios}
              podeCriar={obraDoOrcamento.podeCriar} podeVer={pode(u.permissoes, "projetos", "visualizar", u.role)}
              inicial={{
                titulo: orcamento.nome ?? "", descricao: null, clienteId: orcamento.clienteId,
                clienteNome, unidadeId: orcamento.unidadeId,
                responsavelId: null, dataInicio: null, dataFim: null, valorFechado: Number(orcamento.totalGeral), orcamentoId: orcamento.id,
              }}
            />
          </div>
        )}
        <div className="card-padded">
          {/* Sem pedidos, uma linha só (título e Solicitar compra): nada de cartão vazio */}
          <ComprasSecao orcamentoId={orcamento.id} semVazio />
        </div>
      </div>

      <aside className="space-y-6 min-w-0">
        <section className="card-padded" data-dados-cliente>
          <h3 className="card-title mb-4">Dados do cliente</h3>
          <dl className="space-y-4 text-sm">
            <Campo rotulo="Cliente">
              <span className="inline-flex items-center gap-2">{clienteNome}
                <EtiquetaPedido situacao={pedidos.get(orcamento.id)} alvo={{ orcamentoIds: [orcamento.id] }} />
              </span>
            </Campo>
            <Campo rotulo="Contratante">
              <ContratanteOrcamento orcamentoId={orcamento.id} clienteId={orcamento.clienteId} podeEditar={podeEditarMarcas}
                inicial={orcamento.contratante ? { id: orcamento.contratante.id, nome: orcamento.contratante.nomeFantasia || orcamento.contratante.nome } : null} />
            </Campo>
            <Campo rotulo="Local">
              {orcamento.unidade ? (
                <span className="block rounded-lg bg-surface-alt px-3 py-2">
                  <span className="block font-semibold text-ink">{orcamento.unidade.nome}</span>
                  {enderecoDaUnidade(orcamento.unidade) && <span className="block text-ink-muted">{enderecoDaUnidade(orcamento.unidade)}</span>}
                </span>
              ) : <span className="text-ink-muted">Sem local</span>}
            </Campo>
            <Campo rotulo="Moeda">Real (R$)</Campo>
            {/* R5: a OS (a vistoria) de onde o orçamento nasceu */}
            {orcamento.osOrigem && (
              <Campo rotulo="Criado na vistoria">
                <span data-os-origem={orcamento.osOrigem.id} className="inline-flex items-center gap-2">
                  {podeVerOs ? (
                    <Link href={`/ordens/${orcamento.osOrigem.id}`} className="font-mono font-semibold text-primary-600 hover:underline">{orcamento.osOrigem.numero}</Link>
                  ) : <span className="font-mono font-semibold">{orcamento.osOrigem.numero}</span>}
                  <span className="text-xs text-ink-muted">{LABELS_STATUS_OS[orcamento.osOrigem.status] ?? orcamento.osOrigem.status}</span>
                </span>
              </Campo>
            )}
            <Campo rotulo="Ordem de serviço">
              {orcamento.ordensServico.length ? (
                <span className="flex flex-col gap-1">
                  {orcamento.ordensServico.map((v) => (
                    <Link key={v.id} href={`/ordens/${v.ordemServico.id}`} className="inline-flex items-center gap-2 text-primary-600 hover:underline" data-os-vinculada={v.ordemServico.id}>
                      <ClipboardList className="w-4 h-4" aria-hidden /><span className="font-mono font-semibold">{v.ordemServico.numero}</span>
                      <span className="text-xs text-ink-muted">{LABELS_STATUS_OS[v.ordemServico.status] ?? v.ordemServico.status}</span>
                    </Link>
                  ))}
                </span>
              ) : <span className="text-ink-muted">Nenhuma</span>}
            </Campo>
          </dl>
        </section>
      </aside>
    </div>
  );

  const itens = (
    <div className="card-padded" data-aba-conteudo="itens">
      {ehProposta ? (
        <PropostaDocumento orcamento={orcamento} empresa={empresa} cliente={orcamento.cliente} responsavelTecnico={orcamento.responsavelTecnico} equipamentos={equipamentos} />
      ) : (
        // Parte 18c: Produtos, Serviços e Despesas, com Subtotal, Desconto e Total (o documento do cliente fica no PDF e no link)
        <ItensOrcamento orcamento={orcamento} podeEditar={podeEditar} faturado={temFaturas}
          travado={vencido ? MOTIVO_REABRA : null} />
      )}
    </div>
  );

  const anexos = (
    <div className="card-padded" data-aba-conteudo="anexos">
      {ehProposta ? <p className="text-sm text-ink-muted">A proposta de contrato não tem anexos próprios.</p> : (
        <AnexosProposta orcamentoId={orcamento.id} editavel={podeEditar}
          temOs={orcamento.ordensServico.length > 0 || !!orcamento.osOrigem} podeVerOs={podeVerOs} />
      )}
    </div>
  );

  const historico = (
    <div className="space-y-4" data-aba-conteudo="historico">
      <div className="card-padded">
        <CicloOrcamento orcamento={{ ...orcamento, aprovadoPeloPortal: aprovadorPortal?.nome ?? null }} eventos={eventos} />
      </div>
      {!ehProposta && (
        <div className="card-padded"><VersoesDoOrcamento orcamentoId={orcamento.id} podeEditar={podeEditarMarcas && orcamento.status !== "CANCELADO"} /></div>
      )}
    </div>
  );

  const automatico = eventos.find((e) => e.tipo === "APROVADO_AUTOMATICO");
  const notaAutomatico = automatico?.detalhe ? (
    <p className="text-sm text-ink-muted bg-surface-alt rounded-lg px-3 py-2" data-gerado-na-aprovacao>
      Na aprovação ({formatarData(automatico.criadoEm, "dd/MM/yyyy HH:mm")}): {automatico.detalhe}
    </p>
  ) : null;

  const abaOs = (
    <div className="space-y-6" data-aba-conteudo="os">
      {notaAutomatico}
        {/* Faturamento avulso, caminho inverso: orçamento aprovado → OS */}
        {orcamento.tipo === "COMUM" && (orcamento.status === "APROVADO" || osDoOrcamento) && (
          <div className="card-padded" data-secao-gerar-os>
            <GerarOs
              orcamentoId={orcamento.id} codigo={orcamento.codigo} clienteId={orcamento.clienteId} os={osDoOrcamento} osCancelada={osCancelada}
              itens={totalItens} podeCriar={pode(u.permissoes, "ordens", "criar", u.role)} podeVer={podeVerOs}
            />
          </div>
        )}
      {!osDoOrcamento && orcamento.status !== "APROVADO" && (
        <PrimeiraVez compacto {...semOs(orcamento, { geraOs: naAprovacao?.aprovacaoGeraOs ?? true })} acao={<RegistrarAprovacao orcamentoId={orcamento.id} mostrar={podeRegistrarAprovacao} contatos={quemAprova} />} data-os-vazio />
      )}
    </div>
  );

  const abaCobranca = (
    <div className="space-y-6" data-aba-conteudo="cobranca">
      {notaAutomatico}
        {orcamento.tipo === "COMUM" && faturamento && (orcamento.status === "APROVADO" || temFaturas) && (temFaturas || (podeFaturar && !obraQueCobra)) && (
          <div className="card-padded" data-secao-faturar-orcamento>
            <BotaoFaturar
              url={`/api/orcamentos/${orcamento.id}/faturar`} origem="orçamento" fatura={faturaExistente}
              faturamento={faturaExistente ? null : faturamento}
              valor={faturaDoOrcamento(orcamento).valorLiquido} itens={totalComDespesas}
              podeFaturar={podeFaturar && !obraQueCobra} podeVer={pode(u.permissoes, "financeiro", "visualizar", u.role)}
              parcelasIniciais={orcamento.parcelas} entradaInicial={planoDaEntrada && textoDaEntrada(planoDaEntrada)}
            />
          </div>
        )}
        {/* NF-e de produto (PR3): o orçamento aprovado com produtos, para quem pode Emitir NF-e */}
        {podeNfe && (
          <div className="card-padded" data-secao-nfe-produto>
            <NfeDaOrigem origem={{ tipo: "ORCAMENTO", id: orcamento.id }} abrirEmissao={sp.emitir === "nfe"} />
          </div>
        )}
        {faturaDaNota && (
          <div className="card-padded" data-secao-nfse-venda>
            <NotasFiscais medicaoId={faturaDaNota.id} origem="MEDICAO" abrirEmissao={sp.emitir === "nfse"} motivoTravado={motivoNaoEmitirNota(faturaDaNota)} recarregarQuando={faturaDaNota.status} />
          </div>
        )}
        {contasReceber.length > 0 && (
          <div className="card-padded" data-secao-conta-receber>
            <ContasReceberVinculadas contas={contasReceber} podeAbrir={pode(u.permissoes, "financeiro", "contasReceber", u.role)} />
          </div>
        )}
        {obraQueCobra && (
          <p className="card-padded text-sm text-ink" data-cobrado-pela-obra>
            Cobrado pela obra{" "}
            {pode(u.permissoes, "projetos", "visualizar", u.role)
              ? <Link href={`/projetos/${obraQueCobra.id}?aba=financeiro`} className="font-medium text-acento hover:underline">{obraQueCobra.numero}</Link>
              : obraQueCobra.numero}
            {obraQueCobra.cobrado > 0 ? `: ${formatarMoeda(obraQueCobra.cobrado)} lançados no Contas a receber.` : ", pelas medições dela."}
          </p>
        )}
      {contasReceber.length === 0 && !temFaturas && !obraQueCobra && (
        <PrimeiraVez compacto {...semCobranca(orcamento, { geraCobranca: naAprovacao?.aprovacaoGeraCobranca ?? true, financeiro: comFinanceiro, podeFaturar, veFinanceiro })}
          acao={<RegistrarAprovacao orcamentoId={orcamento.id} mostrar={podeRegistrarAprovacao} contatos={quemAprova} />} data-cobranca-vazio />
      )}
    </div>
  );

  return (
    <>
      <NomeNaTrilha id={orcamento.id} nome={orcamento.codigo} />
      <AvisoDepoisDeSalvar orcamentoId={orcamento.id} />
      <PainelOrcamento
        aba={aba}
        abas={[{ id: "geral" }, { id: "itens", total: totalComDespesas }, { id: "anexos", total: orcamento.anexos.length }, { id: "historico" }, { id: "os", total: orcamento.ordensServico.length }, { id: "cobranca", total: veFinanceiro || podeFaturar ? Math.max(contasReceber.length, faturamento?.faturas.length ?? 0) : undefined }]}
        topo={{
          id: orcamento.id, codigo: orcamento.codigo, nome: orcamento.nome, etapa, tokenPublico: orcamento.tokenPublico, podeEditar: podeEditar || podeEditarVenda || podeEditarReabrindo, venda: !!orcamento.dataVenda,
          contatos: quemAprova, agendarOs, desconto: situacaoDesconto && { situacao: situacaoDesconto, naoDecide }, total: formatarMoeda(valorDaNegociacao(orcamento)),
          atualizadoEm: formatarData(orcamento.atualizadoEm, "dd/MM/yyyy HH:mm"),
        }}
        compartilhar={
          <AcoesEnvio orcamentoId={orcamento.id} clienteId={orcamento.clienteId} codigo={orcamento.codigo} tokenPublico={orcamento.tokenPublico} status={orcamento.status}
            etapa={etapa} jaEnviadoPorEmail={jaEnviadoPorEmail} venda={!!orcamento.dataVenda} travaDesconto={travaDesconto} />
        }
        ia={comIa ? <ElaborarComIA orcamentoId={orcamento.id} codigo={orcamento.codigo} podeEditar={podeEditarMarcas && orcamento.status !== "CANCELADO"}
          aviso={orcamento.status === "CANCELADO" ? MSG_CANCELADO : undefined}
          podeLevar={orcamento.status === "RASCUNHO"}
          avisoLevar={orcamento.status === "RASCUNHO" || orcamento.status === "CANCELADO" ? undefined : MSG_SO_RASCUNHO} /> : null}
        paineis={{ geral, itens, anexos, historico, os: abaOs, cobranca: abaCobranca }}
      />
    </>
  );
}

function Campo({ rotulo, dica, children }: { rotulo: string; dica?: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-semibold text-ink-muted mb-1">{rotulo}{dica && <Dica texto={dica} rotulo={rotulo} className="ml-1" />}</dt>
      <dd className="text-ink">{children}</dd>
    </div>
  );
}

function enderecoDaUnidade(u: { logradouro: string | null; numero: string | null; bairro: string | null; cidade: string | null; estado: string | null; cep: string | null }): string {
  const rua = [u.logradouro, u.numero].filter(Boolean).join(", ");
  const cidade = [u.cidade, u.estado].filter(Boolean).join(" - ");
  return [rua, u.bairro, cidade, u.cep].filter(Boolean).join(" · ");
}

