"use client";

import { aVista } from "@/components/ui/a-vista";
import { enviarConferindoRepetida } from "@/lib/ao-mesmo-tempo/enviar";
import { saudacao } from "@/lib/mensagens/saudacao";
import { AvisoMesFechado } from "@/components/financeiro/detalhe/aviso-mes-fechado";
import { AvisoConciliado, lerBloqueioConciliado, MSG_LINHA_VOLTOU, type BloqueioConciliado } from "@/components/financeiro/aviso-conciliado";
import { ProcurarBoleto } from "@/components/financeiro/pedido-boleto";
import type { PedidoNaTela } from "@/lib/financeiro/boleto-pedido";
import { confirmar, toast } from "@/components/ui/avisos";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useDescartarEdicoes } from "@/components/financeiro/detalhe/use-descartar-edicoes";
import { createPortal } from "react-dom";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { useRouter } from "next/navigation";
import { cn, whatsappLink, formatarMoeda, formatarData, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputNumero } from "@/components/ui/input-numero";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { Select } from "@/components/ui/select";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { reabrirCancelada } from "@/components/financeiro/reabrir-cancelada";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { CampoContaBancaria } from "@/components/financeiro/campo-conta-bancaria";
import { EditarConciliadaDaConta } from "@/components/financeiro/editar-conciliada-da-conta";
import { ExcluirParcelado } from "@/components/financeiro/excluir-parcelado";
import { motivoSemConta } from "@/lib/financeiro/conta-obrigatoria";
import { ItemMenu, MenuAcoes, SeparadorMenu } from "@/components/ui/menu-acoes";
import {
  ALCANCES, ROTULO_ALCANCE, motivoNaoCancelar, motivoNaoExcluir, motivoNaoReceber, motivoNaoRecibo, motivoNaoTrocarCliente, origemComLink,
  travaDaBaixa, travasDaConta, type Alcance,
} from "@/lib/financeiro/conta-receber-gestao";
import {
  MessageCircle, MessageSquare, Mail, FileText, CheckCircle2, Eye, Settings, Download, Ban, Pencil, Trash2, Receipt, ExternalLink, Split,
  TrendingDown, RotateCcw, Undo2, Handshake, Unlink, RefreshCw, CalendarClock, Copy, ChevronDown, Send,
} from "lucide-react";
import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { CompletarCliente } from "@/components/clientes/completar-cliente";
import { ROTULO_BOLETO, PREFIXO_FALTAS_PAGADOR } from "@/lib/financeiro/boleto-situacao";
import { boletoComAtraso, MSG_VENCIMENTO_SEM_AVISO, MSG_VENCIMENTO_TIRA_ENCARGOS } from "@/lib/financeiro/boleto-vencido";
import { ENCARGOS_FABRICA, textoEncargos, type Encargos } from "@/lib/financeiro/boleto-encargos";
import { PainelInformar, type DadosInformar } from "@/components/financeiro/detalhe/painel-informar";
import { boletoAindaVale, cancelarBoletoAntes, MSG_BOLETO_AO_RECEBER } from "@/lib/financeiro/boleto-ao-receber";
import { depoisDoVoltar } from "@/components/financeiro/detalhe/depois-do-voltar";
import { AJUDA_CATEGORIA, AJUDA_CENTRO } from "@/lib/financeiro/lancamento";
import { Bloco, PainelDetalhe, ValorGrande } from "@/components/financeiro/detalhe/painel-detalhe";
import type { PainelEmpilhado } from "@/lib/financeiro/detalhe-lancamento";

/** O nível empilhado por cima do detalhe (PR B): qual está aberto e como abrir e fechar (use-detalhe-na-url) */
export interface ControlePainel { atual: PainelEmpilhado | null; abrir: (p: PainelEmpilhado) => void; fechar: () => void }

/** O que a conferência no banco achou, em uma frase */
const TEXTO_CONFERENCIA = {
  PAGO: "Pago no banco: a conta foi baixada.",
  CANCELADO: "Cancelado no banco.",
  VENCIDO: "Vencido no banco: emita outro boleto.",
  EM_ABERTO: "Em aberto no banco: ainda não foi pago.",
} as const;
import { RenegociarCobrancas } from "@/components/financeiro/renegociar-modal";
import { motivoNaoRenegociar, motivoTextoDesfazer } from "@/lib/financeiro/renegociacao";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import {
  ORIGEM_RECEBIMENTO, RECUPERACAO_POSTERIOR, motivoNaoEstornar, motivoNaoMarcarPerda, motivoTextoInvalido, temBaixaAntiga,
} from "@/lib/financeiro/perda-estorno";
import {
  descricaoParaCobranca, motivoNaoParcelar, motivoParcialComBoleto, motivoValorRecebimento, quitaConta, saldoDaConta, type ParcelaPlano,
} from "@/lib/financeiro/parcelas";
import { EditorParcelas } from "@/components/financeiro/editor-parcelas";
import { chaveDiaCivil, chaveHojeBR } from "@/lib/fuso";
import { InputData } from "@/components/ui/input-data";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { Dica } from "@/components/ui/dica";
import { mensagemCobranca } from "@/lib/financeiro/mensagem-cobranca";
import { MSG_COBRANCA_EMAIL } from "@/lib/financeiro/cobranca-email";
import type { EncargosPorMeio } from "@/lib/financeiro/cobranca-encargos";
import type { FeriadosJson } from "@/lib/financeiro/dia-util-cobranca";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import { CampoLapis } from "@/components/financeiro/lancamento/campo-lapis";
import { BlocoRateio, ChaveRateio } from "@/components/financeiro/lancamento/bloco-rateio";
import { AbasObservacoesAnexo, AnexosDaConta } from "@/components/financeiro/lancamento/bloco-anexos";
import { rotuloBancoDoBoleto } from "@/lib/bancos/registro";
import {
  motivoRateioInvalido, normalizarRateio, principalDoRateio, rateioInicial, rateioNoTotal, temRateio, type BaseRateio, type LinhaRateio,
  type LinhaRateioView,
} from "@/lib/financeiro/rateio";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

export interface ContaAcoes {
  id: string; numero: string; descricao: string; categoriaId?: string | null; categoria?: string | null; valor: number;
  /** Receita avulsa com retenção na fonte: o valor da nota (trava o valor no Editar) */
  valorBruto?: number | null;
  /** "AAAA-MM": o mês fechado em que a conta conta na competência (o Editar avisa antes) */
  mesFechado?: string | null;
  /** O recebimento conciliado com o extrato do banco: o Editar abre só com a descrição e os anexos (vem do detalhe) */
  baixaConciliadaId?: string | null;
  dataVencimento: string | null; status: string; banco: string | null;
  /** O boleto que venceu em dia sem banco e ainda não tem juros: o e-mail ainda é o lembrete do vencimento */
  semJuros?: string | null;
  clienteId: string; clienteNome: string; whatsapp: string | null; email: string | null;
  notificacaoEnviadaEm?: string | null;
  formaPagamento?: string | null; observacao?: string | null;
  centroCustoId?: string | null; contaBancariaId?: string | null;
  /** A conta da cobrança foi encerrada ou inativada: o recebimento não a sugere */
  contaBancariaInativa?: boolean;
  /** O nome do centro de custo (o Editar mostra como texto, com o lápis) */
  centroCustoNome?: string | null;
  /** Nova receita: competência, código de referência e NSU */
  dataCompetencia?: string | null; codigoReferencia?: string | null; nsu?: string | null;
  /** PR 6: a data em que o cliente disse que paga (não mexe no vencimento nem no status) */
  previsaoRecebimento?: string | null;
  medicaoId?: string | null; orcamentoId?: string | null; contratoId?: string | null;
  medicaoNumero?: string | null; orcamentoCodigo?: string | null; contratoNumero?: string | null; medicaoAvulsa?: boolean | null;
  /** O-4: a conta do plano de recebimento da obra */
  projetoId?: string | null; projetoNumero?: string | null;
  /** O-4 (PR C): a medição da obra ou a liberação da retenção */
  projetoMedicaoId?: string | null; projetoMedicaoNumero?: number | null; projetoRetencao?: boolean | null;
  /** Status das notas fiscais ligadas (só o status importa para as regras) */
  notas?: { status: string }[];
  interAtivo: boolean;
  /** Quem cobra e como pagar sem boleto: vão na mensagem de cobrança */
  remetente?: { empresa: string; pix: string | null; emailAtivo?: boolean };
  /** A conta bancária padrão da empresa: vem marcada ao informar o recebimento de uma conta sem conta (pergunta 7) */
  contaPadraoId?: string | null;
  boletoStatus: string | null;
  /** O pedido de boleto que o banco ainda não resolveu */
  pedidoBoleto?: PedidoNaTela | null;
  boletoEmitidoEm: string | null;
  boletoVencimento: string | null;
  boletoLinhaDigitavel: string | null;
  /** O banco que emitiu o boleto (vazio = Inter, os de antes) */
  boletoBanco?: string | null;
  boletoCodigoBarras: string | null;
  boletoPixCopiaECola?: string | null;
  /** Combinado na renegociação: desconto (R$) para quem paga até o vencimento */
  descontoAntecipado?: number | null;
  /** Baixa parcial (quanto já entrou) e parcela (de qual lançamento, n/N) */
  valorRecebido?: number;
  lancamentoId?: string | null; lancamentoNumero?: string | null; parcelaNumero?: number | null; parcelaTotal?: number | null;
  /** Repetir lançamento (PR 4): a regra, o número no conjunto ("5/12") e quantas seguintes ainda estão em aberto */
  recorrenciaId?: string | null; recorrenciaNumero?: number | null; recorrenciaTotal?: number | null; recorrenciaProximas?: number;
  /** Número da parcela (18/12): a cobrança da competência do contrato (o "7/12" do e-mail e do WhatsApp de cobrança) */
  contratoParcela?: number | null; contratoParcelaTotal?: number | null;
  /** Perda: quanto foi dado como perdido (o saldo na hora da marcação) */
  valorPerda?: number | null;
  /** Faz parte de uma renegociação (a conta nova ou parcela dela) / renegociada em qual */
  renegociacao?: boolean;
  renegociadaEmNumero?: string | null;
  /** Rateio (PR 3): as categorias da conta (duas ou mais), com valor, % e centros */
  rateio?: LinhaRateioView[] | null;
}
export type Categoria = { id: string; nome: string; cor: string; ativo: boolean };
type Modais = null | "cobrar" | "whatsapp" | "email" | "receber" | "parcelar" | "editar" | "cancelar" | "excluir" | "excluirLancamento" | "boletoEmitir" | "boletoConfig" | "boletoEmitido"
  | "perda" | "reverterPerda" | "estornar" | "renegociar" | "desfazerReneg";

/** Enviar cobrança apagado: o cliente não tem por onde receber */
const SEM_CANAL_DE_COBRANCA = "Cliente sem WhatsApp e sem e-mail no cadastro.";
const CANAL_COBRANCA = cn("w-full flex items-center gap-3 rounded-lg border border-surface-border px-4 py-3 text-left hover:border-primary-300 hover:bg-primary-50",
  "disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-surface-border disabled:hover:bg-transparent");

/** Quem não tem a permissão vê a ação apagada com o porquê (o servidor recusa do mesmo jeito) */
export const SEM_PERMISSAO_PERDAS = "Sem permissão: Financeiro › Perdas (peça a um gerente).";

/** As regras de cada ação para esta conta (o que aparece, o que fica apagado e o porquê): o menu ⋮ e o painel usam */
export interface RegrasContaReceber {
  ehParcela: boolean; emPerda: boolean; renegociada: boolean;
  /** Recebida, cancelada, em perda ou renegociada: nada de cobrar nem receber direto */
  quitada: boolean;
  boletoEmitido: boolean;
  naoReceber: string | null; naoCancelar: string | null; naoExcluir: string | null; naoRecibo: string | null;
  naoParcelar: string | null; naoPerda: string | null; naoEstornar: string | null; naoRenegociar: string | null;
  /** Já entrou dinheiro (ou é baixa antiga): há o que estornar */
  temEstorno: boolean;
  /** Faz parte de uma renegociação ainda valendo */
  podeDesfazer: boolean;
  podePerdas: boolean;
}
export type AcaoContaReceber = Exclude<Modais, null>;

/**
 * As ações da conta a receber (modais e regras), num lugar só: o menu ⋮ da linha (ContaReceberAcoes) e o painel
 * "Detalhe do lançamento" (Ações da linha, rodapé, Outras ações) chamam os MESMOS modais. `abrir` abre o modal da
 * ação; `modais` vai na árvore de quem usa. As regras são as do servidor (lib/financeiro/conta-receber-gestao).
 */
export function useAcoesContaReceber({ conta, categorias = [], onAlterada, onExcluida, painel, onPainel, blocosInformar }: {
  /** O lançamento e o rateio no "Informar recebimento" (detalhe/blocos-informar): quem monta é o detalhe */
  blocosInformar?: { resumo?: string; antes: ReactNode; depois: ReactNode };
  conta: ContaAcoes; categorias?: Categoria[];
  /** Uma ação mudou a conta (o painel relê) */
  onAlterada?: () => void;
  /** A conta foi excluída (o painel fecha) */
  onExcluida?: () => void;
  /**
   * PR B: o nível empilhado por cima do detalhe ("Informar recebimento"), quando quem usa guarda no endereço
   * (`?painel=receber`). Sem ele, o hook guarda sozinho (sem endereço) e mostra o mesmo painel.
   */
  painel?: ControlePainel;
  /**
   * A linha da lista: "Informar recebimento" e "Editar" abrem o painel da conta no detalhe (`?conta=ID&painel=…`; quem
   * mostra é o detalhe), não aqui
   */
  onPainel?: (p: PainelEmpilhado) => void;
}) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const podePerdas = pode("financeiro", "perdas");
  const [modal, setModal] = useState<Modais>(null);
  const [boleto, setBoleto] = useState<CodigosBoleto>({ linhaDigitavel: conta.boletoLinhaDigitavel, codigoBarras: conta.boletoCodigoBarras, pix: conta.boletoPixCopiaECola ?? null });
  // O painel abre a conta depois de montado (o detalhe chega por fetch): os códigos do boleto acompanham
  useEffect(() => {
    setBoleto({ linhaDigitavel: conta.boletoLinhaDigitavel, codigoBarras: conta.boletoCodigoBarras, pix: conta.boletoPixCopiaECola ?? null });
  }, [conta.id, conta.boletoLinhaDigitavel, conta.boletoCodigoBarras, conta.boletoPixCopiaECola]);
  const [baixando, setBaixando] = useState(false);
  // Marcar e reverter perda de dentro do Editar: o modal abre por cima do painel do Editar; Voltar fecha só o modal
  // Estornar a partir da linha de um recebimento (painel): ele já vem escolhido
  const [estornoInicial, setEstornoInicial] = useState<string | null>(null);
  const [enviandoEmail, setEnviandoEmail] = useState(false);
  const [erroEmail, setErroEmail] = useState<string | null>(null);
  const fechar = () => { setModal(null); setErroEmail(null); };
  // Cobrança C1: a multa e os juros padrão de cada meio (Multa e juros), lidos quando o Informar recebimento abre
  const [encargosPadrao, setEncargosPadrao] = useState<(EncargosPorMeio & { feriados?: FeriadosJson }) | null>(null);
  // O painel de cima: o do endereço (detalhe) ou um local (quem não guarda no endereço)
  const [painelLocal, setPainelLocal] = useState<PainelEmpilhado | null>(null);
  const ctlPainel: ControlePainel = painel ?? { atual: painelLocal, abrir: setPainelLocal, fechar: () => setPainelLocal(null) };
  const informando = ctlPainel.atual === "receber";
  useEffect(() => {
    if (!informando || encargosPadrao) return;
    let vivo = true;
    fetch("/api/configuracoes/cobrancas?feriados").then((r) => (r.ok ? r.json() : null))
      .then((d: (EncargosPorMeio & { feriados?: FeriadosJson }) | null) => { if (vivo && d?.BOLETO && d.PIX) setEncargosPadrao(d); }).catch(() => {});
    return () => { vivo = false; };
  }, [informando, encargosPadrao]);
  // Uma ação gravou. A perda marcada (ou revertida) de dentro do Editar fecha o Editar junto: volta ao detalhe
  const pronto = () => { fechar(); if (ctlPainel.atual === "editar") ctlPainel.fechar(); depoisDoVoltar(() => router.refresh()); onAlterada?.(); };
  // Excluída, a conta não tem mais detalhe: o painel fecha (a linha da lista só atualiza)
  const excluida = () => {
    if (!onExcluida) { pronto(); return; }
    fechar(); onExcluida(); depoisDoVoltar(() => router.refresh());
  };
  const ehParcela = !!conta.lancamentoId;

  const regra = { ...conta, notas: conta.notas ?? [], boletoPedidoSituacao: conta.pedidoBoleto?.situacao ?? null };
  const emPerda = conta.status === "PERDA";
  const renegociada = conta.status === "RENEGOCIADO";
  // Em perda: nada de cobrar/receber direto — o caminho é "Reverter perda". Renegociada: o dinheiro está na renegociação
  const quitada = conta.status === "RECEBIDO" || conta.status === "CANCELADO" || emPerda || renegociada;
  const boletoEmitido = conta.boletoStatus === "EMITIDO";
  const naoPerda = podePerdas ? motivoNaoMarcarPerda(conta) : SEM_PERMISSAO_PERDAS;
  const regras: RegrasContaReceber = {
    ehParcela, emPerda, renegociada, quitada, boletoEmitido,
    naoReceber: motivoNaoReceber(regra), naoCancelar: motivoNaoCancelar(regra), naoExcluir: motivoNaoExcluir(regra),
    naoRecibo: motivoNaoRecibo(regra), naoParcelar: motivoNaoParcelar(regra), naoPerda,
    temEstorno: (conta.valorRecebido ?? 0) > 0 || temBaixaAntiga(conta),
    naoEstornar: emPerda || renegociada ? motivoNaoEstornar(conta) : null,
    naoRenegociar: podePerdas ? motivoNaoRenegociar(conta, { cancelaBoleto: true }) : SEM_PERMISSAO_PERDAS,
    podeDesfazer: !!conta.renegociacao && conta.status !== "CANCELADO",
    podePerdas,
  };
  // CE-05: cancelada por engano volta a valer; a que veio de fatura, contrato, orçamento ou obra diz por onde volta
  const reabrir = () => reabrirCancelada(`/api/contas-receber/${conta.id}/reabrir`, conta.numero, pronto);
  const saldo = saldoDaConta(conta);
  const venc = conta.dataVencimento ? formatarData(conta.dataVencimento) : "—";
  // A cobrança é do que falta (a parte já paga não se cobra de novo)
  // Pela data, como o modelo do e-mail: o status só vira Atrasado na rotina da noite, e a mensagem dizia "vence em" de conta já vencida
  const vencida = !!conta.dataVencimento && conta.dataVencimento.slice(0, 10) < chaveHojeBR() && !conta.semJuros;
  const msg = mensagemCobranca({
    // A ocorrência da repetição leva o número no fim ("— 5/12"); a parcela já tem na descrição
    cliente: conta.clienteNome, descricao: descricaoParaCobranca(conta), valor: formatarMoeda(saldo || conta.valor), vencimento: venc,
    linhaDigitavel: boletoEmitido ? boleto.linhaDigitavel : null, pix: conta.remetente?.pix, empresa: conta.remetente?.empresa,
    pixBoleto: boletoEmitido ? boleto.pix : null, vencida,
  });

  // Empresa nova: sem boleto e sem a chave PIX, o cliente recebe a cobrança sem saber como pagar
  const semFormaDePagar = !!conta.remetente && !conta.remetente.pix?.trim() && !(boletoEmitido && boleto.linhaDigitavel);

  async function registrarCobranca(canal: "whatsapp" | "email") {
    try { await fetch(`/api/contas-receber/${conta.id}/notificar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ canal }) }); } catch {}
    router.refresh();
  }
  /** "Enviar" da cobrança por e-mail: pelo sistema, com o modelo da régua (a rota grava o histórico) */
  async function enviarCobrancaEmail() {
    setEnviandoEmail(true); setErroEmail(null);
    try {
      const r = await fetch(`/api/contas-receber/${conta.id}/cobrar-email`, { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErroEmail(d.erro ?? MSG_COBRANCA_EMAIL.falhou); return; }
      toast(MSG_COBRANCA_EMAIL.enviado(d.para ?? conta.email ?? ""), "sucesso");
      fechar(); router.refresh(); onAlterada?.();
    } catch { setErroEmail("Sem conexão. Tente de novo."); } finally { setEnviandoEmail(false); }
  }
  /** "Acessar cobrança" / "Gerar cobrança": o boleto emitido, a emissão (Inter ligado) ou o convite a configurar */
  function abrirBoleto() {
    if (boletoEmitido) setModal("boletoEmitido");
    else if (conta.interAtivo) setModal("boletoEmitir");
    else setModal("boletoConfig");
  }
  async function baixarPdfBoleto() {
    setBaixando(true);
    try { await abrirPdfBoleto(conta.id); } finally { setBaixando(false); }
  }
  /** Direto do menu: o pagamento que o aviso automático não trouxe dá baixa aqui */
  async function conferirNoBanco() {
    setBaixando(true);
    try { if (await conferirBoletoNoBanco(conta.id)) { router.refresh(); onAlterada?.(); } } finally { setBaixando(false); }
  }
  /** Abre o modal da ação (`recebimentoId`: o recebimento já escolhido no Estornar) */
  function abrir(acao: AcaoContaReceber, opcoes: { recebimentoId?: string } = {}) {
    if (acao === "estornar") setEstornoInicial(opcoes.recebimentoId ?? null);
    // Informar recebimento e Editar são painéis empilhados (como no Conta Azul), não modais
    if (acao === "receber" || acao === "editar") { if (onPainel) onPainel(acao); else ctlPainel.abrir(acao); return; }
    setModal(acao);
  }

  /** "Confirmar recebimento" / "Confirmar e emitir recibo" do painel: grava e volta um nível */
  const boletoCancelado = useRef<string | null>(null);
  async function confirmarRecebimento(d: DadosInformar, { emitirRecibo }: { emitirRecibo: boolean }): Promise<string | null> {
    // A aba do recibo abre já no clique (o navegador bloqueia a que abre depois da resposta)
    const janela = emitirRecibo ? window.open("", "_blank") : null;
    if (d.cancelarBoleto && boletoCancelado.current !== conta.id) {
      const b = await cancelarBoletoAntes(conta.id);
      if (b.situacao === "erro") { janela?.close(); return `${MSG_BOLETO_AO_RECEBER.falhou} ${b.motivo}`; }
      if (b.situacao === "pago") {
        // O banco já recebeu por este boleto e a conta foi baixada por ele: lançar de novo dobraria o recebimento
        janela?.close(); toast(b.motivo, "info", undefined, 9000); ctlPainel.fechar();
        depoisDoVoltar(() => router.refresh()); onAlterada?.();
        return null;
      }
      // Se o lançamento falhar daqui em diante, a nova tentativa não cancela de novo
      boletoCancelado.current = conta.id;
    }
    const e = await enviar(`/api/contas-receber/${conta.id}/recebimentos`, "POST", {
      valor: d.valor, data: d.data, formaPagamento: d.formaPagamento, comentario: d.comentario,
      juros: d.juros, multa: d.multa, desconto: d.desconto, tarifa: d.tarifa,
      // Só se mudou (a conta bancária da conta vale por padrão; inativa não é escolha nova)
      ...(d.contaBancariaId !== (conta.contaBancariaId ?? "") && { contaBancariaId: d.contaBancariaId || null }),
    });
    if (e) { janela?.close(); return e; }
    const parcial = !quitaConta(conta, d.valor);
    const falta = formatarMoeda(Math.round((saldoDaConta(conta) - d.valor) * 100) / 100);
    toast(parcial ? `Recebimento parcial de ${formatarMoeda(d.valor)} em ${conta.numero}. Falta ${falta}.` : `${conta.numero} recebida.`, "sucesso");
    if (janela) janela.location.href = hrefRecibo(conta.id);
    ctlPainel.fechar();
    depoisDoVoltar(() => router.refresh()); onAlterada?.();
    return null;
  }

  const modais = (
    <>
      {/* Enviar cobrança: um item só no menu (como no Conta Azul); aqui se escolhe o canal */}
      <Modal aberto={modal === "cobrar"} onFechar={fechar} titulo="Enviar cobrança" tamanho="sm">
        <div className="space-y-2" data-escolher-canal>
          <button type="button" onClick={() => setModal("whatsapp")} disabled={!conta.whatsapp} data-canal="whatsapp" className={CANAL_COBRANCA}>
            <MessageSquare className="w-5 h-5 shrink-0 text-acento" aria-hidden />
            <span className="min-w-0"><span className="block text-sm font-semibold text-ink">WhatsApp</span><span className="block text-xs text-ink-muted truncate">{conta.whatsapp || "Sem WhatsApp no cadastro do cliente"}</span></span>
          </button>
          <button type="button" onClick={() => setModal("email")} disabled={!conta.email} data-canal="email" className={CANAL_COBRANCA}>
            <Mail className="w-5 h-5 shrink-0 text-acento" aria-hidden />
            <span className="min-w-0"><span className="block text-sm font-semibold text-ink">E-mail</span><span className="block text-xs text-ink-muted truncate">{conta.email || "Sem e-mail no cadastro do cliente"}</span></span>
          </button>
        </div>
        <div className="flex justify-end mt-4"><Button variant="secondary" onClick={fechar}>Cancelar</Button></div>
      </Modal>

      {/* Cobrança: WhatsApp */}
      <Modal aberto={modal === "whatsapp"} onFechar={fechar} titulo="Enviar cobrança por WhatsApp" tamanho="sm">
        <p className="text-sm text-ink-muted mb-2">Prévia da mensagem para <strong>{conta.clienteNome}</strong>:</p>
        <div className="bg-surface-alt rounded-lg p-3 text-sm text-ink whitespace-pre-wrap">{msg}</div>
        {semFormaDePagar && <SemFormaDePagar />}
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="secondary" onClick={fechar}>Cancelar</Button>
          <Button onClick={() => { registrarCobranca("whatsapp"); window.open(whatsappLink(conta.whatsapp, msg), "_blank"); fechar(); }}><MessageCircle className="w-4 h-4" /> Abrir WhatsApp</Button>
        </div>
      </Modal>

      {/* Cobrança: e-mail */}
      <Modal aberto={modal === "email"} onFechar={fechar} titulo="Enviar cobrança por e-mail" tamanho="sm">
        {/* Com o e-mail da empresa configurado, o "Enviar" manda pelo sistema (prova 22/12, como no Conta Azul); o
            "Abrir e-mail" continua para quem prefere mandar do próprio e-mail */}
        {conta.remetente?.emailAtivo ? (
          <div className="space-y-2" data-cobranca-email-sistema>
            <p className="text-sm text-ink">Para <strong>{conta.email}</strong> e os e-mails de cobrança do cliente.</p>
            <p className="text-sm text-ink-muted">{MSG_COBRANCA_EMAIL.modelo(vencida)}</p>
            {erroEmail && <p ref={aVista} className="text-sm text-atrasado" role="alert" data-erro-cobranca-email>{erroEmail}</p>}
          </div>
        ) : (
          <>
            <p className="text-sm text-ink-muted mb-2">Prévia para <strong>{conta.email}</strong>:</p>
            <div className="bg-surface-alt rounded-lg p-3 text-sm text-ink whitespace-pre-wrap">{msg}</div>
            {semFormaDePagar && <SemFormaDePagar />}
          </>
        )}
        <div className="flex flex-wrap justify-end gap-2 mt-4">
          <Button variant="secondary" onClick={fechar}>Cancelar</Button>
          <Button variant={conta.remetente?.emailAtivo ? "secondary" : undefined} onClick={() => { registrarCobranca("email"); window.location.href = `mailto:${conta.email}?subject=${encodeURIComponent(`Pendência financeira — ${conta.numero}`)}&body=${encodeURIComponent(msg)}`; fechar(); }} data-abrir-email><Mail className="w-4 h-4" /> Abrir e-mail</Button>
          {conta.remetente?.emailAtivo && <Button loading={enviandoEmail} onClick={enviarCobrancaEmail} data-enviar-cobranca-email><Send className="w-4 h-4" /> Enviar</Button>}
        </div>
      </Modal>

      {/* Boleto: integração não configurada */}
      <Modal aberto={modal === "boletoConfig"} onFechar={fechar} titulo="Emitir boleto" tamanho="sm">
        <p className="text-sm text-ink-muted">Nenhum banco de boleto ligado. Ligue o Banco Inter ou o Itaú em Configurações › Integrações bancárias.</p>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="secondary" onClick={fechar}>Fechar</Button>
          <LinkSePode semAcesso={null} href={hrefSecaoConfig("banco-inter")} className="inline-flex items-center gap-2 bg-primary-500 hover:bg-primary-600 text-white px-4 py-2.5 rounded-lg text-sm font-semibold"><Settings className="w-4 h-4" /> Configurar</LinkSePode>
        </div>
      </Modal>

      <Modal aberto={modal === "boletoEmitir"} onFechar={fechar} titulo={conta.boletoStatus === "VENCIDO" || conta.boletoStatus === "CANCELADO" ? "Emitir segunda via" : "Emitir boleto"}>
        <EmitirBoleto conta={conta} onEmitido={(b) => { setBoleto(b); setModal("boletoEmitido"); router.refresh(); onAlterada?.(); }} onEspera={() => { fechar(); router.refresh(); onAlterada?.(); }} />
      </Modal>
      <Modal aberto={modal === "boletoEmitido"} onFechar={fechar} titulo="Boleto">
        <BoletoEmitido conta={conta} boleto={boleto} onAlterado={pronto} />
      </Modal>

      {/* PR B: o "Informar recebimento" do Conta Azul, empilhado por cima do detalhe (Cancelar volta um nível) */}
      {!onPainel && conta.id && (
        <PainelInformar aberto={ctlPainel.atual === "receber"} tipo="receita" numero={conta.numero} valorParcela={conta.valor} saldo={saldoDaConta(conta)}
          inicial={{ formaPagamento: conta.formaPagamento ?? null, contaBancariaId: contaSugerida(conta) }}
          boletoValendo={boletoAindaVale(conta)}
          motivoValor={(v) => motivoValorRecebimento(conta, v) ?? motivoParcialComBoleto(conta, v)}
          motivoRecibo={(quita) => (quita ? null : "O recibo sai quando a conta fica toda recebida. Confirme o recebimento parcial e emita o recibo depois.")}
          anexos={<AnexosDaConta contaId={conta.id} />}
          vencimento={conta.dataVencimento ? chaveDiaCivil(conta.dataVencimento) : null} encargosPadrao={encargosPadrao} descontoAteVencer={(conta.valorRecebido ?? 0) > 0 ? null : conta.descontoAntecipado}
          {...blocosInformar} onCancelar={ctlPainel.fechar} onConfirmar={confirmarRecebimento} />
      )}
      <Modal aberto={modal === "parcelar"} onFechar={fechar} titulo={`Parcelar ${conta.numero}`} tamanho="lg">
        <ParcelarConta conta={conta} onPronto={pronto} onCancelar={fechar} />
      </Modal>
      {/* PR B2: o "Editar lançamento" do Conta Azul, empilhado por cima do detalhe (Voltar volta um nível). Monta só
          aberto: cada vez que abre, começa da conta como está */}
      {!onPainel && conta.id && ctlPainel.atual === "editar" && conta.baixaConciliadaId && (
        <EditarConciliadaDaConta lado="receber" conta={{ id: conta.id, numero: conta.numero, descricao: conta.descricao }} baixaId={conta.baixaConciliadaId}
          onFechar={ctlPainel.fechar} onAlterada={() => { depoisDoVoltar(() => router.refresh()); onAlterada?.(); }} onExcluida={excluida} />
      )}
      {!onPainel && conta.id && ctlPainel.atual === "editar" && !conta.baixaConciliadaId && (
        <EditarCobranca conta={conta} categorias={categorias} onPronto={pronto} onCancelar={ctlPainel.fechar}
          naoReceber={quitada ? "fechada" : regras.naoReceber}
          onSalvoInformar={() => { ctlPainel.abrir("receber"); router.refresh(); onAlterada?.(); }}
          naoRenegociar={regras.naoRenegociar} onRenegociar={() => setModal("renegociar")} />
      )}
      <Modal aberto={modal === "cancelar"} onFechar={fechar} titulo={`Cancelar ${conta.numero}`} tamanho="sm">
        <CancelarConta conta={conta} onPronto={pronto} onCancelar={fechar} />
      </Modal>
      <Modal aberto={modal === "excluir"} onFechar={fechar} titulo={`Excluir ${conta.numero}`} tamanho={conta.recorrenciaId ? "md" : "sm"} folha={!!conta.recorrenciaId}>
        {/* A que se repete pergunta o alcance, na mesma janela do Extrato, da Competência e do pagar */}
        {conta.recorrenciaId ? <ExcluirParcelado lado="receber" contaId={conta.id} inteiro onPronto={excluida} onCancelar={fechar} />
          : <ExcluirConta conta={conta} onPronto={excluida} onCancelar={fechar} />}
      </Modal>
      <Modal aberto={modal === "excluirLancamento"} onFechar={fechar} titulo={`Excluir lançamento${conta.lancamentoNumero || !ehParcela ? ` ${conta.lancamentoNumero ?? conta.numero}` : " parcelado"}`} folha>
        <ExcluirParcelado lado="receber" contaId={conta.lancamentoId ?? conta.id} inteiro onPronto={excluida} onCancelar={fechar} />
      </Modal>
      {/* Marcar perda: do menu (Voltar fecha) ou de dentro do "Editar" (Voltar retorna ao Editar); reverter, do Editar */}
      {/* Marcar e reverter perda abrem também de dentro do Editar: no corpo da página, ficam por cima do painel dele */}
      {modal === "perda" && createPortal(
        <Modal aberto={modal === "perda"} onFechar={fechar} titulo={`Marcar ${conta.numero} como perda`} tamanho="sm">
          <MarcarPerda conta={conta} onPronto={pronto} onCancelar={fechar} />
        </Modal>,
        document.body)}
      {modal === "reverterPerda" && createPortal(
        <Modal aberto={modal === "reverterPerda"} onFechar={fechar} titulo={`Reverter perda — ${conta.numero}`}>
          <ReverterPerda conta={conta} onPronto={pronto} onCancelar={fechar} />
        </Modal>,
        document.body)}
      <Modal aberto={modal === "estornar"} onFechar={fechar} titulo={`Estornar recebimento — ${conta.numero}`}>
        <EstornarRecebimento conta={conta} inicial={estornoInicial} onPronto={pronto} onCancelar={fechar} />
      </Modal>
      {modal === "renegociar" && <RenegociarCobrancas clienteId={conta.clienteId} clienteNome={conta.clienteNome} iniciais={[conta.id]} onPronto={pronto} onCancelar={fechar} />}
      <Modal aberto={modal === "desfazerReneg"} onFechar={fechar} titulo={`Desfazer renegociação — ${conta.numero}`} tamanho="sm">
        <DesfazerRenegociacao conta={conta} onPronto={pronto} onCancelar={fechar} />
      </Modal>
    </>
  );

  return { abrir, reabrir, abrirBoleto, baixarPdfBoleto, conferirNoBanco, baixando, regras, modais, modal, painel: ctlPainel.atual };
}

/**
 * Ações da conta a receber num menu ⋮ só (o que o status permite; o que não pode aparece apagado com ⓘ
 * dizendo por quê). As regras são as mesmas do servidor: lib/financeiro/conta-receber-gestao.
 *
 * PR 6: o menu segue o do Conta Azul, na ordem e com os nomes dele (Acessar cobrança, Download do boleto, Enviar
 * cobrança, Cancelar cobrança, Informar recebimento, Editar parcela, Marcar como perda, Ver detalhes da parcela, Ver
 * detalhes do lançamento, Excluir parcela, Renegociar), cada um levando à ação que o Frivo já tinha. Depois deles, os
 * que só o Frivo tem. Os modais são os do useAcoesContaReceber (os mesmos do painel "Detalhe do lançamento").
 */
const ATALHO_CARTAO = "flex-1 inline-flex items-center justify-center gap-2 min-h-11 rounded-lg border border-surface-border bg-white text-sm font-medium text-ink";

export function ContaReceberAcoes({ conta, categorias = [], onDetalhes, onAbrirConta, onAlterada, onPainel, noCartao = false }: {
  /** No cartão do celular da conta que venceu ou vence hoje: Receber e Cobrar à vista, embaixo do cartão */
  noCartao?: boolean;
  conta: ContaAcoes; categorias?: Categoria[]; onDetalhes: () => void;
  /** Abre outra conta nos detalhes ("Ver detalhes do lançamento", na parcela) */
  onAbrirConta?: (id: string) => void;
  /** Uma ação mudou a conta */
  onAlterada?: () => void;
  /** "Informar recebimento" e "Editar" abrem o painel da conta (?conta=ID&painel=receber|editar); sem ele, abrem aqui */
  onPainel?: (p: PainelEmpilhado) => void;
}) {
  const { abrir, reabrir, abrirBoleto, baixarPdfBoleto, baixando, regras, modais } = useAcoesContaReceber({ conta, categorias, onAlterada, onPainel });
  const { ehParcela, quitada, boletoEmitido, naoReceber, naoCancelar, naoRecibo, naoPerda, temEstorno, naoEstornar, naoRenegociar, podeDesfazer, podePerdas } = regras;
  // O perfil somente leitura (Contador): só o que consulta (o PDF do boleto já emitido, os detalhes e o recibo)
  const { somenteLeitura } = usePermissoes();

  return (
    <>
      {noCartao && !somenteLeitura && !quitada && !naoReceber && (
        <div className="order-last w-full flex gap-2" data-atalhos-cartao>
          <button type="button" className={ATALHO_CARTAO} onClick={() => abrir("receber")} data-atalho-receber><CheckCircle2 className="w-4 h-4" aria-hidden /> Receber</button>
          {conta.whatsapp && <button type="button" className={ATALHO_CARTAO} onClick={() => abrir("whatsapp")} data-atalho-cobrar><MessageSquare className="w-4 h-4" aria-hidden /> Cobrar</button>}
        </div>
      )}
      <div className={cn("flex items-center justify-end gap-1", noCartao && "shrink-0 -mr-1")}>
        <MenuAcoes ocupado={baixando} largura="min-w-56" semIcones>
          {(f) => somenteLeitura ? (
            <>
              {boletoEmitido && <ItemMenu icone={Download} onClick={() => { f(); baixarPdfBoleto(); }} id="boleto-pdf">Download do boleto</ItemMenu>}
              <ItemMenu icone={Eye} onClick={() => { f(); onDetalhes(); }} id="detalhes">{ehParcela ? "Ver detalhes da parcela" : "Ver detalhes do lançamento"}</ItemMenu>
              {ehParcela && onAbrirConta && (
                <ItemMenu icone={Eye} onClick={() => { f(); onAbrirConta(conta.lancamentoId!); }} id="detalhes-lancamento">Ver detalhes do lançamento</ItemMenu>
              )}
              <ItemMenu icone={Receipt} href={hrefRecibo(conta.id)} novaAba desabilitado={!!naoRecibo} motivo={naoRecibo} id="recibo">Emitir recibo (PDF)</ItemMenu>
            </>
          ) : (
            <>
              {/* Os do Conta Azul, na ordem dele */}
              {(!quitada || boletoEmitido) && (
                <ItemMenu icone={FileText} onClick={() => { f(); abrirBoleto(); }} id="boleto">Acessar cobrança</ItemMenu>
              )}
              <ItemMenu icone={Download} onClick={() => { f(); baixarPdfBoleto(); }} desabilitado={!boletoEmitido} motivo={boletoEmitido ? null : SEM_BOLETO_PARA_BAIXAR} id="boleto-pdf">Download do boleto</ItemMenu>
              {!quitada && (
                <ItemMenu icone={Send} onClick={() => { f(); abrir("cobrar"); }} desabilitado={!conta.whatsapp && !conta.email} motivo={conta.whatsapp || conta.email ? null : SEM_CANAL_DE_COBRANCA} id="cobrar">Enviar cobrança</ItemMenu>
              )}
              <ItemMenu icone={Ban} onClick={() => { f(); abrir("cancelar"); }} desabilitado={!!naoCancelar} motivo={naoCancelar} perigo id="cancelar">Cancelar cobrança</ItemMenu>
              {!quitada && <ItemMenu icone={CheckCircle2} onClick={() => { f(); abrir("receber"); }} desabilitado={!!naoReceber} motivo={naoReceber} id="receber">Informar recebimento</ItemMenu>}
              <ItemMenu icone={Pencil} onClick={() => { f(); abrir("editar"); }} id="editar">{ehParcela ? "Editar parcela" : "Editar lançamento"}</ItemMenu>
              {!quitada && conta.status !== "PARCELADO" && (
                <ItemMenu icone={TrendingDown} onClick={() => { f(); abrir("perda"); }} desabilitado={!!naoPerda} motivo={naoPerda} id="perda">Marcar como perda</ItemMenu>
              )}
              {conta.status === "PERDA" && (
                <ItemMenu icone={RotateCcw} onClick={() => { f(); abrir("reverterPerda"); }} desabilitado={!podePerdas} motivo={podePerdas ? null : SEM_PERMISSAO_PERDAS} id="reverter-perda">Reverter perda</ItemMenu>
              )}
              <ItemMenu icone={Eye} onClick={() => { f(); onDetalhes(); }} id="detalhes">{ehParcela ? "Ver detalhes da parcela" : "Ver detalhes do lançamento"}</ItemMenu>
              {ehParcela && onAbrirConta && (
                <ItemMenu icone={Eye} onClick={() => { f(); onAbrirConta(conta.lancamentoId!); }} id="detalhes-lancamento">Ver detalhes do lançamento</ItemMenu>
              )}
              {/* A cópia abre a Nova receita preenchida (a mesma do Extrato); a parcela copia o lançamento dela */}
              <ItemMenu icone={Copy} href={`/financeiro/contas-receber/nova?clonar=${conta.id}`} onClick={f} id="clonar-lancamento">Clonar lançamento</ItemMenu>
              <ItemExcluir f={f} regras={regras} abrir={abrir} rotulo="Excluir lançamento" />
              {!quitada && conta.status !== "PARCELADO" && (
                <ItemMenu icone={Handshake} onClick={() => { f(); abrir("renegociar"); }} desabilitado={!!naoRenegociar} motivo={naoRenegociar} id="renegociar">Renegociar</ItemMenu>
              )}
              {/* Só o que desfaz o que já foi feito. Parcelar, Conferir boleto no banco, recibo e NF-e ficam no detalhe
                  (Ver detalhes), para o menu ter o tamanho do Conta Azul */}
              {(temEstorno || podeDesfazer || conta.status === "CANCELADO") && <SeparadorMenu />}
              {conta.status === "CANCELADO" && <ItemMenu icone={RotateCcw} onClick={() => { f(); void reabrir(); }} id="reabrir">Reabrir lançamento</ItemMenu>}
              {temEstorno && <ItemMenu icone={Undo2} onClick={() => { f(); abrir("estornar"); }} desabilitado={!!naoEstornar} motivo={naoEstornar} id="estornar">Estornar recebimento</ItemMenu>}
              {podeDesfazer && (
                <ItemMenu icone={Unlink} onClick={() => { f(); abrir("desfazerReneg"); }} desabilitado={!podePerdas} motivo={podePerdas ? null : SEM_PERMISSAO_PERDAS} id="desfazer-renegociacao">Desfazer renegociação</ItemMenu>
              )}
            </>
          )}
        </MenuAcoes>
      </div>
      {modais}
    </>
  );
}

/** O Excluir do menu da linha e do detalhe. Na parcela, sai o lançamento parcelado inteiro (a janela mostra as parcelas e o que impede) */
export function ItemExcluir({ f, regras, abrir, rotulo }: { f: () => void; regras: RegrasContaReceber; abrir: (a: AcaoContaReceber) => void; rotulo: string }) {
  // A renegociação se desfaz: o item fica apagado, dizendo isso
  if (regras.ehParcela && !regras.podeDesfazer) return <ItemMenu icone={Trash2} onClick={() => { f(); abrir("excluirLancamento"); }} perigo id="excluir-lancamento">Excluir lançamento parcelado</ItemMenu>;
  return <ItemMenu icone={Trash2} onClick={() => { f(); abrir("excluir"); }} desabilitado={!!regras.naoExcluir} motivo={regras.naoExcluir} perigo id="excluir">{rotulo}</ItemMenu>;
}

/** Como no Conta Azul, "Download do boleto" fica no menu, apagado enquanto não há boleto */
const SEM_BOLETO_PARA_BAIXAR = "Esta conta não tem boleto emitido.";

/** O recibo (página de impressão, aba nova) */
export const hrefRecibo = (id: string) => `/financeiro/contas-receber/${id}/recibo`;

/**
 * Confere o boleto no banco (situação, baixa do pagamento e códigos que faltavam) e diz o resultado num aviso.
 * Uma só para o menu da conta, a janela do boleto e a gaveta de detalhes. Devolve se a conta mudou.
 */
export async function conferirBoletoNoBanco(id: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/contas-receber/${id}/boleto/situacao`, { method: "POST" });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { toast(d.erro ?? "Não foi possível consultar o banco. Tente de novo.", "erro"); return false; }
    toast(TEXTO_CONFERENCIA[d.conferencia as keyof typeof TEXTO_CONFERENCIA] ?? `Situação no banco: ${d.situacaoBanco ?? "sem informação"}.`, d.conferencia === "PAGO" ? "sucesso" : "info");
    return !!d.mudou;
  } catch { toast("Sem conexão. Tente de novo.", "erro"); return false; }
}

/** Abre o PDF do boleto (vem do Banco Inter pelo nosso servidor). */
export async function abrirPdfBoleto(id: string) {
  try {
    const res = await fetch(`/api/contas-receber/${id}/boleto/pdf`);
    const d = await res.json().catch(() => ({}));
    if (res.ok && d.pdf) {
      // Navegador bloqueia abrir data: em aba nova; vira um arquivo local (blob) antes de abrir
      const blob = await (await fetch(d.pdf)).blob();
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } else toast(d.erro ?? "Não foi possível baixar o boleto. Tente de novo.", "erro");
  } catch { toast("Sem conexão. Tente de novo.", "erro"); }
}

const Erro = ({ texto }: { texto: string }) =>
  texto ? <div role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-conta>{texto}</div> : null;

async function enviar(url: string, method: string, corpo: unknown): Promise<string | null> {
  return (await enviarComResposta(url, method, corpo)).erro;
}

/** O mesmo envio, com o que o servidor respondeu (a edição da repetição conta quantas próximas mudaram) */
async function enviarComResposta(url: string, method: string, corpo: unknown): Promise<{ erro: string | null; dados: Record<string, unknown> }> {
  try {
    const res = await enviarConferindoRepetida(url, corpo as Record<string, unknown>, method);
    const dados = await res.json().catch(() => ({}));
    return res.ok ? { erro: null, dados } : { erro: dados.erro ?? "Não foi possível salvar. Tente de novo.", dados };
  } catch { return { erro: "Sem conexão. Tente de novo.", dados: {} }; }
}

/** A ocorrência da repetição com próximas em aberto: a edição e o cancelamento perguntam o alcance */
const perguntaAlcance = (c: ContaAcoes) => !!c.recorrenciaId && (c.recorrenciaProximas ?? 0) > 0;

/** "Também nas 3 próximas em aberto." no aviso de salvar */
const comProximas = (texto: string, dados: Record<string, unknown>) => {
  const n = Number(dados.proximas ?? 0);
  return n > 0 ? `${texto} Também ${n === 1 ? "na próxima" : `nas ${n} próximas`} em aberto.` : texto;
};

/** "Só esta" ou "Esta e as próximas em aberto" (as recebidas nunca mudam; as datas não vão junto) */
function EscolhaAlcance({ conta, acao, valor, onChange }: { conta: ContaAcoes; acao: "editar" | "cancelar"; valor: Alcance; onChange: (a: Alcance) => void }) {
  const n = conta.recorrenciaProximas ?? 0;
  return (
    <fieldset className="rounded-lg border border-surface-border bg-surface-alt/40 px-3 py-2.5 space-y-2" data-alcance-repeticao>
      <legend className="px-1 text-sm font-medium text-ink">
        {acao === "editar" ? "Aplicar a alteração em" : "Cancelar"}
      </legend>
      {ALCANCES.map((a) => (
        <label key={a} className="flex items-center gap-2 text-sm text-ink cursor-pointer">
          <input type="radio" name={`alcance-${conta.id}`} value={a} checked={valor === a} onChange={() => onChange(a)} data-alcance={a} />
          {ROTULO_ALCANCE[a]}{a === "proximas" && <span className="text-ink-muted">({n} em aberto depois desta)</span>}
        </label>
      ))}
      <p className="text-xs text-ink-muted">
        {acao === "editar" ? "As datas ficam como estão em cada conta. As já recebidas não mudam." : "As já recebidas não mudam."}
      </p>
    </fieldset>
  );
}

/** Salvar a edição: se outra pessoa mudou o mesmo campo enquanto isso, a tela pergunta antes de gravar por cima */
async function salvarEdicao(contaId: string, corpo: Record<string, unknown>): Promise<{ erro: string | null; dados: Record<string, unknown> }> {
  try {
    const res = await gravarConferindoMudanca(`/api/contas-receber/${contaId}`, corpo);
    const dados = await res.json().catch(() => ({}));
    return res.ok ? { erro: null, dados } : { erro: dados.erro ?? "Não foi possível salvar. Tente de novo.", dados };
  } catch { return { erro: "Sem conexão. Tente de novo.", dados: {} }; }
}

/**
 * "Editar lançamento" (PR B2), o painel do Conta Azul (r11, r12) empilhado por cima do detalhe: Informações do lançamento
 * (Cliente, Competência, Descrição, Valor, Recorrente e o "Valor total" grande; Habilitar rateio, Categoria, Centro de
 * custo, Código de referência), Condição de pagamento (Vencimento, Previsão, Forma, Conta de recebimento e, no cartão, o
 * NSU), as abas Observações/Anexo e, do Frivo, o alcance da repetição. A perda fica no menu de ações. Rodapé: Voltar |
 * Outras ações ▾ (Salvar e informar recebimento) | Salvar. As travas (boleto, nota, origem) são as do servidor (travasDaConta, motivoNaoTrocarCliente).
 */
function EditarCobranca({ conta, categorias, onPronto, onCancelar, naoReceber, onSalvoInformar, naoRenegociar, onRenegociar }: {
  conta: ContaAcoes; categorias: Categoria[]; onPronto: () => void;
  /** Voltar, X e Esc: um nível só (para o detalhe ou para a lista) */
  onCancelar: () => void;
  /** Por que não dá para informar recebimento depois de salvar (null = dá) */
  naoReceber: string | null;
  /** "Salvar e informar recebimento": gravou; troca este painel pelo Informar recebimento */
  onSalvoInformar: () => void;
  /** "Renegociar saldo em aberto" (como no Editar parcela do Conta Azul): o motivo de não poder (ou null) e o gatilho */
  naoRenegociar: string | null; onRenegociar: () => void;
}) {
  const regra = { ...conta, notas: conta.notas ?? [], semCliente: !conta.clienteId };
  const travas = travasDaConta(regra);
  const daBaixa = travaDaBaixa(conta);
  const naoTrocarCliente = motivoNaoTrocarCliente(regra);
  const origem = origemComLink(conta);
  const [clienteId, setClienteId] = useState(conta.clienteId);
  const [descricao, setDescricao] = useState(conta.descricao);
  const [categoriaId, setCategoriaId] = useState(conta.categoriaId ?? "");
  // Conta antiga cujo nome não casou com nenhuma categoria: mostra o texto e pede a escolha
  const textoAntigo = !conta.categoriaId && conta.categoria ? conta.categoria : null;
  const [centroCustoId, setCentroCustoId] = useState(conta.centroCustoId ?? "");
  const [forma, setForma] = useState(conta.formaPagamento ?? "");
  const [contaBancariaId, setContaBancariaId] = useState(conta.contaBancariaId ?? "");
  const bancoAntigo = !conta.contaBancariaId && conta.banco ? conta.banco : null;
  const [valor, setValor] = useState<number | null>(conta.valor);
  const [vencimento, setVencimento] = useState(conta.dataVencimento ? chaveDiaCivil(conta.dataVencimento) : "");
  const [observacao, setObservacao] = useState(conta.observacao ?? "");
  const [qtdAnexos, setQtdAnexos] = useState(0);
  const [competencia, setCompetencia] = useState(conta.dataCompetencia ? chaveDiaCivil(conta.dataCompetencia) : "");
  const [codigoReferencia, setCodigoReferencia] = useState(conta.codigoReferencia ?? "");
  const [nsu, setNsu] = useState(conta.nsu ?? "");
  const previsaoAtual = conta.previsaoRecebimento ? chaveDiaCivil(conta.previsaoRecebimento) : "";
  const [previsao, setPrevisao] = useState(previsaoAtual);
  // Rateio: o da conta é a base (mudar o valor leva o rateio junto, na proporção); mexeu nas linhas, elas viram a base
  const rateioOriginal: LinhaRateio[] = (conta.rateio ?? []).map((l) => ({ categoriaId: l.categoriaId, valor: l.valor, percentual: l.percentual, centros: l.centros.map((c) => ({ centroCustoId: c.centroCustoId, valor: c.valor, percentual: c.percentual })) }));
  const tinhaRateio = temRateio(rateioOriginal);
  // O que esta tela abriu: o servidor avisa se outra pessoa mudou o mesmo campo enquanto isso
  const [antes] = useState(() => ({
    clienteId: conta.clienteId, descricao: conta.descricao, valor: conta.valor, dataVencimento: vencimento, formaPagamento: forma, categoriaId, centroCustoId,
    contaBancariaId, observacao, dataCompetencia: competencia, codigoReferencia, nsu, previsaoRecebimento: previsao, rateio: tinhaRateio ? rateioOriginal : null,
  }));
  const [comRateio, setComRateio] = useState(tinhaRateio);
  const [rateioBase, setRateioBase] = useState<BaseRateio>({ linhas: rateioOriginal, total: conta.valor });
  const [mexeuNoRateio, setMexeuNoRateio] = useState(false);
  const linhasRateio = rateioNoTotal(rateioBase, Number(valor) || 0);
  const ligarRateio = (ligar: boolean) => {
    setMexeuNoRateio(true);
    if (ligar) { setRateioBase({ linhas: rateioInicial(Number(valor) || 0, categoriaId || null, centroCustoId || null), total: Number(valor) || 0 }); setComRateio(true); return; }
    const p = principalDoRateio(linhasRateio.filter((l) => l.categoriaId));
    if (p.categoriaId) setCategoriaId(p.categoriaId);
    if (p.centroCustoId) setCentroCustoId(p.centroCustoId);
    setComRateio(false);
  };
  const desligarCom = (l: LinhaRateio) => {
    const p = principalDoRateio([l]);
    setMexeuNoRateio(true); setCategoriaId(p.categoriaId ?? ""); setCentroCustoId(p.centroCustoId ?? ""); setComRateio(false);
  };
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [alcance, setAlcance] = useState<Alcance>("esta");
  // Com alteração não salva, Esc, X e Voltar perguntam "Descartar edições?" (Conta Azul); sem, fecham direto
  const alterado = clienteId !== conta.clienteId || descricao !== conta.descricao || valor !== conta.valor
    || categoriaId !== (conta.categoriaId ?? "") || centroCustoId !== (conta.centroCustoId ?? "") || forma !== (conta.formaPagamento ?? "")
    || contaBancariaId !== (conta.contaBancariaId ?? "") || vencimento !== (conta.dataVencimento ? chaveDiaCivil(conta.dataVencimento) : "")
    || observacao !== (conta.observacao ?? "") || competencia !== (conta.dataCompetencia ? chaveDiaCivil(conta.dataCompetencia) : "")
    || codigoReferencia !== (conta.codigoReferencia ?? "") || nsu !== (conta.nsu ?? "") || previsao !== previsaoAtual
    || comRateio !== tinhaRateio || mexeuNoRateio;
  const formRef = useRef<HTMLDivElement>(null);
  const sair = useDescartarEdicoes(formRef, onCancelar, alterado && !salvando);

  /** Grava (`informar`: o "Salvar e informar recebimento", que abre o Informar no lugar deste painel) */
  async function salvar(informar = false) {
    if (!descricao.trim()) { setErro("Informe a descrição."); return; }
    if (!travas.valor && !(Number(valor) > 0)) { setErro("Informe um valor maior que zero."); return; }
    // Rateio: só vai no corpo quando mudou (sem ele, o servidor leva o rateio da conta para o valor novo, na proporção)
    const enviaRateio = comRateio && (mexeuNoRateio || !tinhaRateio);
    if (enviaRateio) {
      const motivo = motivoRateioInvalido(Number(travas.valor ? conta.valor : valor) || 0, linhasRateio);
      if (motivo) { setErro(motivo); return; }
    }
    setErro(""); setSalvando(true);
    const { erro: e, dados } = await salvarEdicao(conta.id, {
      ...(perguntaAlcance(conta) && { alcance }),
      antes,
      descricao: descricao.trim(),
      ...(!travas.valor && { valor: Number(valor) }),
      ...(!travas.vencimento && { dataVencimento: vencimento || null }),
      ...(!daBaixa && { formaPagamento: forma || null }),
      observacao: observacao.trim() || null,
      // Competência, código e NSU: só se mudaram (como os vínculos abaixo)
      ...(competencia !== (conta.dataCompetencia ? chaveDiaCivil(conta.dataCompetencia) : "") && { dataCompetencia: competencia || null }),
      ...(codigoReferencia.trim() !== (conta.codigoReferencia ?? "") && { codigoReferencia: codigoReferencia.trim() || null }),
      ...(nsu.trim() !== (conta.nsu ?? "") && { nsu: nsu.trim() || null }),
      // Previsão de recebimento (PR 6): só se mudou
      ...(previsao !== previsaoAtual && { previsaoRecebimento: previsao || null }),
      ...(clienteId && clienteId !== conta.clienteId && { clienteId }),
      // Vínculos por ID, só se mudaram (editar outra coisa não apaga o texto antigo de quem não tem vínculo). Com
      // rateio, a categoria e o centro vêm das linhas; desligar o rateio manda os escolhidos
      ...(enviaRateio && { rateio: normalizarRateio(linhasRateio, Number(travas.valor ? conta.valor : valor) || 0) }),
      ...(!comRateio && tinhaRateio && { rateio: null, categoriaId: categoriaId || null, centroCustoId: centroCustoId || null }),
      ...(!comRateio && !tinhaRateio && categoriaId !== (conta.categoriaId ?? "") && { categoriaId: categoriaId || null }),
      ...(!comRateio && !tinhaRateio && centroCustoId !== (conta.centroCustoId ?? "") && { centroCustoId: centroCustoId || null }),
      ...(contaBancariaId !== (conta.contaBancariaId ?? "") && { contaBancariaId: contaBancariaId || null }),
    });
    setSalvando(false);
    if (e) { setErro(e); return; }
    toast(comProximas(`${conta.numero} atualizada.`, dados), "sucesso");
    if (informar) onSalvoInformar(); else onPronto();
  }

  // O NSU é do cartão, como no Conta Azul; o já gravado continua à vista, seja qual for a forma
  const comNsu = forma === "CARTAO" || !!nsu || !!conta.nsu;
  const recorrente = !!(conta.recorrenciaId || conta.recorrenciaNumero || conta.contratoParcela);
  const saldo = saldoDaConta(conta);
  const valorDaConta = Number(travas.valor ? conta.valor : valor) || 0;
  const titulo = conta.lancamentoId && conta.parcelaNumero ? `Editar parcela ${conta.parcelaNumero}/${conta.parcelaTotal ?? "?"}` : "Editar lançamento";
  return (
    <PainelDetalhe aberto onFechar={sair} titulo={titulo} dados={{ "data-painel-editar": "receita" }}
      documento={<span className="font-mono tabular-nums text-ink-muted">{conta.numero}</span>}
      rodape={(
        <>
          <Button variant="secondary" onClick={sair} disabled={salvando} data-voltar-editar>Voltar</Button>
          <div className="flex items-center justify-end gap-2 min-w-0">
            <MenuAcoes rotulo="Outras ações" semIcones largura="min-w-64" classeGatilho={GATILHO_RODAPE_EDITAR} dadosGatilho={{ "data-mais-salvar": "" }}
              gatilho={<><span className="sm:hidden">Mais</span><span className="hidden sm:inline">Outras ações</span> <ChevronDown className="w-4 h-4" /></>}>
              {(f) => (
                <ItemMenu icone={CheckCircle2} onClick={() => { f(); void salvar(true); }} desabilitado={!!naoReceber || salvando} motivo={naoReceber === "fechada" ? "Esta conta não tem o que receber." : naoReceber} id="salvar-informar">
                  Salvar e informar recebimento
                </ItemMenu>
              )}
            </MenuAcoes>
            <Button loading={salvando} onClick={() => void salvar()} data-salvar-conta>Salvar</Button>
          </div>
        </>
      )}>
      <div className="space-y-4" data-editar-conta ref={formRef}>
        <AvisoMesFechado mes={conta.mesFechado} />
        <Erro texto={erro} />
        {/* O alcance vem antes dos campos, como na despesa: diz em quantas contas a alteração entra */}
        {perguntaAlcance(conta) && <EscolhaAlcance conta={conta} acao="editar" valor={alcance} onChange={setAlcance} />}
        <Bloco titulo="Informações do lançamento" dados={{ "data-bloco": "editar-lancamento" }}>
          {/* Como no Conta Azul: cliente, código e competência na mesma linha, com a categoria ao lado; a categoria, o
              centro de custo e a descrição como texto, com o lápis que abre o campo */}
          <div className="flex flex-col-reverse md:flex-row md:items-start gap-4">
            <div className="flex-1 min-w-0 grid grid-cols-2 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)_minmax(0,1fr)_auto_minmax(0,1fr)] gap-x-4 gap-y-3" data-linhas-editar>
              <FormField label="Cliente" dica={naoTrocarCliente ?? undefined} className="col-span-2 lg:col-span-1">
                {naoTrocarCliente
                  ? <p className="text-sm text-ink py-2" data-cliente-leitura>{conta.clienteNome}</p>
                  : (
                    // FIN-23: pesquisa no cadastro (a lista não carrega mais todos os clientes para cada linha)
                    <div data-cliente-select data-sem-aviso><ClienteCombobox value={clienteId} onChange={(id) => setClienteId(id)} initialLabel={conta.clienteNome} /></div>
                  )}
              </FormField>
              <FormField label="Código de referência">
                <Input value={codigoReferencia} onChange={(e) => setCodigoReferencia(e.target.value)} maxLength={60} data-editar-codigo />
              </FormField>
              <FormField label="Data de competência">
                <InputData value={competencia} onChange={setCompetencia} aria-label="Data de competência" />
              </FormField>
              {/* A chave antes da categoria, como na Nova; com o rateio, ela ocupa o lugar das duas e a descrição desce */}
              <div className={cn("col-span-2", !comRateio && "lg:col-span-1")}><ChaveRateio ligada={comRateio} onChange={ligarRateio} /></div>
              {!comRateio && (
                <FormField label="Categoria" dica={AJUDA_CATEGORIA} className="col-span-2 lg:col-span-1">
                  {/* Só ativas para nova escolha; a categoria atual segue visível mesmo inativa */}
                  <CampoLapis rotulo="Categoria" texto={conta.categoriaId ? categorias.find((c) => c.id === conta.categoriaId)?.nome ?? conta.categoria : null}>
                    <SeletorCategoria tipo="RECEITA" itens={categorias} valor={categoriaId} vazio={textoAntigo ? "Escolha a categoria…" : ""} onChange={setCategoriaId} />
                  </CampoLapis>
                  {textoAntigo && !categoriaId && (
                    <p className="text-xs text-atencao-texto mt-1" data-categoria-antiga>Categoria antiga: “{textoAntigo}” (sem cadastro). Escolha uma categoria para ligar esta conta.</p>
                  )}
                </FormField>
              )}
              <FormField label="Descrição" required className="col-span-2 lg:col-span-1">
                <CampoLapis rotulo="Descrição" texto={conta.descricao}>
                  <Input value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={500} aria-label="Descrição" />
                </CampoLapis>
              </FormField>
              {!comRateio && (
                <FormField label="Centro de custo" dica={AJUDA_CENTRO}>
                  <CampoLapis rotulo="Centro de custo" texto={conta.centroCustoNome}>
                    <SeletorCadastro entidade="centros-custo" valor={centroCustoId} vazio="" onChange={setCentroCustoId} nome="centroCustoId" />
                  </CampoLapis>
                </FormField>
              )}
              <FormField label="Valor" required>
                <InputDinheiro comCaixa valor={valor} onChange={setValor} disabled={!!travas.valor} aria-label="Valor" data-valor-editar />
                {travas.valor && <p className="text-xs text-ink-muted mt-1" data-trava-valor>{travas.valor}</p>}
              </FormField>
              <FormField label="Origem">
                <p className="text-sm py-2" data-origem-leitura>
                  {origem ? <LinkSePode href={origem.href} className="text-acento hover:underline inline-flex items-center gap-1">{origem.rotulo} <ExternalLink className="w-3 h-3" aria-hidden /></LinkSePode> : <span className="text-ink-muted">Lançamento manual</span>}
                </p>
              </FormField>
              <FormField label="Recorrente"><p className="text-sm text-ink py-2" data-campo-recorrente>{recorrente ? "Sim" : "Não"}</p></FormField>
            </div>
            <div data-valor-total-editar><ValorGrande rotulo="Valor total" valor={valorDaConta} />
              {saldo > 0 && !naoRenegociar && (
                <button type="button" onClick={onRenegociar} className="mt-1 text-sm font-medium text-acento hover:text-acento-hover text-left" data-renegociar-saldo>Renegociar saldo em aberto ({formatarMoeda(saldo)})</button>
              )}
            </div>
          </div>
        </Bloco>
        {comRateio && (
          <Bloco titulo="Informações de categoria e centro de custo" dados={{ "data-bloco": "editar-rateio" }}>
            <BlocoRateio compacto tipoCategoria="RECEITA" total={valorDaConta} linhas={linhasRateio} categorias={categorias}
              onChange={(ls) => { setMexeuNoRateio(true); setRateioBase({ linhas: ls, total: valorDaConta }); }} onDesligar={desligarCom} />
          </Bloco>
        )}
        <Bloco titulo="Condição de pagamento" dados={{ "data-bloco": "editar-condicao" }}>
          <div className={cn("grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3", comNsu ? "lg:grid-cols-5" : "lg:grid-cols-4")}>
            <FormField label="Vencimento">
              <InputData value={vencimento} onChange={setVencimento} disabled={!!travas.vencimento} aria-label="Vencimento" />
              {travas.vencimento && <p className="text-xs text-ink-muted mt-1" data-trava-vencimento>{travas.vencimento}</p>}
            </FormField>
            {/* Junto do vencimento, como no Conta Azul */}
            <FormField label="Previsão de recebimento" dica="A data em que o cliente disse que paga. Não muda o vencimento, a situação da conta nem os juros do boleto.">
              <div data-editar-previsao><InputData value={previsao} onChange={setPrevisao} aria-label="Previsão de recebimento" /></div>
            </FormField>
            {daBaixa ? (
              <p className="text-sm text-ink-muted sm:col-span-2 self-center" data-trava-baixa>{daBaixa}</p>
            ) : (<>
            <FormField label="Forma de pagamento">
              <Select value={forma} onChange={(e) => setForma(e.target.value)} aria-label="Forma de pagamento">
                <option value=""></option>
                {Object.entries(LABELS_FORMA_PAGAMENTO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </FormField>
            <FormField label="Conta de recebimento" dica="Onde o dinheiro entra. Cadastre em Financeiro › Contas bancárias.">
              <SeletorCadastro entidade="contas-bancarias" valor={contaBancariaId} vazio={bancoAntigo ? "Escolha a conta…" : ""} onChange={setContaBancariaId} nome="contaBancariaId" />
              {bancoAntigo && !contaBancariaId && <p className="text-xs text-ink-muted mt-1" data-banco-antigo>Banco informado antes: “{bancoAntigo}”.</p>}
            </FormField>
            </>)}
            {comNsu && (
              <FormField label="NSU">
                <Input value={nsu} onChange={(e) => setNsu(e.target.value)} maxLength={40} data-editar-nsu />
              </FormField>
            )}
          </div>
          {/* Observações e Anexo no pé do mesmo cartão, como na Nova, na despesa e no Conta Azul. Os anexos são gravados
              na hora (adicionar e [x]); Salvar e Voltar valem para os campos */}
          <div data-bloco="observacoes">
            <AbasObservacoesAnexo qtdAnexos={qtdAnexos}
              observacoes={<FormField label="Observações" rotuloOculto><Textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} rows={3} maxLength={2000} /></FormField>}
              anexo={<AnexosDaConta contaId={conta.id} onQuantidade={setQtdAnexos} />} />
          </div>
        </Bloco>
      </div>
    </PainelDetalhe>
  );
}

const GATILHO_RODAPE_EDITAR = "inline-flex items-center gap-1.5 px-3 sm:px-4 py-2.5 rounded-lg text-sm font-semibold bg-white border border-surface-border text-ink hover:bg-surface-alt whitespace-nowrap";

function ParcelarConta({ conta, onPronto, onCancelar }: { conta: ContaAcoes; onPronto: () => void; onCancelar: () => void }) {
  const [plano, setPlano] = useState<ParcelaPlano[]>([]);
  const [motivo, setMotivo] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  async function parcelar() {
    if (motivo) { setErro(motivo); return; }
    setErro(""); setSalvando(true);
    const e = await enviar(`/api/contas-receber/${conta.id}/parcelar`, "POST", { parcelas: plano });
    setSalvando(false);
    if (e) { setErro(e); return; }
    toast(`${conta.numero} dividida em ${plano.length} parcelas.`, "sucesso");
    onPronto();
  }
  return (
    <div className="space-y-4" data-parcelar-conta>
      <Erro texto={erro} />
      <p className="text-sm text-ink-muted">
        <strong className="text-ink">{conta.clienteNome}</strong> · {formatarMoeda(conta.valor)}. Cada parcela vira uma cobrança, com vencimento e boleto próprios.
      </p>
      <EditorParcelas total={conta.valor} primeiroVencimento={conta.dataVencimento ? chaveDiaCivil(conta.dataVencimento) : null}
        onChange={(p, m) => { setPlano(p); setMotivo(m); }} />
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="secondary" onClick={onCancelar} disabled={salvando}>Voltar</Button>
        <Button loading={salvando} onClick={parcelar} disabled={!!motivo} data-confirmar-parcelar><Split className="w-4 h-4" /> Parcelar em {plano.length}×</Button>
      </div>
    </div>
  );
}

function CancelarConta({ conta, onPronto, onCancelar }: { conta: ContaAcoes; onPronto: () => void; onCancelar: () => void }) {
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [alcance, setAlcance] = useState<Alcance>("esta");
  async function cancelar() {
    if (motivo.trim().length < 3) { setErro("Informe o motivo do cancelamento."); return; }
    setErro(""); setSalvando(true);
    const { erro: e, dados } = await enviarComResposta(`/api/contas-receber/${conta.id}`, "PUT", {
      status: "CANCELADO", motivoCancelamento: motivo.trim(), ...(perguntaAlcance(conta) && { alcance }),
    });
    setSalvando(false);
    if (e) { setErro(e); return; }
    toast(comProximas(`${conta.numero} cancelada.`, dados), "sucesso");
    onPronto();
  }
  return (
    <div className="space-y-4" data-cancelar-conta>
      <Erro texto={erro} />
      <p className="text-sm text-ink-muted">A conta sai dos valores a receber. O registro e o histórico ficam.</p>
      <FormField label="Motivo" required><Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={500} placeholder="Ex.: serviço não realizado, cobrança em duplicidade" aria-label="Motivo" /></FormField>
      {perguntaAlcance(conta) && <EscolhaAlcance conta={conta} acao="cancelar" valor={alcance} onChange={setAlcance} />}
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="secondary" onClick={onCancelar} disabled={salvando}>Voltar</Button>
        <Button variant="danger" loading={salvando} onClick={cancelar} data-confirmar-cancelar><Ban className="w-4 h-4" /> Cancelar conta</Button>
      </div>
    </div>
  );
}

function ExcluirConta({ conta, onPronto, onCancelar }: { conta: ContaAcoes; onPronto: () => void; onCancelar: () => void }) {
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  async function excluir() {
    setErro(""); setSalvando(true);
    const e = await enviar(`/api/contas-receber/${conta.id}`, "DELETE", { motivo: motivo.trim() || undefined });
    setSalvando(false);
    if (e) { setErro(e); return; }
    toast(`${conta.numero} excluída.`, "sucesso");
    onPronto();
  }
  return (
    <div className="space-y-4" data-excluir-conta>
      <Erro texto={erro} />
      <p className="text-sm text-ink">
        <strong>{conta.descricao}</strong> · {formatarMoeda(conta.valor)}
      </p>
      <p className="text-sm text-ink-muted">A conta sai da lista e dos totais. O registro e o histórico ficam guardados.</p>
      <FormField label="Motivo"><Input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} placeholder="Opcional" aria-label="Motivo" /></FormField>
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="secondary" onClick={onCancelar} disabled={salvando}>Voltar</Button>
        <Button variant="danger" loading={salvando} onClick={excluir} data-confirmar-excluir><Trash2 className="w-4 h-4" /> Excluir</Button>
      </div>
    </div>
  );
}

/**
 * Marcar como perda (inadimplência): o que falta receber sai do a receber e vira perda. O já recebido
 * continua recebido; a nota fiscal não é cancelada. Volta atrás por "Reverter perda".
 */
/** Marcar como perda: o detalhe da conta e a tela de Inadimplentes (C4) usam */
export function MarcarPerda({ conta, onPronto, onCancelar }: {
  conta: Pick<ContaAcoes, "id" | "numero" | "status" | "valor" | "valorRecebido">; onPronto: () => void; onCancelar: () => void;
}) {
  const saldo = saldoDaConta(conta);
  const recebido = conta.valorRecebido ?? 0;
  const [motivo, setMotivo] = useState("");
  const [comMotivo, setComMotivo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  async function marcar() {
    setErro(""); setSalvando(true);
    const e = await enviar(`/api/contas-receber/${conta.id}/perda`, "POST", { motivo: motivo.trim() || undefined });
    setSalvando(false);
    if (e) { setErro(e); return; }
    toast(`${conta.numero}: perda de ${formatarMoeda(saldo)} registrada.`, "sucesso");
    onPronto();
  }
  return (
    <div className="space-y-4" data-marcar-perda>
      <Erro texto={erro} />
      {/* Como no Conta Azul: só confirma, com o texto do que acontece; o motivo é opcional e abre no link */}
      <p className="text-sm text-ink" data-texto-perda>
        <strong className="tabular-nums" data-valor-perda-modal>{formatarMoeda(saldo)}</strong> saem do a receber e passam a perda.
        {recebido > 0 && <> O valor já recebido, <strong className="tabular-nums">{formatarMoeda(recebido)}</strong>, continua recebido.</>}
        {" "}A nota fiscal continua emitida.
        {" "}<Dica rotulo="Perda" texto="Para quando o cliente não vai pagar (falência, acordo perdido, valor pequeno demais para cobrar). Se houver pagamento depois, a ação é Reverter perda." />
      </p>
      {!comMotivo && (
        <button type="button" onClick={() => setComMotivo(true)} className="text-sm font-medium text-acento hover:underline" data-adicionar-motivo>Adicionar motivo</button>
      )}
      {comMotivo && <FormField label="Motivo" hint="Opcional. Fica no histórico da conta.">
        <Textarea autoFocus value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={500} placeholder="Ex.: cliente faliu; sem retorno há 6 meses" aria-label="Motivo da perda" />
      </FormField>}
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="secondary" onClick={onCancelar} disabled={salvando}>Voltar</Button>
        <Button variant="danger" loading={salvando} onClick={marcar} data-confirmar-perda><TrendingDown className="w-4 h-4" /> Marcar como perda</Button>
      </div>
    </div>
  );
}

/** Onde o dinheiro entra: a conta da cobrança; sem ela, ou se foi encerrada, a padrão */
const contaSugerida = (c: ContaAcoes) => (c.contaBancariaInativa ? "" : c.contaBancariaId) || c.contaPadraoId || "";

/** Reverter perda: volta a receber, ou o cliente pagou (registra o recebimento da recuperação) */
function ReverterPerda({ conta, onPronto, onCancelar }: { conta: ContaAcoes; onPronto: () => void; onCancelar: () => void }) {
  const perdido = Number(conta.valorPerda ?? 0) || Math.max(0, Math.round((conta.valor - (conta.valorRecebido ?? 0)) * 100) / 100);
  const [modo, setModo] = useState<"REABRIR" | "RECUPERAR">("RECUPERAR");
  const [valor, setValor] = useState<number | null>(perdido);
  const [data, setData] = useState(chaveHojeBR());
  const [forma, setForma] = useState(conta.formaPagamento ?? "");
  const [contaBancariaId, setContaBancariaId] = useState(contaSugerida(conta));
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const v = Number(valor);
  const parcial = modo === "RECUPERAR" && v > 0 && Math.round(v * 100) < Math.round(perdido * 100);
  const invalido = modo === "RECUPERAR" ? (!(v > 0) ? "Informe o valor recebido." : Math.round(v * 100) > Math.round(perdido * 100) ? `O valor passa do que estava perdido (${formatarMoeda(perdido)}).` : null) : null;

  async function reverter() {
    if (modo === "RECUPERAR" && !data) { setErro("Informe a data do recebimento."); return; }
    if (invalido) { setErro(invalido); return; }
    const semConta = modo === "RECUPERAR" ? motivoSemConta("receber", contaBancariaId) : null;
    if (semConta) { setErro(semConta); return; }
    setErro(""); setSalvando(true);
    const e = await enviar(`/api/contas-receber/${conta.id}/perda/reverter`, "POST", {
      modo, motivo: motivo.trim() || null,
      ...(modo === "RECUPERAR" && {
        valor: v, data, formaPagamento: forma || null,
        ...(contaBancariaId !== (conta.contaBancariaId ?? "") && { contaBancariaId: contaBancariaId || null }),
      }),
    });
    setSalvando(false);
    if (e) { setErro(e); return; }
    toast(modo === "RECUPERAR" ? `${conta.numero}: recuperação de ${formatarMoeda(v)} registrada.` : `${conta.numero} voltou a receber.`, "sucesso");
    onPronto();
  }
  const opcao = (m: typeof modo, titulo: string, texto: string) => (
    <label className={`flex items-start gap-2 rounded-lg border p-3 cursor-pointer ${modo === m ? "border-primary-300 bg-primary-50" : "border-surface-border"}`}>
      <input type="radio" name="modo-reverter" checked={modo === m} onChange={() => setModo(m)} className="mt-1 accent-primary-600" data-modo-reverter={m} />
      <span><span className="block text-sm font-semibold text-ink">{titulo}</span><span className="block text-xs text-ink-muted">{texto}</span></span>
    </label>
  );
  return (
    <div className="space-y-4" data-reverter-perda>
      <Erro texto={erro} />
      <p className="text-sm text-ink-muted"><strong className="text-ink">{conta.clienteNome}</strong> · perda de <strong className="text-ink">{formatarMoeda(perdido)}</strong></p>
      <div className="grid gap-2 sm:grid-cols-2">
        {opcao("RECUPERAR", "O cliente pagou", "Registra o recebimento; o que faltar continua como perda.")}
        {opcao("REABRIR", "Voltar a cobrar", "Volta para o a receber, sem recebimento.")}
      </div>
      {modo === "RECUPERAR" && (
        <>
          <FormGrid>
            <FormField label="Valor recebido" required dica="Menos que o perdido: o restante continua como perda.">
              <InputDinheiro valor={valor} onChange={setValor} aria-label="Valor recebido" data-valor-recuperado />
            </FormField>
            <FormField label="Data do recebimento" required><InputData value={data} onChange={setData} aria-label="Data do recebimento" /></FormField>
          </FormGrid>
          {parcial && !invalido && <p className="text-sm text-atencao-texto" data-aviso-parcial>Continuam como perda <strong>{formatarMoeda(Math.round((perdido - v) * 100) / 100)}</strong>.</p>}
          {invalido && valor != null && <p role="alert" className="text-sm text-atrasado-texto" data-invalido-recuperacao>{invalido}</p>}
          <FormGrid>
            <FormField label="Forma de pagamento">
              <Select value={forma} onChange={(e) => setForma(e.target.value)} aria-label="Forma de pagamento">
                <option value="">Não informada</option>
                {Object.entries(LABELS_FORMA_PAGAMENTO).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </Select>
            </FormField>
            <CampoContaBancaria lado="receber" valor={contaBancariaId} onChange={setContaBancariaId} />
          </FormGrid>
        </>
      )}
      <FormField label="Comentário" dica="Fica na linha do tempo da conta."><Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={500} aria-label="Comentário" /></FormField>
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="secondary" onClick={onCancelar} disabled={salvando}>Voltar</Button>
        <Button loading={salvando} onClick={reverter} disabled={!!invalido} data-confirmar-reverter>
          <RotateCcw className="w-4 h-4" /> {modo === "RECUPERAR" ? "Registrar recuperação" : "Voltar a cobrar"}
        </Button>
      </div>
    </div>
  );
}

interface RecebimentoLista {
  id: string; valor: number; data: string; origem: string; formaPagamento: string | null; usuario: string | null; estornadoEm: string | null;
}

/**
 * Estornar recebimento (baixa informada errada): escolhe qual — ou a baixa antiga, de antes do histórico —
 * e o motivo. O valor volta a faltar; o estorno fica riscado no histórico. O pago pelo boleto não se estorna aqui.
 */
function EstornarRecebimento({ conta, inicial, onPronto, onCancelar }: {
  conta: ContaAcoes; onPronto: () => void; onCancelar: () => void;
  /** O recebimento escolhido na linha do painel (Ações › Estornar recebimento) */
  inicial?: string | null;
}) {
  const [lista, setLista] = useState<RecebimentoLista[] | null>(null);
  const [escolhido, setEscolhido] = useState<string>("");
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const antiga = temBaixaAntiga(conta);
  useEffect(() => {
    let vivo = true;
    fetch(`/api/contas-receber/${conta.id}/recebimentos`).then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: RecebimentoLista[]) => {
        if (!vivo) return;
        const ativos = d.filter((r) => !r.estornadoEm);
        setLista(ativos);
        // O da linha do painel, se dá para estornar; senão, um só que dá para estornar já vem escolhido
        const podem = ativos.filter((r) => !motivoNaoEstornar(conta, r));
        if (inicial && podem.some((r) => r.id === inicial)) setEscolhido(inicial);
        else if (podem.length === 1 && !antiga) setEscolhido(podem[0].id);
        else if (antiga && ativos.length === 0) setEscolhido("ANTIGA");
      })
      // Falha não é "sem recebimento": sem a lista, nada para estornar aparece
      .catch(() => { if (vivo) setFalhou(true); });
    return () => { vivo = false; };
  }, [conta.id, tentativa]); // eslint-disable-line react-hooks/exhaustive-deps

  const valorEscolhido = escolhido === "ANTIGA" ? conta.valor : lista?.find((r) => r.id === escolhido)?.valor ?? 0;
  // Conciliado com o extrato do banco: o servidor recusa e a tela oferece "Desfazer conciliação e estornar"
  const [conciliado, setConciliado] = useState<BloqueioConciliado | null>(null);
  async function estornar(desfazerConciliacao = false) {
    if (!escolhido) { setErro("Escolha o recebimento a estornar."); return; }
    const inv = motivoTextoInvalido(motivo, "o motivo do estorno");
    if (inv) { setErro(inv); return; }
    setErro(""); setSalvando(true);
    const { erro: e, dados } = await enviarComResposta(`/api/contas-receber/${conta.id}/recebimentos/estornar`, "POST", {
      ...(escolhido !== "ANTIGA" && { recebimentoId: escolhido }), motivo: motivo.trim(), ...(desfazerConciliacao && { desfazerConciliacao: true }),
    });
    setSalvando(false);
    const bloqueio = e ? lerBloqueioConciliado(dados) : null;
    if (bloqueio) { setConciliado(bloqueio); return; }
    if (e) { setErro(e); return; }
    const voltou = desfazerConciliacao ? MSG_LINHA_VOLTOU : "";
    const falta = lista?.find((r) => r.id === escolhido)?.origem === RECUPERACAO_POSTERIOR ? "O valor volta para a perda." : "O valor volta a faltar.";
    toast(`Estorno de ${formatarMoeda(valorEscolhido)} em ${conta.numero}.${voltou} ${falta}`, "sucesso");
    onPronto();
  }
  const linha = (id: string, rotulo: string, detalhe: string, valor: number, bloqueio: string | null) => (
    <li key={id}>
      <label className={`flex items-start gap-2 px-3 py-2 ${bloqueio ? "opacity-60 cursor-not-allowed" : "cursor-pointer hover:bg-surface-alt"} ${escolhido === id ? "bg-primary-50" : ""}`} data-opcao-estorno={id}>
        <input type="radio" name="recebimento-estorno" disabled={!!bloqueio} checked={escolhido === id} onChange={() => { setEscolhido(id); setConciliado(null); }} className="mt-1 accent-primary-600" />
        <span className="flex-1 min-w-0">
          <span className="flex justify-between gap-2"><span className="text-sm font-medium text-ink">{rotulo}</span><span className="text-sm font-semibold tabular-nums text-ink">{formatarMoeda(valor)}</span></span>
          <span className="block text-xs text-ink-muted">{detalhe}</span>
          {bloqueio && <span className="block text-xs text-atencao-texto" data-bloqueio-estorno>{bloqueio}</span>}
        </span>
      </label>
    </li>
  );
  return (
    <div className="space-y-4" data-estornar-recebimento>
      <Erro texto={erro} />
      {conciliado && <AvisoConciliado bloqueio={conciliado} acao="estornar" ocupado={salvando} onDesfazer={() => void estornar(true)} />}
      <p className="text-sm text-ink-muted">
        Para desfazer um recebimento informado errado. O valor volta a faltar e o estorno fica no histórico.
        {" "}<Dica rotulo="Estorno" texto="Pago pelo boleto no banco não se estorna aqui: o banco confirmou o pagamento. Se a fatura estava paga, ela volta ao passo anterior." />
      </p>
      {falhou && lista === null ? <ErroAoCarregar compacto oque="os recebimentos" onTentar={() => { setFalhou(false); setTentativa((n) => n + 1); }} />
        : lista === null ? <p className="text-sm text-ink-muted" data-carregando-recebimentos>Carregando recebimentos…</p> : (
        <ul className="border border-surface-border rounded-lg divide-y divide-surface-border overflow-hidden" data-lista-estorno>
          {lista.map((r) => linha(r.id, formatarData(r.data), [ORIGEM_RECEBIMENTO[r.origem] ?? r.origem, r.formaPagamento ? LABELS_FORMA_PAGAMENTO[r.formaPagamento] ?? r.formaPagamento : null, r.usuario].filter(Boolean).join(" · "), r.valor, motivoNaoEstornar(conta, r)))}
          {antiga && lista.length === 0 && linha("ANTIGA", "Baixa antiga", "Recebida antes do histórico de recebimentos.", conta.valor, motivoNaoEstornar(conta))}
          {lista.length === 0 && !antiga && <li><PrimeiraVez compacto frase="Nenhum recebimento para estornar." /></li>}
        </ul>
      )}
      <FormField label="Motivo" required>
        <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={500} placeholder="Ex.: baixa lançada na conta errada; cheque devolvido" aria-label="Motivo do estorno" />
      </FormField>
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="secondary" onClick={onCancelar} disabled={salvando}>Voltar</Button>
        <Button variant="danger" loading={salvando} onClick={() => void estornar()} disabled={!escolhido || !!conciliado} data-confirmar-estorno><Undo2 className="w-4 h-4" /> Estornar {escolhido ? formatarMoeda(valorEscolhido) : ""}</Button>
      </div>
    </div>
  );
}

/** Desfazer a renegociação: a conta nova é cancelada e as cobranças originais voltam a receber */
function DesfazerRenegociacao({ conta, onPronto, onCancelar }: { conta: ContaAcoes; onPronto: () => void; onCancelar: () => void }) {
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  async function desfazer() {
    const inv = motivoTextoDesfazer(motivo);
    if (inv) { setErro(inv); return; }
    setErro(""); setSalvando(true);
    try {
      const res = await fetch(`/api/contas-receber/${conta.id}/renegociacao/desfazer`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ motivo: motivo.trim() }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(d.erro ?? "Não foi possível desfazer. Tente de novo."); return; }
      toast(`Renegociação ${d.numero} desfeita: ${(d.originais as string[]).join(", ")} voltaram a receber.`, "sucesso");
      onPronto();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }
  return (
    <div className="space-y-4" data-desfazer-renegociacao>
      <Erro texto={erro} />
      <p className="text-sm text-ink-muted">
        A renegociação é cancelada e as cobranças originais voltam a receber.
        {" "}<Dica rotulo="Desfazer" texto="Só dá enquanto nenhuma cobrança da renegociação teve recebimento, boleto emitido, perda ou outra renegociação." />
      </p>
      <FormField label="Motivo" required>
        <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={500} placeholder="Ex.: cliente desistiu do acordo; valores errados" aria-label="Motivo" />
      </FormField>
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="secondary" onClick={onCancelar} disabled={salvando}>Voltar</Button>
        <Button variant="danger" loading={salvando} onClick={desfazer} data-confirmar-desfazer><Unlink className="w-4 h-4" /> Desfazer renegociação</Button>
      </div>
    </div>
  );
}

/** A prévia da cobrança sem boleto nem chave PIX: avisa e leva ao campo */
function SemFormaDePagar() {
  return (
    <p className="mt-2 text-sm text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2" role="status" data-sem-forma-de-pagar>
      Mensagem sem forma de pagamento.{" "}
      <LinkSePode semAcesso={null} href={`${hrefSecaoConfig("empresa")}#chave-pix`} className="font-semibold underline">Informar chave PIX</LinkSePode>
    </p>
  );
}

/** O desconto de quem paga até o vencimento (renegociação); depois dele, ou com parte já recebida, não vale */
const descontoCombinado = (c: Pick<ContaAcoes, "descontoAntecipado" | "dataVencimento" | "valorRecebido">) =>
  c.descontoAntecipado && c.dataVencimento && chaveDiaCivil(c.dataVencimento) >= chaveHojeBR() && !(c.valorRecebido ?? 0) ? c.descontoAntecipado : null;

/** Os códigos do boleto emitido: linha digitável, código de barras e o Pix do boleto */
export type CodigosBoleto = { linhaDigitavel: string | null; codigoBarras: string | null; pix: string | null };

export function EmitirBoleto({ conta, onEmitido, onEspera }: {
  conta: ContaAcoes; onEmitido: (b: CodigosBoleto, vencimento: string) => void;
  /** O banco ainda não confirmou (ou a fila está cheia): nada a mostrar, a rotina segue sozinha */
  onEspera?: () => void;
}) {
  // Segunda via (o boleto anterior venceu ou foi cancelado no banco): vencimento já passado vira daqui a 3 dias
  const segundaVia = conta.boletoStatus === "VENCIDO" || conta.boletoStatus === "CANCELADO";
  const [vencimento, setVencimento] = useState(() => {
    const original = conta.dataVencimento ? chaveDiaCivil(conta.dataVencimento) : chaveHojeBR(7);
    return original < chaveHojeBR() ? chaveHojeBR(3) : original;
  });
  const [mensagem, setMensagem] = useState("");
  // O desconto combinado na renegociação já vem no campo, enquanto a conta não venceu
  const [desconto, setDesconto] = useState<number | null>(() => descontoCombinado(conta));
  // Multa e juros: o padrão da empresa; quem tem a permissão muda nesta emissão
  const podeMudarEncargos = usePermissoes().pode("financeiro", "encargosBoleto");
  const [padrao, setPadrao] = useState<Encargos | null>(null);
  const [multa, setMulta] = useState("");
  const [juros, setJuros] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  /** Itaú em modo teste: o banco conferiu e aprovou, sem registrar */
  const [aprovado, setAprovado] = useState("");

  useEffect(() => {
    fetch("/api/configuracoes/boleto").then((r) => (r.ok ? r.json() : null)).then((d: Encargos | null) => {
      const e = d ?? ENCARGOS_FABRICA;
      setPadrao(e); setMulta(String(e.multaPercentual)); setJuros(String(e.jurosPercentualMes));
    }).catch(() => setPadrao(ENCARGOS_FABRICA));
  }, []);

  async function emitir() {
    setErro(""); setAprovado(""); setSalvando(true);
    const encargos = podeMudarEncargos ? { multaPercentual: multa ? Number(multa) : undefined, jurosPercentualMes: juros ? Number(juros) : undefined } : {};
    try {
      const res = await fetch(`/api/contas-receber/${conta.id}/boleto`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vencimento, mensagem: mensagem || undefined, descontoValor: desconto || undefined, ...encargos }),
      });
      if (!res.ok) { const e = await res.json(); if (e.teste) setAprovado(e.erro); else setErro(e.erro ?? "Não foi possível emitir o boleto. Tente de novo."); return; }
      const d = await res.json();
      if (d.emEspera) { toast(d.texto, "info"); onEspera?.(); return; }
      onEmitido({ linhaDigitavel: d.boletoLinhaDigitavel ?? null, codigoBarras: d.boletoCodigoBarras ?? null, pix: d.boletoPixCopiaECola ?? null }, vencimento);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  const pedido = conta.pedidoBoleto;
  const situacaoDoPedido = pedido && (
    <p className={cn("rounded-lg p-3 text-sm", pedido.atencao ? "bg-atrasado-claro text-atrasado-texto" : "bg-atencao-claro text-atencao-texto")} data-pedido-janela={pedido.situacao}>
      <strong>{pedido.rotulo}.</strong> {pedido.texto}
    </p>
  );
  // O banco pode ter o boleto: só procurar, sem os campos de outra emissão
  if (pedido && pedido.botao !== "EMITIR") return (
    <div className="space-y-4">
      {situacaoDoPedido}
      {pedido.botao === "PROCURAR" && <div className="flex justify-end"><ProcurarBoleto contaId={conta.id} onFim={() => onEspera?.()} /></div>}
    </div>
  );

  return (
    <div className="space-y-4">
      {situacaoDoPedido}
      {aprovado && <p role="status" className="rounded-lg p-3 text-sm bg-primary-50 text-primary-700" data-boleto-teste>{aprovado}</p>}
      <Erro texto={erro} />
      {erro.startsWith(PREFIXO_FALTAS_PAGADOR) && (
        <CompletarCliente clienteId={conta.clienteId} aoSalvar={() => setErro("")} />
      )}
      <div className="bg-surface-alt rounded-lg p-3 text-sm">
        {segundaVia && <p className="text-xs text-ink-muted" data-segunda-via>Boleto anterior: {conta.boletoStatus === "VENCIDO" ? "vencido no banco" : "cancelado"}</p>}
        <p className="font-semibold text-ink">{conta.clienteNome}</p>
        <p className="text-ink-muted">Valor: <strong className="text-success-700">{formatarMoeda(saldoDaConta(conta))}</strong>{(conta.valorRecebido ?? 0) > 0 && <span> (o que falta receber)</span>}</p>
      </div>
      <FormGrid>
        <FormField label="Vencimento"><InputData value={vencimento} onChange={(v) => setVencimento(v)} /></FormField>
        <FormField label="Desconto (R$)" hint="Opcional"><InputDinheiro valor={desconto} onChange={setDesconto} placeholder="0,00" aria-label="Desconto" data-desconto-emissao /></FormField>
      </FormGrid>
      {podeMudarEncargos ? (
        <FormGrid>
          <FormField label="Multa por atraso (%)"><InputNumero valor={multa === "" ? null : Number(multa)} onChange={(v) => setMulta(v === null ? "" : String(v))} data-multa-emissao /></FormField>
          <FormField label="Juros ao mês (%)"><InputNumero valor={juros === "" ? null : Number(juros)} onChange={(v) => setJuros(v === null ? "" : String(v))} data-juros-emissao /></FormField>
        </FormGrid>
      ) : padrao && (
        <p className="text-sm text-ink-muted" data-encargos-padrao>{textoEncargos(padrao)}, o padrão da empresa.</p>
      )}
      <FormField label="Mensagem / instrução"><Textarea value={mensagem} onChange={(e) => setMensagem(e.target.value)} rows={2} placeholder="Instrução que aparece no boleto" /></FormField>
      <div className="flex justify-end gap-2">
        <Button loading={salvando} onClick={emitir} data-emitir-boleto><FileText className="w-4 h-4" /> {pedido ? "Emitir de novo" : segundaVia ? "Emitir segunda via" : "Emitir boleto"}</Button>
      </div>
    </div>
  );
}

/**
 * Mensagem de WhatsApp/e-mail do boleto (auditoria 05/12, F7): o valor é o DO BOLETO — o que falta
 * receber (saldoDaConta, o mesmo valorNominal da emissão em lib/financeiro/boleto-server), não o
 * valor cheio. Com boleto emitido a baixa parcial é recusada, então o saldo não muda depois da emissão.
 */
export function mensagemDoBoleto(conta: Pick<ContaAcoes, "clienteNome" | "valor" | "valorRecebido" | "status" | "boletoVencimento" | "remetente">, linha: string, pix?: string | null, link?: string | null) {
  // Conta já quitada por fora com o boleto ainda emitido: sem saldo, vale o valor da conta (nunca "R$ 0,00")
  const saldo = saldoDaConta(conta);
  // Corpo da mensagem que vai ao cliente (não é texto da tela), no mesmo formato da cobrança acima
  const corpo = `${saudacao()} Segue o boleto no valor de ${formatarMoeda(saldo > 0 ? saldo : Number(conta.valor))} com vencimento em ${formatarData(conta.boletoVencimento)}.\nLinha digitável: ${linha}`;
  const comPix = pix ? `${corpo}\nOu pague por Pix (copia e cola): ${pix}` : corpo;
  // A página do boleto (Pix com QR, linha digitável e o PDF), que abre no celular
  const comLink = link ? `${comPix}\nBoleto e Pix: ${link}` : comPix;
  // Quem cobra: sem o nome, o cliente recebia um boleto sem saber de quem
  return conta.remetente?.empresa ? `${comLink}\n\n${conta.remetente.empresa}` : comLink;
}

export function BoletoEmitido({ conta, boleto, onAlterado }: { conta: ContaAcoes; boleto: CodigosBoleto; onAlterado: () => void }) {
  const [baixando, setBaixando] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [conferindo, setConferindo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [novoVenc, setNovoVenc] = useState<string | null>(null);
  const [alterando, setAlterando] = useState(false);
  const [erroVenc, setErroVenc] = useState("");

  async function alterarVencimento() {
    if (!novoVenc) return;
    setErroVenc(""); setAlterando(true);
    try {
      const res = await fetch(`/api/contas-receber/${conta.id}/boleto`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ vencimento: novoVenc }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErroVenc(d.erro ?? "O banco recusou a alteração."); return; }
      toast(`Vencimento alterado para ${formatarData(novoVenc)}.`);
      onAlterado();
    } catch { setErroVenc("Sem conexão. Tente de novo."); } finally { setAlterando(false); }
  }
  const linha = boleto.linhaDigitavel ?? boleto.codigoBarras ?? "Ainda em emissão no banco. Use Conferir boleto no banco.";

  async function conferir() {
    setConferindo(true);
    try { if (await conferirBoletoNoBanco(conta.id)) onAlterado(); } finally { setConferindo(false); }
  }

  async function baixarPdf() {
    setBaixando(true);
    try { await abrirPdfBoleto(conta.id); } finally { setBaixando(false); }
  }

  async function cancelar() {
    if (!(await confirmar({ titulo: `Cancelar o boleto no ${rotuloBancoDoBoleto(conta.boletoBanco)}?`, mensagem: "O boleto deixa de valer no banco, sem volta. A conta segue em aberto para um boleto novo.", perigo: true, confirmarTexto: "Cancelar boleto", cancelarTexto: "Voltar" }))) return;
    setCancelando(true);
    try {
      const res = await fetch(`/api/contas-receber/${conta.id}/boleto`, { method: "DELETE" });
      if (res.ok) onAlterado();
      else { const e = await res.json(); toast(e.erro ?? "Não foi possível cancelar. Tente de novo.", "erro"); }
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setCancelando(false); }
  }

  // O Pix do boleto só enquanto ele vale no banco
  const pix = conta.boletoStatus === "EMITIDO" ? boleto.pix : null;
  // O link da página do boleto (vai no WhatsApp) e o QR do Pix vêm do servidor (o link é assinado lá)
  const [publico, setPublico] = useState<{ link: string | null; qrPix: string | null }>({ link: null, qrPix: null });
  useEffect(() => {
    if (conta.boletoStatus !== "EMITIDO") return;
    let vivo = true;
    fetch(`/api/contas-receber/${conta.id}/boleto/link`).then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (vivo && d) setPublico({ link: d.link ?? null, qrPix: d.qrPix ?? null }); }).catch(() => {});
    return () => { vivo = false; };
  }, [conta.id, conta.boletoStatus, pix]);
  const msgBoleto = mensagemDoBoleto(conta, linha, pix, publico.link);
  async function copiarPix() {
    if (!pix) return;
    try { await navigator.clipboard.writeText(pix); toast("Pix copia e cola copiado.", "sucesso"); } catch { toast("Não foi possível copiar. Selecione o código e copie.", "erro"); }
  }

  /** Segunda via por e-mail: o servidor manda com o PDF do banco; sem e-mail configurado na empresa, abre o e-mail do usuário */
  async function enviarEmail() {
    if (conta.boletoStatus !== "EMITIDO") { abrirMailto(); return; }
    setEnviando(true);
    try {
      const res = await fetch(`/api/contas-receber/${conta.id}/boleto/enviar`, { method: "POST" });
      const d = await res.json().catch(() => ({}));
      if (res.ok) toast(`Boleto enviado para ${conta.email}.`, "sucesso");
      else if (d.semConfiguracao) abrirMailto();
      else toast(d.erro ?? "Não foi possível enviar o boleto. Tente de novo.", "erro");
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setEnviando(false); }
  }
  function abrirMailto() {
    window.location.href = `mailto:${conta.email}?subject=${encodeURIComponent(`Boleto — ${conta.numero}`)}&body=${encodeURIComponent(msgBoleto)}`;
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-muted" data-situacao-boleto>
        {conta.boletoStatus ? ROTULO_BOLETO[conta.boletoStatus as keyof typeof ROTULO_BOLETO] ?? conta.boletoStatus : "Emitido"}
        {conta.boletoVencimento && <> · vence {formatarData(conta.boletoVencimento)}</>}
      </p>
      <div>
        <p className="text-xs font-semibold text-ink-muted uppercase tracking-wider mb-1">Linha digitável</p>
        <div className="bg-surface-alt rounded-lg p-3 font-mono text-sm text-ink break-all">{linha}</div>
      </div>
      {pix && (
        <div data-pix-boleto>
          <div className="flex items-center justify-between gap-2 mb-1">
            <p className="text-xs font-semibold text-ink-muted uppercase tracking-wider">Pix copia e cola</p>
            <button type="button" onClick={copiarPix} className="inline-flex items-center gap-1 text-xs font-medium text-acento hover:text-acento-hover"><Copy className="w-3.5 h-3.5" /> Copiar</button>
          </div>
          <div className="flex items-start gap-3">
            {publico.qrPix && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={publico.qrPix} alt="QR code do Pix" width={112} height={112} className="w-28 h-28 shrink-0 rounded border border-surface-border" data-qr-pix />
            )}
            <div className="bg-surface-alt rounded-lg p-3 font-mono text-xs text-ink break-all flex-1">{pix}</div>
          </div>
        </div>
      )}
      {publico.link && (
        <div className="flex items-center justify-between gap-2 text-sm" data-link-publico>
          <span className="text-ink-muted truncate">Página do boleto para o cliente</span>
          <button type="button" className="inline-flex items-center gap-1 text-xs font-medium text-acento hover:text-acento-hover shrink-0"
            onClick={() => navigator.clipboard.writeText(publico.link!).then(() => toast("Link copiado.", "sucesso"), () => toast("Não foi possível copiar. Tente de novo.", "erro"))} data-copiar-link>
            <Copy className="w-3.5 h-3.5" /> Copiar link
          </button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" loading={baixando} onClick={baixarPdf}><Download className="w-4 h-4" /> Baixar PDF</Button>
        <Button variant="secondary" loading={conferindo} onClick={conferir} data-conferir-boleto><RefreshCw className="w-4 h-4" /> Conferir boleto no banco</Button>
        {conta.whatsapp && <Button variant="secondary" onClick={() => window.open(whatsappLink(conta.whatsapp, msgBoleto), "_blank")}><MessageCircle className="w-4 h-4" /> WhatsApp</Button>}
        {conta.email && <Button variant="secondary" loading={enviando} onClick={enviarEmail} data-enviar-boleto><Mail className="w-4 h-4" /> E-mail</Button>}
        {conta.boletoStatus === "EMITIDO" && novoVenc === null && (
          <Button variant="secondary" onClick={() => setNovoVenc(conta.boletoVencimento ? chaveDiaCivil(conta.boletoVencimento) : chaveHojeBR(7))} data-alterar-vencimento>
            <CalendarClock className="w-4 h-4" /> Editar vencimento
          </Button>
        )}
        {conta.boletoStatus === "EMITIDO" && <Button variant="secondary" loading={cancelando} onClick={cancelar} className="text-atrasado"><Ban className="w-4 h-4" /> Cancelar boleto</Button>}
      </div>
      {novoVenc !== null && (
        <div className="border-t border-surface-linha pt-4 space-y-3" data-form-vencimento>
          <Erro texto={erroVenc} />
          <FormField label="Novo vencimento" hint="O banco muda o mesmo boleto. A linha digitável pode mudar.">
            <InputData value={novoVenc} onChange={(v) => setNovoVenc(v)} />
          </FormField>
          {boletoComAtraso(conta.boletoVencimento) && <p className="text-sm text-ink" data-aviso-encargos>{MSG_VENCIMENTO_TIRA_ENCARGOS}</p>}
          <p className="text-sm text-ink-muted" data-aviso-cliente>{MSG_VENCIMENTO_SEM_AVISO}</p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => { setNovoVenc(null); setErroVenc(""); }} disabled={alterando}>Voltar</Button>
            <Button loading={alterando} onClick={alterarVencimento} data-salvar-vencimento>Salvar no banco</Button>
          </div>
        </div>
      )}
    </div>
  );
}
