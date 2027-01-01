/**
 * LGPD: o destino de cada tabela no fim do prazo do encerramento. Só CLASSIFICA; nada aqui apaga.
 *  - GUARDA: documento e registro fiscal, com o prazo e a base legal escritos;
 *  - DECIDIR: há dúvida jurídica (folha, contábil, contrato, responsabilidade técnica…). Fica guardado até a decisão;
 *  - APAGA: cadastro, contato, conversa, foto, acesso e o resto da operação.
 * Tabela que não está em nenhuma lista cai em DECIDIR: tabela nova nunca entra na exclusão sem alguém olhar.
 */
import { Prisma } from "@prisma/client";
import { condicaoDaEmpresa, nomeTabela } from "@/lib/exportacao/completa";

export type Destino = "GUARDA" | "DECIDIR" | "APAGA";
export const ROTULO_DESTINO: Record<Destino, string> = { GUARDA: "Guardar por lei", DECIDIR: "A decidir", APAGA: "Apagar" };

/** CTN: a decadência conta do 1º dia do ano seguinte (art. 173, I), e o documento fica até a prescrição (art. 195, parágrafo único) */
export const PRAZO_FISCAL_ANOS = 5;
export const BASE_FISCAL = `Guardar ${PRAZO_FISCAL_ANOS} anos, contados de 1º de janeiro do ano seguinte ao da nota (CTN, arts. 173, 174 e 195)`;

const GUARDA = [
  "Empresa", "EmpresaFiscal", "NotaFiscal", "NotaFiscalItem", "NotaFiscalEvento", "NotaFiscalProduto", "NotaFiscalProdutoItem", "NotaFiscalProdutoEvento",
  "NotaFiscalProdutoCce", "NfeSerie", "NotaCompra", "NotaCompraItem", "NotaRecebida", "MedicaoNf",
];

const DECIDIR: Record<string, string[]> = {
  "Folha e registro trabalhista: prazo a confirmar (CLT, FGTS e previdência)": [
    "Tecnico", "ColaboradorFolha", "FolhaSnapshot", "FolhaLancamento", "FolhaContracheque", "FolhaCodigoContador", "ColaboradorPagamentoEvento", "ColaboradorDocumento", "ColaboradorDependente", "Admissao",
    "DocumentoEmitido", "DocumentoLote", "AssinaturaProva", "AssinaturaVisto", "TecnicoAssinatura", "ModeloEncargos", "Cargo", "Comissao", "ComissaoLancamento", "DesempenhoFechamento", "DesempenhoFechamentoLinha",
  ],
  "Escrituração contábil e financeira: prazo a confirmar (Código Civil, art. 1.194)": [
    "ContaReceber", "ContaReceberRecebimento", "ContaReceberEvento", "ContaReceberAnexo", "ContaReceberRateio", "ContaReceberRateioCentro", "ContaPagar", "PagamentoContaPagar",
    "ContaPagarEvento", "ContaPagarAnexo", "ContaPagarRateio", "ContaPagarRateioCentro", "ContaBancaria", "TransferenciaConta", "TransferenciaContaAnexo", "ExtratoImportacao", "ExtratoItem", "Conciliacao",
    "CategoriaFinanceira", "CentroCusto", "DreGrupo", "Medicao", "MedicaoItem", "DespesaCampo", "DespesaCampoHistorico", "DespesaCampoFoto", "FaturamentoContratoExecucao",
    "PacoteContadorEnvio", "Fornecedor",
  ],
  "Contrato, aceite e proposta: prazo a confirmar (prescrição do Código Civil, arts. 205 e 206)": [
    "Contrato", "ContratoItem", "ContratoUnidade", "ContratoHistoricoStatus", "AnexoContrato", "ReajusteContrato", "Orcamento", "OrcamentoServico", "OrcamentoProduto", "OrcamentoDespesa",
    "OrcamentoMaterial", "OrcamentoEvento", "OrcamentoVersao", "OrcamentoAnexo", "OsAceite", "PedidoCliente", "Projeto", "ProjetoAditivo", "ProjetoAditivoItem", "ProjetoTermoEntrega",
    "ProjetoMedicao", "ProjetoMedicaoItem", "ProjetoDocumento", "Licitacao",
    "AssinaturaFrivo", "CobrancaFrivo", "NotaFrivo", "NotaFrivoAssinatura", "AssinaturaFrivoEvento", "CupomFrivoUso",
  ],
  "Responsabilidade técnica e qualidade do ar: prazo a confirmar (PMOC e ART)": [
    "Pmoc", "PmocEquipamento", "PmocAmbiente", "PmocCronograma", "PmocExecucao", "PmocHistorico", "PmocOcorrencia", "Art", "ArtItem", "LaudoQualidadeAr", "LaudoQualidadeArHistorico",
    "OrdemServico", "OsRegistroDepois", "AtividadeOs", "OsHistorico", "RelatorioOs", "Equipamento", "Unidade",
  ],
  "Prova do pedido e trilha de acesso: prazo a confirmar (LGPD, art. 16)": [
    "EmpresaEvento", "EmpresaEncerramento", "ExportacaoDados", "ExportacaoDadosDownload", "Usuario",
  ],
};

const APAGA = [
  "Cliente", "ClienteAlteracao", "AcessoPortalEvento", "ContatoCliente", "ContatoClienteLocal", "ComunicacaoPreferencia", "InteracaoCliente", "AnexoCliente",
  "WhatsappConta", "WhatsappConversa", "WhatsappMensagem", "WhatsappVinculo", "WhatsappLeitura", "WhatsappModelo", "WhatsappNumero", "WhatsappComando",
  "OsComentario", "OsComentarioAnexo", "OsComentarioExterno", "OsComentarioFoto", "OsComentarioLeitura", "ConversaLeitura", "ConversaLeituraCanal", "ConversaSetor", "ConversaSetorAtendente", "ConversaTransferencia",
  "FotoAtendimento", "ServicoAdicionalFoto", "OsAnexo", "AtividadePresente", "TecnicoPosicao", "AtividadeAviso", "ProjetoDiarioNota",
  "Veiculo", "VeiculoPedidoFotos", "VeiculoManutencao", "VeiculoDocumento", "FornecedorAnexo", "FornecedorContato",
  "ConviteAcesso", "TrocaEmailLogin", "RelatorioLink", "RelatorioEnvio", "RelatorioPdf", "RelatorioOsPdf", "DocumentacaoEnvio", "DocumentacaoEnvioItem", "DocumentacaoEnvioEvento", "EmailLog",
  "IntegracaoInter", "InterTesteEmissao", "IntegracaoBancaria", "EmailConfig", "EmailTemplate", "CobrancaLembrete", "PedidoClienteLembrete", "ArtEnvio", "ArtRenovacao", "PmocAviso",
  "PushSubscription", "PushEnvio", "PreferenciaUsuario", "SyncOperacao", "AppMetrica", "AppPrimeiroAcessoRegistro", "IaUso", "IaAutonomia", "IaMemoria", "IaMemoriaCorrecao",
  "OrcamentoIaDocumento", "OrcamentoIaDocumentoParte", "OrcamentoIaMensagem", "OrcamentoIaItem", "OrcamentoIaAjuste",
  "ExportacaoDadosParte", "ImportacaoLote", "ImportacaoLoteItem", "AgendamentoRelatorio", "EnvioRelatorioAgendado", "RelatorioPersonalizado",
  "RotinaExecucao", "RotinaEstado", "RotinaMarca",
];

const POR_MODELO = new Map<string, { destino: Destino; motivo: string }>([
  ...GUARDA.map((m) => [m, { destino: "GUARDA" as const, motivo: BASE_FISCAL }] as const),
  ...Object.entries(DECIDIR).flatMap(([motivo, l]) => l.map((m) => [m, { destino: "DECIDIR" as const, motivo }] as const)),
  ...APAGA.map((m) => [m, { destino: "APAGA" as const, motivo: "Dado pessoal ou de operação, sem obrigação de guarda identificada" }] as const),
]);
export const MOTIVO_SEM_CLASSE = "Tabela ainda não classificada: guardada até a conferência";
/** Todas as listas, para o teste (nome que não existe ou repetido) */
export const CLASSIFICADAS = [...GUARDA, ...Object.values(DECIDIR).flat(), ...APAGA];

export const destinoDe = (modelo: string) => POR_MODELO.get(modelo) ?? { destino: "DECIDIR" as const, motivo: MOTIVO_SEM_CLASSE };

export interface TabelaDoEncerramento { modelo: string; tabela: string; condicao: string; arquivos: string[]; destino: Destino; motivo: string }

/** Toda tabela com caminho até a empresa, com o destino. A que não tem (município, trava de rotina) não é da empresa. */
export function tabelasDoEncerramento(): TabelaDoEncerramento[] {
  return Prisma.dmmf.datamodel.models.flatMap((m) => {
    const condicao = condicaoDaEmpresa(m);
    if (!condicao) return [];
    // As colunas que apontam para um arquivo fora do banco
    const arquivos = m.fields.filter((f) => f.name === "chaveArquivo" || f.name === "chaveMiniatura").map((f) => f.dbName ?? f.name);
    return [{ modelo: m.name, tabela: nomeTabela(m), condicao, arquivos, ...destinoDe(m.name) }];
  });
}
