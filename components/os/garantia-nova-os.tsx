"use client";

/**
 * GARANTIA NA NOVA OS (lote 8). Ao escolher o local ou os equipamentos, o escritório vê se o último serviço ainda está
 * em garantia: dentro do prazo, "Abrir como garantia" (sem cobrar) e "Usar o técnico do serviço"; fora do prazo, que a OS
 * é cobrada. O servidor confere de novo ao salvar (lib/garantia).
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { cn, formatarData } from "@/lib/utils";
import { mostrarServicoAnterior, nomesDosTecnicos, textoPeca, textoServicoAnterior, type ServicoAnterior } from "@/lib/garantia/regras";
import type { SituacaoGarantia } from "@/lib/equipamento-garantia";

export interface ConsultaGarantia {
  servico: ServicoAnterior | null;
  equipamentos: { id: string; rotulo: string; fim: string; situacao: SituacaoGarantia }[];
}

/** Consulta a garantia quando o local ou os equipamentos mudam */
export function useGarantiaDaNovaOs(clienteId: string, unidadeId: string, equipamentoIds: string[]): ConsultaGarantia | null {
  const [dado, setDado] = useState<ConsultaGarantia | null>(null);
  const chave = equipamentoIds.join(",");
  useEffect(() => {
    if (!clienteId || (!unidadeId && !chave)) { setDado(null); return; }
    let vivo = true;
    const q = new URLSearchParams({ ...(chave ? { equipamentoIds: chave } : {}), ...(unidadeId ? { unidadeId } : {}) });
    fetch(`/api/garantia/consulta?${q}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      // Resposta incompleta (ou de outra versão do servidor): sem aviso, nunca quebra a Nova OS
      if (vivo) setDado(d && typeof d === "object" ? { servico: d.servico ?? null, equipamentos: Array.isArray(d.equipamentos) ? d.equipamentos : [] } : null);
    }).catch(() => { if (vivo) setDado(null); });
    return () => { vivo = false; };
  }, [clienteId, unidadeId, chave]);
  return dado;
}

export function AvisoGarantiaNovaOs({ consulta, emGarantia, onEmGarantia, onUsarTecnico }: {
  consulta: ConsultaGarantia | null;
  emGarantia: boolean;
  onEmGarantia: (v: boolean) => void;
  /** null quando o técnico do serviço não pode ser escolhido aqui (inativo, sem acesso) */
  onUsarTecnico: (() => void) | null;
}) {
  if (!consulta) return null;
  const s = consulta.servico;
  const verServico = mostrarServicoAnterior(s);
  const equipamentos = consulta.equipamentos.filter((e) => e.situacao !== "vencida");
  const pecas = (s?.pecas ?? []).filter((p) => p.situacao === "vigente");
  if (!verServico && !equipamentos.length && !pecas.length) return null;
  const vigente = s?.situacao === "vigente";
  return (
    <div className={cn("rounded-card border px-4 py-3 text-sm space-y-2", vigente ? "border-atencao/40 bg-atencao-claro/40" : "border-surface-border bg-white")} data-aviso-garantia-nova-os={s?.situacao ?? "equipamento"}>
      {verServico && s && (
        <>
          <p className="flex items-start gap-2 text-ink">
            {vigente ? <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0 text-atencao-texto" aria-hidden /> : <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0 text-ink-muted" aria-hidden />}
            <span>
              {textoServicoAnterior(s)}{" "}
              <Link href={`/ordens/${s.osId}`} target="_blank" className="font-semibold text-primary-600 hover:underline" data-ver-os-anterior>Ver a {s.rotulo}</Link>
              {s.porLocal && <span className="text-ink-muted"> No mesmo local.</span>}
            </span>
          </p>
          {s.tecnicos.length > 0 && <p className="text-ink-muted pl-6" data-tecnico-do-servico>Técnico do serviço: <span className="font-medium text-ink">{nomesDosTecnicos(s.tecnicos)}</span></p>}
          {vigente && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pl-6">
              <label className="inline-flex items-center gap-2 font-medium text-ink cursor-pointer">
                <input type="checkbox" checked={emGarantia} onChange={(e) => onEmGarantia(e.target.checked)} className="rounded border-surface-border" data-abrir-como-garantia />
                Abrir como garantia, sem cobrar
              </label>
              {onUsarTecnico && (
                <button type="button" onClick={onUsarTecnico} className="text-sm font-semibold text-acento hover:underline" data-usar-tecnico-do-servico>
                  Usar o técnico do serviço
                </button>
              )}
            </div>
          )}
        </>
      )}
      {equipamentos.map((e) => (
        <p key={e.id} className="text-ink-muted" data-garantia-equipamento-nova-os>{e.rotulo}: garantia do fabricante até <span className="font-medium text-ink">{formatarData(e.fim)}</span></p>
      ))}
      {pecas.map((p) => <p key={p.nome} className="text-ink-muted" data-garantia-peca-nova-os>{textoPeca(p)} (usada na {s!.rotulo}).</p>)}
    </div>
  );
}
