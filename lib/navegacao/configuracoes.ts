import { AlertTriangle, PauseCircle, Receipt } from "lucide-react";
import { ANCORA_ISS_MUNICIPIOS } from "@/lib/fiscal/iss-municipio";
import {
  Boxes, Building2, CalendarClock, Clock, Cog, FileBadge, FileSignature, FileSpreadsheet, Headset, IdCard, Landmark, ListChecks, Mail, Package, Printer, QrCode, ScrollText, ShieldCheck, Tags,
  Target, Thermometer, UserCog, Wallet, Wrench, type LucideIcon,
  Hash, CaseSensitive, UserPlus, Blocks, Rocket, DatabaseBackup, Percent, House, MessageCircle, Send,
} from "lucide-react";
import { moduloDaRota, pode, podeEntrarNoModulo, type Acao, type Permissoes } from "@/lib/permissoes";

/**
 * Configurações: UMA página (/configuracoes) com 3 abas (operacionais, financeiras, conta), cada
 * uma com seus cartões. Clicar num cartão abre a tela COMPLETA daquele item numa gaveta lateral,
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
}

export interface SubgrupoConfig { titulo: string; itens: ItemConfig[] }

export type SecaoConfigId = "operacionais" | "financeiras" | "conta";

/** Uma aba da página de Configurações */
export interface SecaoConfig {
  id: SecaoConfigId;
  /** Rota antiga da aba (redireciona para /configuracoes?aba=…) */
  href: string;
  label: string;
  /** Rótulo curto (abas no celular) */
  curto: string;
  descricao: string;
  icone: LucideIcon;
  subgrupos: SubgrupoConfig[];
}

export const SECOES_CONFIGURACOES: SecaoConfig[] = [
  {
    id: "operacionais", href: "/configuracoes/operacionais", label: "Configurações operacionais", curto: "Operacionais", icone: Cog,
    descricao: "Funcionamento das ordens de serviço e catálogo de serviços e produtos.",
    subgrupos: [
      {
        titulo: "Ordens de serviço",
        itens: [
          { id: "tipos-os", href: "/configuracoes/tipos-os", icone: ListChecks, label: "Tipos de OS", dica: "Tipos de serviço executados pela empresa" },
          { id: "formularios", href: "/configuracoes/formularios", icone: FileSpreadsheet, label: "Formulários", dica: "Checklists e formulários preenchidos nas atividades" },
          { id: "motivos-pausa", href: "/configuracoes/motivos-pausa", icone: PauseCircle, label: "Motivos de pausa", dica: "O que o técnico escolhe ao pausar uma atividade no app (impedimento ou intervalo)" },
          { id: "prazos", href: "/configuracoes/prazos", icone: Clock, label: "Etapas com prazo", dica: "Modelos de etapas (compra de peça, aprovação…) com responsável e prazo, para usar nas OS" },
          { id: "impressao-os", href: "/configuracoes/impressao-os", icone: Printer, label: "Impressão da OS", dica: "Seções do relatório da OS e o que o cliente vê" },
          // Leva 05/12 (R2): quando o relatório vai ao cliente (conferir antes ou automático) e o modelo da mensagem
          { id: "envio-relatorio", href: "/configuracoes", modulo: "configuracoes", icone: Send, label: "Envio do relatório", dica: "Quando o relatório vai ao cliente e o modelo da mensagem" },
          // A34: quem trata cada tipo de ocorrência, escalonamento, avisos, lembretes e reincidência
          { id: "ocorrencias", href: "/configuracoes", modulo: "configuracoes", icone: AlertTriangle, label: "Ocorrências", dica: "Quem trata equipamento parado, em atenção, reclamação e impedimento, e os lembretes" },
          { id: "horario-comercial", href: "/configuracoes/horario-comercial", icone: CalendarClock, label: "Horário comercial", dica: "Dias e horas de expediente, usados no prazo de atendimento dos contratos" },
        ],
      },
      {
        titulo: "Comercial",
        itens: [
          { id: "orcamento", href: "/configuracoes/orcamento", icone: FileSignature, label: "Orçamentos e propostas", dica: "Validade, garantias, materiais, não incluso e normas do orçamento novo" },
          // COM-1: valores de pagamento — "Desempenho › Gerenciar", como o bônus e o fechamento do mês
          { id: "comissoes", href: "/configuracoes", modulo: "desempenho", acao: "gerenciar", icone: Percent, label: "Comissões", dica: "Regras de comissão do vendedor, quando fica devida e a base de cálculo" },
          // Termos de referência: só o "Carregar de um template" da PROPOSTA DE CONTRATO usa (o orçamento novo não cria mais
          // proposta; as antigas ainda abrem e editam). Fica em Comercial, ao lado do orçamento, até a proposta ser redefinida.
          { id: "termos", href: "/configuracoes/termos", icone: ScrollText, label: "Termos de referência", dica: "Textos prontos do termo das propostas de contrato" },
        ],
      },
      {
        titulo: "Catálogo",
        itens: [
          { id: "tipos-equipamento", href: "/configuracoes/tipos-equipamento", icone: Thermometer, label: "Tipos de equipamento", dica: "Categorias de equipamento e formulários de cada tipo" },
          { id: "servicos", href: "/configuracoes/servicos", icone: Wrench, label: "Serviços", dica: "Serviços prestados, usados em OS e orçamentos" },
          { id: "produtos", href: "/configuracoes/produtos", icone: Package, label: "Produtos", dica: "Peças e materiais usados nos serviços" },
          { id: "categorias-produto", href: "/configuracoes/categorias-produto", icone: Tags, label: "Categorias de produto", dica: "Grupos de produtos para listas, filtros e contagens" },
          { id: "kits-material", href: "/configuracoes/kits-material", icone: Boxes, label: "Kits de material", dica: "Conjuntos de produtos com quantidade (ex.: kit de instalação), reutilizados nos materiais padrão dos serviços" },
          { id: "tabelas-preco", href: "/configuracoes/tabelas-preco", icone: Tags, label: "Tabelas de preços", dica: "Preços por serviço/produto, vinculados a clientes" },
        ],
      },
    ],
  },
  {
    id: "financeiras", href: "/configuracoes/financeiras", label: "Configurações financeiras", curto: "Financeiras", icone: Wallet,
    descricao: "Classificação financeira, cobrança bancária e emissão fiscal.",
    subgrupos: [
      {
        titulo: "Classificação",
        itens: [
          { id: "categorias-financeiras", href: "/configuracoes/financeiro/categorias", icone: Tags, label: "Categorias financeiras", dica: "Classificam cobranças e despesas (ex.: Contrato Mensal)" },
          { id: "centros-custo", href: "/configuracoes/financeiro/centros-custo", icone: Target, label: "Centros de custo", dica: "Alocação das despesas (ex.: obra, frota)" },
        ],
      },
      {
        titulo: "Despesas de campo",
        itens: [
          { id: "despesas-reembolso", href: "/configuracoes", modulo: "financeiro", acao: "fluxoCaixa", icone: Receipt, label: "Despesas de campo e reembolso", dica: "Limites por categoria, OS e foto obrigatórias e quando o colaborador é reembolsado" },
        ],
      },
      {
        titulo: "Integrações",
        itens: [
          { id: "banco-inter", href: "/configuracoes/integracoes/inter", icone: Landmark, label: "Banco Inter", dica: "Boletos e baixa automática dos pagamentos" },
        ],
      },
      {
        titulo: "Fiscal",
        itens: [
          { id: "dados-fiscais", href: "/configuracoes/dados-fiscais", modulo: "financeiro", acao: "fiscal", icone: FileBadge, label: "Dados fiscais (NFS-e)", dica: "Emitente de NFS-e: regime, município e certificado A1" },
        ],
      },
    ],
  },
  {
    id: "conta", href: "/configuracoes/conta", label: "Configurações da conta", curto: "Conta", icone: Building2,
    descricao: "Dados da empresa, acessos e integrações.",
    subgrupos: [
      {
        titulo: "Empresa",
        itens: [
          // Implantação: o passo a passo de quem está começando (sempre aqui; no painel, em destaque até 100%).
          // Mesma permissão dos Módulos: quem configura a empresa
          { id: "implantacao", href: "/configuracoes", modulo: "configuracoes", acao: "gerenciar", icone: Rocket, label: "Implantação", dica: "Passo a passo para começar: o que já está cadastrado e as planilhas de importação" },
          { id: "empresa", href: "/configuracoes", icone: Building2, label: "Dados da empresa", dica: "Razão social, CNPJ, endereço e logo" },
          { id: "preferencias", href: "/configuracoes", icone: Cog, label: "Preferências", dica: "Regras de cadastro, OS, notificações e ISS" },
          // Anotações 02/12: o que abre primeiro ao entrar (escritório e app de campo), lib/inicio. Mexe na empresa toda:
          // "Configurações › Gerenciar", como os Módulos
          { id: "tela-inicial", href: "/configuracoes", modulo: "configuracoes", acao: "gerenciar", icone: House, label: "Tela inicial", dica: "O que abre primeiro ao entrar: no escritório e no app de campo" },
          { id: "numeracao", href: "/configuracoes/numeracao", icone: Hash, label: "Numeração de documentos", dica: "Próximo número de orçamento, OS, contrato, fatura, pedido e contas" },
          // Loja de Módulos: a EMPRESA liga e desliga o que usa (acima do RBAC do usuário).
          // Mexer exige "Configurações › Gerenciar" — a mesma de quem cuida dos perfis de acesso.
          { id: "modulos", href: "/configuracoes", modulo: "configuracoes", acao: "gerenciar", icone: Blocks, label: "Módulos", dica: "O que esta empresa usa do Frivo: ligar e desligar módulos" },
          // Backup portátil: só o administrador (a rota confere o papel no banco antes de gerar)
          { id: "exportar-dados", href: "/configuracoes", soAdmin: true, icone: DatabaseBackup, label: "Exportar dados", dica: "Cópia dos dados da empresa em planilhas (.zip), para guardar ou levar" },
        ],
      },
      {
        titulo: "Acesso e pessoas",
        itens: [
          // Mesma exigência da lista (lib/cadastros/registro.ts, usuarios: só quem gerencia). Antes o cartão aparecia para quem
          // só visualiza e a gaveta abria em "Sem permissão" (auditoria 05/12, C1)
          { id: "usuarios", href: "/configuracoes/usuarios", modulo: "configuracoes", acao: "gerenciar", icone: UserCog, label: "Usuários", dica: "Pessoas com acesso ao sistema" },
          { id: "perfis", href: "/configuracoes/perfis", icone: ShieldCheck, label: "Perfis de acesso", dica: "Permissões de cada perfil" },
          { id: "cargos", href: "/configuracoes/cargos", icone: IdCard, label: "Cargos", dica: "Cargo do funcionário (usado no Custo de Pessoal)" },
          { id: "admissao", href: "/configuracoes/admissao", icone: UserPlus, label: "Admissão digital", dica: "Modelo de contrato, documentos pedidos e orientações do link", modulo: "admissao", acao: "gerenciar" },
          { id: "modelos-documento", href: "/configuracoes/modelos-documento", icone: FileSignature, label: "Modelos de documento", dica: "Ficha de EPI, termo de responsabilidade, advertência e aditivo", modulo: "documentos", acao: "gerenciar" },
        ],
      },
      {
        titulo: "Integrações",
        itens: [
          { id: "email", href: "/configuracoes/email", icone: Mail, label: "E-mail transacional", dica: "Envio de e-mails automáticos (remetente e modelos)" },
          { id: "portal", href: "/configuracoes/portal", icone: Headset, label: "Portal do cliente", dica: "Tipos de problema, aparência, mensagem e tolerância da preventiva" },
          { id: "qr-code", href: "/configuracoes/qr-code", icone: QrCode, label: "QR Code", dica: "Página pública aberta pelo QR dos equipamentos" },
          // Atendimento WhatsApp (Fase 1): só aparece com o módulo ligado (Módulos) — a rota é do módulo "whatsapp"
          { id: "whatsapp", href: "/configuracoes/whatsapp", modulo: "atendimento", acao: "gerenciar", icone: MessageCircle, label: "WhatsApp", dica: "O número de WhatsApp da empresa: conexão com a Meta e o webhook" },
        ],
      },
      {
        titulo: "Manutenção de dados",
        itens: [
          { id: "padronizacao", href: "/configuracoes", modulo: "configuracoes", acao: "gerenciar", icone: CaseSensitive, label: "Padronização de digitação", dica: "Padroniza nomes, e-mails e endereços dos cadastros em maiúsculas e minúsculas" },
        ],
      },
    ],
  },
];

/**
 * Telas que abrem na gaveta sem cartão próprio: chegam por um link de dentro de outra tela
 * (ex.: "Modelos de e-mail", dentro de E-mail transacional). `origem`: a tela de onde se chega, com link de volta na gaveta.
 */
export const ITENS_SEM_CARTAO: (ItemConfig & { aba: SecaoConfigId; origem: string })[] = [
  { id: "email-templates", aba: "conta", href: "/configuracoes/email/templates", icone: Mail, label: "Modelos de e-mail", dica: "Assunto e corpo dos e-mails automáticos", origem: "email" },
];

export const secaoConfig = (id: SecaoConfigId) => SECOES_CONFIGURACOES.find((s) => s.id === id)!;

/** Todos os itens que abrem na gaveta, com a aba de cada um */
export const ITENS_CONFIGURACOES: (ItemConfig & { aba: SecaoConfigId })[] = [
  ...SECOES_CONFIGURACOES.flatMap((s) => s.subgrupos.flatMap((g) => g.itens.map((i) => ({ ...i, aba: s.id })))),
  ...ITENS_SEM_CARTAO,
];

export const itemConfig = (id: string | null | undefined) => ITENS_CONFIGURACOES.find((i) => i.id === id) ?? null;

export const ehAbaConfig = (v: unknown): v is SecaoConfigId => v === "operacionais" || v === "financeiras" || v === "conta";

/** Link da página de Configurações numa aba */
export const hrefAbaConfig = (aba: SecaoConfigId) => `/configuracoes?aba=${aba}`;

/** Link que abre a tela do item na gaveta (refresh e links reabrem a mesma gaveta) */
export function hrefSecaoConfig(id: string) {
  const i = itemConfig(id);
  return i ? `/configuracoes?aba=${i.aba}&secao=${i.id}` : "/configuracoes";
}

/** Dados fiscais já na seção "ISS por município" (o atalho do cadastro de serviço) */
export const hrefIssPorMunicipio = () => `${hrefSecaoConfig("dados-fiscais")}#${ANCORA_ISS_MUNICIPIOS}`;

/** O perfil pode abrir este item? (permissão do módulo da rota antiga, ou o módulo/ação próprios do item) */
export function podeVerItemConfig(i: ItemConfig, permissoes: Permissoes | null | undefined, role?: string) {
  if (i.soAdmin && role !== "ADMIN" && role !== "SUPER_ADMIN") return false;
  const m = i.modulo ?? moduloDaRota(i.href.split("#")[0]);
  if (!m) return true;
  // Sem ação própria, vale a regra do portão: "visualizar", ou alguma ação do módulo que não tem "visualizar"
  return i.acao ? pode(permissoes, m, i.acao, role) : podeEntrarNoModulo(permissoes, m, role);
}

/** Abas/subgrupos/itens que o perfil vê (permissão do módulo da rota antiga de cada item). */
export function secoesVisiveis(permissoes: Permissoes | null | undefined, role?: string): SecaoConfig[] {
  const ve = (i: ItemConfig) => podeVerItemConfig(i, permissoes, role);
  return SECOES_CONFIGURACOES
    .map((s) => ({ ...s, subgrupos: s.subgrupos.map((g) => ({ ...g, itens: g.itens.filter(ve) })).filter((g) => g.itens.length > 0) }))
    .filter((s) => s.subgrupos.length > 0);
}
