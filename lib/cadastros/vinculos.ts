import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { ModeloCadastro } from "@/lib/cadastros/registro";

/**
 * Tudo o que aponta para um cadastro, lido do próprio schema: antes de EXCLUIR de vez, nenhuma tabela pode ter o id
 * dele. O impacto da inativação conta só o que interessa avisar (em geral, o que está ativo); aqui conta tudo, até o
 * histórico, porque excluir apagaria ou soltaria o vínculo. Tabela nova com chave para o cadastro entra sozinha.
 */

/** Os cadastros do motor e o local do cliente */
type ModeloComVinculo = ModeloCadastro | "unidade";

/** As linhas (o modelo, ou "Modelo.campo") que são do próprio cadastro (itens do kit, etapas do modelo): saem junto com ele e não contam como uso */
const PROPRIAS: Partial<Record<ModeloComVinculo, readonly string[]>> = {
  servico: ["ServicoMaterial", "ServicoMaterialEquipamento"],
  tabelaPreco: ["TabelaPrecoItem"],
  prazoTemplate: ["PrazoEtapaTemplate"],
  // O checklist do tipo sai com ele; já respondido em alguma OS, não (especificos.ts › usosDoPar). Iniciar uma visita guarda
  // qual checklist vale para cada tipo da empresa, com ou sem equipamento dele: essa marca sozinha não é uso
  tipoEquipamentoCustom: ["ChecklistTipoItem", "ChecklistModelo", "AtividadeChecklistModelo"],
  kitMaterial: ["KitMaterialItem"],
  // O kit que este produto representa (o uso dele é conferido à parte: especificos.ts › usosDoPar), as fotos e as conversões dele
  produto: ["KitMaterial", "ProdutoFoto", "ProdutoConversaoCompra"],
  // Os anexos e o histórico do local são do cadastro, como os do cliente
  unidade: ["ContatoClienteLocal", "UnidadeAnexo", "UnidadeAlteracao"],
  // Do próprio acesso da pessoa: o convite dela, as preferências, os aparelhos e o que ela já leu
  usuario: ["ConviteAcesso.usuarioId", "TrocaEmailLogin.usuarioId", "PreferenciaUsuario", "PushSubscription", "PushEnvio", "AppPrimeiroAcessoRegistro", "WhatsappLeitura", "ConversaLeitura.usuarioId", "ConversaLeituraCanal.usuarioId", "OsComentarioLeitura", "AppMetrica"],
};
/** Colunas que guardam o id sem chave estrangeira no banco */
const SEM_CHAVE: Partial<Record<ModeloComVinculo, readonly [modelo: string, campo: string, lista?: boolean][]>> = {
  produto: [["OrcamentoIaItem", "produtoId"], ["NotaFiscalProdutoItem", "produtoId"]],
  servico: [["OrcamentoIaItem", "servicoId"], ["Contrato", "servicosNFSeIds", true]],
  categoriaProduto: [["ContagemEstoque", "categoriaProdutoId"]],
  tipoOs: [["ContratoRecorrenciaLocal", "tipoOsId"], ["ChecklistModelo", "tiposOsIds", true]],
  // A nota guarda a natureza e a série só pelo id (sem chave estrangeira)
  naturezaOperacao: [["NotaFiscalProduto", "naturezaId"]],
  nfeSerie: [["NotaFiscalProduto", "serieId"]],
  localEstoque: [["MovimentacaoEstoque", "localId"], ["EstoqueTransferencia", "localId"]],
  unidade: [["ContratoRecorrenciaLocal", "unidadeId"]],
};

/**
 * O usuário é citado em mais de cem colunas sem chave (criadoPorId, usuarioId, conferidoPorId…): são achadas pelo nome,
 * lido do schema, para uma tabela nova entrar sozinha.
 */
const COLUNA_DE_USUARIO = /(usuario|autor|por|responsavel|criador|vendedor|solicitante)Id$/i;
function colunasSemChave(modelo: ModeloComVinculo): SemChave {
  if (modelo !== "usuario") return SEM_CHAVE[modelo] ?? [];
  return Prisma.dmmf.datamodel.models.flatMap((m) => {
    const comChave = new Set(m.fields.flatMap((f) => f.relationFromFields ?? []));
    return m.fields.filter((f) => f.kind === "scalar" && f.type === "String" && !comChave.has(f.name) && COLUNA_DE_USUARIO.test(f.name))
      .map((f) => [m.name, f.name, f.isList] as const);
  });
}

/** Nome de cada tabela para quem lê o aviso: [um, vários]. O que não estiver aqui soma em "outro registro" */
const NOMES: Record<string, [string, string]> = {
  AtividadeMaterial: ["material de atividade", "materiais de atividade"], AtividadeOs: ["atividade de OS", "atividades de OS"],
  AtividadePausa: ["pausa registrada", "pausas registradas"], Cliente: ["cliente", "clientes"],
  ChecklistModelo: ["modelo de checklist", "modelos de checklist"], ChecklistTipoItem: ["item de checklist", "itens de checklist"],
  ColaboradorFolha: ["colaborador", "colaboradores"], ComissaoRegra: ["regra de comissão", "regras de comissão"], ComissaoTeto: ["teto de comissão", "tetos de comissão"],
  ContaPagar: ["conta a pagar", "contas a pagar"], ContaPagarRecorrencia: ["despesa que se repete", "despesas que se repetem"],
  ContagemEstoque: ["contagem de estoque", "contagens de estoque"], ContagemEstoqueItem: ["item de contagem", "itens de contagem"],
  Contrato: ["contrato", "contratos"], ContratoItem: ["item de contrato", "itens de contrato"], ContratoRecorrenciaLocal: ["recorrência de contrato", "recorrências de contrato"],
  CotacaoCompra: ["cotação", "cotações"], Equipamento: ["equipamento", "equipamentos"],
  EstoqueTransferencia: ["transferência de estoque", "transferências de estoque"], EstoqueTransferenciaLocal: ["transferência entre locais", "transferências entre locais"], FormTypeMapping: ["vínculo de formulário", "vínculos de formulário"],
  FormularioTemplate: ["formulário", "formulários"], FormularioVinculo: ["vínculo de formulário", "vínculos de formulário"],
  KitMaterialItem: ["kit de produtos", "kits de produtos"], ProdutoConversaoCompra: ["conversão de unidade na compra", "conversões de unidade na compra"], MedicaoItem: ["item de fatura", "itens de fatura"],
  MovimentacaoEstoque: ["movimentação de estoque", "movimentações de estoque"], NotaCompra: ["nota de compra", "notas de compra"], NotaCompraItem: ["item de nota de compra", "itens de nota de compra"],
  NotaFiscalItem: ["item de nota fiscal", "itens de nota fiscal"], NotaRecebida: ["nota recebida", "notas recebidas"],
  OrcamentoIaItem: ["sugestão de orçamento", "sugestões de orçamento"], OrcamentoMaterial: ["material de orçamento", "materiais de orçamento"],
  OrcamentoProduto: ["item de orçamento", "itens de orçamento"], OrcamentoServico: ["item de orçamento", "itens de orçamento"],
  OrdemServico: ["OS", "OS"], OsItemOrcamento: ["item de OS", "itens de OS"], OsMaterial: ["material de OS", "materiais de OS"], OsPrazo: ["etapa de OS", "etapas de OS"],
  PedidoCompraInterno: ["pedido de compra", "pedidos de compra"], PedidoCompraItem: ["item de pedido de compra", "itens de pedido de compra"],
  PedidoCompraRecorrencia: ["compra que se repete", "compras que se repetem"], PedidoCompraRecorrenciaItem: ["item de compra que se repete", "itens de compra que se repete"],
  PmocCronograma: ["cronograma de PMOC", "cronogramas de PMOC"], Produto: ["produto", "produtos"], ProjetoComposicaoItem: ["composição de projeto", "composições de projeto"],
  ProjetoEtapa: ["etapa de projeto", "etapas de projeto"], ProjetoItem: ["item de projeto", "itens de projeto"], ProjetoModeloEtapa: ["etapa de modelo de projeto", "etapas de modelo de projeto"],
  RegraFiscalProduto: ["regra fiscal", "regras fiscais"], RetornoProgramado: ["retorno programado", "retornos programados"], Servico: ["serviço", "serviços"],
  ServicoMaterial: ["serviço (materiais padrão)", "serviços (materiais padrão)"], ServicoMaterialEquipamento: ["serviço (material por equipamento)", "serviços (material por equipamento)"],
  TabelaPrecoItem: ["tabela de preços", "tabelas de preços"], TabelaPrecoReajuste: ["reajuste registrado", "reajustes registrados"], Tecnico: ["colaborador", "colaboradores"],
  // Registros grandes (lib/exclusao)
  Medicao: ["fatura", "faturas"], ContaReceber: ["conta a receber", "contas a receber"], RelatorioOs: ["relatório de OS", "relatórios de OS"],
  FaturamentoContratoExecucao: ["faturamento do contrato", "faturamentos do contrato"], Pmoc: ["plano PMOC", "planos PMOC"], ArtItem: ["ART", "ART"],
  Art: ["ART", "ART"], Comissao: ["comissão", "comissões"], DocumentacaoEnvio: ["envio de documentação", "envios de documentação"],
  ReajusteContrato: ["reajuste aplicado", "reajustes aplicados"], Orcamento: ["orçamento", "orçamentos"], OrcamentoOs: ["OS", "OS"],
  Projeto: ["obra", "obras"], PmocOcorrencia: ["ocorrência do PMOC", "ocorrências do PMOC"], PmocExecucao: ["execução do PMOC", "execuções do PMOC"],
  PmocEquipamento: ["plano PMOC", "planos PMOC"], WhatsappVinculo: ["conversa do WhatsApp", "conversas do WhatsApp"],
  OsPendenciaOrcamento: ["pendência de orçamento", "pendências de orçamento"], NotaFiscalProduto: ["nota fiscal de produto", "notas fiscais de produto"], NotaFiscalProdutoItem: ["item de nota fiscal de produto", "itens de nota fiscal de produto"],
  ProjetoOs: ["OS da obra", "OS da obra"], ProjetoApontamento: ["apontamento da obra", "apontamentos da obra"], ProjetoDiarioNota: ["anotação do diário", "anotações do diário"],
  ProjetoPendencia: ["pendência da obra", "pendências da obra"], ProjetoTermoEntrega: ["termo de entrega", "termos de entrega"],
  ProjetoMedicao: ["medição da obra", "medições da obra"], ProjetoAditivo: ["aditivo", "aditivos"], ProjetoParcela: ["parcela com conta gerada", "parcelas com conta gerada"],
  AtividadeEquipamento: ["atividade de OS", "atividades de OS"], AtividadeEquipe: ["atividade de OS", "atividades de OS"], AtividadeTecnico: ["atividade de OS", "atividades de OS"],
  FotoAtendimento: ["foto de atendimento", "fotos de atendimento"], ChecklistResposta: ["resposta de checklist", "respostas de checklist"],
  RespostaFormularioEquipamento: ["resposta de formulário", "respostas de formulário"], AtividadeResposta: ["resposta de formulário", "respostas de formulário"],
  FormularioPreenchimento: ["formulário preenchido", "formulários preenchidos"], Qrcode: ["etiqueta QR vinculada", "etiquetas QR vinculadas"],
  RetornoProgramadoEquipamento: ["retorno programado", "retornos programados"], Veiculo: ["veículo", "veículos"], VeiculoManutencao: ["manutenção", "manutenções"],
  ChecklistPreenchido: ["checklist preenchido", "checklists preenchidos"], ChecklistDiario: ["checklist diário", "checklists diários"], Equipe: ["equipe", "equipes"],
  DespesaCampo: ["despesa de campo", "despesas de campo"], ColaboradorDocumento: ["documento do colaborador", "documentos do colaborador"],
  DocumentoEmitido: ["documento emitido", "documentos emitidos"], FolhaLancamento: ["lançamento da folha", "lançamentos da folha"], FolhaContracheque: ["contracheque", "contracheques"], FolhaCodigoContador: ["código do contador", "códigos do contador"], Admissao: ["admissão", "admissões"],
  Configuracao: ["checklist diário do app", "checklist diário do app"], AtividadeChecklistModelo: ["checklist preenchido em OS", "checklists preenchidos em OS"],
  AtividadeFormulario: ["OS da obra", "OS da obra"],
  AnexoContrato: ["anexo", "anexos"], ProjetoDocumento: ["documento da obra", "documentos da obra"], VeiculoDocumento: ["documento do veículo", "documentos do veículo"],
  EquipamentoAlteracaoCampo: ["alteração feita em campo", "alterações feitas em campo"], OsEquipamentoRemovido: ["OS", "OS"], TecnicoAssinatura: ["assinatura guardada", "assinaturas guardadas"],
  VeiculoPedidoFotos: ["pedido de fotos", "pedidos de fotos"], AtividadePresente: ["atividade de OS", "atividades de OS"], ColaboradorPagamentoEvento: ["pagamento ao colaborador", "pagamentos ao colaborador"],
  OrcamentoEvento: ["envio ao cliente", "envios ao cliente"], ComissaoRevisao: ["comissão", "comissões"], ServicoAdicional: ["serviço adicional", "serviços adicionais"], OsAnexo: ["anexo de OS", "anexos de OS"],
  PedidoCompraEvento: ["envio ao fornecedor", "envios ao fornecedor"], DesempenhoPenalidade: ["penalidade", "penalidades"], DesempenhoFechamentoLinha: ["fechamento de desempenho", "fechamentos de desempenho"],
  PedidoCompraVinculo: ["nota de compra vinculada", "notas de compra vinculadas"],
  // As que apontam para o local do cliente
  ContratoUnidade: ["contrato", "contratos"], LaudoQualidadeAr: ["laudo da qualidade do ar", "laudos da qualidade do ar"],
  AgendamentoRelatorio: ["envio de relatório", "envios de relatório"], ComissaoLancamento: ["lançamento de comissão", "lançamentos de comissão"],
  ConversaSetorAtendente: ["setor de atendimento", "setores de atendimento"],
  TipoProblema: ["tipo de problema", "tipos de problema"], Usuario: ["usuário", "usuários"],
};
const OUTRO: [string, string] = ["outro registro", "outros registros"];

type Contador = { count: (a: object) => Promise<number> };
type Db = typeof prisma | Prisma.TransactionClient;
const contador = (modelo: string, db: Db) => (db as unknown as Record<string, Contador>)[modelo[0].toLowerCase() + modelo.slice(1)];

export type ConsultaVinculo = { modelo: string; where: (id: string) => object };
type SemChave = readonly (readonly [modelo: string, campo: string, lista?: boolean])[];

/** As consultas que respondem "alguém usa este registro?" para um modelo */
export const consultasDeVinculo = (modelo: ModeloComVinculo) => consultasPara(modelo, PROPRIAS[modelo], colunasSemChave(modelo));

/** O mesmo para qualquer modelo do banco (lib/exclusao: contrato, obra, equipamento…), com as partes e os ids soltos dele */
export function consultasPara(modelo: string, proprias: readonly string[] = [], semChave: SemChave = []): ConsultaVinculo[] {
  const ms = Prisma.dmmf.datamodel.models;
  const alvo = ms.find((m) => m.name.toLowerCase() === modelo.toLowerCase());
  if (!alvo) return [];
  const saida: ConsultaVinculo[] = [];
  for (const m of ms) {
    if (proprias.includes(m.name)) continue;
    for (const f of m.fields) {
      if (f.kind !== "object" || f.type !== alvo.name) continue;
      const fk = f.relationFromFields?.[0];
      if (fk && proprias.includes(`${m.name}.${fk}`)) continue;
      if (fk) saida.push({ modelo: m.name, where: (id) => ({ [fk]: id }) });
      // Muitos para muitos (ex.: competências do colaborador): os dois lados são lista
      else if (f.isList && alvo.fields.some((g) => g.relationName === f.relationName && g.type === m.name && g.isList && g !== f))
        saida.push({ modelo: m.name, where: (id) => ({ [f.name]: { some: { id } } }) });
    }
  }
  const ehPropria = (m: string, campo: string) => proprias.includes(m) || proprias.includes(`${m}.${campo}`);
  for (const [m, campo, lista] of semChave) if (!ehPropria(m, campo)) saida.push({ modelo: m, where: (id) => ({ [campo]: lista ? { has: id } : id }) });
  return saida;
}

/** Onde o registro está ligado, em qualquer situação (ativo, cancelado, histórico). Vazio = nada usa */
export async function vinculosDoRegistro(modelo: ModeloComVinculo, id: string): Promise<{ rotulo: string; total: number }[]> {
  return contarVinculos(consultasDeVinculo(modelo), id);
}

/** Conta as consultas e soma por nome ("2 OS", "1 fatura") */
export async function contarVinculos(consultas: readonly ConsultaVinculo[], id: string, db: Db = prisma): Promise<{ rotulo: string; total: number }[]> {
  // Em grupos: o usuário tem mais de duzentas consultas, e todas de uma vez esgotariam as conexões do banco
  const totais: number[] = [];
  for (let i = 0; i < consultas.length; i += 25)
    totais.push(...await Promise.all(consultas.slice(i, i + 25).map((c) => contador(c.modelo, db).count({ where: c.where(id) }))));
  const soma = new Map<[string, string], number>();
  const porNome = new Map<string, [string, string]>();
  consultas.forEach((c, i) => {
    if (!totais[i]) return;
    const nome = NOMES[c.modelo] ?? OUTRO;
    const chave = porNome.get(nome[0]) ?? nome;
    porNome.set(nome[0], chave);
    soma.set(chave, (soma.get(chave) ?? 0) + totais[i]);
  });
  return [...soma].map(([[um, varios], total]) => ({ rotulo: `${total} ${total === 1 ? um : varios}`, total }));
}
