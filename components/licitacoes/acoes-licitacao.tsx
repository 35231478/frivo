"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Campo, valorParaCampo } from "@/components/licitacoes/form-licitacao";
import { ETAPAS_ABERTAS, ETAPAS_ENCERRADAS, MOTIVOS, ROTULO_ETAPA, ROTULO_MOTIVO, proximaEtapa } from "@/lib/licitacoes/regras";

/** A licitação que os formulários precisam (o cartão do quadro ou a ficha) */
export interface LicitacaoAcao { id: string; numero: string; etapa: string; valorProposta: number | null }

/** O PATCH de /api/licitacoes/[id] (mover, reabrir, encerrar): devolve os erros ou null quando gravou */
async function enviar(id: string, corpo: Record<string, unknown>): Promise<Record<string, string> | null> {
  const r = await fetch(`/api/licitacoes/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }).catch(() => null);
  const d = await r?.json().catch(() => null);
  if (!r) return { geral: "Sem conexão: nada foi salvo. Tente de novo." };
  if (!r.ok) return { geral: d?.erro ?? "Não foi possível salvar. Tente de novo.", ...(d?.campos ?? {}) };
  return null;
}

/** Mover (CO-09: já vem com a etapa seguinte) ou reabrir a encerrada */
export function FormEtapa({ l, tipo, onFeito, onCancelar }: { l: LicitacaoAcao; tipo: "mover" | "reabrir"; onFeito: (msg: string) => void; onCancelar: () => void }) {
  const [etapa, setEtapa] = useState(tipo === "reabrir" ? "RECURSO" : proximaEtapa(l.etapa) ?? l.etapa);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);
  async function salvar() {
    setOcupado(true); setErros({});
    const e = await enviar(l.id, { acao: tipo, etapa });
    setOcupado(false);
    if (e) setErros(e); else onFeito(tipo === "reabrir" ? "Licitação reaberta." : "Licitação movida.");
  }
  return (
    <div className="space-y-3" data-form-etapa>
      <Campo rotulo={tipo === "reabrir" ? "Voltar para" : "Etapa"} erro={erros.etapa}>
        <Select value={etapa} onChange={(e) => setEtapa(e.target.value)} data-campo-etapa-destino>
          {ETAPAS_ABERTAS.map((e) => <option key={e} value={e}>{ROTULO_ETAPA[e]}</option>)}
        </Select>
      </Campo>
      {tipo === "reabrir" && <p className="text-xs text-ink-muted">O resultado gravado é apagado.</p>}
      {erros.geral && <p role="alert" className="text-sm text-atrasado-texto">{erros.geral}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancelar} disabled={ocupado}>Cancelar</Button>
        <Button size="sm" loading={ocupado} data-salvar-etapa onClick={() => void salvar()}>{tipo === "reabrir" ? "Reabrir" : "Mover"}</Button>
      </div>
    </div>
  );
}

/** Encerrar: o resultado (Ganha, Perdida, Desistida) com posição, valores, vencedor e motivo */
export function FormEncerrar({ l, onFeito, onCancelar }: { l: LicitacaoAcao; onFeito: (msg: string) => void; onCancelar: () => void }) {
  const [v, setV] = useState({ resultado: "", posicao: "", valorProposta: valorParaCampo(l.valorProposta), valorVencedor: "", vencedor: "", motivo: "", resultadoObs: "" });
  const [erros, setErros] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);
  async function salvar() {
    setOcupado(true); setErros({});
    const e = await enviar(l.id, { acao: "encerrar", ...v });
    setOcupado(false);
    if (e) setErros(e); else onFeito("Licitação encerrada.");
  }
  return (
    <div className="space-y-3" data-form-encerrar>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Resultado">
        {ETAPAS_ENCERRADAS.map((r) => (
          <button key={r} type="button" role="radio" aria-checked={v.resultado === r} onClick={() => setV({ ...v, resultado: r })}
            className={`rounded-md border px-3 py-1.5 text-sm ${v.resultado === r ? "border-acento bg-surface-alt font-medium text-ink" : "border-surface-border text-ink-muted hover:text-ink"}`} data-resultado-opcao={r}>
            {ROTULO_ETAPA[r]}
          </button>
        ))}
      </div>
      {erros.resultado && <p role="alert" className="text-xs text-atrasado-texto">{erros.resultado}</p>}
      {v.resultado && (
        <div className="grid gap-3 sm:grid-cols-2">
          {v.resultado !== "DESISTIDA" && (
            <>
              <Campo rotulo="Nossa posição" erro={erros.posicao}>
                <Input value={v.posicao} onChange={(e) => setV({ ...v, posicao: e.target.value.replace(/\D/g, "") })} inputMode="numeric" placeholder="Opcional" data-campo-posicao />
              </Campo>
              <Campo rotulo="Valor da proposta" erro={erros.valorProposta}>
                <Input value={v.valorProposta} onChange={(e) => setV({ ...v, valorProposta: e.target.value.replace(/[^\d.,]/g, "") })} inputMode="decimal" placeholder="0,00" />
              </Campo>
            </>
          )}
          {v.resultado === "PERDIDA" && (
            <>
              <Campo rotulo="Vencedor" erro={erros.vencedor}>
                <Input value={v.vencedor} onChange={(e) => setV({ ...v, vencedor: e.target.value })} maxLength={200} placeholder="Opcional" data-campo-vencedor />
              </Campo>
              <Campo rotulo="Valor do vencedor" erro={erros.valorVencedor}>
                <Input value={v.valorVencedor} onChange={(e) => setV({ ...v, valorVencedor: e.target.value.replace(/[^\d.,]/g, "") })} inputMode="decimal" placeholder="0,00" />
              </Campo>
            </>
          )}
          {v.resultado !== "GANHA" && (
            <Campo rotulo="Motivo" erro={erros.motivo} className="sm:col-span-2">
              <Select value={v.motivo} onChange={(e) => setV({ ...v, motivo: e.target.value })} placeholder={v.resultado === "PERDIDA" ? "Escolha" : "Opcional"} data-campo-motivo>
                {MOTIVOS.map((m) => <option key={m} value={m}>{ROTULO_MOTIVO[m]}</option>)}
              </Select>
            </Campo>
          )}
          <Campo rotulo="Observação" erro={erros.resultadoObs} className="sm:col-span-2">
            <Input value={v.resultadoObs} onChange={(e) => setV({ ...v, resultadoObs: e.target.value })} maxLength={500} placeholder="Opcional" />
          </Campo>
        </div>
      )}
      {erros.geral && <p role="alert" className="text-sm text-atrasado-texto" data-erro-encerrar>{erros.geral}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancelar} disabled={ocupado}>Cancelar</Button>
        <Button size="sm" loading={ocupado} disabled={!v.resultado} data-salvar-encerrar onClick={() => void salvar()}>Encerrar</Button>
      </div>
    </div>
  );
}
