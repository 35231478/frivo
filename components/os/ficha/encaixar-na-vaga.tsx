"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { formatarData } from "@/lib/utils";

interface Opcao {
  id: string; os: string; cliente: string; local: string | null; telefone: string | null; servico: string; urgente: boolean; quando: string | null; atrasada: boolean; texto: string;
}
interface Lido { vaga: { dia: string; hora: string; tecnico: string } | null; total: number; opcoes: Opcao[] }

/** A visita cancelada ainda deixa um horário a aproveitar? (o servidor confere de novo) */
export function temVaga(a: { tecnicoId?: string | null; tecnico?: unknown; dataAgendada?: string | Date | null; semHorario?: boolean; duracaoMin?: number | null }, agora = Date.now()): boolean {
  if (!a.dataAgendada || a.semHorario || !(a.tecnicoId || a.tecnico)) return false;
  return new Date(a.dataAgendada).getTime() + (a.duracaoMin && a.duracaoMin > 0 ? a.duracaoMin : 60) * 60_000 > agora;
}

/**
 * CLIENTE CANCELOU EM CIMA DA HORA: na visita cancelada, quem encaixar no horário que abriu (app/api/despacho/encaixe): as que
 * cabem, do técnico que ficou livre, a urgente e a mais perto antes. O telefone do cliente fica ao lado, para combinar.
 */
export function EncaixarNaVaga({ atividadeId }: { atividadeId: string }) {
  const router = useRouter();
  const [aberta, setAberta] = useState(false);
  const [lido, setLido] = useState<Lido | null>(null);
  const [avisar, setAvisar] = useState(false);
  const [enviando, setEnviando] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  async function abrir() {
    setAberta(true); setLido(null); setErro("");
    try {
      const r = await fetch(`/api/despacho/encaixe?vagaId=${atividadeId}`);
      const d = await r.json().catch(() => null);
      if (!r.ok) { setErro(d?.erro ?? "Não foi possível ver as visitas. Tente de novo."); return; }
      setLido(d);
    } catch { setErro("Sem conexão. Tente de novo."); }
  }
  async function encaixar(o: Opcao) {
    setEnviando(o.id); setErro("");
    try {
      const r = await fetch("/api/despacho/encaixe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ vagaId: atividadeId, atividadeId: o.id, avisarCliente: avisar }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setErro(d?.erro ?? "Não foi possível encaixar. Tente de novo."); return; }
      toast(`${o.os} encaixada às ${d.hora}.${d.avisado ? " Cliente avisado." : d.motivo ? ` Cliente não avisado: ${d.motivo}.` : ""}`);
      setAberta(false); router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setEnviando(null); }
  }
  const v = lido?.vaga;
  return (
    <>
      <Button type="button" variant="secondary" size="sm" className="max-lg:min-h-11" onClick={abrir} data-encaixar><CalendarPlus className="w-4 h-4" aria-hidden /> Encaixar outra visita neste horário</Button>
      <Modal aberto={aberta} onFechar={() => { if (!enviando) setAberta(false); }} titulo="Encaixar no horário que abriu" tamanho="md">
        <div className="space-y-3 text-sm text-ink" data-janela-encaixe>
          {!lido && !erro && <p className="py-6 text-center text-ink-muted" aria-busy="true">Carregando…</p>}
          {v && <p className="text-ink-muted">{v.tecnico}, {formatarData(`${v.dia}T12:00:00-03:00`, "dd/MM")} às {v.hora}. Só as que cabem até a próxima visita.</p>}
          {lido && !v && <p className="py-4 text-center text-ink-muted">Este horário já passou.</p>}
          {v && !lido.opcoes.length && <p className="py-4 text-center text-ink-muted" data-sem-encaixe>Nenhuma visita cabe neste horário.</p>}
          {v && lido.opcoes.length > 0 && (
            <ul className="divide-y divide-surface-border rounded-lg border border-surface-border">
              {lido.opcoes.map((o) => (
                <li key={o.id} className="flex items-center gap-3 px-3 py-2" data-opcao-encaixe={o.id}>
                  <div className="min-w-0 flex-1 text-xs text-ink-muted">
                    <p className="text-sm font-medium text-ink truncate" title={o.cliente}>{o.os} · {o.cliente}</p>
                    <p className="truncate">{[o.servico, o.texto].filter(Boolean).join(" · ")}</p>
                    <p>
                      {o.urgente && <span className="font-medium text-atrasado-texto">Urgente · </span>}
                      <span className={o.atrasada ? "text-atencao-texto" : undefined}>{!o.quando ? "Sem data" : o.atrasada ? `Atrasada desde ${formatarData(o.quando, "dd/MM")}` : `Marcada para ${formatarData(o.quando, "dd/MM")}`}</span>
                    </p>
                    {o.telefone && <a href={`tel:${o.telefone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1 max-lg:min-h-11 font-medium text-acento hover:underline"><Phone className="w-3 h-3" aria-hidden />{o.telefone}</a>}
                  </div>
                  <Button type="button" size="sm" className="max-lg:min-h-11 shrink-0" loading={enviando === o.id} disabled={!!enviando} onClick={() => encaixar(o)} data-encaixar-esta>Encaixar</Button>
                </li>
              ))}
            </ul>
          )}
          {v && lido.opcoes.some((o) => o.quando) && (
            <label className="flex items-center gap-2 max-lg:min-h-11" data-avisar-encaixe>
              <input type="checkbox" checked={avisar} onChange={(e) => setAvisar(e.target.checked)} className="h-4 w-4 accent-primary-600" /> Avisar o cliente por e-mail quando a visita já tinha data
            </label>
          )}
          {erro && <p className="rounded-lg bg-atrasado-claro text-atrasado-texto px-3 py-2" role="alert">{erro}</p>}
        </div>
      </Modal>
    </>
  );
}
