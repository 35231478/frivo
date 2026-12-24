"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Copy, Hourglass, Loader2, MessageSquareWarning, PenLine, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { abaPendente } from "@/components/orcamento/envio-proposta";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { AssinaturaDoCliente } from "@/components/os/aceite-assinatura";
import { Estrelas } from "@/components/os/estrelas";
import { formatarDataHora } from "@/lib/utils";
import { MOTIVO_AUSENTE, foiAusencia, ROTULO_ESTADO, notaDoAceite, provaDoAceite, recadoDoPedido, rotuloDaOs, rotuloDoAceite, temRessalva, textoAguardandoAceite, textoDaRecusa, textoDoAceite, textoDoCanal, type AceiteLocal, type EstadoAceite } from "@/lib/os/aceite";
import { atualizarSino } from "@/lib/ui/sino";
import type { AceiteDaOs, PedidoDeAceite } from "@/lib/os/aceite-server";

interface Resposta { estado: EstadoAceite; statusOs: string; aceite: AceiteDaOs | null; caminhoPublico: string | null; pedirAvaliacao?: boolean; erro?: string }

/**
 * Aceite do cliente na OS (escritório): "concluída, aguardando confirmação do cliente" até o aceite.
 * Quem tem "OS › Editar" envia o link (um clique: e-mail + WhatsApp), copia o link ou colhe a
 * assinatura na hora. Confirmado, mostra a prova: quem, quando, como e de onde — e a RESSALVA do
 * cliente, quando há. Abrir a OS (quem tem "OS › Editar") dá a confirmação por vista: sai do sino.
 */
/** O estado e as ações do aceite de uma OS: a tela da OS usa no cabeçalho (o botão e o Mais) e no fim do atendimento */
export function useAceiteOs({ osId, statusOs, aoMudar }: {
  osId: string; statusOs: string;
  /** Avisa a tela da OS (o selo do cabeçalho e o "o que falta" acompanham) */
  aoMudar?: (aceite: { situacao: string; nome: string | null; confirmadoEm: string | null; metodo: string | null; ressalva: string | null } | null) => void;
}) {
  const { pode } = usePermissoes();
  const podeEditar = pode("ordens", "editar");
  const [dados, setDados] = useState<Resposta | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [assinando, setAssinando] = useState(false);
  const [ausente, setAusente] = useState(false);
  const [erro, setErro] = useState("");

  const guardar = useCallback((d: Resposta) => {
    setDados(d);
    aoMudar?.(d.aceite ? { situacao: d.aceite.situacao, nome: d.aceite.nome, confirmadoEm: d.aceite.confirmadoEm, metodo: d.aceite.metodo, ressalva: d.aceite.ressalva } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const carregar = useCallback(async () => {
    try {
      const res = await fetch(`/api/ordens/${osId}/aceite`);
      const d = await res.json().catch(() => ({}));
      if (res.ok) guardar(d);
    } catch { /* sem conexão: o cartão não aparece */ }
  }, [osId, guardar]);
  // Relê quando o status da OS muda (concluir abre o aceite; reabrir tira o "aguardando")
  useEffect(() => { void carregar(); }, [carregar, statusOs]);

  // O cliente confirmou e ninguém do escritório tinha aberto a OS: quem pode tratar (OS › Editar) abriu
  // agora — a confirmação está vista e o aviso sai do sino. Uma vez por tela aberta.
  const vistoPedido = useRef(false);
  const naoVisto = dados?.estado === "CONFIRMADO" && !!dados.aceite && !dados.aceite.vistoEm;
  useEffect(() => {
    if (!naoVisto || !podeEditar || vistoPedido.current) return;
    vistoPedido.current = true;
    fetch(`/api/ordens/${osId}/aceite/visto`, { method: "POST" }).then((r) => { if (r.ok) atualizarSino(); }).catch(() => {});
  }, [naoVisto, podeEditar, osId]);

  /** `canal`: só por e-mail ou só pelo WhatsApp (a janela Compartilhar); sem ele, os dois */
  async function enviar(canal?: "email" | "whatsapp") {
    setErro(""); setEnviando(true);
    // abre já no clique: depois de esperar o servidor, o navegador bloquearia (só quando pode ir ao WhatsApp)
    const aba = canal === "email" ? { ir: () => {}, fechar: () => {} } : abaPendente();
    try {
      const res = await fetch(`/api/ordens/${osId}/aceite/enviar${canal ? `?canal=${canal}` : ""}`, { method: "POST" });
      const d: PedidoDeAceite & { erro?: string } = await res.json().catch(() => ({}));
      if (!res.ok) { aba.fechar(); setErro(d.erro ?? "Não foi possível enviar. Tente de novo."); return; }
      if (d.whatsappUrl) aba.ir(d.whatsappUrl); else aba.fechar();
      if (d.canal === "LINK") { try { await navigator.clipboard.writeText(d.publicUrl); } catch { setErro(`Copie o link: ${d.publicUrl}`); } }
      const recado = recadoDoPedido({ whatsapp: !!d.whatsappUrl, emailEnviado: d.emailEnviado, emailPara: d.emailPara, erroEmail: d.erroEmail });
      toast(recado.texto, recado.tipo);
      await carregar();
    } catch { aba.fechar(); setErro("Sem conexão. Tente de novo."); } finally { setEnviando(false); }
  }
  async function copiar() {
    if (!dados?.caminhoPublico) return;
    const url = `${window.location.origin}${dados.caminhoPublico}`;
    try { await navigator.clipboard.writeText(url); toast("Link copiado."); } catch { setErro(`Copie o link: ${url}`); }
  }
  async function assinar(d: AceiteLocal): Promise<string | null> {
    const res = await fetch(`/api/ordens/${osId}/aceite`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d) });
    const r = await res.json().catch(() => ({}));
    if (!res.ok) return r.erro ?? "Não foi possível registrar o aceite. Tente de novo.";
    setAssinando(false);
    toast("Aceite do cliente registrado.");
    await carregar();
    return null;
  }

  async function registrarAusente(observacao: string): Promise<string | null> {
    try {
      const res = await fetch(`/api/ordens/${osId}/aceite/ausente`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ observacao: observacao.trim() || null }) });
      const r = await res.json().catch(() => ({}));
      if (!res.ok) return r.erro ?? "Não foi possível registrar. Tente de novo.";
    } catch { return "Sem conexão. Tente de novo."; }
    setAusente(false);
    toast("Cliente ausente registrado.");
    await carregar();
    return null;
  }

  const estado = dados?.estado ?? null;
  const aceite = dados?.aceite ?? null;
  // OS concluída antes de existir o aceite: quem edita pode pedir a confirmação mesmo assim
  const semRegistro = !!dados && dados.estado === "NAO_SE_APLICA" && dados.statusOs === "CONCLUIDA" && !aceite;
  /** Há o que pedir ao cliente e quem olha pode pedir: as ações (enviar, copiar, colher) estão à mão */
  const pedir = podeEditar && (estado === "AGUARDANDO" || semRegistro);
  return {
    dados, estado, aceite, semRegistro, podeEditar, pedir, enviando, erro, assinando,
    enviar, copiar, colher: () => { setErro(""); setAssinando(true); }, fecharAssinatura: () => setAssinando(false), assinar,
    ausente, abrirAusente: () => { setErro(""); setAusente(true); }, fecharAusente: () => setAusente(false), registrarAusente,
  };
}
export type ControleAceite = ReturnType<typeof useAceiteOs>;

/** A prova do aceite: quem, quando, como e de onde — e a ressalva e a avaliação, quando há */
function AceiteConfirmado({ aceite }: { aceite: AceiteDaOs }) {
  // Com ressalva o serviço está confirmado, mas o cartão chama a atenção: há algo a tratar com o cliente
  const comRessalva = temRessalva(aceite);
  const Icone = comRessalva ? MessageSquareWarning : CheckCircle2;
  const nota = notaDoAceite(aceite);
  return (
      <section className={`${comRessalva ? "bg-atencao-claro border-atencao/30" : "bg-ok-claro border-ok/20"} border rounded-card px-4 py-3 flex items-start gap-3 flex-wrap`}
        data-aceite-os="CONFIRMADO" data-aceite-com-ressalva={comRessalva ? "sim" : "nao"}>
        <Icone className={`w-5 h-5 shrink-0 mt-0.5 ${comRessalva ? "text-atencao-texto" : "text-ok-texto"}`} aria-hidden />
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className={`text-sm font-semibold ${comRessalva ? "text-atencao-texto" : "text-ok-texto"}`} data-aceite-titulo>{rotuloDoAceite("CONFIRMADO", comRessalva)}</p>
          <p className="text-sm text-ink" data-aceite-quem>{textoDoAceite(aceite)}</p>
          <p className="text-xs text-ink-muted" data-aceite-prova>{provaDoAceite(aceite)}</p>
          {comRessalva && (
            <p className="text-sm text-ink break-words whitespace-pre-wrap" data-aceite-ressalva><strong>Ressalva do cliente:</strong> {aceite.ressalva}</p>
          )}
          {nota && (
            <div className="pt-1 space-y-0.5" data-aceite-avaliacao={nota}>
              <p className="text-sm text-ink flex items-center gap-2 flex-wrap"><strong>Avaliação do cliente:</strong> <Estrelas nota={nota} /></p>
              {aceite.avaliacaoComentario && <p className="text-sm text-ink break-words whitespace-pre-wrap" data-aceite-avaliacao-comentario>{aceite.avaliacaoComentario}</p>}
            </div>
          )}
        </div>
        {aceite.assinatura && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={aceite.assinatura} alt={`Assinatura de ${aceite.nome ?? "cliente"}`} className="h-14 max-w-[10rem] object-contain bg-white rounded border border-surface-border" data-aceite-assinatura />
        )}
      </section>
  );
}

/** O modal da assinatura na hora (o mesmo para a faixa e para o botão do cabeçalho) */
function ModalDoAceite({ controle, numero, cliente }: { controle: ControleAceite; numero: string; cliente: string }) {
  return (
    <Modal aberto={controle.assinando} onFechar={controle.fecharAssinatura} titulo="Aceite do cliente">
      {controle.assinando && <AssinaturaDoCliente resumo={`${rotuloDaOs(numero)} · ${cliente}`} aoConfirmar={controle.assinar} aoCancelar={controle.fecharAssinatura}
        pedirAvaliacao={!!controle.dados?.pedirAvaliacao} />}
    </Modal>
  );
}

/** Cliente ausente: quem registra responde pelo próprio nome; a confirmação do cliente segue pendente */
function ModalClienteAusente({ controle, numero, cliente }: { controle: ControleAceite; numero: string; cliente: string }) {
  const [observacao, setObservacao] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  async function registrar() {
    setErro(""); setSalvando(true);
    const falha = await controle.registrarAusente(observacao);
    setSalvando(false);
    if (falha) setErro(falha);
  }
  return (
    <Modal aberto onFechar={controle.fecharAusente} titulo="Cliente ausente">
      <div className="space-y-4" data-cliente-ausente>
        <p className="text-sm text-ink"><strong>{rotuloDaOs(numero)} · {cliente}</strong></p>
        <p className="text-sm text-ink-muted">Fica registrado quem informou, o dia e a hora. A confirmação do cliente continua pendente.</p>
        {erro && <p role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-ausente>{erro}</p>}
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-ink">Observação</span>
          <Textarea value={observacao} onChange={(e) => setObservacao(e.target.value.slice(0, 280))} rows={2} aria-label="Observação" data-observacao-ausente />
        </label>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={controle.fecharAusente} disabled={salvando}>Cancelar</Button>
          <Button type="button" onClick={() => void registrar()} loading={salvando} data-registrar-ausente>Registrar</Button>
        </div>
      </div>
    </Modal>
  );
}

/**
 * Na tela da OS (ficha da OS): o aceite no fim do atendimento. Confirmado, a prova. Aguardando, nada de faixa
 * (o status já está na frase do topo e as ações no botão "Pedir a confirmação do cliente" ou no Mais):
 * só o modal da assinatura (o erro de um envio aparece no cabeçalho, perto do botão).
 */
export function AceiteNaOs({ controle, numero, cliente }: { controle: ControleAceite; numero: string; cliente: string }) {
  if (controle.estado === "CONFIRMADO" && controle.aceite) return <AceiteConfirmado aceite={controle.aceite} />;
  const recusa = controle.estado === "AGUARDANDO" ? controle.aceite?.recusa ?? null : null;
  if (!controle.pedir && !recusa) return null;
  return (
    <div data-aceite-os={controle.semRegistro ? "SEM_REGISTRO" : "AGUARDANDO"} className="empty:hidden">
      {recusa && <ClienteNaoAssinou recusa={recusa} />}
      {/* o erro de um envio aparece no cabeçalho, perto do botão */}
      <ModalDoAceite controle={controle} numero={numero} cliente={cliente} />
      {controle.ausente && <ModalClienteAusente controle={controle} numero={numero} cliente={cliente} />}
    </div>
  );
}

/** O cliente estava no local e não assinou: o motivo que o técnico registrou, à vista de quem vai pedir a confirmação */
function ClienteNaoAssinou({ recusa }: { recusa: NonNullable<AceiteDaOs["recusa"]> }) {
  return (
    <section className="bg-atencao-claro border border-atencao/30 rounded-card px-4 py-3 flex items-start gap-3" data-aceite-recusado>
      <MessageSquareWarning className="w-5 h-5 shrink-0 mt-0.5 text-atencao-texto" aria-hidden />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-sm font-semibold text-atencao-texto">{foiAusencia(recusa) ? MOTIVO_AUSENTE : "Cliente não assinou"}</p>
        <p className="text-sm text-ink break-words">{textoDaRecusa(recusa)}</p>
      </div>
    </section>
  );
}

/** O último pedido de confirmação (quando e por onde), para quem vai pedir de novo */
export function textoDoUltimoPedido(aceite: AceiteDaOs | null): string | null {
  if (!aceite?.enviadoEm) return null;
  return `Último pedido em ${formatarDataHora(aceite.enviadoEm)}, ${textoDoCanal(aceite.enviadoCanal)}${aceite.enviadoPara ? ` (${aceite.enviadoPara})` : ""}.`;
}

export function OsAceite({ osId, numero, cliente, statusOs, financeiro, aoMudar }: {
  osId: string; numero: string; cliente: string; statusOs: string;
  /** QA-67: o financeiro da OS (faturada, paga, sem módulo) para a frase do "aguardando" */
  financeiro?: Omit<Parameters<typeof textoAguardandoAceite>[0], "semRegistro">;
  /** Avisa a tela da OS (o selo do cabeçalho e o "o que falta" acompanham) */
  aoMudar?: (aceite: { situacao: string; nome: string | null; confirmadoEm: string | null; metodo: string | null; ressalva: string | null } | null) => void;
}) {
  const controle = useAceiteOs({ osId, statusOs, aoMudar });
  const { dados, estado, aceite, semRegistro, podeEditar, enviando, erro, enviar, copiar, colher } = controle;

  if (!dados) return null;
  if (estado === "NAO_SE_APLICA" && !(semRegistro && podeEditar)) return null;
  if (estado === "CONFIRMADO" && aceite) return <AceiteConfirmado aceite={aceite} />;

  return (
    <section className="bg-atencao-claro border border-atencao/20 rounded-card px-4 py-3 space-y-2" data-aceite-os={semRegistro ? "SEM_REGISTRO" : "AGUARDANDO"}>
      <div className="flex items-start gap-3 flex-wrap">
        <Hourglass className="w-5 h-5 text-atencao-texto shrink-0 mt-0.5" aria-hidden />
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="text-sm font-semibold text-atencao-texto" data-aceite-titulo>{semRegistro ? "Sem confirmação do cliente" : ROTULO_ESTADO.AGUARDANDO}</p>
          <p className="text-sm text-ink">
            {textoAguardandoAceite({ semRegistro, ...financeiro })}
          </p>
          {aceite?.recusa && <p className="text-sm text-ink break-words"><strong>Cliente não assinou:</strong> {textoDaRecusa(aceite.recusa)}</p>}
          {aceite?.enviadoEm && (
            <p className="text-xs text-ink-muted" data-aceite-envio>
              {textoDoUltimoPedido(aceite)}
            </p>
          )}
        </div>
        {podeEditar && (
          <div className="flex items-center gap-2 flex-wrap" data-acoes-aceite>
            <Button type="button" size="sm" onClick={() => void enviar()} loading={enviando} data-enviar-aceite><Send className="w-4 h-4" aria-hidden /> Enviar ao cliente</Button>
            {!semRegistro && (
              <>
                <Button type="button" size="sm" variant="secondary" onClick={copiar} data-copiar-aceite><Copy className="w-4 h-4" aria-hidden /> Copiar link</Button>
                <Button type="button" size="sm" variant="secondary" onClick={colher} data-colher-aceite><PenLine className="w-4 h-4" aria-hidden /> Colher assinatura</Button>
              </>
            )}
          </div>
        )}
      </div>
      {enviando && <p className="text-xs text-ink-muted flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden /> Enviando…</p>}
      {erro && <p role="alert" className="text-sm text-atrasado-texto break-all" data-erro-aceite-os>{erro}</p>}
      <ModalDoAceite controle={controle} numero={numero} cliente={cliente} />
    </section>
  );
}
