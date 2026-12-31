"use client";

import { aVista } from "@/components/ui/a-vista";
import { fraseDoErro } from "@/lib/forms/erros";
import { enviarConferindoRepetida } from "@/lib/ao-mesmo-tempo/enviar";
import { TIPOS_IMAGEM } from "@/lib/anexos";
import { prepararDataUrl } from "@/lib/anexos-enviar";
import { AvisoConciliado, lerBloqueioConciliado, MSG_LINHA_VOLTOU, type BloqueioConciliado } from "@/components/financeiro/aviso-conciliado";
import { confirmar, toast } from "@/components/ui/avisos";
import { useCallback, useEffect, useState, useRef, type ReactNode } from "react";
import { chaveDiaCivil } from "@/lib/fuso";
import { useRouter } from "next/navigation";
import { formatarMoeda, formatarData, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { Copy, RotateCcw, DollarSign, History, Pencil, Ban, Upload, Eye, Repeat, Paperclip, Undo2, Barcode, CalendarCheck, CalendarX, Receipt, ShieldCheck, ShieldX, Trash2 } from "lucide-react";
import { motivoNaoDecidir, motivoSemAprovacao, type SituacaoAprovacao } from "@/lib/financeiro/aprovacao-pagamento";
import { motivoNaoEstornarPagamento, motivoTextoInvalido, textoDoEstorno } from "@/lib/financeiro/pagamento-pagar";
import { ItemMenu, MenuAcoes, SeparadorMenu } from "@/components/ui/menu-acoes";
import { Dica } from "@/components/ui/dica";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { CancelarComAlcance, TornarRecorrente } from "@/components/financeiro/recorrencia-da-conta";
import { CampoMotivoCancelamento } from "@/components/financeiro/campo-motivo-cancelamento";
import { motivoPedidoInvalido } from "@/lib/financeiro/acoes-lote";
import { EditarConciliadaDaConta } from "@/components/financeiro/editar-conciliada-da-conta";
import { ExcluirParcelado } from "@/components/financeiro/excluir-parcelado";
import { reabrirCancelada } from "@/components/financeiro/reabrir-cancelada";
import { motivoNaoAbrirEditarPagar, motivoNaoCancelarContaPagar, motivoNaoExcluirContaPagar } from "@/lib/cadastros/regras-arquivar";
import { PainelInformar, type DadosInformar } from "@/components/financeiro/detalhe/painel-informar";
import { PainelDetalhe } from "@/components/financeiro/detalhe/painel-detalhe";
import { useDescartarEdicoes } from "@/components/financeiro/detalhe/use-descartar-edicoes";
import { EditarDespesa, type ContaDoEditar } from "@/components/financeiro/lancamento/editar-despesa";
import { corpoDoPagamento, motivoValorPagamento, type PainelEmpilhado } from "@/lib/financeiro/detalhe-lancamento";
import { hrefDetalhePagar } from "@/lib/financeiro/movimentos";
import type { ControlePainel } from "@/components/financeiro/conta-receber-acoes";
import { depoisDoVoltar } from "@/components/financeiro/detalhe/depois-do-voltar";
import { hrefReciboPagar, MSG_RECIBO_PAGAR, motivoReciboNoPagamento } from "@/lib/financeiro/recibo-pagamento";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

export interface ContaPagarAcao {
  id: string; numero: string; fornecedor: string;
  valorTotal: number; valorPago: number; saldoRestante: number; status: string;
  /** O valor antes dos juros e do desconto do pagamento (o que se repete); sem ele, o total */
  valorLancado?: number;
  /** Conta de despesa recorrente: já faz parte de uma regra (não oferece "Tornar recorrente") */
  recorrenciaId?: string | null;
  descricao?: string;
  dataVencimento?: string | null;
  /** Conta sem boleto (e editável): "Adicionar boleto" no menu leva à edição, onde se cola a linha */
  semBoleto?: boolean;
  /** Conta de pagamento (de onde a despesa sai): vem marcada no "Informar pagamento" */
  contaBancariaId?: string | null;
  /** P7: marcada como agendada (o pagamento já está no banco) */
  agendadoEm?: string | null;
  /** PR C: a forma de pagamento da conta (vem marcada no "Informar pagamento") */
  formaPagamento?: string | null;
  /** Parcela de um parcelado: o menu diz "Editar parcela", como no receber */
  ehParcela?: boolean;
  /** O pagamento conciliado com o extrato do banco: o Editar abre só com a descrição e os anexos (vem do detalhe) */
  baixaConciliadaId?: string | null;
  /** Aprovar pagamento: null = a empresa não exige (ou não há mais o que aprovar) */
  situacaoAprovacao?: SituacaoAprovacao | null;
  lancadaPorMim?: boolean;
}

/** As ações que abrem alguma coisa (modal, o painel de cima ou outra tela) */
export type AcaoPagar = "pagar" | "editar" | "boleto" | "historico" | "recorrente" | "cancelar" | "excluir" | "excluirLancamento" | "estornar" | "recusar";
type ModalPagar = Exclude<AcaoPagar, "pagar" | "editar" | "boleto">;

/**
 * PR E: o "Adicionar boleto" abre o Editar empilhado já na linha digitável. Da lista, o painel abre pelo endereço
 * (abrirComPainel), sem como levar o foco junto: a conta fica guardada aqui e o Editar dela consome ao abrir.
 */
let boletoPendente: string | null = null;
const consumirBoleto = (id: string) => { const sim = boletoPendente === id; if (sim) boletoPendente = null; return sim; };

/**
 * As ações de uma conta a pagar, as MESMAS na linha da lista (⋮) e no painel "Detalhes da despesa" (PR C).
 * `painel`: o nível empilhado guardado no endereço (useDetalheNaUrl), quando quem usa é o painel. Sem ele, o
 * "Informar pagamento" fica guardado aqui (sem endereço). `onPainel`: a lista abre o painel com o nível de cima
 * (abrirComPainel) em vez de abrir aqui.
 */
export function useAcoesContaPagar({ conta, contaPadraoId, painel, onPainel, onAlterada, onExcluida, blocosInformar }: {
  /** O lançamento e o rateio no "Informar pagamento" (detalhe/blocos-informar): quem monta é o detalhe */
  blocosInformar?: { resumo?: string; antes: ReactNode; depois: ReactNode };
  conta: ContaPagarAcao; contaPadraoId?: string | null;
  painel?: ControlePainel; onPainel?: (p: PainelEmpilhado) => void; onAlterada?: () => void;
  /** A conta foi excluída (o painel fecha) */
  onExcluida?: () => void;
}) {
  const router = useRouter();
  // Pagar, editar e cancelar mexem em dinheiro: só para quem tem Financeiro › fluxo de caixa
  // (a mesma permissão que o servidor exige nas rotas). Ver detalhes e histórico são leitura.
  const podeMexer = usePermissoes().pode("financeiro", "fluxoCaixa");
  // Aprovar pagamento: só com a exigência ligada, para quem tem a permissão própria
  const podeAprovar = usePermissoes().pode("financeiro", "aprovarPagamento");
  const podeDecidir = !!conta.situacaoAprovacao && podeAprovar;
  const naoAprovar = motivoNaoDecidir("aprovar", conta) ?? undefined, naoRecusar = motivoNaoDecidir("recusar", conta) ?? undefined;
  const semAprovacao = motivoSemAprovacao(conta.situacaoAprovacao) ?? undefined;
  const [modal, setModal] = useState<ModalPagar | null>(null);
  const [estornarId, setEstornarId] = useState<string | null>(null);
  const fechar = () => { setModal(null); setEstornarId(null); };
  const finalizada = conta.status === "PAGO_TOTAL" || conta.status === "CANCELADO";
  const naoCancelar = motivoNaoCancelarContaPagar(conta) ?? undefined;
  const naoExcluir = motivoNaoExcluirContaPagar(conta) ?? undefined;
  // D10: estorno de pagamento, com a mesma permissão de pagar; também na conta quitada (é o caso mais comum)
  const podeEstornar = podeMexer && conta.valorPago > 0 && !motivoNaoEstornarPagamento(conta, {});
  const [painelLocal, setPainelLocal] = useState<PainelEmpilhado | null>(null);
  const ctlPainel: ControlePainel = painel ?? { atual: painelLocal, abrir: setPainelLocal, fechar: () => setPainelLocal(null) };
  // "Editar" pedido de fora (o menu da linha do extrato e da competência) para a conta cancelada: o motivo
  // na hora e o detalhe fica aberto, sem pedir ao servidor o formulário que ele recusaria (409)
  // (só com a conta carregada: enquanto carrega, o detalhe passa um marcador vazio)
  const motivoFechada = conta.id ? motivoNaoAbrirEditarPagar(conta) : null;
  useEffect(() => {
    if (onPainel || ctlPainel.atual !== "editar" || !motivoFechada) return;
    toast(motivoFechada, "info");
    ctlPainel.fechar();
  }, [onPainel, ctlPainel.atual, motivoFechada]); // eslint-disable-line react-hooks/exhaustive-deps
  const pronto = () => { fechar(); router.refresh(); onAlterada?.(); };
  // Excluída, a conta não tem mais detalhe: o painel fecha (a linha da lista só atualiza)
  const excluida = () => {
    if (!onExcluida) { pronto(); return; }
    fechar(); onExcluida(); depoisDoVoltar(() => router.refresh());
  };

  // P7: Marcar / Desmarcar como agendado e Aprovar, pela mesma rota do lote (uma conta só; as mesmas regras e permissão)
  const [agendando, setAgendando] = useState(false);
  const noLote = async (acao: "agendar" | "desagendar" | "aprovar", feito: string) => {
    if (agendando) return;
    setAgendando(true);
    try {
      const r = await fetch("/api/contas-pagar/lote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao, ids: [conta.id] }) });
      const d = await r.json().catch(() => ({}));
      const ignorada = d.ignoradas?.[0]?.motivo as string | undefined;
      if (!r.ok || ignorada) { toast(d.erro ?? ignorada ?? "Não foi possível concluir. Tente de novo.", "erro"); return; }
      toast(`Conta ${conta.numero} ${feito}.`);
      router.refresh(); onAlterada?.();
    } catch {
      toast("Sem conexão: nada foi alterado. Tente de novo.", "erro");
    } finally { setAgendando(false); }
  };
  const agendar = (acao: "agendar" | "desagendar") => noLote(acao, acao === "agendar" ? "agendada" : "sem agendamento");
  const aprovar = () => noLote("aprovar", "aprovada");

  // CE-04: cancelada por engano volta a valer (a origem que impede vem do servidor, com o motivo)
  const reabrir = () => reabrirCancelada(`/api/contas-pagar/${conta.id}/reabrir`, conta.numero, pronto);

  function abrir(acao: AcaoPagar, opcoes?: { pagamentoId?: string }) {
    if (acao === "pagar") { if (onPainel) onPainel("pagar"); else ctlPainel.abrir("pagar"); return; }
    // PR E: Editar (e Adicionar boleto, que é o Editar na linha digitável) empilhado por cima do detalhe
    if (acao === "editar" || acao === "boleto") {
      boletoPendente = acao === "boleto" ? conta.id : null;
      if (onPainel) onPainel("editar"); else ctlPainel.abrir("editar");
      return;
    }
    setEstornarId(opcoes?.pagamentoId ?? null);
    setModal(acao);
  }

  // O mesmo menu na lista e no painel. P6/P7: os nomes e a ordem do Conta Azul (Informar pagamento, Editar
  // lançamento, Marcar como agendado, Ver detalhes do lançamento e, por último, Excluir lançamento); os do Frivo
  // (histórico, estorno, boleto, repetir, cancelar) ficam antes do Excluir
  const itens = (f: () => void, o: { comPagar?: boolean; onDetalhes?: () => void } = {}) => (
    <>
      {podeDecidir && !finalizada && (
        <>
          {conta.situacaoAprovacao !== "APROVADA" && <ItemMenu icone={ShieldCheck} onClick={() => { f(); void aprovar(); }} desabilitado={!!naoAprovar} motivo={naoAprovar} id="aprovar">Aprovar pagamento</ItemMenu>}
          {conta.situacaoAprovacao !== "RECUSADA" && <ItemMenu icone={ShieldX} onClick={() => { f(); abrir("recusar"); }} desabilitado={!!naoRecusar} motivo={naoRecusar} id="recusar">Recusar pagamento</ItemMenu>}
          <SeparadorMenu />
        </>
      )}
      {o.comPagar && podeMexer && !finalizada && <ItemMenu icone={DollarSign} onClick={() => { f(); abrir("pagar"); }} desabilitado={!!semAprovacao} motivo={semAprovacao} id="pagar">Informar pagamento</ItemMenu>}
      {/* A paga também abre: a categoria, a competência e o centro de custo mudam sem estorno */}
      {podeMexer && conta.status !== "CANCELADO" && <ItemMenu icone={Pencil} onClick={() => { f(); abrir("editar"); }} id="editar">{conta.ehParcela ? "Editar parcela" : "Editar lançamento"}</ItemMenu>}
      {podeMexer && !finalizada && (conta.agendadoEm
        ? <ItemMenu icone={CalendarX} onClick={() => { f(); void agendar("desagendar"); }} id="desagendar">Desmarcar como agendado</ItemMenu>
        : <ItemMenu icone={CalendarCheck} onClick={() => { f(); void agendar("agendar"); }} id="agendar">Marcar como agendado</ItemMenu>)}
      {o.onDetalhes && <ItemMenu icone={Eye} onClick={() => { f(); o.onDetalhes!(); }} id="detalhes">Ver detalhes do lançamento</ItemMenu>}
      {podeMexer && <ItemMenu icone={Copy} href={`/financeiro/contas-pagar/nova?clonar=${conta.id}`} onClick={f} id="clonar-lancamento">Clonar lançamento</ItemMenu>}
      <ItemMenu icone={History} onClick={() => { f(); abrir("historico"); }} id="historico">Histórico de pagamentos</ItemMenu>
      {/* O recibo do pagamento (lib/financeiro/recibo-pagamento), como o "Emitir recibo" do Conta Azul: só a conta toda paga */}
      {conta.id && conta.status === "PAGO_TOTAL" && <ItemMenu icone={Receipt} href={hrefReciboPagar(conta.id)} novaAba onClick={f} id="recibo">{MSG_RECIBO_PAGAR.item}</ItemMenu>}
      {podeEstornar && <ItemMenu icone={Undo2} onClick={() => { f(); abrir("estornar"); }} id="estornar">Estornar pagamento</ItemMenu>}
      {podeMexer && conta.semBoleto && <ItemMenu icone={Barcode} onClick={() => { f(); abrir("boleto"); }} id="adicionar-boleto">Adicionar boleto</ItemMenu>}
      {/* Despesa que se repete: a conta avulsa vira a primeira ocorrência (sem recriar nada) */}
      {podeMexer && !conta.recorrenciaId && conta.status !== "CANCELADO" && (
        <ItemMenu icone={Repeat} onClick={() => { f(); abrir("recorrente"); }} id="tornar-recorrente">Repetir lançamento</ItemMenu>
      )}
      {podeMexer && conta.status === "CANCELADO" && <ItemMenu icone={RotateCcw} onClick={() => { f(); void reabrir(); }} id="reabrir">Reabrir lançamento</ItemMenu>}
      {/* CE-06: a paga mostra por que não cancela (antes a ação sumia) */}
      {podeMexer && conta.status === "PAGO_TOTAL" && <ItemMenu icone={Ban} desabilitado motivo={naoCancelar} perigo id="cancelar">Cancelar lançamento</ItemMenu>}
      {/* Paga não cancela (o servidor também recusa): o dinheiro já saiu. Paga em parte: estorna antes */}
      {podeMexer && !finalizada && (
        <>
          <SeparadorMenu />
          <ItemMenu icone={Ban} onClick={() => { f(); abrir("cancelar"); }} desabilitado={!!naoCancelar} motivo={naoCancelar} perigo id="cancelar">Cancelar lançamento</ItemMenu>
        </>
      )}
      {/* O Excluir do Conta Azul, o mesmo do Extrato, da Competência e do receber: a janela mostra o que impede. A conta
          sai da lista; o parcelado sai inteiro, com as parcelas (a parcela cancelada também sai sozinha) */}
      {podeMexer && conta.ehParcela && conta.status === "CANCELADO" && <ItemMenu icone={Trash2} onClick={() => { f(); abrir("excluir"); }} perigo id="excluir">Excluir parcela</ItemMenu>}
      {podeMexer && !conta.ehParcela && (
        <ItemMenu icone={Trash2} onClick={() => { f(); abrir("excluirLancamento"); }} desabilitado={!!naoExcluir} motivo={naoExcluir} perigo id="excluir">Excluir lançamento</ItemMenu>
      )}
      {podeMexer && conta.ehParcela && <ItemMenu icone={Trash2} onClick={() => { f(); abrir("excluirLancamento"); }} perigo id="excluir-lancamento">Excluir lançamento parcelado</ItemMenu>}
    </>
  );

  const modais = (
    <>
      {!onPainel && conta.id && (
        <InformarPagamento conta={conta} contaPadraoId={contaPadraoId} blocos={blocosInformar} aberto={ctlPainel.atual === "pagar"} onCancelar={ctlPainel.fechar}
          onPronto={() => { ctlPainel.fechar(); depoisDoVoltar(() => router.refresh()); onAlterada?.(); }} />
      )}
      {/* PR E: o "Editar lançamento" empilhado (Voltar volta um nível). Monta só aberto: cada vez, a conta como está */}
      {!onPainel && conta.id && ctlPainel.atual === "editar" && !motivoFechada && !conta.baixaConciliadaId && (
        <EditarLancamentoPagar id={conta.id} numero={conta.numero} onCancelar={ctlPainel.fechar}
          onPronto={() => { ctlPainel.fechar(); depoisDoVoltar(() => router.refresh()); onAlterada?.(); }}
          onSalvoInformar={() => { ctlPainel.abrir("pagar"); router.refresh(); onAlterada?.(); }} />
      )}

      {!onPainel && conta.id && ctlPainel.atual === "editar" && conta.baixaConciliadaId && (
        <EditarConciliadaDaConta lado="pagar" conta={{ id: conta.id, numero: conta.numero, descricao: conta.descricao ?? "" }} baixaId={conta.baixaConciliadaId}
          onFechar={ctlPainel.fechar} onAlterada={() => { depoisDoVoltar(() => router.refresh()); onAlterada?.(); }} onExcluida={excluida} />
      )}

      <Modal aberto={modal === "historico"} onFechar={fechar} titulo={`Histórico — ${conta.numero}`} folha>
        <Historico contaId={conta.id} />
      </Modal>

      <Modal aberto={modal === "estornar"} onFechar={fechar} titulo={`Estornar pagamento da conta ${conta.numero}`} folha>
        <EstornarPagamento conta={conta} inicial={estornarId} onPronto={pronto} onCancelar={fechar} />
      </Modal>

      <Modal aberto={modal === "recusar"} onFechar={fechar} titulo={`Recusar pagamento da conta ${conta.numero}`} folha>
        <RecusarPagamento conta={conta} onPronto={pronto} onCancelar={fechar} />
      </Modal>

      <Modal aberto={modal === "recorrente"} onFechar={fechar} titulo={`Repetir a conta ${conta.numero}`} tamanho="lg" folha>
        <TornarRecorrente
          conta={{ id: conta.id, numero: conta.numero, descricao: conta.descricao ?? "", valor: conta.valorLancado ?? conta.valorTotal, dataVencimento: conta.dataVencimento ?? null }}
          onPronto={pronto} onCancelar={fechar} />
      </Modal>

      <Modal aberto={modal === "cancelar"} onFechar={fechar} titulo={`Cancelar lançamento ${conta.numero}`} folha>
        {conta.recorrenciaId ? (
          <CancelarComAlcance conta={{ id: conta.id, numero: conta.numero, recorrenciaId: conta.recorrenciaId }} onPronto={pronto} onCancelar={fechar} />
        ) : (
          <CancelarConta conta={conta} onPronto={pronto} onCancelar={fechar} />
        )}
      </Modal>

      <Modal aberto={modal === "excluir"} onFechar={fechar} titulo={`Excluir ${conta.numero}`} folha>
        <ExcluirParcelado lado="pagar" contaId={conta.id} inteiro={false} onPronto={excluida} onCancelar={fechar} />
      </Modal>
      <Modal aberto={modal === "excluirLancamento"} onFechar={fechar} titulo={conta.ehParcela ? "Excluir lançamento parcelado" : `Excluir ${conta.numero}`} folha>
        <ExcluirParcelado lado="pagar" contaId={conta.id} inteiro onPronto={excluida} onCancelar={fechar} />
      </Modal>
    </>
  );

  return { podeMexer, finalizada, podeEstornar, agendando, agendar, podeDecidir, naoAprovar, naoRecusar, semAprovacao, aprovar, abrir, itens, modais };
}

/**
 * O ⋮ de uma conta a pagar na lista (o mesmo menu de Contas a Receber). `onDetalhes`: abre o painel "Detalhes da
 * despesa" ali mesmo (sem ele, o link leva à lista com o painel aberto). `onPainel`: o "Informar pagamento" abre o
 * painel com o nível de cima (Cancelar volta para a lista).
 */
export function ContaPagarAcoes({ conta, contaPadraoId, onDetalhes, onPainel }: {
  conta: ContaPagarAcao; contaPadraoId?: string | null; onDetalhes?: () => void; onPainel?: (p: PainelEmpilhado) => void;
}) {
  const router = useRouter();
  const acoes = useAcoesContaPagar({ conta, contaPadraoId, onPainel });
  return (
    <>
      <div className="flex items-center justify-end">
        <MenuAcoes rotulo={`Ações da conta ${conta.numero}`} semIcones>
          {(f) => acoes.itens(f, { comPagar: true, onDetalhes: onDetalhes ?? (() => router.push(hrefDetalhePagar(conta.id))) })}
        </MenuAcoes>
      </div>
      {acoes.modais}
    </>
  );
}

/** Recusar pagamento: pede o motivo, que fica no detalhe e no histórico; a rota é a do lote, com uma conta */
function RecusarPagamento({ conta, onPronto, onCancelar }: { conta: ContaPagarAcao; onPronto: () => void; onCancelar: () => void }) {
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  async function recusar() {
    const invalido = motivoPedidoInvalido("recusar", { motivo });
    if (invalido) { setErro(invalido); return; }
    setErro(""); setSalvando(true);
    try {
      const res = await fetch("/api/contas-pagar/lote", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "recusar", ids: [conta.id], motivo: motivo.trim() }),
      });
      const d = await res.json().catch(() => ({}));
      const ignorada = d.ignoradas?.[0]?.motivo as string | undefined;
      if (!res.ok || ignorada) { setErro(d.erro ?? ignorada ?? "Não foi possível recusar. Tente de novo."); return; }
      toast(`Pagamento da conta ${conta.numero} recusado.`);
      onPronto();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }
  return (
    <div className="space-y-4" data-recusar-pagamento>
      <FormField label="Motivo" required error={erro || undefined}>
        <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={500} aria-label="Motivo da recusa" data-motivo-recusa />
      </FormField>
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="secondary" onClick={onCancelar} disabled={salvando}>Voltar</Button>
        <Button variant="danger" loading={salvando} onClick={recusar} data-confirmar-recusa><ShieldX className="w-4 h-4" /> Recusar pagamento</Button>
      </div>
    </div>
  );
}

/** Cancelar a conta avulsa: pede o motivo (o servidor recusa sem ele) e nada é apagado */
function CancelarConta({ conta, onPronto, onCancelar }: { conta: ContaPagarAcao; onPronto: () => void; onCancelar: () => void }) {
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  async function confirmarCancelamento() {
    const invalido = motivoPedidoInvalido("cancelar", { motivo });
    if (invalido) { setErro(invalido); return; }
    setErro(""); setSalvando(true);
    try {
      const res = await fetch(`/api/contas-pagar/${conta.id}`, {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ motivo: motivo.trim() }),
      });
      // Servidor recusou (403, conta travada…): a tela NÃO muda, e o motivo aparece
      if (!res.ok) { const d = await res.json().catch(() => ({})); setErro(d.erro ?? "Não foi possível cancelar a conta. Tente de novo."); return; }
      toast(`Conta ${conta.numero} cancelada.`);
      onPronto();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }
  return (
    <div className="space-y-4" data-cancelar-conta-avulsa>
      {erro && <div ref={aVista} role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-cancelar>{erro}</div>}
      {/* FIN-09b: só a pergunta; o que acontece fica na (i) */}
      <p className="text-sm text-ink">
        Cancelar a conta {conta.numero}?{" "}
        <Dica rotulo="Cancelar a conta" texto="A conta fica no histórico como cancelada." />
      </p>
      <CampoMotivoCancelamento valor={motivo} onChange={setMotivo} />
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="secondary" onClick={onCancelar} disabled={salvando}>Voltar</Button>
        <Button variant="danger" loading={salvando} onClick={confirmarCancelamento} data-confirmar-cancelar><Ban className="w-4 h-4" /> Cancelar lançamento</Button>
      </div>
    </div>
  );
}

/**
 * "Editar lançamento" (PR E), empilhado por cima do detalhe como o do receber (PR B2) e o do Conta Azul (p03): o MESMO
 * formulário da página de edição (EditarDespesa, com rateio, repetição, obra, previsão e boleto), com os mesmos dados
 * (GET /api/contas-pagar/[id]/editar, lib/financeiro/conta-pagar-editar-server). Voltar, X e Esc voltam UM nível;
 * Salvar volta ao detalhe; Mais ▾ › "Salvar e informar pagamento" troca este painel pelo Informar.
 */
function EditarLancamentoPagar({ id, numero, onCancelar, onPronto, onSalvoInformar }: {
  id: string; numero: string; onCancelar: () => void; onPronto: () => void; onSalvoInformar: () => void;
}) {
  const [dados, setDados] = useState<{ conta: ContaDoEditar; titulo: string } | null>(null);
  const [erro, setErro] = useState("");
  const [focoBoleto] = useState(() => consumirBoleto(id));
  useEffect(() => {
    let vivo = true;
    fetch(`/api/contas-pagar/${id}/editar`)
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!vivo) return;
        if (r.ok) setDados(j); else setErro(r.status === 404 ? "Conta não encontrada. Atualize a página." : j.erro ?? "Não foi possível abrir a edição. Tente de novo.");
      })
      .catch(() => vivo && setErro("Sem conexão. Tente de novo."));
    return () => { vivo = false; };
  }, [id]);
  // Com alteração não salva, Esc, X e Voltar perguntam "Descartar edições?" (Conta Azul); sem, fecham direto
  const formRef = useRef<HTMLDivElement>(null);
  const sair = useDescartarEdicoes(formRef, onCancelar);

  return (
    <PainelDetalhe aberto onFechar={sair} titulo={dados?.titulo ?? "Editar lançamento"} dados={{ "data-painel-editar": "despesa" }}
      documento={<span className="font-mono tabular-nums text-ink-muted">{numero}</span>}
      // Sem dados, só o Voltar; com o formulário, o rodapé é o dele (Voltar | Mais ▾ | Salvar), no pé do painel
      rodape={dados ? undefined : <Button variant="secondary" onClick={onCancelar} data-voltar-editar>Voltar</Button>}>
      {erro && <p ref={aVista} role="alert" className="text-sm text-atrasado-texto" data-erro-editar>{erro}</p>}
      {!dados && !erro && <p className="text-sm text-ink-muted" data-carregando-editar>Carregando…</p>}
      {dados && (
        <div data-editar-conta ref={formRef}>
          <EditarDespesa conta={dados.conta} focoBoleto={focoBoleto}
            noPainel={{ onVoltar: sair, onSalvo: onPronto, informar: dados.conta.paga ? undefined : { rotulo: "Salvar e informar pagamento", motivo: null, onSalvo: onSalvoInformar } }} />
        </div>
      )}
    </PainelDetalhe>
  );
}

/**
 * "Informar pagamento" (PR C): o painel do Conta Azul (p02), o MESMO do receber (PainelInformar, tipo despesa),
 * empilhado por cima do detalhe. O pagar grava o valor que saiu e a parte de juros ou multa (D11): o "Valor pago" vai
 * até o saldo; juros e multa entram só com o saldo inteiro e somam ao total (lib/financeiro/detalhe-lancamento:
 * motivoValorPagamento e corpoDoPagamento, as regras do servidor). PR D: Juros, Multa e Desconto separados, como no
 * Conta Azul; o desconto também só na quitação, e sai do total. O comprovante vai no pagamento, como antes.
 */
function InformarPagamento({ conta, contaPadraoId, aberto, blocos, onCancelar, onPronto }: {
  blocos?: { resumo?: string; antes: ReactNode; depois: ReactNode }; conta: ContaPagarAcao; contaPadraoId?: string | null; aberto: boolean; onCancelar: () => void; onPronto: () => void;
}) {
  const [comprovante, setComprovante] = useState<{ nome: string; dados: string } | null>(null);
  useEffect(() => { if (aberto) setComprovante(null); }, [aberto, conta.id]);

  async function confirmar(d: DadosInformar, emitirRecibo = false): Promise<string | null> {
    const corpo = corpoDoPagamento(d.valor, d);
    // A aba do recibo abre já no clique (o navegador bloqueia a que abre depois da resposta), como no receber
    const janela = emitirRecibo ? window.open("", "_blank") : null;
    try {
      const res = await enviarConferindoRepetida(`/api/contas-pagar/${conta.id}/pagamentos`, {
          valor: corpo.valor, jurosMulta: corpo.jurosMulta, multa: corpo.multa, desconto: corpo.desconto, dataPagamento: d.data, formaPagamento: d.formaPagamento,
          contaBancariaId: d.contaBancariaId || null, comprovante: comprovante?.dados ?? null, observacao: d.comentario,
      });
      if (!res.ok) { janela?.close(); const e = await res.json().catch(() => ({})); return fraseDoErro(e, "Não foi possível registrar o pagamento. Tente de novo."); }
      if (janela) janela.location.href = hrefReciboPagar(conta.id);
      const falta = Math.max(0, Math.round((conta.saldoRestante - d.valor) * 100) / 100);
      const comJuros = [
        corpo.jurosMulta ? `${formatarMoeda(corpo.jurosMulta)} de juros ou multa` : null,
        corpo.desconto > 0 ? `${formatarMoeda(corpo.desconto)} de desconto` : null,
      ].filter(Boolean).join(" e ");
      const comEncargos = comJuros ? `, com ${comJuros}` : "";
      toast(falta > 0
        ? `Pagamento de ${formatarMoeda(corpo.valor)} registrado. Saldo de ${formatarMoeda(falta)}.`
        : `Pagamento de ${formatarMoeda(corpo.valor)} registrado${comEncargos}. Conta quitada.`);
      onPronto();
      return null;
    } catch { janela?.close(); return "Sem conexão. Tente de novo."; }
  }

  return (
    <PainelInformar aberto={aberto} tipo="despesa" numero={conta.numero} valorParcela={conta.valorTotal} saldo={conta.saldoRestante}
      inicial={{ formaPagamento: conta.formaPagamento ?? null, contaBancariaId: conta.contaBancariaId || contaPadraoId || "" }}
      encargos={["juros", "multa", "desconto"]} rotuloAnexos="Comprovante"
      motivoValor={(v, e) => motivoValorPagamento(v, e, conta.saldoRestante)}
      anexos={<CampoComprovante valor={comprovante} onChange={setComprovante} />} alterado={!!comprovante}
      vencimento={conta.dataVencimento ? chaveDiaCivil(conta.dataVencimento) : null} {...blocos}
      motivoRecibo={motivoReciboNoPagamento}
      onCancelar={onCancelar} onConfirmar={(d, { emitirRecibo }) => confirmar(d, emitirRecibo)} />
  );
}

/** O comprovante do pagamento (PDF ou imagem, até 3 MB), gravado no pagamento */
function CampoComprovante({ valor, onChange }: { valor: { nome: string; dados: string } | null; onChange: (v: { nome: string; dados: string } | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [erro, setErro] = useState("");
  async function escolher(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (ref.current) ref.current.value = "";
    if (!file) return;
    const p = await prepararDataUrl(file, { tipos: ["application/pdf", ...TIPOS_IMAGEM], mensagemTipo: "Envie um PDF ou uma imagem." });
    if (!p.ok) { setErro(p.erro); return; }
    setErro(""); onChange({ nome: p.nome, dados: p.dataUrl });
  }
  return (
    <div className="space-y-2" data-comprovante-informar>
      <input ref={ref} type="file" accept="application/pdf,image/*" onChange={escolher} className="hidden" aria-label="Arquivo do comprovante" data-arquivo-comprovante />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" onClick={() => ref.current?.click()} className="text-xs py-1.5 px-3" data-escolher-comprovante>
          <Upload className="w-3.5 h-3.5" /> {valor ? "Trocar" : "Anexar comprovante"}
        </Button>
        {valor && (
          <>
            <span className="text-xs text-ink min-w-0 truncate" data-nome-comprovante>{valor.nome}</span>
            <button type="button" onClick={() => onChange(null)} className="text-xs font-semibold text-atrasado-texto hover:underline" data-tirar-comprovante>Tirar</button>
          </>
        )}
      </div>
      {erro && <p role="alert" className="text-xs text-atrasado-texto">{erro}</p>}
      <p className="text-xs text-ink-muted">PDF ou imagem, até 3 MB. Fica no pagamento.</p>
    </div>
  );
}

/** Extensão do arquivo do comprovante (gravado como data URL), para o nome no download */
const EXT_COMPROVANTE: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/heic": "heic" };
export function arquivoDoComprovante(comprovante: string, nome: string) {
  const tipo = /^data:([^;,]+)/.exec(comprovante)?.[1] ?? "";
  const ext = EXT_COMPROVANTE[tipo] ?? tipo.split("/")[1]?.replace(/[^a-z0-9]/gi, "");
  return ext ? `${nome}.${ext}` : nome;
}

/**
 * PR C: baixa o comprovante de um pagamento (o arquivo vem do histórico de pagamentos, que já manda o comprovante).
 * Devolve o erro, ou null quando baixou.
 */
export async function baixarComprovante(contaId: string, pagamentoId: string): Promise<string | null> {
  try {
    const r = await fetch(`/api/contas-pagar/${contaId}/pagamentos`);
    const d = await r.json().catch(() => null);
    if (!r.ok || !Array.isArray(d)) return d?.erro ?? "Não foi possível carregar o comprovante. Tente de novo.";
    const p = (d as { id: string; comprovante?: string | null }[]).find((x) => x.id === pagamentoId);
    if (!p?.comprovante) return "Este pagamento não tem comprovante.";
    const a = document.createElement("a");
    a.href = p.comprovante; a.download = arquivoDoComprovante(p.comprovante, "comprovante"); a.rel = "noreferrer";
    document.body.appendChild(a); a.click(); a.remove();
    return null;
  } catch { return "Sem conexão: o comprovante não foi carregado. Tente de novo."; }
}

function Historico({ contaId }: { contaId: string }) {
  const [pagamentos, setPagamentos] = useState<any[] | null>(null);
  const [erro, setErro] = useState("");

  // auditoria 05/12, F4: falha na busca é erro (com "Tentar de novo"), não "Nenhum pagamento registrado"
  const carregar = useCallback(async () => {
    setErro(""); setPagamentos(null);
    try {
      const r = await fetch(`/api/contas-pagar/${contaId}/pagamentos`);
      const d = await r.json().catch(() => null);
      if (!r.ok || !Array.isArray(d)) { setErro(d?.erro ?? "Não foi possível carregar os pagamentos. Tente de novo."); return; }
      setPagamentos(d);
    } catch { setErro("Sem conexão: os pagamentos não foram carregados. Tente de novo."); }
  }, [contaId]);
  useEffect(() => { void carregar(); }, [carregar]);

  if (erro) {
    return (
      <ErroAoCarregar compacto oque="os pagamentos" motivo={erro} onTentar={() => void carregar()} data-erro-historico-pagamentos />
    );
  }
  if (pagamentos === null) return <p className="text-sm text-ink-subtle text-center py-6">Carregando…</p>;
  if (pagamentos.length === 0) return <PrimeiraVez compacto frase="Nenhum pagamento registrado." data-historico-vazio />;
  return (
    <ul className="divide-y divide-surface-border">
      {pagamentos.map((p, i) => (
        <li key={p.id} className="flex items-center justify-between gap-3 py-2.5" data-pagamento={p.id}>
          <div className="min-w-0">
            <p className={`text-sm font-semibold ${p.estornadoEm ? "text-ink-subtle line-through" : "text-ink"}`}>{formatarMoeda(Number(p.valor))}</p>
            <p className="text-xs text-ink-muted">{formatarData(p.dataPagamento)}{p.formaPagamento ? ` · ${LABELS_FORMA_PAGAMENTO[p.formaPagamento]}` : ""}{p.banco ? ` · ${p.banco}` : ""}</p>
            {Number(p.jurosMulta) > 0 && <p className="text-xs text-ink-muted" data-juros-pagamento>Inclui {formatarMoeda(Number(p.jurosMulta))} de juros ou multa</p>}
            {Number(p.desconto) > 0 && <p className="text-xs text-ink-muted" data-desconto-pagamento>Com {formatarMoeda(Number(p.desconto))} de desconto</p>}
            {p.observacao && <p className="text-xs text-ink-subtle truncate">{p.observacao}</p>}
            {/* D10: o estornado fica no histórico, riscado, com quem, quando e o motivo */}
            {p.estornadoEm && <p className="text-xs text-atrasado-texto [overflow-wrap:anywhere]" data-estornado>{textoDoEstorno(p)}</p>}
          </div>
          {/* auditoria 05/12, F5: o comprovante anexado no pagamento (gravado como arquivo embutido) */}
          {p.comprovante && (
            <a href={p.comprovante} target="_blank" rel="noreferrer" download={arquivoDoComprovante(p.comprovante, `comprovante-${pagamentos.length - i}`)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-acento hover:underline shrink-0" data-comprovante-pagamento>
              <Paperclip className="w-3.5 h-3.5" aria-hidden /> Comprovante
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

interface PagamentoLista {
  id: string; valor: number; dataPagamento: string; formaPagamento: string | null; banco: string | null;
  jurosMulta: number | null; desconto?: number | null; estornadoEm: string | null;
}

/**
 * D10: estornar um pagamento registrado errado. Escolhe qual e informa o motivo (obrigatório). O valor volta a faltar,
 * o pagamento fica riscado no histórico, e os juros ou a multa desse pagamento saem do total da conta. `inicial`
 * (PR C): o pagamento da linha do painel, já escolhido.
 */
function EstornarPagamento({ conta, inicial, onPronto, onCancelar }: { conta: ContaPagarAcao; inicial?: string | null; onPronto: () => void; onCancelar: () => void }) {
  const [lista, setLista] = useState<PagamentoLista[] | null>(null);
  const [escolhido, setEscolhido] = useState("");
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const r = await fetch(`/api/contas-pagar/${conta.id}/pagamentos`);
        const d = await r.json().catch(() => null);
        if (!vivo) return;
        if (!r.ok || !Array.isArray(d)) { setErro(d?.erro ?? "Não foi possível carregar os pagamentos. Tente de novo."); setLista([]); return; }
        const valendo = (d as PagamentoLista[]).filter((p) => !p.estornadoEm);
        setLista(valendo);
        // Um só, ou o da linha do painel: já vem escolhido
        if (inicial && valendo.some((p) => p.id === inicial)) setEscolhido(inicial);
        else if (valendo.length === 1) setEscolhido(valendo[0].id);
      } catch { if (vivo) { setErro("Sem conexão: os pagamentos não foram carregados. Tente de novo."); setLista([]); } }
    })();
    return () => { vivo = false; };
  }, [conta.id, inicial]);

  const sel = lista?.find((p) => p.id === escolhido) ?? null;
  // Conciliado com o extrato do banco: o servidor recusa e a tela oferece "Desfazer conciliação e estornar"
  const [conciliado, setConciliado] = useState<BloqueioConciliado | null>(null);
  async function estornar(desfazerConciliacao = false) {
    if (!sel) { setErro("Escolha o pagamento a estornar."); return; }
    const inv = motivoTextoInvalido(motivo, "o motivo do estorno");
    if (inv) { setErro(inv); return; }
    setErro(""); setSalvando(true);
    try {
      const res = await fetch(`/api/contas-pagar/${conta.id}/pagamentos/estornar`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pagamentoId: sel.id, motivo: motivo.trim(), ...(desfazerConciliacao && { desfazerConciliacao: true }) }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        const bloqueio = lerBloqueioConciliado(e);
        if (bloqueio) { setConciliado(bloqueio); return; }
        setErro(e.erro ?? "Não foi possível estornar o pagamento. Tente de novo."); return;
      }
      const voltou = desfazerConciliacao ? MSG_LINHA_VOLTOU : "";
      toast(`Estorno de ${formatarMoeda(sel.valor)} em ${conta.numero}.${voltou} O valor volta a faltar.`);
      onPronto();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return (
    <div className="space-y-4" data-estornar-pagamento-form>
      {erro && <div ref={aVista} className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2" role="alert">{erro}</div>}
      {conciliado && <AvisoConciliado bloqueio={conciliado} acao="estornar" ocupado={salvando} onDesfazer={() => void estornar(true)} />}
      <p className="text-sm text-ink-muted">
        Qual pagamento estornar?{" "}
        <Dica rotulo="Estornar pagamento" texto="Para desfazer um pagamento registrado errado. O valor volta a faltar e o estorno fica no histórico." />
      </p>
      {lista === null ? <p className="text-sm text-ink-muted">Carregando pagamentos…</p> : (
        <ul className="border border-surface-border rounded-lg divide-y divide-surface-border overflow-hidden" data-lista-estorno>
          {lista.map((p) => (
            <li key={p.id}>
              <label className={`flex items-start gap-2 px-3 py-2 cursor-pointer hover:bg-surface-alt ${escolhido === p.id ? "bg-primary-50" : ""}`} data-opcao-estorno={p.id}>
                <input type="radio" name="pagamento-estorno" checked={escolhido === p.id} onChange={() => { setEscolhido(p.id); setConciliado(null); }} className="mt-1 accent-primary-600" />
                <span className="flex-1 min-w-0">
                  <span className="flex justify-between gap-2">
                    <span className="text-sm font-medium text-ink">{formatarData(p.dataPagamento)}</span>
                    <span className="text-sm font-semibold tabular-nums text-ink">{formatarMoeda(p.valor)}</span>
                  </span>
                  <span className="block text-xs text-ink-muted">{[p.formaPagamento ? LABELS_FORMA_PAGAMENTO[p.formaPagamento as keyof typeof LABELS_FORMA_PAGAMENTO] : null, p.banco].filter(Boolean).join(" · ")}</span>
                  {Number(p.jurosMulta) > 0 && <span className="block text-xs text-atencao-texto">Inclui {formatarMoeda(Number(p.jurosMulta))} de juros ou multa, que saem do total da conta.</span>}
                  {Number(p.desconto) > 0 && <span className="block text-xs text-atencao-texto" data-desconto-estorno>Teve {formatarMoeda(Number(p.desconto))} de desconto, que volta ao total da conta.</span>}
                </span>
              </label>
            </li>
          ))}
          {lista.length === 0 && <li><PrimeiraVez compacto frase="Nenhum pagamento para estornar." /></li>}
        </ul>
      )}
      <FormField label="Motivo" required>
        <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={500} placeholder="Ex.: pagamento lançado na conta errada" aria-label="Motivo do estorno" />
      </FormField>
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="secondary" onClick={onCancelar} disabled={salvando}>Voltar</Button>
        <Button variant="danger" loading={salvando} onClick={() => void estornar()} disabled={!sel || !!conciliado} data-confirmar-estorno>
          <Undo2 className="w-4 h-4" /> Estornar {sel ? formatarMoeda(sel.valor) : ""}
        </Button>
      </div>
    </div>
  );
}
