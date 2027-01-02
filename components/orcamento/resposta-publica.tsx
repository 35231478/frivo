"use client";

import { useState } from "react";
import { AlertCircle, MessageSquareText, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAtualizarPagina } from "@/components/public/atualizar-pagina";
import { AprovacaoPublica } from "@/components/orcamento/aprovacao-publica";
import { MSG_SEM_CONEXAO, foiRespondido, temVersaoNova } from "@/lib/publico/ja-respondido";
import { cn } from "@/lib/utils";
import { MOTIVO_RECUSA_MAX, MOTIVO_RECUSA_MIN, MOTIVOS_RECUSA } from "@/lib/orcamentos/ciclo";
import { AJUSTE_MAX, AJUSTE_MIN } from "@/lib/orcamentos/ajuste";

const campo = "mt-1 w-full bg-white border border-surface-border rounded-lg px-3 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:outline-none focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10 transition-all";

/** Resposta do cliente no link público: aprovar (assinatura), recusar (nome + motivo) ou pedir ajuste (nome + comentário). `versao`: o que o cliente leu. `nomeSugerido`: quem abriu pelo portal. */
export function RespostaPublica({ token, versao, nomeSugerido, comDias }: { token: string; versao?: string; nomeSugerido?: string | null; comDias?: boolean }) {
  const [caminho, setCaminho] = useState<"aprovar" | "recusar" | "ajuste">("aprovar");
  if (caminho === "recusar") return <RecusaPublica token={token} versao={versao} nomeSugerido={nomeSugerido} onVoltar={() => setCaminho("aprovar")} />;
  if (caminho === "ajuste") return <PedidoAjustePublico token={token} versao={versao} nomeSugerido={nomeSugerido} onVoltar={() => setCaminho("aprovar")} />;
  return <AprovacaoPublica token={token} versao={versao} nomeSugerido={nomeSugerido} comDias={comDias} onRecusar={() => setCaminho("recusar")} onPedirAjuste={() => setCaminho("ajuste")} />;
}

const DICA_AJUSTE = "Itens, quantidades, prazo ou condição de pagamento";
const AVISO_AJUSTE = "O orçamento volta para a empresa revisar e enviar de novo. O pedido registra nome, data, hora e endereço IP.";

/** PC2-13: pedir ajuste, sem recusar. O orçamento volta para a revisão do escritório, que recebe o aviso */
export function PedidoAjustePublico({ token, versao, nomeSugerido, onVoltar }: { token: string; versao?: string; nomeSugerido?: string | null; onVoltar: () => void }) {
  const { atualizando, atualizar, mostrarResultado } = useAtualizarPagina();
  const [nome, setNome] = useState(nomeSugerido ?? "");
  const [comentario, setComentario] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function confirmar() {
    setErro("");
    if (nome.trim().length < 3) return setErro("Informe seu nome.");
    if (comentario.trim().length < AJUSTE_MIN) return setErro("Conte o que precisa mudar.");
    setEnviando(true);
    try {
      const res = await fetch(`/api/publico/orcamentos/${token}/ajuste`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome: nome.trim(), comentario: comentario.trim(), versao }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        if (foiRespondido(e)) mostrarResultado(); // a resposta de antes se perdeu: a página mostra o que vale
        else if (temVersaoNova(e)) atualizar(); // o documento desta página passa a ser a versão nova
        setErro(e.erro ?? "Não foi possível registrar o pedido de ajuste. Confira a internet e envie de novo.");
        return;
      }
      mostrarResultado();
    } catch {
      setErro(MSG_SEM_CONEXAO);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="bg-white border border-surface-border rounded-card p-6 space-y-4 shadow-card" data-form-ajuste>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-ink flex items-center gap-2">
          <MessageSquareText className="w-5 h-5 text-acento" aria-hidden /> Pedir ajuste
        </h2>
        <button type="button" onClick={onVoltar} className="-my-2 -mr-2 min-h-[44px] px-2 text-sm text-ink-muted hover:text-ink">Voltar</button>
      </div>
      {erro && (
        <div className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2 flex items-center gap-2" role="alert">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden /> {erro}
        </div>
      )}
      <div>
        <label htmlFor="ajuste-nome" className="text-sm font-semibold text-ink">Seu nome</label>
        <input id="ajuste-nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} className={campo} disabled={enviando || atualizando} data-ajuste-nome />
      </div>
      <div>
        <label htmlFor="ajuste-comentario" className="text-sm font-semibold text-ink">O que precisa mudar</label>
        <textarea id="ajuste-comentario" value={comentario} onChange={(e) => setComentario(e.target.value)} rows={4} maxLength={AJUSTE_MAX} className={campo} placeholder={DICA_AJUSTE} disabled={enviando || atualizando} data-ajuste-comentario />
      </div>
      <p className="text-xs text-ink-muted">{AVISO_AJUSTE}</p>
      <Button onClick={confirmar} loading={enviando || atualizando} className="w-full justify-center" data-confirmar-ajuste>
        Enviar pedido de ajuste
      </Button>
    </div>
  );
}

export function RecusaPublica({ token, versao, nomeSugerido, onVoltar }: { token: string; versao?: string; nomeSugerido?: string | null; onVoltar: () => void }) {
  const { atualizando, atualizar, mostrarResultado } = useAtualizarPagina();
  const [nome, setNome] = useState(nomeSugerido ?? "");
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function confirmar() {
    setErro("");
    if (nome.trim().length < 3) return setErro("Informe seu nome.");
    if (motivo.trim().length < MOTIVO_RECUSA_MIN) return setErro("Informe o motivo da recusa.");
    setEnviando(true);
    try {
      const res = await fetch(`/api/publico/orcamentos/${token}/recusar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome: nome.trim(), motivo: motivo.trim(), versao }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        if (foiRespondido(e)) mostrarResultado(); // a resposta de antes se perdeu: a página mostra o que vale
        else if (temVersaoNova(e)) atualizar(); // o documento desta página passa a ser a versão nova
        setErro(e.erro ?? "Não foi possível registrar a recusa. Confira a internet e envie de novo.");
        return;
      }
      mostrarResultado();
    } catch {
      setErro(MSG_SEM_CONEXAO);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="bg-white border border-surface-border rounded-card p-6 space-y-4 shadow-card" data-form-recusa>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-ink flex items-center gap-2">
          <XCircle className="w-5 h-5 text-atrasado" aria-hidden /> Recusar a proposta
        </h2>
        <button type="button" onClick={onVoltar} className="-my-2 -mr-2 min-h-[44px] px-2 text-sm text-ink-muted hover:text-ink">Voltar</button>
      </div>
      {erro && (
        <div className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2 flex items-center gap-2" role="alert">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden /> {erro}
        </div>
      )}
      <div>
        <label htmlFor="recusa-nome" className="text-sm font-semibold text-ink">Seu nome</label>
        <input id="recusa-nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} className={campo} disabled={enviando || atualizando} data-recusa-nome />
      </div>
      <div>
        <label htmlFor="recusa-motivo" className="text-sm font-semibold text-ink">Motivo</label>
        <div className="flex flex-wrap gap-1.5 mt-1.5" role="group" aria-label="Motivos rápidos">
          {MOTIVOS_RECUSA.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMotivo(m)}
              className={cn("min-h-[44px] rounded-full border px-3.5 text-sm transition-colors sm:min-h-[32px] sm:px-2.5 sm:text-xs", motivo === m ? "border-acento bg-acento-claro text-acento" : "border-surface-border text-ink-muted hover:border-acento hover:text-acento")}
              data-motivo-rapido={m}
            >
              {m}
            </button>
          ))}
        </div>
        <textarea id="recusa-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} maxLength={MOTIVO_RECUSA_MAX} className={campo} placeholder="O que não atendeu" disabled={enviando || atualizando} data-recusa-motivo />
      </div>
      <p className="text-xs text-ink-muted">A recusa registra nome, data, hora e endereço IP.</p>
      <Button variant="danger" onClick={confirmar} loading={enviando || atualizando} className="w-full justify-center" data-confirmar-recusa>
        Confirmar recusa
      </Button>
    </div>
  );
}
