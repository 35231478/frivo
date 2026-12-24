"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Eye, Mail, MessageCircle, RotateCcw, Send, XCircle, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { abaPendente } from "@/components/orcamento/envio-proposta";
import { ConferirEnviarRelatorio } from "@/components/os/conferir-enviar-relatorio";
import { cn, formatarDataHora } from "@/lib/utils";
import { ROTULO_CANAL, ROTULO_SITUACAO, type ModoEnvio } from "@/lib/relatorio-envio/regras";
import type { EnvioTela } from "@/lib/relatorio-envio/server";

export interface EnviosDaOs { modo: ModoEnvio; atividades: Record<string, { envios: EnvioTela[]; linkCurto: string | null }> }

/** O registro dos envios do relatório da OS (uma leitura para todas as atividades) */
export function useEnviosRelatorio(osId: string) {
  const [dados, setDados] = useState<EnviosDaOs | null>(null);
  const recarregar = useCallback(() => {
    fetch(`/api/ordens/${osId}/envio-relatorio`).then((r) => (r.ok ? r.json() : null)).then((d) => d?.atividades && setDados(d)).catch(() => {});
  }, [osId]);
  useEffect(() => { recarregar(); }, [recarregar]);
  return { dados, recarregar };
}

const ICONE_CANAL = { EMAIL: Mail, WHATSAPP: MessageCircle } as const;

/**
 * O ENVIO DO RELATÓRIO de uma atividade na OS (R2): "Revisar e enviar" (atividade concluída) e o registro de cada
 * envio, com a quem, o canal, quando, se o link já foi aberto e "Reenviar". Enviar, reenviar e mexer no link exigem
 * OS › Enviar relatório ao cliente.
 */
export function EnvioRelatorioAtividade({ osId, atividadeId, concluida, envios, onMudou }: {
  osId: string; atividadeId: string; concluida: boolean; envios: EnvioTela[]; onMudou: () => void;
}) {
  const { pode } = usePermissoes();
  const podeEnviar = pode("ordens", "enviarRelatorio");
  const [conferindo, setConferindo] = useState(false);
  const [reenviando, setReenviando] = useState<string | null>(null);

  async function reenviar(e: EnvioTela) {
    setReenviando(e.id);
    // WhatsApp: a janela abre no toque (o navegador bloqueia a que abre depois da resposta)
    const janela = e.canal === "WHATSAPP" ? abaPendente() : null;
    try {
      const r = await fetch(`/api/ordens/${osId}/atividades/${atividadeId}/envio-relatorio`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reenviar: e.id }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { janela?.fechar(); toast(d.erro ?? "Não foi possível reenviar. Tente de novo.", "erro"); return; }
      const [novo] = d.envios ?? [];
      if (novo?.whatsappUrl) janela?.ir(novo.whatsappUrl);
      else janela?.fechar();
      toast(novo?.situacao === "FALHOU" ? `Não enviado: ${novo.erro ?? "falha no envio"}.` : e.canal === "WHATSAPP" ? "WhatsApp aberto com a mensagem." : "Relatório reenviado.", novo?.situacao === "FALHOU" ? "erro" : "sucesso");
      onMudou();
    } catch {
      janela?.fechar();
      toast("Sem conexão. Tente de novo.", "erro");
    } finally { setReenviando(null); }
  }

  if (!concluida && envios.length === 0) return null;
  return (
    <div className="mt-3 border-t border-surface-linha pt-3 space-y-2" data-envio-relatorio={atividadeId}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-ink-muted uppercase tracking-wider">Envio ao cliente</p>
        {concluida && podeEnviar && (
          <Button size="sm" onClick={() => setConferindo(true)} data-conferir-enviar>
            <Send className="w-3.5 h-3.5" aria-hidden /> Revisar e enviar
          </Button>
        )}
      </div>
      {envios.length === 0 ? (
        <p className="text-sm text-ink-muted" data-sem-envio>Ainda não enviado.</p>
      ) : (
        <ul className="space-y-1.5" data-lista-envios>
          {envios.map((e) => {
            const Icone = ICONE_CANAL[e.canal];
            const falhou = e.situacao === "FALHOU";
            return (
              <li key={e.id} data-envio={e.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 text-sm">
                <Icone className="w-4 h-4 mt-0.5 shrink-0 text-ink-muted" aria-label={ROTULO_CANAL[e.canal]} />
                <div className="min-w-0 flex-1">
                  <p className="text-ink break-words">
                    <span className="font-medium">{e.destinatario ?? e.destino}</span>
                    {e.destinatario && <span className="text-ink-muted"> · {e.destino}</span>}
                  </p>
                  <p className="text-xs text-ink-muted flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>{ROTULO_CANAL[e.canal]} · {formatarDataHora(e.em)}</span>
                    <span>{e.automatico ? <span className="inline-flex items-center gap-0.5"><Zap className="w-3 h-3" aria-hidden /> automático</span> : e.enviadoPor ? `por ${e.enviadoPor}` : null}</span>
                    {falhou ? (
                      <span className="inline-flex items-center gap-1 text-atrasado-texto" data-envio-falhou><XCircle className="w-3 h-3" aria-hidden /> {ROTULO_SITUACAO.FALHOU}{e.erro ? `: ${e.erro}` : ""}</span>
                    ) : e.abertoEm ? (
                      <span className="inline-flex items-center gap-1 text-success-700" data-envio-aberto><Eye className="w-3 h-3" aria-hidden /> Aberto em {formatarDataHora(e.abertoEm)}</span>
                    ) : (
                      <span className="inline-flex items-center gap-1"><CheckCircle2 className="w-3 h-3" aria-hidden /> {e.canal === "WHATSAPP" ? "Mensagem pronta no WhatsApp" : ROTULO_SITUACAO[e.situacao]}, ainda não aberto</span>
                    )}
                    {!e.linkAtivo && <span className="text-ink-subtle" data-link-cancelado>link cancelado</span>}
                  </p>
                </div>
                {podeEnviar && concluida && (
                  <button type="button" onClick={() => reenviar(e)} disabled={reenviando === e.id} data-reenviar={e.id}
                    className={cn("inline-flex items-center gap-1 text-xs font-medium text-primary-600 hover:text-primary-700 px-2 py-1 rounded-lg hover:bg-primary-50 disabled:opacity-50")}>
                    <RotateCcw className={cn("w-3.5 h-3.5", reenviando === e.id && "animate-spin")} aria-hidden /> Reenviar
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {conferindo && (
        <ConferirEnviarRelatorio osId={osId} atividadeId={atividadeId} onFechar={() => setConferindo(false)} onEnviado={onMudou} />
      )}
    </div>
  );
}
