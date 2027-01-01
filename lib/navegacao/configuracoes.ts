import { AlertTriangle, ClipboardList, Truck, UserSquare2, Bookmark, Bot, PackageCheck, PauseCircle, Receipt, Ruler, Shapes, Smartphone, Warehouse, BadgeCheck } from "lucide-react";
import { ANCORA_ISS_MUNICIPIOS } from "@/lib/fiscal/iss-municipio";
import { ANCORA_IBSCBS } from "@/lib/nfse/ibscbs";
import {
  Boxes, Building2, CalendarCheck, CalendarClock, CalendarOff, Clock, Cog, FileBadge, FileSignature, FileSpreadsheet, Headset, IdCard, Landmark, ListChecks, Mail, Package, Printer, QrCode, ShieldCheck, Tags,
  Target, Thermometer, UserCog, Wallet, Wrench, type LucideIcon,
  BadgePercent, BellRing, History, Calculator, Hash, UserPlus, Blocks, Brain, ListTodo, FileUp, DatabaseBackup, DoorClosed, HardHat, Percent, House, MessageCircle, Send, ClipboardCheck,
} from "lucide-react";
import { moduloDaRota, pode, podeEntrarNoModulo, type Acao, type Permissoes } from "@/lib/permissoes";

/**
 * Configurações: UMA página (/configuracoes) com 6 grupos na ordem de uso (D12 e 16/12: empresa, usuários e acesso,
 * equipe de campo, operação, comercial e financeiro, clientes e comunicação), cada um com seus cartões, e a busca no topo. Clicar num cartão abre a tela COMPLETA daquele item numa gaveta lateral,
 * sem sair da página; a URL acompanha (?aba=…&secao=…) para o refresh e os links reabrirem a gaveta.
 * As rotas antigas de cada item (`href`) redirecionam para cá, e a permissão de cada item continua
 * vindo dessa rota (moduloDaRota) — mesma regra de antes.
 */

export interface ItemConfig {
  /** Identificador na URL (?secao=…) e da tela que abre na gaveta (components/config/telas) */
  id: string;
  /** Rota antiga do item: redireciona para a gaveta e define a permissão */
  href: string;
  label: string;
  icone: LucideIcon;
  /** Uma linha explicando para que serve (aparece no cartão) */
  dica: string;
  /** Permissão quando não é a do módulo da rota antiga: módulo e ação (padrão: visualizar) — ex.: Financeiro › Fiscal */
  modulo?: string;
  acao?: Acao;
  /** Só o administrador da empresa vê (e o servidor confere de novo): ex.: Exportar dados */
  soAdmin?: boolean;
  /** Outras palavras que acham o cartão na busca (as opções de dentro da tela: "ISS", "marca d'água", "raio") */
  termos?: string[];
  /** O cartão abre a PÁGINA do item (`href`), não a gaveta: telas que vieram do menu lateral em 16/12 */
  pagina?: boolean;
  /**
   * JUNTAS NUM CARTÃO (22/12): a tela que divide o cartão com outra. `juntoDe` = o id do dono do cartão; o dono tem em
   * `cartao` o nome e a linha do cartão. Na gaveta, uma troca entre as telas; na busca, cada uma aparece com o seu nome.
   */
  juntoDe?: string;
  cartao?: { label: string; dica: string };
}

/** Um bloco de cartões dentro do grupo. `titulo` vazio = sem título; `avancado` = fechado até "Mostrar avançado" */
export interface SubgrupoConfig { titulo: string; itens: ItemConfig[]; avancado?: boolean }

/**
 * D12 (Edione, 07/12) e 16/12: os grupos na ordem de uso. "pessoas" = Usuários e acesso (quem administra o sistema);
 * "equipe" = Equipe de campo (colaboradores), com configuração separada
 */
export type SecaoConfigId = "empresa" | "pessoas" | "equipe" | "operacao" | "comercial" | "clientes";

/** Um grupo da página de Configurações */
export interface SecaoConfig {
  id: SecaoConfigId;
  label: string;
  /** Rótulo curto (lista de grupos) */
  curto: string;
  descricao: string;
  icone: LucideIcon;
  subgrupos: SubgrupoConfig[];
}

export const SECOES_CONFIGURACOES: SecaoConfig[] = [
  {
    id: "empresa", label: "Empresa", curto: "Empresa", icone: Building2,
    descricao: "Dados da empresa, documentos, expediente e o que ela usa do Frivo.",
    subgrupos: [
      {
        titulo: "",
        itens: [
          { id: "empresa", href: "/configuracoes", icone: Building2, label: "Dados da empresa", dica: "Razão social, CNPJ, endereço e logo", termos: ["CNPJ", "logo", "logomarca", "endereço", "dados bancários", "responsável técnico", "ART", "CNAE", "inscrição"] },
          // 16/12: saiu do menu Comercial (certidões e documentos com validade); só com o módulo ligado
          { id: "documentos-empresa", href: "/documentos-empresa", pagina: true, icone: FileBadge, label: "Documentos da empresa", dica: "Certidões e documentos da empresa com validade", termos: ["certidão", "CND", "alvará", "licitação", "vencimento"] },
          { id: "horario-comercial", href: "/configuracoes/horario-comercial", icone: CalendarClock, label: "Horário comercial", dica: "Dias e horas de expediente, usados no prazo de atendimento dos contratos", termos: ["expediente", "horário"] },
          { id: "feriados", href: "/configuracoes/feriados", icone: CalendarOff, label: "Feriados", dica: "Feriados municipais, estaduais e recessos, sem expediente", termos: ["recesso", "feriado", "ponto facultativo", "carnaval"] },
          // Loja de Módulos: a EMPRESA liga e desliga o que usa (acima do RBAC do usuário).
          // Mexer exige "Configurações › Gerenciar" — a mesma de quem cuida dos perfis de acesso.
          { id: "modulos", href: "/configuracoes", modulo: "configuracoes", acao: "gerenciar", icone: Blocks, label: "Módulos", dica: "O que esta empresa usa do Frivo: ligar e desligar módulos", termos: ["ligar", "desligar", "estoque", "frota", "PMOC", "QR"] },
          // Anotações 02/12: o que abre primeiro ao entrar (escritório e app de campo), lib/inicio. Mexe na empresa toda:
          // "Configurações › Gerenciar", como os Módulos
          // Frivo IA (Fase 1, 19/12): o uso do mês (perguntas e custo). Só com o módulo ligado (a rota é do módulo
          // "frivoIa") e para quem configura a empresa, como os Módulos
          { id: "frivo-ia", href: "/configuracoes/frivo-ia", modulo: "configuracoes", acao: "gerenciar", icone: Bot, label: "Frivo IA", dica: "Níveis de autonomia das ações e uso do Frivo IA no mês", termos: ["IA", "assistente", "custo", "inteligência artificial"] },
          // 26/12: as regras que a Frivo IA aprendeu com as correções da empresa. Página inteira, como o Histórico
          { id: "memoria-da-empresa", href: "/configuracoes/memoria-da-empresa", pagina: true, modulo: "configuracoes", acao: "gerenciar", icone: Brain, label: "Memória da empresa", dica: "O que a Frivo IA aprendeu: outros nomes, vencimento, forma de pagamento e equipe", termos: ["IA", "apelido", "regra", "aprendido"] },
          { id: "tela-inicial", href: "/configuracoes", modulo: "configuracoes", acao: "gerenciar", icone: House, label: "Tela inicial", dica: "O que abre primeiro ao entrar: no escritório e no app do colaborador", termos: ["início", "abre primeiro"] },
          // Implantação: o passo a passo de quem está começando (sempre aqui; no painel, em destaque até 100%).
          // Mesma permissão dos Módulos: quem configura a empresa
          // Assinatura do Frivo: o plano, a forma de pagamento e as faturas (só o administrador da empresa)
          { id: "assinatura", href: "/configuracoes/assinatura", pagina: true, soAdmin: true, icone: Receipt, label: "Plano e faturamento", dica: "O plano do Frivo, a forma de pagamento e as faturas", termos: ["assinatura", "fatura", "plano", "pagamento", "cartão", "Pix", "boleto", "teste grátis"] },
          { id: "implantacao", href: "/configuracoes", modulo: "configuracoes", acao: "gerenciar", icone: ListTodo, label: "Implantação", dica: "Passo a passo para começar: o que já está cadastrado e as planilhas de importação", termos: ["primeiros passos", "importar", "planilha"] },
          // Todas as planilhas num lugar só; cada linha segue a permissão da própria importação
          { id: "importar-dados", href: "/configuracoes", modulo: "configuracoes", acao: "gerenciar", icone: FileUp, label: "Importar dados", dica: "As planilhas de clientes, produtos, receitas, despesas e demais cadastros", termos: ["planilha", "excel", "csv", "importação"] },
          // Mudança de sistema: o total do sistema anterior ao lado do total do Frivo
          { id: "conferencia-mudanca", href: "/configuracoes", modulo: "configuracoes", acao: "gerenciar", icone: ClipboardCheck, label: "Conferência da mudança", dica: "O total do sistema anterior ao lado do total do Frivo, com a diferença", termos: ["mudança de sistema", "sistema anterior", "conferir totais", "virada", "importação"] },
        ],
      },
      {
        titulo: "Avançado", avancado: true,
        itens: [
          { id: "numeracao", href: "/configuracoes/numeracao", icone: Hash, label: "Numeração de documentos", dica: "Próximo número de orçamento, OS, contrato, fatura, pedido e contas", termos: ["número", "sequência", "prefixo"] },
          // Backup portátil: só o administrador (a rota confere o papel no banco antes de gerar)
          { id: "exportar-dados", href: "/configuracoes", soAdmin: true, icone: DatabaseBackup, label: "Exportar dados", dica: "Todos os dados da empresa, com as fotos, num arquivo para guardar ou levar", termos: ["backup", "cópia", "zip", "fotos", "sair do sistema"] },
          // LGPD: encerrar a conta, com prazo para reativar (a rota confere o papel no banco)
          { id: "encerrar-conta", href: "/configuracoes", soAdmin: true, icone: DoorClosed, label: "Encerrar conta", dica: "Encerramento da conta da empresa, com prazo para reativar", termos: ["cancelar conta", "excluir conta", "apagar", "sair do sistema", "reativar", "LGPD"] },
        ],
      },
    ],
  },
  {
    // 16/12 (Edione): usuário é quem administra e usa o sistema no escritório; a equipe de campo (colaborador) fica no grupo
    // seguinte, com configuração separada. O id "pessoas" continua (links e favoritos antigos)
    id: "pessoas", label: "Usuários e acesso", curto: "Usuários e acesso", icone: ShieldCheck,
    descricao: "Quem entra no sistema e o que cada perfil de acesso pode fazer.",
    subgrupos: [
      {
        titulo: "",
        itens: [
          // Mesma exigência da lista (lib/cadastros/registro.ts, usuarios: só quem gerencia). Antes o cartão aparecia para quem
          // só visualiza e a gaveta abria em "Sem permissão" (auditoria 05/12, C1)
          { id: "usuarios", href: "/configuracoes/usuarios", modulo: "configuracoes", acao: "gerenciar", icone: UserCog, label: "Usuários", dica: "Pessoas com acesso ao sistema", termos: ["login", "senha", "acesso"] },
          { id: "perfis", href: "/configuracoes/perfis", icone: ShieldCheck, label: "Perfis de acesso", dica: "Permissões de cada perfil", termos: ["permissão", "permissões", "papel"] },
          // Acesso e contador, PR 4: o convite do contador (no máximo 2), com a mesma exigência de Usuários
          { id: "contador", href: "/configuracoes/contador", modulo: "configuracoes", acao: "gerenciar", icone: Calculator, label: "Contador", dica: "Acesso do contador ao financeiro e ao fiscal, somente leitura", termos: ["contabilidade", "contábil", "convite", "escritório de contabilidade"] },
          // 22/12 (Edione): quem mudou acesso e cadastros e o que foi exportado. A página confere o papel no banco
          { id: "historico", href: "/configuracoes/historico", pagina: true, soAdmin: true, icone: History, label: "Histórico", dica: "Quem mudou usuários, perfis e cadastros, e o que foi exportado", termos: ["auditoria", "log", "registro", "exportação"] },
        ],
      },
    ],
  },
  {
    id: "equipe", label: "Equipe de campo", curto: "Equipe de campo", icone: HardHat,
    descricao: "Os colaboradores que atendem em campo: o app, os cargos, a admissão e os documentos.",
    subgrupos: [
      {
        titulo: "",
        itens: [
          // D12: o App do colaborador sai de Equipes e entra aqui (a rota antiga abre a gaveta); "Configurações › Gerenciar"
          { id: "app-colaborador", href: "/equipes/app-colaborador", modulo: "configuracoes", acao: "gerenciar", icone: Smartphone, label: "App do colaborador", dica: "O que o colaborador vê e faz no app, a localização e as conversas", termos: ["técnico", "marca d'água", "localização", "raio", "fotos", "primeiro acesso", "conversas", "setores", "notificações do app"] },
          { id: "cargos", href: "/configuracoes/cargos", icone: IdCard, label: "Cargos", dica: "Cargo do colaborador, usado no Custo de pessoal", termos: ["função", "custo de pessoal"] },
          { id: "admissao", href: "/configuracoes/admissao", icone: UserPlus, label: "Admissão digital", dica: "Modelo de contrato, documentos pedidos e orientações do link", modulo: "admissao", acao: "gerenciar", termos: ["contratação", "documentos"] },
          { id: "modelos-documento", href: "/configuracoes/modelos-documento", icone: FileSignature, label: "Modelos de documento", dica: "Ficha de EPI, termo de responsabilidade, advertência e aditivo", modulo: "documentos", acao: "gerenciar", termos: ["EPI", "advertência", "aditivo"] },
        ],
      },
    ],
  },
  {
    id: "operacao", label: "Operação", curto: "Operação", icone: Cog,
    descricao: "Como as ordens de serviço funcionam, o catálogo de serviços e produtos, equipamentos e frota.",
    subgrupos: [
      {
        titulo: "Ordens de serviço",
        itens: [
          { id: "tipos-os", href: "/configuracoes/tipos-os", icone: ListChecks, label: "Tipos de OS", dica: "Cada tipo de OS com seu prazo, o que exige e o que o app mostra", termos: ["orçamento", "fotos", "equipamento obrigatório", "acompanhado por", "materiais ao concluir"] },
          { id: "formularios", href: "/configuracoes/formularios", icone: FileSpreadsheet, label: "Formulários", dica: "Checklists e formulários preenchidos nas atividades", termos: ["checklist", "questionário", "PMOC"] },
          // 22/12: "Preferências" virou três cartões, cada um com o nome do que muda (o id antigo segue nas regras da OS)
          { id: "preferencias", href: "/configuracoes", icone: ClipboardList, label: "Regras da OS", dica: "Andamento ao vivo, avaliação do cliente, materiais e equipamentos previstos", termos: ["preferências", "prestação de contas", "previstos", "estrelas"] },
          { id: "materiais-campo", href: "/configuracoes", icone: Truck, label: "Conferência e estoque", dica: "Conferir os materiais antes de faturar, o saldo de cada veículo e a saída sem estoque", termos: ["preferências", "configurar estoque", "conferir materiais", "tolerância"] },
          { id: "impressao-os", cartao: { label: "Relatório da OS", dica: "O que sai no relatório, quando ele vai ao cliente e a mensagem" }, href: "/configuracoes/impressao-os", icone: Printer, label: "Impressão da OS", dica: "Seções do relatório da OS e o que o cliente vê", termos: ["relatório", "PDF", "higienização", "fotos"] },
          // Leva 05/12 (R2): quando o relatório vai ao cliente (conferir antes ou automático) e o modelo da mensagem
          { id: "envio-relatorio", juntoDe: "impressao-os", href: "/configuracoes", modulo: "configuracoes", icone: Send, label: "Envio do relatório", dica: "Quando o relatório vai ao cliente e o modelo da mensagem", termos: ["relatório", "automático", "conferir", "mensagem", "OS concluída"] },
          // A34: quem trata cada tipo de ocorrência, escalonamento, avisos, lembretes e reincidência
          { id: "ocorrencias", href: "/configuracoes", modulo: "configuracoes", icone: AlertTriangle, label: "Pendências técnicas", dica: "Quem trata equipamento parado, em atenção, reclamação e impedimento, e os lembretes", termos: ["ocorrência", "parado", "atenção", "reclamação", "impedimento", "escalonamento", "reincidência", "lembrete", "comissão por indicação", "portal do cliente"] },
          // Retorno programado (09/12): dias de aviso antes da próxima manutenção e o texto da mensagem ao cliente.
          // A rota antiga é do módulo Retorno programado: desligado, o cartão some
          { id: "retornos", href: "/configuracoes/retornos", modulo: "configuracoes", icone: CalendarClock, label: "Retorno programado", dica: "Quando a próxima manutenção avisa em Pendências e a mensagem ao cliente", termos: ["próxima manutenção", "retorno", "aviso", "preventiva", "mensagem"] },
        ],
      },
      {
        titulo: "Catálogo",
        itens: [
          { id: "servicos", href: "/configuracoes/servicos", icone: Wrench, label: "Serviços", dica: "Serviços prestados, usados em OS e orçamentos", termos: ["serviço", "preço", "ISS por serviço"] },
          { id: "produtos", href: "/configuracoes/produtos", icone: Package, label: "Produtos", dica: "Peças e materiais usados nos serviços", termos: ["peça", "material"] },
          { id: "tabelas-preco", href: "/configuracoes/tabelas-preco", icone: Tags, label: "Tabelas de preços", dica: "Preços por serviço/produto, vinculados a clientes", termos: ["preço", "desconto"] },
          { id: "unidades-medida", href: "/configuracoes/unidades-medida", icone: Ruler, label: "Unidades de medida", dica: "As unidades que o produto usa no estoque, na compra e na venda", termos: ["sigla", "metro", "caixa", "quilo"] },
          { id: "locais-estoque", href: "/configuracoes/locais-estoque", icone: Warehouse, label: "Locais de estoque", dica: "Onde os produtos ficam guardados e qual é o local padrão", termos: ["almoxarifado", "depósito", "local padrão"] },
        ],
      },
      {
        titulo: "Equipamentos e frota",
        itens: [
          { id: "tipos-equipamento", href: "/configuracoes/tipos-equipamento", icone: Thermometer, label: "Tipos de equipamento", dica: "Categorias de equipamento e formulários de cada tipo", termos: ["categoria", "formulário por tipo"] },
          // 16/12: saiu do menu Equipamentos (A24/A30); a mesma permissão de antes (Equipamentos › Editar)
          { id: "conferir-cadastro", href: "/equipamentos/conferir", pagina: true, modulo: "equipamentos", acao: "editar", icone: ClipboardCheck, label: "Conferir cadastro", dica: "O que o técnico alterou no cadastro em campo e modelos com tipos diferentes", termos: ["equipamento", "alterado em campo", "sugestão", "marca", "modelo"] },
          // 16/12: saiu do menu Frota; a permissão continua a da Frota (moduloDaRota) e some com a Frota desligada
          { id: "checklists-veiculo", href: "/configuracoes/checklists-veiculo", pagina: true, icone: ClipboardCheck, label: "Checklists de veículo", dica: "Modelos de checklist que os colaboradores preenchem no veículo", termos: ["frota", "veículo", "checklist veículo", "inspeção"] },
        ],
      },
      {
        // 22/12: listas que já nascem prontas ou que se criam na própria OS e no próprio produto
        titulo: "Avançado", avancado: true,
        itens: [
          // OS igual ao Field (parte 12): as etiquetas da OS e as classificações da atividade
          { id: "marcadores", cartao: { label: "Marcadores e classificações", dica: "As etiquetas da OS e o tipo de cada atividade, para filtrar as listas" }, href: "/configuracoes/marcadores", icone: Bookmark, label: "Marcadores", dica: "As etiquetas de OS, orçamentos e clientes, para filtrar as listas", termos: ["etiqueta", "tag", "marcador"] },
          { id: "classificacoes", juntoDe: "marcadores", href: "/configuracoes/classificacoes", icone: Shapes, label: "Classificações da atividade", dica: "O que a atividade é para a empresa (Dados da atividade › Classificação)", termos: ["classificação", "atividade"] },
          { id: "motivos-pausa", href: "/configuracoes/motivos-pausa", icone: PauseCircle, label: "Motivos de pausa", dica: "O que o técnico escolhe ao pausar uma atividade no app (impedimento ou intervalo)", termos: ["impedimento", "intervalo", "pausa"] },
          { id: "prazos", href: "/configuracoes/prazos", icone: Clock, label: "Etapas com prazo", dica: "Modelos de etapas com responsável e prazo, e com quantos dias de antecedência cada aviso aparece", termos: ["etapa", "responsável", "compra de peça", "prazo de aviso", "garantia vencendo", "documento do veículo"] },
          { id: "kits-material", href: "/configuracoes/kits-material", icone: Boxes, label: "Kits de produtos", dica: "Conjuntos de produtos com quantidade (ex.: kit de instalação), reutilizados nos materiais padrão dos serviços", termos: ["kit", "instalação"] },
          { id: "categorias-produto", href: "/configuracoes/categorias-produto", icone: Tags, label: "Categorias de produto", dica: "Grupos de produtos para listas, filtros e contagens", termos: ["grupo de produto"] },
          { id: "marcas", href: "/configuracoes/marcas", icone: BadgeCheck, label: "Marcas", dica: "Marcas dos produtos, usadas nos filtros da lista", termos: ["fabricante"] },
        ],
      },
    ],
  },
  {
    id: "comercial", label: "Comercial e financeiro", curto: "Comercial e financeiro", icone: Wallet,
    descricao: "Orçamentos, comissões, classificação financeira, cobrança e nota fiscal.",
    subgrupos: [
      {
        titulo: "Comercial",
        itens: [
          { id: "orcamento", href: "/configuracoes/orcamento", icone: FileSignature, label: "Orçamentos e propostas", dica: "Validade, garantias, materiais, não incluso e normas do orçamento novo", termos: ["validade", "garantia", "não incluso", "normas", "prazo para orçar", "lembretes", "ISS", "alíquota", "orçamento aprovado", "gerar OS", "cobrança"] },
          // COM-1: valores de pagamento — "Desempenho › Gerenciar", como o bônus e o fechamento do mês
          { id: "comissoes", href: "/configuracoes", modulo: "desempenho", acao: "gerenciar", icone: Percent, label: "Comissões", dica: "Regras de comissão do vendedor, quando fica devida e a base de cálculo", termos: ["comissão", "vendedor"] },
          // Termos de referência saiu do menu (Edione, 07/12): só as propostas antigas que já têm termo mostram o bloco
        ],
      },
      {
        titulo: "Financeiro",
        itens: [
          { id: "categorias-financeiras", href: "/configuracoes/financeiro/categorias", icone: Tags, label: "Categorias financeiras", dica: "Planos de receita e de despesa, com grupos numerados", termos: ["plano de contas", "classificação", "categorias padrão"] },
          { id: "centros-custo", href: "/configuracoes/financeiro/centros-custo", icone: Target, label: "Centros de custo", dica: "Receitas e despesas por obra, área ou frota", termos: ["custo"] },
          // Faturar o mês (PR4): o dia de corte e a geração automática (Financeiro › Medições, a permissão do "Gerar faturas")
          { id: "faturar-mes", href: "/configuracoes", modulo: "financeiro", acao: "medicoes", icone: CalendarCheck, label: "Faturar o mês", dica: "Dia de corte e a geração automática das faturas", termos: ["fatura", "corte", "automático", "medição"] },
          // Aprovar pagamento (24/12): a conta a pagar só recebe baixa depois de aprovada por outra pessoa
          { id: "aprovar-pagamento", href: "/configuracoes", modulo: "configuracoes", acao: "gerenciar", icone: BadgeCheck, label: "Aprovar pagamento", dica: "Exigir a aprovação de outra pessoa antes de pagar uma conta", termos: ["aprovação", "aprovar", "contas a pagar", "alçada", "recusar", "autorizar"] },
          // Cobrança C1: a multa e os juros padrão de cada meio (boleto e Pix) numa tela só, com o aviso dos limites legais
          { id: "cobrancas", cartao: { label: "Cobrança", dica: "Multa e juros do atraso e os lembretes automáticos de vencimento" }, href: "/configuracoes", modulo: "configuracoes", icone: BadgePercent, label: "Multa e juros", dica: "Multa e juros padrão do boleto e do Pix", termos: ["multa", "juros", "atraso", "boleto", "Pix", "encargos", "cobrança"] },
          // Cobrança C2: a régua de cobrança automática (lembretes por e-mail antes e depois do vencimento)
          { id: "regua-cobranca", juntoDe: "cobrancas", href: "/configuracoes", modulo: "configuracoes", icone: BellRing, label: "Régua de cobrança", dica: "Lembretes automáticos antes e depois do vencimento", termos: ["lembrete", "cobrança", "atraso", "vencimento", "inadimplente", "e-mail", "Avisa"] },
          { id: "banco-inter", href: "/configuracoes/integracoes/inter", icone: Landmark, label: "Integrações bancárias", dica: "Os bancos que emitem boleto com Pix e dão baixa sozinhos", termos: ["boleto", "Pix", "banco", "Inter", "certificado"] },
          { id: "dados-fiscais", href: "/configuracoes/dados-fiscais", modulo: "financeiro", acao: "fiscal", icone: FileBadge, label: "Dados fiscais (NFS-e)", dica: "Emitente de NFS-e: regime, município e certificado A1", termos: ["NFS-e", "nota fiscal", "certificado", "regime", "ISS por município", "inscrição municipal"] },
          // NF-e de produto (PR1): naturezas de operação e regras fiscais de saída (Financeiro › Fiscal)
          { id: "nfe-produto", href: "/configuracoes/nfe-produto", modulo: "financeiro", acao: "fiscal", icone: PackageCheck, label: "NF-e de produto", dica: "Naturezas, regras fiscais e série da nota de venda de produto", termos: ["NF-e", "série", "numeração", "nota de produto", "NCM", "CFOP", "CSOSN", "natureza de operação", "regra fiscal", "devolução", "remessa"] },
          { id: "despesas-reembolso", href: "/configuracoes", modulo: "financeiro", acao: "fluxoCaixa", icone: Receipt, label: "Despesas de campo e reembolso", dica: "Limites por categoria, OS e foto obrigatórias e quando o colaborador é reembolsado", termos: ["reembolso", "despesa", "limite"] },
        ],
      },
    ],
  },
  {
    id: "clientes", label: "Clientes e comunicação", curto: "Clientes e comunicação", icone: Headset,
    descricao: "O que o cliente vê e como a empresa fala com ele.",
    subgrupos: [
      {
        titulo: "",
        itens: [
          { id: "cadastro-clientes", href: "/configuracoes", icone: UserSquare2, label: "Cadastro de clientes", dica: "O que é obrigatório para cadastrar um cliente", termos: ["preferências", "obrigatório", "campos obrigatórios"] },
          { id: "portal", href: "/configuracoes/portal", icone: Headset, label: "Portal do cliente", dica: "Tipos de problema, aparência, mensagem e tolerância da preventiva", termos: ["aceite", "chamado", "cor", "boas-vindas", "preventiva"] },
          { id: "email", href: "/configuracoes/email", icone: Mail, label: "E-mails automáticos", cartao: { label: "E-mails automáticos", dica: "Remetente, avisos ao cliente, lembretes de orçamento e os textos" }, dica: "Remetente, avisos ao cliente e lembretes de orçamento", termos: ["e-mail transacional", "remetente", "lembretes de orçamento", "boleto", "modelos de e-mail"] },
          { id: "email-templates", juntoDe: "email", href: "/configuracoes/email/templates", icone: Mail, label: "Modelos de e-mail", dica: "Assunto e corpo dos e-mails automáticos", termos: ["texto do e-mail", "assunto"] },
          // Atendimento WhatsApp (Fase 1): só aparece com o módulo ligado (Módulos) — a rota é do módulo "whatsapp"
          { id: "whatsapp", href: "/configuracoes/whatsapp", modulo: "atendimento", acao: "gerenciar", icone: MessageCircle, label: "WhatsApp", dica: "O número de WhatsApp da empresa: conexão com a Meta e o webhook", termos: ["Meta", "webhook"] },
          { id: "qr-code", href: "/configuracoes/qr-code", icone: QrCode, label: "QR Code", dica: "Página pública aberta pelo QR dos equipamentos", termos: ["etiqueta", "página pública"] },
        ],
      },
    ],
  },
];

/** Todos os itens que abrem na gaveta, com a aba de cada um */
export const ITENS_CONFIGURACOES: (ItemConfig & { aba: SecaoConfigId })[] = [
  ...SECOES_CONFIGURACOES.flatMap((s) => s.subgrupos.flatMap((g) => g.itens.map((i) => ({ ...i, aba: s.id })))),
];

/**
 * As telas que têm cartão em Configurações mas abrem a própria página (o menu lateral acende Configurações nelas).
 * /perfis-acesso é o endereço antigo dos Perfis de acesso: leva à gaveta (cartão "perfis", EQ-06).
 */
export const ROTAS_PAGINA_CONFIG: string[] = [
  ...SECOES_CONFIGURACOES.flatMap((s) => s.subgrupos.flatMap((g) => g.itens.filter((i) => i.pagina).map((i) => i.href))),
  "/perfis-acesso",
];

export const itemConfig = (id: string | null | undefined) => ITENS_CONFIGURACOES.find((i) => i.id === id) ?? null;

export const ehAbaConfig = (v: unknown): v is SecaoConfigId => SECOES_CONFIGURACOES.some((s) => s.id === v);

/** As abas de antes do D12 (links e favoritos antigos): cada uma abre o grupo que ficou com a maior parte dela */
export const ABAS_ANTIGAS: Record<string, SecaoConfigId> = { operacionais: "operacao", financeiras: "comercial", conta: "empresa" };

/** O grupo pedido na URL (?aba=…), com as abas antigas traduzidas; null = nenhum */
export const grupoDaUrl = (v: unknown): SecaoConfigId | null =>
  ehAbaConfig(v) ? v : typeof v === "string" && v in ABAS_ANTIGAS ? ABAS_ANTIGAS[v] : null;

/** As telas do mesmo cartão, na ordem (a própria, quando ela tem o cartão só para si) */
export function telasDoCartao(id: string): ItemConfig[] {
  const dono = itemConfig(id)?.juntoDe ?? id;
  return ITENS_CONFIGURACOES.filter((i) => i.id === dono || i.juntoDe === dono);
}

/** O cartão aparece? A tela que divide o cartão só tem o próprio quando o dono não está à vista (perfil sem acesso a ele) */
export const temCartao = (i: ItemConfig, visiveis: ReadonlySet<string>) => !i.juntoDe || !visiveis.has(i.juntoDe);

/** Link da página de Configurações numa aba */
export const hrefAbaConfig = (aba: SecaoConfigId) => `/configuracoes?aba=${aba}`;

/** Link que abre a tela do item na gaveta (refresh e links reabrem a mesma gaveta) */
export function hrefSecaoConfig(id: string) {
  const i = itemConfig(id);
  return i ? `/configuracoes?aba=${i.aba}&secao=${i.id}` : "/configuracoes";
}

/** Dados fiscais já na seção "ISS por município" (o atalho do cadastro de serviço) */
export const hrefIssPorMunicipio = () => `${hrefSecaoConfig("dados-fiscais")}#${ANCORA_ISS_MUNICIPIOS}`;

/** NF-e de produto já na aba pedida (?nfe=): o ?aba= da página de Configurações é a aba dela (caçada FC3-9) */
export const hrefAbaNfeProduto = (aba: "regras" | "series") => `${hrefSecaoConfig("nfe-produto")}&nfe=${aba}`;
/** Reforma tributária: os dados do IBS/CBS nos Dados fiscais (o aviso fino do topo) */
export const hrefDadosIbsCbs = () => `${hrefSecaoConfig("dados-fiscais")}#${ANCORA_IBSCBS}`;
/** Reforma tributária: a classificação do IBS/CBS padrão da empresa, nos Dados fiscais (o atalho do cadastro de serviço) */
export const ANCORA_IBSCBS_PADRAO = "ibscbs-padrao";
export const hrefIbsCbsPadrao = () => `${hrefSecaoConfig("dados-fiscais")}#${ANCORA_IBSCBS_PADRAO}`;

/** O perfil pode abrir este item? (permissão do módulo da rota antiga, ou o módulo/ação próprios do item) */
export function podeVerItemConfig(i: ItemConfig, permissoes: Permissoes | null | undefined, role?: string) {
  if (i.soAdmin && role !== "ADMIN" && role !== "SUPER_ADMIN") return false;
  const m = i.modulo ?? moduloDaRota(i.href.split("#")[0]);
  if (!m) return true;
  // Sem ação própria, vale a regra do portão: "visualizar", ou alguma ação do módulo que não tem "visualizar"
  return i.acao ? pode(permissoes, m, i.acao, role) : podeEntrarNoModulo(permissoes, m, role);
}

/** Grupos/subgrupos/itens que o perfil vê (permissão do módulo da rota antiga de cada item). */
export function secoesVisiveis(permissoes: Permissoes | null | undefined, role?: string): SecaoConfig[] {
  const ve = (i: ItemConfig) => podeVerItemConfig(i, permissoes, role);
  return SECOES_CONFIGURACOES
    .map((s) => ({ ...s, subgrupos: s.subgrupos.map((g) => ({ ...g, itens: g.itens.filter(ve) })).filter((g) => g.itens.length > 0) }))
    .filter((s) => s.subgrupos.length > 0);
}
