/**
 * Os valores com que a empresa NASCE (os @default do banco), para o "Voltar ao padrão" das telas de Configurações. O teste
 * tests/unit/voltar-ao-padrao compara cada um com o prisma/schema.prisma: mudar lá sem mudar aqui quebra o teste.
 */
export const PADRAO_CADASTRO_CLIENTES = {
  clienteEmailObrigatorio: false, clienteWhatsappObrigatorio: false, clienteTelefoneObrigatorio: false, clienteCepObrigatorio: false, clienteExigirUnidade: false,
} as const;

export const PADRAO_REGRAS_OS = {
  osAndamentoAoVivo: true, aceitePedirAvaliacao: true, osExigirPrestacaoMaterial: false, osPrevistoDoOrcamento: true, garantiaServicoDias: 90,
} as const;

export const PADRAO_MATERIAIS_CAMPO = {
  conferirMateriais: true, conferenciaQuais: "TODAS", faturarEsperaConferencia: true, materiaisToleranciaPct: 50, controlarEstoqueVeiculo: false,
  bloquearEstoqueNegativo: false, aprovarInventario: false,
} as const;

/** Os prazos de aviso (Etapas com prazo): a garantia do equipamento, a da obra, a medição fora da faixa e os documentos do veículo */
export const PADRAO_PRAZOS_AVISO = { garantiaEquipamentoAvisoDias: 30, garantiaObraAvisoDias: 30, foraDaFaixaDias: 30, veiculoAvisoDias: 30 } as const;

/** O portal: a cor, a logo e a mensagem nascem vazias (a cor do Frivo, a logo da empresa, sem mensagem) */
export const PADRAO_PORTAL = { portalAceiteObrigatorio: false, preventivaToleranciaDias: 0, portalVideosPorChamado: 5, portalVideosPorDia: 10 } as const;

export const PADRAO_ORCAMENTO = {
  orcamentoValidadeDias: 10, orcamentoGarantiaServico: "90 dias", orcamentoGarantiaPecas: "Conforme garantia do fabricante", orcamentoMostrarMateriais: true, orcamentoCobrancaMateriais: "INCLUSO",
  pedidoClienteDiasAlerta: 7, pedidoLembretesAtivo: true, orcamentoPendenciaDias: 2, aprovacaoGeraOs: true, aprovacaoGeraCobranca: true, orcamentoPagamentoNoLink: true,
} as const;

export const PADRAO_ENCARGOS = { boletoMultaPercentual: 2, boletoJurosMesPercentual: 1, pixMultaPercentual: 2, pixJurosMesPercentual: 1 } as const;
export const PADRAO_REGUA = { reguaCobrancaAtiva: false, reguaCobrancaMaxEnvios: 4 } as const;
export const PADRAO_CONTRATO = { contratoAvisoDias: 60 } as const;
export const PADRAO_FATURAR_MES = { faturarMesCorte: 10, faturarMesAuto: false, faturarMesDia: 5 } as const;
export const PADRAO_APROVAR_PAGAMENTO = { pagarExigeAprovacao: false } as const;

export const PADRAO_AGENDA = { agendaHoraPadrao: "08:00", agendaFolgaMin: 30, agendaAlmocoInicio: "12:00", agendaAlmocoFim: "13:00" } as const;

/** Os avisos e lembretes por e-mail (EmailConfig). A conexão, o remetente e o "E-mails ativos" ficam como estão */
export const PADRAO_AVISOS_EMAIL = {
  notifBoletoEmitido: false, notifConfirmacaoPagamento: false,
  lembreteOrcNaoRespondido: false, lembreteOrcVencendo: false, lembreteOrcVencido: false, lembreteOrcAprovadoSemOs: false, pararSeVisualizado: true,
  diasLembreteOrcamento: 3, diasLembreteOrcamentoVencendo: 3, diasAposAprovacaoSemOs: 5, maxLembretesOrcamento: 3,
} as const;

/** Comissões › Pagamento. Os tipos de OS de retorno e os tetos são cadastro da empresa: ficam como estão */
export const PADRAO_COMISSOES = {
  comissaoQuando: "RECEBIMENTO", comissaoLiquidaImpostos: false, comissaoVencimentoTipo: "DIA_UTIL", comissaoVencimentoDia: 5,
  comissaoExecutorQuando: "CONCLUSAO_OS", comissaoRetornoDias: 30, comissaoRenovacaoGera: false,
} as const;

/** Os prazos da admissão digital (AdmissaoConfig). A lista de documentos volta à do sistema; o contrato e as orientações ficam */
export const PADRAO_ADMISSAO = { validadeDias: 7, experienciaDias: 45, experienciaProrrogacaoDias: 45, assinaturaReforcada: false } as const;
