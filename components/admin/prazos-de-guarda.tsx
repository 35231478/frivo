"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/avisos";
import { ASSUNTOS, COM_PRAZO, lerPrazos, prazoPorExtenso, REGRAS, type Assunto, type Prazos } from "@/lib/guarda/regras";
import type { LinhaDaPrevia } from "@/lib/guarda/servidor";
import { formatarData } from "@/lib/utils";

const n = (q: number) => q.toLocaleString("pt-BR");
const conta = (q: number, um: string, varios: string) => `${n(q)} ${q === 1 ? um : varios}`;
function tamanho(bytes: number): string {
  const mb = bytes / 1024 / 1024;
  return mb >= 1024 ? `${(mb / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} GB` : `${mb.toLocaleString("pt-BR", { maximumFractionDigits: mb < 10 ? 1 : 0 })} MB`;
}
const guardado = (l: LinhaDaPrevia) =>
  [conta(l.registros, "registro", "registros"), l.arquivos ? conta(l.arquivos, "arquivo", "arquivos") : "", l.bytes >= 52_429 ? tamanho(l.bytes) : ""].filter(Boolean).join(", ");

/** Os prazos por assunto (valem para todas as empresas) e, com uma empresa escolhida, o que ela guarda e o que venceria hoje */
export function PrazosDeGuarda({ empresas, empresaId, prazos, previa }: { empresas: { id: string; nome: string }[]; empresaId: string; prazos: Prazos; previa: LinhaDaPrevia[] | null }) {
  const router = useRouter();
  const [abrindo, iniciar] = useTransition();
  const [valores, setValores] = useState(() => Object.fromEntries(COM_PRAZO.map((a) => [a, String(prazos[a])])) as Record<Assunto, string>);
  const [salvando, setSalvando] = useState(false);
  const erros = useErrosDoFormulario({});
  const mudou = COM_PRAZO.some((a) => valores[a].trim() !== String(prazos[a]));

  async function salvar() {
    const l = lerPrazos(valores);
    if (!erros.validar(l.ok ? {} : l.campos)) return;
    setSalvando(true);
    try {
      const r = await fetch("/api/admin/guarda", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(valores) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { erros.erroDaApi(d, "Não foi possível salvar os prazos. Tente de novo."); return; }
      toast("Prazos salvos.");
      iniciar(() => router.refresh());
    } catch { toast("Sem conexão. Tente de novo.", "erro"); }
    finally { setSalvando(false); }
  }

  return (
    <ErrosDoFormulario valor={erros}>
      <form ref={erros.ref} noValidate onSubmit={(e) => { e.preventDefault(); void salvar(); }} className="space-y-3" data-form-guarda>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="w-full sm:w-80">
            <FormField label="Empresa" name="empresa">
              <Select value={empresaId} disabled={abrindo} placeholder="Selecione" data-guarda-empresa
                onChange={(e) => { const id = e.target.value; iniciar(() => router.push(`/admin/empresas/guarda${id ? `?empresa=${encodeURIComponent(id)}` : ""}`)); }}>
                {empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
              </Select>
            </FormField>
          </div>
          <Button type="submit" loading={salvando} disabled={!mudou} data-salvar-guarda>Salvar prazos</Button>
        </div>
        {abrindo && <p className="text-sm text-ink-muted" role="status">Calculando...</p>}
        <ul className="card divide-y divide-surface-linha">
          {ASSUNTOS.map((a) => {
            const r = REGRAS[a], l = previa?.find((x) => x.assunto === a);
            return (
              <li key={a} className="grid gap-x-6 gap-y-3 p-4 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1.4fr)_11rem]" data-assunto={a}>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink">{r.rotulo}</p>
                  <p className="mt-0.5 text-xs text-ink-muted">{r.motivo}</p>
                  {r.sugerido !== null && !r.legal && <p className="mt-0.5 text-xs text-atencao-texto">Prazo a confirmar com o jurídico</p>}
                </div>
                {l ? (
                  <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-0.5 self-start text-xs">
                    <dt className="text-ink-muted">Guardado</dt><dd className="tabular-nums text-ink" data-guardado>{l.registros ? guardado(l) : "Nada"}</dd>
                    <dt className="text-ink-muted">Desde</dt><dd className="tabular-nums text-ink" data-desde>{l.desde ? formatarData(l.desde) : "-"}</dd>
                    <dt className="text-ink-muted">Venceria hoje</dt>
                    <dd className={`tabular-nums ${l.vencidos ? "font-semibold text-atrasado-texto" : "text-ink"}`} data-venceria>{r.sugerido === null ? "Não vence" : l.vencidos ? conta(l.vencidos, "registro", "registros") : "Nada"}</dd>
                  </dl>
                ) : <p className="text-xs text-ink-muted">Nenhuma empresa selecionada</p>}
                {r.sugerido === null ? <p className="text-xs text-ink-muted">Sem prazo</p> : (
                  <div>
                    <FormField label="Prazo (meses)" name={a} required>
                      <Input value={valores[a]} onChange={(e) => setValores((v) => ({ ...v, [a]: e.target.value }))} inputMode="numeric" data-campo={a} />
                    </FormField>
                    <p className="mt-1 text-xs text-ink-muted">Conta {r.desde}. Sugerido: {prazoPorExtenso(r.sugerido)}</p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </form>
    </ErrosDoFormulario>
  );
}
