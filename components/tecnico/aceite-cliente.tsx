"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, PenLine, Send } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { cn } from "@/lib/utils";
import { abaPendente } from "@/components/orcamento/envio-proposta";
import { AssinaturaDoCliente } from "@/components/os/aceite-assinatura";
import { useTecnico } from "@/components/tecnico/contexto";
import { MSG_SEM_ESPACO } from "@/lib/tecnico/offline/armazenamento";
import { nomeParaAceite, sugestaoParaAceite } from "@/lib/tecnico/acompanhante";
import { aceiteNoApp, aceitesParaRefazer, MOTIVOS_SEM_ASSINATURA, MSG_ASSINATURA_JA_SUBIU, MSG_ASSINATURA_NO_RELATORIO, MSG_MOTIVO_RECUSA, motivoDaRecusa, RECUSA_MAX, recadoDoPedido, rotuloDaOs, textoDaRecusa, textoDoAceite, type AceiteLocal } from "@/lib/os/aceite";
import type { ExecucaoTela, NovaOperacao, OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";
import type { PedidoDeAceite } from "@/lib/os/aceite-server";

/** g2-50: o (i) e os avisos curtos */
export const DICA_ACEITE = "Com alguém do cliente no local, peça a assinatura. Sem ninguém, envie o link para a confirmação.";
export const MSG_ACEITE_SEM_SINAL = "Sem sinal: envie o link depois.";
export const MSG_ACEITE_SEM_CANAL = "Cliente sem WhatsApp ou e-mail. Fica pendente no portal.";
/** g2-49: o botão enquanto as gravações desta OS sobem (o link sai sozinho depois) */
export const ROTULO_ENVIANDO_GRAVACOES = "Enviando gravações…";

/**
 * Aceite do cliente no app do técnico, depois de concluir a atividade que fecha a OS. Dois caminhos:
 *  - o responsável está no local: ele assina na tela (nome + assinatura) — vale sem sinal, sobe pela fila;
 *  - não há ninguém: UM toque manda o link (o e-mail sai do servidor; o WhatsApp abre com a mensagem
 *    pronta). Precisa de sinal; sem ele, a confirmação já fica pendente no portal do cliente.
 * N11: enquanto a assinatura colhida aqui ainda não subiu, "Refazer assinatura" abre o quadro de novo e a nova toma o
 * lugar da que estava na fila. Depois de subir, não se refaz (o servidor mantém a primeira).
 */
export function AceiteNaOs({ r, x, aEnviar, registrar, fila = [] }: {
  r: RetratoAtividade; x: ExecucaoTela; aEnviar: number; registrar: (ops: NovaOperacao[]) => Promise<void>;
  /** A fila desta atividade (N11: a assinatura ainda no aparelho se refaz) */
  fila?: OperacaoFila[];
}) {
  const { config, estado, motor } = useTecnico();
  const [assinando, setAssinando] = useState(false);
  const [recusando, setRecusando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [pedido, setPedido] = useState<string | null>(null);
  // g2-49: o toque com gravações ainda subindo fica esperando a fila desta OS esvaziar (a aba já aberta no toque)
  const [aguardandoFila, setAguardandoFila] = useState(false);
  const abaEsperando = useRef<ReturnType<typeof abaPendente> | null>(null);
  const situacao = aceiteNoApp({ atividadeConcluida: x.atividade.status === "CONCLUIDA", retrato: r.aceite, aceiteLocal: x.aceiteLocal });
  const semSinal = estado.situacao === "offline" || (typeof navigator !== "undefined" && navigator.onLine === false);
  useEffect(() => {
    if (!aguardandoFila || aEnviar > 0 || semSinal) return;
    const aba = abaEsperando.current;
    abaEsperando.current = null;
    setAguardandoFila(false);
    if (aba) void pedirLink(aba);
  }, [aguardandoFila, aEnviar, semSinal]); // eslint-disable-line react-hooks/exhaustive-deps
  if (situacao === "NAO_OFERECE") return null;

  const cliente = (config.exibirDadosCliente && r.cartao.cliente) || x.atividade.titulo;
  const refazivel = situacao === "COLHIDO_NO_APARELHO" && aceitesParaRefazer(fila, x.atividade.id).length > 0;

  async function assinar(d: AceiteLocal): Promise<string | null> {
    // N11: refazendo — a que estava na fila sai primeiro (só se ainda não subiu nem está subindo agora)
    if (situacao === "COLHIDO_NO_APARELHO") {
      const velhas = motor ? aceitesParaRefazer(await motor.banco.filaDaAtividade(x.atividade.id), x.atividade.id) : [];
      if (!velhas.length || !motor || !(await motor.retirarPendentes(velhas.map((o) => o.seq!)))) return MSG_ASSINATURA_JA_SUBIU;
    }
    try { await registrar([{ tipo: "aceite", atividadeId: x.atividade.id, dados: d }]); }
    catch { return MSG_SEM_ESPACO; }
    setAssinando(false);
    // C5 (auditoria 05/12): um nome só — "Confirmação do cliente" (sem "Aceite" no app do técnico)
    // g2-19: "celular" (o "aparelho" se confundia com o de ar)
    toast(semSinal ? "Confirmação guardada no celular: sobe quando houver sinal." : "Confirmação do cliente registrada.");
    return null;
  }

  // O quadro de assinatura, no MESMO lugar nos dois estados (refazer passa por "sem assinatura" por um instante)
  const quadro = (
    <Modal aberto={assinando} onFechar={() => setAssinando(false)} titulo="Confirmação do cliente">
      {assinando && <AssinaturaDoCliente resumo={`${rotuloDaOs(r.cartao.osNumero)} · ${cliente}`} aoConfirmar={assinar} aoCancelar={() => setAssinando(false)}
        pedirAvaliacao={!!r.aceite?.pedirAvaliacao} telaCheia nomeInicial={nomeParaAceite(x.acompanhante)} sugestaoNome={sugestaoParaAceite(x.acompanhante)} />}
    </Modal>
  );

  if (situacao === "CONFIRMADO" || situacao === "COLHIDO_NO_APARELHO") {
    const texto = situacao === "CONFIRMADO" ? textoDoAceite({ nome: r.aceite!.nome, confirmadoEm: r.aceite!.confirmadoEm }) : textoDoAceite({ nome: x.aceiteLocal!.nome, confirmadoEm: x.aceiteLocal!.em });
    return (
      <>
        {/* Direção A (21/12): uma linha curta no cartão branco, logo abaixo do cartão escuro da concluída */}
        <section className="rounded-card bg-white border border-surface-border px-4 py-3 text-ink flex items-start gap-2" data-aceite-app={situacao}>
          <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-success-600" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">Confirmação do cliente</span>
            <span className="block text-sm text-ink-muted" data-aceite-app-texto>{texto}{situacao === "COLHIDO_NO_APARELHO" && aEnviar > 0 ? " (a enviar)" : ""}</span>
            {refazivel && (
              <button type="button" onClick={() => setAssinando(true)} data-aceite-refazer
                className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-primary-700 min-h-[44px]">
                <PenLine className="w-4 h-4" aria-hidden /> Refazer assinatura
              </button>
            )}
          </span>
        </section>
        {quadro}
      </>
    );
  }

  // O último registro vale: o deste aparelho (ainda na fila) ou o do servidor
  const recusa = x.recusaLocal ?? r.aceite?.recusa ?? null;
  async function naoAssinou(motivo: string) {
    try { await registrar([{ tipo: "aceiteRecusado", atividadeId: x.atividade.id, dados: { motivo } }]); }
    catch { toast(MSG_SEM_ESPACO, "erro"); return; }
    setRecusando(false);
    toast(semSinal ? "Registro guardado no celular: sobe quando houver sinal." : "Registrado: o escritório vê o motivo na OS.");
  }

  async function enviarLink() {
    if (semSinal) { toast(MSG_ACEITE_SEM_SINAL, "info"); return; }
    const aba = abaPendente(); // abre já no toque: depois de esperar o servidor, o navegador bloquearia
    // g2-49: com gravações desta OS ainda subindo, o app espera a fila esvaziar e gera o link sozinho (antes, pedia
    // para o técnico esperar e tocar de novo)
    if (aEnviar > 0) { abaEsperando.current = aba; setAguardandoFila(true); return; }
    await pedirLink(aba);
  }

  async function pedirLink(aba: ReturnType<typeof abaPendente>) {
    setEnviando(true);
    try {
      const res = await fetch(`/api/ordens/${x.os.id}/aceite/enviar`, { method: "POST" });
      const d: PedidoDeAceite & { erro?: string } = await res.json().catch(() => ({}));
      if (!res.ok) { aba.fechar(); toast(d.erro ?? "Não foi possível enviar o link. Tente de novo.", "erro"); return; }
      if (d.whatsappUrl) aba.ir(d.whatsappUrl); else aba.fechar();
      const recado = d.whatsappUrl || d.emailEnviado
        ? recadoDoPedido({ whatsapp: !!d.whatsappUrl, emailEnviado: d.emailEnviado, emailPara: d.emailPara, erroEmail: d.erroEmail })
        : { tipo: "info" as const, texto: MSG_ACEITE_SEM_CANAL };
      toast(recado.texto, recado.tipo);
      setPedido(recado.texto);
    } catch { aba.fechar(); toast("Sem conexão. Tente de novo.", "erro"); } finally { setEnviando(false); }
  }

  return (
    <>
      {/* g2-50: o cartão padrão (antes, a moldura dupla border-2 primary-200); o porquê fica no (i) */}
      <section className="rounded-card bg-white border border-surface-border p-3 space-y-3" data-aceite-app="OFERECE">
        <div>
          <h2 className="text-base font-bold text-ink inline-flex items-center gap-1.5">Confirmação do cliente
            <Dica rotulo="Confirmação do cliente" texto={DICA_ACEITE} /></h2>
          {r.aceite?.noRelatorio && !recusa && <p className="text-sm text-ink-muted" data-aceite-no-relatorio>{MSG_ASSINATURA_NO_RELATORIO}</p>}
        </div>
        <div className="grid gap-2">
          <button type="button" onClick={() => setAssinando(true)} data-aceite-assinar
            className="w-full rounded-card bg-primary-600 text-white py-4 text-base font-bold inline-flex items-center justify-center gap-2 touch-target">
            <PenLine className="w-5 h-5" aria-hidden /> Cliente assina agora
          </button>
          <button type="button" onClick={enviarLink} disabled={enviando || aguardandoFila} data-aceite-enviar data-aguardando-fila={aguardandoFila || undefined}
            className="w-full rounded-card border border-surface-border bg-white text-ink py-3 text-sm font-semibold inline-flex items-center justify-center gap-2 touch-target disabled:opacity-60">
            <Send className="w-5 h-5" aria-hidden /> {aguardandoFila ? ROTULO_ENVIANDO_GRAVACOES : enviando ? "Enviando…" : "Enviar link ao cliente"}
          </button>
        </div>
        {recusa
          ? <p className="text-sm text-ink break-words" data-aceite-recusado><span className="font-semibold">Cliente não assinou:</span> {textoDaRecusa(recusa)}</p>
          : <button type="button" onClick={() => setRecusando(true)} data-aceite-recusou className="w-full min-h-[44px] text-sm font-semibold text-primary-700">Cliente não assinou</button>}
        {pedido && <p role="status" className="text-xs text-ink-muted" data-aceite-pedido>{pedido}</p>}
      </section>
      {quadro}
      {recusando && <FolhaNaoAssinou onFechar={() => setRecusando(false)} aoRegistrar={naoAssinou} />}
    </>
  );
}

/** "Cliente não assinou": um motivo da lista e, se precisar, o detalhe (só o detalhe também vale) */
function FolhaNaoAssinou({ onFechar, aoRegistrar }: { onFechar: () => void; aoRegistrar: (motivo: string) => Promise<void> }) {
  const [motivo, setMotivo] = useState<string | null>(null);
  const [detalhe, setDetalhe] = useState("");
  const [gravando, setGravando] = useState(false);
  const texto = motivoDaRecusa(motivo, detalhe);
  const pronto = texto.length >= 3;
  return (
    <Modal aberto folha titulo="Cliente não assinou" onFechar={onFechar}>
      <div className="space-y-4" data-modal-recusa>
        <div className="grid gap-2" role="radiogroup" aria-label="Motivo">
          {MOTIVOS_SEM_ASSINATURA.map((m) => (
            <button key={m} type="button" role="radio" aria-checked={motivo === m} onClick={() => setMotivo(motivo === m ? null : m)} data-motivo-recusa={m}
              className={cn("w-full text-left rounded-card border px-4 py-3 min-h-[48px] text-base font-medium text-ink",
                motivo === m ? "border-primary-500 bg-primary-50 ring-2 ring-primary-500/30" : "border-surface-border bg-white")}>{m}</button>
          ))}
        </div>
        <label className="block space-y-1">
          <span className="text-sm font-medium text-ink">Detalhe (opcional)</span>
          <textarea value={detalhe} onChange={(e) => setDetalhe(e.target.value)} rows={2} maxLength={RECUSA_MAX} data-detalhe-recusa
            className="w-full rounded-card border border-surface-border px-3 py-3 text-base" />
        </label>
        <button type="button" disabled={!pronto || gravando} data-confirmar-recusa
          onClick={async () => { setGravando(true); try { await aoRegistrar(texto); } finally { setGravando(false); } }}
          className="w-full rounded-card bg-primary-600 text-white py-4 text-base font-bold active:bg-primary-700 disabled:opacity-40 touch-target">Registrar</button>
        {!pronto && <p className="text-sm text-ink-muted text-center">{MSG_MOTIVO_RECUSA}</p>}
      </div>
    </Modal>
  );
}
