/**
 * GERADO por scripts/gerar-enums-navegador.mjs a partir do Prisma. Não editar à mão.
 *
 * Os enums do schema, com os mesmos valores do `@prisma/client`, num arquivo que não puxa o resto do cliente do
 * Prisma. Código que roda no navegador importa daqui: importar um enum de "@prisma/client" levava para o celular o
 * arquivo gerado inteiro (todos os campos de todos os modelos, ~42 KB com gzip) já na tela de login.
 */

export const AcaoLoteItem = {
  CRIADO: "CRIADO",
  ATUALIZADO: "ATUALIZADO",
} as const;
export type AcaoLoteItem = (typeof AcaoLoteItem)[keyof typeof AcaoLoteItem];

export const AlvoVinculoFormulario = {
  TIPO_OS: "TIPO_OS",
  TIPO_EQUIPAMENTO: "TIPO_EQUIPAMENTO",
} as const;
export type AlvoVinculoFormulario = (typeof AlvoVinculoFormulario)[keyof typeof AlvoVinculoFormulario];

export const AmbienteInter = {
  SANDBOX: "SANDBOX",
  PRODUCAO: "PRODUCAO",
} as const;
export type AmbienteInter = (typeof AmbienteInter)[keyof typeof AmbienteInter];

export const BoletoStatus = {
  PENDENTE: "PENDENTE",
  EMITIDO: "EMITIDO",
  PAGO: "PAGO",
  CANCELADO: "CANCELADO",
  VENCIDO: "VENCIDO",
} as const;
export type BoletoStatus = (typeof BoletoStatus)[keyof typeof BoletoStatus];

export const CanalComunicacao = {
  EMAIL: "EMAIL",
  WHATSAPP: "WHATSAPP",
  AMBOS: "AMBOS",
} as const;
export type CanalComunicacao = (typeof CanalComunicacao)[keyof typeof CanalComunicacao];

export const CanalNotificacao = {
  WHATSAPP: "WHATSAPP",
  EMAIL: "EMAIL",
  SISTEMA: "SISTEMA",
} as const;
export type CanalNotificacao = (typeof CanalNotificacao)[keyof typeof CanalNotificacao];

export const CobrancaMateriais = {
  INCLUSO: "INCLUSO",
  A_PARTE: "A_PARTE",
} as const;
export type CobrancaMateriais = (typeof CobrancaMateriais)[keyof typeof CobrancaMateriais];

export const ComportamentoFaturamento = {
  VENDA_A_PARTE: "VENDA_A_PARTE",
  INCLUSO_NO_SERVICO: "INCLUSO_NO_SERVICO",
} as const;
export type ComportamentoFaturamento = (typeof ComportamentoFaturamento)[keyof typeof ComportamentoFaturamento];

export const EscopoRelatorio = {
  ATIVIDADE: "ATIVIDADE",
  GERAL: "GERAL",
  MEDICAO_COMPLETA: "MEDICAO_COMPLETA",
} as const;
export type EscopoRelatorio = (typeof EscopoRelatorio)[keyof typeof EscopoRelatorio];

export const EstadoSeparacaoMaterial = {
  SEPARADO: "SEPARADO",
  CONSUMIDO: "CONSUMIDO",
  DEVOLVIDO: "DEVOLVIDO",
} as const;
export type EstadoSeparacaoMaterial = (typeof EstadoSeparacaoMaterial)[keyof typeof EstadoSeparacaoMaterial];

export const EtapaFaturamento = {
  MEDICAO: "MEDICAO",
  APROVACAO: "APROVACAO",
  NFSE: "NFSE",
  BOLETO: "BOLETO",
  CONCLUIDA: "CONCLUIDA",
} as const;
export type EtapaFaturamento = (typeof EtapaFaturamento)[keyof typeof EtapaFaturamento];

export const FaturamentoAdicionais = {
  SEPARADO: "SEPARADO",
  CONSOLIDADO: "CONSOLIDADO",
} as const;
export type FaturamentoAdicionais = (typeof FaturamentoAdicionais)[keyof typeof FaturamentoAdicionais];

export const FormaPagamento = {
  BOLETO: "BOLETO",
  PIX: "PIX",
  TRANSFERENCIA: "TRANSFERENCIA",
  DINHEIRO: "DINHEIRO",
  CARTAO: "CARTAO",
  CHEQUE: "CHEQUE",
} as const;
export type FormaPagamento = (typeof FormaPagamento)[keyof typeof FormaPagamento];

export const FrequenciaChecklist = {
  DIARIO: "DIARIO",
  SEMANAL: "SEMANAL",
  QUINZENAL: "QUINZENAL",
  MENSAL: "MENSAL",
} as const;
export type FrequenciaChecklist = (typeof FrequenciaChecklist)[keyof typeof FrequenciaChecklist];

export const IndiceReajuste = {
  IPCA: "IPCA",
  IGPM: "IGPM",
  INPC: "INPC",
  PERCENTUAL_FIXO: "PERCENTUAL_FIXO",
} as const;
export type IndiceReajuste = (typeof IndiceReajuste)[keyof typeof IndiceReajuste];

export const MateriaisCampoContrato = {
  JUNTO_FATURA: "JUNTO_FATURA",
  A_PARTE: "A_PARTE",
  INCLUSO: "INCLUSO",
} as const;
export type MateriaisCampoContrato = (typeof MateriaisCampoContrato)[keyof typeof MateriaisCampoContrato];

export const MomentoFoto = {
  ANTES: "ANTES",
  DEPOIS: "DEPOIS",
} as const;
export type MomentoFoto = (typeof MomentoFoto)[keyof typeof MomentoFoto];

export const OperadorCondicaoFormulario = {
  IGUAL: "IGUAL",
  DIFERENTE: "DIFERENTE",
} as const;
export type OperadorCondicaoFormulario = (typeof OperadorCondicaoFormulario)[keyof typeof OperadorCondicaoFormulario];

export const OrigemCliente = {
  INDICACAO: "INDICACAO",
  GOOGLE: "GOOGLE",
  INSTAGRAM: "INSTAGRAM",
  FACEBOOK: "FACEBOOK",
  LINKEDIN: "LINKEDIN",
  PROSPECCAO_ATIVA: "PROSPECCAO_ATIVA",
  SITE: "SITE",
  OUTRO: "OUTRO",
} as const;
export type OrigemCliente = (typeof OrigemCliente)[keyof typeof OrigemCliente];

export const OrigemMaterialOrcamento = {
  SOLTO: "SOLTO",
  KIT: "KIT",
  AVULSO: "AVULSO",
} as const;
export type OrigemMaterialOrcamento = (typeof OrigemMaterialOrcamento)[keyof typeof OrigemMaterialOrcamento];

export const OrigemMovimentacaoEstoque = {
  COMPRA: "COMPRA",
  OS: "OS",
  AJUSTE: "AJUSTE",
  INVENTARIO: "INVENTARIO",
  ENTRADA_MANUAL: "ENTRADA_MANUAL",
} as const;
export type OrigemMovimentacaoEstoque = (typeof OrigemMovimentacaoEstoque)[keyof typeof OrigemMovimentacaoEstoque];

export const OrigemOS = {
  MANUAL: "MANUAL",
  RECORRENTE: "RECORRENTE",
  PORTAL_CLIENTE: "PORTAL_CLIENTE",
  WHATSAPP: "WHATSAPP",
} as const;
export type OrigemOS = (typeof OrigemOS)[keyof typeof OrigemOS];

export const PerfilFaturamento = {
  COM_APROVACAO: "COM_APROVACAO",
  AUTOMATICO: "AUTOMATICO",
  FATURA_UNICA: "FATURA_UNICA",
} as const;
export type PerfilFaturamento = (typeof PerfilFaturamento)[keyof typeof PerfilFaturamento];

export const Periodicidade = {
  SEMANAL: "SEMANAL",
  QUINZENAL: "QUINZENAL",
  MENSAL: "MENSAL",
  BIMESTRAL: "BIMESTRAL",
  TRIMESTRAL: "TRIMESTRAL",
  SEMESTRAL: "SEMESTRAL",
  ANUAL: "ANUAL",
} as const;
export type Periodicidade = (typeof Periodicidade)[keyof typeof Periodicidade];

export const PeriodoRefNFSe = {
  MES_ANTERIOR_FATURAMENTO: "MES_ANTERIOR_FATURAMENTO",
  MES_FATURAMENTO: "MES_FATURAMENTO",
  MES_POSTERIOR_FATURAMENTO: "MES_POSTERIOR_FATURAMENTO",
  MES_ANTERIOR_VENCIMENTO: "MES_ANTERIOR_VENCIMENTO",
  MES_VENCIMENTO: "MES_VENCIMENTO",
} as const;
export type PeriodoRefNFSe = (typeof PeriodoRefNFSe)[keyof typeof PeriodoRefNFSe];

export const PeriodoVisita = {
  MES: "MES",
  TRIMESTRE: "TRIMESTRE",
  SEMESTRE: "SEMESTRE",
  ANO: "ANO",
} as const;
export type PeriodoVisita = (typeof PeriodoVisita)[keyof typeof PeriodoVisita];

export const Plano = {
  BASICO: "BASICO",
  PROFISSIONAL: "PROFISSIONAL",
  ENTERPRISE: "ENTERPRISE",
} as const;
export type Plano = (typeof Plano)[keyof typeof Plano];

export const Prioridade = {
  BAIXA: "BAIXA",
  NORMAL: "NORMAL",
  ALTA: "ALTA",
  URGENTE: "URGENTE",
  CRITICO: "CRITICO",
} as const;
export type Prioridade = (typeof Prioridade)[keyof typeof Prioridade];

export const ReferenciaNfse = {
  CORRENTE: "CORRENTE",
  ANTERIOR: "ANTERIOR",
} as const;
export type ReferenciaNfse = (typeof ReferenciaNfse)[keyof typeof ReferenciaNfse];

export const RegimeContratacao = {
  CLT: "CLT",
  PJ: "PJ",
  DIARISTA: "DIARISTA",
  AUTONOMO: "AUTONOMO",
} as const;
export type RegimeContratacao = (typeof RegimeContratacao)[keyof typeof RegimeContratacao];

export const ResponsavelPrazo = {
  COMPRADOR: "COMPRADOR",
  GESTOR: "GESTOR",
  TECNICO: "TECNICO",
  CLIENTE: "CLIENTE",
} as const;
export type ResponsavelPrazo = (typeof ResponsavelPrazo)[keyof typeof ResponsavelPrazo];

export const RespostaChecklist = {
  OK: "OK",
  ATENCAO: "ATENCAO",
  NAO_SE_APLICA: "NAO_SE_APLICA",
} as const;
export type RespostaChecklist = (typeof RespostaChecklist)[keyof typeof RespostaChecklist];

export const Role = {
  SUPER_ADMIN: "SUPER_ADMIN",
  ADMIN: "ADMIN",
  GERENTE: "GERENTE",
  OPERADOR: "OPERADOR",
  TECNICO: "TECNICO",
} as const;
export type Role = (typeof Role)[keyof typeof Role];

export const Segmento = {
  INDUSTRIA: "INDUSTRIA",
  COMERCIO: "COMERCIO",
  SAUDE: "SAUDE",
  EDUCACAO: "EDUCACAO",
  HOTELARIA: "HOTELARIA",
  ALIMENTACAO: "ALIMENTACAO",
  CORPORATIVO: "CORPORATIVO",
  RESIDENCIAL: "RESIDENCIAL",
  OUTRO: "OUTRO",
} as const;
export type Segmento = (typeof Segmento)[keyof typeof Segmento];

export const SituacaoChecklistDiario = {
  FEITO: "FEITO",
  NAO_VAI_USAR: "NAO_VAI_USAR",
} as const;
export type SituacaoChecklistDiario = (typeof SituacaoChecklistDiario)[keyof typeof SituacaoChecklistDiario];

export const SituacaoFaturamento = {
  PENDENTE: "PENDENTE",
  AGUARDANDO: "AGUARDANDO",
  PENDENCIA: "PENDENCIA",
  FALHA: "FALHA",
  CONCLUIDA: "CONCLUIDA",
  CANCELADA: "CANCELADA",
} as const;
export type SituacaoFaturamento = (typeof SituacaoFaturamento)[keyof typeof SituacaoFaturamento];

export const SituacaoReajuste = {
  APLICADO: "APLICADO",
  DISPENSADO: "DISPENSADO",
} as const;
export type SituacaoReajuste = (typeof SituacaoReajuste)[keyof typeof SituacaoReajuste];

export const StatusAtividade = {
  AGENDADA: "AGENDADA",
  EM_ANDAMENTO: "EM_ANDAMENTO",
  CONCLUIDA: "CONCLUIDA",
  CANCELADA: "CANCELADA",
} as const;
export type StatusAtividade = (typeof StatusAtividade)[keyof typeof StatusAtividade];

export const StatusChecklist = {
  PENDENTE: "PENDENTE",
  CONCLUIDO: "CONCLUIDO",
  COM_ALERTAS: "COM_ALERTAS",
} as const;
export type StatusChecklist = (typeof StatusChecklist)[keyof typeof StatusChecklist];

export const StatusCobrancaAdicional = {
  A_AVALIAR: "A_AVALIAR",
  COBRAR: "COBRAR",
  NAO_COBRAR: "NAO_COBRAR",
} as const;
export type StatusCobrancaAdicional = (typeof StatusCobrancaAdicional)[keyof typeof StatusCobrancaAdicional];

export const StatusColaborador = {
  ATIVO: "ATIVO",
  INATIVO: "INATIVO",
  FERIAS: "FERIAS",
  AFASTADO: "AFASTADO",
} as const;
export type StatusColaborador = (typeof StatusColaborador)[keyof typeof StatusColaborador];

export const StatusContaPagar = {
  PENDENTE: "PENDENTE",
  PAGO_PARCIAL: "PAGO_PARCIAL",
  PAGO_TOTAL: "PAGO_TOTAL",
  VENCIDO: "VENCIDO",
  CANCELADO: "CANCELADO",
} as const;
export type StatusContaPagar = (typeof StatusContaPagar)[keyof typeof StatusContaPagar];

export const StatusContaReceber = {
  PREVISTO: "PREVISTO",
  A_RECEBER: "A_RECEBER",
  RECEBIDO: "RECEBIDO",
  CANCELADO: "CANCELADO",
  ATRASADO: "ATRASADO",
  PARCELADO: "PARCELADO",
  PERDA: "PERDA",
  RENEGOCIADO: "RENEGOCIADO",
} as const;
export type StatusContaReceber = (typeof StatusContaReceber)[keyof typeof StatusContaReceber];

export const StatusContrato = {
  ATIVO: "ATIVO",
  SUSPENSO: "SUSPENSO",
  ENCERRADO: "ENCERRADO",
  CANCELADO: "CANCELADO",
  VENCIDO: "VENCIDO",
  AGUARDANDO_ASSINATURA: "AGUARDANDO_ASSINATURA",
  EM_RENOVACAO: "EM_RENOVACAO",
} as const;
export type StatusContrato = (typeof StatusContrato)[keyof typeof StatusContrato];

export const StatusEmailLog = {
  ENVIADO: "ENVIADO",
  ERRO: "ERRO",
  ENTREGUE: "ENTREGUE",
} as const;
export type StatusEmailLog = (typeof StatusEmailLog)[keyof typeof StatusEmailLog];

export const StatusEquipe = {
  ATIVA: "ATIVA",
  INATIVA: "INATIVA",
} as const;
export type StatusEquipe = (typeof StatusEquipe)[keyof typeof StatusEquipe];

export const StatusFinanceiro = {
  ADIMPLENTE: "ADIMPLENTE",
  INADIMPLENTE: "INADIMPLENTE",
  EM_NEGOCIACAO: "EM_NEGOCIACAO",
  AGUARDANDO_VENCIMENTO: "AGUARDANDO_VENCIMENTO",
} as const;
export type StatusFinanceiro = (typeof StatusFinanceiro)[keyof typeof StatusFinanceiro];

export const StatusMedicao = {
  RASCUNHO: "RASCUNHO",
  ENVIADA: "ENVIADA",
  APROVADA: "APROVADA",
} as const;
export type StatusMedicao = (typeof StatusMedicao)[keyof typeof StatusMedicao];

export const StatusMedicaoFin = {
  RASCUNHO: "RASCUNHO",
  AGUARDANDO_APROVACAO: "AGUARDANDO_APROVACAO",
  APROVADA: "APROVADA",
  AGUARDANDO_PC: "AGUARDANDO_PC",
  PC_RECEBIDO: "PC_RECEBIDO",
  NF_EMITIDA: "NF_EMITIDA",
  BOLETO_GERADO: "BOLETO_GERADO",
  PAGO: "PAGO",
  CANCELADA: "CANCELADA",
} as const;
export type StatusMedicaoFin = (typeof StatusMedicaoFin)[keyof typeof StatusMedicaoFin];

export const StatusNotaCompra = {
  IMPORTADA: "IMPORTADA",
  CONCILIADA: "CONCILIADA",
  LANCADA: "LANCADA",
} as const;
export type StatusNotaCompra = (typeof StatusNotaCompra)[keyof typeof StatusNotaCompra];

export const StatusOS = {
  ABERTA: "ABERTA",
  AGUARDANDO_ATENDIMENTO: "AGUARDANDO_ATENDIMENTO",
  AGENDADA: "AGENDADA",
  EM_ANDAMENTO: "EM_ANDAMENTO",
  PAUSADA: "PAUSADA",
  AGUARDANDO_PECA: "AGUARDANDO_PECA",
  CONCLUIDA: "CONCLUIDA",
  CANCELADA: "CANCELADA",
} as const;
export type StatusOS = (typeof StatusOS)[keyof typeof StatusOS];

export const StatusOrcamento = {
  RASCUNHO: "RASCUNHO",
  ENVIADO: "ENVIADO",
  APROVADO: "APROVADO",
  REPROVADO: "REPROVADO",
  CANCELADO: "CANCELADO",
  CONVERTIDA: "CONVERTIDA",
} as const;
export type StatusOrcamento = (typeof StatusOrcamento)[keyof typeof StatusOrcamento];

export const StatusOsPrazo = {
  ATIVO: "ATIVO",
  CONCLUIDO: "CONCLUIDO",
  CANCELADO: "CANCELADO",
  ATRASADO: "ATRASADO",
} as const;
export type StatusOsPrazo = (typeof StatusOsPrazo)[keyof typeof StatusOsPrazo];

export const StatusPedidoCompra = {
  SOLICITADO: "SOLICITADO",
  COTANDO: "COTANDO",
  COMPRADO: "COMPRADO",
  ENTREGUE: "ENTREGUE",
  CANCELADO: "CANCELADO",
  PARCIAL: "PARCIAL",
  CONCLUIDO: "CONCLUIDO",
} as const;
export type StatusPedidoCompra = (typeof StatusPedidoCompra)[keyof typeof StatusPedidoCompra];

export const StatusPmoc = {
  RASCUNHO: "RASCUNHO",
  PUBLICADO: "PUBLICADO",
} as const;
export type StatusPmoc = (typeof StatusPmoc)[keyof typeof StatusPmoc];

export const StatusPrazoEtapa = {
  PENDENTE: "PENDENTE",
  EM_ANDAMENTO: "EM_ANDAMENTO",
  CONCLUIDA: "CONCLUIDA",
  ATRASADA: "ATRASADA",
} as const;
export type StatusPrazoEtapa = (typeof StatusPrazoEtapa)[keyof typeof StatusPrazoEtapa];

export const StatusRelatorio = {
  RASCUNHO: "RASCUNHO",
  ENVIADO: "ENVIADO",
  APROVADO: "APROVADO",
  REPROVADO: "REPROVADO",
} as const;
export type StatusRelatorio = (typeof StatusRelatorio)[keyof typeof StatusRelatorio];

export const StatusVeiculo = {
  ATIVO: "ATIVO",
  INATIVO: "INATIVO",
  MANUTENCAO: "MANUTENCAO",
} as const;
export type StatusVeiculo = (typeof StatusVeiculo)[keyof typeof StatusVeiculo];

export const TipoAdicional = {
  NENHUM: "NENHUM",
  INSALUBRIDADE: "INSALUBRIDADE",
  PERICULOSIDADE: "PERICULOSIDADE",
} as const;
export type TipoAdicional = (typeof TipoAdicional)[keyof typeof TipoAdicional];

export const TipoAtividade = {
  CRIACAO: "CRIACAO",
  ATUALIZACAO_STATUS: "ATUALIZACAO_STATUS",
  COMENTARIO: "COMENTARIO",
  AGENDAMENTO: "AGENDAMENTO",
  ATRIBUICAO_TECNICO: "ATRIBUICAO_TECNICO",
  TROCA_PECA: "TROCA_PECA",
  FOTO_ADICIONADA: "FOTO_ADICIONADA",
  ASSINATURA_COLETADA: "ASSINATURA_COLETADA",
  CONCLUSAO: "CONCLUSAO",
  CANCELAMENTO: "CANCELAMENTO",
  REABERTURA: "REABERTURA",
} as const;
export type TipoAtividade = (typeof TipoAtividade)[keyof typeof TipoAtividade];

export const TipoCampo = {
  TEXTO_CURTO: "TEXTO_CURTO",
  TEXTO_LONGO: "TEXTO_LONGO",
  NUMERO: "NUMERO",
  SIM_NAO: "SIM_NAO",
  MULTIPLA_ESCOLHA: "MULTIPLA_ESCOLHA",
  DATA: "DATA",
  FOTO: "FOTO",
  ASSINATURA: "ASSINATURA",
  SELECAO_UNICA: "SELECAO_UNICA",
  LISTA: "LISTA",
  HORA: "HORA",
  MULTIPLAS_IMAGENS: "MULTIPLAS_IMAGENS",
  TELEFONE: "TELEFONE",
  MOEDA: "MOEDA",
  EMAIL: "EMAIL",
  DOCUMENTO: "DOCUMENTO",
  OK_ATENCAO_NA: "OK_ATENCAO_NA",
  MEDICAO: "MEDICAO",
} as const;
export type TipoCampo = (typeof TipoCampo)[keyof typeof TipoCampo];

export const TipoComunicacao = {
  ORDENS: "ORDENS",
  ORCAMENTOS: "ORCAMENTOS",
  FINANCEIRO: "FINANCEIRO",
} as const;
export type TipoComunicacao = (typeof TipoComunicacao)[keyof typeof TipoComunicacao];

export const TipoContato = {
  FINANCEIRO: "FINANCEIRO",
  OPERACIONAL: "OPERACIONAL",
  TECNICO: "TECNICO",
  DIRETORIA: "DIRETORIA",
  CONTRATUAL: "CONTRATUAL",
  OUTRO: "OUTRO",
} as const;
export type TipoContato = (typeof TipoContato)[keyof typeof TipoContato];

export const TipoContrato = {
  MANUTENCAO_PREVENTIVA: "MANUTENCAO_PREVENTIVA",
  MANUTENCAO_CORRETIVA: "MANUTENCAO_CORRETIVA",
  MANUTENCAO_COMPLETA: "MANUTENCAO_COMPLETA",
  INSTALACAO: "INSTALACAO",
  LOCACAO: "LOCACAO",
  ASSISTENCIA_TECNICA: "ASSISTENCIA_TECNICA",
} as const;
export type TipoContrato = (typeof TipoContrato)[keyof typeof TipoContrato];

export const TipoDesconto = {
  VALOR: "VALOR",
  PERCENTUAL: "PERCENTUAL",
} as const;
export type TipoDesconto = (typeof TipoDesconto)[keyof typeof TipoDesconto];

export const TipoDocumentoVeiculo = {
  CRLV: "CRLV",
  SEGURO: "SEGURO",
  IPVA: "IPVA",
  CNH_MOTORISTA: "CNH_MOTORISTA",
  OUTRO: "OUTRO",
} as const;
export type TipoDocumentoVeiculo = (typeof TipoDocumentoVeiculo)[keyof typeof TipoDocumentoVeiculo];

export const TipoEquipamento = {
  AR_CONDICIONADO_SPLIT: "AR_CONDICIONADO_SPLIT",
  AR_CONDICIONADO_JANELA: "AR_CONDICIONADO_JANELA",
  AR_CONDICIONADO_CENTRAL: "AR_CONDICIONADO_CENTRAL",
  AR_CONDICIONADO_PORTATIL: "AR_CONDICIONADO_PORTATIL",
  CHILLER: "CHILLER",
  TORRE_RESFRIAMENTO: "TORRE_RESFRIAMENTO",
  CAMARA_FRIA: "CAMARA_FRIA",
  CAMARA_CLIMATIZADA: "CAMARA_CLIMATIZADA",
  REFRIGERADOR_COMERCIAL: "REFRIGERADOR_COMERCIAL",
  CONGELADOR_COMERCIAL: "CONGELADOR_COMERCIAL",
  VRF: "VRF",
  FANCOIL: "FANCOIL",
  CONDENSADORA: "CONDENSADORA",
  EVAPORADORA: "EVAPORADORA",
  OUTRO: "OUTRO",
  PISO_TETO: "PISO_TETO",
  CASSETE: "CASSETE",
  SELF_CONTAINED: "SELF_CONTAINED",
} as const;
export type TipoEquipamento = (typeof TipoEquipamento)[keyof typeof TipoEquipamento];

export const TipoEquipe = {
  CAMPO: "CAMPO",
  ADMINISTRATIVO: "ADMINISTRATIVO",
} as const;
export type TipoEquipe = (typeof TipoEquipe)[keyof typeof TipoEquipe];

export const TipoInteracao = {
  LIGACAO: "LIGACAO",
  VISITA: "VISITA",
  EMAIL: "EMAIL",
  WHATSAPP: "WHATSAPP",
  REUNIAO: "REUNIAO",
} as const;
export type TipoInteracao = (typeof TipoInteracao)[keyof typeof TipoInteracao];

export const TipoItemChecklist = {
  OK_NOK: "OK_NOK",
  NIVEL: "NIVEL",
  TEXTO: "TEXTO",
  FOTO: "FOTO",
} as const;
export type TipoItemChecklist = (typeof TipoItemChecklist)[keyof typeof TipoItemChecklist];

export const TipoItemMedicao = {
  SERVICO: "SERVICO",
  PRODUTO: "PRODUTO",
} as const;
export type TipoItemMedicao = (typeof TipoItemMedicao)[keyof typeof TipoItemMedicao];

export const TipoItemOs = {
  SERVICO: "SERVICO",
  PRODUTO: "PRODUTO",
} as const;
export type TipoItemOs = (typeof TipoItemOs)[keyof typeof TipoItemOs];

export const TipoManutencaoVeiculo = {
  PREVENTIVA: "PREVENTIVA",
  CORRETIVA: "CORRETIVA",
  REVISAO: "REVISAO",
} as const;
export type TipoManutencaoVeiculo = (typeof TipoManutencaoVeiculo)[keyof typeof TipoManutencaoVeiculo];

export const TipoMedicao = {
  MENSAL_FIXO: "MENSAL_FIXO",
  ADICIONAL: "ADICIONAL",
  FATURA_UNICA: "FATURA_UNICA",
} as const;
export type TipoMedicao = (typeof TipoMedicao)[keyof typeof TipoMedicao];

export const TipoMotivoPausa = {
  IMPEDIMENTO: "IMPEDIMENTO",
  INTERVALO: "INTERVALO",
} as const;
export type TipoMotivoPausa = (typeof TipoMotivoPausa)[keyof typeof TipoMotivoPausa];

export const TipoMovimentacaoEstoque = {
  ENTRADA: "ENTRADA",
  SAIDA: "SAIDA",
  AJUSTE: "AJUSTE",
  DEVOLUCAO: "DEVOLUCAO",
  RESERVA: "RESERVA",
} as const;
export type TipoMovimentacaoEstoque = (typeof TipoMovimentacaoEstoque)[keyof typeof TipoMovimentacaoEstoque];

export const TipoOrcamento = {
  COMUM: "COMUM",
  PROPOSTA_CONTRATO: "PROPOSTA_CONTRATO",
} as const;
export type TipoOrcamento = (typeof TipoOrcamento)[keyof typeof TipoOrcamento];

export const TipoPerfilAcesso = {
  ADMINISTRADOR: "ADMINISTRADOR",
  SUPERVISOR: "SUPERVISOR",
  FINANCEIRO: "FINANCEIRO",
  TECNICO: "TECNICO",
  AUXILIAR: "AUXILIAR",
  PERSONALIZADO: "PERSONALIZADO",
  ADMINISTRATIVO: "ADMINISTRATIVO",
  CONTADOR: "CONTADOR",
} as const;
export type TipoPerfilAcesso = (typeof TipoPerfilAcesso)[keyof typeof TipoPerfilAcesso];

export const TipoPessoa = {
  FISICA: "FISICA",
  JURIDICA: "JURIDICA",
  ESTRANGEIRA: "ESTRANGEIRA",
} as const;
export type TipoPessoa = (typeof TipoPessoa)[keyof typeof TipoPessoa];

export const TipoPrecoTabela = {
  VALOR_FIXO: "VALOR_FIXO",
  DESCONTO_PERCENTUAL: "DESCONTO_PERCENTUAL",
} as const;
export type TipoPrecoTabela = (typeof TipoPrecoTabela)[keyof typeof TipoPrecoTabela];

export const TipoRelatorio = {
  PMOC: "PMOC",
  MANUTENCAO: "MANUTENCAO",
  MEDICAO: "MEDICAO",
} as const;
export type TipoRelatorio = (typeof TipoRelatorio)[keyof typeof TipoRelatorio];

export const TipoRespostaChecklist = {
  OK_ATENCAO_NA: "OK_ATENCAO_NA",
  MEDICAO: "MEDICAO",
} as const;
export type TipoRespostaChecklist = (typeof TipoRespostaChecklist)[keyof typeof TipoRespostaChecklist];

export const TipoServico = {
  INSTALACAO: "INSTALACAO",
  MANUTENCAO_PREVENTIVA: "MANUTENCAO_PREVENTIVA",
  MANUTENCAO_CORRETIVA: "MANUTENCAO_CORRETIVA",
  LIMPEZA: "LIMPEZA",
  RECARGA_GAS: "RECARGA_GAS",
  VISITA_TECNICA: "VISITA_TECNICA",
  GARANTIA: "GARANTIA",
  ORCAMENTO: "ORCAMENTO",
  DESMONTAGEM: "DESMONTAGEM",
  OUTRO: "OUTRO",
} as const;
export type TipoServico = (typeof TipoServico)[keyof typeof TipoServico];

export const TipoTabelaPreco = {
  PADRAO: "PADRAO",
  CONTRATO: "CONTRATO",
  PERSONALIZADA: "PERSONALIZADA",
} as const;
export type TipoTabelaPreco = (typeof TipoTabelaPreco)[keyof typeof TipoTabelaPreco];

export const TipoTecnico = {
  TECNICO_CAMPO: "TECNICO_CAMPO",
  RESPONSAVEL_TECNICO: "RESPONSAVEL_TECNICO",
  ADMINISTRATIVO: "ADMINISTRATIVO",
  MOTORISTA: "MOTORISTA",
  OUTRO: "OUTRO",
} as const;
export type TipoTecnico = (typeof TipoTecnico)[keyof typeof TipoTecnico];

export const TipoVeiculo = {
  CARRO: "CARRO",
  VAN: "VAN",
  MOTO: "MOTO",
  CAMINHAO: "CAMINHAO",
  OUTRO: "OUTRO",
} as const;
export type TipoVeiculo = (typeof TipoVeiculo)[keyof typeof TipoVeiculo];

export const TipoVencimento = {
  DIAS_APOS_FATURAMENTO: "DIAS_APOS_FATURAMENTO",
  DIA_FIXO_MES: "DIA_FIXO_MES",
} as const;
export type TipoVencimento = (typeof TipoVencimento)[keyof typeof TipoVencimento];

export const TratamentoFimSemana = {
  MANTER: "MANTER",
  ADIANTAR: "ADIANTAR",
  POSTERGAR: "POSTERGAR",
} as const;
export type TratamentoFimSemana = (typeof TratamentoFimSemana)[keyof typeof TratamentoFimSemana];

export const UsoProduto = {
  MATERIAL: "MATERIAL",
  PECA: "PECA",
} as const;
export type UsoProduto = (typeof UsoProduto)[keyof typeof UsoProduto];

export const VisibilidadeFormulario = {
  PUBLICO: "PUBLICO",
  INTERNO: "INTERNO",
} as const;
export type VisibilidadeFormulario = (typeof VisibilidadeFormulario)[keyof typeof VisibilidadeFormulario];
