/**
 * Lotes de importação (Implantação, leva 5) — a parte pura: o que cada cadastro é no lote, a ordem de apagar,
 * quem pode desfazer, os nomes dos vínculos e o ponto fixo de "o que pode ser apagado".
 *
 * Regra do desfazer:
 *  - apaga SÓ o que o lote CRIOU e que não tem nenhum vínculo fora do que o próprio desfazer apaga (OS, orçamento,
 *    contrato, movimentação, QR, foto…) e que não foi alterado depois da importação;
 *  - o que o lote só ATUALIZOU nunca é desfeito: só é listado;
 *  - o que fica sempre diz por quê.
 */
import type { Requisito } from "@/lib/cadastros/registro";
import { CADASTROS } from "@/lib/cadastros/registro";
import type { Acao } from "@/lib/permissoes";
import { ENTIDADE_FOTOS, NOME_FOTOS } from "@/lib/importacao/fotos-equipamentos-regras";
import { ENTIDADE_ETIQUETAS, NOME_ETIQUETAS } from "@/lib/importacao/etiquetas-equipamentos-regras";

/** As planilhas que COMPLETAM os equipamentos: o lote não cria cadastro, põe foto ou etiqueta em quem já existe */
export const COMPLEMENTOS: Record<string, { planilha: string; singular: string; plural: string; /** O que o desfazer tira ("tiradas"); padrão: feminino */ masculino?: boolean; /** Título do que sai; padrão: "Sai do equipamento" */ sai?: string; /** Título do que o lote só atualizou */ atualizados?: string }> = {
  [ENTIDADE_FOTOS]: { planilha: NOME_FOTOS.plural, singular: "foto", plural: "fotos" },
  [ENTIDADE_ETIQUETAS]: { planilha: NOME_ETIQUETAS.plural, singular: "etiqueta", plural: "etiquetas" },
  // Saldo de estoque: a quantidade não se desfaz; sai o custo que entrou no produto que não tinha nenhum
  estoque: { planilha: "saldos de estoque", singular: "custo", plural: "custos", masculino: true, sai: "Sai o custo médio (Saldo inicial)", atualizados: "A quantidade fica" },
};
/** "3 etiquetas tiradas", "1 custo tirado" */
export const textoTirados = (entidade: string, n: number) => {
  const c = COMPLEMENTOS[entidade];
  return `${n} ${n === 1 ? c.singular : c.plural} tirad${c.masculino ? "o" : "a"}${n === 1 ? "" : "s"}`;
};
/** Nos itens do lote: o lançamento do razão que trouxe o custo da planilha de saldo */
export const CUSTOS_INICIAIS = "custosIniciais";
/** A observação da entrada que perdeu o custo no desfazer: sem a marca, não volta a dizer "Saldo inicial" */
export const OBS_CUSTO_DESFEITO = "Quantidade da planilha de saldos (custo desfeito)";

export interface CadastroDoLote {
  /** Delegate do Prisma */
  delegate: string;
  /** Nome do model no schema (para as relações) */
  model: string;
  singular: string;
  plural: string;
  /** Apagar antes (filhos) → depois (pais) */
  ordem: number;
  /** Quem pode apagar um registro deste cadastro pelo desfazer */
  permissao: Requisito;
  /** Módulo da empresa (desligado = não apaga por aqui) */
  modulo?: string;
  /** O que falta, no motivo do "fica" ("você não tem permissão para …"); padrão: "excluir <plural>" */
  falta?: string;
  /**
   * Relações que a PRÓPRIA importação cria junto e que saem em cascata com o registro (ex.: as unidades cobertas
   * pelo contrato, o histórico "importado suspenso"): não contam como uso. Uma edição pela tela depois disso
   * marca o registro como "alterado depois desta importação" e ele fica.
   */
  ignorar?: string[];
  /**
   * Conta lançada não se apaga (Contas a receber): o desfazer EXCLUI como o Excluir da linha (some da lista e dos
   * totais; o registro e o histórico ficam), em vez de apagar o registro.
   */
  exclusaoLogica?: boolean;
}

export const CADASTROS_DO_LOTE: Record<string, CadastroDoLote> = {
  equipamentos: { delegate: "equipamento", model: "Equipamento", singular: "equipamento", plural: "equipamentos", ordem: 1, permissao: [["equipamentos", "excluir"]], modulo: "equipamentos" },
  veiculos: { delegate: "veiculo", model: "Veiculo", singular: "veículo", plural: "veículos", ordem: 1, permissao: [["veiculos", "excluir"]], modulo: "veiculos" },
  produtos: { delegate: "produto", model: "Produto", singular: "produto", plural: "produtos", ordem: 1, permissao: CADASTROS.produtos.permissoes.inativar, falta: "inativar produtos" },
  servicos: { delegate: "servico", model: "Servico", singular: "serviço", plural: "serviços", ordem: 1, permissao: CADASTROS.servicos.permissoes.inativar, falta: "inativar serviços" },
  fornecedores: { delegate: "fornecedor", model: "Fornecedor", singular: "fornecedor", plural: "fornecedores", ordem: 1, permissao: CADASTROS.fornecedores.permissoes.inativar, falta: "inativar fornecedores" },
  contatos: { delegate: "contatoCliente", model: "ContatoCliente", singular: "contato", plural: "contatos", ordem: 2, permissao: [["clientes", "excluir"]], falta: "excluir clientes" },
  unidades: { delegate: "unidade", model: "Unidade", singular: "local", plural: "locais", ordem: 2, permissao: [["clientes", "excluir"]], falta: "excluir clientes", ignorar: ["alteracoes", "anexos"] },
  colaboradores: { delegate: "tecnico", model: "Tecnico", singular: "colaborador", plural: "colaboradores", ordem: 2, permissao: [["equipes", "excluir"]] },
  tiposEquipamento: { delegate: "tipoEquipamentoCustom", model: "TipoEquipamentoCustom", singular: "tipo de equipamento", plural: "tipos de equipamento", ordem: 3, permissao: [["configuracoes", "gerenciar"]], falta: "gerenciar as configurações" },
  clientes: { delegate: "cliente", model: "Cliente", singular: "cliente", plural: "clientes", ordem: 3, permissao: [["clientes", "excluir"]] },
  cargos: { delegate: "cargo", model: "Cargo", singular: "cargo", plural: "cargos", ordem: 3, permissao: [["configuracoes", "gerenciar"]], falta: "gerenciar as configurações" },
  categoriasProduto: { delegate: "categoriaProduto", model: "CategoriaProduto", singular: "categoria de produto", plural: "categorias de produto", ordem: 3, permissao: [["configuracoes", "gerenciar"]], falta: "gerenciar as configurações" },
  // O lançamento sai (o ajuste de custo médio) ou perde só o custo (a entrada, que tem quantidade): lib/importacao/lotes
  [CUSTOS_INICIAIS]: { delegate: "movimentacaoEstoque", model: "MovimentacaoEstoque", singular: "custo de saldo inicial", plural: "custos de saldo inicial", ordem: 1, permissao: [["estoque", "gerenciar"]], modulo: "estoque", falta: "lançar estoque" },
  // Leva 6. Contrato: pela tela, "excluir" encerra (Contratos › Editar); aqui só sai o que o lote criou e ninguém usou
  contratos: { delegate: "contrato", model: "Contrato", singular: "contrato", plural: "contratos", ordem: 1, permissao: [["contratos", "editar"]], modulo: "contratos", falta: "editar contratos", ignorar: ["unidades", "historicoStatus", "itens"] },
  pmocs: { delegate: "pmoc", model: "Pmoc", singular: "plano PMOC", plural: "planos PMOC", ordem: 1, permissao: [["pmoc", "excluir"]], modulo: "pmoc", falta: "excluir planos PMOC", ignorar: ["equipamentos", "historico"] },
  // Contas a receber, PR 9: a receita importada sai como no Excluir da linha (a mesma permissão de lançar e excluir
  // conta a receber). A linha do tempo é da própria importação; os recebimentos são conferidos à parte (o da
  // importação não conta como movimento; qualquer outro, sim — lib/importacao/receitas)
  receitas: {
    delegate: "contaReceber", model: "ContaReceber", singular: "receita", plural: "receitas", ordem: 1, permissao: [["financeiro", "contasReceber"]],
    modulo: "financeiro", falta: "lançar contas a receber", ignorar: ["eventos", "recebimentos"], exclusaoLogica: true,
  },
  // Contas a pagar (Importar ▾ › Por planilha): a despesa importada sai como no Excluir da linha (cancelada, com o
  // motivo). Os pagamentos são conferidos à parte (o da importação não conta como movimento — lib/importacao/despesas)
  despesas: {
    delegate: "contaPagar", model: "ContaPagar", singular: "despesa", plural: "despesas", ordem: 1, permissao: [["financeiro", "fluxoCaixa"]],
    modulo: "financeiro", falta: "lançar contas a pagar", ignorar: ["eventos", "pagamentos"], exclusaoLogica: true,
  },
  // Mudança de sistema: o plano de categorias, os centros de custo e as contas financeiras. Saem depois das contas (que
  // apontam para eles); com qualquer lançamento, extrato ou regra ligada, ficam (o motivo diz qual)
  "categorias-financeiras": {
    delegate: "categoriaFinanceira", model: "CategoriaFinanceira", singular: "categoria", plural: "categorias", ordem: 4,
    permissao: CADASTROS["categorias-financeiras"].permissoes.inativar, falta: "gerenciar as configurações",
  },
  "centros-custo": {
    delegate: "centroCusto", model: "CentroCusto", singular: "centro de custo", plural: "centros de custo", ordem: 4,
    permissao: CADASTROS["centros-custo"].permissoes.inativar, falta: "gerenciar as configurações",
  },
  "contas-bancarias": {
    delegate: "contaBancaria", model: "ContaBancaria", singular: "conta financeira", plural: "contas financeiras", ordem: 4,
    permissao: CADASTROS["contas-bancarias"].permissoes.inativar, modulo: "financeiro", falta: "inativar contas financeiras",
  },
};

/** O lote da planilha única (lib/importacao/lancamentos): os itens são receitas e despesas, cada um com a regra dele */
export const LOTE_LANCAMENTOS = "lancamentos";
/** O lote cujo desfazer EXCLUI (conta lançada não se apaga) em vez de apagar */
export const loteDeContas = (entidade: string) => entidade === LOTE_LANCAMENTOS || !!CADASTROS_DO_LOTE[entidade]?.exclusaoLogica;

/** Tolerância entre o fim da gravação e o registro do lote (o lote é criado logo depois de gravar tudo) */
export const TOLERANCIA_ALTERADO_MS = 2000;

/** Nome de cada vínculo, no motivo do "fica". O que não está aqui vira o nome do campo em palavras. */
export const NOMES_VINCULO: Record<string, string> = {
  // Transferência de estoque entre locais (Produto.transferenciasLocais)
  transferenciasLocais: "transferências entre locais de estoque",
  // Conciliação bancária (F11): regra de "Configurar conciliação › Automações" que sugere o cliente ou fornecedor
  conciliacaoAutomacoes: "automações da conciliação bancária",
  // Acessos por local (#607): o local de um Usuário de local do portal (Unidade.contatosPortal, ContatoCliente.locaisPortal)
  contatosPortal: "acessos ao portal deste local",
  locaisPortal: "locais do acesso ao portal",
  // O histórico do acesso (Cliente.acessosPortalEventos): quem já teve acesso liberado está em uso e não some no Desfazer
  acessosPortalEventos: "histórico do acesso ao portal",
  // COM-1: regra de comissão por serviço ou por cargo
  comissaoRegras: "regras de comissão",
  comissaoTetos: "tetos de comissão",
  // NF-e de produto (PR3): a nota emitida para o cliente, o orçamento, a receita ou o usuário segura o desfazer
  notasProduto: "NF-e de produto",
  // Frente F (#1328): cadastro único (o cliente que também é fornecedor) e impostos do serviço por cidade de prestação
  fornecedor: "cadastro como fornecedor",
  municipios: "impostos por cidade",
  // Produto (lote 4 do Conta Azul): fotos e a conversão de unidade na compra postas depois da importação
  fotos: "fotos", conversoesCompra: "conversões de unidade na compra",
  // Importações (#1291): o arquivo da fila que virou esta despesa
  documentosImportados: "arquivos importados",
  // Os marcadores do cliente (field, linha 137): marcado depois da importação, o cadastro já está em uso
  marcadores: "marcadores",
  // Os contatos de quem é só fornecedor (Fornecedor.contatos)
  contatos: "contatos",
  // Contrato público: o contato que é fiscal ou gestor de um contrato está em uso
  contratosFiscal: "contratos em que é o fiscal", contratosGestor: "contratos em que é o gestor",
  unidades: "unidades", contratos: "contratos", documentacaoEnvios: "envios de documentação", ordensServico: "ordens de serviço",
  anexos: "anexos", contatosCliente: "contatos", comunicacaoPreferencias: "preferências de comunicação", interacoes: "interações",
  orcamentos: "orçamentos", orcamentosContratados: "orçamentos como contratante", pedidosCliente: "pedidos do cliente", medicoes: "faturas", contasReceber: "contas a receber", notasFiscais: "notas fiscais", pmocs: "PMOC",
  equipamentos: "equipamentos", ordensAbertas: "OS abertas pelo contato", orcamentosAc: "orçamentos", aceitesConfirmados: "aceites de OS",
  // Parte 16: as respostas do contato pelo portal (Comentários › Comunicação externa da OS)
  comentariosExternos: "respostas pelo portal",
  qrcode: "QR Code", atividades: "atividades de OS", respostasFormulario: "formulários respondidos", checklistRespostas: "checklists",
  fotosAtendimento: "fotos de atendimento", fotosChat: "fotos do chat", fotosChatSugeridas: "fotos do chat (sugestão)", servicosAdicionais: "serviços adicionais", anexosOs: "anexos de OS",
  pmocCronogramas: "cronograma de PMOC", pmocExecucoes: "execuções de PMOC", pmocOcorrencias: "ocorrências de PMOC",
  // T5: o que foi apagado ao desvincular da OS (o escritório recupera até a OS concluir)
  removidosDeOs: "registros apagados ao desvincular da OS",
  // PMOC PR C: o laudo da qualidade do ar do local
  laudosQualidadeAr: "laudos da qualidade do ar",
  // Atendimento WhatsApp: a conversa ligada ao cliente (ou ao contato) segura o desfazer
  whatsappConversas: "conversas do WhatsApp",
  desempenhoPenalidades: "penalidades de desempenho", contasPagar: "contas a pagar", recorrenciasPagar: "despesas recorrentes", recorrenciasReceber: "receitas recorrentes",
  notasCompra: "notas de compra", notasRecebidas: "notas recebidas", deParas: "vínculos com fornecedor", pedidosCompra: "pedidos de compra",
  orcamentoItens: "itens de orçamento", medicaoItens: "itens de fatura", tabelaItens: "tabelas de preço", contratosPadrao: "contratos", contratoItens: "itens de contrato", itens: "itens",
  notasFiscaisItens: "notas fiscais", osItens: "itens de OS", materiais: "materiais do serviço", pedidoItens: "pedidos de compra",
  movimentacoes: "movimentações de estoque", notaItens: "notas de compra", kitItens: "kits de produtos", kit: "itens do kit",
  servicoMateriais: "materiais padrão de serviço", orcamentoMateriais: "materiais de orçamento", osMateriais: "materiais de OS",
  // NF-e de produto (PR1): a regra fiscal feita só para o produto segura o desfazer
  regrasFiscais: "regras fiscais",
  // Frente F (compras e estoque): variações do produto, cotações e pedidos de compra recorrentes
  variacoes: "variações do produto", produtos: "produtos", servicos: "serviços", recorrenciaCompraItens: "pedidos de compra recorrentes",
  cotacoesCompra: "cotações de compra", recorrenciasCompra: "pedidos de compra recorrentes",
  // Leva campo T4 (item 16): o material padrão por equipamento do serviço (sugestão do app ao concluir)
  materiaisEquipamento: "material padrão por equipamento", servicoMateriaisEquipamento: "material padrão por equipamento de serviço",
  colaboradores: "colaboradores", manutencoes: "manutenções", documentos: "documentos", checklists: "checklists",
  // Veículo no Financeiro (D-44): o fornecedor da manutenção segura o desfazer
  manutencoesVeiculo: "manutenções de veículos",
  // Checklist do veículo: a leitura do hodômetro segura o veículo e o colaborador
  hodometros: "leituras do hodômetro",
  checklistsDiarios: "checklists diários", colaboradoresPadrao: "colaboradores com este veículo padrão", atividadesOs: "atividades de OS",
  clientesResponsavel: "clientes (responsável técnico)", contratosResponsavel: "contratos (responsável técnico)",
  atividadesEquipe: "atividades de OS", atividadesPresente: "atividades de OS (presente)", atividadesEquipes: "atividades de OS",
  contratosRecorrencia: "contratos (técnico da recorrência)", orcamentosResponsavel: "orçamentos",
  empresasResponsavel: "responsável técnico da empresa", competencias: "competências", equipesLideradas: "equipes que lidera",
  equipesMembro: "equipes", veiculosResponsavel: "veículos sob responsabilidade", multas: "multas de veículo", checklistsPreenchidos: "checklists",
  equipamentosMarcados: "equipamentos atendidos", respostasEquipamento: "formulários respondidos", folha: "custo de pessoal", folhaLancamentos: "lançamentos do mês (custo de pessoal)",
  posicao: "localização no mapa", pmocsResponsavel: "PMOC", desempenhoParticipante: "desempenho",
  // PMOC B-1: o técnico padrão de um plano e o técnico de um item do cronograma
  pmocsTecnicoPadrao: "PMOC (técnico padrão)", pmocItensTecnico: "cronograma do PMOC (técnico do item)",
  // Equipe da preventiva do contrato (30/12), quando é um colaborador
  contratosPreventiva: "contratos (equipe da preventiva)",
  contratosReserva: "contratos (equipe reserva)",
  // Projetos (O-1): a obra do cliente e do local; a etapa de obra com o técnico
  projetos: "obras",projetoEtapas: "etapas de obra", projetoItens: "itens de planilha de obra", projetoComposicaoItens: "modelos de composição de obra",
  desempenhoFechamentoLinhas: "fechamentos de desempenho", admissoes: "admissão digital", documentosEmitidos: "documentos emitidos",
  documentacaoItens: "envios de documentação", dependentes: "dependentes", formTypeMappings: "formulários do tipo",
  // Formulários, modelo único (22/12): o formulário preenchido no equipamento ou no veículo, e o vínculo do tipo
  formulariosPreenchimentos: "formulários preenchidos", formulariosVinculos: "vínculos de formulário",
  checklistItens: "itens de checklist do tipo", checklistModelos: "modelos de checklist do tipo", atividadesModelo: "checklists das OS que já começaram", atividadesFormulario: "formulários das OS que já começaram", materiaisCampo: "materiais usados em campo", despesasCampo: "despesas de campo",
  relatorios: "relatórios", reajustes: "reajustes", reajustesPreparo: "reajustes em preparo", empenhos: "empenhos", historicoStatus: "histórico de situação", recorrenciasLocais: "recorrências por local",
  prazosAtendimento: "prazos de atendimento", execucoesFaturamento: "faturamentos do contrato", cronograma: "cronograma do PMOC",
  execucoes: "execuções do PMOC", aditivos: "termos aditivos", historico: "histórico", ocorrencias: "ocorrências do PMOC", avisos: "avisos enviados",
  ambientes: "ambientes climatizados do PMOC", aprovacoesMes: "aprovações do mês do PMOC",
  // C3 (cadastros iguais ao Field): o histórico do cadastro do cliente (de e para)
  alteracoesCadastro: "alterações do cadastro",
  // O histórico do local: criar e editar pela tela (a edição já conta como "alterado depois desta importação")
  alteracoes: "alterações do cadastro",
  // COM-1.2: o contrato com comissão (do vendedor) não é apagado pelo desfazer
  comissoes: "comissões",
  // Retorno programado: a próxima manutenção combinada com o cliente, o local e os equipamentos
  retornosProgramados: "retornos programados",
  // ARTs (anotações 01/12): o cliente com ART, o RT da ART, o contrato e o local de um item de ART Múltipla
  arts: "ARTs", artsRt: "ARTs (responsável técnico)", artItens: "itens de ART Múltipla",
  // PMOC do zero: a assinatura do cliente nos planos (Contrato.pmocAssinaturas, Pmoc.assinaturasCliente)
  pmocAssinaturas: "assinaturas dos planos de manutenção", assinaturasCliente: "assinaturas do cliente no plano",
  // REEMBOLSO: o colaborador com trilha dos dados de pagamento (PIX/conta) não é apagado pelo desfazer
  pagamentoEventos: "trilha dos dados de pagamento",
  // R1 (teste de campo 05/12): o colaborador com assinatura gravada não é apagado pelo desfazer (relatório antigo usa o histórico)
  assinaturas: "assinaturas do relatório",
  // R2 (teste de campo 05/12): o contato que já recebeu relatório não é apagado pelo desfazer (o registro do envio fica)
  relatoriosRecebidos: "relatórios enviados",
  // ESTOQUE-CONTAGEM: o produto que já entrou numa contagem de estoque não é apagado pelo desfazer
  contagemItens: "contagens de estoque",
  // T3 (teste de campo 05/12): a condensadora com unidades internas ligadas a ela não é apagada pelo desfazer
  internas: "unidades internas ligadas",
  // A24/A30: o equipamento com dado alterado em campo (lista Conferir cadastro) não é apagado pelo desfazer
  alteracoesCampo: "dados alterados em campo",
  // Locais do cliente: o contato responsável por um local não é apagado pelo desfazer
  locaisResponsavel: "locais em que é o responsável",
  // A17: o produto carregado no veículo ("Carregado" do "O que levar") não é apagado pelo desfazer
  transferencias: "carregados no veículo",
  // Fotos do veículo pelo app: o veículo (e o colaborador) com pedido de fotos não é apagado pelo desfazer
  pedidosFotos: "pedidos de fotos do veículo", pedidosFotosVeiculo: "pedidos de fotos do veículo",
  // Contas a receber, PR 9: a receita importada que foi parcelada, renegociada, rateada ou recebeu outro recebimento
  parcelas: "parcelas", renegociadas: "contas renegociadas nesta", rateios: "rateio", recebimentos: "recebimentos", eventos: "linha do tempo",
  // Régua de cobrança (C2): os lembretes automáticos já enviados desta conta
  lembretesCobranca: "lembretes da régua de cobrança",
  // Contas a pagar (importação de despesas): o pagamento de fora, o reembolso e o fechamento de desempenho
  pagamentos: "pagamentos", despesaCampo: "despesa de campo", despesasReembolso: "despesas de campo reembolsadas",
  fechamentoLinhas: "fechamentos de desempenho",
  folhaItem: "folha no financeiro", folhaVale: "adiantamento de salário", folhaVales: "adiantamentos de salário", folhaItensFixos: "itens fixos da folha", folhaAjustesMes: "ajustes do mês na folha",
  folhaContracheques: "contracheques", folhaCodigosContador: "códigos na folha do contador",
  // Mudança de sistema: categorias, centros de custo e contas financeiras importados (o desfazer só apaga o que não tem uso)
  categoriasDoGrupo: "categorias do grupo",
  padroes: "padrões de lançamento",
  rateiosReceber: "rateios de contas a receber",
  rateiosPagar: "rateios de contas a pagar",
  fornecedoresPadrao: "fornecedores com esse padrão",
  pagamentosPagar: "pagamentos de contas a pagar",
  integracaoInter: "integração com o Inter",
  integracaoBancaria: "integração bancária",
  transferenciasSaida: "transferências de saída",
  transferenciasEntrada: "transferências de entrada",
  cartoesPagos: "cartões pagos por ela",
  extratoImportacoes: "extratos importados",
  extratoItens: "linhas de extrato",
};

export const nomeVinculo = (campo: string) =>
  NOMES_VINCULO[campo] ?? campo.replace(/([A-Z])/g, " $1").toLowerCase().trim();

/** "ordens de serviço: 3" / "QR Code" (o número depois do nome: sem errar o plural de "1") */
export const motivoVinculo = (campo: string, n: number | null) => (n == null ? nomeVinculo(campo) : `${nomeVinculo(campo)}: ${n}`);

/** Itens candidatos ao desfazer, na ordem de apagar (filhos antes dos pais; dentro do mesmo nível, como foram criados) */
export function ordemDeApagar<T extends { entidade: string }>(itens: T[]): T[] {
  return [...itens].sort((a, b) => (CADASTROS_DO_LOTE[a.entidade]?.ordem ?? 9) - (CADASTROS_DO_LOTE[b.entidade]?.ordem ?? 9));
}

/**
 * Ponto fixo do "pode apagar": começa com todos os candidatos e tira, a cada volta, os que têm motivo para ficar
 * considerando que só o que AINDA é candidato será apagado (ex.: a unidade em uso fica → o cliente dela também fica).
 * `motivos(candidatos)` devolve, por chave "entidade:id", os motivos de quem não pode sair.
 */
export async function pontoFixo(
  candidatos: string[], motivos: (restantes: Set<string>) => Promise<Map<string, string[]>>, maxVoltas = 10,
): Promise<{ apagar: Set<string>; ficam: Map<string, string[]> }> {
  let restantes = new Set(candidatos);
  const ficam = new Map<string, string[]>();
  for (let v = 0; v < maxVoltas; v++) {
    const m = await motivos(restantes);
    let mudou = false;
    for (const [k, ms] of m) {
      if (restantes.has(k) && ms.length) { restantes.delete(k); ficam.set(k, ms); mudou = true; }
    }
    if (!mudou) break;
    restantes = new Set(restantes);
  }
  return { apagar: restantes, ficam };
}

export const semPermissao = (entidade: string) => {
  const c = CADASTROS_DO_LOTE[entidade];
  return `você não tem permissão para ${c?.falta ?? `excluir ${c?.plural ?? entidade}`}`;
};

export const podeDesfazerCadastro = (entidade: string, pode: (m: string, a: Acao) => boolean) => {
  const req = CADASTROS_DO_LOTE[entidade]?.permissao;
  return !!req && req.some(([m, a]) => pode(m, a));
};

/** O mínimo de um lote que a lista precisa para dizer a situação */
export interface LoteSituacao { criados: number; atualizados: number; pendentes: number; apagados: number; desfeitoEm: string | null }

export type Situacao = "ativo" | "desfeito" | "parcial" | "so-atualizou";

/**
 * Situação do lote na lista:
 *  - "so-atualizou": não criou nada (só há o que listar, nada a desfazer). O saldo de estoque que trouxe custo tem o que desfazer;
 *  - "desfeito": já foi desfeito e nada do que ele criou sobrou por ele;
 *  - "parcial": foi desfeito, mas parte do que ele criou ficou (em uso) — dá para tentar de novo;
 *  - "ativo": nunca foi desfeito.
 */
export function situacaoDoLote(l: LoteSituacao): Situacao {
  if (l.criados === 0 && !l.pendentes && !l.apagados) return "so-atualizou";
  if (!l.desfeitoEm) return "ativo";
  return l.pendentes > 0 ? "parcial" : "desfeito";
}

export const ROTULO_SITUACAO: Record<Situacao, string> = {
  ativo: "", desfeito: "Desfeita", parcial: "Desfeita em parte", "so-atualizou": "Só atualizou",
};

/** No saldo de estoque, o desfazer tira o custo e a quantidade fica: "Desfeita" diria mais do que foi feito */
export const rotuloSituacao = (l: LoteSituacao & { entidade: string }, s = situacaoDoLote(l)) =>
  s === "desfeito" && l.entidade === "estoque" ? "Custo desfeito" : ROTULO_SITUACAO[s];

/** "3 criados · 2 atualizados · 1 com erro · 4 avisos" (o que é zero não aparece, exceto quando tudo é zero) */
export function resumoContagens(l: { criados: number; atualizados: number; comErro: number; avisos: number; entidade?: string }): string {
  // Fotos e etiquetas dos equipamentos: o que o lote "criou" foi preso em equipamentos que já existiam
  const c = COMPLEMENTOS[l.entidade ?? ""];
  const p = [
    l.criados ? `${l.criados} ${c ? (l.criados === 1 ? c.singular : c.plural) : l.criados === 1 ? "criado" : "criados"}` : "",
    l.atualizados ? `${l.atualizados} ${l.atualizados === 1 ? "atualizado" : "atualizados"}` : "",
    l.comErro ? `${l.comErro} com erro` : "",
    l.avisos ? `${l.avisos} ${l.avisos === 1 ? "aviso" : "avisos"}` : "",
  ].filter(Boolean);
  return p.length ? p.join(" · ") : "nada gravado";
}
