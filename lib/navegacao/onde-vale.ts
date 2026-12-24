/**
 * ONDE VALE cada configuração (22/12): as telas em que a mudança aparece, no topo da gaveta. `href` = a tela (só vira link
 * para quem pode abrir); sem ele, é um lugar fora do escritório (o app, o portal, o documento que o cliente recebe).
 */
export interface LugarQueVale { rotulo: string; href?: string }
const OS = { rotulo: "Ordens de serviço", href: "/ordens" }, APP = { rotulo: "App do colaborador" }, PORTAL = { rotulo: "Portal do cliente" }, ORC = { rotulo: "Orçamentos", href: "/orcamentos" };
const RELATORIO = { rotulo: "Relatório da OS" }, RECEBER = { rotulo: "Contas a receber", href: "/financeiro/contas-receber" }, PAGAR = { rotulo: "Contas a pagar", href: "/financeiro/contas-pagar" };
const CONTRATOS = { rotulo: "Contratos", href: "/contratos" }, EQUIPAMENTOS = { rotulo: "Equipamentos", href: "/equipamentos" }, CLIENTES = { rotulo: "Clientes", href: "/clientes" };
const CALENDARIO = { rotulo: "Agenda", href: "/calendario" }, FATURAS = { rotulo: "Faturas", href: "/financeiro/faturas" }, ESTOQUE = { rotulo: "Estoque", href: "/estoque" };
const EMAIL = { rotulo: "E-mails ao cliente" }, COLABORADORES = { rotulo: "Colaboradores", href: "/colaboradores" }, NFSE = { rotulo: "NFS-e", href: "/financeiro/fiscal" };

export const ONDE_VALE: Record<string, readonly LugarQueVale[]> = {
  empresa: [ORC, RELATORIO, CONTRATOS, NFSE, PORTAL],
  "horario-comercial": [CALENDARIO, OS, CONTRATOS, { rotulo: "PMOC", href: "/pmoc" }, { rotulo: "WhatsApp" }],
  feriados: [CALENDARIO, OS, CONTRATOS, { rotulo: "WhatsApp" }],
  modulos: [{ rotulo: "Menu de toda a equipe" }, APP, PORTAL],
  "tela-inicial": [{ rotulo: "Entrada no sistema" }, APP],
  numeracao: [ORC, OS, CONTRATOS, { rotulo: "Obras", href: "/projetos" }, FATURAS, RECEBER, PAGAR, { rotulo: "Compras", href: "/compras/pedidos" }],
  usuarios: [{ rotulo: "Entrada no sistema" }],
  perfis: [{ rotulo: "Menu e telas de cada usuário" }],
  contador: [{ rotulo: "Financeiro e fiscal, só leitura" }],
  "app-colaborador": [APP],
  cargos: [COLABORADORES, { rotulo: "Custo de pessoal", href: "/financeiro/custo-pessoal" }],
  admissao: [{ rotulo: "Admissões", href: "/admissoes" }],
  "modelos-documento": [COLABORADORES],
  "tipos-os": [OS, CALENDARIO, APP],
  formularios: [OS, APP, RELATORIO],
  preferencias: [OS, { rotulo: "Mapa", href: "/mapa" }, { rotulo: "Aceite do cliente" }],
  "materiais-campo": [OS, FATURAS, ESTOQUE, APP],
  "impressao-os": [RELATORIO, PORTAL],
  "envio-relatorio": [OS, EMAIL],
  ocorrencias: [{ rotulo: "Pendências", href: "/pendencias" }, PORTAL],
  retornos: [{ rotulo: "Pendências", href: "/pendencias" }, { rotulo: "Mensagem ao cliente" }],
  servicos: [ORC, OS, NFSE],
  produtos: [ORC, OS, ESTOQUE],
  "tabelas-preco": [CLIENTES, ORC, OS, CONTRATOS],
  "tipos-equipamento": [EQUIPAMENTOS, APP],
  marcadores: [OS, ORC, CLIENTES],
  classificacoes: [OS],
  "motivos-pausa": [APP, OS],
  prazos: [OS, EQUIPAMENTOS, { rotulo: "Obras", href: "/projetos" }, { rotulo: "Veículos", href: "/veiculos" }],
  "kits-material": [{ rotulo: "Materiais do serviço" }],
  "categorias-produto": [ESTOQUE],
  "unidades-medida": [{ rotulo: "Produtos" }, ESTOQUE, { rotulo: "NF-e" }],
  "locais-estoque": [ESTOQUE, { rotulo: "Compras", href: "/compras/pedidos" }],
  marcas: [ESTOQUE],
  orcamento: [ORC, OS, CONTRATOS, NFSE],
  comissoes: [{ rotulo: "Desempenho", href: "/desempenho" }, PAGAR],
  "categorias-financeiras": [RECEBER, PAGAR],
  "centros-custo": [RECEBER, PAGAR, CONTRATOS, { rotulo: "DRE", href: "/financeiro/relatorios/dre" }],
  "aprovar-pagamento": [PAGAR, { rotulo: "Conciliação" }],
  "faturar-mes": [{ rotulo: "Faturar o mês", href: "/financeiro/faturar" }],
  cobrancas: [RECEBER, { rotulo: "Boleto" }],
  "regua-cobranca": [RECEBER, EMAIL, { rotulo: "WhatsApp ao cliente" }],
  "banco-inter": [RECEBER, { rotulo: "Contas financeiras", href: "/financeiro/contas-financeiras" }],
  "dados-fiscais": [NFSE],
  "nfe-produto": [{ rotulo: "Notas fiscais", href: "/financeiro/fiscal" }],
  "despesas-reembolso": [{ rotulo: "Despesas de campo", href: "/financeiro/despesas-campo" }, APP, PAGAR],
  "cadastro-clientes": [CLIENTES, { rotulo: "Importação de clientes" }],
  portal: [{ rotulo: "Página que o cliente abre" }, { rotulo: "Chamados do cliente" }, { rotulo: "Página do QR Code" }, EMAIL],
  email: [EMAIL],
  "email-templates": [EMAIL],
  whatsapp: [{ rotulo: "Atendimento", href: "/atendimento" }],
  "qr-code": [{ rotulo: "Página do QR do equipamento" }],
};
