"use client";

import { useCallback, useEffect, useState } from "react";
import { Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal, RodapeJanela } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { formatarData } from "@/lib/utils";

interface Visita { id: string; hoje: boolean; quando: string; semHorario: boolean; os: string; cliente: string; tecnico: string | null }
interface Outro { id: string; rotulo: string; hoje: number; total: number }

const visitas = (n: number) => `${n} ${n === 1 ? "visita" : "visitas"}`;

/**
 * VEÍCULO QUEBROU NO MEIO DO DIA: as visitas marcadas com ele, de hoje em diante, passam para outro veículo numa vez só (app/api/veiculos/[id]/visitas),
 * e ele já fica "Em manutenção" se marcado. Sem visita marcada, a linha não aparece.
 */
export function VisitasDoVeiculo({ veiculoId, status, podeMudarStatus, onManutencao, onTrocou }: {
  veiculoId: string; status: string; podeMudarStatus: boolean;
  /** O status já foi gravado: o formulário aberto passa a mostrar "Em manutenção" */
  onManutencao: () => void;
  /** As visitas já mudaram: a ficha lê de novo as OS marcadas com o veículo */
  onTrocou?: () => void;
}) {
  const [lido, setLido] = useState<{ visitas: Visita[]; total?: number; veiculos: Outro[] } | null>(null);
  const [aberta, setAberta] = useState(false);
  const [periodo, setPeriodo] = useState<"hoje" | "todas">("hoje");
  const [para, setPara] = useState("");
  const [manutencao, setManutencao] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const ler = useCallback(async () => {
    try {
      const r = await fetch(`/api/veiculos/${veiculoId}/visitas`);
      if (r.ok) { const d = await r.json(); if (Array.isArray(d?.visitas)) setLido(d); }
    } catch { /* a linha é um extra: falhar não atrapalha o cadastro */ }
  }, [veiculoId]);
  useEffect(() => { ler(); }, [ler]);
  if (!lido?.visitas.length) return null;

  const deHoje = lido.visitas.filter((v) => v.hoje);
  const alvo = periodo === "hoje" ? deHoje : lido.visitas;
  const marcaManutencao = podeMudarStatus && status === "ATIVO";
  function abrir() {
    setErro(""); setPeriodo(deHoje.length ? "hoje" : "todas"); setPara(lido!.veiculos[0]?.id ?? ""); setManutencao(true); setAberta(true);
  }
  async function confirmar() {
    setEnviando(true); setErro("");
    try {
      const r = await fetch(`/api/veiculos/${veiculoId}/visitas`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ para, ids: alvo.map((v) => v.id), manutencao: marcaManutencao && manutencao }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setErro(d?.erro ?? "Não foi possível trocar o veículo. Tente de novo."); return; }
      toast(`Veículo trocado em ${visitas(d.trocadas)}.${d.ficaram ? ` ${visitas(d.ficaram)} mudou nesse meio-tempo e ficou como estava.` : ""}`);
      if (marcaManutencao && manutencao) onManutencao();
      setAberta(false);
      onTrocou?.();
      await ler();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setEnviando(false); }
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-surface-border bg-surface-muted px-3 py-2 text-sm text-ink" data-visitas-do-veiculo>
        <Truck className="w-4 h-4 text-ink-muted" aria-hidden />
        <span>{(lido.total ?? 0) > lido.visitas.length ? `Próximas ${lido.visitas.length} de ${lido.total} visitas` : visitas(lido.visitas.length)} com este veículo a partir de hoje{deHoje.length ? ` (${deHoje.length} hoje)` : ""}</span>
        <Button type="button" variant="secondary" size="sm" className="max-lg:min-h-11" onClick={abrir} data-passar-visitas>Passar para outro veículo</Button>
      </div>
      <Modal aberto={aberta} onFechar={() => { if (!enviando) setAberta(false); }} titulo="Passar para outro veículo">
        <div className="space-y-4 text-sm text-ink">
          <p className="text-ink-muted">O dia, a hora e o técnico não mudam.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs text-ink-muted">Visitas
              <select value={periodo} onChange={(e) => setPeriodo(e.target.value as "hoje" | "todas")} className="h-9 max-lg:h-11 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink" data-periodo-veiculo>
                {deHoje.length > 0 && <option value="hoje">Só as de hoje ({deHoje.length})</option>}
                <option value="todas">Todas a partir de hoje ({lido.visitas.length})</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-ink-muted">Novo veículo
              <select value={para} onChange={(e) => setPara(e.target.value)} className="h-9 max-lg:h-11 min-w-0 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink" data-novo-veiculo>
                {!lido.veiculos.length && <option value="">Nenhum outro veículo ativo</option>}
                {lido.veiculos.map((v) => {
                  const n = periodo === "hoje" ? v.hoje : v.total;
                  return <option key={v.id} value={v.id}>{`${v.rotulo} (${n ? visitas(n) : "livre"})`}</option>;
                })}
              </select>
            </label>
          </div>
          <ul className="max-h-[35vh] overflow-y-auto divide-y divide-surface-border rounded-lg border border-surface-border" data-lista-visitas-veiculo>
            {alvo.map((v) => (
              <li key={v.id} className="px-3 py-2 text-xs">
                <span className="block font-medium tabular-nums">{v.os} · {formatarData(v.quando, v.semHorario ? "dd/MM" : "dd/MM HH:mm")}</span>
                <span className="block truncate text-ink-muted">{[v.cliente, v.tecnico].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
          {marcaManutencao && (
            <label className="flex items-center gap-2 max-lg:min-h-11" data-marcar-manutencao>
              <input type="checkbox" checked={manutencao} onChange={(e) => setManutencao(e.target.checked)} className="h-4 w-4 accent-primary-600" />
              Marcar este veículo como Em manutenção
            </label>
          )}
          {erro && <p className="rounded-lg bg-atrasado-claro text-atrasado-texto px-3 py-2" role="alert">{erro}</p>}
          <RodapeJanela>
            <Button type="button" variant="secondary" onClick={() => setAberta(false)} disabled={enviando} data-cancelar-janela>Cancelar</Button>
            <Button type="button" onClick={confirmar} loading={enviando} disabled={!para || !alvo.length} title={!para ? "Nenhum outro veículo ativo." : undefined} data-confirmar-veiculo>Confirmar</Button>
          </RodapeJanela>
        </div>
      </Modal>
    </>
  );
}
