"use client";

import { useId, useRef, useState, useSyncExternalStore } from "react";
import SignatureCanvas from "react-signature-canvas";
import { useAssinaturaPreservada } from "@/lib/assinatura-quadro";
import { useAtualizarPagina } from "@/components/public/atualizar-pagina";
import { Button } from "@/components/ui/button";
import { AlertCircle, CheckCircle2, Eraser, Loader2, PenLine } from "lucide-react";
import { MSG_SEM_CONEXAO, foiRespondido, temVersaoNova } from "@/lib/publico/ja-respondido";
import { neutro } from "@/lib/ui/tokens";
import { DiasDePreferencia } from "@/components/orcamento/dias-de-preferencia";
import { SEM_DIAS, arrumarDias, problemaNoDia, type DiasDoCliente } from "@/lib/orcamentos/dias-do-cliente";

const TEXTO_TRES_CAMINHOS = "Para aprovar, assine abaixo. Para recusar, informe o motivo. Para mudar algo, peça ajuste.";

const semAviso = () => () => undefined;

function mascararCpf(v: string): string {
  const n = v.replace(/\D/g, "").slice(0, 11);
  if (n.length <= 3) return n;
  if (n.length <= 6) return `${n.slice(0, 3)}.${n.slice(3)}`;
  if (n.length <= 9) return `${n.slice(0, 3)}.${n.slice(3, 6)}.${n.slice(6)}`;
  return `${n.slice(0, 3)}.${n.slice(3, 6)}.${n.slice(6, 9)}-${n.slice(9)}`;
}

/**
 * Aceite no link público: nome, CPF e assinatura. O servidor grava também data/hora e IP (o texto
 * avisa). `onRecusar` mostra, ao lado, o caminho para recusar com motivo (RecusaPublica). `onPedirAjuste` (PC2-13),
 * o terceiro caminho: pedir uma mudança com um comentário, sem recusar (PedidoAjustePublico).
 * `noAparelho` (24/12): dentro da janela "Assinar agora" do orçamento, já aberto e sem o cartão em volta.
 */
export function AprovacaoPublica({ token, versao, nomeSugerido, onRecusar, onPedirAjuste, noAparelho, comDias }: {
  /** Serviço a agendar: o cliente pode indicar até três dias e o período (lib/orcamentos/dias-do-cliente) */ comDias?: boolean;
  token: string; /** O que o cliente leu (lib/publico/ja-respondido) */ versao?: string; /** O contato logado no portal deste cliente: o nome já vem, e pode ser trocado */ nomeSugerido?: string | null; onRecusar?: () => void; onPedirAjuste?: () => void; noAparelho?: { nome: string; aoAprovar: () => void };
}) {
  const { atualizando, atualizar, mostrarResultado } = useAtualizarPagina();
  // Na internet lenta o documento aparece uns 5 s antes de a página responder: até lá os botões ficam desligados, com o
  // sinal de carregando (o toque se perdia calado)
  const pronta = useSyncExternalStore(semAviso, () => true, () => false);
  const campoId = useId();
  const sigRef = useRef<SignatureCanvas | null>(null);
  useAssinaturaPreservada(sigRef);
  const [aberto, setAberto] = useState(!!noAparelho);
  const [nome, setNome] = useState(noAparelho?.nome ?? nomeSugerido ?? "");
  const [cpf, setCpf] = useState("");
  const [preferencia, setPreferencia] = useState<DiasDoCliente>(SEM_DIAS);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  function limparAssinatura() {
    sigRef.current?.clear();
  }

  async function confirmar() {
    setErro("");
    if (nome.trim().length < 3) return setErro("Informe o nome completo.");
    if (cpf.replace(/\D/g, "").length !== 11) return setErro("CPF inválido: confira os dígitos.");
    const dias = arrumarDias(preferencia.dias), diaRuim = dias.map((d) => problemaNoDia(d)).find(Boolean);
    if (diaRuim) return setErro(`Dias de preferência: ${diaRuim[0].toLowerCase()}${diaRuim.slice(1)}`);
    if (!sigRef.current || sigRef.current.isEmpty()) {
      return setErro("Assine no quadro para confirmar.");
    }
    const dataUrl = sigRef.current.getCanvas().toDataURL("image/png");

    setEnviando(true);
    try {
      const res = await fetch(`/api/publico/orcamentos/${token}/aprovar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome: nome.trim(), cpf, assinaturaUrl: dataUrl, versao, ...(comDias && { dias, periodo: preferencia.periodo }) }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (foiRespondido(err)) { if (noAparelho) return noAparelho.aoAprovar(); mostrarResultado(); } // a resposta de antes se perdeu: a página mostra o que vale
        else if (temVersaoNova(err)) { limparAssinatura(); atualizar(); } // o documento passa a ser a versão nova, e a assinatura era da antiga
        setErro(err.erro ?? "Não foi possível registrar a aprovação. Tente de novo.");
        return;
      }
      if (noAparelho) noAparelho.aoAprovar(); else mostrarResultado();
    } catch {
      setErro(MSG_SEM_CONEXAO);
    } finally {
      setEnviando(false);
    }
  }

  if (!aberto) {
    return (
      <div className="bg-white border border-surface-border rounded-card p-6 text-center shadow-card" data-resposta-publica>
        <h2 className="font-display text-ink text-xl font-bold mb-2">Responder esta proposta</h2>
        <p className="text-ink-muted text-sm mb-4">
          {onPedirAjuste ? TEXTO_TRES_CAMINHOS : "Para aprovar, assine abaixo. Para recusar, informe o motivo."}
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setAberto(true)}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-acento text-white hover:bg-acento-hover font-bold px-6 py-3 rounded-lg transition-colors disabled:opacity-60"
            disabled={!pronta} aria-busy={!pronta || undefined}
            data-abrir-aprovacao
          >
            {pronta ? <PenLine className="w-5 h-5" /> : <Loader2 className="w-5 h-5 animate-spin" aria-hidden />}
            Aprovar proposta
          </button>
          {onRecusar && (
            <button
              type="button"
              onClick={onRecusar}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-white border border-surface-border text-ink hover:bg-surface-alt font-semibold px-6 py-3 rounded-lg transition-colors disabled:opacity-60"
              disabled={!pronta}
              data-abrir-recusa
            >
              Recusar
            </button>
          )}
          {onPedirAjuste && (
            <button
              type="button"
              onClick={onPedirAjuste}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-white border border-surface-border text-ink hover:bg-surface-alt font-semibold px-6 py-3 rounded-lg transition-colors disabled:opacity-60"
              disabled={!pronta}
              data-abrir-ajuste
            >
              Pedir ajuste
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={noAparelho ? "space-y-4" : "bg-white border border-acento/40 rounded-card p-6 space-y-4 shadow-card"}>
      {!noAparelho && <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-ink flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 text-success-600" />
          Confirmar aprovação
        </h2>
        <button
          type="button"
          onClick={() => setAberto(false)}
          className="-my-2 -mr-2 min-h-[44px] px-2 text-sm text-ink-muted hover:text-ink"
        >
          Cancelar
        </button>
      </div>}

      {erro && (
        <div role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {erro}
        </div>
      )}

      <div className="space-y-3">
        <div>
          <label htmlFor={`${campoId}-nome`} className="text-sm font-semibold text-ink">Nome completo</label>
          <input id={`${campoId}-nome`} autoComplete="name"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Como no documento de identidade"
            className="mt-1 w-full bg-white border border-surface-border rounded-lg px-3 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:outline-none focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10 transition-all"
            disabled={enviando || atualizando}
          />
        </div>
        <div>
          <label htmlFor={`${campoId}-cpf`} className="text-sm font-semibold text-ink">CPF</label>
          <input id={`${campoId}-cpf`}
            value={cpf}
            onChange={(e) => setCpf(mascararCpf(e.target.value))}
            placeholder="000.000.000-00"
            inputMode="numeric"
            className="mt-1 w-full bg-white border border-surface-border rounded-lg px-3 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:outline-none focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10 transition-all"
            disabled={enviando || atualizando}
          />
        </div>
        {comDias && <DiasDePreferencia valor={preferencia} onChange={setPreferencia} desligado={enviando || atualizando} />}
        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-sm font-semibold text-ink">Assinatura</span>
            <button
              type="button"
              onClick={limparAssinatura}
              className="-my-2 -mr-2 min-h-[44px] px-2 text-sm text-ink-muted hover:text-primary-600 inline-flex items-center gap-1"
            >
              <Eraser className="w-3 h-3" /> Limpar
            </button>
          </div>
          <div className="bg-surface-alt border-2 border-dashed border-surface-border rounded-lg overflow-hidden touch-none">
            <SignatureCanvas
              ref={sigRef}
              clearOnResize={false}
              penColor={neutro.texto}
              canvasProps={{
                className: "w-full h-40 bg-white",
                "aria-label": "Quadro da assinatura",
              }}
            />
          </div>
          <p className="text-xs text-ink-subtle mt-1">Assine com o dedo ou o mouse.</p>
        </div>
      </div>

      <p className="text-xs text-ink-muted" data-aviso-registro>
        A aprovação registra nome, CPF, data, hora e endereço IP.
      </p>

      <Button
        variant="success"
        onClick={confirmar}
        loading={enviando || atualizando}
        className="w-full justify-center text-base py-3" data-confirmar-aprovacao
      >
        <CheckCircle2 className="w-5 h-5" /> Confirmar aprovação
      </Button>
    </div>
  );
}
