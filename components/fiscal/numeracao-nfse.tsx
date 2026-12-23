"use client";

import { useCallback, useEffect, useState } from "react";
import { Hash, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { Input } from "@/components/ui/input";
import { confirmar, toast } from "@/components/ui/avisos";
import { erroNumeracaoRps, rotuloSerieRps, type SerieRps } from "@/lib/nfse/numeracao-rps";

interface Dados { series: SerieRps[]; automatica: boolean; nacional: boolean; ambiente: string }
interface Rascunho { nova: boolean; serie: string; numero: string }

const milhar = (n: number) => n.toLocaleString("pt-BR");
const AJUDA = "O RPS (DPS no Padrão Nacional) é o número que identifica o envio à prefeitura; o número da NFS-e vem dela. Ao vir de outro sistema, use uma série nova ou continue do último RPS emitido na mesma série. Número repetido é recusado.";

/**
 * Série e numeração do RPS/DPS, dentro de Dados fiscais: lê do emissor (/api/fiscal/numeracao) e muda lá o próximo número.
 * O número baixado abaixo do atual pede confirmação (a prefeitura recusa RPS repetido).
 */
export function NumeracaoNfse() {
  const [dados, setDados] = useState<Dados | null>(null);
  const [aviso, setAviso] = useState("");
  const [form, setForm] = useState<Rascunho | null>(null);
  const [erro, setErro] = useState<{ campo: string | null; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    setAviso("");
    const r = await fetch("/api/fiscal/numeracao", { cache: "no-store" }).catch(() => null);
    const d = await r?.json().catch(() => null);
    if (r?.ok && Array.isArray(d?.series)) setDados(d as Dados);
    else setAviso(d?.erro ?? "Não foi possível consultar o emissor. Tente de novo.");
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  async function salvar() {
    if (!form || !dados) return;
    const serie = form.serie.trim();
    const numero = /^\d+$/.test(form.numero.trim()) ? Number(form.numero.trim()) : NaN;
    const e = erroNumeracaoRps({ serie, numero }, dados.nacional);
    if (e) { setErro({ campo: e.campo, texto: e.erro }); return; }
    const atual = dados.series.find((s) => s.serie === serie);
    if (form.nova && atual) { setErro({ campo: "serie", texto: "Esta série já está na lista." }); return; }
    if (atual && numero < atual.numero) {
      const [de, para] = [milhar(atual.numero), milhar(numero)];
      const ok = await confirmar({
        titulo: "Voltar a numeração?",
        mensagem: `Série ${rotuloSerieRps(serie)}: de ${de} para ${para}. A prefeitura recusa número já usado.`,
        confirmarTexto: "Voltar a numeração", perigo: true,
      });
      if (!ok) return;
    }
    setOcupado(true); setErro(null);
    const r = await fetch("/api/fiscal/numeracao", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ serie, numero }) }).catch(() => null);
    const d = await r?.json().catch(() => null);
    setOcupado(false);
    if (!r?.ok || !Array.isArray(d?.series)) { setErro({ campo: d?.campo ?? null, texto: d?.erro ?? "Não foi possível salvar." }); return; }
    setDados(d as Dados); setForm(null);
    toast("Numeração salva no emissor.");
  }

  return (
    <section id="numeracao-nfse" data-numeracao-nfse aria-labelledby="numeracao-nfse-titulo" className="space-y-3 scroll-mt-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 id="numeracao-nfse-titulo" className="text-sm font-semibold text-ink flex items-center gap-1.5">
          <Hash className="h-4 w-4 text-ink-muted" aria-hidden /> Série e numeração da NFS-e
          <Dica rotulo="Série e numeração da NFS-e" texto={AJUDA} />
        </h3>
        {dados && !form && (
          <Button size="sm" variant="secondary" className="ml-auto" onClick={() => { setErro(null); setForm({ nova: true, serie: "", numero: "1" }); }} data-nova-serie>
            <Plus className="h-3.5 w-3.5" aria-hidden /> Nova série
          </Button>
        )}
      </div>

      {aviso && (
        <p className="text-xs text-ink-muted" role="status" data-aviso-numeracao>
          {aviso} <button type="button" onClick={() => void carregar()} className="font-medium text-primary-700 hover:underline">Atualizar</button>
        </p>
      )}
      {!dados && !aviso && <p className="text-xs text-ink-muted">Consultando o emissor…</p>}
      {dados && dados.series.length === 0 && <p className="text-xs text-ink-muted" data-sem-series>Nenhuma série no emissor.</p>}
      {dados && dados.series.length > 0 && (
        <ul className="divide-y divide-surface-border rounded-lg border border-surface-border" data-lista-series>
          {dados.series.map((s) => (
            <li key={s.serie} data-serie={s.serie} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="font-medium text-ink">{s.serie === "-" ? "Sem série" : `Série ${s.serie}`}</span>
                <span className="block text-xs text-ink-muted">Próximo {dados.nacional ? "DPS" : "RPS"}: <span className="tabular-nums">{milhar(s.numero)}</span></span>
              </span>
              <button type="button" className="rounded p-1.5 text-ink-muted hover:bg-surface-page hover:text-ink focus-visible:ring-2 focus-visible:ring-acento"
                aria-label={`Editar a série ${s.serie}`} onClick={() => { setErro(null); setForm({ nova: false, serie: s.serie, numero: String(s.numero) }); }} data-editar-serie>
                <Pencil className="h-3.5 w-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      {form && dados && (
        <div data-form-serie className="space-y-3 rounded-lg border border-surface-border bg-surface-alt/50 p-3">
          <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
            <label className="flex flex-col gap-1 text-sm font-medium text-ink">
              Série
              <Input value={form.serie} onChange={(e) => setForm({ ...form, serie: e.target.value })} maxLength={5} disabled={!form.nova}
                aria-invalid={erro?.campo === "serie" || undefined} data-campo-serie />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium text-ink">
              Próximo número
              <Input value={form.numero} onChange={(e) => setForm({ ...form, numero: e.target.value })} inputMode="numeric" maxLength={9}
                aria-invalid={erro?.campo === "numero" || undefined} data-campo-numero-rps />
            </label>
          </div>
          {erro && <p role="alert" className="text-xs text-atrasado-texto" data-erro-serie>{erro.texto}</p>}
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => { setForm(null); setErro(null); }} disabled={ocupado}>Cancelar</Button>
            <Button size="sm" onClick={salvar} loading={ocupado} data-salvar-serie>Salvar</Button>
          </div>
        </div>
      )}
    </section>
  );
}
