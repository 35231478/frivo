"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { CartaoPropostaIA, type DesfechoProposta } from "@/components/ia/cartao-proposta-ia";
import { feitoValido } from "@/lib/ia/proposta";
import type { EstadoDoCartao } from "@/lib/whatsapp/comando/link-server";

/** O mesmo cartão do chat, aberto pelo link do WhatsApp. Confirma e cancela na rota do pedido: o selo fica no servidor */
export function PedidoDoWhatsapp({ id, estado }: { id: string; estado: EstadoDoCartao }) {
  const router = useRouter();
  const rota = `/api/ia/pedido/${id}`;
  const [desfecho, setDesfecho] = useState<DesfechoProposta | undefined>("feito" in estado && estado.feito ? { situacao: "feita", feito: estado.feito } : undefined);

  // A página volta a ler o cartão: o "Vale até" some quando ele deixa de valer
  const fechar = (d: DesfechoProposta) => { setDesfecho(d); router.refresh(); };
  async function mudar(d: DesfechoProposta) {
    if (d.situacao !== "cancelada") { fechar(d); return; }
    const r = await fetch(rota, { method: "DELETE" }).catch(() => null);
    if (r?.ok) { fechar(d); return; }
    const erro = (await r?.json().catch(() => null))?.erro ?? "Não foi possível cancelar. Tente de novo.";
    if (r?.status === 409) fechar({ situacao: "encerrada", motivo: erro }); else toast(erro, "erro");
  }

  if (estado.situacao === "encerrado") {
    return (
      <div className="card max-w-2xl p-4" data-pedido-encerrado>
        <p className="font-semibold text-ink">{estado.titulo}</p>
        <p className="mt-1 text-sm text-ink-muted">{estado.motivo}</p>
      </div>
    );
  }
  if (estado.situacao === "resumo") return <JaFeito rota={rota} estado={estado} desfecho={desfecho} aoMudar={(d) => void mudar(d)} />;
  return <div className="max-w-2xl [&>div]:mt-0"><CartaoPropostaIA rota={rota} proposta={{ ...estado.proposta, desfecho }} aoMudar={(d) => void mudar(d)} /></div>;
}

/** Serviço já feito: o resumo que foi para a conversa. A correção é pela conversa, com outro cartão */
function JaFeito({ rota, estado, desfecho, aoMudar }: { rota: string; estado: Extract<EstadoDoCartao, { situacao: "resumo" }>; desfecho?: DesfechoProposta; aoMudar: (d: DesfechoProposta) => void }) {
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const feito = desfecho?.situacao === "feita" ? desfecho.feito : null;
  async function confirmar() {
    setGravando(true); setErro(null);
    const r = await fetch(rota, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => null);
    const j = await r?.json().catch(() => null), gravou = r?.ok ? feitoValido(j?.feito) : null;
    setGravando(false);
    if (gravou) aoMudar({ situacao: "feita", feito: gravou });
    else if (r && [403, 404, 409, 410, 422].includes(r.status)) aoMudar({ situacao: "encerrada", motivo: j?.erro ?? "Este cartão não vale mais." });
    else setErro(j?.erro ?? "Não foi possível salvar. Tente de novo.");
  }
  return (
    <div className="card max-w-2xl p-4" data-pedido-ja-feito>
      <p className="font-semibold text-ink">{estado.titulo}</p>
      <ul className="mt-2 space-y-1 text-sm text-ink">{estado.linhas.map((l) => <li key={l}>{l}</li>)}</ul>
      {feito ? (
        <div className="mt-3 text-sm" role="status" data-pedido-feito>
          <p className={estado.faltou === undefined ? "text-ink" : estado.faltou ? "text-atencao-texto" : "text-ok-texto"}>{feito.texto}</p>
          {feito.href && <Link href={feito.href} className="text-acento hover:underline">Abrir</Link>}
        </div>
      ) : desfecho ? <p className="mt-3 text-sm text-ink-muted" role="status">{desfecho.situacao === "encerrada" ? desfecho.motivo : "Cancelado. Nada foi gravado."}</p> : (
        <>
          <div className="mt-3 space-y-1 text-sm text-ink-muted">{estado.avisos.map((a) => <p key={a}>{a}</p>)}</div>
          {erro && <p className="mt-2 text-sm text-atrasado-texto" role="alert">{erro}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button onClick={() => void confirmar()} disabled={gravando}>{gravando ? "Gravando" : "Confirmar"}</Button>
            <Button variant="outline" onClick={() => aoMudar({ situacao: "cancelada" })} disabled={gravando}>Cancelar</Button>
            <span className="text-xs text-ink-muted">Nada é gravado antes do Confirmar.</span>
          </div>
        </>
      )}
    </div>
  );
}
