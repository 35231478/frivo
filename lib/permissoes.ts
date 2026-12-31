/**
 * Núcleo de controle de acesso por perfil (RBAC) do Frivo.
 * Arquivo puro (sem dependências de Node) — pode ser importado no servidor,
 * no client e no middleware (Edge). Só importa constantes de lib/ui/tokens.ts.
 */
import { corDado } from "@/lib/ui/tokens";

export type Acao =
  | "visualizar" | "criar" | "editar" | "excluir" | "concluir" | "aprovar"
  | "gerenciar" | "medicoes" | "contasReceber" | "fluxoCaixa" | "folha" | "fiscal" | "perdas" | "checklist" | "exportar"
  | "separar" | "revisar" | "disciplinar" | "enviar" | "verCusto" | "alterarPrecoTabela" | "liberarSemPedido" | "trocarVendedor" | "verSoProprios" | "anteciparReembolso" | "encargosBoleto" | "conciliar" | "emitirNfe" | "cancelarNfse" | "fecharMes" | "aprovarPagamento"
  | "contar" | "aprovarContagem" | "atender" | "verTodas" | "enviarRelatorio" | "conferirMateriais" | "concluirSemFotos" | "reabrir" | "garantiaCortesia" | "aprovarDespesas" | "verMapa" | "cadastrarProdutos" | "lancarNotas"
  | "aprovarDesconto" | "ocultarDadosPessoais" | "tratarParado" | "tratarAtencao" | "tratarReclamacao" | "tratarImpedimento";

export type Permissoes = Record<string, Partial<Record<Acao, boolean>>>;

/** Nome do ícone (lucide-react) que representa o módulo na UI — este arquivo não importa a biblioteca. */
export type IconeModulo =
  | "ClipboardList" | "Users" | "Thermometer" | "CalendarDays" | "QrCode" | "Package" | "ShoppingCart" | "Calculator"
  | "FileText" | "Wallet" | "UsersRound" | "Truck" | "Settings" | "BarChart3" | "LayoutDashboard" | "FileBadge" | "Trophy"
  | "UserPlus" | "FileSignature" | "MessageCircle" | "Building2" | "AlertTriangle" | "Gavel";
export interface ModuloDef { id: string; label: string; icone: IconeModulo; acoes: Acao[] }
export interface SecaoDef { id: string; label: string; modulos: ModuloDef[] }

export const ACOES_LABEL: Record<Acao, string> = {
  visualizar: "Visualizar",
  criar: "Criar",
  editar: "Editar",
  excluir: "Excluir",
  concluir: "Concluir",
  aprovar: "Aprovar",
  gerenciar: "Gerenciar",
  medicoes: "Medições",
  contasReceber: "Contas a receber",
  fluxoCaixa: "Fluxo de caixa",
  folha: "Custo de pessoal",
  fiscal: "Fiscal (NFS-e)",
  perdas: "Perdas (marcar/reverter)",
  checklist: "Checklist",
  exportar: "Exportar",
  separar: "Separar material",
  revisar: "Revisar penalidades",
  disciplinar: "Advertência e suspensão",
  enviar: "Enviar ao cliente",
  verCusto: "Ver custo e margem",
  alterarPrecoTabela: "Alterar preço de tabela",
  liberarSemPedido: "Liberar sem pedido do cliente",
  trocarVendedor: "Trocar vendedor",
  aprovarDesconto: "Aprovar desconto",
  verSoProprios: "Ver só os próprios",
  ocultarDadosPessoais: "Ocultar CPF, RG e documentos",
  anteciparReembolso: "Antecipar reembolso",
  encargosBoleto: "Mudar multa e juros do boleto",
  conciliar: "Conciliar extrato",
  emitirNfe: "Emitir NF-e",
  fecharMes: "Fechar e reabrir o mês",
  aprovarPagamento: "Aprovar pagamento",
  cancelarNfse: "Cancelar NFS-e",
  contar: "Contar estoque",
  aprovarContagem: "Aprovar contagem",
  atender: "Atender (sem dono e as suas)",
  verTodas: "Ver todas as conversas",
  enviarRelatorio: "Enviar relatório ao cliente",
  conferirMateriais: "Conferir materiais do campo",
  concluirSemFotos: "Concluir sem as fotos mínimas",
  reabrir: "Reabrir OS",
  garantiaCortesia: "Dar garantia fora do prazo",
  aprovarDespesas: "Aprovar despesas de campo",
  verMapa: "Ver o mapa",
  cadastrarProdutos: "Cadastrar produtos",
  lancarNotas: "Lançar notas de compra",
  tratarParado: "Tratar equipamento parado",
  tratarAtencao: "Tratar equipamento em atenção",
  tratarReclamacao: "Tratar reclamação do cliente",
  tratarImpedimento: "Tratar impedimento em campo",
};

/**
 * COM-1 — marcas que RESTRINGEM em vez de liberar: ligadas, a pessoa vê menos. Ficam fora de "todas as permissões"
 * (o perfil Administrador, o "Selecionar tudo" do editor de perfil): acesso total nunca nasce limitado.
 */
export const ACOES_RESTRITIVAS: readonly Acao[] = ["verSoProprios", "ocultarDadosPessoais"];
export const ehRestritiva = (a: Acao) => ACOES_RESTRITIVAS.includes(a);

/** Matriz de permissões agrupada por seção (fonte da verdade da UI e dos defaults). */
export const SECOES: SecaoDef[] = [
  {
    id: "operacao", label: "Operação", modulos: [
      // liberarSemPedido: o cliente exige o pedido dele (lib/pedido-cliente) e a OS/orçamento ainda não tem; com esta
      // permissão a pessoa libera a fatura, a NFS-e (e, no modo "para executar", o início) sem o pedido, com o motivo
      // na trilha. Perfil gravado antes não a tem (nenhum UPDATE em perfis); o administrador tem sempre.
      // verSoProprios (COM-1, restritiva): vê e busca só as OS ligadas aos orçamentos em que é o vendedor (ou criadas por ele)
      // enviarRelatorio (leva 05/12, R2): "Revisar e enviar" o relatório ao cliente, reenviar e cancelar/renovar o link
      // curto (lib/relatorio-envio). Perfil gravado antes não a tem (nenhum UPDATE em perfis): o dono liga em
      // Configurações › Perfis de acesso; o administrador tem sempre. A MESMA permissão vale no app do técnico (leva
      // campo, item 21): sem ela, o "Enviar relatório pelo WhatsApp" some e fica só "Baixar PDF do relatório".
      // conferirMateriais (A17): aprovar a conferência dos materiais dentro da OS (OP M2, 18/12: a fila do menu saiu;
      // corrigir pede também "editar").
      // Perfil gravado antes não a tem (nenhum UPDATE em perfis): o dono liga; o administrador tem sempre; o perfil
      // Supervisor novo nasce com ela.
      // concluirSemFotos (item 16, 2ª rodada do app): no Concluir do app, "Concluir mesmo assim" com equipamento abaixo
      // das fotos mínimas do tipo de OS (lib/tecnico/fotos-minimas); o servidor confere de novo e o histórico da OS diz
      // quem pulou. Perfil gravado antes não a tem (nenhum UPDATE em perfis): o dono liga; o administrador tem sempre; o
      // perfil Supervisor novo nasce com ela; o Técnico não.
      // reabrir (REABRIR OS, 19/12): "Reabrir" na OS e na atividade concluídas, com motivo (lib/os/reabrir.ts). O
      // Administrador tem por padrão (o SQL 2027-06-20_ordens_reabrir.sql liga nos perfis Administrador já gravados);
      // o Supervisor novo nasce com ela (24/12; nos já gravados, docs/sql-opcional/perfis-supervisor-reabrir-os.sql); os
      // outros perfis o dono liga na tela.
      // garantiaCortesia (lote 8, decisão do Edione): "Garantia por cortesia" fora do prazo, com motivo
      // (lib/garantia/regras). Administrador e Supervisor por padrão (o SQL 2027-07-04_garantia_cortesia.sql liga nos
      // perfis Administrador e Supervisor já gravados); os outros perfis o dono liga na tela.
      { id: "ordens", label: "Ordens de serviço", icone: "ClipboardList", acoes: ["visualizar", "criar", "editar", "concluir", "excluir", "liberarSemPedido", "verSoProprios", "enviarRelatorio", "conferirMateriais", "concluirSemFotos", "reabrir", "garantiaCortesia"] },
      // CHAT-1: a tela Conversas por PESSOA (a conversa com cada técnico, com e sem OS): ver e enviar. As mensagens com
      // OS seguem também a permissão de OS e o "Ver só os próprios"; a visão por OS pede só "OS › Visualizar". Perfil
      // gravado antes não a tem (nenhum UPDATE em perfis): o administrador liga na tela; o administrador tem sempre.
      { id: "conversas", label: "Conversas", icone: "MessageCircle", acoes: ["visualizar", "enviar"] },
      { id: "clientes", label: "Clientes", icone: "Users", acoes: ["visualizar", "criar", "editar", "excluir"] },
      { id: "equipamentos", label: "Equipamentos", icone: "Thermometer", acoes: ["visualizar", "criar", "editar", "excluir"] },
      { id: "pmoc", label: "PMOC", icone: "FileBadge", acoes: ["visualizar", "criar", "editar", "excluir"] },
      // OCORRÊNCIAS (A34): tratar cada tipo (o painel Operacional › Ocorrências, as ações e os avisos). Sem
      // "visualizar": entra quem trata algum tipo e vê só os tipos que trata (podeEntrarNoModulo). Perfil gravado antes
      // não as tem (nenhum UPDATE em perfis): o dono liga em Configurações › Perfis de acesso; o administrador tem
      // sempre; o perfil Supervisor novo nasce com as quatro. Sem ninguém com a permissão, o tipo cai no administrador.
      { id: "ocorrencias", label: "Pendências técnicas", icone: "AlertTriangle", acoes: ["tratarParado", "tratarAtencao", "tratarReclamacao", "tratarImpedimento"] },
      // RETORNO PROGRAMADO (09/12): ver as próximas manutenções (ficha do cliente, Pendências, Retornos previstos) e
      // gerenciar (combinar, editar, excluir, confirmar, adiar, desistir). Perfil gravado antes não a tem (nenhum UPDATE
      // em perfis): o dono liga em Configurações › Perfis de acesso; o administrador tem sempre; o Gestor novo nasce com as duas.
      { id: "retornos", label: "Retorno programado", icone: "CalendarDays", acoes: ["visualizar", "gerenciar"] },
      // PROJETOS / OBRAS (O-1): a obra, as etapas, as OS geradas e os documentos. Perfil gravado antes não a tem (nenhum
      // UPDATE em perfis): o dono liga em Configurações › Perfis de acesso; o administrador tem sempre.
      // verCusto (O-2, PR B): a planilha de custo, os modelos de composição, a mão de obra prevista e o resultado
      // previsto (lucro e margem) da obra — na tela e no servidor. Nenhum perfil existente ganha: o dono liga.
      // medicoes (O-4): o plano de recebimento e a forma de faturamento da obra (e, no PR B, emitir medição) — mexe no
      // contas a receber. Nenhum perfil existente ganha: o dono liga.
      { id: "projetos", label: "Obras", icone: "Building2", acoes: ["visualizar", "criar", "editar", "excluir", "verCusto", "medicoes"] },
      { id: "calendario", label: "Agenda", icone: "CalendarDays", acoes: ["visualizar"] },
      { id: "qrcodes", label: "QR Codes", icone: "QrCode", acoes: ["visualizar", "gerenciar"] },
      // Estoque: ver saldos/extrato; gerenciar = lançar entrada, ajuste e inventário
      // contar (ESTOQUE-CONTAGEM): ser escolhido para contar e contar pelo celular, às cegas (não vê saldo nem custo);
      // aprovarContagem: abrir a contagem, ver a conferência (diferenças com valor), aprovar, pedir recontagem e
      // cancelar. Perfis gravados antes não as têm (nenhum UPDATE em perfis): o dono liga; o administrador tem sempre.
      // cadastrarProdutos (24/12): produtos, categorias, marcas e unidades sem as Configurações
      // (lib/estoque/produtos-acesso). Perfil gravado antes não a tem (nenhum UPDATE em perfis): o administrador tem
      // sempre; o Almoxarife pronto nasce com ela.
      { id: "estoque", label: "Estoque", icone: "Package", acoes: ["visualizar", "gerenciar", "separar", "contar", "aprovarContagem", "cadastrarProdutos"] },
      // Compras: ver pedidos de compra, baixar/enviar o PC ao fornecedor; gerenciar = criar PC avulso,
      // editar e cancelar qualquer pedido. Só quem tem Compras pode ser o comprador responsável.
      // lancarNotas (24/12): lançar a nota de compra, que gera a conta a pagar, sem o resto do financeiro
      // (lib/compras/lancar-acesso). Pede também Estoque › Gerenciar. Perfil gravado antes não a tem.
      { id: "compras", label: "Compras", icone: "ShoppingCart", acoes: ["visualizar", "gerenciar", "lancarNotas"] },
    ],
  },
  {
    id: "comercial", label: "Comercial", modulos: [
      // verCusto: custo dos produtos/materiais, lucro e margem no Editar orçamento. Nunca vai ao PDF nem ao link do
      // cliente; sem ela, o custo nem chega ao navegador (lib/orcamentos/estoque-margem-server). Padrão: só administrador.
      // alterarPrecoTabela: o preço que vem da tabela de preço do cliente fica travado no orçamento E na OS; com
      // esta permissão a pessoa altera, informando o motivo (vai para a trilha). Perfil gravado antes não a tem
      // (fica travado); o administrador tem sempre (lib/precos/trava-tabela).
      // trocarVendedor (COM-1): o vendedor nasce = quem criou e fica travado; com esta permissão a pessoa troca,
      // informando o motivo (vai para a trilha). Perfil gravado antes não a tem; o administrador tem sempre.
      // aprovarDesconto (24/12): decide o orçamento que passou do Limite de desconto do perfil de quem salvou. Perfil gravado
      // antes não a tem; na empresa nova, só o Administrador e o Supervisor nascem com ela (lib/orcamentos/aprovacao-desconto).
      { id: "orcamentos", label: "Orçamentos", icone: "Calculator", acoes: ["visualizar", "criar", "editar", "aprovar", "aprovarDesconto", "excluir", "verCusto", "alterarPrecoTabela", "trocarVendedor", "verSoProprios"] },
      // excluir = CANCELAR o contrato (nada é apagado), como em OS e orçamentos. Perfil gravado antes desta
      // permissão não a tem: o administrador marca em Configurações › Perfis de acesso (o SQL opcional está
      // em docs/sql-opcional/contratos-excluir.sql). Administrador e super admin podem tudo, sem nada no banco.
      { id: "contratos", label: "Contratos", icone: "FileText", acoes: ["visualizar", "criar", "editar", "excluir"] },
      // ATENDIMENTO WHATSAPP (Fase 1) — o módulo da empresa "whatsapp" (padrão DESLIGADO) × estas ações:
      //  - atender: vê as conversas SEM DONO e as SUAS, assume e responde;
      //  - verTodas: vê as conversas de todo mundo (o dono do negócio, a supervisão);
      //  - gerenciar: o número de WhatsApp da empresa (Configurações), os modelos, transferir e tirar o dono.
      // Sem "visualizar": entra quem tem qualquer uma (podeEntrarNoModulo). Perfil gravado antes não a tem (nenhum
      // UPDATE em perfis): o dono liga em Configurações › Perfis de acesso; o administrador tem sempre.
      { id: "atendimento", label: "Atendimento pelo WhatsApp", icone: "MessageCircle", acoes: ["atender", "verTodas", "gerenciar"] },
      // DOCUMENTOS DA EMPRESA (Licitações, fase 1): o cofre de certidões, contrato social, balanços e alvarás com
      // validade. O módulo da empresa "documentosEmpresa" nasce DESLIGADO. Perfil gravado antes não a tem (nenhum
      // UPDATE em perfis): o dono liga em Configurações › Perfis de acesso; o administrador tem sempre; os perfis
      // Supervisor e Financeiro novos nascem com as quatro (tabela D3 da proposta de Licitações).
      { id: "documentosEmpresa", label: "Documentos da empresa", icone: "FileBadge", acoes: ["visualizar", "criar", "editar", "excluir"] },
      // LICITAÇÕES (fase 1): o quadro e o cartão de cada licitação. O módulo da empresa "licitacoes" nasce DESLIGADO.
      // A chave é "licitacao" (no singular) DE PROPÓSITO: a antiga, no plural, ainda mora em perfis gravados antes (o
      // módulo-fantasma de docs/golive-acabamentos.md › e) e não pode voltar a conceder nada sozinha. Perfil gravado
      // antes não tem esta (nenhum UPDATE em perfis): o dono liga; o administrador tem sempre; o Supervisor novo nasce
      // com as quatro e o Financeiro só com "Visualizar" (tabela D3 da proposta).
      { id: "licitacao", label: "Licitações", icone: "Gavel", acoes: ["visualizar", "criar", "editar", "excluir"] },
    ],
  },
  {
    id: "financeiro", label: "Financeiro", modulos: [
      // "folha" = Custo de pessoal (RH): salários, benefícios, encargos e importação de colaboradores
      // "fiscal" = dados fiscais da empresa como emitente de NFS-e (certificado, regime, PlugNotas)
      // "perdas" = marcar uma cobrança como perda (inadimplência) e reverter — gerente/administrador
      // "anteciparReembolso" = tirar um reembolso de despesa de campo do grupo e pagar antes (motivo obrigatório)
      // "encargosBoleto" = na emissão do boleto, mudar a multa e os juros do padrão da empresa (Configurações › Banco Inter)
      // "conciliar" (Conciliação PR5) = importar o extrato, conciliar, arquivar, desfazer e configurar a conciliação.
      // Ver o extrato e as pendências continua no "fluxoCaixa"; conciliar pede os dois (prisma/sql/2027-06-26_permissao_conciliar.sql
      // deu a ação a todo perfil que já tinha o fluxo de caixa)
      // "emitirNfe" = NF-e de produto (PR2): emitir, cancelar e corrigir a nota de venda de produto. Separada de "fiscal"
      // (que configura o emitente, as regras e a série). Perfil gravado antes não a tem (nenhum UPDATE em perfis): o
      // dono liga em Configurações › Perfis de acesso; o administrador tem sempre; o Financeiro novo nasce com ela.
      // "fecharMes" = Fechamento do mês: fechar e reabrir o mês do financeiro (mês fechado não aceita lançar, mudar nem
      // excluir naquela competência). Perfil gravado antes não a tem (nenhum UPDATE em perfis): o dono liga em
      // Configurações › Perfis de acesso; o administrador tem sempre; o Financeiro novo nasce com ela.
      // "cancelarNfse" = cancelar (ou substituir) a NFS-e autorizada e registrar o cancelamento feito na prefeitura
      // (lib/nfse/cancelamento-server). Separada de "fiscal": quem emite não cancela sem o dono ligar. Perfil gravado antes
      // não a tem (nenhum UPDATE em perfis): o dono liga em Configurações › Perfis de acesso; o administrador tem sempre;
      // o Financeiro novo nasce com ela.
      // "aprovarPagamento" = aprovar e recusar a conta a pagar quando a empresa exige (Configurações › Aprovar pagamento;
      // lib/financeiro/aprovacao-pagamento). Nenhum perfil pronto nasce com ela: o dono liga em Perfis de acesso; o
      // administrador tem sempre. Ninguém aprova a conta que lançou, nem o administrador.
      { id: "financeiro", label: "Financeiro", icone: "Wallet", acoes: ["visualizar", "medicoes", "contasReceber", "fluxoCaixa", "conciliar", "folha", "fiscal", "perdas", "anteciparReembolso", "encargosBoleto", "emitirNfe", "cancelarNfse", "fecharMes", "aprovarPagamento"] },
    ],
  },
  {
    id: "equipe", label: "Equipe", modulos: [
      // ocultarDadosPessoais (restritiva; decisão de 22/12): quem gerencia a equipe sem ver o CPF, o RG e os documentos do
      // colaborador (`veDadosPessoais`). Ligada só no Supervisor pronto; perfil gravado antes não a tem (nenhum UPDATE em
      // perfis) e continua vendo; o administrador vê sempre.
      // aprovarDespesas (24/12): ver, aprovar e recusar as despesas de campo sem o resto do financeiro
      // (lib/despesas-campo/acesso). Do módulo Financeiro. O Supervisor pronto nasce com ela (decisão do Edione, 24/12);
      // perfil gravado antes não a tem (nenhum UPDATE em perfis): o dono liga em Perfis de acesso. Quem aprova só por
      // ela não aprova a própria despesa.
      // verMapa (24/12): só consultar o Mapa, sem gerenciar a equipe (lib/operacao/mapa-acesso). Perfil gravado antes não a
      // tem; quem gerencia a equipe continua vendo o Mapa sem ela.
      { id: "equipes", label: "Equipes / Colaboradores", icone: "UsersRound", acoes: ["visualizar", "gerenciar", "excluir", "aprovarDespesas", "verMapa", "ocultarDadosPessoais"] },
      { id: "veiculos", label: "Veículos", icone: "Truck", acoes: ["visualizar", "checklist", "gerenciar", "excluir"] },
      // Desempenho (manutenção): ver = painel, ranking e fichas; revisar = decidir "conta / não conta" na
      // lista de penalidades e registrar reclamação; gerenciar = configurar perfis, pesos, faixas, valores,
      // premiação e o link da TV (e ver os valores em reais)
      { id: "desempenho", label: "Desempenho", icone: "Trophy", acoes: ["visualizar", "revisar", "gerenciar"] },
      // Admissão digital: gerar o convite, acompanhar o preenchimento, baixar a ficha e os
      // documentos, cancelar. Dado sensível do colaborador — fica separado de "Equipes".
      { id: "admissao", label: "Admissão digital", icone: "UserPlus", acoes: ["gerenciar"] },
      // Documentos do colaborador: "gerenciar" = os MODELOS da empresa (Configurações); "criar" =
      // gerar e assinar um documento na ficha de alguém; "disciplinar" = advertência e suspensão,
      // que é papel sensível — quem não tem não gera E não vê na lista de documentos da pessoa;
      // "enviar" = montar o pacote de documentação da equipe e mandá-lo ao CLIENTE (link, zip ou
      // e-mail). É dado de pessoa saindo da empresa: ação própria, que ninguém herda de "criar".
      { id: "documentos", label: "Documentos do colaborador", icone: "FileSignature", acoes: ["criar", "gerenciar", "disciplinar", "enviar"] },
    ],
  },
  {
    id: "sistema", label: "Sistema", modulos: [
      { id: "configuracoes", label: "Configurações", icone: "Settings", acoes: ["visualizar", "gerenciar"] },
      { id: "relatorios", label: "Relatórios", icone: "BarChart3", acoes: ["visualizar", "exportar"] },
    ],
  },
];

/** Todos os módulos achatados (inclui "dashboard", sempre visualizável). */
export const MODULOS: ModuloDef[] = [
  { id: "dashboard", label: "Início", icone: "LayoutDashboard", acoes: ["visualizar"] },
  ...SECOES.flatMap((s) => s.modulos),
];
const MODULOS_POR_ID = new Set(MODULOS.map((m) => m.id));

/**
 * Só os módulos que EXISTEM no cadastro de perfis. Um perfil gravado há tempos pode trazer chave de módulo
 * que saiu do sistema (o caso real está em docs/golive-acabamentos.md › e: um módulo que só existia como
 * permissão, sem tela nem rota). Essa chave não concede nada a ninguém, mas não deve viajar no token nem ser
 * regravada:
 *   • no LOGIN (`permissoesDoUsuario`) ela fica de fora do token;
 *   • ao SALVAR um perfil (cadastro de perfis) ela não é gravada de novo.
 * O banco NÃO é varrido: o perfil antigo continua como está até alguém salvá-lo (nada de UPDATE em massa
 * em dado de cliente). As AÇÕES de um módulo conhecido passam intactas — só a chave do módulo é filtrada.
 */
export function soModulosConhecidos(p: Permissoes): Permissoes {
  const n: Permissoes = {};
  for (const [modulo, acoes] of Object.entries(p ?? {})) if (MODULOS_POR_ID.has(modulo)) n[modulo] = acoes;
  return n;
}

export function permissoesVazias(): Permissoes {
  const p: Permissoes = {};
  for (const m of MODULOS) { p[m.id] = {}; for (const a of m.acoes) p[m.id][a] = false; }
  p.dashboard = { visualizar: true }; // dashboard sempre liberado
  return p;
}

export function permissoesTotais(): Permissoes {
  const p: Permissoes = {};
  for (const m of MODULOS) { p[m.id] = {}; for (const a of m.acoes) p[m.id][a] = !ehRestritiva(a); }
  return p;
}

/** Constrói um objeto de permissões a partir de um mapa parcial (resto = false). */
export function montarPermissoes(parcial: Record<string, Acao[]>): Permissoes {
  const p = permissoesVazias();
  for (const [modulo, acoes] of Object.entries(parcial)) {
    if (!p[modulo]) p[modulo] = {};
    for (const a of acoes) p[modulo][a] = true;
  }
  return p;
}

/** A mesma ação com outro nome em um módulo: em Obras é Medições; no Financeiro, Faturamento de contratos (30/12/2026) */
const ACAO_NO_MODULO: Record<string, string> = { "financeiro.medicoes": "Faturamento de contratos" };
export const rotuloDaAcao = (modulo: string, acao: Acao): string => ACAO_NO_MODULO[`${modulo}.${acao}`] ?? ACOES_LABEL[acao];

/** "Financeiro › Fiscal (NFS-e)": nome da permissão como aparece no cadastro de perfis. */
export const rotuloPermissao = ([modulo, acao]: [string, Acao]) =>
  `${MODULOS.find((m) => m.id === modulo)?.label ?? modulo} › ${rotuloDaAcao(modulo, acao)}`;

/**
 * Verifica permissão. Usuário com role ADMIN tem acesso total (administrador
 * master), independente do perfil.
 */
/**
 * Marca de somente leitura nas permissões DA SESSÃO (nunca gravada num perfil): a assinatura do Frivo em atraso depois
 * da carência deixa a empresa toda só vendo, administrador incluído. Vai como um "módulo" a mais, para o tipo não mudar.
 */
export const MARCA_SOMENTE_LEITURA = "_somenteLeitura";
export const comMarcaSomenteLeitura = (p: Permissoes | null | undefined): Permissoes => ({ ...(p ?? {}), [MARCA_SOMENTE_LEITURA]: { visualizar: true } });
export const temMarcaSomenteLeitura = (p: Permissoes | null | undefined) => p?.[MARCA_SOMENTE_LEITURA]?.visualizar === true;
/** As permissões do perfil sem a marca: para regras que restringem ou só leem (a marca nunca as liga nem desliga) */
export const semMarcaSomenteLeitura = (p: Permissoes | null | undefined): Permissoes | null | undefined => {
  if (!temMarcaSomenteLeitura(p)) return p;
  const { [MARCA_SOMENTE_LEITURA]: _marca, ...resto } = p!;
  return resto;
};
/**
 * Assinatura em atraso no APP DO COLABORADOR: o técnico nunca fica preso no meio da OS. Estas ações continuam valendo
 * (para quem já as tem no perfil), só nas rotas do app (lib/assinatura/bloqueio › ROTAS_DO_CAMPO) e na tela dele. Todo
 * o resto segue somente leitura: OS nova, reabrir, relatório ao cliente, contagem de estoque.
 */
export const MARCA_DO_CAMPO = "_campo";
const CONTINUA_NO_CAMPO = new Set(["ordens.editar", "ordens.concluir", "ordens.concluirSemFotos", "equipamentos.criar", "equipamentos.editar", "veiculos.checklist"]);
export const comMarcaDoCampo = (p: Permissoes | null | undefined): Permissoes | null | undefined =>
  temMarcaSomenteLeitura(p) ? { ...p, [MARCA_DO_CAMPO]: { visualizar: true } } : p;

export function pode(
  permissoes: Permissoes | null | undefined,
  modulo: string,
  acao: Acao = "visualizar",
  role?: string,
): boolean {
  // Somente leitura vale antes do papel: nem o administrador grava (o middleware recusa as gravações do mesmo jeito)
  if (acao !== "visualizar" && temMarcaSomenteLeitura(permissoes)
    && !(permissoes?.[MARCA_DO_CAMPO]?.visualizar === true && CONTINUA_NO_CAMPO.has(`${modulo}.${acao}`))) return false;
  if (role === "ADMIN" || role === "SUPER_ADMIN") return true;
  if (modulo === "dashboard") return true;
  if (!permissoes) return false;
  return permissoes[modulo]?.[acao] === true;
}

/** O perfil tem a marca "Ocultar CPF, RG e documentos"? (o administrador nunca é limitado) */
export const ocultaDadosPessoais = (permissoes: Permissoes | null | undefined, role?: string): boolean =>
  role !== "ADMIN" && role !== "SUPER_ADMIN" && pode(semMarcaSomenteLeitura(permissoes), "equipes", "ocultarDadosPessoais", role);

/**
 * CPF, RG e documentos do colaborador: quem gerencia colaboradores vê, a não ser que o perfil tenha a marca "Ocultar CPF,
 * RG e documentos" (o Supervisor pronto). O administrador vê sempre.
 */
export function veDadosPessoais(permissoes: Permissoes | null | undefined, role?: string): boolean {
  // Ver é leitura: a marca de somente leitura (assinatura em atraso) não esconde nem revela o dado pessoal
  return pode(semMarcaSomenteLeitura(permissoes), "equipes", "gerenciar", role) && !ocultaDadosPessoais(permissoes, role);
}

/**
 * Pode ENTRAR na área do módulo? É a pergunta do portão do middleware e do menu.
 *  - módulo com a ação "visualizar" (quase todos): é ela que abre a área;
 *  - módulo SEM "visualizar" (Admissão digital, Documentos do colaborador): não há o que "ver"
 *    separado de fazer — entra quem tem QUALQUER ação do módulo, e a página confere a ação certa.
 * Assim o portão nunca exige uma ação que o módulo não tem (o bug do /admissoes, em que só o
 * administrador master passava), e quem não tem nada do módulo continua barrado já no portão.
 */
export function podeEntrarNoModulo(
  permissoes: Permissoes | null | undefined,
  modulo: string,
  role?: string,
): boolean {
  const def = MODULOS.find((m) => m.id === modulo);
  if (!def || def.acoes.includes("visualizar")) return pode(permissoes, modulo, "visualizar", role);
  return def.acoes.some((a) => pode(permissoes, modulo, a, role));
}

/**
 * Permissões efetivas de um usuário no login:
 * - role ADMIN (administrador master) → acesso total;
 * - perfil de acesso ATIVO → permissões do perfil;
 * - sem perfil (ou perfil inativo) → nenhuma permissão além do dashboard.
 *   Antes, "sem perfil" liberava tudo — tirar o perfil de alguém deve restringir, não liberar.
 */
export function permissoesDoUsuario(usuario: {
  role?: string | null;
  perfilAcesso?: { ativo?: boolean | null; tipo?: string | null; permissoes: unknown } | null;
}): Permissoes {
  if (usuario.role === "ADMIN" || usuario.role === "SUPER_ADMIN") return permissoesTotais();
  const perfil = usuario.perfilAcesso;
  if (!perfil || perfil.ativo === false || !perfil.permissoes || typeof perfil.permissoes !== "object") {
    return permissoesVazias();
  }
  const conhecidas = soModulosConhecidos(perfil.permissoes as Permissoes);
  // Perfil somente leitura (o Contador): nunca passa do perfil pronto do tipo, mesmo com mais marcas ligadas na matriz
  if (perfilSomenteLeitura(perfil.tipo) && PRESETS[perfil.tipo!]) return limitarAoPerfilPronto(conhecidas, PRESETS[perfil.tipo!]);
  return conhecidas;
}

/**
 * Lista ("modulo.acao") das permissões de `alvo` que `base` NÃO tem. Vazia = alvo cabe em base.
 * Usada para impedir que alguém conceda (a si ou a outro) mais acesso do que ele mesmo tem.
 */
export function permissoesExcedentes(
  base: Permissoes | null | undefined,
  alvo: Permissoes | null | undefined,
  roleBase?: string,
): string[] {
  if (roleBase === "ADMIN") return [];
  const faltando: string[] = [];
  for (const [modulo, acoes] of Object.entries(alvo ?? {})) {
    if (modulo === "dashboard") continue;
    // Módulo que não existe mais não concede nada: a chave pode estar num perfil gravado antes (o banco não é
    // varrido), mas não pode travar quem edita o perfil por uma permissão invisível (ver soModulosConhecidos)
    if (!MODULOS_POR_ID.has(modulo)) continue;
    for (const [acao, ligado] of Object.entries(acoes ?? {})) {
      // Caçada PC3-1: "Ver só os próprios" ligado no alvo é MENOS acesso (restrição), não um acesso a mais. Antes o
      // perfil Vendas padrão contava como "além do seu" e o gestor não atribuía, editava nem inativava ninguém com ele.
      // O mesmo para "Ocultar CPF, RG e documentos": esconder dado não é acesso a mais (conferido ao contrário, abaixo)
      if (ehRestritiva(acao as Acao)) continue;
      if (ligado === true && base?.[modulo]?.[acao as Acao] !== true) faltando.push(`${modulo}.${acao}`);
    }
    // E o contrário: quem só vê os próprios não concede ver tudo (o alvo usa o módulo sem a restrição que a base tem)
    const usaOModulo = Object.entries(acoes ?? {}).some(([acao, ligado]) => ligado === true && !ehRestritiva(acao as Acao));
    for (const r of ACOES_RESTRITIVAS) {
      if (usaOModulo && base?.[modulo]?.[r] === true && acoes?.[r] !== true) faltando.push(`${modulo}.sem-${r}`);
    }
  }
  // Quem não vê os dados pessoais não dá (nem alcança) um acesso que os vê
  const e = alvo?.equipes;
  if (base?.equipes?.ocultarDadosPessoais === true && e?.gerenciar === true && e.ocultarDadosPessoais !== true) faltando.push("equipes.ocultarDadosPessoais");
  return faltando;
}

/** Mapeia o primeiro segmento da rota para um módulo de permissão. */
const ROTA_MODULO: Record<string, string> = {
  dashboard: "dashboard",
  clientes: "clientes",
  localizacoes: "clientes", // Clientes › Localizações: os locais de todos os clientes
  equipamentos: "equipamentos",
  pmoc: "pmoc",
  ocorrencias: "ocorrencias", // A34: sem "visualizar" — entra quem trata algum tipo
  retornos: "retornos",
  projetos: "projetos",
  ordens: "ordens",
  prazos: "ordens",
  tecnico: "ordens", // app do técnico (Meu dia)
  calendario: "calendario",
  "linha-do-tempo": "calendario", // Operações › Linha do tempo: a OS no tempo, como a Agenda
  qrcodes: "qrcodes",
  orcamentos: "orcamentos",
  contratos: "contratos",
  financeiro: "financeiro",
  equipes: "equipes",
  colaboradores: "equipes",
  admissoes: "admissao",            // sem "visualizar": entra quem tem alguma ação (podeEntrarNoModulo)
  "documentacao-equipe": "documentos", // idem; a página exige "Documentos › Enviar ao cliente"
  "documentos-em-lote": "documentos", // idem; a página exige "Documentos › Gerar"
  desempenho: "desempenho",
  veiculos: "veiculos",
  estoque: "estoque",
  configuracoes: "configuracoes",
  servicos: "configuracoes",
  compras: "compras",
  "leads-site": "orcamentos",   // leads do site são orçamentos (nome/WhatsApp/valores)
  atendimento: "atendimento",   // Atendimento WhatsApp: sem "visualizar" — entra quem tem alguma ação
  "documentos-empresa": "documentosEmpresa",
  licitacoes: "licitacao", // o endereço é no plural; a permissão, no singular (ver SECOES)
};

/**
 * Itens de Configurações cuja permissão NÃO é "Configurações › Visualizar": cada um tem o módulo e a
 * ação próprios (lib/navegacao/configuracoes.ts). A rota antiga deles só redireciona para a página
 * de Configurações, que confere item a item — por isso não passa pelo portão de "Configurações".
 * (Um teste mantém esta lista igual à dos itens com permissão própria.)
 */
// NF-e de produto (PR1): "nfe-produto" pede Financeiro › Fiscal, como os Dados fiscais
export const CONFIG_COM_PERMISSAO_PROPRIA = ["dados-fiscais", "nfe-produto", "admissao", "modelos-documento", "whatsapp"];

/**
 * Retorna o módulo da rota — aquele em que o middleware exige poder ENTRAR (`podeEntrarNoModulo`:
 * "visualizar", ou qualquer ação quando o módulo não tem "visualizar") — ou null se a rota não tem
 * esse portão. Rota sem portão NÃO é rota aberta: é rota em que a PÁGINA confere sozinha a
 * permissão certa (e o servidor confere de novo em cada rota de API). Entram aqui as telas cuja
 * permissão é uma AÇÃO que não depende de "visualizar" o módulo do endereço — sem isso o menu
 * mostra o item e o middleware barra quem tem a permissão. (A página de Configurações também sai
 * do portão, mas por `portaoBarra`: o módulo dela continua sendo "configuracoes".)
 */
export function moduloDaRota(pathname: string): string | null {
  const segs = pathname.split("/").filter(Boolean);
  const seg = segs[0];
  if (!seg) return null;
  // Exceção: os modelos de checklist da frota moram em /configuracoes, mas o link fica no
  // grupo Frota — quem tem "veiculos" entra sem precisar de "configuracoes" (I3)
  if (seg === "configuracoes" && segs[1] === "checklists-veiculo") return "veiculos";
  // Exceção: preencher o checklist de veículo é de quem tem "Veículos › Checklist", mesmo sem "Veículos › Visualizar"
  // (quem só preenche, como o motorista). A página confere sozinha: Checklist ou Visualizar.
  if (seg === "veiculos" && segs[1] === "checklist" && segs.length === 2) return null;
  // Exceção: o DETALHE de um pedido de compra decide sozinho quem entra (podeVerPedido: Compras,
  // comprador designado, quem pediu ou quem vê a OS/orçamento) — é para lá que o sino do
  // solicitante leva quando chega a NF do pedido dele (Compras 2/2)
  if (seg === "compras" && segs[1] === "pedidos" && segs.length === 3 && segs[2] !== "novo") return null;
  // Exceção (E4.1): a fila "A separar" e a tela de separação são de quem tem "Estoque › Separar material",
  // mesmo sem "Estoque › Visualizar" (o almoxarife que só separa) — a página confere a ação sozinha
  if (seg === "estoque" && (segs[1] === "separacao" || segs[1] === "devolucao")) return null;
  // Exceção (ESTOQUE-CONTAGEM): as contagens são de quem tem "Estoque › Contar" ou "Aprovar contagem", mesmo sem
  // "Estoque › Visualizar" (quem só conta) — a página confere a ação sozinha
  if (seg === "estoque" && segs[1] === "contagens") return null;
  // Estoque › Produtos, Categorias, Marcas e Unidades: Configurações › Visualizar ou Estoque › Cadastrar produtos — a
  // página confere sozinha (lib/estoque/produtos-acesso). As Tabelas de preços seguem só nas Configurações.
  if (seg === "estoque" && ["produtos", "categorias-produto", "marcas", "unidades"].includes(segs[1])) return null;
  if (seg === "estoque" && segs[1] === "tabelas-preco") return "configuracoes";
  // Exceção (Acesso e contador, PR 3): as NOTAS RECEBIDAS (as NF-e de compra) são de quem tem "Estoque › Visualizar" OU
  // "Financeiro › Fiscal" (o contador vê as notas recebidas sem ver o estoque) — a página confere sozinha
  // (`podeVerNotasRecebidas`)
  if (seg === "estoque" && segs[1] === "notas") return null;
  // Exceção (24/12): Situação dos orçamentos mora nos relatórios do Financeiro, mas é de quem tem "Orçamentos › Visualizar"
  // (com "Ver só os próprios"): o vendedor vê os motivos dos perdidos dele sem ver o financeiro. A página confere o mesmo.
  if (seg === "financeiro" && segs[1] === "relatorios" && segs[2] === "situacao-orcamentos") return "orcamentos";
  // Exceção: Equipes › App do colaborador é de quem tem "Configurações › Gerenciar" — o endereço
  // mora em /equipes, mas não pede "Equipes › Visualizar". A página confere a ação sozinha.
  if (seg === "equipes" && segs[1] === "app-colaborador") return null;
  // Exceção: Operações › Cumprimento de prazos é do módulo Relatórios ("Relatórios › Visualizar") —
  // o endereço mora em /ordens, mas quem lê o relatório do SLA não precisa ver a lista de OS.
  // A página confere a permissão sozinha (e manda para /ordens quem não a tem).
  if (seg === "ordens" && segs[1] === "cumprimento") return null;
  // CHAT-1: Conversas entra com "OS › Visualizar" (a visão por OS) OU "Conversas" (a por pessoa). A página confere
  // sozinha (e manda para /sem-permissao quem não tem nenhuma das duas).
  if (seg === "conversas") return null;
  // Exceção (24/12): as despesas de campo são de quem vê o financeiro OU de quem as aprova ("Equipes › Aprovar despesas de
  // campo"). A página confere sozinha (lib/despesas-campo/acesso).
  if (seg === "financeiro" && segs[1] === "despesas-campo") return null;
  return ROTA_MODULO[seg] ?? null;
}

/**
 * Acesso e contador, PR 3: as notas RECEBIDAS (as NF-e de compra: lista, detalhe, XML, DANFE). Fazem parte do fiscal
 * tanto quanto do estoque: quem tem "Financeiro › Fiscal" (o contador) as vê, mesmo sem ver o estoque. Importar,
 * lançar e descartar continuam pedindo "Estoque › Gerenciar".
 */
export function podeVerNotasRecebidas(permissoes: Permissoes | null | undefined, role?: string): boolean {
  return pode(permissoes, "estoque", "visualizar", role) || pode(permissoes, "financeiro", "fiscal", role);
}

/**
 * A página de Configurações (e a rota antiga dos itens com permissão própria, que só redireciona
 * para ela) se guarda sozinha: mostra só os cartões que o perfil pode abrir e manda para
 * /sem-permissao quem não pode abrir nenhum. Quem tem só "Financeiro › Fiscal", "Admissão digital"
 * ou os modelos de documento chega ao item dele — sem ver o resto.
 *
 * Fica FORA de `moduloDaRota` de propósito: o módulo de /configuracoes continua sendo
 * "configuracoes", porque é por ele que os cartões comuns (Empresa, Preferências…) decidem quem vê.
 */
function configuracoesSeGuarda(pathname: string): boolean {
  const segs = pathname.split("/").filter(Boolean);
  return segs[0] === "configuracoes" && (segs.length === 1 || (segs.length === 2 && CONFIG_COM_PERMISSAO_PROPRIA.includes(segs[1])));
}

/**
 * Quem VÊ fornecedores: as mesmas permissões de "listar" do cadastro de fornecedores (lib/cadastros/registro.ts;
 * teste em cadastro-unico.test.ts). A tela única não abre fornecedor para quem não o via antes.
 */
export const VER_FORNECEDORES: readonly [string, Acao][] = [
  ["financeiro", "visualizar"], ["configuracoes", "visualizar"], ["compras", "visualizar"], ["ordens", "editar"], ["orcamentos", "editar"],
];

/**
 * A tela única Clientes e fornecedores (22/12) se guarda sozinha: quem vê só fornecedores (o contador, o financeiro sem
 * Clientes) entra pelo mesmo endereço e a página mostra só esse lado. Sem isto, o menu Fornecedores e o endereço antigo
 * terminavam em "sem permissão". Vale para a lista, o Novo cadastro e o cadastro só de fornecedor; a ficha do cliente
 * (/clientes/<id>) continua pedindo Clientes.
 */
function fornecedoresSeGuarda(pathname: string, permissoes: Permissoes | null | undefined, role?: string): boolean {
  const segs = pathname.split("/").filter(Boolean);
  if (segs[0] !== "clientes" || !(segs.length === 1 || (segs.length === 2 && segs[1] === "novo") || (segs.length === 3 && segs[1] === "fornecedor"))) return false;
  return VER_FORNECEDORES.some(([m, a]) => pode(permissoes, m, a, role));
}

/**
 * O PORTÃO do middleware: a rota pede para entrar num módulo e o perfil não pode (`podeEntrarNoModulo`)? Então barra
 * (o middleware manda para /sem-permissao). Função pura para a regra ser a mesma no middleware e
 * nos testes — e para ficar claro o que o portão NÃO decide: as rotas em que `moduloDaRota` devolve
 * null passam por aqui e são conferidas pela própria página.
 */
export function portaoBarra(pathname: string, permissoes: Permissoes | null | undefined, role?: string): boolean {
  if (configuracoesSeGuarda(pathname) || fornecedoresSeGuarda(pathname, permissoes, role)) return false;
  const modulo = moduloDaRota(pathname);
  return !!modulo && pathname !== "/sem-permissao" && !podeEntrarNoModulo(permissoes, modulo, role);
}

/**
 * O portão decide este endereço? Onde a própria página confere a permissão, ela já leu o acesso de agora: a recusa dela
 * vale, e /sem-permissao não devolve a pessoa (devolver faria a tela ir e voltar sem parar).
 */
export const portaoDecide = (pathname: string): boolean => !configuracoesSeGuarda(pathname) && !!moduloDaRota(pathname);

/**
 * Para onde o middleware manda quem o portão barrou: /sem-permissao com o endereço pedido em `de`.
 * Com ele, /sem-permissao consegue perceber que o acesso foi concedido DEPOIS do login (o token do
 * middleware ainda é o antigo) e devolver a pessoa ao endereço, sem pedir que ela saia e entre.
 */
export function destinoSemPermissao(pathname: string): string {
  return `/sem-permissao?de=${encodeURIComponent(pathname)}`;
}

/**
 * O `de` de /sem-permissao só é aceito se for um caminho DESTE sistema: começa com uma barra, não
 * com duas (//outro-site.com) nem com barra invertida, e não volta para a própria /sem-permissao.
 * Qualquer outra coisa vira null — nada de redirecionar para fora a partir de um parâmetro de URL.
 */
export function rotaInternaSegura(de: string | null | undefined): string | null {
  if (typeof de !== "string" || de.length === 0 || de.length > 512) return null;
  if (!de.startsWith("/") || de.startsWith("//") || de.includes("\\") || /[\u0000-\u001f]/.test(de)) return null;
  if (de === "/sem-permissao" || de.startsWith("/sem-permissao?") || de.startsWith("/sem-permissao/")) return null;
  return de;
}

/** Presets por tipo de perfil (usados no seed e como template ao escolher o tipo). */
export const PRESETS: Record<string, Permissoes> = {
  ADMINISTRADOR: permissoesTotais(),
  SUPERVISOR: montarPermissoes({
    dashboard: ["visualizar"],
    ordens: ["visualizar", "criar", "editar", "concluir", "excluir", "conferirMateriais", "concluirSemFotos", "reabrir", "garantiaCortesia"], // reabrir: decisão de 24/12
    clientes: ["visualizar", "criar", "editar"],
    equipamentos: ["visualizar", "criar", "editar"],
    pmoc: ["visualizar", "criar", "editar"],
    ocorrencias: ["tratarParado", "tratarAtencao", "tratarReclamacao", "tratarImpedimento"],
    retornos: ["visualizar", "gerenciar"],
    orcamentos: ["visualizar", "aprovarDesconto"], // 24/12: para aprovar o desconto é preciso ver o orçamento
    calendario: ["visualizar"],
    qrcodes: ["visualizar", "gerenciar"],
    equipes: ["visualizar", "gerenciar", "aprovarDespesas", "ocultarDadosPessoais"], // 22/12: sem CPF, RG nem documentos; 24/12: aprova despesa de campo, menos a própria
    veiculos: ["visualizar", "checklist", "gerenciar"],
    desempenho: ["visualizar"], // revisar penalidades concede-se explicitamente
    estoque: ["visualizar", "gerenciar", "separar"],
    documentosEmpresa: ["visualizar", "criar", "editar", "excluir"],
    licitacao: ["visualizar", "criar", "editar", "excluir"],
    relatorios: ["visualizar", "exportar"],
  }),
  FINANCEIRO: montarPermissoes({
    dashboard: ["visualizar"],
    clientes: ["visualizar"],
    ordens: ["visualizar"],
    orcamentos: ["visualizar", "criar", "editar", "aprovar"],
    contratos: ["visualizar", "criar", "editar", "excluir"],
    financeiro: ["visualizar", "medicoes", "contasReceber", "fluxoCaixa", "conciliar", "folha", "fiscal", "emitirNfe", "cancelarNfse", "fecharMes"],
    compras: ["visualizar", "gerenciar"],
    estoque: ["visualizar"],
    documentosEmpresa: ["visualizar", "criar", "editar", "excluir"],
    licitacao: ["visualizar"],
    relatorios: ["visualizar", "exportar"],
  }),
  TECNICO: montarPermissoes({
    dashboard: ["visualizar"],
    ordens: ["visualizar", "criar", "editar", "concluir"],
    equipamentos: ["visualizar", "criar", "editar"],
    calendario: ["visualizar"],
    veiculos: ["visualizar", "checklist"],
    qrcodes: ["visualizar"],
  }),
  AUXILIAR: montarPermissoes({
    dashboard: ["visualizar"],
    ordens: ["visualizar"],
    equipamentos: ["visualizar"],
    calendario: ["visualizar"],
    veiculos: ["visualizar", "checklist"],
  }),
  /**
   * Ficha da OS, parte 5b (proposta, seção 3.9): quem CONFERE e FATURA a OS concluída (o auxiliar administrativo da
   * Termofrio). Vê as OS, confere o material e os valores ("Conferir materiais") e corrige o que o técnico lançou
   * (corrigir uma linha e marcar os itens executados pedem "Editar" a OS), fatura ou gera a medição e acompanha as
   * contas a receber. Sem agenda, sem concluir, criar ou excluir OS, sem fluxo de caixa, folha e fiscal.
   */
  ADMINISTRATIVO: montarPermissoes({
    dashboard: ["visualizar"],
    ordens: ["visualizar", "editar", "conferirMateriais"],
    clientes: ["visualizar"],
    orcamentos: ["visualizar"],
    contratos: ["visualizar"],
    financeiro: ["visualizar", "medicoes", "contasReceber"],
    estoque: ["visualizar"],
  }),
  /**
   * Acesso e contador, PR 3: o CONTADOR da empresa. Consulta o financeiro e o fiscal: contas a pagar e a receber, extrato,
   * fluxo de caixa, DRE e os relatórios financeiros, as notas emitidas e as recebidas, com o XML. Sem OS, sem clientes,
   * sem orçamentos, sem configurações, sem custo de pessoal.
   *
   * As ações "Contas a receber", "Fluxo de caixa" e "Fiscal" abrem a leitura E a gravação nas telas do financeiro; o
   * que torna o contador SOMENTE LEITURA é outra camada: o servidor recusa toda gravação de quem tem um perfil deste tipo
   * (lib/acesso/somente-leitura). E o perfil nunca passa disto, mesmo que alguém ligue mais marcas na matriz
   * (`permissoesDoUsuario` › `limitarAoPerfilPronto`).
   */
  CONTADOR: montarPermissoes({
    dashboard: ["visualizar"],
    financeiro: ["visualizar", "contasReceber", "fluxoCaixa", "fiscal"],
  }),
  PERSONALIZADO: permissoesVazias(),
};

/**
 * Tipos de perfil SOMENTE LEITURA: quem tem um perfil assim consulta, mas o servidor recusa qualquer gravação
 * (lib/acesso/somente-leitura), e as permissões nunca passam das do perfil pronto do tipo.
 */
export const TIPOS_SOMENTE_LEITURA: readonly string[] = ["CONTADOR"];
export const perfilSomenteLeitura = (tipo: string | null | undefined) => !!tipo && TIPOS_SOMENTE_LEITURA.includes(tipo);

/** Só as ações ligadas em `p` que também estão ligadas em `limite` (o perfil pronto do tipo). */
export function limitarAoPerfilPronto(p: Permissoes, limite: Permissoes): Permissoes {
  const n = permissoesVazias();
  for (const [modulo, acoes] of Object.entries(limite)) {
    for (const [acao, ligado] of Object.entries(acoes ?? {})) {
      if (ligado === true && p?.[modulo]?.[acao as Acao] === true) (n[modulo] ??= {})[acao as Acao] = true;
    }
  }
  n.dashboard = { visualizar: true };
  return n;
}

/** Cor de DADO de cada tipo de perfil (gravada no cadastro): paleta única em lib/ui/tokens.ts. */
export const CORES_PERFIL: Record<string, string> = {
  ADMINISTRADOR: corDado.vermelho,
  SUPERVISOR: corDado.ambar,
  FINANCEIRO: corDado.amarelo,
  TECNICO: corDado.azul,
  AUXILIAR: corDado.cinza,
  ADMINISTRATIVO: corDado.ciano,
  CONTADOR: corDado.verde,
  PERSONALIZADO: corDado.roxo,
};

export const TIPOS_PERFIL_LABEL: Record<string, string> = {
  ADMINISTRADOR: "Administrador",
  SUPERVISOR: "Supervisor",
  FINANCEIRO: "Financeiro",
  TECNICO: "Técnico",
  AUXILIAR: "Auxiliar",
  ADMINISTRATIVO: "Administrativo",
  CONTADOR: "Contador",
  PERSONALIZADO: "Personalizado",
};
