"use client";

import { useState } from "react";
import { Copy, Mail, MapPin, MessageCircle, ShieldCheck, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal, RodapeJanela } from "@/components/ui/modal";
import { Lightbox } from "@/components/ui/lightbox";
import { toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { abaPendente } from "@/components/orcamento/envio-proposta";
import { cn, formatarData } from "@/lib/utils";
import type { DadosDoComprovante } from "@/lib/os/comprovante-visita";

type Lido = DadosDoComprovante & { passos: { id: string; rotulo: string; hora: string }[]; textoLugar: { texto: string; alerta: boolean } | null; textoFotos: string | null; prova: boolean };
type Canal = "email" | "whatsapp" | "copiar";

/** A visita já passou da hora (ou começou): há o que comprovar */
export const temComprovante = (a: { status: string; dataAgendada?: string | Date | null }, agora = Date.now()) =>
  a.status === "EM_ANDAMENTO" || a.status === "CONCLUIDA" || (a.status === "AGENDADA" && !!a.dataAgendada && new Date(a.dataAgendada).getTime() < agora);

/**
 * "NINGUÉM FOI": o comprovante da visita numa tela só, pronto para mandar: quem foi, as horas registradas, o lugar, a
 * assinatura e as fotos com a hora. O que não foi registrado aparece como falta, nunca como prova.
 */
export function ComprovanteDaVisita({ osId, atividadeId }: { osId: string; atividadeId: string }) {
  const { pode } = usePermissoes();
  const [aberta, setAberta] = useState(false);
  const [d, setD] = useState<Lido | null>(null);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState<Canal | null>(null);
  const [foto, setFoto] = useState<number | null>(null);
  const url = `/api/ordens/${osId}/atividades/${atividadeId}/comprovante`;
  async function abrir() {
    setAberta(true); setD(null); setErro("");
    try {
      const r = await fetch(url, { cache: "no-store" });
      const x = await r.json().catch(() => null);
      if (r.ok && x) setD(x); else setErro(x?.erro ?? "Não foi possível abrir o comprovante. Tente de novo.");
    } catch { setErro("Sem conexão. Tente de novo."); }
  }
  async function mandar(canal: Canal) {
    setEnviando(canal); setErro("");
    const aba = canal === "whatsapp" ? abaPendente() : null;
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ canal }) });
      const x = await r.json().catch(() => null);
      if (!r.ok) { aba?.fechar(); setErro(x?.erro ?? "Não foi possível mandar. Tente de novo."); return; }
      if (canal === "whatsapp") aba?.ir(x.whatsappUrl);
      else if (canal === "email") toast(`Comprovante enviado para ${x.para}.`);
      else { await navigator.clipboard.writeText(x.texto); toast("Texto copiado."); }
    } catch { aba?.fechar(); setErro("Sem conexão. Tente de novo."); } finally { setEnviando(null); }
  }
  const falta = d ? [!d.chegada && !d.inicio && "chegada", !d.textoLugar && "lugar", !d.fotos.length && "fotos"].filter(Boolean).join(", ") : "";
  return (
    <>
      <button type="button" onClick={abrir} data-comprovante={atividadeId} className="inline-flex items-center gap-1 text-xs font-medium text-acento hover:text-acento-hover max-lg:min-h-11">
        <ShieldCheck className="w-3.5 h-3.5" aria-hidden /> Comprovante
      </button>
      <Modal aberto={aberta} onFechar={() => setAberta(false)} titulo="Comprovante da visita" tamanho="lg">
        <div className="space-y-4 text-sm text-ink" data-janela-comprovante>
          {!d && !erro && <p className="py-6 text-center text-ink-muted" aria-busy="true">Carregando…</p>}
          {d && (
            <>
              <div>
                <p className="font-semibold">{d.os} · {d.cliente}</p>
                <p className="text-ink-muted">{[d.tecnicos.join(", ") || "Sem técnico", d.agendada && `marcada para ${formatarData(d.agendada, d.semHorario ? "dd/MM/yyyy" : "dd/MM/yyyy 'às' HH:mm")}`].filter(Boolean).join(" · ")}</p>
              </div>
              {d.passos.length > 0 && (
                <ol className="grid grid-cols-2 sm:grid-cols-4 gap-2" data-passos-visita>
                  {d.passos.map((p) => (
                    <li key={p.id} className="rounded-lg border border-surface-border px-3 py-2" data-passo={p.id}>
                      <span className="block text-base font-semibold tabular-nums">{p.hora}</span><span className="block text-xs text-ink-muted">{p.rotulo}</span>
                    </li>
                  ))}
                </ol>
              )}
              <div className="space-y-1">
                {d.endereco && <p className="flex items-start gap-2"><MapPin className="w-4 h-4 mt-0.5 shrink-0 text-ink-muted" aria-hidden />{d.endereco}</p>}
                {d.textoLugar && <p className={cn("pl-6 text-xs", d.textoLugar.alerta ? "text-atencao-texto" : "text-ok-texto")} data-lugar-visita>{d.textoLugar.texto}{d.textoLugar.alerta ? ". Não vai no texto do cliente." : ""}</p>}
                {d.avisado && <p className="pl-6 text-xs text-ink-muted">Cliente avisado da chegada por e-mail ({d.avisado.para}).</p>}
              </div>
              {d.fotos.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-ink-muted">{d.textoFotos}</p>
                  <ul className="grid grid-cols-3 sm:grid-cols-6 gap-2 max-h-[34vh] overflow-y-auto" data-fotos-comprovante={d.fotos.length}>
                    {d.fotos.map((f, i) => (
                      <li key={f.chave}><button type="button" onClick={() => setFoto(i)} className="block w-full text-left" aria-label={`Ampliar: ${f.legenda}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={f.mini ?? f.src} alt={f.legenda} loading="lazy" className="aspect-square w-full rounded-lg border border-surface-border object-cover" />
                        <span className="block text-[11px] text-ink-muted tabular-nums">{formatarData(f.em, "dd/MM HH:mm")}</span>
                      </button></li>
                    ))}
                  </ul>
                </div>
              )}
              {falta && <p className="flex items-start gap-2 rounded-lg bg-atencao-claro px-3 py-2 text-atencao-texto" data-falta-registro><TriangleAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />Sem registro de: {falta}.</p>}
            </>
          )}
          {erro && <p className="rounded-lg bg-atrasado-claro text-atrasado-texto px-3 py-2" role="alert">{erro}</p>}
          {d?.prova && pode("ordens", "enviarRelatorio") && (
            <RodapeJanela className="flex-wrap">
              <Button type="button" variant="secondary" onClick={() => mandar("copiar")} loading={enviando === "copiar"} disabled={!!enviando} data-mandar="copiar"><Copy className="w-4 h-4" aria-hidden /> Copiar texto</Button>
              <Button type="button" variant="secondary" onClick={() => mandar("whatsapp")} loading={enviando === "whatsapp"} disabled={!!enviando} data-mandar="whatsapp"><MessageCircle className="w-4 h-4" aria-hidden /> WhatsApp</Button>
              <Button type="button" onClick={() => mandar("email")} loading={enviando === "email"} disabled={!!enviando} data-mandar="email"><Mail className="w-4 h-4" aria-hidden /> Enviar por e-mail</Button>
            </RodapeJanela>
          )}
        </div>
      </Modal>
      {foto !== null && d && <Lightbox itens={d.fotos.map((f) => ({ src: f.src, baixar: f.baixar, nomeArquivo: `foto-${f.chave}.jpg`, titulo: f.legenda, detalhes: [formatarData(f.em, "dd/MM/yyyy HH:mm"), f.por && `por ${f.por}`] }))} indice={foto} onIndice={setFoto} onFechar={() => setFoto(null)} />}
    </>
  );
}
