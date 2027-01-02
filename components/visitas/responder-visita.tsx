"use client";

import { useState } from "react";
import { AlertCircle, CalendarCheck, CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAtualizarPagina } from "@/components/public/atualizar-pagina";
import { DiasDePreferencia } from "@/components/orcamento/dias-de-preferencia";
import { SEM_DIAS, type DiasDoCliente } from "@/lib/orcamentos/dias-do-cliente";
import { MSG_SEM_CONEXAO, foiRespondido } from "@/lib/publico/ja-respondido";
import type { RespostaVisita } from "@/lib/visitas/confirmacao";

/** Os dois botões do link da visita. "Pedir outro dia" abre os dias de preferência, a mesma peça da aprovação do orçamento */
export function ResponderVisita({ token }: { token: string }) {
  const { atualizando, atualizar, mostrarResultado } = useAtualizarPagina();
  const [outroDia, setOutroDia] = useState(false);
  const [dias, setDias] = useState<DiasDoCliente>(SEM_DIAS);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState<RespostaVisita | null>(null);
  const ocupado = !!enviando || atualizando;

  async function responder(resposta: RespostaVisita) {
    if (ocupado) return;
    setErro(""); setEnviando(resposta);
    try {
      const res = await fetch(`/api/publico/visitas/${encodeURIComponent(token)}/responder`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resposta, ...(resposta === "OUTRO_DIA" && dias) }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        if (foiRespondido(e)) { mostrarResultado(); return; } // a resposta de antes se perdeu: a página mostra a que vale
        if (e.mudou) atualizar(); // remarcada ou cancelada com a página aberta
        setErro(e.erro ?? "Não foi possível registrar a resposta. Confira a internet e toque de novo.");
        return;
      }
      mostrarResultado();
    } catch {
      setErro(MSG_SEM_CONEXAO);
    } finally {
      setEnviando(null);
    }
  }

  return (
    <div className="space-y-4 border-t border-surface-linha pt-4" data-responder-visita>
      {erro && (
        <div className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2 flex items-center gap-2" role="alert">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden /> {erro}
        </div>
      )}
      {outroDia ? (
        <>
          <DiasDePreferencia valor={dias} onChange={setDias} desligado={ocupado} />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => { setOutroDia(false); setErro(""); }} disabled={ocupado} className="min-h-[44px] justify-center">Voltar</Button>
            <Button onClick={() => responder("OUTRO_DIA")} loading={enviando === "OUTRO_DIA" || atualizando} disabled={ocupado} className="min-h-[44px] justify-center" data-enviar-outro-dia>Enviar pedido</Button>
          </div>
        </>
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Button onClick={() => responder("CONFIRMADA")} loading={enviando === "CONFIRMADA" || atualizando} disabled={ocupado} className="min-h-[48px] justify-center" data-confirmar-visita>
            <CalendarCheck className="h-4 w-4" aria-hidden /> Confirmar
          </Button>
          <Button variant="outline" onClick={() => setOutroDia(true)} disabled={ocupado} className="min-h-[48px] justify-center" data-pedir-outro-dia>
            <CalendarClock className="h-4 w-4" aria-hidden /> Pedir outro dia
          </Button>
        </div>
      )}
    </div>
  );
}
