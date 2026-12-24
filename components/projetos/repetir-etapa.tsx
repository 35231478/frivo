"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { ehFeriado, type FeriadosDaEmpresa } from "@/lib/atendimento/prazo";
import { cn } from "@/lib/utils";
import { MSG_FIM_ANTES, somaDosPesos, textoPercentual } from "@/lib/projetos/regras";
import { andarDoNome, diasDeTrabalho, MAX_REPETICOES, nomesRepetidos, proporCopias, type CopiaDaEtapa } from "@/lib/projetos/repetir-etapa";
import type { EtapaTela, ProjetoTela } from "@/lib/projetos/servidor";

const SEM_FERIADOS: FeriadosDaEmpresa = { datas: new Set(), todoAno: new Set() };
const inteiro = (s: string) => (/^\d{1,3}$/.test(s.trim()) ? Number(s) : null);

/**
 * D-54 — "Repetir por andar": do andar X ao Y, de N em N dias de trabalho. A prévia traz o nome e o período de cada andar,
 * tudo editável; o andar que a obra já tem fica de fora.
 */
export function RepetirEtapa({ projeto, etapa, onFechar }: { projeto: ProjetoTela; etapa: EtapaTela; onFechar: () => void }) {
  const router = useRouter();
  const primeiro = (andarDoNome(etapa.nome) ?? 0) + 1;
  const [de, setDe] = useState(String(primeiro));
  const [ate, setAte] = useState(String(primeiro));
  const [feriados, setFeriados] = useState(SEM_FERIADOS);
  /** null = segue a duração da etapa: um andar começa quando o anterior termina */
  const [intervalo, setIntervalo] = useState<string | null>(null);
  /** O que a pessoa mudou na prévia, por linha (null = linha retirada) */
  const [ajustes, setAjustes] = useState<Record<number, Partial<CopiaDaEtapa> | null>>({});
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let vale = true;
    // Sem resposta, valem os feriados nacionais: a data fica à vista e se corrige na linha
    fetch(`/api/projetos/${projeto.id}/etapas/${etapa.id}/repetir`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (vale && d) setFeriados({ datas: new Set(d.datas), todoAno: new Set(d.todoAno) }); }).catch(() => {});
    return () => { vale = false; };
  }, [projeto.id, etapa.id]);

  const { linhas, sugerido } = useMemo(() => {
    const trabalha = (d: string) => {
      const s = new Date(`${d}T00:00:00Z`).getUTCDay();
      return (s !== 6 || projeto.incluiSabado) && (s !== 0 || projeto.incluiDomingo) && !ehFeriado(d, feriados);
    };
    const sugerido = etapa.dataInicio && etapa.dataFim ? diasDeTrabalho(etapa.dataInicio, etapa.dataFim, trabalha) : 1;
    const [a, b, passo] = [inteiro(de), inteiro(ate), intervalo === null ? sugerido : inteiro(intervalo) ?? 0];
    const copias = a === null || b === null ? [] : proporCopias({ nome: etapa.nome, dataInicio: etapa.dataInicio, dataFim: etapa.dataFim }, { deAndar: a, ateAndar: b, intervalo: passo }, trabalha);
    return { sugerido, linhas: copias.map((c, i) => ({ i, ...c, ...(ajustes[i] ?? {}) })).filter((c) => ajustes[c.i] !== null) };
  }, [de, ate, intervalo, ajustes, feriados, etapa, projeto.incluiSabado, projeto.incluiDomingo]);

  const jaTem = nomesRepetidos(linhas.map((l) => l.nome), projeto.etapas.map((e) => e.nome));
  const novas = linhas.filter((_, k) => !jaTem[k]);
  const invalida = novas.some((l) => !l.nome.trim() || (l.dataInicio && l.dataFim && l.dataFim < l.dataInicio));
  const soma = somaDosPesos([...projeto.etapas, ...novas.map(() => ({ peso: etapa.peso }))]);
  const temData = !!(etapa.dataInicio || etapa.dataFim);
  const ajustar = (i: number, d: Partial<CopiaDaEtapa> | null) => { setErro(""); setAjustes((a) => ({ ...a, [i]: d === null ? null : { ...(a[i] ?? {}), ...d } })); };
  const numero = (v: string) => v.replace(/\D/g, "").slice(0, 3);
  const mudarAndar = (f: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => { f(numero(e.target.value)); setAjustes({}); setErro(""); };

  async function criar() {
    if (salvando || !novas.length || invalida) return;
    setSalvando(true); setErro("");
    try {
      const res = await fetch(`/api/projetos/${projeto.id}/etapas/${etapa.id}/repetir`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ copias: novas.map(({ nome, dataInicio, dataFim }) => ({ nome, dataInicio, dataFim })) }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) { setErro(d?.erro ?? "Não foi possível repetir a etapa. Tente de novo."); return; }
      toast(`${d.criadas} ${d.criadas === 1 ? "etapa criada" : "etapas criadas"}.`);
      onFechar(); router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo={`Repetir ${etapa.nome}`} tamanho="lg">
      <div className="space-y-4" data-repetir-etapa>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          <FormField label="Do andar"><Input inputMode="numeric" value={de} onChange={mudarAndar(setDe)} data-de-andar /></FormField>
          <FormField label="Até o andar"><Input inputMode="numeric" value={ate} onChange={mudarAndar(setAte)} autoFocus onFocus={(e) => e.target.select()} data-ate-andar /></FormField>
          {temData && (
            <FormField label="Dias entre os andares" className="col-span-2 sm:col-span-1" dica="Dias de trabalho da obra, sem feriado. Zero repete o mesmo período.">
              <Input inputMode="numeric" value={intervalo ?? String(sugerido)} onChange={(e) => { setIntervalo(numero(e.target.value)); setAjustes({}); }} data-intervalo />
            </FormField>
          )}
        </div>

        {!linhas.length ? <p className="text-sm text-ink-muted" data-sem-copias>Informe o primeiro e o último andar (até {MAX_REPETICOES} por vez).</p> : (
          <ul className="border border-surface-border rounded-lg divide-y divide-surface-border max-h-[45vh] overflow-y-auto" data-previa-etapas>
            {linhas.map((l, k) => (
              <li key={l.i} className={cn("p-2.5 grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_130px_130px_auto] gap-2 items-center", jaTem[k] && "bg-surface-alt")} data-copia={l.i}>
                <div className="min-w-0">
                  <Input value={l.nome} onChange={(e) => ajustar(l.i, { nome: e.target.value })} maxLength={120} aria-label={`Nome da etapa ${k + 1}`} data-copia-nome />
                  {jaTem[k] && <p className="text-xs text-ink-muted mt-0.5" data-ja-existe>Já existe na obra: não será criada</p>}
                </div>
                <button type="button" onClick={() => ajustar(l.i, null)} aria-label={`Tirar ${l.nome}`} title="Tirar" className="sm:order-last p-2 rounded-md text-ink-muted hover:bg-surface-alt" data-tirar><X className="w-4 h-4" aria-hidden /></button>
                <div className="col-span-2 grid grid-cols-2 gap-2 sm:contents">
                  <InputData value={l.dataInicio ?? ""} onChange={(v) => ajustar(l.i, { dataInicio: v || null })} aria-label={`Início de ${l.nome}`} />
                  <InputData value={l.dataFim ?? ""} onChange={(v) => ajustar(l.i, { dataFim: v || null })} aria-label={`Fim de ${l.nome}`} />
                </div>
                {l.dataInicio && l.dataFim && l.dataFim < l.dataInicio && <p className="col-span-full text-xs text-atrasado">{MSG_FIM_ANTES}</p>}
              </li>
            ))}
          </ul>
        )}

        {!!novas.length && (
          <p className={cn("text-sm", soma > 100 ? "text-atencao-texto" : "text-ink-muted")} data-soma-depois>
            Peso {textoPercentual(etapa.peso)} em cada · soma da obra {textoPercentual(soma)}
          </p>
        )}
        {etapa.valor !== null && <p className="text-xs text-ink-muted" data-sem-valor>O valor no contrato fica só na etapa atual.</p>}
        {erro && <p role="alert" className="flex items-start gap-2 text-sm text-atrasado" data-erro-repetir><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden /> {erro}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button onClick={criar} loading={salvando} disabled={!novas.length || invalida} data-criar-copias>
            {novas.length ? `Criar ${novas.length} ${novas.length === 1 ? "etapa" : "etapas"}` : "Criar etapas"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
