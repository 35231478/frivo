"use client";

import { PERMISSOES_VER_PRODUTOS } from "@/lib/estoque/produtos-acesso";
import { PERMISSOES_MAPA } from "@/lib/operacao/mapa-acesso";
import { CHAVE_MENU_ANTIGA, chaveMenuLateral, COOKIE_MENU_LATERAL, ESPERA_ABRIR_MENU, ESPERA_FECHAR_MENU, estadoMenuDoPainel, fixacaoDoClique, lerFixacaoMenu, valorCookieMenu, TELA_SEM_MOUSE, type FixacaoMenu } from "@/lib/layout/menu-lateral";
import { useState, useEffect, useRef } from "react";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { LinkMenu } from "@/components/layout/link-menu";
import { useFiltrosFavoritos } from "@/components/listagem/gaveta-filtros";
import { NovoCelular } from "@/components/layout/novo-celular";
import { usePathname, useRouter } from "next/navigation";
import { sair } from "@/lib/sair";
import { cn } from "@/lib/utils";
import { moduloDaRota, pode, podeEntrarNoModulo, type Acao } from "@/lib/permissoes";
import { FrivoLogo, FrivoMark } from "./frivo-logo";
import { ROTAS_PAGINA_CONFIG, secoesVisiveis as secoesVisiveisConfig } from "@/lib/navegacao/configuracoes";
import { useModulos } from "@/components/providers/modulos-provider";
import { veAreaDeEmpresas } from "@/lib/empresa/area-frivo";
import type { Session } from "next-auth";
import { HandCoins, AlertTriangle, Stamp, ArrowLeftRight,
  LayoutDashboard, Users, Thermometer, ClipboardList, FileText, HardHat, Settings, ChevronDown, ChevronRight,
  Wrench, Calculator, Wallet, Receipt, TrendingUp, ShoppingCart, CalendarDays, GanttChartSquare, QrCode, MapPinned,
  Truck, UsersRound, ClipboardCheck, Smartphone, Building2, RefreshCw, FileSignature, FolderOutput, UserCog, Upload, Landmark, Globe, Coins, Gavel,
  PanelLeftClose, PanelLeftOpen, MoreVertical, LogOut, Boxes, Package, FileBadge, Tags,
  CalendarClock, PackageOpen, Trophy, UserPlus, ListChecks, ListTodo, MessagesSquare, ScrollText, CalendarRange,
  History, ShieldCheck, FileInput, FolderArchive, Inbox,
  Target, Star,
  BarChart3, MapPin, CalendarCheck, Route,
  Shapes, BadgeCheck,
  Ruler, Warehouse, ReceiptText,
} from "lucide-react";

type Icone = React.ComponentType<{ className?: string }>;

interface Item {
  href: string;
  icone: Icone;
  label: string;
  /** Sobrescreve o módulo de permissão (quando o 1º segmento da rota não reflete o gate correto). */
  modulo?: string;
  /** Ação exigida (padrão: "visualizar"). Ex.: Custo de pessoal exige "Financeiro › folha". */
  acao?: Acao;
  /** A ação basta sozinha (sem exigir "visualizar" do módulo). Ex.: "A separar" é de quem separa material. */
  somenteAcao?: boolean;
  /** Aparece para quem tem QUALQUER uma destas permissões (ex.: Conversas = ver OS ou "Conversas") */
  qualquer?: [string, Acao][];
  /** Pede TAMBÉM esta permissão, de outro módulo (a Agenda mostra as OS: OS › Visualizar) */
  juntoCom?: [string, Acao];
  /** Some para quem TEM esta permissão (a tela já está em outro lugar do menu para essa pessoa) */
  exceto?: [string, Acao];
  /** Atalho para uma tela da OUTRA vista: não leva a rota para esta (quem vê as duas continua no menu dela) */
  daOutraVista?: boolean;
  /** Tela de configuração: some em SOMENTE LEITURA (o contador; lib/acesso/somente-leitura) */
  foraDaLeitura?: boolean;
  /**
   * As outras abas da mesma tela (junções de 16/12): o item aparece para quem vê o item OU alguma aba, abre a primeira
   * que a pessoa vê e acende em todas elas.
   */
  abas?: Pick<Item, "href" | "modulo" | "acao" | "somenteAcao" | "qualquer">[];
  /** Rotas que também acendem o item (com `abas`, quem preenche é o filtro) */
  tambem?: string[];
}
interface Grupo {
  tipo: "grupo";
  label: string;
  icone: Icone;
  itens: Item[];
}
interface Secao {
  titulo: string;
  entries: (Item | Grupo)[];
}

const ehGrupo = (e: Item | Grupo): e is Grupo => (e as Grupo).tipo === "grupo";

const MODULO_KEY = "frivo:sidebar-modulo";
/** A chave dos favoritos do menu (a rota das preferências, por usuário: "filtros:menu", uma lista de endereços) */
export const TELA_FAVORITOS_MENU = "menu";

// ─────────────────────────────────────────────
// Estrutura de navegação por MÓDULO ("mundos")
// Apenas reorganização — todas as rotas são preservadas (nenhuma rota nova/alterada).
// O título das seções serve apenas para agrupar/espaçar (não é exibido).
// ─────────────────────────────────────────────

/**
 * Módulo OPERACIONAL — dia a dia de campo, comercial, equipes e frota. Menu aprovado pelo Edione em 16/12/2026
 * (docs/menu-lateral-16-12.md): nenhuma tela saiu, só mudou de lugar; Documentos da empresa, Perfis de acesso,
 * Conferir cadastro e Checklists de veículo ficam em Configurações (cartões que abrem a própria página).
 */
const OPERACIONAL: Secao[] = [
  {
    titulo: "Início",
    entries: [
      { href: "/dashboard", icone: LayoutDashboard, label: "Início" },
      // O que precisa de ação hoje (os números do sino; cada item pela permissão): lib/alertas/pendencias. Junção de 16/12:
      // Pendências técnicas (A34: parados, atenção, reclamações e impedimentos; quem trata algum tipo; some desligado) é a
      // outra aba da mesma tela
      { href: "/pendencias", icone: ListChecks, label: "Pendências", abas: [
        { href: "/ocorrencias", qualquer: [["ocorrencias", "tratarParado"], ["ocorrencias", "tratarAtencao"], ["ocorrencias", "tratarReclamacao"], ["ocorrencias", "tratarImpedimento"]] },
      ] },
      // Atendimento WhatsApp: só com o módulo ligado (rotaDesligada) e para quem atende ou vê todas (podeEntrarNoModulo).
      // Junção de 16/12: Conversas (CHAT-1, o chat interno com o campo, lib/chat) é a outra aba; com o módulo desligado
      // ou sem o Atendimento, o item abre direto as Conversas
      { href: "/atendimento", icone: MessagesSquare, label: "Atendimento", abas: [
        { href: "/conversas", qualquer: [["ordens", "visualizar"], ["conversas", "visualizar"]] },
      ] },
      // Como no Field: Clientes abre no cadastro (tela única de clientes e fornecedores) e em Localizações
      { tipo: "grupo", label: "Clientes", icone: Users, itens: [
        { href: "/clientes", icone: Users, label: "Clientes e fornecedores" },
        { href: "/localizacoes", icone: MapPin, label: "Localizações" },
      ] },
    ],
  },
  {
    titulo: "op-grupos",
    entries: [
      {
        tipo: "grupo", label: "Operações", icone: ClipboardList, itens: [
          { href: "/ordens", icone: ClipboardList, label: "Ordens de serviço" },
          // Atividades (Field op01): uma linha por atividade; o Editar abre a OS por cima da lista. OS › Visualizar
          { href: "/atividades", icone: ListTodo, label: "Atividades", modulo: "ordens", acao: "visualizar" },
          { href: "/atividades-do-dia", icone: CalendarCheck, label: "Atividades do dia", modulo: "ordens", acao: "visualizar" },
          { href: "/calendario", icone: CalendarDays, label: "Agenda", juntoCom: ["ordens", "visualizar"] },
          // Linha do tempo (padrão Field): uma linha por técnico, as horas do dia no eixo. A permissão e o módulo da Agenda
          { href: "/linha-do-tempo", icone: GanttChartSquare, label: "Linha do tempo", modulo: "calendario", acao: "visualizar", juntoCom: ["ordens", "visualizar"] },
          // Última posição dos técnicos: só a gestão (Equipes › Gerenciar)
          { href: "/mapa", icone: MapPinned, label: "Mapa", modulo: "equipes", qualquer: PERMISSOES_MAPA },
          // Solicitações (Field): os pedidos dos clientes pelo portal, pelo QR Code e pelo WhatsApp. OS › Visualizar
          { href: "/solicitacoes", icone: Inbox, label: "Solicitações", modulo: "ordens", acao: "visualizar" },
          // Projetos / obras (O-1): a obra com etapas e OS geradas; módulo desligável e permissão própria
          { href: "/projetos", icone: Building2, label: "Obras" },
        ],
      },
      {
        tipo: "grupo", label: "Equipamentos", icone: Thermometer, itens: [
          { href: "/equipamentos", icone: Thermometer, label: "Equipamentos" },
          { href: "/pmoc", icone: FileBadge, label: "PMOC" },
          // Anotações 01/12 (D): o cadastro único das ARTs (por cliente), com o vencimento e a renovação
          { href: "/arts", icone: Stamp, label: "ARTs", modulo: "clientes", acao: "visualizar" },
          { href: "/qrcodes", icone: QrCode, label: "QR Codes" },
        ],
      },
      {
        tipo: "grupo", label: "Estoque", icone: Package, itens: [
          { href: "/estoque", icone: Package, label: "Situação de estoque" },
          // Como no Conta Azul, o cadastro de produtos (e kits) abre pelo Estoque; o atalho das Configurações continua
          { href: "/estoque/produtos", icone: Boxes, label: "Produtos", qualquer: PERMISSOES_VER_PRODUTOS },
          { href: "/estoque/tabelas-preco", icone: Tags, label: "Tabelas de preços", modulo: "configuracoes" },
          { href: "/estoque/categorias-produto", icone: Shapes, label: "Categorias de produto", qualquer: PERMISSOES_VER_PRODUTOS },
          { href: "/estoque/marcas", icone: BadgeCheck, label: "Marcas", qualquer: PERMISSOES_VER_PRODUTOS },
          { href: "/estoque/unidades", icone: Ruler, label: "Unidades de medida", qualquer: PERMISSOES_VER_PRODUTOS },
          { href: "/estoque/locais", icone: Warehouse, label: "Locais de estoque", modulo: "configuracoes" },
          // "Estoque › Visualizar" escrito aqui: a rota não tem módulo no portão (o contador entra por "Financeiro › Fiscal")
          // A mesma lista, com o mesmo nome, está no Financeiro (linha 660): as NF-e e as NFS-e dos fornecedores
          { href: "/estoque/notas", icone: FileText, label: "Notas de compras", modulo: "estoque", abas: [
            { href: "/financeiro/notas-recebidas", modulo: "financeiro" },
          ] },
          // Junção 16/12: A separar e A devolver são as duas filas de OS de quem separa material, abas da mesma tela
          { href: "/estoque/separacao", icone: PackageOpen, label: "Separar e devolver", modulo: "estoque", acao: "separar", somenteAcao: true, abas: [
            { href: "/estoque/devolucao", modulo: "estoque", acao: "separar", somenteAcao: true },
          ] },
          { href: "/estoque/movimentacoes", icone: ArrowLeftRight, label: "Movimentações manuais", modulo: "estoque" },
          { href: "/estoque/contagens", icone: ClipboardCheck, label: "Inventários", modulo: "estoque", qualquer: [["estoque", "contar"], ["estoque", "aprovarContagem"]] },
          { href: "/compras/pedidos", icone: ShoppingCart, label: "Pedidos de compra", modulo: "compras" },
          // Como no Conta Azul, o cadastro de Fornecedores junto das compras: a mesma lista única, já na aba Fornecedores
          { href: "/clientes?perfil=fornecedores", icone: Truck, label: "Fornecedores", modulo: "compras" },
          // Como no Conta Azul, as opções do estoque abertas pelo menu (Configurações › Operação)
          { href: "/configuracoes?aba=operacao&secao=materiais-campo", icone: Settings, label: "Configurar estoque", modulo: "configuracoes" },
        ],
      },
      {
        tipo: "grupo", label: "Comercial", icone: FileText, itens: [
          { href: "/orcamentos", icone: Calculator, label: "Orçamentos" },
          // Como no Conta Azul, o cadastro de serviços abre pelo menu de vendas; o atalho das Configurações continua
          { href: "/servicos", icone: Wrench, label: "Serviços", modulo: "configuracoes" },
          { href: "/contratos", icone: FileText, label: "Contratos" },
          { href: "/contratos/reajustes", icone: TrendingUp, label: "Reajustes", modulo: "contratos", acao: "editar" },
          { href: "/leads-site", icone: Globe, label: "Leads do site" },
          // Licitações, fase 1: o quadro dos editais; só com o módulo ligado (rotaDesligada)
          { href: "/licitacoes", icone: Gavel, label: "Licitações" },
        ],
      },
      {
        tipo: "grupo", label: "Equipes", icone: UsersRound, itens: [
          { href: "/colaboradores", icone: HardHat, label: "Colaboradores" },
          // Item próprio, com lista, como no Field; montar as equipes continua na gaveta (daqui e de Colaboradores)
          { href: "/equipes", icone: Users, label: "Equipes" },
          // Admissão digital: dado sensível de pessoa, permissão própria (não é "ver equipes")
          { href: "/admissoes", icone: UserPlus, label: "Admissões", modulo: "admissao", acao: "gerenciar", somenteAcao: true },
          // Um modelo para vários colaboradores assinarem, com a lista de quem falta
          { href: "/documentos-em-lote", icone: FileSignature, label: "Documentos em lote", modulo: "documentos", acao: "criar", somenteAcao: true },
          // Documentos dos colaboradores saindo para o cliente: permissão própria ("Documentos › Enviar ao cliente")
          { href: "/documentacao-equipe", icone: FolderOutput, label: "Documentação da equipe", modulo: "documentos", acao: "enviar", somenteAcao: true },
          // Quem aprova as despesas de campo sem ver o financeiro; os demais as abrem em Contas a pagar
          { href: "/financeiro/despesas-campo", icone: ReceiptText, label: "Despesas de campo", qualquer: [["equipes", "aprovarDespesas"]], exceto: ["financeiro", "visualizar"], daOutraVista: true },
          { href: "/desempenho", icone: Trophy, label: "Desempenho" },
          // D12: o App do colaborador saiu daqui; fica em Configurações › Pessoas e acesso (o link antigo abre a gaveta)
        ],
      },
      {
        tipo: "grupo", label: "Frota", icone: Truck, itens: [
          { href: "/veiculos", icone: Truck, label: "Veículos" },
          { href: "/veiculos/viagens", icone: Route, label: "Histórico de viagens", juntoCom: ["ordens", "visualizar"] },
        ],
      },
      // Relatórios da operação, como no Field: as abas com os números do período. O Cumprimento de prazos (o SLA) é a aba
      // Prazos, com a mesma permissão (Relatórios › Visualizar); o endereço dele continua e acende o item
      { href: "/relatorios", icone: BarChart3, label: "Relatórios", modulo: "relatorios", acao: "visualizar", somenteAcao: true, abas: [
        { href: "/ordens/cumprimento", modulo: "relatorios", acao: "visualizar", somenteAcao: true },
      ] },
    ],
  },
];

/**
 * Módulo FINANCEIRO, na ordem do Conta Azul (menu aprovado pelo Edione em 16/12/2026, docs/menu-lateral-16-12.md):
 * a lista do dia a dia, depois Faturamento e Cadastros recolhidos. Custo de pessoal abre pela página Relatórios
 * (lib/financeiro/relatorios.ts) e Pedidos de compra fica só no Estoque.
 */
const FINANCEIRO: Secao[] = [
  {
    titulo: "fin-lista",
    entries: [
      { href: "/financeiro", icone: Wallet, label: "Painel", modulo: "financeiro" },
      // Importações (21/12; no alto desde a auditoria de 23/12, linha 252): a fila única dos documentos que chegam
      { href: "/financeiro/importacoes", icone: Inbox, label: "Importações", modulo: "financeiro" },
      // auditoria 05/12, N3: a mesma ação que a página exige (contas-receber/page.tsx)
      { href: "/financeiro/contas-receber", icone: Receipt, label: "Contas a receber", modulo: "financeiro", acao: "contasReceber" },
      // Inadimplentes (23/12): item do menu, como no Conta Azul. O endereço é o de sempre (os favoritos e os links valem)
      { href: "/financeiro/relatorios/inadimplentes", icone: AlertTriangle, label: "Inadimplentes", modulo: "financeiro", acao: "contasReceber" },
      // "Perdas" saiu do menu: ver perdas = filtro de status "Perda" em Contas a receber; marcar/desmarcar
      // perda virou ação dentro de "Editar" a conta.
      // Despesas de campo é aba de Contas a pagar (junção de 16/12): a mesma regra que o item dela tinha
      { href: "/financeiro/contas-pagar", icone: Upload, label: "Contas a pagar", modulo: "financeiro", abas: [
        { href: "/financeiro/despesas-campo", modulo: "financeiro" },
      ] },
      // O fechamento da folha e as contas dela (a análise é o Custo de pessoal, em Relatórios): só com a permissão da folha
      { href: "/financeiro/folha-do-mes", icone: HandCoins, label: "Folha do mês", modulo: "financeiro", acao: "folha" },
      { href: "/financeiro/extrato", icone: ScrollText, label: "Extrato de movimentações", modulo: "financeiro", acao: "fluxoCaixa" },
      // auditoria 05/12, N3: a mesma ação que a página exige (fluxo-caixa/page.tsx)
      { href: "/financeiro/fluxo-caixa", icone: TrendingUp, label: "Fluxo de caixa", modulo: "financeiro", acao: "fluxoCaixa" },
      // As telas do fluxo (Partes 2, 4 e 5) pedem o Fluxo de caixa: o item segue a mesma ação da página
      { href: "/financeiro/competencia", icone: CalendarRange, label: "Visão de competência", modulo: "financeiro", acao: "fluxoCaixa" },
      { href: "/financeiro/contas-financeiras", icone: Landmark, label: "Contas financeiras", modulo: "financeiro" },
      { href: "/financeiro/notas-fiscais", icone: FileText, label: "Notas fiscais", modulo: "financeiro", acao: "fiscal" },
      // Notas de compras (linha 660): um nome só nos dois menus e um item só. Quem vê o estoque ou tem o fiscal (o
      // contador) abre a lista única; os outros, ou a empresa sem o módulo Estoque, a das notas que chegam sozinhas
      { href: "/estoque/notas", icone: FileInput, label: "Notas de compras", modulo: "financeiro", juntoCom: ["estoque", "visualizar"], abas: [
        { href: "/estoque/notas", modulo: "financeiro", acao: "fiscal" },
        { href: "/financeiro/notas-recebidas", modulo: "financeiro" },
      ] },
      // Relatórios (docs/financeiro/relatorios.md): a página única dos relatórios, como no Conta Azul. Entra quem entra no
      // financeiro; a página mostra só os relatórios que a pessoa pode abrir (o Custo de pessoal também, desde 16/12)
      { href: "/financeiro/relatorios", icone: BarChart3, label: "Relatórios", modulo: "financeiro", tambem: ["/financeiro/agendador"] },
      // Fechamento do mês: o arquivo do mês para o contador (notas, contas pagas e recebidas, extratos, comprovantes e
      // DRE). A página exige ver o que o contador vê; o item segue o Fiscal, que o contador tem
      { href: "/financeiro/fechamento", icone: FolderArchive, label: "Fechamento do mês", modulo: "financeiro", acao: "fiscal" },
      // Histórico (docs/financeiro/paridade-demais-telas.md, Parte 5)
      { href: "/financeiro/historico", icone: History, label: "Histórico", modulo: "financeiro", acao: "fluxoCaixa" },
      {
        tipo: "grupo", label: "Faturamento", icone: CalendarClock, itens: [
          { href: "/financeiro/faturamento-contratos", icone: CalendarClock, label: "Faturamento de contratos", modulo: "financeiro", acao: "medicoes" },
        ],
      },
      {
        // Plano de categorias (Contas a receber, PR 2), Centros de custo e Fornecedores: Financeiro › Cadastros, como lá
        tipo: "grupo", label: "Cadastros", icone: Tags, itens: [
          { href: "/financeiro/categorias", icone: Tags, label: "Categorias", modulo: "financeiro" },
          { href: "/financeiro/centros-custo", icone: Target, label: "Centros de custo", modulo: "financeiro" },
          // Tela única (22/12): a lista Clientes e fornecedores já na aba Fornecedores
          { href: "/clientes?perfil=fornecedores", icone: Truck, label: "Fornecedores", modulo: "financeiro" },
          { href: "/financeiro/fiscal", icone: FileBadge, label: "Dados fiscais (NFS-e)", modulo: "financeiro", acao: "fiscal", foraDaLeitura: true },
        ],
      },
    ],
  },
];

type Modulo = "operacional" | "financeiro";
type Vista = Modulo;

export const VISTAS: Record<Vista, Secao[]> = { operacional: OPERACIONAL, financeiro: FINANCEIRO };

/**
 * Configurações: item ÚNICO no rodapé (sem submenu). Abre a página de Configurações, onde cada
 * item abre numa gaveta (lib/navegacao/configuracoes.ts). Ativo em /configuracoes, nas rotas
 * antigas dos itens (que redirecionam para lá) e nas telas que ganharam cartão lá em 16/12
 * (ROTAS_PAGINA_CONFIG: Documentos da empresa, Perfis de acesso, Conferir cadastro, Checklists de veículo).
 */
const CONFIG_HREF = "/configuracoes";
const ehRotaConfiguracoes = (pathname: string) =>
  pathname === CONFIG_HREF || pathname.startsWith(CONFIG_HREF + "/") ||
  ROTAS_PAGINA_CONFIG.some((r) => pathname === r || pathname.startsWith(r + "/"));

const baseHref = (i: Item) => i.href.split("#")[0];

/** Todas as bases de rota marcadas com sua vista (para descobrir a qual módulo uma rota pertence). */
const BASES_POR_VISTA: { base: string; vista: Vista }[] = (Object.keys(VISTAS) as Vista[]).flatMap((vista) =>
  VISTAS[vista].flatMap((s) => s.entries.flatMap((e) => (ehGrupo(e) ? e.itens : [e]).filter((i) => !i.daOutraVista).flatMap((i) => [baseHref(i), ...(i.abas ?? []).map((a) => baseHref(a as Item))].map((base) => ({ base, vista }))))),
);

/**
 * As vistas (módulos) de uma rota pelo prefixo mais longo; vazio se não pertencer a nenhuma. Uma rota pode
 * estar nas duas (Pedidos de compra): aí a vista atual fica como está.
 */
function vistasDaRota(pathname: string): Vista[] {
  let tamanho = -1;
  let vistas: Vista[] = [];
  for (const b of BASES_POR_VISTA) {
    if (pathname === b.base || pathname.startsWith(b.base + "/")) {
      if (b.base.length > tamanho) { tamanho = b.base.length; vistas = [b.vista]; }
      else if (b.base.length === tamanho && !vistas.includes(b.vista)) vistas.push(b.vista);
    }
  }
  return vistas;
}

/** O primeiro item que a pessoa vê numa vista já filtrada (o destino do seletor Operacional/Financeiro) */
function primeiroHref(secoes: Secao[]): string | null {
  const e = secoes[0]?.entries[0];
  if (!e) return null;
  return ehGrupo(e) ? e.itens[0]?.href ?? null : e.href;
}

interface SidebarProps {
  session: Session;
  variant?: "desktop" | "mobile";
  avatarUrl?: string | null;
  /** A escolha do menu que o servidor leu do cookie (o layout usa o padrão "solto" quando não há). Sem ela: aberto */
  fixacaoInicial?: FixacaoMenu;
}

/** Guarda a escolha no navegador (vale para a tela) e no cookie (para o servidor desenhar igual na próxima página) */
function guardarFixacao(usuarioId: string, fixacao: FixacaoMenu, noNavegador: boolean) {
  try { if (noNavegador) localStorage.setItem(chaveMenuLateral(usuarioId), fixacao); } catch { /* sem armazenamento */ }
  try { document.cookie = `${COOKIE_MENU_LATERAL}=${valorCookieMenu(usuarioId, fixacao)}; path=/; max-age=31536000; samesite=lax`; } catch { /* sem cookie */ }
}

export function Sidebar({ session, variant = "desktop", avatarUrl, fixacaoInicial = "fixo" }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const usuario = session.user;

  // Desktop: o menu abre com o mouse (ou o teclado) e fecha ao sair; o ícone ao lado do perfil FIXA aberto, lembrado por
  // usuário (lib/layout/menu-lateral › estadoMenuDoPainel)
  const [fixacao, setFixacao] = useState<FixacaoMenu>(fixacaoInicial);
  const [hover, setHover] = useState(false);
  const esperaHover = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverDepois = (v: boolean) => {
    if (esperaHover.current) clearTimeout(esperaHover.current);
    esperaHover.current = setTimeout(() => setHover(v), v ? ESPERA_ABRIR_MENU : ESPERA_FECHAR_MENU);
  };
  useEffect(() => () => { if (esperaHover.current) clearTimeout(esperaHover.current); }, []);
  // Tablet deitado (tela larga, sem mouse): o navegador imita o mouse no toque, e o menu abria por cima da tela depois de o
  // ícone já ter trocado de página, sem o nome à vista, e ficava aberto. No toque a faixa recolhida é um botão só, que abre o
  // menu com os nomes; escolher uma tela ou tocar fora fecha
  const [toque, setToque] = useState(false);
  useEffect(() => {
    if (variant !== "desktop") return;
    const mq = window.matchMedia?.(TELA_SEM_MOUSE);
    if (!mq) return;
    const aplicar = () => setToque(mq.matches);
    aplicar();
    mq.addEventListener?.("change", aplicar);
    return () => mq.removeEventListener?.("change", aplicar);
  }, [variant]);
  const comMouse = variant === "desktop" && !toque;
  const [montado, setMontado] = useState(false);
  const [menuAberto, setMenuAberto] = useState(false);

  // Módulo ativo ("mundo")
  const [modulo, setModulo] = useState<Modulo>("operacional");

  useEffect(() => {
    if (typeof window !== "undefined") {
      // A escolha do navegador manda; sem ela, a que veio do servidor. O cookie fica igual, para a próxima página
      let guardada: FixacaoMenu | null = null;
      try { guardada = lerFixacaoMenu(localStorage.getItem(chaveMenuLateral(usuario.id)), localStorage.getItem(CHAVE_MENU_ANTIGA)); } catch { /* sem armazenamento */ }
      const efetiva = guardada ?? fixacaoInicial;
      setFixacao(efetiva);
      if (variant === "desktop") guardarFixacao(usuario.id, efetiva, false);
      const m = localStorage.getItem(MODULO_KEY);
      if (m === "financeiro" || m === "operacional") setModulo(m);
    }
    setMontado(true);
  }, []);

  // Troca automática de vista conforme a rota atual (o menu segue a página). Rota das duas vistas: fica a atual.
  useEffect(() => {
    const vs = vistasDaRota(pathname);
    if (vs.length) setModulo((m) => (vs.includes(m) ? m : vs[0]));
  }, [pathname]);

  // Persiste o módulo escolhido
  useEffect(() => {
    if (montado) { try { localStorage.setItem(MODULO_KEY, modulo); } catch {} }
  }, [modulo, montado]);

  const estado = estadoMenuDoPainel({ fixacao, hover });
  const alternarFixacao = () => {
    const nova = fixacaoDoClique(fixacao);
    setFixacao(nova);
    // Recolher fecha na hora (o clique é a intenção); volta a abrir quando o mouse entrar de novo no menu
    if (esperaHover.current) clearTimeout(esperaHover.current);
    setHover(false);
    guardarFixacao(usuario.id, nova, true);
  };

  // Recolhido = só ícones; aberto pelo mouse = largo por cima da página (o espaço reservado continua estreito)
  const colapsada = variant === "desktop" && estado.recolhido && !estado.expandidoPorHover;
  const flutuando = variant === "desktop" && estado.expandidoPorHover;

  // Permissão de visualização por item (item.modulo sobrescreve o 1º segmento da rota)
  const permissoes = (usuario as any).permissoes;
  const role = usuario.role;
  // Os MÓDULOS que a empresa desligou: um gate acima do RBAC — o item some do menu mesmo para
  // quem tem todas as permissões, porque a empresa não tem o módulo (lib/modulos/catalogo).
  const { rotaDesligada, contador } = useModulos();
  const somenteLeitura = (usuario as any).somenteLeitura === true;
  const podeVer = (i: Pick<Item, "href" | "modulo" | "acao" | "somenteAcao" | "qualquer" | "juntoCom" | "exceto" | "foraDaLeitura">) => {
    const href = i.href.split("#")[0];
    if (rotaDesligada(href)) return false;
    if (i.foraDaLeitura && somenteLeitura) return false;
    if (i.juntoCom && !pode(permissoes, i.juntoCom[0], i.juntoCom[1], role)) return false;
    if (i.exceto && pode(permissoes, i.exceto[0], i.exceto[1], role)) return false;
    if (i.qualquer) return i.qualquer.some(([mod, a]) => pode(permissoes, mod, a, role));
    const m = i.modulo ?? moduloDaRota(href);
    if (!m) return true;
    if (i.somenteAcao && i.acao) return pode(permissoes, m, i.acao, role);
    // A mesma regra do portão do middleware (podeEntrarNoModulo) — o menu não oferece o que o portão barra
    return podeEntrarNoModulo(permissoes, m, role) && (!i.acao || pode(permissoes, m, i.acao, role));
  };

  // Junções de 16/12: o item com abas aparece se a pessoa vê alguma delas, abre a primeira visível e acende em todas
  const comAbas = (i: Item): Item | null => {
    if (!i.abas) return podeVer(i) ? i : null;
    const visiveis = [i, ...i.abas].filter((a) => podeVer(a));
    if (visiveis.length === 0) return null;
    return { ...i, href: visiveis[0].href, tambem: visiveis.map((a) => baseHref(a as Item)) };
  };

  // Filtra seções por permissão (itens sem permissão somem; grupos/seções vazios somem)
  const filtrar = (secoes: Secao[]) =>
    secoes.map((sec) => {
      const entries = sec.entries
        .map((e) => {
          if (!ehGrupo(e)) return comAbas(e);
          const itens = e.itens.map(comAbas).filter((i): i is Item => i !== null);
          return itens.length > 0 ? { ...e, itens } : null;
        })
        .filter(Boolean) as (Item | Grupo)[];
      return { ...sec, entries };
    }).filter((sec) => sec.entries.length > 0);

  const temItens = (secoes: Secao[]) => secoes.some((s) => s.entries.length > 0);

  // Disponibilidade de cada mundo conforme RBAC
  const operacionalDisponivel = temItens(filtrar(OPERACIONAL));
  const financeiroDisponivel = temItens(filtrar(FINANCEIRO));
  // Configurações: aparece para quem pode ver ao menos um item (mesma regra dos cartões)
  // Somente leitura (o contador): Configurações não abre (lib/acesso/somente-leitura), o menu não oferece
  const configDisponivel = !somenteLeitura && secoesVisiveisConfig(permissoes, role).length > 0;
  const configAtiva = ehRotaConfiguracoes(pathname);
  const perfilRotulo = role === "ADMIN" ? "ADMIN" : usuario.perfilNome || "Sem perfil de acesso";

  // Módulo efetivo (cai para o disponível se o escolhido não estiver acessível)
  const moduloEfetivo: Modulo =
    modulo === "financeiro" && !financeiroDisponivel ? "operacional"
      : modulo === "operacional" && !operacionalDisponivel && financeiroDisponivel ? "financeiro"
        : modulo;
  const vistaAtiva: Vista = moduloEfetivo;

  const secoesVisiveis = filtrar(VISTAS[vistaAtiva]);
  // Favoritos, como no Conta Azul: a estrela de cada tela junta as marcadas no alto do menu, das duas vistas, na ordem em
  // que foram marcadas. Quem perde a permissão (ou o módulo) deixa de ver o favorito, como no resto do menu
  const { favoritos, alternar: alternarFavorito } = useFiltrosFavoritos(TELA_FAVORITOS_MENU);
  const [favoritosAbertos, setFavoritosAbertos] = useState(true);
  const itensVisiveis = [...filtrar(OPERACIONAL), ...filtrar(FINANCEIRO)].flatMap((s) => s.entries.flatMap((e) => (ehGrupo(e) ? e.itens : [e])));
  const itensFavoritos = favoritos.map((id) => itensVisiveis.find((i) => baseHref(i) === id)).filter((i): i is Item => !!i);
  const estrela = (i: Item) => <EstrelaMenu id={baseHref(i)} nome={i.label} favorito={favoritos.includes(baseHref(i))} alternar={alternarFavorito} />;
  const mostrarSeletor = operacionalDisponivel && financeiroDisponivel;

  // Sistema de design: um só tema (superfície clara, item ativo no acento claro) em todos os módulos.
  const ativoBg = "bg-acento-claro";

  // Item ativo pelo prefixo mais longo dentro da vista atual
  const basesAtuais = secoesVisiveis.flatMap((s) =>
    s.entries.flatMap((e) => (ehGrupo(e) ? e.itens : [e]).flatMap((i) => [baseHref(i), ...(i.tambem ?? [])].map((b) => ({ b, item: baseHref(i) })))),
  );
  let ativoHref: string | null = null;
  let tamanhoAtivo = -1;
  for (const { b, item } of configAtiva ? [] : basesAtuais) {
    if (pathname === b || pathname.startsWith(b + "/")) {
      if (b.length > tamanhoAtivo) { tamanhoAtivo = b.length; ativoHref = item; }
    }
  }
  const itemAtivo = (i: Item) => baseHref(i) === ativoHref;
  const grupoAtivo = (g: Grupo) => g.itens.some((i) => itemAtivo(i));

  // Estado de expansão dos grupos — accordion: no máximo um grupo aberto por vez
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const toggle = (label: string) =>
    setAbertos((p) => (p.has(label) ? new Set() : new Set([label])));

  // Ao carregar/navegar, mantém aberto apenas o grupo que contém a rota ativa
  useEffect(() => {
    let alvo: string | null = null;
    for (const sec of VISTAS[vistaAtiva]) {
      for (const e of sec.entries) {
        if (ehGrupo(e) && e.itens.some((i) => baseHref(i) === ativoHref)) alvo = e.label;
      }
    }
    setAbertos(alvo ? new Set([alvo]) : new Set());
  }, [ativoHref, vistaAtiva]);

  // auditoria 05/12, N5: o seletor leva ao primeiro item que a pessoa vê na vista (quem tem Compras sem o
  // Financeiro cai em Pedidos de compra, não no portão de /financeiro)
  const escolherModulo = (m: Modulo) => {
    setModulo(m);
    const destino = primeiroHref(filtrar(VISTAS[m]));
    if (destino) router.push(destino);
  };

  return (
    <div
      className={cn(variant === "mobile" ? "contents" : cn("hidden lg:block relative shrink-0", montado && "transition-[width] duration-200 ease-in-out", estado.recolhido ? "lg:w-16" : "lg:w-[280px]"))}
      onMouseEnter={comMouse ? () => hoverDepois(true) : undefined}
      onMouseLeave={comMouse ? () => hoverDepois(false) : undefined}
      // Teclado: navegar com Tab pelos itens abre o menu; sair dele (foco fora) fecha
      onFocus={comMouse ? () => hoverDepois(true) : undefined}
      onBlur={comMouse ? (e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) hoverDepois(false); } : undefined}
      data-menu-lateral={variant === "desktop" ? (flutuando ? "hover" : colapsada ? "recolhido" : "aberto") : undefined}
      data-menu-preferencia={variant === "desktop" ? fixacao : undefined}
      onClick={toque && flutuando ? (e) => { if ((e.target as HTMLElement).closest("a")) setHover(false); } : undefined}
    >
    {toque && flutuando && <div className="fixed inset-0 z-30 bg-ink/20 print:hidden" onClick={() => setHover(false)} aria-hidden data-fundo-menu />}
    <aside
      aria-label="Menu principal"
      className={cn(
        "flex flex-col bg-white text-ink border-r border-surface-border shrink-0 print:hidden",
        montado && "transition-[width] duration-200 ease-in-out",
        variant === "mobile" ? "w-72 h-full safe-top safe-bottom" : cn("h-full relative", colapsada ? "w-16" : "w-[280px]", flutuando && "absolute inset-y-0 left-0 z-40 shadow-elevated"),
      )}
    >
      {toque && colapsada && (
        <button type="button" onClick={() => setHover(true)} aria-label="Abrir menu" aria-expanded={false} data-abrir-menu-toque
          className="absolute inset-0 z-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-acento/40" />
      )}
      {/* Perfil do usuário */}
      <div className="px-3 pt-3 pb-3 border-b border-surface-linha relative">
        <div className="flex items-center gap-1">
        <button
          onClick={() => setMenuAberto((v) => !v)}
          aria-haspopup="menu" aria-expanded={menuAberto}
          className={cn("flex items-center flex-1 min-w-0 rounded-lg p-2 hover:bg-surface-page transition-colors", colapsada ? "justify-center" : "gap-3")}
        >
          <AvatarTecnico nome={usuario.name} fotoUrl={avatarUrl ?? usuario.image} size={36} title="" />
          {!colapsada && (<>
            <span className="flex-1 min-w-0 text-left">
              <span className="block text-sm font-medium text-ink truncate">{usuario.name ?? "Usuário"}</span>
              <span className="block text-[11px] text-ink-muted truncate">{usuario.email ?? ""}</span>
            </span>
            <MoreVertical className="w-4 h-4 text-ink-subtle shrink-0" />
          </>)}
        </button>
        {/* Recolher/fixar (desktop), como Conta Azul e Field: ícone discreto ao lado do perfil, só com o menu
            aberto. Fixo: recolhe na hora (volta a abrir ao passar o mouse). Aberto pelo mouse: fixa aberto. */}
        {variant === "desktop" && !colapsada && (
          <button
            type="button"
            onClick={alternarFixacao}
            title={fixacao === "fixo" ? "Recolher menu" : "Manter menu aberto"}
            aria-label={fixacao === "fixo" ? "Recolher menu" : "Manter menu aberto"}
            aria-pressed={fixacao === "fixo"}
            data-alternar-menu
            className="shrink-0 w-8 h-8 rounded-md flex items-center justify-center text-ink-subtle hover:text-ink hover:bg-surface-page focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acento/40 transition-colors"
          >
            {fixacao === "fixo" ? <PanelLeftClose className="w-[18px] h-[18px]" strokeWidth={1.75} /> : <PanelLeftOpen className="w-[18px] h-[18px]" strokeWidth={1.75} />}
          </button>
        )}
        </div>

        {menuAberto && (<>
          <div className="fixed inset-0 z-10" onClick={() => setMenuAberto(false)} />
          <div className={cn(
            "absolute z-20 mt-1 w-52 bg-white rounded-lg shadow-elevated border border-surface-border py-1",
            colapsada ? "left-full ml-2 top-2" : "left-3 right-3",
          )}>
            <div className="px-3 pt-1.5 pb-2 mb-1 border-b border-surface-linha" data-menu-conta>
              <p className="text-xs text-ink truncate" title={`${usuario.empresaNome} · ${perfilRotulo}`}>
                <span className="font-semibold">{usuario.empresaNome || "Empresa"}</span>
                <span className="text-ink-muted"> · {perfilRotulo}</span>
              </p>
            </div>
            <LinkMenu
              href="/perfil"
              onClick={() => setMenuAberto(false)}
              className="flex items-center gap-2.5 px-3 py-2 text-sm text-ink hover:bg-surface-page"
            >
              <UserCog className="w-4 h-4" /> Gerenciar perfil
            </LinkMenu>
            {configDisponivel && (
              <LinkMenu
                href={CONFIG_HREF}
                onClick={() => setMenuAberto(false)}
                className="flex items-center gap-2.5 px-3 py-2 text-sm text-ink hover:bg-surface-page"
                data-acao="menu-configuracoes"
              >
                <Settings className="w-4 h-4" /> Configurações
              </LinkMenu>
            )}
            <button
              onClick={() => void sair()}
              className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-atrasado hover:bg-atrasado-claro"
            >
              <LogOut className="w-4 h-4" /> Sair
            </button>
          </div>
        </>)}
      </div>

      {/* Seletor de módulos ("mundos") */}
      {mostrarSeletor && (
        <div className={cn("px-3 pt-3", colapsada ? "pb-1" : "pb-1")}>
          <div className={cn("bg-surface-page border border-surface-border rounded-lg p-1", colapsada ? "flex flex-col gap-1" : "grid grid-cols-2 gap-1")}>
            <SeletorBotao
              ativo={vistaAtiva === "operacional"}
              ativoBg={ativoBg}
              onClick={() => escolherModulo("operacional")}
              icone={Wrench}
              label="Operacional"
              colapsada={colapsada}
            />
            <SeletorBotao
              ativo={vistaAtiva === "financeiro"}
              ativoBg={ativoBg}
              onClick={() => escolherModulo("financeiro")}
              icone={Coins}
              label="Financeiro"
              colapsada={colapsada}
            />
          </div>
        </div>
      )}

      {/* Navegação principal */}
      <nav className="flex-1 px-3 py-4 overflow-y-auto overflow-x-hidden">
        {variant === "mobile" && <NovoCelular />}
        {itensFavoritos.length > 0 && !colapsada && (
          <div className="mb-4 pb-3 border-b border-surface-linha" data-menu-favoritos>
            <button type="button" onClick={() => setFavoritosAbertos((v) => !v)} aria-expanded={favoritosAbertos} data-secao-recolhe
              className="flex items-center justify-between w-full pl-4 pr-3 py-2 rounded-lg text-sm font-medium text-ink hover:bg-surface-page">
              <span className="flex items-center gap-3"><Star className="w-[18px] h-[18px] shrink-0" /> Favoritos</span>
              {favoritosAbertos ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>
            {favoritosAbertos && (
              <ul className="mt-1 space-y-0.5">
                {itensFavoritos.map((i) => (
                  <li key={i.href} className="relative group/estrela" data-favorito-menu={baseHref(i)}>
                    <LinkMenu href={i.href} className={cn("flex items-center gap-2.5 pl-4 pr-10 py-2 rounded-lg text-sm transition-colors", itemAtivo(i) ? "bg-acento-claro text-acento font-semibold" : "text-ink-muted hover:bg-surface-page hover:text-ink")}>
                      <i.icone className="w-4 h-4 shrink-0" />
                      <span className="truncate" title={i.label}>{i.label}</span>
                    </LinkMenu>
                    {estrela(i)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {secoesVisiveis.map((sec, idx) => (
          <div key={sec.titulo} className={cn(idx > 0 && "mt-5")}>
            <div className="space-y-1">
              {sec.entries.map((e) =>
                ehGrupo(e) ? (
                  colapsada ? (
                    <LinkMenu
                      key={e.label}
                      href={e.itens[0].href}
                      title={e.label}
                      className={cn(
                        "relative flex items-center justify-center py-2.5 rounded-lg transition-all",
                        grupoAtivo(e) ? cn(ativoBg, "text-acento") : "text-ink-muted hover:bg-surface-page hover:text-ink",
                      )}
                    >
                      <e.icone className="w-[18px] h-[18px]" />
                    </LinkMenu>
                  ) : (
                    <div key={e.label}>
                      <button
                        onClick={() => toggle(e.label)}
                        className={cn(
                          "relative flex items-center justify-between w-full pl-4 pr-3 py-2.5 rounded-lg text-sm transition-all",
                          grupoAtivo(e)
                            ? "text-acento font-semibold"
                            : "text-ink-muted hover:bg-surface-page hover:text-ink",
                        )}
                        aria-expanded={abertos.has(e.label)}
                        data-secao-recolhe
                      >
                        <span className="flex items-center gap-3 text-left leading-tight min-w-0">
                          <e.icone className="w-[18px] h-[18px] shrink-0" />
                          {e.label}
                        </span>
                        {abertos.has(e.label) ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                      </button>

                      {abertos.has(e.label) && (
                        <div className="mt-1 ml-5 pl-2 pr-1 py-1 border-l border-surface-border space-y-0.5">
                          {e.itens.map((i) => (
                            <div key={i.href + i.label} className="relative group/estrela">
                              <LinkMenu
                                href={i.href}
                                className={cn(
                                  "flex items-center gap-2.5 pl-3 pr-9 py-2 rounded-lg text-sm transition-colors",
                                  itemAtivo(i)
                                    ? "bg-acento-claro text-acento font-semibold"
                                    : "text-ink-muted hover:bg-surface-page hover:text-ink",
                                )}
                                aria-current={itemAtivo(i) ? "page" : undefined}
                              >
                                <i.icone className="w-4 h-4 shrink-0" />
                                <span className="truncate" title={i.label}>{i.label}</span>
                                <ContadorMenu valor={contador(i.href)} />
                              </LinkMenu>
                              {estrela(i)}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                ) : (
                  <div key={e.href} className="relative group/estrela">
                    <SidebarLink href={e.href} icone={e.icone} label={e.label} ativo={itemAtivo(e)} ativoBg={ativoBg} colapsada={colapsada} />
                    {!colapsada && estrela(e)}
                  </div>
                ),
              )}
            </div>
          </div>
        ))}
      </nav>

      {/* Rodapé: configurações (item único) + instalar app + logo */}
      <div className="px-3 pt-2 pb-3 border-t border-surface-linha space-y-2">
        {configDisponivel && (
          <LinkMenu
            href={CONFIG_HREF}
            title={colapsada ? "Configurações" : undefined}
            aria-current={configAtiva ? "page" : undefined}
            data-acao="rodape-configuracoes"
            className={cn(
              "flex items-center rounded-lg text-sm transition-colors w-full",
              colapsada ? "justify-center py-2" : "gap-3 pl-4 pr-3 py-2.5",
              configAtiva
                ? cn(ativoBg, "text-acento font-semibold")
                : "text-ink-muted hover:bg-surface-page hover:text-ink",
            )}
          >
            <Settings className="w-[18px] h-[18px] shrink-0" />
            {!colapsada && <span className="truncate">Configurações</span>}
          </LinkMenu>
        )}
        {/* Área de Empresas: só o dono do Frivo (SUPER_ADMIN). A página e a API também recusam os demais */}
        {veAreaDeEmpresas(usuario) && (
          <LinkMenu
            href="/admin/empresas"
            title={colapsada ? "Empresas (Frivo)" : undefined}
            aria-current={pathname.startsWith("/admin/empresas") ? "page" : undefined}
            data-acao="rodape-empresas"
            className={cn(
              "flex items-center rounded-lg text-sm transition-colors w-full",
              colapsada ? "justify-center py-2" : "gap-3 pl-4 pr-3 py-2.5",
              pathname.startsWith("/admin/empresas") ? cn(ativoBg, "text-acento font-semibold") : "text-ink-muted hover:bg-surface-page hover:text-ink",
            )}
          >
            <Building2 className="w-[18px] h-[18px] shrink-0" />
            {!colapsada && <span className="truncate">Empresas (Frivo)</span>}
          </LinkMenu>
        )}
        {/* Rotinas: a última rodada de cada rotina automática e o que falhou (só o dono do Frivo; a página recusa os demais) */}
        {veAreaDeEmpresas(usuario) && (
          <LinkMenu
            href="/admin/rotinas"
            title={colapsada ? "Rotinas (Frivo)" : undefined}
            aria-current={pathname.startsWith("/admin/rotinas") ? "page" : undefined}
            data-acao="rodape-rotinas"
            className={cn(
              "flex items-center rounded-lg text-sm transition-colors w-full",
              colapsada ? "justify-center py-2" : "gap-3 pl-4 pr-3 py-2.5",
              pathname.startsWith("/admin/rotinas") ? cn(ativoBg, "text-acento font-semibold") : "text-ink-muted hover:bg-surface-page hover:text-ink",
            )}
          >
            <RefreshCw className="w-[18px] h-[18px] shrink-0" />
            {!colapsada && <span className="truncate">Rotinas (Frivo)</span>}
          </LinkMenu>
        )}
        <LinkMenu
          href="/instalar"
          title={colapsada ? "Instalar app" : undefined}
          className={cn(
            "flex items-center rounded-lg text-xs text-ink-muted hover:bg-surface-page hover:text-ink transition-colors",
            colapsada ? "justify-center py-2" : "gap-2.5 px-3 py-2",
          )}
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
          {!colapsada && "Instalar app no celular"}
        </LinkMenu>
        <div className={cn("flex pt-1", colapsada ? "justify-center" : "px-3")}>
          {colapsada ? <FrivoMark size={28} /> : <FrivoLogo size="sm" variant="dark" />}
        </div>
      </div>
    </aside>
    </div>
  );
}

interface SeletorBotaoProps {
  ativo: boolean;
  ativoBg: string;
  onClick: () => void;
  icone: Icone;
  label: string;
  colapsada: boolean;
}

function SeletorBotao({ ativo, ativoBg, onClick, icone: Icone, label, colapsada }: SeletorBotaoProps) {
  return (
    <button
      onClick={onClick}
      title={colapsada ? label : undefined}
      aria-pressed={ativo} data-seletor-modulo=""
      className={cn(
        "flex items-center justify-center rounded-md text-xs font-medium transition-colors",
        colapsada ? "py-2" : "gap-1.5 py-2 px-2",
        ativo
          ? "bg-white text-acento font-semibold shadow-card border border-surface-border"
          : "text-ink-muted hover:text-ink border border-transparent",
      )}
    >
      <Icone className={cn(colapsada ? "w-[18px] h-[18px]" : "w-4 h-4 shrink-0")} />
      {!colapsada && <span className="truncate" title={label}>{label}</span>}
    </button>
  );
}


/** A estrela do item: marca ou tira dos Favoritos. Aparece ao passar o mouse ou com o Tab; no celular e na marcada, sempre */
function EstrelaMenu({ id, nome, favorito, alternar }: { id: string; nome: string; favorito: boolean; alternar: (id: string) => void }) {
  const texto = favorito ? `Tirar ${nome} dos favoritos` : `Marcar ${nome} como favorito`;
  return (
    <button type="button" onClick={() => alternar(id)} aria-pressed={favorito} aria-label={texto} title={favorito ? "Tirar dos favoritos" : "Marcar como favorito"} data-favoritar-menu={id}
      className={cn("absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-ink-subtle hover:text-ink transition-opacity focus-visible:opacity-100",
        !favorito && "lg:opacity-0 lg:group-hover/estrela:opacity-100")}>
      <Star className={cn("w-3.5 h-3.5", favorito && "fill-atencao text-atencao")} aria-hidden />
    </button>
  );
}

/** A34: o número ao lado do item (ex.: as ocorrências abertas); 0 não aparece */
function ContadorMenu({ valor }: { valor: number }) {
  if (!valor) return null;
  return (
    <span className="ml-auto min-w-[1.25rem] px-1.5 py-0.5 rounded-full bg-atencao/15 text-atencao text-[11px] font-semibold text-center tabular-nums" data-contador-menu={valor}>
      {valor > 99 ? "99+" : valor}
    </span>
  );
}

interface SidebarLinkProps {
  href: string;
  icone: Icone;
  label: string;
  ativo: boolean;
  ativoBg: string;
  colapsada: boolean;
}

function SidebarLink({ href, icone: Icone, label, ativo, ativoBg, colapsada }: SidebarLinkProps) {
  return (
    <LinkMenu
      href={href}
      title={colapsada ? label : undefined}
      className={cn(
        "relative flex items-center rounded-lg text-sm transition-all",
        colapsada ? "justify-center py-2.5" : "gap-3 pl-4 pr-10 py-2.5",
        ativo
          ? cn(ativoBg, "text-acento font-semibold")
          : "text-ink-muted hover:bg-surface-page hover:text-ink",
      )}
      aria-current={ativo ? "page" : undefined}
    >
      <Icone className="w-[18px] h-[18px] shrink-0" />
      {!colapsada && <span className="truncate" title={label}>{label}</span>}
    </LinkMenu>
  );
}
