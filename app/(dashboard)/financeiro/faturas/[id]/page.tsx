import { MateriaisCampoMedicao } from "@/components/medicao/materiais-campo-medicao";
import { aConferirDoContrato, materiaisDaMedicao } from "@/lib/contratos/materiais-campo-server";
import { adaptadorItau } from "@/lib/bancos/itau";
import type { Metadata } from "next";
import { contasVinculadas } from "@/lib/financeiro/conta-receber-server";
import { notFound, redirect } from "next/navigation";
import { orgaoDaFatura } from "@/lib/contratos/publico-server";
import { prisma } from "@/lib/prisma";
import { recebidoPelaRenegociacao } from "@/lib/financeiro/recebido-renegociado-server";
import { situacaoEmissaoDaEmpresa } from "@/lib/nfse/situacao-emissao-server";
import { MedicaoDocumento, SELECT_CLIENTE_DOCUMENTO, SELECT_EMPRESA_DOCUMENTO } from "@/components/medicao/medicao-documento";
import { desfazerDaFatura } from "@/lib/faturamento/desfazer-passo-server";
import { MedicaoAcoes } from "@/components/medicao/medicao-acoes";
import { NotasFiscais } from "@/components/fiscal/nfse-notas";
import { NfeDaOrigem } from "@/components/fiscal/emitir-nfe";
import { URL_NFE_NA_FATURA } from "@/lib/nfe/fatura-da-nfe-server";
import { PageHeader } from "@/components/ui/page-header";
import { TelaCheia } from "@/components/ui/tela-cheia";
import { Bloco } from "@/components/financeiro/detalhe/painel-detalhe";
import { ContasReceberVinculadas } from "@/components/financeiro/contas-receber-vinculadas";
import { parcelasDaFatura } from "@/lib/faturamento/parcelas-da-fatura";
import { cobrancasDaMedicao } from "@/lib/financeiro/parcelas-server";
import { contaPadraoDaEmpresa } from "@/lib/financeiro/conta-padrao";
import { pode } from "@/lib/permissoes";
import { LABELS_STATUS_MEDICAO } from "@/lib/utils";
import { ResumoRetencoes } from "@/components/medicao/medicao-retencoes";
import { lerRegra, regimeDoCliente, sugestaoComRegra } from "@/lib/financeiro/regra-retencao";
import { baseRetencoes, bloqueioRetencoesDaFatura, retencoesDaMedicao, retencoesDosServicos, SELECT_RETENCOES_SERVICO } from "@/lib/financeiro/retencoes";
import { detalharRetencoes } from "@/lib/financeiro/retencao-por-servico";
import { retencoesHerdadas } from "@/lib/financeiro/retencoes-server";
import { servicoNaIncidencia } from "@/lib/fiscal/iss-municipio";
import { municipiosDasLinhas } from "@/lib/fiscal/iss-municipio-server";
import { ArrowLeftRight, Building2 } from "lucide-react";
import { obrasDasMedicoesAntigas } from "@/lib/projetos/medicao-antiga-server";
import { faturamentoDaOs, faturamentoDoOrcamento } from "@/lib/faturamento/faturar-server";
import { formaRecebimentoDaMedicao } from "@/lib/faturamento/forma-recebimento-server";
import { FaturasDaVenda } from "@/components/faturamento/faturas-da-venda";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { exclusaoDaMedicao, motivoNaoExcluirMedicao, SELECT_EXCLUSAO_MEDICAO } from "@/lib/cadastros/regras-arquivar";
import { cobrancasComBoleto, conteudoDaFatura, faturaSemAprovacao, linhaDoTempo, proximoPasso, recebidoDaFatura, rotuloFatura, subtituloDaFatura, vendaSoDeProdutos } from "@/lib/faturamento/fatura-detalhe";
import { avisoBoletoSemNota, avisoNotaDiferente, cobreOs } from "@/lib/faturamento/boleto-sem-nota";
import { aEmitirSemNota } from "@/lib/financeiro/boleto-medicao-server";
import { motivoNaoEmitirNota, rotuloStatusMedicao } from "@/lib/faturamento/fatura";
import { FaturaConteudo, FaturaSituacao } from "@/components/faturamento/fatura-situacao";
import { documentosDaFatura } from "@/lib/faturamento/documentos-fatura-server";
import { EmpenhoDaFatura } from "@/components/faturamento/empenho-da-fatura";
import { empenhoNaFatura } from "@/lib/contratos/empenhos-server";
import { DocumentosDaFatura } from "@/components/medicao/documentos-da-fatura";
import { temModulo } from "@/lib/modulos/servidor";
import { aguardandoResposta } from "@/lib/nfse/nota";

export const metadata: Metadata = { title: "Fatura" };

const AJUDA = "Cancelar devolve a previsto as contas de contrato ou orçamento. Com recebimento ou boleto emitido, o cancelamento é recusado: resolva antes em Contas a receber.";

export default async function MedicaoDetalhePage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { id } = await params;
  // ?nfse=emitir: "Corrigir e reemitir" da central de notas abre a emissão (com o que falta corrigir)
  const abrirEmissao = (await searchParams).nfse === "emitir";
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  // A ficha é do faturamento: mesma permissão da lista e da rota de ação (Financeiro › medições)
  if (!pode(u.permissoes, "financeiro", "medicoes", u.role)) redirect("/sem-permissao");
  const empresaId = u.empresaId;

  const [medicao, empresa, config, integracaoInter] = await Promise.all([
    prisma.medicao.findFirst({
      where: { id, empresaId },
      include: {
        cliente: { select: { id: true, tipoFaturamento: true, tipoPessoa: true, optanteSimples: true, orgaoPublico: true, exigePcAntesNf: true, ...SELECT_CLIENTE_DOCUMENTO } },
        contrato: { select: { id: true, numero: true, materiaisCampo: true } },
        itens: { orderBy: { ordem: "asc" }, include: {
          servico: { select: SELECT_RETENCOES_SERVICO },
          // PR2: o que está dentro da fatura (OS e orçamentos, com o link)
          ordemServico: { select: { id: true, numero: true } },
          orcamento: { select: { id: true, codigo: true, osGerada: { select: { id: true } } } },
        } },
        contasReceber: { where: { excluidaEm: null }, orderBy: { criadoEm: "asc" }, select: {
          status: true, boletoStatus: true, boletoEmitidoEm: true, dataRecebimento: true, contaBancariaId: true,
          contrato: { select: { id: true, numero: true } },
        } },
        // PR2: a linha do tempo (a nota autorizada) e as OS cobradas pelo relatório de medição completa
        notasFiscais: { select: {
          status: true, autorizadaEm: true, criadoEm: true, valorServicos: true, valorDesconto: true, aliquotaIss: true, issRetido: true, itens: { select: { medicaoItemId: true } },
        } },
        nfs: { where: { url: { startsWith: URL_NFE_NA_FATURA } }, select: { emitidaEm: true } },
        relatorios: { where: { escopo: "MEDICAO_COMPLETA" }, select: { ordemServico: { select: { id: true, numero: true } } } },
        // D9: o que impede excluir o rascunho vem na mesma leitura (antes era uma segunda consulta da medição)
        _count: SELECT_EXCLUSAO_MEDICAO._count,
      },
    }),
    prisma.empresa.findUnique({ where: { id: empresaId }, select: SELECT_EMPRESA_DOCUMENTO }),
    prisma.configuracao.findUnique({ where: { empresaId }, select: { issAliquota: true, regraRetencao: true } }),
    // "Emitir boleto" na fatura: só com o banco ligado (sem ele, fica o registro à mão)
    prisma.integracaoInter.findUnique({ where: { empresaId }, select: { ativo: true } }),
  ]);
  if (!medicao || !empresa) notFound();

  // PR2: o próximo passo usa as mesmas condições dos botões (NFS-e: módulo e permissão; boleto: banco e permissão)
  // Venda só de produtos: a nota é a NF-e do orçamento, para quem pode emitir
  const vendaDeProdutos = medicao.contratoId || medicao.notasFiscais.length ? null : vendaSoDeProdutos(medicao.itens);
  const nfeDaVenda = pode(u.permissoes, "financeiro", "emitirNfe", u.role) ? vendaDeProdutos : null;
  const emiteNota = !!nfeDaVenda || (!vendaDeProdutos && pode(u.permissoes, "financeiro", "fiscal", u.role) && (await temModulo(empresaId, "fiscal")));
  // Empresa que ainda não configurou a NFS-e: a emissão não abre sozinha depois do Faturar (só mostraria o que falta)
  const pendenciaEmissao = emiteNota && !nfeDaVenda ? (await situacaoEmissaoDaEmpresa(empresaId)).pendencias.find((p) => p.id === "emissao-nfse" && p.estado === "DESCONFIGURADO") : null;
  const vivas = medicao.contasReceber.filter((c) => c.status !== "CANCELADO");
  const bloqueioRetencoes = bloqueioRetencoesDaFatura({ status: medicao.status, contas: vivas, notas: medicao.notasFiscais });

  // Contrato com órgão público ou Sistema S: o que vai junto da fatura para o fiscal pagar
  const [orgao, parcelas] = await Promise.all([orgaoDaFatura(empresaId, medicao.contratoId), parcelasDaFatura(medicao)]);
  const documentos = medicao.status === "CANCELADA" || !medicao.contratoId ? null : await documentosDaFatura(u, medicao.id);

  // De qual empenho a fatura sai e, com glosa, o motivo
  const empenho = medicao.status === "CANCELADA" ? null : await empenhoNaFatura(empresaId, medicao);

  // Fatura avulsa: "voltar" leva à origem (a OS ou o orçamento faturado)
  const origem = medicao.avulsa ? medicao.itens.find((i) => i.ordemServicoId || i.orcamentoId) : undefined;
  const hrefOrigem = origem?.orcamentoId ? `/orcamentos/${origem.orcamentoId}`
    : origem?.ordemServicoId ? `/ordens/${origem.ordemServicoId}` : null;
  const rotuloOrigem = origem?.orcamentoId ? "Orçamento" : origem?.ordemServicoId ? "OS" : null;
  const voltar = hrefOrigem ?? "/financeiro/faturas";

  // O resto depende só da medição: tudo em paralelo (antes, cerca de 8 consultas em fila)
  const fimDoMes = medicao.mes && medicao.ano ? new Date(medicao.ano, medicao.mes, 0, 23, 59, 59, 999) : null;
  const [regrasIss, faturamento, obras, materiaisCampo, aConferirCampo, contas, formaSugerida, contaPadraoId, cobrancas, doCadastro] = await Promise.all([
    // ISS por município: o serviço de cada item pela regra do município de incidência (cidade fora da tabela = o cadastro)
    municipiosDasLinhas(empresaId, medicao.itens, { clienteId: medicao.clienteId, contratoId: medicao.contratoId }),
    // P5 — "Faturas desta venda": quando a origem foi faturada em partes, as faturas irmãs (valor, parte,
    // status e nota), destacando esta. Leitura pura (reusa faturamentoDaOrigem); some na fatura cheia única.
    medicao.avulsa && origem?.orcamentoId ? faturamentoDoOrcamento(origem.orcamentoId, empresaId)
      : medicao.avulsa && origem?.ordemServicoId ? faturamentoDaOs(origem.ordemServicoId) : null,
    // O-6 (PR B): a medição de obra aponta para as medições da obra (só leitura: nada muda nesta medição)
    obrasDasMedicoesAntigas(empresaId, [medicao.id]),
    // PJ4.2 (item 17): a prévia dos materiais de campo (por OS) e o que do contrato ainda espera a conferência
    materiaisDaMedicao(medicao.id),
    medicao.contrato?.materiaisCampo === "JUNTO_FATURA" && fimDoMes && medicao.status === "RASCUNHO"
      ? aConferirDoContrato(prisma, medicao.contrato.id, fimDoMes) : 0,
    medicao.contasReceber.length > 0 ? contasVinculadas(empresaId, { medicaoId: medicao.id }) : null,
    // QA-65: o "Informar recebimento" já vem com a forma da conta, senão a do orçamento aprovado
    medicao.status === "PAGO" || medicao.status === "CANCELADA" ? null : formaRecebimentoDaMedicao(medicao.id, empresaId),
    contaPadraoDaEmpresa(empresaId),
    // As cobranças de verdade: na conta parcelada, o boleto e o dinheiro estão nas parcelas, ligadas ao lançamento
    prisma.contaReceber.findMany({
      where: { AND: [{ empresaId, excluidaEm: null, status: { not: "CANCELADO" } }, cobrancasDaMedicao(medicao.id)] },
      select: { id: true, status: true, boletoStatus: true, boletoEmitidoEm: true, dataRecebimento: true, valor: true, valorRecebido: true },
    }),
    // O que cada serviço da fatura retém pelo cadastro de hoje (a mesma conta da fatura nova)
    retencoesHerdadas(empresaId, {
      valorTotal: Number(medicao.valorTotal), valorLiquido: Number(medicao.valorLiquido), linhas: medicao.itens.map((i) => ({ ...i, valorTotal: Number(i.valorTotal) })),
    }, { clienteId: medicao.clienteId, contratoId: medicao.contratoId }),
  ]);
  // FX-20: a conta de recebimento das cobranças, quando é uma só; senão, a padrão da empresa
  const contasDasCobrancas = new Set(vivas.map((c) => c.contaBancariaId));
  const contaSugerida = (contasDasCobrancas.size === 1 ? vivas[0].contaBancariaId : null) ?? contaPadraoId;
  const faturasDaVenda = faturamento && faturamento.faturas.length > 1
    ? { total: faturamento.total, faturado: faturamento.faturado, saldo: faturamento.saldo, faturas: faturamento.faturas }
    : null;

  // Boleto: o Inter (como sempre) ou o Itaú ligado
  const bancoBoletoLigado = !!integracaoInter?.ativo || await adaptadorItau.ativo(empresaId);
  const emiteBoleto = bancoBoletoLigado && pode(u.permissoes, "financeiro", "contasReceber", u.role);
  const comBoleto = cobrancasComBoleto(cobrancas);
  const proximo = proximoPasso({
    status: medicao.status, emiteNota, emiteBoleto, comBoleto, semEmissao: !!pendenciaEmissao,
    notaEmAndamento: medicao.notasFiscais.some((n) => aguardandoResposta(n.status)),
  });
  // Fatura da OS: o boleto pode sair antes da nota, com o aviso; a nota que sai depois com outro valor também avisa
  const daOs = cobreOs(medicao);
  const semNota = daOs && emiteBoleto && medicao.status === "PC_RECEBIDO" ? await aEmitirSemNota(empresaId, medicao.id) : null;
  const boletoSemNota = semNota?.boletos ? {
    valor: semNota.valor,
    aviso: avisoBoletoSemNota({ ...semNota, retido: Number(medicao.valorRetencoes), comNota: medicao.notasFiscais.some((n) => n.status === "CONCLUIDO") }),
  } : null;
  const notaDiferente = daOs && medicao.status !== "CANCELADA" ? avisoNotaDiferente(medicao, medicao.notasFiscais, cobrancas) : null;
  // Ajustes (ponto 1): o cliente que não exige aprovação não tem envio nem aprovação; a situação é "Liberada"
  const semAprovacao = faturaSemAprovacao({ ...medicao, tipoFaturamento: medicao.cliente.tipoFaturamento });
  const passos = linhaDoTempo({ ...medicao, notas: medicao.notasFiscais, nfe: medicao.nfs, contas: cobrancas, semAprovacao });
  const liquido = Number(medicao.valorLiquido) - Number(medicao.valorRetencoes);
  // Caçada 29ª volta: o dinheiro da conta renegociada entra na conta nova, que não é da fatura
  const renegociado = await recebidoPelaRenegociacao(prisma, empresaId, cobrancas);
  const { recebido, falta } = recebidoDaFatura(liquido, cobrancas.map((c) => ({ ...c, valorRecebido: Number(c.valorRecebido) + (renegociado.get(c.id)?.recebido ?? 0) })));
  const conteudo = conteudoDaFatura({ contrato: medicao.contrato, contas: medicao.contasReceber, itens: medicao.itens, relatorios: medicao.relatorios });

  // Fatura de contrato de cliente que exige o pedido, liberada sem o número: ainda dá para informar antes da nota
  const semPedido = medicao.cliente.exigePcAntesNf && !medicao.pcNumero && !medicao.itens.some((i) => i.ordemServicoId || i.orcamentoId)
    && !medicao.notasFiscais.some((n) => aguardandoResposta(n.status));

  const obra = obras.get(medicao.id) ?? null;
  const verObra = !!obra && pode(session.user.permissoes, "projetos", "visualizar", session.user.role);

  // D9: o rascunho com conta a receber ou nota não se exclui; a ficha já diz por quê (a mesma regra da rota)
  const motivoNaoExcluir = medicao.status === "RASCUNHO" ? motivoNaoExcluirMedicao(exclusaoDaMedicao(medicao)) : null;

  return (
    <TelaCheia titulo={rotuloFatura(medicao.numero)} dica={AJUDA} lista={voltar} aoLadoDoTitulo={<span>{subtituloDaFatura(medicao, conteudo)}</span>} dados={{ "data-tela-fatura": medicao.id }}>
    <div className="space-y-4">
      <div className="flex flex-wrap gap-x-6 gap-y-2 empty:hidden" data-origens>
      {/* Origem: volta ao orçamento/OS que gerou a venda (ponto 2 do detalhe consolidado) */}
      {hrefOrigem && rotuloOrigem && (
        <LinkSePode href={hrefOrigem} className="inline-flex items-center gap-1.5 text-sm text-acento hover:underline" data-origem-venda={rotuloOrigem}>
          <ArrowLeftRight className="w-4 h-4" aria-hidden /> Origem: {rotuloOrigem}
        </LinkSePode>
      )}

      {verObra && obra && (
        <LinkSePode href={obra.href} className="inline-flex items-center gap-1.5 text-sm text-acento hover:underline" data-obra-medicao={obra.numero}>
          <Building2 className="w-4 h-4" aria-hidden /> Obra {obra.numero} — {obra.titulo}
        </LinkSePode>
      )}
      </div>

      {/* "Faturas desta venda": a origem faturada em partes (P5) — leitura; destaca a fatura atual */}
      {faturasDaVenda && (
        <Bloco titulo="Faturas desta venda" dados={{ "data-secao-faturas-da-venda": "" }}>
          <FaturasDaVenda faturamento={faturasDaVenda} atualId={medicao.id}
            podeVer={pode(session.user.permissoes, "financeiro", "medicoes", session.user.role)} />
        </Bloco>
      )}

      {/* PR2: situação, linha do tempo e as ações, com o próximo passo em destaque (um botão só) */}
      <FaturaSituacao status={medicao.status} rotuloSituacao={rotuloStatusMedicao({ ...medicao, semAprovacao }, LABELS_STATUS_MEDICAO)} total={Number(medicao.valorLiquido)} aReceber={medicao.status === "PAGO" ? liquido : medicao.status === "CANCELADA" ? 0 : falta} recebido={medicao.status === "PAGO" ? 0 : recebido} vencimento={medicao.dataVencimento}
        cliente={{ id: medicao.cliente.id, nome: medicao.cliente.nome }} passos={passos}>
        {notaDiferente && (
          <p className="text-sm text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2" role="status" data-aviso-nota-diferente>{notaDiferente}</p>
        )}
        <MedicaoAcoes
          medicaoId={medicao.id}
          clienteId={medicao.cliente.id}
          numero={medicao.numero}
          tokenPublico={medicao.tokenPublico}
          status={medicao.status}
          avulsa={medicao.avulsa}
          motivoNaoExcluir={motivoNaoExcluir}
          bancoAtivo={bancoBoletoLigado}
          comBoleto={comBoleto}
          boletoSemNota={boletoSemNota}
          pagaPeloBoleto={cobrancas.some((c) => c.boletoStatus === "PAGO")}
          boletosEmAberto={cobrancas.filter((c) => c.boletoStatus === "EMITIDO").length}
          formaSugerida={formaSugerida}
          contaSugerida={contaSugerida}
          proximo={proximo?.chave ?? null}
          emiteNota={emiteNota}
          semPedido={semPedido}
          desfazer={await desfazerDaFatura(medicao)}
        />
      </FaturaSituacao>

      <FaturaConteudo itens={conteudo} pedido={medicao.pcNumero} />

      <MateriaisCampoMedicao materiais={materiaisCampo} aConferir={aConferirCampo} />

      {/* NFS-e: emitida pelo PlugNotas a partir desta medição (uma nota por código de serviço); só de produtos, a NF-e da venda */}
      <div className="card-padded" id="nfse">
        {nfeDaVenda
          ? <NfeDaOrigem origem={{ tipo: "ORCAMENTO", id: nfeDaVenda }} abrirEmissao={abrirEmissao} daFatura />
          : <NotasFiscais medicaoId={medicao.id} origem="MEDICAO" abrirEmissao={abrirEmissao && !pendenciaEmissao} configurarEm={pendenciaEmissao?.href} secundario motivoTravado={motivoNaoEmitirNota(medicao)} recarregarQuando={medicao.status} />}
      </div>

      {empenho && <EmpenhoDaFatura medicaoId={medicao.id} dados={empenho} travada={medicao.status === "CANCELADA"} />}

      {documentos && <DocumentosDaFatura medicaoId={medicao.id} documentos={documentos} />}

      {/* Retenções: uma linha discreta (herdadas dos serviços); "Editar" abre o editor para a exceção. Na cancelada não há líquido a receber */}
      {medicao.status !== "CANCELADA" && <div className="card-padded py-3">
        <ResumoRetencoes
          medicaoId={medicao.id}
          base={baseRetencoes(medicao)}
          liquido={Number(medicao.valorLiquido)}
          gravadas={retencoesDaMedicao(medicao)}
          atual={detalharRetencoes(medicao)}
          porServico={doCadastro.mista ? doCadastro.detalhe : null}
          sugestao={sugestaoComRegra(
            retencoesDosServicos(
              medicao.itens.map((i, k) => ({ tipo: i.tipo, valorTotal: Number(i.valorTotal), servico: i.servico ? servicoNaIncidencia(i.servico, regrasIss[k]) : null })),
              config?.issAliquota != null ? Number(config.issAliquota) : null,
            ),
            // 17/12, item 3: a regra automática da empresa pelo regime do cliente (o "reter" do serviço vale por cima)
            baseRetencoes(medicao), regimeDoCliente(medicao.cliente), lerRegra(config?.regraRetencao),
          )}
          podeEditar={pode(session.user.permissoes, "financeiro", "medicoes", session.user.role)}
          bloqueio={bloqueioRetencoes}
        />
      </div>}

      <div className="card-padded">
        <MedicaoDocumento medicao={medicao} empresa={empresa} cliente={medicao.cliente} orgao={orgao} parcelas={parcelas} />
      </div>

      {contas && (
        <Bloco titulo="Contas a receber">
          <ContasReceberVinculadas
            contas={contas}
            podeAbrir={pode(session.user.permissoes, "financeiro", "contasReceber", session.user.role)}
          />
        </Bloco>
      )}
    </div>
    </TelaCheia>
  );
}
