"use client";

import { useNomesDaTrilha } from "@/components/layout/nome-na-trilha";
import { cn } from "@/lib/utils";
import { sair } from "@/lib/sair";
import { IconeConversas } from "@/components/chat/icone-conversas";
import { FrivoIA } from "@/components/ia/frivo-ia";
import { Bell, ShieldX, ChevronRight, LogOut, AlertTriangle, Clock, ShoppingCart, Headset, ClipboardCheck, FileWarning, Wrench, Menu, Barcode, MessageSquareReply, PackageCheck, FileCheck2, FileX2, Hourglass, CalendarX2, TrendingUp, PackageOpen, PackageMinus, Globe, BadgeCheck, MessageSquareWarning, StarOff, UserPlus, FileSignature } from "lucide-react";
import Link from "next/link";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { hrefChecklistsComAlertas, hrefDocumentosVencendo, hrefLeadsSite, umOuLista } from "@/lib/alertas/destinos-sino";
import { usePathname } from "next/navigation";
import { Children, isValidElement, useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "next-auth";
import { pode } from "@/lib/permissoes";
import { permissaoDeModuloDesligado } from "@/lib/modulos/catalogo";
import { useModulos } from "@/components/providers/modulos-provider";
import { ROTA_INICIO } from "@/lib/inicio/rota";
import { EVENTO_NAO_LIDAS, EVENTO_SINO, SINO_A_VISTA_MS, horaDeRelerSino, rotuloDoSino } from "@/lib/ui/sino";
import { useLerAoAbrir } from "@/components/notificacoes/use-ler-ao-abrir";
import type { ContagemSino } from "@/lib/alertas/sino-server";
import { avisoDoItem, escopoDoItem, itemPendencia, type DadosPendencias, type IdPendencia } from "@/lib/alertas/pendencias";
import { assinaturaDoAviso, type AvisoDoNumero } from "@/lib/alertas/lidos";
import { NO_FIM_DA_ABA, contaNoTotal, textoDoTotal } from "@/lib/alertas/resumo";
import { soInforma, type IdDispensavel } from "@/lib/alertas/dispensados";
import { hrefSolicitacoesPendentes, textoUrgentes } from "@/lib/solicitacoes";
import { AVISO_PEDIDO_PARADO, urlDoAvisoOs } from "@/lib/listas/avisos-os";
import { escopoDoSino } from "@/lib/alertas/sino";
import { COR_TOM, ICONE_PENDENCIA } from "@/components/alertas/icones-pendencia";
import type { GrupoSituacao } from "@/lib/nfse/central";
import { temPaginaNoPainel } from "@/lib/navegacao/paginas-painel";
import { gruposDaBusca } from "@/lib/busca/global";
import { PainelNotificacoes } from "@/components/notificacoes/painel-notificacoes";
import { BuscaGlobal } from "@/components/layout/busca-global";
import { NovoDoTopo } from "@/components/dashboard/novo-registro";
import { MenuPessoa } from "@/components/layout/menu-pessoa";
import { hrefBoletosPagosHoje } from "@/lib/financeiro/boleto-problema";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

/**
 * A resposta de /api/alertas: a contagem do sino (lib/alertas/sino-server), sem as contas do dia (só o painel).
 * `total` é o número do sino, o mesmo da aba e da tela Pendências (lib/alertas/resumo); `totalGeral`, todos; `lidos`, os avisos lidos hoje (lib/alertas/lidos).
 */
type Alertas = Omit<ContagemSino, "foraDoNumero"> & { foraDoNumero?: DadosPendencias["foraDoNumero"]; dispensados?: IdDispensavel[]; totalGeral?: number; lidos?: AvisoDoNumero[]; /** Notificações por ler (lib/notificacoes) */ notificacoes?: number };

interface HeaderProps {
  session: Session;
  avatarUrl?: string | null;
  /** O ícone do Frivo IA (lib/ia/ferramentas › iaNoTopo): configurada e com algo que o perfil pode perguntar */
  frivoIA?: boolean;
  /** A empresa vê "Plano e faturamento" (lib/assinatura/servidor › assinaturaDaEmpresaAparece) */
  planoAparece?: boolean;
}

const ROTULOS_ROTA: Record<string, string> = {
  dashboard: "Início",
  localizacoes: "Localizações",
  "atividades-do-dia": "Atividades do dia",
  solicitacoes: "Solicitações",
  recentes: "Acessados recentemente",
  viagens: "Histórico de viagens",
  admin: "Administração",
  guarda: "Prazos de guarda",
  projetos: "Obras",
  clientes: "Clientes e fornecedores",
  equipamentos: "Equipamentos",
  pmoc: "PMOC",
  ocorrencias: "Pendências técnicas",
  ordens: "Ordens de serviço",
  contratos: "Contratos",
  "faturamento-contratos": "Faturamento de contratos",
  tecnicos: "Técnicos",
  colaboradores: "Colaboradores",
  admissoes: "Admissões",
  "documentacao-equipe": "Documentação da equipe",
  "documentos-em-lote": "Documentos em lote",
  equipes: "Equipes",
  "app-colaborador": "App do colaborador",
  metricas: "Métricas do app",
  desempenho: "Desempenho",
  revisao: "A revisar",
  premiacoes: "Premiação",
  configuracao: "Configuração",
  fechamento: "Fechamento",
  veiculos: "Veículos",
  checklist: "Checklist",
  cargos: "Cargos",
  "checklists-veiculo": "Checklists de veículo",
  "contas-bancarias": "Contas bancárias",
  "contas-financeiras": "Contas financeiras",
  historico: "Histórico",
  compartilhar: "Arquivo recebido",
  importacoes: "Importações",
  faturas: "Faturas",
  perfil: "Meu Perfil",
  configuracoes: "Configurações",
  formularios: "Formulários",
  produtos: "Produtos",
  servicos: "Serviços",
  "tipos-equipamento": "Tipos de equipamento",
  "tabelas-preco": "Tabelas de preços",
  "tipos-os": "Tipos de OS",
  estoque: "Estoque",
  notas: "Notas de compras",
  separacao: "A separar",
  devolucao: "A devolver",
  // Frente E: os relatórios de compras e do estoque
  "compras-categorias": "Compras por categoria e por mês",
  "giro-abc": "Giro de estoque e curva ABC",
  movimentacoes: "Movimentações de estoque",
  // A17: Operações › Conferir materiais
  "conferir-materiais": "Conferir materiais",
  "ja-feita": "Serviço já feito",
  "impressao-os": "Impressão da OS",
  financeiro: "Financeiro",
  "custo-pessoal": "Custo de pessoal",
  fiscal: "Dados fiscais",
  colaborador: "Colaborador",
  encargos: "Encargos",
  lancar: "Lançar no financeiro",
  "configurar-lancamento": "Folha no financeiro",
  importar: "Importar",
  operacionais: "Operacionais",
  financeiras: "Financeiras",
  conta: "Conta",
  novo: "Novo",
  nova: "Nova",
  editar: "Editar",
  // UX-8 (G5): fim do segmento cru ("Medicoes", "Contas-pagar", "Fluxo-caixa") no breadcrumb
  medicoes: "Faturas",
  "contas-pagar": "Contas a pagar",
  "folha-do-mes": "Folha do mês",
  "despesas-campo": "Despesas de campo",
  "contas-receber": "Contas a receber",
  "fluxo-caixa": "Fluxo de caixa",
  extrato: "Extrato",
  "notas-fiscais": "Notas fiscais",
  "notas-recebidas": "Notas de compras",
  competencia: "Visão de competência",
  fornecedores: "Fornecedores",
  "centros-custo": "Centros de custo",
  categorias: "Categorias financeiras",
  compras: "Compras",
  pedidos: "Pedidos",
  orcamentos: "Orçamentos",
  calendario: "Agenda",
  "linha-do-tempo": "Linha do tempo",
  "frivo-ia": "Frivo IA",
  pedido: "Pedido",
  "memoria-da-empresa": "Memória da empresa",
  atividades: "Atividades",
  prazos: "Prazos",
  etapas: "Etapas com prazo",
  templates: "Modelos",
  termos: "Termos",
  "termos-referencia": "Termos de referência",
  "modelos-prazo": "Etapas com prazo",
  perfis: "Perfis de acesso",
  "perfis-acesso": "Perfis de acesso",
  usuarios: "Usuários",
  integracoes: "Integrações",
  inter: "Integração bancária",
  "leads-site": "Leads do site",
  "documentos-empresa": "Documentos da empresa",
  licitacoes: "Licitações",
  qrcodes: "QR Codes", qrcode: "QR Code",
  arts: "ARTs",
  conferir: "Conferir cadastro",
  cumprimento: "Cumprimento de prazos",
  "qr-code": "QR Code",
  relatorio: "Relatório",
  relatorios: "Relatórios",
  baixas: "Análise de pagamentos e recebimentos",
  "vendas-clientes": "Vendas por cliente",
  "vendas-vendedores": "Vendas por vendedor",
  "vendas-relacao": "Relação de vendas",
  "vendas-itens": "Serviços e produtos vendidos",
  dre: "DRE Gerencial",
  "dre-centro-custo": "DRE por centro de custo",
  "visao-de-caixa": "Visão de caixa",
  "impostos-notas": "Impostos por nota fiscal",
  inadimplentes: "Inadimplentes",
  "relacao-contas": "Relação de contas a receber/pagar",
  "posicao-contas": "Posição de contas por cliente/fornecedor",
  "situacao-contratos": "Situação dos contratos",
  "situacao-orcamentos": "Situação dos orçamentos",
  retencoes: "Retenções na fonte",
  margem: "Margem de lucro",
  "analise-centros": "Análise por centros de custo",
  "categorias-mensal": "Gráfico de receitas e despesas por categoria",
  imprimir: "Imprimir",
  executar: "Executar",
  foto: "Foto",
  instalar: "Instalar",
  montador: "Montador",
  email: "E-mail",
  "formularios-por-tipo": "Formulários por tipo",
  portal: "Portal",
  "sem-permissao": "Sem permissão para esta ação. Fale com o administrador.",
  pendencias: "Pendências",
  notificacoes: "Notificações",
  // Auditoria CA (22/12): as pastas que ainda viravam texto cru da URL (o teste auditoria-ca-trilha passa por todas)
  "nfe-produto": "NF-e de produto",
  "dados-fiscais": "Dados fiscais",
  numeracao: "Numeração",
  orcamento: "Orçamento",
  admissao: "Admissão",
  anotacoes: "Anotações",
  "categorias-produto": "Categorias de produto",
  "unidades-medida": "Unidades de medida",
  "locais-estoque": "Locais de estoque",
  contagens: "Inventários",
  marcas: "Marcas",
  classificacoes: "Classificações",
  "horario-comercial": "Horário comercial",
  "feriados": "Feriados",
  "kits-material": "Kits de produtos",
  "modelos-documento": "Modelos de documento",
  "motivos-pausa": "Motivos de pausa",
  whatsapp: "WhatsApp",
};

/** A tela com nome próprio onde o pedaço do endereço diz outra coisa: o caminho termina com o título dela */
const ROTULOS_TELA: Record<string, string> = {
  "/estoque": "Situação de estoque",
  "/estoque/movimentacoes": "Movimentações manuais",
};

/** Segmento da URL que é o id de um registro (cuid ou hex), não uma palavra da rota */
export const ehIdDeRegistro = (seg: string) => /^[0-9a-f]{8,}/i.test(seg) || /^c[a-z0-9]{20,}$/.test(seg);

/**
 * A trilha do topo. Um id na URL vira o NOME do registro quando a página o informou (NomeNaTrilha:
 * cliente, OS com número, orçamento com número); sem nome, "Detalhes", como antes.
 * `temPagina`: segmento sem página no painel (ex.: "/compras", "/veiculos/<id>") vira texto, sem link para 404.
 */
export function gerarBreadcrumb(pathname: string, nomes: ReadonlyMap<string, string> = new Map()) {
  const segs = pathname.split("/").filter(Boolean);
  const itens: { label: string; href: string; temPagina: boolean }[] = [];
  let acc = "";
  for (const seg of segs) {
    acc += "/" + seg;
    const label =
      // Uma página com vários relatórios (recebimentos e pagamentos, as compras, o estoque, os montados): o nome do que está aberto vem dela
      (RELATORIOS_NA_PAGINA.has(seg) ? nomes.get(seg) : undefined) ??
      ROTULOS_ROTA[seg] ??
      // Endereço com número que não é tela do painel (um código que não existe): nunca o código como nome
      (ehIdDeRegistro(seg) || (/\d/.test(seg) && !temPaginaNoPainel(acc, ehIdDeRegistro)) ? nomes.get(seg) ?? "Detalhes" : seg.charAt(0).toUpperCase() + seg.slice(1));
    itens.push({ label, href: acc, temPagina: temPaginaNoPainel(acc, ehIdDeRegistro) });
  }
  // Os modelos de checklist da frota moram em /configuracoes, mas são da Frota (o portão pede Veículos, não
  // Configurações): a trilha começa em Veículos, como o Voltar da página, e não leva a Configurações
  if (segs[0] === "configuracoes" && segs[1] === "checklists-veiculo") itens[0] = { label: ROTULOS_ROTA.veiculos, href: "/veiculos", temPagina: true };
  if (itens.length && ROTULOS_TELA[acc]) itens[itens.length - 1].label = ROTULOS_TELA[acc];
  return itens;
}

/** As páginas de relatório que abrem mais de um relatório pelo endereço */
const RELATORIOS_NA_PAGINA: ReadonlySet<string> = new Set(["baixas", "compras-categorias", "giro-abc", "consulta"]);

export function Header({ session, avatarUrl, frivoIA = false, planoAparece = false }: HeaderProps) {
  const usuario = session.user;
  // Atalhos do sino seguem o RBAC: cada item só aparece para quem pode abrir o destino (T1) — e com o
  // módulo dele ligado (Loja de Módulos: "Boletos pagos hoje" não aparece com o Financeiro desligado)
  const { desligados } = useModulos();
  const podeVer = (modulo: string, acao?: string) => pode(usuario.permissoes, modulo, (acao as never) ?? "visualizar", usuario.role)
    && !permissaoDeModuloDesligado(new Set(desligados), modulo, acao ?? "visualizar");
  // auditoria 05/12, N6: a medição da nota exige Financeiro › Medições; quem só tem Fiscal vai às Notas fiscais,
  // já no grupo do aviso (a central também dá o resultado por visto)
  const hrefNfse = (medicaoId: string | null | undefined, situacao: GrupoSituacao) =>
    podeVer("financeiro", "medicoes") ? hrefMedicao(medicaoId) : hrefNotasFiscais(situacao);
  const pathname = usePathname();
  const nomesTrilha = useNomesDaTrilha();
  // o Map é o mesmo objeto: o tamanho entra na dependência para redesenhar quando um nome chega
  const breadcrumb = useMemo(() => gerarBreadcrumb(pathname, nomesTrilha), [pathname, nomesTrilha, nomesTrilha.size]); // eslint-disable-line react-hooks/exhaustive-deps

  const [alertas, setAlertas] = useState<Alertas | null>(null);
  const [sinoFalhou, setSinoFalhou] = useState(false);
  const [sinoAberto, setSinoAberto] = useState(false);
  const sinoRef = useRef<HTMLDivElement>(null);
  // Os itens que também estão no painel de pendências: rótulo, ícone e destino do catálogo (lib/alertas/pendencias).
  // O servidor já zera o que a pessoa não pode ver; a tela confere de novo pela mesma regra (escopoDoSino).
  // Item com 0 não aparece (o AlertaItem também não desenha o zero).
  const escopo = useMemo(() => escopoDoSino({ permissoes: usuario.permissoes, role: usuario.role, restrito: false, somenteLeitura: usuario.somenteLeitura === true }), [usuario.permissoes, usuario.role, usuario.somenteLeitura]);
  const doPainel = (id: IdPendencia) => {
    if (!alertas || !escopo[escopoDoItem(id)] || alertas.dispensados?.includes(id)) return null;
    const i = itemPendencia(id, alertas);
    if (i.valor <= 0) return null;
    return <AlertaItem key={id} href={i.href} icone={ICONE_PENDENCIA[i.icone]} cor={COR_TOM[i.tom]} label={i.rotulo} valor={i.valor} detalhe={i.detalhe} {...toque(avisoDoItem(id))} />;
  };
  // O TOQUE num aviso: fecha o sino, marca o aviso como lido (o número cai na hora) e vai para o destino.
  // A marca é gravada no servidor (/api/alertas/lidos, com keepalive: a navegação não a corta).
  const lidos = new Set(alertas?.lidos ?? []);
  // A marca em curso: o sino só relê depois dela gravada. Sem isso, a tela de destino pedia a contagem (EVENTO_SINO)
  // antes de a marca chegar ao banco, e o número voltava como se o toque não tivesse marcado nada
  const marcando = useRef<Promise<unknown>>(Promise.resolve());
  const toque = (campo: AvisoDoNumero | null) => ({
    lido: !!campo && lidos.has(campo),
    // O que só informa (nota emitida, boleto pago) vai para o fim da aba, fora do total
    informa: !!campo && soInforma(campo),
    onClick: () => {
      setSinoAberto(false);
      if (!campo || !alertas || lidos.has(campo)) return;
      const valor = Number(alertas[campo]) || 0;
      if (valor <= 0) return;
      const assinatura = assinaturaDoAviso(alertas, campo);
      setAlertas((a) => (a ? { ...a, total: contaNoTotal(campo) ? Math.max(0, a.total - valor) : a.total, lidos: [...(a.lidos ?? []), campo] } : a));
      const anterior = marcando.current;
      marcando.current = anterior.then(() => fetch("/api/alertas/lidos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ campo, assinatura }), keepalive: true })).catch(() => {});
    },
  });

  // Carrega os alertas uma vez ao montar e relê de minuto em minuto (escondida, a cada 5) e ao voltar para a aba.
  // Antes isso rodava a cada troca de rota ([pathname]), o que disparava ~16
  // queries + 2 updateMany no /api/alertas em toda navegação de menu.
  useEffect(() => {
    let ativo = true, lidoEm = Date.now();
    const carregar = () => {
      lidoEm = Date.now();
      return marcando.current.then(() => fetch("/api/alertas"))
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d) => { if (ativo) { setAlertas(d); setSinoFalhou(false); window.dispatchEvent(new CustomEvent(EVENTO_NAO_LIDAS, { detail: Number(d?.notificacoes) || 0 })); } })
        .catch(() => { if (ativo) setSinoFalhou(true); });
    };
    const conferir = (voltou = false) => { if (horaDeRelerSino(Date.now() - lidoEm, document.visibilityState === "visible", voltou)) void carregar(); };
    const aoVoltar = () => { if (document.visibilityState === "visible") conferir(true); };
    void carregar();
    const intervalo = setInterval(() => conferir(), SINO_A_VISTA_MS);
    document.addEventListener("visibilitychange", aoVoltar);
    window.addEventListener("online", aoVoltar);
    // Uma tela acabou de dar um aviso por visto (ex.: abriu a OS que o cliente confirmou): o sino relê já
    window.addEventListener(EVENTO_SINO, carregar);
    return () => {
      ativo = false;
      clearInterval(intervalo);
      document.removeEventListener("visibilitychange", aoVoltar);
      window.removeEventListener("online", aoVoltar);
      window.removeEventListener(EVENTO_SINO, carregar);
    };
  }, []);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (sinoRef.current && !sinoRef.current.contains(e.target as Node)) setSinoAberto(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  // Esc fecha o sino, e o foco volta para o botão dele
  useEffect(() => {
    if (!sinoAberto) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      setSinoAberto(false);
      sinoRef.current?.querySelector("button")?.focus();
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [sinoAberto]);

  const total = alertas?.total ?? 0;
  // O número do sino é o total das pendências (lib/alertas/resumo); a notificação por ler acende o ponto
  const naoLidas = alertas?.notificacoes ?? 0;
  useLerAoAbrir(pathname, naoLidas);
  // A lista do sino, na ordem de sempre: só os itens com algo a fazer (o lido fica, apagado, enquanto estiver de pé).
  // Sem nenhum, "Nada pendente". Children.toArray tira os nulos (e os false) e o filtro tira os itens com 0.
  // Com urgente, as solicitações abrem a lista: no celular, a linha de sempre fica fora da primeira tela
  const chamadosUrgentes = alertas?.chamadosUrgentes ?? 0;
  const solicitacoes = podeVer("ordens") && <AlertaItem href={hrefSolicitacoesPendentes(alertas?.chamadosPortal ?? 0, alertas?.chamadoPortalId)} icone={Headset} cor={chamadosUrgentes ? "text-atrasado" : "text-acento"} label="Solicitações de clientes" valor={alertas?.chamadosPortal ?? 0} detalhe={textoUrgentes(chamadosUrgentes)} {...toque("chamadosPortal")} />;
  const itensDoSino = Children.toArray((
    <>
      {chamadosUrgentes > 0 && solicitacoes}
      {podeVer("orcamentos") && (alertas?.leadsSite ?? 0) > 0 && <AlertaItem href={hrefLeadsSite(alertas?.leadsSite, alertas?.leadSiteId)} icone={Globe} cor="text-primary-600" label="Novos leads do site" valor={alertas?.leadsSite ?? 0} {...toque("leadsSite")} />}
      {podeVer("orcamentos") && <AlertaItem href={umOuLista(alertas?.orcamentosRespondidos, alertas?.orcamentoRespondidoId, (id) => `/orcamentos/${id}`, "/orcamentos?resposta=nova&periodo=todos")} icone={MessageSquareReply} cor="text-acento" label="Respostas de orçamentos" valor={alertas?.orcamentosRespondidos ?? 0} {...toque("orcamentosRespondidos")} />}
      {doPainel("descontosAAprovar")}
      {doPainel("orcamentosVencendo")}
      {doPainel("orcamentosAFazerVencidos")}
      {doPainel("orcamentosAFazer")}
      {doPainel("licitacaoDatasAtrasadas")}
      {doPainel("licitacaoDatasProximas")}
      {/* Aceite do cliente: confirmou pelo link (ou assinou com o técnico) e ninguém abriu a OS ainda; a ressalva primeiro */}
      {podeVer("ordens") && (alertas?.avaliacoesBaixas ?? 0) > 0 && <AlertaItem href={umOuLista(alertas?.avaliacoesBaixas, alertas?.avaliacaoBaixaOsId, (id) => `/ordens/${id}`, urlDoAvisoOs("nota-baixa"))} icone={StarOff} cor="text-atrasado" label="Avaliações baixas do cliente" valor={alertas?.avaliacoesBaixas ?? 0} {...toque("avaliacoesBaixas")} />}
      {podeVer("ordens") && (alertas?.aceitesRessalva ?? 0) > 0 && <AlertaItem href={umOuLista(alertas?.aceitesRessalva, alertas?.aceiteRessalvaOsId, (id) => `/ordens/${id}`, urlDoAvisoOs("ressalva"))} icone={MessageSquareWarning} cor="text-atencao" label="Ressalvas de clientes" valor={alertas?.aceitesRessalva ?? 0} {...toque("aceitesRessalva")} />}
      {podeVer("ordens") && (alertas?.aceitesConfirmados ?? 0) > 0 && <AlertaItem href={umOuLista(alertas?.aceitesConfirmados, alertas?.aceiteConfirmadoOsId, (id) => `/ordens/${id}`, urlDoAvisoOs("confirmado"))} icone={BadgeCheck} cor="text-ok" label="Serviços confirmados pelo cliente" valor={alertas?.aceitesConfirmados ?? 0} {...toque("aceitesConfirmados")} />}
      {podeVer("admissao", "gerenciar") && (alertas?.admissoesAssinadas ?? 0) > 0 && <AlertaItem href="/admissoes?situacao=ASSINADO" icone={UserPlus} cor="text-ok" label="Admissões assinadas" valor={alertas?.admissoesAssinadas ?? 0} {...toque("admissoesAssinadas")} />}
      {podeVer("admissao", "gerenciar") && (alertas?.fimExperiencia ?? 0) > 0 && <AlertaItem href="/admissoes#experiencia" icone={Clock} cor="text-atencao" label="Experiência terminando" valor={alertas?.fimExperiencia ?? 0} {...toque("fimExperiencia")} />}
      {/* NFS-e: só aparece quando há o que ver (resultado não visto ou nota parada) */}
      {podeVer("financeiro", "fiscal") && (alertas?.nfseRejeitadas ?? 0) > 0 && <AlertaItem href={hrefNfse(alertas?.nfseRejeitadaMedicaoId, "falha")} icone={FileX2} cor="text-atrasado" label="NFS-e com falha" valor={alertas?.nfseRejeitadas ?? 0} {...toque("nfseRejeitadas")} />}
      {podeVer("financeiro", "fiscal") && (alertas?.nfseAguardando ?? 0) > 0 && <AlertaItem href={hrefNfse(alertas?.nfseAguardandoMedicaoId, "transmissao")} icone={Hourglass} cor="text-atencao" label="NFS-e em transmissão" valor={alertas?.nfseAguardando ?? 0} {...toque("nfseAguardando")} />}
      {podeVer("financeiro", "fiscal") && (alertas?.nfseAutorizadas ?? 0) > 0 && <AlertaItem href={hrefNfse(alertas?.nfseAutorizadaMedicaoId, "emitidas")} icone={FileCheck2} cor="text-ok" label="NFS-e emitidas" valor={alertas?.nfseAutorizadas ?? 0} {...toque("nfseAutorizadas")} />}
      {/* Partes 5c e 5b: a fila de quem confere e a de quem fatura, com o valor (fora do número vermelho) */}
      {doPainel("conferenciaMateriais")}
      {doPainel("osAFaturar")}
      {/* Faturar o mês PR4: o que a geração automática fez (ou a falha dela), fora do número vermelho */}
      {doPainel("faturasAuto")}
      {doPainel("contasPagarVencidas")}
      {doPainel("contasReceberVencidas")}
      {doPainel("despesasDuplicadas")}
      {doPainel("receitasSemNfse")}
      {/* Rotinas: rotina automática com falha, com o que fazer (o administrador) */}
      {doPainel("rotinasComFalha")}
      {podeVer("financeiro", "medicoes") && (alertas?.faturasAprovadas ?? 0) > 0 && <AlertaItem href={umOuLista(alertas?.faturasAprovadas, alertas?.faturaAprovadaId, (id) => `/financeiro/faturas/${id}`, "/financeiro/contas-receber?fatura=1")} icone={FileCheck2} cor="text-ok" label="Faturas aprovadas pelo cliente" valor={alertas?.faturasAprovadas ?? 0} {...toque("faturasAprovadas")} />}
      {doPainel("exportacoesCompletas")}
      {podeVer("financeiro", "medicoes") && (alertas?.faturamentoContratos ?? 0) > 0 && <AlertaItem href="/financeiro/faturamento-contratos?atencao=1" icone={CalendarX2} cor="text-atrasado" label="Faturamento de contrato parado" valor={alertas?.faturamentoContratos ?? 0} {...toque("faturamentoContratos")} />}
      {podeVer("contratos", "editar") && (alertas?.reajustesContrato ?? 0) > 0 && <AlertaItem href="/contratos/reajustes" icone={TrendingUp} cor="text-atencao" label="Reajustes a aplicar" valor={alertas?.reajustesContrato ?? 0} {...toque("reajustesContrato")} />}
      {podeVer("pmoc") && (alertas?.pmocsExpirados ?? 0) > 0 && <AlertaItem href="/pmoc?status=EXPIRADO" icone={ShieldX} cor="text-atrasado" label="PMOC expirados" valor={alertas?.pmocsExpirados ?? 0} {...toque("pmocsExpirados")} />}
      {doPainel("pmocsVencendo")}
      {doPainel("ocorrenciasNovas")}
      {doPainel("ocorrenciasComigo")}
      {doPainel("laudosVencidos")}
      {doPainel("laudosVencendo")}
      {podeVer("estoque", "separar") && (alertas?.separacoesPendentes ?? 0) > 0 && <AlertaItem href="/estoque/separacao" icone={PackageOpen} cor="text-acento" label="OS com material a separar" valor={alertas?.separacoesPendentes ?? 0} {...toque("separacoesPendentes")} />}
      {podeVer("estoque", "separar") && (alertas?.devolucoesPendentes ?? 0) > 0 && <AlertaItem href="/estoque/devolucao" icone={PackageMinus} cor="text-atencao" label="OS com material a devolver" valor={alertas?.devolucoesPendentes ?? 0} {...toque("devolucoesPendentes")} />}
      {doPainel("despesasCampo")}
      {/* Pedido do cliente: OS esperando o pedido há mais que o prazo da empresa (Configurações › Orçamentos e propostas) */}
      {podeVer("ordens") && (alertas?.pedidosAtrasados ?? 0) > 0 && <AlertaItem
        href={umOuLista(alertas?.pedidosAtrasados, alertas?.pedidoAtrasadoOsId, (id) => `/ordens/${id}`, `${urlDoAvisoOs(AVISO_PEDIDO_PARADO)}&sort=criadoEm&dir=asc`)}
        icone={FileSignature} cor="text-atencao" label={`Pedido do cliente há mais de ${alertas?.diasAlertaPedido ?? 7} dias`} valor={alertas?.pedidosAtrasados ?? 0} {...toque("pedidosAtrasados")} />}
      {/* PC-2: o comprador anexou o pedido de compra no portal; o escritório confere (confirmar libera o faturamento) */}
      {doPainel("pedidosConferir")}
      {doPainel("materiaisConferir")}
      {doPainel("comentariosCampo")}
      {doPainel("atividadesEsquecidas")}
      {doPainel("impedimentosAbertos")}
      {doPainel("visitasNaoConcluidas")}
      {doPainel("visitasEquipeInativa")}
      {doPainel("estoqueNegativoCampo")}
      {(alertas?.nfPedidos ?? 0) > 0 && <AlertaItem href={umOuLista(alertas?.nfPedidos, alertas?.nfPedidoId, (id) => `/compras/pedidos/${id}`, "/compras/pedidos?periodo=todos")} icone={PackageCheck} cor="text-ok" label="NF chegou nos seus pedidos" valor={alertas?.nfPedidos ?? 0} {...toque("nfPedidos")} />}
      {podeVer("ordens") && <AlertaItem href="/ordens/etapas?status=ATRASADO" icone={AlertTriangle} cor="text-atrasado" label="Etapas com prazo vencidas" valor={alertas?.prazosVencidos ?? 0} {...toque("prazosVencidos")} />}
      {podeVer("ordens") && <AlertaItem href="/ordens/etapas?status=VENCE_HOJE" icone={Clock} cor="text-atencao" label="Etapas vencendo hoje" valor={alertas?.etapasVencendoHoje ?? 0} {...toque("etapasVencendoHoje")} />}
      {podeVer("compras") && <AlertaItem href="/compras/pedidos?abertos=1" icone={ShoppingCart} cor="text-atencao" label="Compras pendentes" valor={alertas?.pedidosPendentes ?? 0} {...toque("pedidosPendentes")} />}
      {doPainel("whatsappSemResposta")}
      {doPainel("whatsappSemOs")}
      {!chamadosUrgentes && solicitacoes}
      {doPainel("osSemTecnico")}
      {doPainel("osAtrasadas")}
      {/* Prazo de ATENDIMENTO do contrato (comparecer / resolver) — não é o prazo de execução da OS. Só aparece quando há o que ver */}
      {podeVer("ordens") && (alertas?.atendimentoEstourado ?? 0) > 0 && <AlertaItem href="/ordens?atendimento=estourado&periodo=todos" icone={Headset} cor="text-atrasado" label="Prazo de atendimento vencido" valor={alertas?.atendimentoEstourado ?? 0} {...toque("atendimentoEstourado")} />}
      {podeVer("ordens") && (alertas?.atendimentoVencendo ?? 0) > 0 && <AlertaItem href="/ordens?atendimento=vencendo&periodo=todos" icone={Headset} cor="text-atencao" label="Prazo de atendimento vencendo" valor={alertas?.atendimentoVencendo ?? 0} {...toque("atendimentoVencendo")} />}
      {podeVer("veiculos") && <AlertaItem href="/veiculos?aviso=sem_checklist" icone={ClipboardCheck} cor="text-acento" label="Checklists pendentes" valor={alertas?.checklistPendente ?? 0} {...toque("checklistPendente")} />}
      {podeVer("veiculos") && <AlertaItem href={hrefChecklistsComAlertas(alertas?.checklistsComAlertas, alertas?.checklistAlertaVeiculoId)} icone={AlertTriangle} cor="text-atencao" label="Veículos com avaria" valor={alertas?.checklistsComAlertas ?? 0} {...toque("checklistsComAlertas")} />}
      {podeVer("veiculos") && (alertas?.checklistNaoVaiUsar ?? 0) > 0 && <AlertaItem href="/veiculos/checklist?aba=diario" icone={ClipboardCheck} cor="text-atencao" label="Não vão usar o veículo hoje" valor={alertas?.checklistNaoVaiUsar ?? 0} {...toque("checklistNaoVaiUsar")} />}
      {podeVer("veiculos") && <AlertaItem href={hrefDocumentosVencendo(alertas?.documentosVencendo, alertas?.documentoVencendoVeiculoId)} icone={FileWarning} cor="text-atencao" label="Documentos de veículo vencendo" valor={alertas?.documentosVencendo ?? 0} {...toque("documentosVencendo")} />}
      {doPainel("revisoesVeiculo")}
      {podeVer("veiculos") && <AlertaItem href="/veiculos?status=manutencao" icone={Wrench} cor="text-acento" label="Veículos em manutenção" valor={alertas?.veiculosManutencao ?? 0} {...toque("veiculosManutencao")} />}
      {podeVer("financeiro", "contasReceber") && <AlertaItem href={hrefBoletosPagosHoje()} icone={Barcode} cor="text-ok" label="Boletos pagos hoje" valor={alertas?.boletosPagos ?? 0} {...toque("boletosPagos")} />}
      {podeVer("financeiro", "contasReceber") && (alertas?.boletosAConferir ?? 0) > 0 && <AlertaItem href={umOuLista(alertas?.boletosAConferir, alertas?.boletoAConferirId, (id) => `/financeiro/contas-receber?conta=${id}`, "/financeiro/contas-receber?boleto=problema&periodo=todos")} icone={Barcode} cor="text-atrasado" label="Boletos a conferir no banco" valor={alertas?.boletosAConferir ?? 0} {...toque("boletosAConferir")} />}
      {NO_FIM_DA_ABA.map((id) => doPainel(id))}
    </>
  ).props.children).filter((el): el is React.ReactElement<{ valor: number; informa?: boolean }> => isValidElement<{ valor: number }>(el) && el.props.valor > 0);
  const queSoInformam = itensDoSino.filter((el) => el.props.informa);

  return (
    <header data-cabecalho className="bg-white border-b border-surface-border px-4 sm:px-6 py-3 pt-[calc(0.75rem+var(--area-segura-topo))] flex items-center justify-between gap-4 shrink-0 print:hidden">
      {/* pt com a área segura: no app instalado no iPhone (status bar translúcida + viewport-fit=cover) o cabeçalho
          começa depois do relógio; no computador a área segura é 0 e nada muda */}
      {/* Hamburguer (mobile) */}
      <button
        type="button"
        onClick={() => window.dispatchEvent(new Event("frivo:toggle-menu"))}
        className="lg:hidden -ml-1 p-2 rounded-lg text-ink-muted hover:text-primary-600 hover:bg-surface-alt transition-colors touch-target"
        aria-label="Abrir menu"
      >
        <Menu className="w-5 h-5" />
      </button>

      {/* O caminho, numa linha. O nome da tela sai sempre inteiro: a pesquisa encolhe primeiro (o bloco da direita cede antes)
          e, se ainda faltar espaço, somem a empresa e depois o meio, do começo para o fim. Cada parte que não cabe quebra
          para a linha de baixo, fora da vista; ao chegar nela pelo teclado, ela aparece */}
      <nav
        className="hidden sm:flex flex-row-reverse flex-wrap justify-end content-start gap-x-1.5 gap-y-4 h-6 leading-6 text-sm min-w-0 overflow-hidden"
        aria-label="Caminho" data-trilha onBlur={(e) => { e.currentTarget.scrollTop = 0; }}
      >
        {/* O nome da empresa não quebra em duas linhas (em ~1200 px virava "Clima / Total"). Abaixo de 1100 px ele nunca cabe:
            sai de vez, para a pesquisa não encolher por causa dele */}
        <span className={cn(PARTE_DA_TRILHA, "max-[1099px]:hidden")} style={{ order: breadcrumb.length }}>
          <Link href={ROTA_INICIO} className="text-ink-muted hover:text-primary-600 transition-colors whitespace-nowrap truncate max-w-[14rem] shrink-0" data-trilha-empresa>
            {usuario.empresaNome}
          </Link>
          {breadcrumb.length > 0 && <SetaDaTrilha />}
        </span>
        {breadcrumb.map((item, idx) => {
          const isLast = idx === breadcrumb.length - 1;
          return (
            <span key={item.href} className={PARTE_DA_TRILHA} style={{ order: breadcrumb.length - 1 - idx }}>
              {isLast ? (
                <span className="font-semibold text-ink truncate" title={item.label} data-trilha-tela>{item.label}</span>
              ) : !item.temPagina ? (
                <span className="text-ink-muted truncate" title={item.label} data-trilha-sem-pagina>{item.label}</span>
              ) : (
                <LinkSePode
                  href={item.href}
                  title={item.label}
                  className="text-ink-muted hover:text-primary-600 transition-colors truncate"
                >
                  {item.label}
                </LinkSePode>
              )}
              {!isLast && <SetaDaTrilha />}
            </span>
          );
        })}
      </nav>

      <div className="flex items-center gap-1 sm:gap-3 sm:shrink-[999]">
        {/* Busca do topo (auditoria 05/12, D1): só para quem vê ao menos um dos grupos (permissão e módulo ligado) */}
        {gruposDaBusca(usuario, new Set(desligados)).length > 0 && <BuscaGlobal />}

        {/* O "Novo" em todas as telas, como no Conta Azul */}
        <NovoDoTopo />

        {/* Frivo IA: um ícone discreto, como o assistente no topo do CA; abre o mesmo painel */}
        {frivoIA && <FrivoIA />}

        {/* CHAT-1: Conversas (quem vê OS), com as conversas por ler */}
        {(pode(usuario.permissoes, "ordens", "visualizar", usuario.role) || pode(usuario.permissoes, "conversas", "visualizar", usuario.role)) && <IconeConversas />}

        {/* Notificações */}
        <div className="relative" ref={sinoRef}>
          <button
            onClick={() => setSinoAberto((v) => !v)}
            className="relative p-2 rounded-lg text-ink-muted hover:text-primary-600 hover:bg-surface-alt transition-colors max-lg:min-w-11 max-lg:min-h-11 max-lg:inline-flex max-lg:items-center max-lg:justify-center"
            title="Notificações" aria-label={rotuloDoSino(naoLidas, total)} aria-haspopup="true" aria-expanded={sinoAberto} data-botao-sino
          >
            <Bell className="w-5 h-5" aria-hidden />
            {naoLidas > 0 && <span aria-hidden data-sino-ponto className="absolute bottom-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-acento ring-2 ring-white" />}
            {total > 0 && (
              <span aria-hidden data-sino-numero className={cn("absolute min-w-[18px] h-[18px] px-1 bg-atrasado text-white text-[10px] font-semibold tabular-nums rounded-full ring-2 ring-white flex items-center justify-center", total > 999 ? "-top-1 -right-2" : "-top-0.5 -right-0.5")}>
                {textoDoTotal(total)}
              </span>
            )}
          </button>

          {sinoAberto && (
            <div data-sino-menu className="fixed inset-x-4 top-[calc(4rem+var(--area-segura-topo))] sm:absolute sm:inset-x-auto sm:right-0 sm:top-full mt-2 sm:w-[26rem] max-h-[calc(100dvh-6rem)] max-lg:max-h-[calc(100dvh-9rem-var(--area-segura-topo)-var(--area-segura-baixo))] flex flex-col bg-white border border-surface-border rounded-card shadow-elevated z-30">
              <PainelNotificacoes onFechar={() => setSinoAberto(false)} onNaoLidas={(n) => setAlertas((a) => (a ? { ...a, notificacoes: n } : a))} totalPendencias={total} naoLidasAntes={naoLidas}
                pendencias={!alertas ? (
                  sinoFalhou ? <ErroAoCarregar compacto oque="os alertas" onTentar={() => window.dispatchEvent(new Event(EVENTO_SINO))} />
                    : <p className="px-4 py-6 text-center text-sm text-ink-muted">Carregando...</p>
                ) : itensDoSino.length === 0 ? (
                  <PrimeiraVez compacto frase="Nada pendente." data-sino-nada />
                ) : (
                  <>
                    <div className="divide-y divide-surface-linha">{itensDoSino.filter((el) => !el.props.informa)}</div>
                    {queSoInformam.length > 0 && (
                      <div data-sino-outros className="border-t border-surface-border">
                        <p className="px-4 pt-3 pb-1 text-xs font-medium text-ink-muted">Outros alertas</p>
                        <div className="divide-y divide-surface-linha">{queSoInformam}</div>
                      </div>
                    )}
                  </>
                )} />
            </div>
          )}
        </div>

        <div className="hidden sm:block w-px h-8 bg-surface-border" />

        {/* Avatar / usuário */}
        <div className="flex items-center gap-2.5">
          <MenuPessoa nome={usuario.name} email={usuario.email} avatarUrl={avatarUrl}
            empresaNome={usuario.empresaNome} planoAparece={planoAparece} contador={usuario.somenteLeitura === true} />
          <button
            onClick={() => void sair()}
            className="text-ink-muted hover:text-atrasado hover:bg-atrasado-claro transition-colors p-2 rounded-lg max-lg:min-w-11 max-lg:min-h-11 max-lg:inline-flex max-lg:items-center max-lg:justify-center"
            title="Sair" aria-label="Sair"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}

/** Uma parte do caminho: nunca encolhe por causa das outras; só corta se, sozinha, passar da linha inteira */
const PARTE_DA_TRILHA = "flex items-center gap-1.5 max-w-full shrink-0 whitespace-nowrap";
const SetaDaTrilha = () => <ChevronRight className="w-3.5 h-3.5 text-ink-subtle shrink-0" aria-hidden />;

/** A medição da nota mais recente (onde ficam as notas); sem ela, a lista de medições */
const hrefMedicao = (id: string | null | undefined) => (id ? `/financeiro/medicoes/${id}` : "/financeiro/medicoes");
/** A central de notas fiscais no grupo de situação do aviso, em todo o período (lib/nfse/central › lerFiltros) */
const hrefNotasFiscais = (situacao: GrupoSituacao) => `/financeiro/notas-fiscais?situacao=${situacao}&periodo=todos`;

function AlertaItem({
  href, icone: Icone, cor, label, valor, onClick, lido = false, detalhe = null,
}: {
  href: string;
  icone: React.ComponentType<{ className?: string }>;
  cor: string;
  label: string;
  valor: number;
  onClick: () => void;
  /** Já tocado hoje: fica na lista, apagado, e fora do número do sino (lib/alertas/lidos) */
  lido?: boolean;
  /** Só informa: fica em Outros alertas, fora do total (lib/alertas/dispensados › soInforma) */
  informa?: boolean;
  /** Uma linha a mais sob o rótulo (parte 5b: o valor da fila A faturar) */
  detalhe?: string | null;
}) {
  // Só chega aqui com valor acima de 0 (a lista do sino filtra o zero)
  return (
    <Link href={href} onClick={onClick} data-sino-item={lido ? "lido" : "novo"}
      title={lido ? "Lido hoje. Volta a contar se chegar um novo ou no dia seguinte, se ainda estiver pendente." : undefined}
      className={`flex items-center justify-between gap-3 px-4 py-2.5 max-lg:min-h-11 hover:bg-surface-alt transition-colors ${lido ? "opacity-60" : ""}`}>
      <span className={`flex items-center gap-2.5 text-sm ${lido ? "text-ink-muted" : "text-ink"}`}>
        <Icone className={`w-4 h-4 shrink-0 ${cor}`} />
        {detalhe ? <span className="min-w-0">{label}<span data-sino-detalhe className="block text-xs text-ink-muted tabular-nums">{detalhe}</span></span> : label}
      </span>
      <span className={lido ? "shrink-0 text-sm text-ink-subtle" : "shrink-0 text-sm font-bold text-ink"}>{valor}</span>
    </Link>
  );
}
