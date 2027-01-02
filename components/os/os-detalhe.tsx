"use client";

import { ABAIXO_DO_CABECALHO } from "@/components/os/ficha/ancora";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { vinculosDaOs } from "@/lib/os/ficha/vinculos-field";
import { totalDeAnexos } from "@/lib/os/ficha/anexos-field";
import { OsSeparacao, materiaisDaOs } from "@/components/os/os-separacao";
import { PainelConferir } from "@/components/os/conferir/painel-conferir";
import { conferirEFaturar, faturadaPorInteiro, ROTULO_CONFERIR, ROTULO_CONFERIR_E_FATURAR } from "@/lib/os/painel-conferir";
import { tudoFaturado } from "@/lib/faturamento/fatura";
import { produtosForaDaSeparacao, resumoSeparacao } from "@/lib/estoque/separacao";
import { useModulos } from "@/components/providers/modulos-provider";
import { OsAdicionais } from "@/components/os/os-adicionais";
import { AceiteNaOs, useAceiteOs } from "@/components/os/os-aceite";
import { OsPendenciaOrcamento } from "@/components/os/os-pendencia-orcamento";
import { CabecalhoFicha, FaixaSituacao } from "@/components/os/ficha/cabecalho-ficha";
import { DadosDaOs, DadosDoCliente, RecolhidoFrivo, ResumoDaOs } from "@/components/os/ficha/geral-field";
import { EditarAtividadePagina, TrilhaEditarAtividade } from "@/components/os/ficha/editar-atividade";
import { toast } from "@/components/ui/avisos";
import { useFaixaDeAbas } from "@/components/ui/aba-ativa-visivel";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { diasParaAgendar } from "@/lib/orcamentos/dias-do-cliente";
import type { DestinoAcao } from "@/lib/os/ficha/proxima-acao";
import { AtendimentoOs, visitaComAtendimento } from "@/components/os/ficha/atendimento";
import { FichaOs } from "@/components/os/ficha/ficha-os";
import { ValoresOs } from "@/components/os/ficha/valores-os";
import { PrazosOs } from "@/components/os/ficha/prazos-os";
import { ComentariosAba, useNaoLidasDaOs } from "@/components/os/ficha/comentarios-aba";
import { SecaoOsRecolhida } from "@/components/os/ficha/secoes-os";
import { PainelOs } from "@/components/os/ficha/painel-os";
import { AvisoChegadaOs } from "@/components/os/central/aviso-chegada";
import { ForaDoPlanoOs } from "@/components/pmoc/fora-do-plano-os";
import { DesinstaladosOs } from "@/components/os/desinstalados-os";
import { NomeNaTrilha } from "@/components/layout/nome-na-trilha";
import { PERMISSOES_VER_DESPESAS } from "@/lib/despesas-campo/acesso";
import { atividadeEncerrada } from "@/lib/os/prazos";
import { telaDeCelular, visitaEmCurso } from "@/lib/os/visita-em-curso";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { centralDaOs } from "@/lib/os/central";
import { motivoDaTrava, situacaoDaOs } from "@/lib/edicao-contexto";
import {
  TITULO_ABA, abasComPendencia, faltaNaAba, abasVisiveis, conversaDaAncora, destinoDoLink, destinoPermitido, linkDaAba, numeroDaAba,
  type AbaOs, type ConversaOs, type DestinoDoLink,
} from "@/lib/os/abas";
import { resumoDosPrazos } from "@/lib/os/ficha/secoes";
import { autorDoRegistro } from "@/lib/os/quem-abriu";
import { AlertTriangle, CalendarPlus, RefreshCw } from "lucide-react";
import { horaBR } from "@/lib/fuso";
import { useOsViva } from "@/components/os/ficha/usar-os-viva";
import { cn } from "@/lib/utils";
import { useSalvarUmaVez } from "@/components/ui/use-salvar-uma-vez";

/**
 * As abas fora da Geral (e o "Previsto e executado", recolhido) vêm em arquivos à parte, baixados quando a aba abre
 * (docs/performance-abertura-telas.md): a OS abre na Geral, e o navegador não precisa ler o código de Formulários,
 * Despesas, Relatórios, Financeiro, Histórico, Produtos e Serviços... para mostrar a tela. Aberta direto numa aba
 * (?aba=...), o servidor já manda a aba montada, como antes.
 */
function CarregandoAba() {
  return <div className="py-8 text-center text-sm text-ink-muted" aria-busy="true" data-carregando-aba>Carregando…</div>;
}
const OsOrcamento = dynamic(() => import("@/components/os/os-orcamento").then((m) => m.OsOrcamento), { loading: CarregandoAba });
const OsFinanceiro = dynamic(() => import("@/components/os/os-financeiro").then((m) => m.OsFinanceiro), { loading: CarregandoAba });
const DespesasCampoOs = dynamic(() => import("@/components/os/despesas-campo-os").then((m) => m.DespesasCampoOs), { loading: CarregandoAba });
const OsOrcamentosVinculados = dynamic(() => import("@/components/os/os-orcamentos-vinculados").then((m) => m.OsOrcamentosVinculados), { loading: CarregandoAba });
const OsRelatorios = dynamic(() => import("@/components/os/os-relatorios").then((m) => m.OsRelatorios), { loading: CarregandoAba });
const FormulariosAba = dynamic(() => import("@/components/os/ficha/formularios-aba").then((m) => m.FormulariosAba), { loading: CarregandoAba });
const VinculosAba = dynamic(() => import("@/components/os/ficha/vinculos-aba").then((m) => m.VinculosAba), { loading: CarregandoAba });
const MovimentacoesAba = dynamic(() => import("@/components/os/ficha/movimentacoes-aba").then((m) => m.MovimentacoesAba), { loading: CarregandoAba });
const ComprasSecao = dynamic(() => import("@/components/compras/compras-secao").then((m) => m.ComprasSecao), { loading: CarregandoAba });
const MateriaisCampo = dynamic(() => import("@/components/os/materiais-campo").then((m) => m.MateriaisCampo), { loading: CarregandoAba });
const ConferenciaMateriaisOs = dynamic(() => import("@/components/os/conferencia-materiais-os").then((m) => m.ConferenciaMateriaisOs), { loading: CarregandoAba });
const OsFotosAnexos = dynamic(() => import("@/components/os/os-fotos-anexos").then((m) => m.OsFotosAnexos), { loading: CarregandoAba });
const HistoricoOs = dynamic(() => import("@/components/os/ficha/historico-os").then((m) => m.HistoricoOs), { loading: CarregandoAba });
const PrevistoExecutado = dynamic(() => import("@/components/os/central/previsto-executado").then((m) => m.PrevistoExecutado), { loading: CarregandoAba });

/** O painel Conferir só abre pelo link na OS concluída (a cancelada ou em execução não tem o que conferir) */
const osConcluida = (os: { status?: string }) => os.status === "CONCLUIDA";

/** Quanto tempo o painel fica destacado depois de a tela rolar até ele */
const DESTAQUE_MS = 1600;

export function OsDetalhe({ os: initialOs, versao = "", abaInicial, conferirInicial = false, agendarInicial = false, editarVisita, verCusto = false }: {
  /** abaInicial: o ?aba= do link (as abas antigas abrem a seção que as absorveu: lib/os/abas) */
  os: any; abaInicial?: string;
  /** A versão da OS lida pela página (lib/os/versao-server): a tela pergunta se mudou e se atualiza sozinha */
  versao?: string;
  /** Parte 5c: o link ?conferir=1 ("Aprovar e abrir a próxima", Pendências) abre o painel Conferir */
  conferirInicial?: boolean;
  /** ?agendar=1 (o orçamento aprovado): a OS sem visita abre já na data */
  agendarInicial?: boolean;
  /** ?visita=ID (o lápis da lista de Atividades): abre já em Editar atividade, onde se troca o técnico e a data */
  editarVisita?: string;
  /** Custo na OS: a pessoa pode ver custo de compra (decidido no servidor; sem ela o custo nem vem nos itens) */
  verCusto?: boolean;
}) {
  const router = useRouter();
  const [os, setOs] = useState(initialOs);
  // router.refresh() traz a OS de novo do servidor (status automático, histórico): a central acompanha
  useEffect(() => { setOs(initialOs); }, [initialOs]);
  const mudouEm = useOsViva({ osId: initialOs.id, versao, ligada: !!versao, atualizar: () => { setVersaoNaoLidas((v) => v + 1); router.refresh(); } });
  /** "Escolher o local" na Geral abre o mesmo "Editar a OS" do lápis do topo */
  const [pedidoDeEdicao, setPedidoDeEdicao] = useState(0);
  const { pode } = usePermissoes();
  const modulos = useModulos();
  // Loja de Módulos: com o Financeiro desligado a OS não fatura nem gera medição (o histórico fica na aba Cobrança)
  const temFinanceiro = modulos.tem("financeiro");
  // OS aberta no jeito do Field (parte 1): as abas do Field, na ordem dele; quem não vê o financeiro não vê a Cobrança
  // nem as Despesas (lib/os/abas). O link (?aba=…, os de hoje e os antigos) abre a aba certa.
  const visiveis = abasVisiveis({ verFinanceiro: pode("financeiro", "visualizar"), verDespesas: PERMISSOES_VER_DESPESAS.some(([m, a]) => pode(m, a)), temFinanceiro });
  const destinoInicial = destinoPermitido(destinoDoLink(abaInicial), visiveis);
  const [aba, setAba] = useState<AbaOs>(destinoInicial.aba);
  const faixaDeAbas = useFaixaDeAbas<HTMLElement>(aba);
  const [conversa, setConversa] = useState<ConversaOs | null>(destinoInicial.conversa);
  // "Prazos e etapas" (na Geral, embaixo da ficha): o link ?aba=prazos já abre
  const [prazosAberto, setPrazosAberto] = useState(destinoInicial.foco === "prazos");
  const prazosRef = useRef<HTMLElement>(null);
  // "Relatórios do cliente" (recolhido na aba Anexos): o link ?aba=relatorios e o "ver relatório" da visita já abrem
  const [abrirRelatorios, setAbrirRelatorios] = useState(abaInicial === "relatorios" ? 1 : 0);
  const [versaoNaoLidas, setVersaoNaoLidas] = useState(0);
  const naoLidas = useNaoLidasDaOs(initialOs.id, versaoNaoLidas);
  const { salvando: gerandoMedicao, comecar: comecarMedicao, terminar: terminarMedicao, vaiSair } = useSalvarUmaVez();
  const [abrirVisita, setAbrirVisita] = useState<{ id: string; vez: number } | null>(null);
  // O selo da aba Formulários: o que a página contou, e depois o que a aba trouxe
  const [formulariosQtd, setFormulariosQtd] = useState<number>(typeof os.formulariosQtd === "number" ? os.formulariosQtd : 0);
  // Parte 4: o selo de Vínculos (o que a OS já tem mais as OS ligadas à mão; a aba corrige ao abrir)
  // O selo da aba Despesas: o número que veio com a OS, e depois o da lista da aba (a despesa lançada aqui conta na hora)
  const [despesasQtd, setDespesasQtd] = useState<number | null>(typeof os.despesasQtd === "number" ? os.despesasQtd : null);
  const [vinculosQtd, setVinculosQtd] = useState<number>(() => vinculosDaOs(os).length + (typeof os.vinculosQtd === "number" ? os.vinculosQtd : 0));
  /** Parte 2: a atividade aberta em "Editar atividade" (no lugar da Geral) */
  const diasDoCliente = diasParaAgendar(os.orcamentoOrigem, os);
  const [editandoAtividade, setEditandoAtividade] = useState<any | null>(null);
  /** "Agendar visita": a data já vem com o próximo horário; editar a atividade por outro motivo não marca nada */
  const [sugerirData, setSugerirData] = useState(false);
  const [abrirNfse, setAbrirNfse] = useState(false);
  const [erroAcao, setErroAcao] = useState("");
  // Corrigir ou estornar um material do campo muda os destaques da conferência: o aviso relê
  const [versaoMateriais, setVersaoMateriais] = useState(0);
  // Movimentações: os botões do alto ("Conferir materiais", "Solicitar compra") abrem o bloco deles (cada clique soma 1)
  // os links antigos ?aba=materiais e ?aba=compras já chegam com o bloco deles aberto
  const [abrirMateriais, setAbrirMateriais] = useState(abaInicial === "materiais" ? 1 : 0);
  const [abrirCompra, setAbrirCompra] = useState(0);
  const comprasAberto = abaInicial === "compras";
  const rolarAte = (seletor: string) => setTimeout(() => document.querySelector(seletor)?.scrollIntoView?.({ behavior: "smooth", block: "start" }), 50);
  // Parte 5c: o painel Conferir, no alto do atendimento (o botão do topo abre; aprovar ou o X fecha)
  const [conferindo, setConferindo] = useState(conferirInicial && osConcluida(initialOs));
  const conferirRef = useRef<HTMLElement>(null);
  // os.prazos = etapas com prazo, por modelo (só id/status: a central conta as atrasadas)
  // E4.1/E4.2: a separação e o consumo de material (estado por material do snapshot) — a seção conta o que falta
  const materiaisOs = useMemo(() => materiaisDaOs(os.itensOrcamento ?? []), [os.itensOrcamento]);
  const separacao = useMemo(() => resumoSeparacao(materiaisOs, os.status === "CANCELADA"), [materiaisOs, os.status]);
  // QA-38: o produto avulso antigo, ainda sem material, fica fora da separação; a seção Materiais diz isso
  const produtosFora = useMemo(() => produtosForaDaSeparacao(os.itensOrcamento ?? []), [os.itensOrcamento]);
  // Loja de Módulos: a OS é do núcleo e continua inteira; o que é do Estoque (separar, reservar,
  // devolver) some quando a empresa não usa o módulo. O material consumido FICA: é custo da OS.
  const temEstoque = modulos.tem("estoque");
  // Movimentações › Solicitar compra: a mesma porta do pedido de compra da OS (ComprasSecao e POST /api/pedidos-compra)
  const podeSolicitarCompra = modulos.tem("compras") && (pode("compras", "gerenciar") || pode("ordens", "editar"));
  // Os valores (o cartão Valores): só para quem vê o financeiro
  const verValores = temFinanceiro && pode("financeiro", "visualizar");
  // QA-24: nos registros da abertura feita pelo cliente (QR, portal), o autor é quem pediu, não o gestor dono do registro
  const historico: any[] = useMemo(() => (os.historico ?? []).map((h: any) => {
    const autor = autorDoRegistro(h.acao, h.usuario?.nome, os);
    return autor === (h.usuario?.nome ?? null) ? h : { ...h, usuario: { ...h.usuario, nome: autor } };
  }), [os]);
  // O aceite do cliente: um só estado para o botão do topo, o Mais e a prova no fim do atendimento
  const pedidoAceite = useAceiteOs({ osId: os.id, statusOs: os.status,
    aoMudar: (aceite) => setOs((prev: any) => (JSON.stringify(prev.aceite ?? null) === JSON.stringify(aceite) ? prev : { ...prev, aceite })) });
  const central = useMemo(() => centralDaOs({ ...os, prazosSla: os.prazos ?? [], materiais: materiaisOs, exigirPrestacaoMaterial: !!os.exigirPrestacaoMaterial, semFinanceiro: !temFinanceiro }), [os, materiaisOs, temFinanceiro]);

  // O atendimento (o antigo painel de Atividades): a tela rola até ele e o destaca quando algo aponta para lá
  const painelRef = useRef<HTMLElement>(null);
  const [painelDestacado, setPainelDestacado] = useState(false);
  const destaqueTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Cada "Agendar visita" da OS sem atividade abre o formulário da nova (o número muda a cada pedido) */
  const [pedirNova, setPedirNova] = useState(0);
  function irAoPainel() {
    painelRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
    painelRef.current?.focus?.({ preventScroll: true });
    setPainelDestacado(true);
    if (destaqueTimer.current) clearTimeout(destaqueTimer.current);
    destaqueTimer.current = setTimeout(() => setPainelDestacado(false), DESTAQUE_MS);
  }
  useEffect(() => () => { if (destaqueTimer.current) clearTimeout(destaqueTimer.current); }, []);

  /** Troca de aba e grava no link (dá para mandar "?aba=cobranca" para alguém), sem recarregar a página */
  function trocarAba(a: AbaOs, c: ConversaOs | null = null) {
    // saindo de Comentários, o número de não lidas relê (abrir a conversa marcou como lida)
    if (aba === "comentarios" && a !== "comentarios") setVersaoNaoLidas((v) => v + 1);
    setAba(a);
    setConversa(a === "comentarios" ? c ?? "tecnico" : null);
    try { window.history.replaceState(null, "", linkDaAba(a, c) || window.location.pathname); } catch { /* sem history */ }
  }
  function abrirPrazos() {
    setPrazosAberto(true);
    // depois de a Geral e o cartão montarem (no mesmo clique)
    setTimeout(() => {
      prazosRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
      prazosRef.current?.focus?.({ preventScroll: true });
    }, 0);
  }
  function irAoDestinoDoLink(d: DestinoDoLink) {
    const p = destinoPermitido(d, visiveis);
    if (p.aba !== aba || p.conversa !== conversa) trocarAba(p.aba, p.conversa);
    if (p.foco === "atividades") setTimeout(irAoPainel, 0);
    else if (p.foco === "prazos") abrirPrazos();
    else if (p.aba === "geral") document.querySelector("[data-os-central]")?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }
  // O link (?aba=…): a aba certa; o atendimento (atividades, formulários) e os prazos, na Geral, rolam até lá
  useEffect(() => {
    const d = destinoInicial;
    if (d.foco === "atividades") irAoPainel();
    else if (d.foco === "prazos") abrirPrazos();
  }, [abaInicial]); // eslint-disable-line react-hooks/exhaustive-deps
  // O aviso de mensagem no celular abre a OS com "#conversa-os": a aba Comentários, na conversa (o ?aba= do link vale mais)
  useEffect(() => {
    const c = conversaDaAncora(typeof window === "undefined" ? null : window.location.hash);
    if (c && !abaInicial) { setAba("comentarios"); setConversa(c); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function abrirNovaCompra() { setAbrirCompra((v) => v + 1); rolarAte("[data-recolhido=compras-os]"); }

  /** Um id de aba (de hoje ou antiga), de pendência ou de clique: a aba, o atendimento ou os prazos */
  function irPara(id: string) {
    if (id === "relatorios") setAbrirRelatorios((v) => v + 1);
    irAoDestinoDoLink(destinoDoLink(id));
  }

  async function gerarMedicao() {
    if (!comecarMedicao()) return;
    setErroAcao("");
    try {
      const res = await fetch(`/api/ordens/${os.id}/gerar-medicao`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (res.ok) { vaiSair(); router.push(`/financeiro/faturas/${data.id}`); router.refresh(); }
      else setErroAcao(data.erro ?? "Não foi possível faturar. Tente de novo.");
    } catch { setErroAcao("Sem conexão. Tente de novo."); } finally { terminarMedicao(); }
  }

  function abrirConferir() {
    setConferindo(true);
    setTimeout(() => {
      conferirRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
      conferirRef.current?.focus?.({ preventScroll: true });
    }, 0);
  }
  useEffect(() => { if (conferirInicial && osConcluida(initialOs)) abrirConferir(); }, [conferirInicial]); // eslint-disable-line react-hooks/exhaustive-deps

  // A próxima ação do topo leva ao lugar onde se resolve: uma aba, o atendimento, um bloco ou o painel Conferir (na Geral)
  function irAoDestino(d: DestinoAcao) {
    if (d.tipo === "aba") { irPara(d.aba); return; }
    if (d.tipo === "botao") return;
    if (aba !== "geral") trocarAba("geral");
    if (d.tipo === "painel") {
      // "Definir quem executa": abre a visita sem responsável, na equipe (rolar até o painel deixava a pessoa procurando)
      const semQuem = d.executor ? (os.atividades ?? []).find((a: any) => !atividadeEncerrada(a.status) && !a.tecnico && !a.equipe && !(a.tecnicosEquipe ?? []).length) : null;
      if (semQuem) { setEditandoAtividade(semQuem); rolarAte('[data-cartao-editar="equipe"]'); return; }
      // "Agendar visita" com a atividade já criada e sem data: abre a atividade, onde a data se escolhe
      const semData = d.agendar ? (os.atividades ?? []).find((a: any) => a.status === "AGENDADA" && !a.dataAgendada) : null;
      if (semData) { setSugerirData(true); setEditandoAtividade(semData); return; }
      // OS sem atividade: "Agendar visita" já abre o formulário da nova atividade no painel
      if (d.nova) setPedirNova((v) => v + 1);
      // 24/12: no celular, "Acompanhar" abre a visita em andamento e vai até ela (com várias visitas, as concluídas vêm antes)
      const emCurso = !d.agendar && !d.nova && telaDeCelular() ? visitaEmCurso(os.atividades ?? []) : null;
      if (emCurso) {
        setAbrirVisita((v) => ({ id: emCurso.id, vez: (v?.vez ?? 0) + 1 }));
        rolarAte(`[data-atividade="${CSS.escape(emCurso.id)}"]`); return;
      }
      setTimeout(irAoPainel, 0); return;
    }
    if (d.tipo === "conferir") { abrirConferir(); return; }
    // Os cartões vêm fechados (como no Field): o adicional a decidir de uma visita começada abre a visita antes
    const daVisita = d.bloco === "adicionais"
      ? (os.servicosAdicionais ?? []).find((x: any) => x.statusCobranca === "A_AVALIAR" && (os.atividades ?? []).some((a: any) => a.id === x.atividadeId && visitaComAtendimento(a)))
      : null;
    if (daVisita) setAbrirVisita((v) => ({ id: daVisita.atividadeId, vez: (v?.vez ?? 0) + 1 }));
    setTimeout(() => {
      const alvo = document.querySelector(d.bloco === "adicionais" ? "[data-os-adicionais]" : "[data-aceite-os]");
      (alvo as HTMLElement | null)?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    }, 0);
  }
  useEffect(() => {
    if (!agendarInicial || !pode("ordens", "editar") || !["ABERTA", "AGUARDANDO_ATENDIMENTO"].includes(initialOs.status)) return;
    // Fora do endereço: recarregar a página depois de agendar não volta à edição
    try { window.history.replaceState(window.history.state, "", window.location.pathname); } catch { /* sem history */ }
    if (!(initialOs.atividades ?? []).some((a: any) => a.dataAgendada || a.iniciadaEm)) irAoDestino({ tipo: "painel", ...(initialOs.atividades?.length ? { agendar: true } : { nova: true }) });
  }, [agendarInicial]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!editarVisita) return;
    // null: o Next acompanha o endereço novo; com o estado dele, o refresh do Salvar traria o ?visita= de volta
    try { window.history.replaceState(null, "", window.location.pathname); } catch { /* sem history */ }
    const visita = pode("ordens", "editar") ? (initialOs.atividades ?? []).find((a: any) => a.id === editarVisita) : null;
    if (visita) { setSugerirData(false); setEditandoAtividade(visita); }
  }, [editarVisita]); // eslint-disable-line react-hooks/exhaustive-deps
  // Gerar medição (OS de contrato) e Emitir NFS-e: as mesmas regras do cabeçalho de antes
  const podeGerarMedicao = temFinanceiro && !!os.contrato && os.status === "CONCLUIDA" && !os.nadaACobrar && pode("financeiro", "medicoes");
  // QA-04: sem nada a cobrar, não há nota a emitir
  const podeNfse = os.status === "CONCLUIDA" && !os.nadaACobrar && temFinanceiro && modulos.tem("fiscal") && pode("financeiro", "fiscal");

  // A mesma pessoa confere e fatura (o painel Conferir e a aba Cobrança dizem o mesmo)
  const faturarJunto = conferirEFaturar({ conferir: pode("ordens", "conferirMateriais"), faturar: temFinanceiro && pode("financeiro", "medicoes"), concluir: pode("ordens", "concluir") }, { contrato: !!os.contrato, nadaACobrar: !!os.nadaACobrar, jaFaturada: tudoFaturado(os.faturamento) || faturadaPorInteiro(os) });
  const conferirAntes = os.conferencia?.espera && pode("ordens", "conferirMateriais")
    ? { rotulo: faturarJunto ? ROTULO_CONFERIR_E_FATURAR : ROTULO_CONFERIR, abrir: () => irAoDestino({ tipo: "conferir" }) } : null;

  // As abas com pendência da central ganham o ponto; o número entre parênteses, como no Field (lib/os/abas)
  const comPendencia = abasComPendencia(central.falta);
  const naoLidasTotal = naoLidas.tecnico + (os.conversaOsAtiva !== false ? naoLidas.equipes : 0);
  // Como no Field (docs/os-field/igual-ao-field.md): Produtos e Serviços sem selo, o número fica no título dentro da aba
  const contagem = { formularios: formulariosQtd, vinculos: vinculosQtd, anexos: totalDeAnexos(os.galeria, os.aceite), orcamentos: os.orcamentos?.length ?? 0,
    despesas: despesasQtd, naoLidas: naoLidasTotal };
  const resumoPrazos = resumoDosPrazos(central.prazoOs, central.falta);

  const itensDaOs = (tipo: "SERVICO" | "PRODUTO") => (
    <OsOrcamento key={tipo} soTipo={tipo} onIrMovimentacoes={temEstoque ? () => { trocarAba("movimentacoes"); setAbrirMateriais((v) => v + 1); } : undefined} onMudou={() => router.refresh()} osId={os.id} itens={os.itensOrcamento} nomesEquipamentos={os.nomesEquipamentos} clienteId={os.cliente.id} contratoId={os.contrato?.id ?? null} verCusto={verCusto} regraMateriais={os.regraMateriais}
      modoMateriaisCampo={os.modoMateriaisCampo ?? null} podeFaturarMateriais={!!os.podeFaturarMateriais} materiaisAFaturar={os.materiaisAFaturar ?? 0}
      situacao={situacaoDaOs({ aceite: os.aceite, faturada: !!os.fatura, notaEmitida: !!os.notaEmitida })} />
  );

  const conteudo: Record<Exclude<AbaOs, "geral">, () => React.ReactNode> = {
    formularios: () => (
      <FormulariosAba osId={os.id} fotos={os.galeria?.fotos ?? []} podeEditar={pode("ordens", "editar")} onContagem={setFormulariosQtd} onMudou={() => router.refresh()}
        onVerVisita={(atividadeId) => {
          trocarAba("geral");
          setAbrirVisita((v) => ({ id: atividadeId, vez: (v?.vez ?? 0) + 1 }));
          setTimeout(() => document.querySelector(`[data-atividade="${atividadeId}"]`)?.scrollIntoView?.({ behavior: "smooth", block: "start" }), 50);
        }} />
    ),
    vinculos: () => <VinculosAba osId={os.id} os={os} podeEditar={pode("ordens", "editar")} onContagem={setVinculosQtd} />,
    // OS igual ao Field (parte 4): Produtos e Serviços em abas separadas, com o cabeçalho, a lista e o total do Field
    produtos: () => (
      <section data-secao-itens data-secao-produtos>
        {itensDaOs("PRODUTO")}
      </section>
    ),
    servicos: () => (
      <div className="space-y-4">
        <section data-secao-itens data-secao-servicos>
          {itensDaOs("SERVICO")}
        </section>
        {/* Frivo: a conferência (o que estava previsto e o que foi executado), recolhida no fim */}
        <RecolhidoFrivo titulo="Previsto e executado" resumo="O que o orçamento e os equipamentos previam e o que foi feito" dados="previsto-executado">
          <PrevistoExecutado os={os} />
        </RecolhidoFrivo>
      </div>
    ),
    // OS igual ao Field: "Orçamentos (n)" e "Adicionar orçamento"; sem nenhum, o vazio com o 0
    orcamentos: () => (
      <section data-secao-orcamentos>
        <OsOrcamentosVinculados osId={os.id} clienteId={os.cliente.id} numeroOs={os.chamadoNumero ?? os.numero} vinculados={os.orcamentos ?? []} />
      </section>
    ),
    despesas: () => (
      <DespesasCampoOs osId={os.id} osNumero={os.numero} podeEditar={pode("ordens", "editar")} cancelada={os.status === "CANCELADA"} onContagem={(n) => setDespesasQtd((q) => (q === null ? q : n))}
        atividades={(os.atividades ?? []).filter((a: any) => a.status !== "CANCELADA").map((a: any) => ({
          id: a.id, titulo: a.titulo, tecnicoId: a.tecnico?.id ?? null, equipe: (a.tecnicosEquipe ?? []).map((t: any) => t.tecnico?.id).filter(Boolean),
        }))} />
    ),
    // OS igual ao Field: a lista das movimentações (Depósito/Inventário, busca, o vazio com o 0). Frivo: "Conferir
    // materiais" e "Solicitar compra" no alto, cada um abrindo o seu bloco recolhido logo abaixo da lista
    movimentacoes: () => (
      <div className="space-y-4">
        <MovimentacoesAba osId={os.id} versao={versaoMateriais}
          conferir={pode("ordens", "conferirMateriais") ? () => { setAbrirMateriais((v) => v + 1); rolarAte("[data-recolhido=materiais-os]"); } : null}
          solicitarCompra={podeSolicitarCompra ? abrirNovaCompra : null} />
        <RecolhidoFrivo titulo="Materiais da OS" resumo="Conferência, separação e o material lançado em campo" dados="materiais-os" abrirVez={abrirMateriais}>
          {/* A conferência dos materiais desta OS (a regra da fila): aviso, destaques e aprovar */}
          <ConferenciaMateriaisOs osId={os.id} versao={versaoMateriais} onAprovada={() => router.refresh()} />
          {/* E4.1: o que já foi separado (parcial/total), por quem, e o gancho da prestação de contas */}
          <OsSeparacao
            osId={os.id} materiais={materiaisOs} resumo={separacao} podeSeparar={pode("estoque", "separar")} temEstoque={temEstoque}
            produtosFora={produtosFora} onIrComercial={() => trocarAba("produtos")}
            podeConsumir={pode("ordens", "editar") || pode("ordens", "concluir")} finalizada={os.status === "CONCLUIDA" || os.status === "CANCELADA" || !!os.fatura}
            cancelada={os.status === "CANCELADA"} exigirPrestacao={!!os.exigirPrestacaoMaterial} onMudou={() => { setVersaoMateriais((v) => v + 1); router.refresh(); }}
          />
          {/* App do técnico: o que foi lançado em campo (o escritório corrige ou estorna, com registro) */}
          <MateriaisCampo osId={os.id} podeCorrigir={pode("ordens", "editar")} onMudou={() => { setVersaoMateriais((v) => v + 1); router.refresh(); }} />
        </RecolhidoFrivo>
        <RecolhidoFrivo titulo="Compras" resumo="Os pedidos de compra de material desta OS" dados="compras-os" abrirVez={abrirCompra} abertoInicial={comprasAberto}>
          <div data-secao-compras><ComprasSecao ordemServicoId={os.id} abrirNovo={abrirCompra} /></div>
        </RecolhidoFrivo>
      </div>
    ),
    cobranca: () => (
      <OsFinanceiro osId={os.id} temContrato={!!os.contrato} concluida={os.status === "CONCLUIDA"} fatura={os.fatura ?? null} faturamento={os.faturamento ?? null} nadaACobrar={!!os.nadaACobrar} materiaisCampo={os.modoMateriaisCampo ?? null} emGarantia={!!os.emGarantia} medicoes={os.medicoes} itensOrcamento={os.itensOrcamento} contasReceber={os.contasReceber ?? []} abrirNfse={abrirNfse} onAbriuNfse={() => setAbrirNfse(false)} onAba={irPara} pedidoCliente={os.pedidoClienteSituacao ?? null} conferirAntes={conferirAntes} />
    ),
    anexos: () => (
      <div className="space-y-4">
        {/* OS igual ao Field: uma lista só; os relatórios do cliente (enviar, reenviar, ver) são um filtro dela */}
        <section data-secao-anexos>
          <OsFotosAnexos field aceite={os.aceite ?? null} osId={os.id} abrirRelatorios={abrirRelatorios} relatorios={<OsRelatorios osId={os.id} nadaACobrar={!!os.nadaACobrar} />} galeria={os.galeria ?? { equipamentos: [], fotos: [], documentos: [] }}
            onMudou={(galeria) => setOs((prev: any) => ({ ...prev, galeria }))} />
        </section>
      </div>
    ),
    comentarios: () => <ComentariosAba osId={os.id} podeResponder={pode("ordens", "editar")} equipesAtiva={os.conversaOsAtiva !== false} conversa={conversa} naoLidas={naoLidas} />,
    historico: () => (
      <section className="card-padded max-w-3xl min-w-0" data-cartao="historico">
        <HistoricoOs historico={historico} numero={os.chamadoNumero ?? os.numero} atividades={(os.atividades ?? []).map((a: any) => ({ id: a.id, titulo: a.titulo }))} />
      </section>
    ),
  };

  const barraDeAbas = (
    <nav ref={faixaDeAbas} className="flex gap-0.5 overflow-x-auto [scrollbar-width:none] sm:pl-10" role="tablist" aria-label="Abas da OS" data-abas-os>
      {visiveis.map((a) => {
        const n = numeroDaAba(a, contagem);
        return (
          <button key={a} type="button" role="tab" aria-selected={aba === a} onClick={() => trocarAba(a)} data-aba-os={a}
            className={cn("-mb-px flex items-center gap-1 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm transition-colors",
              a === "cobranca" && "ml-2 border-l border-l-surface-border pl-4",
              aba === a ? "border-b-acento font-semibold text-acento" : "border-b-transparent font-medium text-ink-muted hover:text-ink")}>
            {TITULO_ABA[a]}
            {n !== null && (
              <span className={cn("ml-0.5 min-w-[1.125rem] rounded-full px-1 text-center text-[11px] font-semibold leading-[1.125rem] tabular-nums",
                aba === a ? "bg-acento text-white" : "bg-acento-claro text-acento")} data-numero-aba={n} aria-label={a === "comentarios" ? `${n} não lidas` : `${n} itens`}>{n > 99 ? "99+" : n}</span>
            )}
            {/* O ponto diz o que falta: ao passar o mouse e na leitura de tela (o mesmo texto do "Também falta") */}
            {comPendencia.has(a) && <span className="ml-0.5 w-2 h-2 rounded-full bg-atencao" role="img" data-pendencia-aba title={faltaNaAba(central.falta, a)} aria-label={faltaNaAba(central.falta, a)} />}
          </button>
        );
      })}
    </nav>
  );

  return (
    <PainelOs titulo={`Ordem de serviço ${os.chamadoNumero ?? os.numero}`}>
    <div className={cn("space-y-5", ABAIXO_DO_CABECALHO)} data-os-central>
      <NomeNaTrilha id={os.id} nome={os.chamadoNumero ?? os.numero} />
      <CabecalhoFicha
        os={os} central={central} onIr={irAoDestino}
        abas={editandoAtividade ? <TrilhaEditarAtividade onVoltar={() => setEditandoAtividade(null)} /> : barraDeAbas}
        onAtualizado={(d) => setOs((prev: any) => ({ ...prev, ...d }))}
        gerarMedicao={{ pode: podeGerarMedicao, carregando: gerandoMedicao, executar: gerarMedicao }}
        nfse={{ pode: podeNfse, abrir: () => { setAbrirNfse(true); irPara("cobranca"); } }}
        pedidoAceite={pedidoAceite} pedidoDeEdicao={pedidoDeEdicao}
        solicitarCompra={podeSolicitarCompra ? () => { if (aba !== "movimentacoes") trocarAba("movimentacoes"); abrirNovaCompra(); } : null}
      />

      {mudouEm && (
        <p role="status" className="flex items-center gap-2 text-sm text-ink-muted bg-acento-claro rounded-lg px-3 py-2" data-os-mudou>
          <RefreshCw className="w-4 h-4 shrink-0 text-acento" aria-hidden="true" /> Esta OS mudou às {horaBR(mudouEm)}. A tela se atualiza ao terminar a edição.
        </p>
      )}

      {erroAcao && (
        <div role="alert" className="flex items-start gap-2 text-sm text-atrasado-texto bg-atrasado-claro rounded-lg px-3 py-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" /> {erroAcao}
        </div>
      )}

      {/* A Geral, como no Field: a ficha à esquerda e o atendimento à direita. No celular, uma coluna na ordem do Field:
          a ficha e depois o atendimento (app/globals.css). As outras abas mostram o que estava nas seções. */}
      {editandoAtividade ? (
        /* Parte 2: Editar atividade toma o lugar da Geral, como no Field ("‹ Geral › Editar atividade" no lugar das abas) */
        <div className="os-central">
          <EditarAtividadePagina key={editandoAtividade.id} osId={os.id} atividade={editandoAtividade} sugerirData={sugerirData} diasDoCliente={diasDoCliente}
            onSalvo={() => { setEditandoAtividade(null); toast("Atividade salva."); router.refresh(); }} />
        </div>
      ) : aba === "geral" ? (
      <div className="os-central" role="tabpanel" data-painel-aba="geral">
      <div className="os-colunas" data-colunas-os>
        <aside className="os-col-ficha space-y-4 min-w-0" data-coluna-ficha aria-label="Ficha da OS">
          {/* Do Frivo: em que pé a OS está e o próximo passo (o Field deixa este alto vazio) */}
          <FaixaSituacao os={os} central={central} onIr={irAoDestino} pedidoAceite={pedidoAceite}
            gerarMedicao={{ pode: podeGerarMedicao, carregando: gerandoMedicao, executar: gerarMedicao }} />
          {/* Parte 5c: o painel Conferir (o que foi lançado e o que vai para a fatura, numa lista só), logo abaixo */}
          {conferindo && (
            <PainelConferir ref={conferirRef} os={os} verValores={verValores} podeEditar={pode("ordens", "editar")}
              faturarJunto={faturarJunto}
              onFechar={() => setConferindo(false)} onMudou={() => { setVersaoMateriais((v) => v + 1); router.refresh(); }}
              onDecidir={() => irAoDestino({ tipo: "bloco", bloco: "adicionais" })} />
          )}
          {/* Como no Field: Resumo da OS, Dados do cliente e Dados da OS */}
          <ResumoDaOs os={os} onAtualizado={() => { toast("Resumo atualizado."); router.refresh(); }} />
          <DadosDoCliente os={os} onAtualizado={(d) => setOs((prev: any) => ({ ...prev, ...d }))}
            onEscolherLocal={pode("ordens", "editar") && os.status !== "CANCELADA" && !motivoDaTrava(situacaoDaOs({ aceite: os.aceite, faturada: !!os.fatura, notaEmitida: !!os.notaEmitida })) ? () => setPedidoDeEdicao((n) => n + 1) : undefined} />
          <DadosDaOs os={os} central={central} onAtualizado={(d) => setOs((prev: any) => ({ ...prev, ...d }))} />
          {/* Do Frivo, recolhidos no fim: o resto da ficha e os prazos com as etapas; os valores para quem vê o financeiro */}
          {/* O prazo já está em Dados da OS, logo acima: aqui ele só volta quando venceu ou há etapa atrasada */}
          <RecolhidoFrivo titulo="Mais informações" resumo={resumoPrazos.alerta ? resumoPrazos.texto : undefined} dados="mais-informacoes" abertoInicial={prazosAberto}>
            <FichaOs os={os} central={central} mais onAtualizado={(d) => setOs((prev: any) => ({ ...prev, ...d }))} />
            <SecaoOsRecolhida id="prazos" titulo="Prazos e etapas" ref={prazosRef} resumo={resumoPrazos} aberta={prazosAberto} onAlternar={() => setPrazosAberto((v) => !v)}>
              <PrazosOs os={os} central={central} onAtualizado={(d) => setOs((prev: any) => ({ ...prev, ...d }))} />
            </SecaoOsRecolhida>
          </RecolhidoFrivo>
          {verValores && (
            <RecolhidoFrivo titulo="Valores" dados="valores">
              <ValoresOs onIr={(a) => trocarAba(a)} entrada={{
                contrato: !!os.contrato, orcado: central.valor.orcado, medido: central.valor.medido, pagamento: central.pagamento,
                faturamento: os.faturamento ? { total: Number(os.faturamento.total) || 0, faturado: Number(os.faturamento.faturado) || 0 } : null,
              }} />
            </RecolhidoFrivo>
          )}
        </aside>

        <div className="os-col-atendimento space-y-4 min-w-0" data-coluna-atendimento>
          {/* O ATENDIMENTO NA FRENTE (parte 2): as visitas, com os equipamentos atendidos */}
          {diasDoCliente && (
            <p className="flex items-start gap-2 rounded-card border border-surface-border bg-white px-4 py-3 text-sm text-ink shadow-card" data-dias-do-cliente>
              <CalendarPlus className="mt-0.5 h-4 w-4 shrink-0 text-acento" aria-hidden /> <span>Dias indicados pelo cliente: <strong className="font-semibold">{diasDoCliente}</strong></span>
            </p>
          )}
          <AtendimentoOs ref={painelRef} os={os} versao={versao} destacado={painelDestacado} onMudou={() => router.refresh()} onVerRelatorio={() => irPara("relatorios")} abrirVisita={abrirVisita} abrirNova={pedirNova}
            onEditarAtividade={(a) => { setSugerirData(false); setEditandoAtividade(a); document.querySelector("[data-os-central]")?.scrollIntoView?.({ block: "start" }); }}
            rodape={
              /* Aceite do cliente: a prova de quem confirmou fecha o atendimento. Aguardando, sem faixa: o status está na frase
                 do topo e enviar, copiar o link e colher a assinatura estão no botão "Pedir a confirmação do cliente" ou no Compartilhar */
              <AceiteNaOs controle={pedidoAceite} numero={os.numero} cliente={os.cliente ? nomeExibido(os.cliente) : ""} />
            } />

          {/* Avisos do Frivo embaixo das atividades: como no Field, elas começam no alto da coluna. O "Cheguei" que não avisou o
              cliente (lib/os/aviso-chegada) também está em Pendências, até o "Ciente" */}
          <AvisoChegadaOs osId={os.id} clienteId={os.cliente?.id} avisos={os.avisosChegada ?? []} />
          {/* 24/12: o equipamento desinstalado nesta OS que segue ativo no cadastro */}
          <DesinstaladosOs itens={os.desinstalados ?? []} />
          {/* Item 4 (PMOC 12/2026): o equipamento do cliente que não está no plano vigente do local — incluir? */}
          <ForaDoPlanoOs osId={os.id} itens={os.foraDoPlano ?? []} />

          {/* Serviços adicionais pedidos na visita: os das visitas que já começaram aparecem no equipamento, dentro do
              atendimento; aqui ficam os das outras */}
          <OsAdicionais osId={os.id} adicionais={(os.servicosAdicionais ?? []).filter((x: any) => !(os.atividades ?? []).some((a: any) => a.id === x.atividadeId && visitaComAtendimento(a)))} />

          {/* R5: orçamento a fazer (a vistoria concluída ou o pedido do técnico) e os orçamentos que nasceram desta OS */}
          <OsPendenciaOrcamento osId={os.id} numero={os.chamadoNumero ?? os.numero} statusOs={os.status} sinal={os.orcamentos?.length ?? 0} />
        </div>

      </div>
      </div>
      ) : (
        <div className="min-w-0 space-y-4" role="tabpanel" data-painel-aba={aba}>
          {/* Do Frivo: a situação e o próximo passo também nas outras abas (na Geral, fica no alto da coluna da esquerda) */}
          <FaixaSituacao os={os} central={central} onIr={irAoDestino} pedidoAceite={pedidoAceite}
            gerarMedicao={{ pode: podeGerarMedicao, carregando: gerandoMedicao, executar: gerarMedicao }} />
          {conteudo[aba]()}
        </div>
      )}
    </div>
    </PainelOs>
  );
}
