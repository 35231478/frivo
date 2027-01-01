/**
 * O que cada chave da matriz de permissões faz, para quem cria um perfil sem conhecer o Frivo (Configurações › Perfis de
 * acesso). Vai na ⓘ: a do módulo diz o que a linha abre e o que "Excluir" significa ali; a de cada permissão especial,
 * o que ela libera. O que dispensa explicação (Ver, Criar, Editar) não repete o rótulo.
 *
 * Módulo ou permissão nova sem texto aqui reprova em tests/unit/perfis-explicacoes.test.ts.
 */
import { ehRestritiva, type Acao, type ModuloDef, type Permissoes } from "@/lib/permissoes";

export const EXPLICACAO_MODULO: Record<string, string> = {
  ordens: "Lista de OS, a OS e as atividades. Excluir cancela a OS e guarda o histórico.",
  conversas: "Mensagens entre o escritório e os colaboradores de campo.",
  clientes: "Clientes, locais, contatos e acesso ao portal. Excluir também permite inativar.",
  equipamentos: "Equipamentos dos clientes, com histórico e manuais. Excluir inativa e guarda o histórico.",
  pmoc: "Planos de manutenção, cronograma, laudos e documentos. Excluir inativa o plano.",
  ocorrencias: "Problemas encontrados nos equipamentos do cliente. Aparecem só os tipos marcados.",
  retornos: "Próximas manutenções combinadas com o cliente.",
  projetos: "Obras, com etapas, diário, materiais e documentos. Excluir inativa a obra.",
  calendario: "Agenda das atividades, linha do tempo e atividades do dia.",
  qrcodes: "Etiquetas de QR Code dos equipamentos e dos locais.",
  estoque: "Saldo, movimentações e notas de compra.",
  compras: "Pedidos de compra aos fornecedores.",
  orcamentos: "Orçamentos enviados aos clientes. Excluir cancela o orçamento e guarda o histórico.",
  contratos: "Contratos de manutenção, reajuste e renovação. Excluir cancela o contrato.",
  atendimento: "Conversas com clientes pelo número de WhatsApp da empresa.",
  documentosEmpresa: "Certidões, alvarás e contrato social, com a validade.",
  licitacao: "Editais acompanhados pela empresa, com datas e documentos.",
  financeiro: "Ver abre o Financeiro. O que aparece dentro dele depende das outras permissões da linha.",
  equipes: "Ficha dos colaboradores e equipes. Excluir inativa o colaborador ou a equipe.",
  veiculos: "Frota, viagens e manutenções. Excluir inativa o veículo.",
  desempenho: "Painel, ranking e fichas de desempenho dos colaboradores.",
  admissao: "Convite para o novo colaborador preencher os dados e enviar documentos.",
  documentos: "Documentos na ficha do colaborador, como termos e advertências.",
  configuracoes: "Dados da empresa, cadastros de apoio e regras do sistema.",
  relatorios: "Relatórios da operação. Os do Financeiro seguem as permissões do Financeiro.",
};

/** "modulo.acao" das permissões fora de Ver, Criar, Editar e Excluir */
export const EXPLICACAO_ACAO: Record<string, string> = {
  "ordens.concluir": "Encerra a atividade e a OS, no escritório e no app do colaborador.",
  "ordens.liberarSemPedido": "Libera a fatura ou a NFS-e sem o pedido que o cliente exige. Pede o motivo.",
  "ordens.verSoProprios": "Limita: só as OS dos orçamentos da pessoa ou criadas por ela; no app, só as da agenda, sem outro histórico.",
  "ordens.enviarRelatorio": "Envia o relatório da OS por e-mail ou WhatsApp, reenvia e cancela o link.",
  "ordens.conferirMateriais": "Aprova os materiais que o colaborador informou na OS.",
  "ordens.concluirSemFotos": "Conclui no app mesmo com menos fotos que o mínimo do tipo de OS.",
  "ordens.reabrir": "Reabre OS e atividade já concluídas. Pede o motivo.",
  "ordens.garantiaCortesia": "Aceita a garantia depois do prazo, como cortesia. Pede o motivo.",
  "conversas.enviar": "Escreve nas conversas. Sem esta permissão, a pessoa só lê.",
  "ocorrencias.tratarParado": "Vê e resolve os avisos de equipamento parado.",
  "ocorrencias.tratarAtencao": "Vê e resolve os avisos de equipamento que ainda funciona, mas pede cuidado.",
  "ocorrencias.tratarReclamacao": "Vê e resolve as reclamações feitas pelo cliente.",
  "ocorrencias.tratarImpedimento": "Vê e resolve os avisos de serviço que não pôde ser feito no local.",
  "retornos.gerenciar": "Combina, confirma, adia e exclui retornos.",
  "projetos.verCusto": "Mostra a planilha de custo, o lucro e a margem da obra.",
  "projetos.medicoes": "Define o plano de recebimento e emite as medições da obra.",
  "qrcodes.gerenciar": "Gera etiquetas e vincula cada uma ao equipamento ou ao local.",
  "estoque.gerenciar": "Lança entrada, saída e ajuste, e recebe notas de compra.",
  "estoque.separar": "Separa o material das OS e das obras e registra a devolução.",
  "estoque.cadastrarProdutos": "Cadastra produtos, categorias, marcas e unidades, com o preço de venda.",
  "estoque.contar": "Conta os produtos pelo celular, sem ver o saldo nem o custo.",
  "estoque.aprovarContagem": "Abre a contagem, confere as diferenças em valor, aprova ou pede recontagem.",
  "compras.lancarNotas": "Lança a nota de compra, que dá entrada no estoque e gera a conta a pagar, sem abrir o Financeiro.",
  "compras.gerenciar": "Cria, edita e cancela pedidos de compra.",
  "orcamentos.aprovar": "Registra a aprovação que o cliente deu por telefone ou mensagem.",
  "orcamentos.aprovarDesconto": "Libera ou recusa o orçamento que passou do limite de desconto do perfil.",
  "orcamentos.verCusto": "Mostra o custo, o lucro e a margem. Nunca aparece para o cliente.",
  "orcamentos.alterarPrecoTabela": "Muda o preço que vem da tabela do cliente. Pede o motivo.",
  "orcamentos.trocarVendedor": "Passa o orçamento para outro vendedor. Pede o motivo.",
  "orcamentos.verSoProprios": "Limita: mostra só os orçamentos em que a pessoa é o vendedor.",
  "atendimento.atender": "Responde as conversas sem atendente e as da própria pessoa.",
  "atendimento.verTodas": "Mostra também as conversas dos outros atendentes.",
  "atendimento.gerenciar": "Configura o número e os modelos de mensagem, e transfere conversas.",
  "financeiro.medicoes": "Fatura as OS e os contratos do mês.",
  "financeiro.contasReceber": "Contas a receber: lança, dá baixa, emite boleto e cobra o cliente.",
  "financeiro.fluxoCaixa": "Contas a pagar, contas bancárias, extrato e transferências. Aprova despesas de campo.",
  "financeiro.conciliar": "Importa o extrato do banco e concilia. Pede também Fluxo de caixa.",
  "financeiro.folha": "Mostra e lança salários, benefícios e encargos dos colaboradores.",
  "financeiro.fiscal": "Emite NFS-e e configura os dados fiscais e o certificado da empresa.",
  "financeiro.perdas": "Marca a cobrança como perda, desfaz a perda e renegocia a dívida.",
  "financeiro.anteciparReembolso": "Paga um reembolso antes da data do grupo. Pede o motivo.",
  "financeiro.encargosBoleto": "Na emissão do boleto, muda a multa e os juros do padrão da empresa.",
  "financeiro.emitirNfe": "Emite, corrige e cancela a nota de venda de produto.",
  "financeiro.cancelarNfse": "Cancela ou substitui a NFS-e já autorizada.",
  "financeiro.aprovarPagamento": "Aprova ou recusa a conta a pagar antes do pagamento. Não vale para a conta que a própria pessoa lançou.",
  "financeiro.fecharMes": "O mês fechado não aceita lançar, mudar nem excluir.",
  "equipes.gerenciar": "Cadastra e edita colaboradores, equipes e habilidades.",
  "equipes.verMapa": "Mostra o mapa com a posição da equipe, sem cadastrar nem editar colaboradores.",
  "equipes.aprovarDespesas": "Vê, aprova e recusa as despesas de campo, sem o resto do Financeiro. Não vale para a própria despesa.",
  "equipes.ocultarDadosPessoais": "Limita: gerencia colaboradores sem ver CPF, RG e documentos.",
  "veiculos.checklist": "Preenche o checklist do veículo.",
  "veiculos.gerenciar": "Cadastra e edita veículos, manutenções e modelos de checklist.",
  "desempenho.revisar": "Decide se cada penalidade conta na nota e registra reclamação.",
  "desempenho.gerenciar": "Configura notas, premiação e comissões, e mostra os valores em reais.",
  "admissao.gerenciar": "Envia o convite, acompanha o preenchimento e baixa a ficha e os documentos.",
  "documentos.gerenciar": "Edita os modelos de documento da empresa.",
  "documentos.disciplinar": "Gera e mostra advertência e suspensão. Sem esta permissão, elas não aparecem na ficha.",
  "documentos.enviar": "Envia ao cliente a documentação da equipe, com dados dos colaboradores.",
  "configuracoes.gerenciar": "Altera as configurações, os usuários e os perfis de acesso.",
  "relatorios.exportar": "Baixa os relatórios em planilha.",
};

export const explicacaoDaAcao = (modulo: string, acao: Acao): string | undefined => EXPLICACAO_ACAO[`${modulo}.${acao}`];

/**
 * O que falta para a linha valer: com outra permissão marcada e sem "Ver", a tela do módulo não abre no escritório
 * (lib/permissoes › podeEntrarNoModulo); e conciliar pede também o fluxo de caixa. Só avisa: a marca é de quem edita.
 */
export function avisoDaLinha(p: Permissoes, m: ModuloDef): string | null {
  const tem = (a: Acao) => p[m.id]?.[a] === true;
  if (m.acoes.includes("visualizar") && !tem("visualizar") && m.acoes.some((a) => !ehRestritiva(a) && tem(a))) return "Sem “Ver”, a tela não abre no escritório.";
  if (m.id === "financeiro" && tem("conciliar") && !tem("fluxoCaixa")) return "Conciliar extrato pede também Fluxo de caixa.";
  return null;
}
