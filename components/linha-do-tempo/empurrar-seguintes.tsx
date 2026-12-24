"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal, RodapeJanela } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { OPCOES_TERMINA, TERMINA_PADRAO } from "@/lib/despacho/empurrar";

interface Visita { id: string; os: string; cliente: string; de: string; para: string; fora: boolean }
interface Atraso { tecnicoId: string; tecnico: string; os: string; alemMin: number; visitas: Visita[] }

const tempo = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`);
const nVisitas = (n: number) => `${n} ${n === 1 ? "visita" : "visitas"}`;
const ler = (q = ""): Promise<Atraso[] | null> =>
  fetch(`/api/despacho/empurrar${q}`).then((r) => (r.ok ? r.json() : null)).then((d) => (Array.isArray(d?.atrasos) ? d.atrasos : null)).catch(() => null);

/**
 * VISITA QUE ESTOUROU O HORÁRIO (hoje): quem está além do previsto e quantas visitas isso atrasa. A janela mostra a hora
 * antiga e a nova de cada uma e grava tudo num Confirmar (app/api/despacho/empurrar).
 */
export function EmpurrarSeguintes({ vez, onMudou }: { /** Muda quando a tela é lida de novo */ vez: string; onMudou: () => void }) {
  const [atrasos, setAtrasos] = useState<Atraso[]>([]);
  const [aberto, setAberto] = useState<Atraso | null>(null);
  const [termina, setTermina] = useState<number>(TERMINA_PADRAO);
  const [fica, setFica] = useState<Set<string>>(new Set());
  const [avisar, setAvisar] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const recarregar = useCallback(async () => { const l = await ler(); if (l) setAtrasos(l); }, []);
  useEffect(() => { void recarregar(); }, [recarregar, vez]);

  async function abrir(tecnicoId: string, em: number) {
    setTermina(em); setErro("");
    const l = await ler(`?tecnicoId=${tecnicoId}&termina=${em}`);
    if (l?.[0]) setAberto(l[0]); else if (l) { setAberto(null); void recarregar(); } else setErro("Não foi possível calcular as horas. Tente de novo.");
  }
  const vao = aberto?.visitas.filter((v) => !fica.has(v.id)) ?? [];
  async function confirmar() {
    if (!aberto) return;
    setEnviando(true); setErro("");
    try {
      const r = await fetch("/api/despacho/empurrar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tecnicoId: aberto.tecnicoId, mudancas: vao.map((v) => ({ id: v.id, hora: v.para })), avisarClientes: avisar }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setErro(d?.erro ?? "Não foi possível mudar as horas. Tente de novo."); return; }
      const itens = d.itens as { os: string; ok: boolean; motivo?: string; avisado?: boolean }[];
      const falhas = itens.filter((i) => !i.ok), semAviso = itens.filter((i) => i.ok && i.avisado === false).length;
      if (itens.some((i) => i.ok)) toast(`${nVisitas(itens.length - falhas.length)} com hora nova.${semAviso ? ` ${semAviso} sem aviso ao cliente: o motivo está no Histórico da OS.` : ""}`);
      onMudou(); void recarregar();
      if (falhas.length) setErro(falhas.map((f) => `${f.os}: ${f.motivo}`).join(" ")); else setAberto(null);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setEnviando(false); }
  }

  if (!atrasos.length && !aberto) return null;
  return (
    <>
      {atrasos.length > 0 && (
        <div className="px-3 sm:px-4 py-2 border-b border-surface-border bg-atencao-claro text-sm text-atencao-texto space-y-1" role="status" data-estourou>
          {atrasos.map((a) => (
            <div key={a.tecnicoId} className="flex flex-wrap items-center gap-x-3 gap-y-1" data-estourou-tecnico={a.tecnicoId}>
              <span className="inline-flex items-center gap-2"><Clock className="w-4 h-4 shrink-0" aria-hidden />
                <span><span className="font-semibold">{a.tecnico}</span> passou {tempo(a.alemMin)} do previsto na {a.os} e atrasa {nVisitas(a.visitas.length)}.</span></span>
              <button type="button" className="max-lg:min-h-11 font-semibold underline underline-offset-2" onClick={() => { setFica(new Set()); setAvisar(true); void abrir(a.tecnicoId, TERMINA_PADRAO); }} data-empurrar>Empurrar as seguintes</button>
            </div>
          ))}
        </div>
      )}
      <Modal aberto={!!aberto} onFechar={() => { if (!enviando) setAberto(null); }} titulo={aberto ? `Empurrar as visitas de ${aberto.tecnico}` : ""} tamanho="sm">
        {aberto && (
          <div className="space-y-3 text-sm text-ink" data-janela-empurrar>
            <label className="flex flex-col gap-1 text-xs text-ink-muted">A {aberto.os} termina em
              <select value={termina} onChange={(e) => void abrir(aberto.tecnicoId, Number(e.target.value))} className="h-9 max-lg:h-11 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink" data-termina-em>
                {OPCOES_TERMINA.map((m) => <option key={m} value={m}>{tempo(m)}</option>)}
              </select>
            </label>
            <ul className="divide-y divide-surface-border rounded-lg border border-surface-border max-h-[40vh] overflow-y-auto">
              {aberto.visitas.map((v) => (
                <li key={v.id}>
                  <label className="flex items-center gap-3 px-3 py-2 max-lg:min-h-11" data-empurrada={v.id}>
                    <input type="checkbox" checked={!fica.has(v.id)} onChange={() => setFica((s) => { const n = new Set(s); if (!n.delete(v.id)) n.add(v.id); return n; })} className="h-4 w-4 shrink-0 accent-primary-600" />
                    <span className="min-w-0 flex-1 text-xs text-ink-muted"><span className="block text-sm font-medium text-ink truncate" title={v.cliente}>{v.os} · {v.cliente}</span>
                      {v.fora && <span className="text-atencao-texto">Termina depois do expediente</span>}</span>
                    <span className="shrink-0 inline-flex items-center gap-1 tabular-nums"><span className="text-ink-muted line-through">{v.de}</span><ArrowRight className="w-3 h-3 text-ink-muted" aria-label="para" /><span className="font-semibold">{v.para}</span></span>
                  </label>
                </li>
              ))}
            </ul>
            <label className="flex items-center gap-2 max-lg:min-h-11" data-avisar-empurrar>
              <input type="checkbox" checked={avisar} onChange={(e) => setAvisar(e.target.checked)} className="h-4 w-4 accent-primary-600" /> Avisar os clientes por e-mail
            </label>
            {erro && <p className="rounded-lg bg-atrasado-claro text-atrasado-texto px-3 py-2" role="alert">{erro}</p>}
            <RodapeJanela>
              <Button type="button" variant="secondary" onClick={() => setAberto(null)} disabled={enviando} data-cancelar-janela>Cancelar</Button>
              <Button type="button" onClick={confirmar} loading={enviando} disabled={!vao.length} data-confirmar-empurrar>Confirmar</Button>
            </RodapeJanela>
          </div>
        )}
      </Modal>
    </>
  );
}
