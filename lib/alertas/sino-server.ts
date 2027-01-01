/**
 * O SINO — contagem no servidor. Uma função só, `contarSino`, para o sino (/api/alertas) e para o painel
 * de pendências (/pendencias): os dois mostram o mesmo número, contado do mesmo jeito.
 *
 * O que cada pessoa recebe é a regra pura de lib/alertas/sino (permissão + escopo do técnico); aqui só se
 * conta o que o escopo liberou. Os grupos que não entram no número do sino (as contas do dia) vêm à parte,
 * em `foraDoNumero`, e só o painel os mostra.
 */
import { colaboradoresQueNaoAprova } from "@/lib/despesas-campo/propria-server";
import { contarExportacoesCompletas, SEM_EXPORTACAO_COMPLETA } from "@/lib/exportacao/completa-avisos";
import { avisosDeRotinas, textoDoAviso } from "@/lib/rotinas/servidor";
import { rotinasComFalta } from "@/lib/rotinas/vigia";
import { ehDonoDoFrivo } from "@/lib/anotacoes/dono";
import { contarMateriaisAConferir } from "@/lib/contratos/materiais-campo-server";
import { osPendentesConferencia } from "@/lib/materiais/conferencia-server";
import { contarCadastrosAConferir, SEM_CADASTROS_A_CONFERIR } from "@/lib/equipamento/alteracoes-campo-server";
import { contarOcorrenciasDoSino, SEM_OCORRENCIAS_SINO } from "@/lib/ocorrencias/servidor";
import { contarRetornosAConfirmar, SEM_RETORNOS_A_CONFIRMAR } from "@/lib/retornos/pendencia-server";
import { avisoDaFolha } from "@/lib/folha/mes-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { contarDespesasDuplicadas, SEM_DESPESAS_DUPLICADAS } from "@/lib/financeiro/despesas-duplicadas-server";
import { contarReceitasSemNfse, SEM_RECEITAS_SEM_NFSE } from "@/lib/financeiro/receitas-sem-nfse-server";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { comEscopo, filtroOrcamentos, filtroOrdens, type QuemVe } from "@/lib/escopo/proprios";
import { DIAS_USO_CAMPO_SINO, type EscopoDoSino } from "@/lib/alertas/sino";
import { totalDoSino } from "@/lib/alertas/lidos";
import { contarAtividadesEsquecidas } from "@/lib/execucao/andamento-server";
import { colaboradoresSemNotificacao } from "@/lib/push/sem-notificacoes-server";
import { contarPausasDoSino, SEM_PAUSAS_NO_SINO } from "@/lib/pausas/servidor";
import { contarVisitasDaEquipeInativa } from "@/lib/equipes/visitas-da-equipe-inativa";
import { contarComentariosNovos } from "@/lib/execucao/comentarios";
import { contarDespesasPendentes } from "@/lib/execucao/despesas";
import { contarAlertasPrazos } from "@/lib/prazo-server";
import { contarAlertasVeiculos } from "@/lib/veiculo-server";
import { hojeDiaCivil } from "@/lib/fuso";
import { condBoletoPago } from "@/lib/financeiro/boleto-problema";
import { condRecebidaNoPeriodo } from "@/lib/listas/filtros";
import { avisosNfse } from "@/lib/nfse/webhook-server";
import { contarAtencaoFaturamento } from "@/lib/faturamento/painel-contratos-server";
import { contarReajustesPendentes } from "@/lib/contratos/reajuste-server";
import { contarFilaSeparacao } from "@/lib/estoque/separacao-server";
import { contarFilaDevolucao } from "@/lib/estoque/devolucao-server";
import { contarAvisosPmoc } from "@/lib/pmoc-avisos-server";
import { contarOsPmocAtrasadas } from "@/lib/pmoc-cumprimento-server";
import { pendenciasDaMesa } from "@/lib/pmoc-mesa-rt-server";
import { contarAvisosLaudo, contarLocaisSemLaudo, SEM_LAUDOS, SEM_LOCAIS_SEM_LAUDO } from "@/lib/pmoc-laudos-server";
import { contarAvisosArt, SEM_ARTS } from "@/lib/arts/art-server";
import { situacaoCertificadoDosBancos } from "@/lib/bancos/certificados-server";
import { diasParaVencer } from "@/lib/nfse/regras";
import { contarAvisosDocumentos } from "@/lib/documentos-empresa/servidor";
import { contarAvisosDatas, contarDocumentosAntesDaSessao, SEM_DATAS } from "@/lib/licitacoes/datas-servidor";
import { contarOcorrenciasNovas, SEM_OCORRENCIAS_NOVAS } from "@/lib/pmoc-ocorrencias-auto-server";
import { SEM_AVISOS_DE_ACEITE, avisosDeAceite } from "@/lib/os/aceite-server";
import { contarAdmissoesAssinadas } from "@/lib/admissao/admissao-server";
import { contarExperiencias } from "@/lib/admissao/experiencia-server";
import { empresaTemModulo } from "@/lib/modulos/catalogo";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { contarObrasAtrasadas } from "@/lib/projetos/os-server";
import { contarMedicoesPendentes } from "@/lib/projetos/medicao-pendencias-server";
import { contarAvisosDeCusto } from "@/lib/projetos/orcado-realizado-server";
import { whereOsSemTecnico } from "@/lib/os/sem-tecnico";
import { FILTRO_VENCENDO } from "@/lib/orcamentos/ciclo";
import { diasOrcamentoVencendo } from "@/lib/orcamentos/ciclo-server";
import { whereListaPagar, whereListaReceber, whereOrcamentos } from "@/lib/listas/filtros";
import { lerPeriodo } from "@/lib/periodo";
import { contarPedidosAtrasados, resumoAguardandoEmpresa, usaPedidoCliente } from "@/lib/pedido-cliente/server";
import { contarPedidosConferir } from "@/lib/pedido-cliente/portal-server";
import { contarAFaturar } from "@/lib/os/a-faturar-server";
import { SEM_OS_A_FATURAR } from "@/lib/os/a-faturar";
import { avisoDoFaturarMes } from "@/lib/faturamento/faturar-mes-auto-server";
import { contarAlarmesWhatsapp, SEM_ALARMES_WHATSAPP } from "@/lib/whatsapp/alarmes-server";
import { papelNoAtendimento } from "@/lib/whatsapp/atendimento";
import { contarDescontosAAprovar, SEM_DESCONTOS_A_APROVAR } from "@/lib/orcamentos/aprovacao-desconto-server";
import { contarOrcamentosAFazer, SEM_ORCAMENTOS_A_FAZER } from "@/lib/orcamentos/pendencia-server";
import { SEM_RELATORIOS_SEM_CONTATO, contarRelatoriosSemContato } from "@/lib/relatorio-envio/server";
import { contarAvisosChegada, SEM_AVISOS_CHEGADA } from "@/lib/os/aviso-chegada-server";
import { contarBoletosAConferir, SEM_BOLETOS_A_CONFERIR } from "@/lib/financeiro/boleto-pedido-aviso";
import { contarContratosVencendo, SEM_CONTRATOS_VENCENDO } from "@/lib/contratos/renovacao-server";
import { contarLocaisFora, type ContagemLocaisFora } from "@/lib/contratos/locais-fora-server";

/** A fatura aprovada pelo cliente fica no sino até a nota sair, por no máximo estes dias */
const DIAS_FATURA_APROVADA = 7;

export interface EntradaSino {
  empresaId: string;
  usuarioId: string;
  escopo: EscopoDoSino;
  /** O filtro do escopo do técnico (lib/tecnico/escopo › filtroEscopo) para os aceites */
  filtroTecnico: Parameters<typeof avisosDeAceite>[1];
  /** COM-1: quem vê ("Ver só os próprios" em Orçamentos/OS): as contagens de orçamento e de OS ficam no escopo */
  quem?: QuemVe & { tecnicoId?: string | null };
  agora?: Date;
  /** Só o Painel de Pendências pede: as contagens que o sino não usa e custam mais (PMOC B-2: as OS do PMOC atrasadas) */
  painel?: boolean;
}

/**
 * A URL das contas que vencem hoje: o cartão "Vence hoje" com o período "Hoje". O painel conta com a mesma
 * função da lista (whereListaPagar/whereListaReceber) e esta mesma URL, então o número bate com a lista.
 */
export const SP_CONTAS_HOJE = { card: "VENCE_HOJE", periodo: "hoje" } as const;
/** Lacunas do Conta Azul (alertas de atraso): as contas vencidas de qualquer data, o cartão "Vencidos" com o período "Todos" */
export const SP_CONTAS_VENCIDAS = { card: "VENCIDO", periodo: "todos" } as const;

const SEM_NFSE = { nfseAutorizadas: 0, nfseAutorizadaMedicaoId: null, nfseRejeitadas: 0, nfseRejeitadaMedicaoId: null, nfseAguardando: 0, nfseAguardandoMedicaoId: null };
const SEM_VEICULOS = {
  checklistPendente: 0, checklistsComAlertas: 0, checklistAlertaId: null, checklistAlertaVeiculoId: null, checklistNaoVaiUsar: 0,
  documentosVencendo: 0, documentoVencendoVeiculoId: null, veiculosManutencao: 0, revisoesVeiculo: 0, revisaoVeiculoId: null,
} satisfies Omit<Awaited<ReturnType<typeof contarAlertasVeiculos>>, "diasAvisoVeiculo">;
/** O sino leva as contagens; os dias de aviso são do bloco Frota do painel (lib/dashboard/dados › dadosFrota) */
const semDiasAviso = ({ diasAvisoVeiculo: _dias, ...contagens }: Awaited<ReturnType<typeof contarAlertasVeiculos>>) => contagens;

export async function contarSino({ empresaId, usuarioId, escopo: e, filtroTecnico, quem, agora = new Date(), painel = false }: EntradaSino) {
  const eo = filtroOrdens(quem), ec = filtroOrcamentos(quem);
  // MÓDULOS DA EMPRESA (Loja de Módulos): o sino é tela do núcleo, mas conta coisa de módulo.
  // O que é de um módulo desligado não vira aviso — some do sino como sumiu do menu (degradação graciosa).
  const desligados = await modulosDesligados(empresaId);
  const temFrota = empresaTemModulo(desligados, "veiculos");
  const temEstoque = empresaTemModulo(desligados, "estoque");
  const temOrcamentos = empresaTemModulo(desligados, "orcamentos");
  const temLeadsSite = temOrcamentos && empresaTemModulo(desligados, "leadsSite");
  const temFinanceiro = empresaTemModulo(desligados, "financeiro");
  const temContratos = empresaTemModulo(desligados, "contratos");
  // NFS-e desligada: os avisos das notas (recusada, autorizada) somem; a nota que ainda chega fica na medição
  const temFiscal = empresaTemModulo(desligados, "fiscal");
  // PMOC desligado: nenhum aviso do plano (vencimento, laudo, ocorrência nova, OS atrasada) — voltam ao religar
  const temPmoc = empresaTemModulo(desligados, "pmoc");
  // Licitações (fase 1, PR C): as datas críticas; o documento que vence antes da sessão precisa dos DOIS módulos
  const temLicitacoes = empresaTemModulo(desligados, "licitacoes");

  const inicioHoje = hojeDiaCivil(agora); // recebimento é dia civil: hoje em Brasília
  const desde24h = new Date(agora.getTime() - 24 * 60 * 60 * 1000);
  const periodoHoje = lerPeriodo(SP_CONTAS_HOJE, agora, { permitirTodos: true });

  // Orçamentos vencendo: o prazo do aviso "vence em X dias" da empresa (o mesmo da lista ?validade=vencendo)
  const verVencendo = e.orcamentosVencendo && temOrcamentos;
  // O prazo do aviso vem junto com as outras contagens (antes era esperado sozinho, uma ida ao banco a mais em fila)
  const contarVencendo = async (): Promise<readonly [number, { id: string } | null]> => {
    const where = comEscopo(whereOrcamentos(empresaId, { validade: FILTRO_VENCENDO }, agora, await diasOrcamentoVencendo(empresaId)), ec);
    return Promise.all([prisma.orcamento.count({ where }), prisma.orcamento.findFirst({ where, orderBy: { validadeEm: "asc" }, select: { id: true } })]);
  };
  // Desconto acima do limite esperando decisão: só o que ESTA pessoa decide (a regra da rota, motivoNaoDecide). Nunca
  // derruba o sino
  const descontosAAprovar = e.descontosAAprovar && temOrcamentos
    ? contarDescontosAAprovar(empresaId, { id: usuarioId, role: quem?.role, permissoes: quem?.permissoes }, ec)
      .catch((err) => { console.error("[sino] descontos a aprovar", err); return SEM_DESCONTOS_A_APROVAR; })
    : Promise.resolve(SEM_DESCONTOS_A_APROVAR);
  const whereSemTecnico = comEscopo({ empresaId, ...whereOsSemTecnico() } as Prisma.OrdemServicoWhereInput, eo);
  // Pedido do cliente: o painel conta as OS que esperam (e o R$); o sino, só as que passaram do prazo da empresa.
  // Empresa sem cliente que exige o pedido: nem consulta. COM-1: as contagens de OS respeitam o "Ver só os próprios"
  const contarPedidos = async () => (e.pedidosCliente && await usaPedidoCliente(empresaId)
    ? Promise.all([resumoAguardandoEmpresa(empresaId, eo), contarPedidosAtrasados(empresaId, agora, eo), contarPedidosConferir(empresaId, quem)])
    : [{ quantidade: 0, total: 0 }, { pedidosAtrasados: 0, pedidoAtrasadoOsId: null, diasAlertaPedido: 0 }, { pedidosConferir: 0, pedidoConferirId: null, pedidoConferirOsId: null, pedidoConferirOrcamentoId: null }] as const);
  const whereLeads = comEscopo({ empresaId, nome: { startsWith: "Lead do site" }, criadoEm: { gte: desde24h } } as Prisma.OrcamentoWhereInput, ec);
  const whereFaturasAprovadas: Prisma.MedicaoWhereInput = {
    empresaId, status: { in: ["APROVADA", "AGUARDANDO_PC", "PC_RECEBIDO"] }, assinadoPor: { not: null },
    dataAprovacao: { gte: new Date(agora.getTime() - DIAS_FATURA_APROVADA * 86_400_000) },
  };
  const whereRespondidos = comEscopo({ empresaId, status: { in: ["APROVADO" as const, "REPROVADO" as const] }, respostaVistaEm: null } as Prisma.OrcamentoWhereInput, ec);
  // R5: orçamento a fazer (no prazo e vencido), junto com as outras contagens; COM-1: no escopo das OS
  const aFazer = e.orcamentosAFazer && temOrcamentos
    ? contarOrcamentosAFazer(empresaId, agora, eo).catch((err) => { console.error("[sino] orçamento a fazer", err); return SEM_ORCAMENTOS_A_FAZER; })
    : Promise.resolve(SEM_ORCAMENTOS_A_FAZER);
  // A34: as ocorrências abertas que estão com a pessoa (nunca derruba o sino)
  const ocorrenciasComigo = e.ocorrencias
    ? contarOcorrenciasDoSino(empresaId, usuarioId).catch((err) => { console.error("[sino] ocorrências", err); return SEM_OCORRENCIAS_SINO; })
    : Promise.resolve(SEM_OCORRENCIAS_SINO);
  // Ficha da OS, parte 5b: a fila A faturar (lib/os/a-faturar-server), no painel e na lista do sino de quem fatura,
  // fora do número vermelho (lib/alertas/lidos); nunca derruba o sino
  const filaFaturar = e.osAFaturar && temFinanceiro
    ? contarAFaturar(empresaId, quem ?? {}).catch((err) => { console.error("[sino] OS a faturar", err); return SEM_OS_A_FATURAR; })
    : Promise.resolve(SEM_OS_A_FATURAR);
  // Faturar o mês (PR4): a geração automática dos últimos dias, para quem fatura (nunca derruba o sino)
  const faturasAuto = e.osAFaturar && temFinanceiro
    ? avisoDoFaturarMes(empresaId, agora).catch((err) => { console.error("[sino] faturar o mês", err); return null; })
    : Promise.resolve(null);

  // Rotinas: a rotina automática ou o aviso de fora que falhou nesta empresa (o administrador; nunca derruba o sino)
  const rotinas = e.rotinas
    ? Promise.all([avisosDeRotinas(empresaId, agora), ehDonoDoFrivo(quem as { role?: string | null } | undefined) ? rotinasComFalta(agora) : []]).then(([l, faltas]) => ({
      rotinasComFalha: l.length + faltas.length,
      // O dono do Frivo vê também a rotina que não rodou, parou no meio ou deu erro (lib/rotinas/vigia)
      rotinaComFalha: faltas[0] ? { texto: `${faltas[0].nome}. ${faltas[0].texto}`, href: "/admin/rotinas" } : l[0] ? { texto: textoDoAviso(l[0]), href: l[0].href } : null,
    }))
      .catch((err) => { console.error("[sino] rotinas", err); return { rotinasComFalha: 0, rotinaComFalha: null }; })
    : Promise.resolve({ rotinasComFalha: 0, rotinaComFalha: null });

  // Boleto do Inter que o banco não confirmou, recusou ou tem em dobro (lib/financeiro/boleto-pedido): só na empresa com
  // a chave ligada; nunca derruba o sino
  const boletosAConferir = e.boletos && temFinanceiro
    ? contarBoletosAConferir(empresaId, agora).catch((err) => { console.error("[sino] boletos a conferir", err); return SEM_BOLETOS_A_CONFERIR; })
    : Promise.resolve(SEM_BOLETOS_A_CONFERIR);

  // LGPD: outro administrador gerou a exportação completa dos dados (nunca derruba o sino)
  const exportacaoCompleta = e.exportacaoCompleta
    ? contarExportacoesCompletas(empresaId, usuarioId, agora).catch((err) => { console.error("[sino] exportação completa", err); return SEM_EXPORTACAO_COMPLETA; })
    : Promise.resolve(SEM_EXPORTACAO_COMPLETA);

  // Cobrança C5: despesa possivelmente duplicada e receita de serviço sem NFS-e — no sino (na lista, fora do número
  // vermelho, como a fila A faturar) e no painel; nunca derrubam o sino
  const duplicadas = e.despesasDuplicadas && temFinanceiro
    ? contarDespesasDuplicadas(empresaId, semFolhaPara(quem ?? {})).catch((err) => { console.error("[sino] despesas duplicadas", err); return SEM_DESPESAS_DUPLICADAS; })
    : Promise.resolve(SEM_DESPESAS_DUPLICADAS);
  const semNfse = e.receitasSemNfse && temFinanceiro && temFiscal
    ? contarReceitasSemNfse(empresaId).catch((err) => { console.error("[sino] receita sem NFS-e", err); return SEM_RECEITAS_SEM_NFSE; })
    : Promise.resolve(SEM_RECEITAS_SEM_NFSE);

  // Atendimento WhatsApp (PR 5): os alarmes das conversas que esta pessoa vê na tela de Atendimento (módulo ligado)
  const contarWhatsapp = async () => (e.whatsapp && empresaTemModulo(desligados, "whatsapp")
    ? contarAlarmesWhatsapp(empresaId, papelNoAtendimento({ id: usuarioId, permissoes: quem?.permissoes ?? null, role: quem?.role }), agora)
    : SEM_ALARMES_WHATSAPP);
  // Só o painel, fora do número do sino. PEN-01: estas contagens rodavam uma depois da outra, depois de todas as
  // do sino; agora começam junto com elas
  const contarSoNoPainel = () => Promise.all([
    // PMOC B-2 (B5): as OS do PMOC atrasadas (a regra do documento e da lista)
    painel && e.pmoc && temPmoc ? contarOsPmocAtrasadas(empresaId, agora) : { os: 0, planos: [] as string[] },
    // Anotações 01/12 (D): a ART (ou o item da múltipla) vencendo nos dias de aviso da empresa, e vencida
    painel && e.arts ? contarAvisosArt(empresaId, agora) : SEM_ARTS,
    // Projetos (O-1, PR B): as obras atrasadas, só com o módulo ligado
    painel && e.projetos && empresaTemModulo(desligados, "projetos") ? contarObrasAtrasadas(empresaId, agora) : { obras: 0, obraId: null },
    // Projetos (O-4, PR C): medição a emitir e aguardando aprovação
    painel && e.medicoesObra && empresaTemModulo(desligados, "projetos") ? contarMedicoesPendentes(empresaId, agora) : {},
    // Projetos (O-3, PR C): os avisos de custo da obra, para quem vê o custo
    painel && e.custoObra && empresaTemModulo(desligados, "projetos") ? contarAvisosDeCusto(empresaId, agora) : {},
    // Leva 05/12 (R2): cliente sem contato marcado para receber relatório, com OS concluída esperando o envio
    painel && e.relatorioSemContato ? contarRelatoriosSemContato(empresaId, agora, eo) : SEM_RELATORIOS_SEM_CONTATO,
    // OS a conferir: as OS da fila de conferência ainda não conferidas, no escopo de quem vê. Parte 5c: também no
    // sino (na lista, fora do número, como a fila A faturar)
    e.conferenciaMateriais && quem ? osPendentesConferencia(empresaId, quem).then((l) => l ?? []) : [],
    // Boletos A5: o certificado da integração bancária ligada (dias até vencer); nunca derruba o painel
    painel && e.certificadoBanco && temFinanceiro
      ? situacaoCertificadoDosBancos(empresaId, agora).then((s) => s?.dias ?? null).catch((err) => { console.error("[sino] certificado do banco", err); return null; })
      : null,
    // O certificado digital A1 (o da nota fiscal, em Dados fiscais): dias até vencer; sem certificado enviado, nada
    painel && e.certificadoDigital && temFiscal
      ? prisma.empresaFiscal.findUnique({ where: { empresaId }, select: { certificadoId: true, certificadoValidoAte: true } })
        .then((f) => (f?.certificadoId && f.certificadoValidoAte ? diasParaVencer(f.certificadoValidoAte, agora) : null))
        .catch((err) => { console.error("[sino] certificado digital", err); return null; })
      : null,
    // Licitações, fase 1: o documento da empresa vencendo nos dias de aviso dela, e vencido (só com o módulo ligado)
    painel && e.documentosEmpresa && empresaTemModulo(desligados, "documentosEmpresa") ? contarAvisosDocumentos(empresaId, agora) : {},
    // Proposta 5.4: o contrato com o fim da vigência nos dias de aviso da empresa, para quem renova (Contratos › Editar)
    painel && e.reajustes && temContratos ? contarContratosVencendo(empresaId, agora) : SEM_CONTRATOS_VENCENDO,
    // Anotação do Edione: os equipamentos com dado alterado em campo, a conferir (Conferir cadastro); nunca derruba o painel
    painel && e.cadastrosAConferir && empresaTemModulo(desligados, "equipamentos")
      ? contarCadastrosAConferir(empresaId).catch((err) => { console.error("[sino] cadastro a conferir", err); return SEM_CADASTROS_A_CONFERIR; })
      : SEM_CADASTROS_A_CONFERIR,
    // Retorno programado: a manutenção combinada chegando (Confirmar manutenção); nunca derruba o painel
    painel && e.retornos && empresaTemModulo(desligados, "retornos")
      ? contarRetornosAConfirmar(empresaId, agora).catch((err) => { console.error("[sino] retorno a confirmar", err); return SEM_RETORNOS_A_CONFIRMAR; })
      : SEM_RETORNOS_A_CONFIRMAR,
    // Licitações, PR C: cartão aberto com documento da empresa que vence antes da sessão (os dois módulos ligados)
    painel && e.licitacoesDocumentos && temLicitacoes && empresaTemModulo(desligados, "documentosEmpresa") ? contarDocumentosAntesDaSessao(empresaId, agora) : {},
    // Folha do mês sem gerar perto do dia do salário (módulo Custo de pessoal ligado); nunca derruba o painel
    painel && e.folha && empresaTemModulo(desligados, "folha")
      ? avisoDaFolha(empresaId, agora).catch((err) => { console.error("[sino] folha do mês", err); return null; })
      : null,
    // Local com plano ativo fora do contrato: quem decide o contrato (Contratos › Editar) e vê PMOC; nunca derruba o painel
    painel && e.reajustes && temContratos && e.pmoc && temPmoc
      ? contarLocaisFora(empresaId, agora).catch((err): ContagemLocaisFora => { console.error("[sino] local fora do contrato", err); return {}; })
      : ({} as ContagemLocaisFora),
  ] as const);

  // Estas esperavam todas as outras terminarem; saem junto com elas
  const periodoTodos = lerPeriodo(SP_CONTAS_VENCIDAS, agora, { permitirTodos: true });
  const contarForaDoNumero = () => Promise.all([
    // Mesa do RT: os meses devolvidos ao escritório e os que esperam o RT (só o painel; nunca derruba o painel)
    painel && e.pmoc && temPmoc
      ? pendenciasDaMesa(empresaId, quem?.tecnicoId ?? null, e.pmocEditar, agora).catch((err) => { console.error("[sino] mesa do RT", err); return {}; })
      : {},
    // Pedido da sessão App: o "Cheguei" que não avisou o cliente, sem "Ciente" (só o painel; nunca derruba o painel)
    painel && e.avisosChegada
      ? contarAvisosChegada(empresaId, eo).catch((err) => { console.error("[sino] aviso de chegada", err); return SEM_AVISOS_CHEGADA; })
      : SEM_AVISOS_CHEGADA,
    // Lacunas do Conta Azul (o "Painel da IA" avisa recebimentos e pagamentos em atraso): as contas vencidas, com a mesma
    // conta da lista no cartão "Vencidos" e o período "Todos" (o toque abre a lista assim). Quem vê as contas do dia vê
    // estas; ficam fora do número, como as do dia
    e.contasPagarHoje && temFinanceiro ? prisma.contaPagar.count({ where: whereListaPagar(empresaId, SP_CONTAS_VENCIDAS, periodoTodos, agora) }) : 0,
    e.contasReceberHoje && temFinanceiro ? prisma.contaReceber.count({ where: whereListaReceber(empresaId, SP_CONTAS_VENCIDAS, periodoTodos, agora) }) : 0,
  ] as const);

  const [contagensDoSino, whatsapp, soNoPainel, [mesaRt, avisosChegada, contasPagarVencidas, contasReceberVencidas]] = await Promise.all([Promise.all([
    e.prazos || e.comprasPendentes ? contarAlertasPrazos(empresaId, eo) : Promise.resolve(null),
    e.veiculos && temFrota ? contarAlertasVeiculos(empresaId) : Promise.resolve(null),
    e.boletos && temFinanceiro
      // Caçada da cobrança K-2: a mesma lista que o alerta abre (hrefBoletosPagosHoje): recebida hoje, pelo boleto pago,
      // sem a excluída e sem o recebimento com data futura
      ? prisma.contaReceber.count({ where: { empresaId, excluidaEm: null, status: "RECEBIDO", ...condBoletoPago(), ...condRecebidaNoPeriodo([{ gte: inicioHoje, lt: hojeDiaCivil(agora, 1) }]) } })
      : Promise.resolve(0),
    // Cliente aprovou/recusou pelo link e ninguém abriu o orçamento ainda (lib/orcamentos/ciclo)
    // (o mais recente vai no link quando é um só: abrir o orçamento é o que dá a resposta por vista)
    e.orcamentos && temOrcamentos
      ? Promise.all([prisma.orcamento.count({ where: whereRespondidos }), prisma.orcamento.findFirst({ where: whereRespondidos, orderBy: { atualizadoEm: "desc" }, select: { id: true } })])
      : Promise.resolve([0, null] as const),
    // Novos leads do site (calculadora de BTU) nas últimas 24h — o sino não deixa o lead passar
    // despercebido (um só: o orçamento dele; mais: /leads-site?status=novos). Mesma permissão de ver orçamentos.
    // (Loja de Módulos: com Orçamentos desligado o lead continua sendo GUARDADO — decisão 3 —, só não avisa;
    // QA-06: sem o módulo "Leads do site" também não avisa)
    e.orcamentos && temLeadsSite
      ? Promise.all([
        prisma.orcamento.count({ where: whereLeads }),
        prisma.orcamento.findFirst({ where: whereLeads, orderBy: { criadoEm: "desc" }, select: { id: true } }),
      ])
      : Promise.resolve([0, null] as const),
    // Chegou NF num pedido de compra que ESTE usuário pediu e ele ainda não abriu (Compras 2/2).
    // Não depende de permissão: quem pediu sempre vê o próprio pedido (lib/compras/pedido podeVerPedido).
    prisma.pedidoCompraInterno.findMany({
      where: { empresaId, solicitanteId: usuarioId, nfVinculadaEm: { not: null }, nfVistaEm: null },
      select: { id: true }, orderBy: { nfVinculadaEm: "desc" },
    }),
    // NFS-e: autorizada/rejeitada que ninguém viu e nota parada há 30 min (Financeiro › Fiscal)
    e.fiscal && temFiscal ? avisosNfse(empresaId) : Promise.resolve(SEM_NFSE),
    // D7: faturamento automático de contrato que falhou 3× ou parou numa pendência (Financeiro › Medições)
    e.medicoes && temFinanceiro ? contarAtencaoFaturamento(empresaId) : Promise.resolve(0),
    // PR4 (D8): contrato fez aniversário e o reajuste espera alguém aplicar/adiar/dispensar (Contratos › Editar)
    e.reajustes && temContratos ? contarReajustesPendentes(empresaId) : Promise.resolve(0),
    // E4.1: OS viva com material ainda não separado (fila "A separar") — só para quem tem Estoque › Separar material
    e.separacao && temEstoque ? contarFilaSeparacao(empresaId, eo) : Promise.resolve(0),
    // E4.3: OS com sobra separada a devolver (ou cancelada com material reservado) — mesma permissão
    e.separacao && temEstoque ? contarFilaDevolucao(empresaId, eo) : Promise.resolve(0),
    // PMOC perto de expirar (antecedência da empresa) e expirado, menos os que já tiveram ciência (PMOC › Visualizar)
    e.pmoc && temPmoc ? contarAvisosPmoc(empresaId) : Promise.resolve({ pmocsVencendo: 0, pmocsExpirados: 0 }),
    // Aceite do cliente: confirmou pelo link (ou assinou com o técnico) e ninguém do escritório abriu a OS
    // ainda — as ressalvas à parte. Só para quem vê OS; o técnico, só das OS em que tem atividade
    // A nota baixa (até 2 estrelas) vira aviso próprio do escritório, com o link para a OS (lib/alertas/sino)
    e.aceites ? avisosDeAceite(empresaId, filtroTecnico, { separarNotaBaixa: e.notaBaixa, escopo: eo }) : Promise.resolve(SEM_AVISOS_DE_ACEITE),
    // Admissão assinada esperando ir para o contador (Equipe › Admissões)
    e.admissoes && empresaTemModulo(desligados, "admissao") ? Promise.all([contarAdmissoesAssinadas(empresaId), contarExperiencias(empresaId, agora)]).then(([a, f]) => ({ ...a, ...f }))
      : Promise.resolve({ admissoesAssinadas: 0, admissaoAssinadaId: null, fimExperiencia: 0, fimExperienciaId: null }),
    // App do técnico: material usado em campo deixou o produto com saldo negativo (o técnico não trava; o escritório confere)
    e.estoqueNegativoCampo && temEstoque
      ? prisma.produto.count({ where: { empresaId, ativo: true, controlaEstoque: true, saldo: { lt: 0 }, materiaisCampo: { some: { removidoEm: null, criadoEm: { gte: new Date(agora.getTime() - DIAS_USO_CAMPO_SINO * 86_400_000) } } } } })
      : Promise.resolve(0),
    // App do técnico: atividade esquecida em andamento (passou do limite da empresa ou começou em outro dia)
    e.atividadesEsquecidas ? contarAtividadesEsquecidas(empresaId, agora, eo) : Promise.resolve({ atividadesEsquecidas: 0, atividadeEsquecidaOsId: null }),
    // App do técnico: comentário novo do campo numa OS que esta pessoa ainda não leu
    e.comentariosCampo ? contarComentariosNovos(empresaId, usuarioId, agora, { ordens: eo }) : Promise.resolve({ comentariosCampo: 0, comentarioCampoOsId: null }),
    // App do técnico: despesas de campo esperando aprovação
    // (quem aprova só pela permissão de equipes não aprova as próprias: elas não contam)
    e.despesasCampo && temFinanceiro
      ? colaboradoresQueNaoAprova({ id: usuarioId, empresaId, role: quem?.role, permissoes: quem?.permissoes }).then((nao) => contarDespesasPendentes(empresaId, nao)) : Promise.resolve(0),
    // OS em aberto sem técnico (lib/os/sem-tecnico): a mais antiga vai no link quando é uma só
    e.osSemTecnico
      ? Promise.all([prisma.ordemServico.count({ where: whereSemTecnico }), prisma.ordemServico.findFirst({ where: whereSemTecnico, orderBy: { criadoEm: "asc" }, select: { id: true } })])
      : Promise.resolve([0, null] as const),
    // Orçamentos enviados que vencem até o prazo do aviso: o que vence antes vai no link quando é um só
    verVencendo
      ? contarVencendo()
      : Promise.resolve([0, null] as const),
    // Contas do dia (só o painel): a mesma conta da lista com "Vence hoje" e período "Hoje"
    e.contasPagarHoje && temFinanceiro ? prisma.contaPagar.count({ where: whereListaPagar(empresaId, SP_CONTAS_HOJE, periodoHoje, agora) }) : Promise.resolve(0),
    e.contasReceberHoje && temFinanceiro ? prisma.contaReceber.count({ where: whereListaReceber(empresaId, SP_CONTAS_HOJE, periodoHoje, agora) }) : Promise.resolve(0),
    contarPedidos(),
    // D1: impedimentos em aberto (pausa por impedimento no app), visitas não concluídas esperando nova data e as atrasadas
    // que ficaram com uma equipe inativa
    e.impedimentos ? Promise.all([contarPausasDoSino(empresaId, eo), contarVisitasDaEquipeInativa(empresaId, agora, eo)]).then(([a, b]) => ({ ...a, ...b }))
      : Promise.resolve({ ...SEM_PAUSAS_NO_SINO, visitasEquipeInativa: 0, visitaEquipeInativaOsId: null }),
    // PJ4.2 (item 17): material de campo esperando a conferência (só entra na cobrança depois de conferido)
    e.materiaisConferir ? contarMateriaisAConferir(empresaId, eo) : Promise.resolve({ materiaisConferir: 0, materialConferirOsId: null as string | null }),
    // Colaborador com aviso obrigatório e sem notificações no celular (só o painel: é um estado, não uma tarefa do dia)
    e.semNotificacoes ? colaboradoresSemNotificacao(empresaId, agora) : Promise.resolve([]),
    // PMOC PR C (C3): o laudo da qualidade do ar vencendo e vencido (o atual de cada local com plano em vigor)
    e.pmoc && temPmoc ? contarAvisosLaudo(empresaId, agora) : Promise.resolve(SEM_LAUDOS),
    // Decisão 2 do PR C: local com plano vigente e nenhum laudo (só o painel: fora do número do sino)
    e.pmoc && temPmoc ? contarLocaisSemLaudo(empresaId, agora) : Promise.resolve(SEM_LOCAIS_SEM_LAUDO),
    // PMOC: ocorrência automática nova (o escritório ainda não mexeu) de gravidade Alta ou Crítica
    e.pmoc && temPmoc ? contarOcorrenciasNovas(empresaId) : Promise.resolve(SEM_OCORRENCIAS_NOVAS),
    // Fatura que o cliente aprovou (link ou portal, com o nome de quem assinou) e a empresa ainda não emitiu a nota
    e.medicoes && temFinanceiro
      ? Promise.all([prisma.medicao.count({ where: whereFaturasAprovadas }), prisma.medicao.findFirst({ where: whereFaturasAprovadas, orderBy: { dataAprovacao: "desc" }, select: { id: true } })])
      : Promise.resolve([0, null] as const),
    // Licitações (fase 1, PR C): data crítica que passou sem concluir e a que chega em até 3 dias (a sessão também)
    e.licitacoes && temLicitacoes ? contarAvisosDatas(empresaId, agora) : Promise.resolve(SEM_DATAS),
  ]), contarWhatsapp(), contarSoNoPainel(), contarForaDoNumero()]);
  const [prazosBrutos, veiculosBrutos, boletosPagos, respondidos, leads, nfsDoPedido, nfse, faturamentoContratos, reajustesContrato, separacoesPendentes, devolucoesPendentes, pmoc, aceites, admissoes, estoqueNegativoCampo, esquecidas, comentarios, despesasCampo, semTecnico, vencendo, contasPagarHoje, contasReceberHoje, pedidos, pausasSino, materiaisCampo, semNotificacao, laudos, semLaudo, ocorrenciasNovas, faturasDoCliente, datasLicitacao] = contagensDoSino;
  const [pmocAtrasadas, arts, obrasAtrasadas, medicoesObra, custoObra, relatorioSemContato, pendentesConferencia, certificadoBancoDias, certificadoDigitalDias, documentosEmpresa, contratosVencendo, cadastrosAConferir, retornosAConfirmar, documentosAntesDaSessao, folhaAGerar, locaisForaDoContrato] = soNoPainel;
  const [pedidosAguardando, pedidosAtrasados, pedidosConferir] = pedidos;

  const verOrdens = e.prazos, verCompras = e.comprasPendentes;
  const prazos = {
    prazosVencidos: verOrdens ? prazosBrutos?.prazosVencidos ?? 0 : 0,
    etapasVencendoHoje: verOrdens ? prazosBrutos?.etapasVencendoHoje ?? 0 : 0,
    atendimentosAtraso: verOrdens ? prazosBrutos?.atendimentosAtraso ?? 0 : 0,
    chamadosPortal: verOrdens ? prazosBrutos?.chamadosPortal ?? 0 : 0,
    chamadosUrgentes: verOrdens ? prazosBrutos?.chamadosUrgentes ?? 0 : 0,
    chamadoPortalId: verOrdens ? prazosBrutos?.chamadoPortalId ?? null : null,
    atendimentoVencendo: verOrdens ? prazosBrutos?.atendimentoVencendo ?? 0 : 0,
    atendimentoEstourado: verOrdens ? prazosBrutos?.atendimentoEstourado ?? 0 : 0,
    pedidosPendentes: verCompras ? prazosBrutos?.pedidosPendentes ?? 0 : 0,
  };
  const veiculos = veiculosBrutos ? semDiasAviso(veiculosBrutos) : SEM_VEICULOS;
  const [osSemTecnico, osSemTecnicoMaisAntiga] = semTecnico;
  const [orcamentosVencendo, orcamentoVencendoPrimeiro] = vencendo;
  const [orcamentosRespondidos, orcamentoRespondidoMaisRecente] = respondidos;
  const [leadsSite, leadSiteMaisRecente] = leads;

  const contagem = {
    ...prazos,
    ...veiculos,
    boletosPagos,
    orcamentosRespondidos,
    orcamentoRespondidoId: orcamentoRespondidoMaisRecente?.id ?? null,
    leadsSite,
    leadSiteId: leadSiteMaisRecente?.id ?? null,
    nfPedidos: nfsDoPedido.length,
    nfPedidoId: nfsDoPedido[0]?.id ?? null,
    ...nfse,
    faturasAprovadas: faturasDoCliente[0],
    faturaAprovadaId: faturasDoCliente[1]?.id ?? null,
    faturamentoContratos,
    reajustesContrato,
    separacoesPendentes,
    devolucoesPendentes,
    ...pmoc,
    ...laudos,
    ...ocorrenciasNovas,
    ...aceites,
    ...admissoes,
    estoqueNegativoCampo,
    ...esquecidas,
    ...pausasSino,
    ...comentarios,
    despesasCampo,
    osSemTecnico,
    osSemTecnicoId: osSemTecnicoMaisAntiga?.id ?? null,
    orcamentosVencendo,
    orcamentoVencendoId: orcamentoVencendoPrimeiro?.id ?? null,
    // O sino: OS esperando o pedido do cliente há mais que os dias da empresa (Configurações › Orçamentos e propostas)
    pedidosAtrasados: pedidosAtrasados.pedidosAtrasados,
    pedidoAtrasadoOsId: pedidosAtrasados.pedidoAtrasadoOsId,
    diasAlertaPedido: pedidosAtrasados.diasAlertaPedido,
    // PC-2: pedidos de compra anexados pelo comprador no portal, esperando a conferência do escritório
    pedidosConferir: pedidosConferir.pedidosConferir,
    pedidoConferirId: pedidosConferir.pedidoConferirId,
    pedidoConferirOsId: pedidosConferir.pedidoConferirOsId,
    pedidoConferirOrcamentoId: pedidosConferir.pedidoConferirOrcamentoId,
    ...materiaisCampo,
    ...whatsapp,
    ...datasLicitacao,
    ...(await aFazer),
    ...(await descontosAAprovar),
    ...(await ocorrenciasComigo),
    ...(await filaFaturar),
    faturasAuto: await faturasAuto,
    ...(await duplicadas),
    ...(await semNfse),
    ...(await rotinas),
    ...(await exportacaoCompleta),
    ...(await boletosAConferir),
  };
  const conferenciaMateriais = { materiaisAConferir: pendentesConferencia.length, materialAConferirOsId: pendentesConferencia.length === 1 ? pendentesConferencia[0] : null };
  // O total do sino (lidos ou não): os avisos de lib/alertas/lidos › AVISOS_DO_NUMERO; as contas do dia
  // ficam fora (são rotina de todo dia; o painel as mostra)
  return {
    ...contagem, ...conferenciaMateriais, total: totalDoSino(contagem),
    // Só o painel: as contas do dia e as OS que esperam o pedido do cliente (todas, com o R$ parado)
    foraDoNumero: {
      contasPagarHoje, contasReceberHoje, contasPagarVencidas, contasReceberVencidas, pedidosAguardando: pedidosAguardando.quantidade, pedidosAguardandoTotal: pedidosAguardando.total,
      semNotificacoes: semNotificacao.length, semNotificacaoTecnicoId: semNotificacao.length === 1 ? semNotificacao[0].tecnicoId : null,
      pmocOsAtrasadas: pmocAtrasadas.os, pmocAtrasadoId: pmocAtrasadas.planos.length === 1 ? pmocAtrasadas.planos[0] : null,
      ...mesaRt,
      obrasAtrasadas: obrasAtrasadas.obras, obraAtrasadaId: obrasAtrasadas.obraId,
      ...medicoesObra,
      ...custoObra,
      ...semLaudo,
      ...arts,
      ...relatorioSemContato,
      ...avisosChegada,
      certificadoBancoDias,
      certificadoDigitalDias,
      ...documentosEmpresa,
      ...contratosVencendo,
      ...locaisForaDoContrato,
      ...cadastrosAConferir,
      ...retornosAConfirmar,
      ...documentosAntesDaSessao,
      ...(folhaAGerar && { folhaAGerar }),
    },
  };
}

export type ContagemSino = Awaited<ReturnType<typeof contarSino>>;
