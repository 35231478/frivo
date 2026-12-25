"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { lerValor } from "@/lib/folha/validacao";
import { rotuloCompetencia } from "@/lib/folha/calculo";
import { fimDaCompetencia, TIPO_LANCAMENTO_LABEL, TIPOS_LANCAMENTO, valorDoLancamento, type TipoLancamento } from "@/lib/folha/lancamentos";
import { chaveHojeBR } from "@/lib/fuso";
import { cn, formatarMoeda } from "@/lib/utils";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

/**
 * LANÇAMENTOS DO MÊS — o componente único (anotação do dono, 30/11): hora extra, bônus e desconto de UM colaborador na
 * folha do mês. O mesmo no painel da Folha do mês e na ficha do colaborador.
 *
 *  - Lançar rápido: tipo, valor OU horas × valor da hora (a hora extra sugere a hora normal + 50%), data e observação.
 *  - A lista do mês, com quem lançou e quando (e quem alterou/excluiu). Editar e excluir enquanto a folha do mês não foi
 *    fechada; excluir só marca (a linha fica, riscada) — a folha é razão.
 *  - `aoMudar`: a tela em volta refaz as contas (a lista do custo, a ficha).
 *
 * Permissão: Financeiro › Custo de pessoal (quem abre a tela já tem; o servidor confere de novo em cada rota).
 */

interface Lancamento {
  id: string; tipo: TipoLancamento; data: string; horas: number | null; valorHora: number | null; valor: number; observacao: string | null;
  criadoPorNome: string; criadoEm: string; alteradoPorNome: string | null; alteradoEm: string | null; excluidoPorNome: string | null; excluidoEm: string | null;
}
interface Estado { competencia: string; aberta: boolean; fechada: boolean; motivo: string | null; lancamentos: Lancamento[] }

interface Rascunho { tipo: TipoLancamento; porHoras: boolean; valor: string; horas: string; valorHora: string; data: string; observacao: string }

const paraTexto = (v: number | null | undefined) => (v == null ? "" : String(v).replace(".", ","));
const num = (s: string) => { const v = lerValor(s); return v == null || Number.isNaN(v) ? null : v; };
const dataBR = (iso: string) => { const [a, m, d] = iso.slice(0, 10).split("-"); return `${d}/${m}/${a}`; };
/** Hoje, se cabe no mês; no mês passado, o último dia dele */
const diaNoMes = (competencia: string, hoje: string) => (hoje <= fimDaCompetencia(competencia) ? hoje : fimDaCompetencia(competencia));
const LANCADO: Record<TipoLancamento, string> = { HORA_EXTRA: "Hora extra lançada na folha.", BONUS: "Bônus lançado na folha.", DESCONTO: "Desconto lançado na folha." };
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function LancamentosDoMes({ colaboradorId, nome, valorHoraExtra, competencia, aoMudar }: {
  colaboradorId: string;
  nome: string;
  /** A sugestão do valor da hora extra (a hora normal + 50%), do cadastro do colaborador; 0 = sem salário */
  valorHoraExtra: number;
  /** AAAA-MM; sem ela, o mês atual */
  competencia?: string;
  aoMudar?: () => void;
}) {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [erroCarga, setErroCarga] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);
  const novo = useCallback((): Rascunho => ({
    tipo: "HORA_EXTRA", porHoras: valorHoraExtra > 0, valor: "", horas: "", valorHora: paraTexto(valorHoraExtra || null), data: competencia ? diaNoMes(competencia, chaveHojeBR()) : chaveHojeBR(), observacao: "",
  }), [valorHoraExtra, competencia]);
  const [r, setR] = useState<Rascunho>(novo);
  const erros = useErrosDoFormulario();

  const carregar = useCallback(async () => {
    try {
      const res = await fetch(`/api/folha/lancamentos?colaboradorId=${encodeURIComponent(colaboradorId)}${competencia ? `&competencia=${competencia}` : ""}`, { cache: "no-store" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErroCarga(d.erro ?? "Não foi possível carregar os lançamentos. Tente de novo."); return; }
      setEstado(d); setErroCarga("");
    } catch { setErroCarga("Sem conexão. Tente de novo."); }
  }, [colaboradorId, competencia]);
  useEffect(() => { void carregar(); }, [carregar]);

  const set = <K extends keyof Rascunho>(k: K, v: Rascunho[K]) => { setR((x) => ({ ...x, [k]: v })); erros.limpar(k); };
  const trocarTipo = (tipo: TipoLancamento) => setR((x) => ({
    ...x, tipo,
    // a hora extra sugere "por horas" com a hora + 50%; bônus e desconto começam pelo valor
    porHoras: tipo === "HORA_EXTRA" ? valorHoraExtra > 0 || x.porHoras : false,
    valorHora: tipo === "HORA_EXTRA" && !x.valorHora ? paraTexto(valorHoraExtra || null) : x.valorHora,
  }));
  const corpo = () => ({
    tipo: r.tipo, data: r.data, porHoras: r.porHoras,
    valor: r.porHoras ? null : num(r.valor), horas: r.porHoras ? num(r.horas) : null, valorHora: r.porHoras ? num(r.valorHora) : null,
    observacao: r.observacao.trim() || null,
  });
  const previa = valorDoLancamento(corpo());

  async function salvar() {
    const c = corpo();
    const faltando: Record<string, string> = {};
    if (!c.data) faltando.data = "Informe a data";
    if (c.porHoras) {
      if (!(c.horas && c.horas > 0)) faltando.horas = "Informe as horas";
      if (!(c.valorHora && c.valorHora > 0)) faltando.valorHora = "Informe o valor da hora";
    } else if (!(c.valor && c.valor > 0)) faltando.valor = "Informe o valor";
    if (!erros.validar(faltando)) return;
    setEnviando(true);
    try {
      const res = await fetch(editando ? `/api/folha/lancamentos/${editando}` : "/api/folha/lancamentos", {
        method: editando ? "PUT" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editando ? c : { colaboradorId, ...(competencia && { competencia }), ...c }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { erros.erroDaApi(d, "Não foi possível salvar o lançamento. Tente de novo."); if (res.status === 409) void carregar(); return; }
      toast(editando ? "Lançamento alterado." : LANCADO[r.tipo]);
      setEditando(null); setR(novo()); erros.limparTudo();
      await carregar(); aoMudar?.();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setEnviando(false); }
  }

  function editar(l: Lancamento) {
    setEditando(l.id); erros.limparTudo();
    setR({ tipo: l.tipo, porHoras: l.horas != null, valor: paraTexto(l.valor), horas: paraTexto(l.horas), valorHora: paraTexto(l.valorHora), data: l.data, observacao: l.observacao ?? "" });
  }
  function cancelarEdicao() { setEditando(null); setR(novo()); erros.limparTudo(); }

  async function excluir(l: Lancamento) {
    const ok = await confirmar({
      titulo: "Excluir da folha do mês",
      mensagem: `${TIPO_LANCAMENTO_LABEL[l.tipo]} de ${formatarMoeda(l.valor)} sai da conta do mês. O registro fica.`,
      confirmarTexto: "Excluir",
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/folha/lancamentos/${l.id}/excluir`, { method: "POST" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast(d.erro ?? "Não foi possível excluir. Tente de novo.", "erro"); void carregar(); return; }
      toast("Lançamento excluído da folha do mês.");
      if (editando === l.id) cancelarEdicao();
      await carregar(); aoMudar?.();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); }
  }

  if (erroCarga) return <ErroAoCarregar compacto oque="os lançamentos" motivo={erroCarga} onTentar={() => void carregar()} />;
  if (!estado) return <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando lançamentos…</p>;

  const validos = estado.lancamentos.filter((l) => !l.excluidoEm);
  const saldo = validos.reduce((s, l) => s + (l.tipo === "DESCONTO" ? -l.valor : l.valor), 0);

  return (
    <div className="space-y-4" data-lancamentos-do-mes={colaboradorId}>
      <p className="flex items-center gap-1 text-sm text-ink-muted">
        {competencia ? <strong className="font-semibold text-ink">Lançamentos</strong> : <span>Folha de <strong className="text-ink">{rotuloCompetencia(estado.competencia, true)}</strong> · {nome}</span>}
        <Dica rotulo="Lançamentos do mês" texto="Hora extra e bônus entram na remuneração, com encargos. O desconto reduz o custo do mês." />
      </p>

      {estado.aberta ? (
        <ErrosDoFormulario valor={erros}>
          <div className={cn("rounded-lg border p-3 space-y-3", editando ? "border-primary-300 bg-primary-50/40" : "border-surface-border")} data-form-lancamento>
            <ResumoDeErros erros={erros} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Tipo" name="tipo" valor={r.tipo} required>
                <Select value={r.tipo} onChange={(e) => trocarTipo(e.target.value as TipoLancamento)} data-campo="tipo">
                  {TIPOS_LANCAMENTO.map((t) => <option key={t} value={t}>{TIPO_LANCAMENTO_LABEL[t]}</option>)}
                </Select>
              </FormField>
              <FormField label="Data" name="data" valor={r.data} required hint={`Até ${dataBR(fimDaCompetencia(estado.competencia))}`}>
                <InputData value={r.data} onChange={(v) => set("data", v)} aria-label="Data" />
              </FormField>
            </div>
            <div className="flex gap-1.5 text-xs" role="radiogroup" aria-label="Como informar o valor">
              {[{ v: false, t: "Valor" }, { v: true, t: "Horas × valor da hora" }].map((o) => (
                <button key={String(o.v)} type="button" role="radio" aria-checked={r.porHoras === o.v} onClick={() => set("porHoras", o.v)} data-modo={o.v ? "horas" : "valor"}
                  className={cn("px-2.5 py-1 rounded-full border font-medium", r.porHoras === o.v ? "bg-primary-500 border-primary-500 text-white" : "bg-white border-surface-border text-ink-muted hover:text-ink")}>
                  {o.t}
                </button>
              ))}
            </div>
            {r.porHoras ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FormField label="Horas" name="horas" valor={r.horas} required>
                  <Input inputMode="decimal" value={r.horas} onChange={(e) => set("horas", e.target.value)} placeholder="0,00" data-campo="horas" />
                </FormField>
                <FormField label="Valor da hora (R$)" name="valorHora" valor={r.valorHora} required
                  hint={r.tipo === "HORA_EXTRA" && valorHoraExtra > 0 ? `Sugestão: hora normal + 50% = ${formatarMoeda(valorHoraExtra)}` : undefined}>
                  <Input inputMode="decimal" value={r.valorHora} onChange={(e) => set("valorHora", e.target.value)} placeholder="0,00" data-campo="valorHora" />
                </FormField>
                <p className="sm:col-span-2 -mt-1 text-sm text-ink-muted tabular-nums" data-previa-lancamento>= <strong className="text-ink">{formatarMoeda(previa)}</strong></p>
              </div>
            ) : (
              <FormField label="Valor (R$)" name="valor" valor={r.valor} required>
                <Input inputMode="decimal" value={r.valor} onChange={(e) => set("valor", e.target.value)} placeholder="0,00" data-campo="valor" />
              </FormField>
            )}
            <FormField label="Observação" name="observacao" valor={r.observacao}>
              <Textarea rows={2} value={r.observacao} onChange={(e) => set("observacao", e.target.value)} maxLength={500} data-campo="observacao" />
            </FormField>
            <div className="flex items-center gap-2 justify-end">
              {editando && <button type="button" onClick={cancelarEdicao} className="btn-secondary text-sm">Cancelar</button>}
              <button type="button" onClick={salvar} disabled={enviando} data-salvar-lancamento className="btn-primary inline-flex items-center gap-1.5 text-sm disabled:opacity-60">
                {enviando ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Plus className="w-4 h-4" aria-hidden />}
                {editando ? "Salvar alteração" : "Lançar"}
              </button>
            </div>
          </div>
        </ErrosDoFormulario>
      ) : (
        <p className="text-sm rounded-lg border border-surface-border bg-surface-alt px-3 py-2 text-ink-muted" data-folha-fechada>{estado.motivo}</p>
      )}

      <div>
        <div className="flex items-baseline justify-between gap-3 mb-1.5">
          <h3 className="text-sm font-semibold text-ink">Lançados no mês</h3>
          <span className="text-xs text-ink-muted tabular-nums" data-saldo-lancamentos>
            {validos.length === 1 ? "1 lançamento" : `${validos.length} lançamentos`} · {saldo < 0 ? "− " : saldo > 0 ? "+ " : ""}{formatarMoeda(Math.abs(saldo))}
          </span>
        </div>
        {estado.lancamentos.length === 0 ? (
          <PrimeiraVez compacto frase="Nenhum lançamento neste mês." data-sem-lancamentos />
        ) : (
          <ul className="divide-y divide-surface-border border border-surface-border rounded-lg">
            {estado.lancamentos.map((l) => (
              <li key={l.id} className={cn("px-3 py-2 text-sm", l.excluidoEm && "bg-surface-alt/60")} data-lancamento={l.id} data-excluido={l.excluidoEm ? "" : undefined}>
                <div className="flex items-start justify-between gap-3">
                  <div className={cn("min-w-0", l.excluidoEm && "line-through text-ink-muted")}>
                    <span className="font-medium">{TIPO_LANCAMENTO_LABEL[l.tipo]}</span>
                    <span className="text-ink-muted"> · {dataBR(l.data)}</span>
                    {l.horas != null && <span className="text-ink-muted"> · {paraTexto(l.horas)} h × {formatarMoeda(l.valorHora ?? 0)}</span>}
                    {l.observacao && <p className="text-xs text-ink-muted break-words">{l.observacao}</p>}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className={cn("tabular-nums font-semibold whitespace-nowrap", l.excluidoEm ? "line-through text-ink-muted" : l.tipo === "DESCONTO" ? "text-atrasado-texto" : "text-ink")}>
                      {l.tipo === "DESCONTO" ? "− " : "+ "}{formatarMoeda(l.valor)}
                    </span>
                    {estado.aberta && !l.excluidoEm && (
                      <>
                        <button type="button" onClick={() => editar(l)} aria-label={`Editar ${TIPO_LANCAMENTO_LABEL[l.tipo]} de ${dataBR(l.data)}`} data-editar-lancamento={l.id}
                          className="p-1.5 rounded text-ink-muted hover:text-primary-600 hover:bg-surface-alt"><Pencil className="w-3.5 h-3.5" aria-hidden /></button>
                        <button type="button" onClick={() => void excluir(l)} aria-label={`Excluir ${TIPO_LANCAMENTO_LABEL[l.tipo]} de ${dataBR(l.data)}`} data-excluir-lancamento={l.id}
                          className="p-1.5 rounded text-ink-muted hover:text-atrasado hover:bg-atrasado-claro"><Trash2 className="w-3.5 h-3.5" aria-hidden /></button>
                      </>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-ink-subtle mt-0.5" data-autoria>
                  Lançado por {l.criadoPorNome} em {quando(l.criadoEm)}
                  {l.alteradoEm && ` · alterado por ${l.alteradoPorNome} em ${quando(l.alteradoEm)}`}
                  {l.excluidoEm && ` · excluído por ${l.excluidoPorNome} em ${quando(l.excluidoEm)}`}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
