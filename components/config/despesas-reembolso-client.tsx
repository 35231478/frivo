"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useGravarConfig } from "@/lib/ao-mesmo-tempo/gravar";
import { VoltarAoPadrao } from "@/components/config/voltar-ao-padrao";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { InputData } from "@/components/ui/input-data";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { toast } from "@/components/ui/avisos";
import { SomenteLeitura } from "@/components/config/permissao-config";
import { cn } from "@/lib/utils";
import { CATEGORIAS_DESPESA, lerValor, type CategoriaDespesa } from "@/lib/tecnico/despesas";
import {
  descricaoQuando, diaDoReembolso, diaExiste, NOME_DIA_SEMANA, QUANDO_TIPOS, reembolsoConfigSchema, REEMBOLSO_PADRAO, ROTULO_QUANDO, type ReembolsoConfig,
} from "@/lib/reembolso/config";
import { rotuloVencimento, type Vencimento } from "@/lib/folha/financeiro";
import { MAX_DIA_FIXO, MAX_DIA_UTIL } from "@/lib/comissoes/regras";

const DICA_QUANDO: Record<(typeof QUANDO_TIPOS)[number], string> = {
  SALARIO: "Os reembolsos aprovados de cada colaborador viram uma conta a pagar só, que vence no dia do salário.",
  DIA_SEMANA: "Uma conta por colaborador, toda semana no dia escolhido.",
  A_CADA_N_DIAS: "Uma conta por colaborador a cada N dias, contando da data-base.",
  NA_APROVACAO: "Uma conta por despesa, com vencimento no dia da aprovação.",
};
const dm = (dia: string) => dia.split("-").reverse().join("/");
const valorTexto = (v: number | null) => (v == null ? "" : v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

/**
 * A política das despesas de campo e "Quando reembolsar". Sem Financeiro › Fluxo de caixa: só leitura. Salvou: toast.
 * Antecipar um reembolso é na aprovação (permissão própria), não aqui.
 */
export function DespesasReembolsoClient({ inicial, centros, hoje, podeEditar, folha = null, podeVerFolha = false }: {
  inicial: ReembolsoConfig; centros: { id: string; nome: string }[]; hoje: string; podeEditar: boolean;
  /** O vencimento do salário na Folha no financeiro: configurado lá, é o que vale aqui */
  folha?: Vencimento | null; podeVerFolha?: boolean;
}) {
  const router = useRouter();
  const [cfg, setCfg] = useState<ReembolsoConfig>(inicial);
  const [limites, setLimites] = useState<Record<CategoriaDespesa, { porDespesa: string; porDia: string }>>(() =>
    Object.fromEntries(CATEGORIAS_DESPESA.map((c) => [c.id, { porDespesa: valorTexto(inicial.limites[c.id]?.porDespesa ?? null), porDia: valorTexto(inicial.limites[c.id]?.porDia ?? null) }])) as Record<CategoriaDespesa, { porDespesa: string; porDia: string }>);
  const [salvando, setSalvando] = useState(false);
  const [erros, setErros] = useState<Record<string, string>>({});
  const mudar = (p: Partial<ReembolsoConfig>) => setCfg((c) => ({ ...c, ...p }));
  const gravar = useGravarConfig("/api/despesas-campo/politica", inicial);

  function montar(): ReembolsoConfig | null {
    const e: Record<string, string> = {};
    const lim: ReembolsoConfig["limites"] = {};
    for (const c of CATEGORIAS_DESPESA) {
      const l = limites[c.id];
      const pd = l.porDespesa.trim() ? lerValor(l.porDespesa) : null, pdia = l.porDia.trim() ? lerValor(l.porDia) : null;
      if (pd !== null && !(pd > 0)) e[`lim-${c.id}-despesa`] = "Valor inválido. Confira o campo.";
      if (pdia !== null && !(pdia > 0)) e[`lim-${c.id}-dia`] = "Valor inválido. Confira o campo.";
      if (pd !== null || pdia !== null) lim[c.id] = { porDespesa: pd, porDia: pdia };
    }
    const r = reembolsoConfigSchema.safeParse({ ...cfg, limites: lim });
    if (!r.success) for (const i of r.error.issues) e[String(i.path.join("."))] = i.message;
    setErros(e);
    return Object.keys(e).length || !r.success ? null : r.data;
  }
  // C-5: o erro de qualquer campo aparece embaixo dele; antes só os limites mostravam e o resto dava
  // "Confira os campos marcados." sem nada marcado
  const erroDe = (chave: string) => erros[chave] ? <span className="block text-xs text-atrasado-texto" data-erro-campo={chave}>{erros[chave]}</span> : null;

  async function salvar() {
    const dados = montar();
    if (!dados) { toast("Confira os campos marcados.", "erro"); return; }
    setSalvando(true);
    try {
      const r = await gravar(dados);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast(j.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      toast("Salvo. Vale para as próximas despesas e aprovações.");
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setSalvando(false); }
  }

  const desab = !podeEditar;
  // Data ou intervalo em branco: não há o que prever (a conta quebrava a tela)
  const previa = cfg.quando === "A_CADA_N_DIAS" && (!diaExiste(cfg.base) || cfg.nDias < 1) ? null : diaDoReembolso(cfg, hoje, folha);
  return (
    <div className="space-y-5" data-config-reembolso>
      {!podeEditar && <SomenteLeitura permissao="Financeiro › Fluxo de caixa" />}

      <section className="card p-4 space-y-3" data-secao="quando">
        <h3 className="font-semibold text-ink">Quando reembolsar</h3>
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Quando reembolsar">
          {QUANDO_TIPOS.map((q) => (
            <label key={q} data-quando={q}
              className={cn("rounded-lg border p-3 min-h-[44px] cursor-pointer", cfg.quando === q ? "border-acento bg-acento/5" : "border-surface-border", desab && "cursor-default opacity-80")}>
              <span className="flex items-center gap-2 font-medium text-ink">
                <input type="radio" name="quando" checked={cfg.quando === q} onChange={() => mudar({ quando: q })} disabled={desab} /> {ROTULO_QUANDO[q]}
              </span>
              <span className="block text-xs text-ink-muted mt-1">{DICA_QUANDO[q]}</span>
            </label>
          ))}
        </div>
        {cfg.quando === "SALARIO" && folha && (
          <p className="text-sm text-ink" data-salario-da-folha>
            <span className="font-medium">Dia do salário:</span> {rotuloVencimento(folha)}, como na{" "}
            {podeVerFolha ? <Link href="/financeiro/custo-pessoal/configurar-lancamento" className="font-medium text-primary-700 hover:underline">Folha no financeiro</Link> : "Folha no financeiro"}.
          </p>
        )}
        {cfg.quando === "SALARIO" && !folha && (
          <div className="flex flex-wrap items-end gap-3" data-campos-salario>
            <label className="space-y-1"><span className="text-sm font-medium text-ink">Dia do salário</span>
              <Select value={cfg.salario.tipo} onChange={(e) => mudar({ salario: { ...cfg.salario, tipo: e.target.value as ReembolsoConfig["salario"]["tipo"] } })} disabled={desab} aria-label="Tipo do dia do salário">
                <option value="DIA_UTIL">Dia útil do mês</option><option value="DIA_FIXO">Dia fixo do mês</option>
              </Select>
            </label>
            <label className="space-y-1 w-24"><span className="text-sm font-medium text-ink">Dia</span>
              <Input type="number" min={1} max={cfg.salario.tipo === "DIA_UTIL" ? MAX_DIA_UTIL : MAX_DIA_FIXO} value={cfg.salario.dia} disabled={desab}
                onChange={(e) => mudar({ salario: { ...cfg.salario, dia: Number(e.target.value) } })} aria-label="Dia do salário" aria-invalid={!!erros["salario.dia"]} />
              {erroDe("salario.dia")}
            </label>
          </div>
        )}
        {cfg.quando === "DIA_SEMANA" && (
          <label className="space-y-1 block w-48"><span className="text-sm font-medium text-ink">Dia da semana</span>
            <Select value={String(cfg.diaSemana)} onChange={(e) => mudar({ diaSemana: Number(e.target.value) })} disabled={desab} aria-label="Dia da semana do reembolso">
              {NOME_DIA_SEMANA.map((n, i) => <option key={n} value={i}>{n.charAt(0).toUpperCase() + n.slice(1)}</option>)}
            </Select>
          </label>
        )}
        {cfg.quando === "A_CADA_N_DIAS" && (
          <div className="flex flex-wrap items-start gap-3">
            <label className="space-y-1 w-28"><span className="text-sm font-medium text-ink">A cada (dias)</span>
              <Input type="number" min={1} value={cfg.nDias} disabled={desab} onChange={(e) => mudar({ nDias: Number(e.target.value) })} aria-label="A cada quantos dias" aria-invalid={!!erros.nDias} />
              {erroDe("nDias")}
            </label>
            <label className="space-y-1"><span className="text-sm font-medium text-ink">A partir de</span>
              <InputData value={cfg.base} onChange={(v) => mudar({ base: v })} disabled={desab} aria-label="Data-base" />
              {erroDe("base")}
            </label>
          </div>
        )}
        {cfg.quando !== "NA_APROVACAO" && (
          <label className="space-y-1 block w-56"><span className="text-sm font-medium text-ink">Fechamento antes da data (dias)</span>
            <Input type="number" min={0} value={cfg.antecedenciaDias} disabled={desab} onChange={(e) => mudar({ antecedenciaDias: Number(e.target.value) })} aria-label="Dias de antecedência" aria-invalid={!!erros.antecedenciaDias} />
            {erroDe("antecedenciaDias")}
            <span className="text-xs text-ink-muted">O aprovado a menos de {cfg.antecedenciaDias} {cfg.antecedenciaDias === 1 ? "dia" : "dias"} da data vai para a data seguinte.</span>
          </label>
        )}
        {previa && <p className="text-sm rounded-lg bg-surface-alt px-3 py-2 text-ink" data-previa-quando>
          {descricaoQuando(cfg, folha)}. Aprovado hoje: reembolso em <strong>{dm(previa)}</strong>.
        </p>}
      </section>

      <section className="card p-4 space-y-3" data-secao="pagamento">
        <h3 className="font-semibold text-ink">Conta a pagar do reembolso</h3>
        <div className="flex flex-wrap gap-3">
          <label className="space-y-1"><span className="text-sm font-medium text-ink">Forma de pagamento</span>
            <Select value={cfg.formaPagamento} onChange={(e) => mudar({ formaPagamento: e.target.value as ReembolsoConfig["formaPagamento"] })} disabled={desab} aria-label="Forma de pagamento do reembolso">
              <option value="PIX">PIX (a chave do colaborador)</option><option value="TRANSFERENCIA">Transferência (a conta do colaborador)</option>
            </Select>
          </label>
          <label className="space-y-1"><span className="text-sm font-medium text-ink">Centro de custo</span>
            <Select value={cfg.centroCustoId ?? ""} onChange={(e) => mudar({ centroCustoId: e.target.value || null })} disabled={desab} aria-label="Centro de custo do reembolso">
              <option value="">Nenhum</option>
              {centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </Select>
          </label>
        </div>
      </section>

      <section className="card p-4 space-y-3" data-secao="politica">
        <h3 className="font-semibold text-ink">Política das despesas</h3>
        <ToggleSwitch checked={cfg.exigeOs} onChange={(v) => mudar({ exigeOs: v })} disabled={desab} label="Exigir a OS" description="Sem OS, o app não deixa lançar." />
        <ToggleSwitch checked={cfg.exigeFoto} onChange={(v) => mudar({ exigeFoto: v })} disabled={desab} label="Exigir a foto do cupom" description="Desligado, a foto fica opcional (e a sem foto ganha o sinal de atenção)." />
        <label className="space-y-1 block w-64"><span className="text-sm font-medium text-ink">Avisar lançada depois de (dias)</span>
          <Input type="number" min={1} value={cfg.diasAtrasoSinal} disabled={desab} onChange={(e) => mudar({ diasAtrasoSinal: Number(e.target.value) })} aria-label="Dias para o sinal de lançada depois" aria-invalid={!!erros.diasAtrasoSinal} />
          {erroDe("diasAtrasoSinal")}
        </label>
        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-limites>
            <thead><tr className="text-left text-ink-muted"><th className="py-2 pr-3 font-medium">Categoria</th><th className="py-2 pr-3 font-medium">Limite por despesa (R$)</th><th className="py-2 font-medium">Limite por dia (R$)</th></tr></thead>
            <tbody className="divide-y divide-surface-border">
              {CATEGORIAS_DESPESA.map((c) => (
                <tr key={c.id} data-limite={c.id}>
                  <td className="py-2 pr-3 text-ink">{c.nome}</td>
                  {(["porDespesa", "porDia"] as const).map((k) => {
                    const chave = `lim-${c.id}-${k === "porDespesa" ? "despesa" : "dia"}`;
                    return (
                      <td key={k} className="py-1.5 pr-3">
                        <Input inputMode="decimal" placeholder="Sem limite" value={limites[c.id][k]} disabled={desab} aria-invalid={!!erros[chave]}
                          onChange={(e) => setLimites((l) => ({ ...l, [c.id]: { ...l[c.id], [k]: e.target.value } }))}
                          aria-label={`${k === "porDespesa" ? "Limite por despesa" : "Limite por dia"} de ${c.nome}`} className="min-h-[44px] max-w-[160px]" />
                        {erros[chave] && <span className="text-xs text-atrasado-texto">{erros[chave]}</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-ink-muted">O limite não bloqueia: o app avisa o colaborador e a despesa chega ao escritório com o sinal de atenção.</p>
        <p className="text-xs text-atencao-texto" data-sinais-antigos>Mudar os limites ou os dias do aviso também muda os sinais das despesas já lançadas.</p>
      </section>

      {podeEditar && <div className="flex flex-wrap justify-end gap-2">
        <VoltarAoPadrao aplicar={() => {
          setCfg({ ...REEMBOLSO_PADRAO }); setErros({});
          setLimites(Object.fromEntries(CATEGORIAS_DESPESA.map((c) => [c.id, { porDespesa: "", porDia: "" }])) as typeof limites);
        }} />
        <Button onClick={salvar} loading={salvando} className="min-h-[44px]" data-salvar-reembolso>Salvar</Button></div>}
    </div>
  );
}
