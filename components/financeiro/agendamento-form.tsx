"use client";

import { aVista } from "@/components/ui/a-vista";
import { useState, type FormEvent } from "react";
import { CalendarClock, FileBarChart, Mail, Plus, Repeat, Trash2 } from "lucide-react";
import { cn, formatarData } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { FormField, FormSection } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { EmailsInput } from "@/components/ui/emails-input";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { RodapeTelaCheia, SairDaTela, useTelaCheia } from "@/components/ui/tela-cheia";
import { confirmar, toast } from "@/components/ui/avisos";
import { EVENTO_FORMULARIO_SALVO } from "@/lib/ui/sair-sem-salvar";
import {
  FORMATOS_AGENDAMENTO, MAX_DESTINATARIOS, MAX_ITENS, MAX_MENSAGEM, ROTULO_FORMATO_AGENDAMENTO, mensagemDeFora,
  type DadosAgendamento, type FormatoAgendamento, type ItemAgendado, type RelatorioAgendavel,
} from "@/lib/relatorios/agendador";
import {
  NOTA_ALCANCE, ROTULO_TIPO_PERIODO, TIPOS_PERIODO, periodoPadrao, periodosDoTipo, tipoDoPeriodo, type PeriodoEscolhido, type TipoPeriodo,
} from "@/lib/relatorios/agendador-periodos";
import {
  DIA_CURTO, DIAS_DA_SEMANA, FREQUENCIAS, MAX_INTERVALO, ORDEM_DOS_DIAS, SEMANAS_DO_MES, UNIDADE, lerRecorrencia, nomeDaSemana, proximoEnvio, textoFrequencia,
  type Frequencia,
} from "@/lib/relatorios/agendador-recorrencia";
import { rotuloMes } from "@/lib/periodo";

/** Uma linha do bloco Relatórios: a chave é só da tela (o mesmo relatório pode entrar com dois períodos) */
type LinhaItem = { chave: number; relatorio: string; periodo: PeriodoEscolhido };
const NOME_MES = Array.from({ length: 12 }, (_, i) => rotuloMes(`2000-${String(i + 1).padStart(2, "0")}`).split(" ")[0]);

interface Props {
  inicial: DadosAgendamento;
  /** null: agendamento novo */
  id: string | null;
  agendaveis: RelatorioAgendavel[];
  /** "AAAA-MM-DD": o primeiro dia em que um agendamento salvo agora pode sair */
  desde: string;
}

/**
 * Novo agendamento e Editar agendamento, em tela cheia: os relatórios (cada um com o seu período), a recorrência com a
 * data do próximo envio e o e-mail que sai em cada envio.
 */
export function AgendamentoForm(p: Props) {
  return <ProtegerSaida><Formulario {...p} /></ProtegerSaida>;
}

function Formulario({ inicial, id, agendaveis, desde }: Props) {
  const tela = useTelaCheia();
  const { itens: itensIniciais, ...resto } = inicial;
  const [d, setD] = useState<Omit<DadosAgendamento, "itens">>(resto);
  const [proxima, setProxima] = useState(itensIniciais.length || 1);
  const [linhas, setLinhas] = useState<LinhaItem[]>(() =>
    itensIniciais.length ? itensIniciais.map((i, chave) => ({ chave, ...i })) : [{ chave: 0, relatorio: "", periodo: periodoPadrao(inicial.frequencia) }]);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const muda = (v: Partial<typeof d>) => setD((x) => ({ ...x, ...v }));
  const mudaLinha = (chave: number, v: Partial<ItemAgendado>) => setLinhas((l) => l.map((x) => (x.chave === chave ? { ...x, ...v } : x)));
  const porId = new Map(agendaveis.map((r) => [r.id, r]));
  const grupos = [...new Set(agendaveis.map((r) => r.grupo))];
  const f = d.frequencia;

  // A mesma leitura do servidor: a faixa só promete a data que a regra gravada vai dar
  const problemas: Record<string, string> = {};
  const quando = lerRecorrencia(d as unknown as Record<string, unknown>, problemas, desde);
  const proximo = Object.keys(problemas).length ? null : proximoEnvio(quando, desde, false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setSalvando(true); setErros({}); setErro(null);
    try {
      const itens = linhas.filter((l) => l.relatorio).map(({ relatorio, periodo }) => ({ relatorio, periodo }));
      const gravar = async (conferirDestinatarios: boolean) => {
        const r = await fetch(id ? `/api/relatorios/agendamentos/${id}` : "/api/relatorios/agendamentos", {
          method: id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...d, itens, conferirDestinatarios }),
        });
        return { r, j: await r.json().catch(() => ({})) };
      };
      let { r, j } = await gravar(true);
      if (Array.isArray(j.deFora)) {
        const segue = await confirmar({
          titulo: j.deFora.length > 1 ? "E-mails fora da empresa" : "E-mail fora da empresa",
          mensagem: mensagemDeFora(j.deFora), confirmarTexto: id ? "Salvar agendamento" : "Ativar agendamento", cancelarTexto: "Voltar",
        });
        if (!segue) return;
        ({ r, j } = await gravar(false));
      }
      if (!r.ok) { setErros(j.campos ?? {}); setErro(j.erro ?? "Agendamento não salvo. Tente de novo."); return; }
      toast(id ? "Agendamento salvo." : "Agendamento ativado.");
      window.dispatchEvent(new Event(EVENTO_FORMULARIO_SALVO));
      tela?.voltar({ salvo: true });
    } catch { setErro("Agendamento não salvo. Verifique a conexão."); } finally { setSalvando(false); }
  }

  const doMes = (
    <>
      <FormField label="Repetir no" curto>
        <Select value={d.modoMes ?? "DIA"} onChange={(e) => muda({ modoMes: e.target.value })} data-campo="modoMes">
          <option value="DIA">Dia do mês</option>
          <option value="SEMANA">Dia da semana</option>
        </Select>
      </FormField>
      {d.modoMes === "SEMANA" ? (
        <>
          <FormField label="Semana" error={erros.semanaMes} required curto>
            <Select value={String(d.semanaMes ?? 1)} onChange={(e) => muda({ semanaMes: Number(e.target.value) })} data-campo="semanaMes">
              {SEMANAS_DO_MES.map((n) => <option key={n} value={n}>{nomeDaSemana(n)}</option>)}
            </Select>
          </FormField>
          <FormField label="Dia da semana" required curto>
            <Select value={String(d.diaSemana ?? 1)} onChange={(e) => muda({ diaSemana: Number(e.target.value) })} data-campo="diaSemana">
              {ORDEM_DOS_DIAS.map((n) => <option key={n} value={n}>{DIAS_DA_SEMANA[n]}</option>)}
            </Select>
          </FormField>
        </>
      ) : (
        <FormField label="Dia do mês" error={erros.diaMes} required curto dica="No mês mais curto, o envio sai no último dia.">
          <Select value={String(d.diaMes ?? 1)} onChange={(e) => muda({ diaMes: Number(e.target.value) })} data-campo="diaMes">
            {Array.from({ length: 31 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
        </FormField>
      )}
    </>
  );

  return (
    <form id="agendamento" onSubmit={salvar} className="space-y-5" data-editor-agendamento noValidate>
      <section className="rounded-card border border-surface-border bg-white p-4 sm:p-5" data-bloco="relatorios">
        <FormSection title="Relatórios" icon={<FileBarChart className="w-4 h-4" />} dica="Cada relatório leva o seu período, contado a partir do dia do envio.">
          <div className="space-y-3">
            {linhas.map((l, i) => {
              const r = porId.get(l.relatorio), tipo = tipoDoPeriodo(l.periodo), nota = r ? NOTA_ALCANCE[r.alcance] : null;
              return (
                <div key={l.chave} className="grid grid-cols-[1fr_auto] md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-x-3 gap-y-3 items-start border-b border-surface-border pb-3 last:border-b-0 last:pb-0" data-item-agendado={l.relatorio || "vazio"}>
                  <div className="max-md:col-start-1 min-w-0">
                    <FormField label="Relatório" required>
                      <Select value={l.relatorio} onChange={(e) => mudaLinha(l.chave, { relatorio: e.target.value })} data-campo="relatorio">
                        <option value="">Selecione</option>
                        {/* O relatório que saiu das permissões ou foi excluído continua à vista, para poder ser trocado */}
                        {l.relatorio && !r && <option value={l.relatorio}>Relatório indisponível</option>}
                        {grupos.map((g) => (
                          <optgroup key={g} label={g}>
                            {agendaveis.filter((x) => x.grupo === g).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
                          </optgroup>
                        ))}
                      </Select>
                    </FormField>
                    {nota && <p className="text-xs text-ink-muted mt-1" data-nota-periodo>{nota}</p>}
                  </div>
                  <button type="button" onClick={() => setLinhas((x) => x.filter((y) => y.chave !== l.chave))} disabled={linhas.length === 1}
                    aria-label={`Remover ${r?.nome ?? `relatório ${i + 1}`}`} title="Remover" data-remover-item
                    className="md:order-last mt-[26px] inline-flex items-center justify-center w-10 h-10 rounded-lg text-ink-muted hover:text-atrasado hover:bg-surface-alt disabled:opacity-40 disabled:pointer-events-none">
                    <Trash2 className="w-4 h-4" aria-hidden />
                  </button>
                  {r?.alcance !== "dia" && (
                    <>
                      <div className="max-md:col-span-2">
                        <FormField label="Tipo de período">
                          <Select value={tipo} onChange={(e) => mudaLinha(l.chave, { periodo: periodosDoTipo(e.target.value as TipoPeriodo)[0].id })} data-campo="tipoPeriodo">
                            {TIPOS_PERIODO.map((t) => <option key={t} value={t}>{ROTULO_TIPO_PERIODO[t]}</option>)}
                          </Select>
                        </FormField>
                      </div>
                      <div className="max-md:col-span-2">
                        <FormField label="Período">
                          <Select value={l.periodo} onChange={(e) => mudaLinha(l.chave, { periodo: e.target.value as PeriodoEscolhido })} data-campo="periodo">
                            {periodosDoTipo(tipo).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
                          </Select>
                        </FormField>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
          {erros.relatorios && <p className="text-sm text-atrasado-texto" role="alert" data-erro-relatorios>{erros.relatorios}</p>}
          <div className="flex flex-wrap items-end justify-between gap-3">
            <Button type="button" variant="outline" disabled={linhas.length >= MAX_ITENS} data-adicionar-relatorio
              onClick={() => { setLinhas((l) => [...l, { chave: proxima, relatorio: "", periodo: periodoPadrao(f) }]); setProxima((n) => n + 1); }}>
              <Plus className="w-4 h-4" aria-hidden /> Adicionar relatório
            </Button>
            <div className="w-full sm:w-56">
              <FormField label="Formato dos arquivos">
                <Select value={d.formato} onChange={(e) => muda({ formato: e.target.value as FormatoAgendamento })} data-campo="formato">
                  {FORMATOS_AGENDAMENTO.map((x) => <option key={x} value={x}>{ROTULO_FORMATO_AGENDAMENTO[x]}</option>)}
                </Select>
              </FormField>
            </div>
          </div>
        </FormSection>
      </section>

      <section className="rounded-card border border-surface-border bg-white p-4 sm:p-5" data-bloco="recorrencia">
        <FormSection title="Recorrência" icon={<Repeat className="w-4 h-4" />}>
          <div className="flex flex-wrap items-start gap-4 [&>*]:max-sm:w-full [&>*]:sm:w-44">
            <FormField label="Repetir a cada" error={erros.intervalo} required curto>
              <Input type="number" inputMode="numeric" min={1} max={MAX_INTERVALO[f]} value={Number.isNaN(d.intervalo) ? "" : d.intervalo}
                onChange={(e) => muda({ intervalo: e.target.value === "" ? NaN : Number(e.target.value) })} data-campo="intervalo" />
            </FormField>
            <FormField label="Unidade" error={erros.frequencia} required curto>
              <Select value={f} onChange={(e) => muda({ frequencia: e.target.value as Frequencia })} data-campo="frequencia">
                {FREQUENCIAS.map((x) => <option key={x} value={x}>{UNIDADE[x][d.intervalo > 1 ? 1 : 0]}</option>)}
              </Select>
            </FormField>
            {f === "ANUAL" && (
              <FormField label="Mês" error={erros.mesAno} required curto>
                <Select value={String(d.mesAno ?? 1)} onChange={(e) => muda({ mesAno: Number(e.target.value) })} data-campo="mesAno">
                  {NOME_MES.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
                </Select>
              </FormField>
            )}
            {(f === "MENSAL" || f === "ANUAL") && doMes}
            <FormField label="Início" error={erros.inicio} curto dica="Nada sai antes deste dia.">
              <InputData value={d.inicio ?? ""} onChange={(v) => muda({ inicio: v || null })} referencia={desde} />
            </FormField>
          </div>
          {f === "SEMANAL" && (
            <fieldset data-campo="diasSemana">
              <legend className="text-sm font-medium text-ink mb-2">Dias da semana <span className="text-atrasado">*</span></legend>
              <div className="flex flex-wrap gap-2">
                {ORDEM_DOS_DIAS.map((n) => {
                  const marcado = d.diasSemana.includes(n);
                  return (
                    <button key={n} type="button" aria-pressed={marcado} aria-label={DIAS_DA_SEMANA[n]} data-dia-semana={n}
                      onClick={(e) => { muda({ diasSemana: marcado ? d.diasSemana.filter((x) => x !== n) : [...d.diasSemana, n] }); e.currentTarget.dispatchEvent(new Event("change", { bubbles: true })); }}
                      className={cn("min-w-12 h-10 px-3 rounded-lg border text-sm font-medium", marcado ? "bg-acento border-acento text-white" : "bg-white border-surface-campo text-ink hover:bg-surface-alt")}>
                      {DIA_CURTO[n]}
                    </button>
                  );
                })}
              </div>
              {erros.diasSemana && <p className="text-sm text-atrasado-texto mt-1" role="alert">{erros.diasSemana}</p>}
            </fieldset>
          )}
          <p className="flex items-start gap-2 rounded-lg bg-acento-claro px-3 py-2.5 text-sm text-ink" data-proximo-envio aria-live="polite">
            <CalendarClock className="w-4 h-4 mt-0.5 shrink-0 text-acento" aria-hidden />
            {proximo
              ? <span>{textoFrequencia(quando)}. Próximo envio: <strong data-data-proximo>{DIAS_DA_SEMANA[new Date(`${proximo}T12:00:00Z`).getUTCDay()]}, {formatarData(`${proximo}T12:00:00`)}</strong>, de manhã.</span>
              : <span>{Object.values(problemas)[0] ?? "A recorrência não cai em nenhum dia."}</span>}
          </p>
        </FormSection>
      </section>

      <section className="rounded-card border border-surface-border bg-white p-4 sm:p-5" data-bloco="envio">
        <FormSection title="Envio recorrente" icon={<Mail className="w-4 h-4" />}>
          <FormField label="Nome do agendamento (assunto do e-mail)" error={erros.nome} required dica="O assunto leva também o período e o nome da empresa.">
            <Input value={d.nome} onChange={(e) => muda({ nome: e.target.value })} placeholder="Ex.: Fechamento do mês" maxLength={80} data-campo="nome" />
          </FormField>
          <FormField label="Destinatários" error={erros.destinatarios} required dica={`Até ${MAX_DESTINATARIOS} e-mails. Cada um recebe o próprio e-mail, sem ver os outros.`}>
            <EmailsInput value={d.destinatarios} onChange={(v) => muda({ destinatarios: v })} placeholder="nome@empresa.com.br" />
          </FormField>
          <FormField label="Mensagem" error={erros.mensagem} dica="Vai no corpo do e-mail, antes da lista dos arquivos.">
            <Textarea value={d.mensagem ?? ""} onChange={(e) => muda({ mensagem: e.target.value })} rows={4} maxLength={MAX_MENSAGEM} data-campo="mensagem" />
          </FormField>
        </FormSection>
      </section>

      <RodapeTelaCheia>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <SairDaTela aoSairFora={() => {}} />
          <div className="flex items-center gap-3">
            {erro && <p ref={aVista} className="text-sm text-atrasado" role="alert" data-erro-agendamento>{erro}</p>}
            <Button type="submit" form="agendamento" disabled={salvando} data-salvar-agendamento>{salvando ? "Salvando…" : id ? "Salvar agendamento" : "Ativar agendamento"}</Button>
          </div>
        </div>
      </RodapeTelaCheia>
    </form>
  );
}
