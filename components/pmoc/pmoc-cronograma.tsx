"use client";

import { nomeOuFabricante } from "@/lib/equipamento-descricao";
import { aVista } from "@/components/ui/a-vista";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CalendarClock, Check, Info, Loader2, Pencil, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { cn, LABELS_STATUS_OS, LABELS_TRATAMENTO_FIM_SEMANA } from "@/lib/utils";
import { chaveDiaBR } from "@/lib/fuso";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Select } from "@/components/ui/select";
import { Modal } from "@/components/ui/modal";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { Dica } from "@/components/ui/dica";
import { SelectFiltro } from "@/components/listagem/listagem-ui";
import { StatusPill, TOM_ESTAGIO_OS } from "@/components/ui/status-pill";
import { confirmar, toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { dataBR, hojeISO } from "@/lib/pmoc";
import {
  DIA_EXECUCAO_MAX, FIM_SEMANA_CURTO, FIM_SEMANA_PADRAO, FINS_DE_SEMANA, FREQUENCIAS, INTERVALO_MESES_MAX, TEXTO_SEM_GERAR, escopoDoItem,
  ocorrenciasDoItem, primeiraPreventiva, rotuloFrequencia, textoResultado, type EscopoItem, type FimSemana, type ResumoPlano,
} from "@/lib/pmoc-cronograma";
import { ROTULO_VISITA, situacaoDaVisita, type SituacaoVisita } from "@/lib/pmoc-cumprimento";
import type { CronogramaTela, ItemCronogramaTela, OsDoCronograma } from "@/lib/pmoc-cronograma-server";
import { CampoExecutor, codificarExecutor, decodificarExecutor, useOpcoesExecutor } from "@/components/pmoc/pmoc-executor-campo";
import { textoDoContrato } from "@/lib/contratos/equipe-preventiva";
import { CaixaOsFuturas, textoLevarExecutor, useContagemFuturas } from "@/components/ui/caixa-os-futuras";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import { PrimeiraVez, ErroAoCarregar, SemResultado } from "@/components/ui/sem-dado";

/** A quem o item se aplica, por extenso */
function rotuloEscopo(i: ItemCronogramaTela): string {
  if (i.equipamento) return [i.equipamento.patrimonio, nomeOuFabricante(i.equipamento)].filter(Boolean).join(" · ");
  return i.tipoEquipamento ? i.tipoEquipamento.nome : "Todos os equipamentos";
}
const plural = (n: number, um: string, varios: string) => (n === 1 ? `1 ${um}` : `${n} ${varios}`);
/** "2 execuções substituídas" — o que o item cede, de hoje em diante, a um item de maior intervalo */
const cedidas = (i: ItemCronogramaTela) => plural(i.substituidas, "execução substituída", "execuções substituídas");

/** As mudanças pendentes, uma por linha (o que "Reagendar atividades" vai fazer) */
function linhasDaPrevia(p: ResumoPlano): string[] {
  // Dos retirados: os que passam a ser atendidos por um item de maior intervalo, e os que saíram do cronograma
  const cedidos = plural(p.substituidos, "equipamento atendido", "equipamentos atendidos");
  const fora = plural(p.retirar - p.substituidos, "equipamento que saiu", "equipamentos que saíram");
  return [
    p.criar > 0 && `Criar ${plural(p.criar, "OS", "OS")}`,
    p.incluir > 0 && `Incluir ${plural(p.incluir, "equipamento", "equipamentos")} em OS já geradas`,
    p.mover > 0 && `Mudar a data de ${plural(p.mover, "OS", "OS")}`,
    p.substituidos > 0 && `Retirar ${cedidos} por outro serviço`,
    p.retirar > p.substituidos && `Retirar ${fora} do cronograma`,
    p.cancelar > 0 && `Cancelar ${plural(p.cancelar, "OS que fica", "OS que ficam")} sem equipamento`,
  ].filter((l): l is string => !!l);
}
const temPendencia = (p: ResumoPlano) => p.criar + p.incluir + p.mover + p.retirar + p.cancelar > 0;

interface FormItem { escopo: EscopoItem; tipoEquipamentoId: string; equipamentoId: string; tipoOsId: string; dataInicio: string; intervaloMeses: string; diaExecucao: string; fimSemana: FimSemana; executor: string }

/** O que se muda na própria linha da tabela, como no Field (o resto abre em Editar item) */
interface Rascunho { dataInicio: string; intervaloMeses: string; diaExecucao: string }
const doItem = (i: ItemCronogramaTela): Rascunho => ({ dataInicio: i.dataInicio, intervaloMeses: String(i.intervaloMeses), diaExecucao: String(i.diaExecucao) });
const igualAoItem = (r: Rascunho, i: ItemCronogramaTela) => { const g = doItem(i); return r.dataInicio === g.dataInicio && r.intervaloMeses === g.intervaloMeses && r.diaExecucao === g.diaExecucao; };
/** A altura dos campos dentro da tabela */
const CAMPO_LINHA = "py-1.5";
const numeroOuNada = (v: string) => (v === "" ? NaN : Number(v));

/** A frequência e o "A cada" são o mesmo dado: escolher num acerta o outro */
function SeletorFrequencia({ meses, onChange, rotulo = "Frequência", ...props }: { meses: string; onChange: (meses: string) => void; rotulo?: string; className?: string; disabled?: boolean }) {
  const valor = FREQUENCIAS.some((x) => x.meses === Number(meses)) ? String(Number(meses)) : "outro";
  return (
    <Select aria-label={rotulo} {...props} value={valor} onChange={(e) => { if (e.target.value !== "outro") onChange(e.target.value); else if (valor !== "outro") onChange("4"); }}>
      {FREQUENCIAS.map((x) => <option key={x.meses} value={x.meses}>{x.rotulo}</option>)}
      <option value="outro">Outro intervalo</option>
    </Select>
  );
}

/** A regra da substituição, na dica da lista de itens */
const AJUDA_SUBSTITUICAO = (
  <>
    Quando dois itens pegam o mesmo equipamento no mesmo mês, só o de maior intervalo gera OS:
    {" "}a limpeza semestral substitui a preventiva mensal. No empate, vale o item criado primeiro.
  </>
);
/** O que a substituição pede do checklist, na dica do tipo de OS */
const AJUDA_TIPO_OS = (
  <>
    Define o serviço e o checklist da OS gerada. O serviço de maior intervalo substitui os outros no mês:
    {" "}o checklist dele deve incluir também a rotina leve. Os tipos ficam em Configurações.
  </>
);

/** Leva a página até o bloco, uma vez, quando ele aparece */
const irPara = (el: HTMLElement | null) => { el?.scrollIntoView?.({ block: "start" }); };

/** O recorte das atividades geradas ("" = todas) */
export type FiltroAtividades = "" | SituacaoVisita;
const FILTROS_ATIVIDADES = Object.entries(ROTULO_VISITA).map(([value, label]) => ({ value, label }));
const visitaDaOs = (o: OsDoCronograma, hoje: string) => situacaoDaVisita(o.status, o.data ? chaveDiaBR(o.data) : null, hoje);

/**
 * Aba "Cronograma" do PMOC (Etapa 2): os itens que dizem o que fazer, em quem e de quanto em quanto
 * tempo — e as OS que o cronograma gerou. As regras ficam em lib/pmoc-cronograma.
 */
export function PmocCronograma({ pmocId, dataExpiracao, somenteLeitura, semAtividades = false, filtroInicial = "", irParaAtividades = false, onMudou }: {
  pmocId: string; dataExpiracao: string; somenteLeitura: boolean;
  /** Dentro do contrato: a lista das OS geradas já está em Agendamentos, e o Reagendar sobe para os itens */
  semAtividades?: boolean;
  /** Vindo dos números do Acompanhamento: as atividades geradas já abrem filtradas */
  filtroInicial?: FiltroAtividades;
  irParaAtividades?: boolean;
  /** O cronograma ou a agenda mudou (a página em volta relê o que mostra) */
  onMudou?: () => void;
}) {
  const { pode } = usePermissoes();
  const [dados, setDados] = useState<CronogramaTela | null>(null);
  const [erro, setErro] = useState("");
  const [editando, setEditando] = useState<ItemCronogramaTela | "novo" | null>(null);
  const [reagendando, setReagendando] = useState(false);
  const [filtro, setFiltro] = useState<FiltroAtividades>(filtroInicial);
  const [ocupado, setOcupado] = useState(false);
  /** As linhas mudadas e ainda não salvas, pelo id do item */
  const [rascunhos, setRascunhos] = useState<Record<string, Rascunho>>({});
  const [erroLinha, setErroLinha] = useState<{ id: string; texto: string } | null>(null);
  const url = `/api/pmocs/${pmocId}/cronograma`;

  const carregar = useCallback(async () => {
    try {
      const res = await fetch(url, { cache: "no-store" });
      const d = await res.json().catch(() => null);
      if (!res.ok || !d) { setErro(d?.erro ?? "Não foi possível carregar o cronograma. Tente de novo."); return; }
      setDados(d); setErro("");
    } catch { setErro("Sem conexão. Tente de novo."); }
  }, [url]);
  useEffect(() => { void carregar(); }, [carregar]);

  async function excluir(item: ItemCronogramaTela) {
    if (!(await confirmar({ titulo: "Excluir item do cronograma?", mensagem: "As OS futuras deste item saem da agenda ao reagendar as atividades.", confirmarTexto: "Excluir", perigo: true }))) return;
    setOcupado(true);
    try {
      const res = await fetch(`${url}/${item.id}`, { method: "DELETE" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast(d.erro ?? "Não foi possível excluir o item. Tente de novo.", "erro"); return; }
      setDados(d.cronograma); onMudou?.(); toast("Item excluído do cronograma.");
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setOcupado(false); }
  }

  function descartar(id: string) {
    setRascunhos(({ [id]: _, ...resto }) => resto);
    setErroLinha((e) => (e?.id === id ? null : e));
  }
  function mudar(item: ItemCronogramaTela, parte: Partial<Rascunho>) {
    const novo = { ...(rascunhos[item.id] ?? doItem(item)), ...parte };
    if (igualAoItem(novo, item)) descartar(item.id);
    else setRascunhos((x) => ({ ...x, [item.id]: novo }));
  }
  /** Salva a linha: o resto do item segue como está (quem executa não vai no pedido: fica o que estava) */
  async function salvarLinha(item: ItemCronogramaTela) {
    const r = rascunhos[item.id];
    if (!r || ocupado) return;
    setOcupado(true); setErroLinha(null);
    try {
      const res = await fetch(`${url}/${item.id}`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipoEquipamentoId: item.tipoEquipamentoId, equipamentoId: item.equipamentoId, tipoOsId: item.tipoOsId, fimSemana: item.fimSemana,
          dataInicio: r.dataInicio, intervaloMeses: numeroOuNada(r.intervaloMeses), diaExecucao: numeroOuNada(r.diaExecucao),
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErroLinha({ id: item.id, texto: d.erro ?? "Não foi possível salvar o item. Tente de novo." }); return; }
      const geradas = d.gerado ? textoResultado(d.gerado) : "";
      setDados(d.cronograma); descartar(item.id); onMudou?.(); toast(`Item salvo.${geradas ? ` ${geradas}.` : ""}`);
    } catch { setErroLinha({ id: item.id, texto: "Sem conexão. Tente de novo." }); } finally { setOcupado(false); }
  }

  if (erro && !dados) return <ErroAoCarregar oque="o cronograma" motivo={erro} onTentar={() => { setErro(""); void carregar(); }} data-erro-cronograma />;
  if (!dados) return <p className="flex items-center justify-center gap-2 text-sm text-ink-muted py-10"><Loader2 className="w-4 h-4 animate-spin" /> Carregando o cronograma…</p>;

  const pendente = temPendencia(dados.previa);
  const semItens = dados.itens.length === 0;
  const fora = dados.opcoes.equipamentos.filter((e) => dados.semCronograma.includes(e.id));
  const acoes = (i: ItemCronogramaTela) => !somenteLeitura && (
    <div className="flex items-center justify-end gap-0.5">
      <button type="button" title="Editar item" aria-label="Editar item" disabled={ocupado} onClick={() => setEditando(i)} className="p-1.5 rounded-md text-ink-muted hover:text-acento hover:bg-surface-alt disabled:opacity-50"><Pencil className="w-4 h-4" /></button>
      <button type="button" title="Excluir item" aria-label="Excluir item" disabled={ocupado} onClick={() => excluir(i)} className="p-1.5 rounded-md text-ink-muted hover:text-atrasado hover:bg-atrasado-claro disabled:opacity-50"><Trash2 className="w-4 h-4" /></button>
    </div>
  );

  const acoesDaLinha = (i: ItemCronogramaTela) => (rascunhos[i.id] ? (
    <div className="flex items-center justify-end gap-1" data-linha-mudada>
      <Button type="button" size="sm" disabled={ocupado} onClick={() => salvarLinha(i)} data-salvar-linha><Check className="w-4 h-4" /> Salvar</Button>
      <button type="button" title="Descartar" aria-label="Descartar a mudança" disabled={ocupado} onClick={() => descartar(i.id)} className="p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-surface-alt disabled:opacity-50"><X className="w-4 h-4" /></button>
    </div>
  ) : acoes(i));
  const hoje = hojeISO();
  const atividades = dados.ordens.filter((o) => !filtro || visitaDaOs(o, hoje) === filtro);
  const mudadas = Object.keys(rascunhos).length;

  const reagendar = !somenteLeitura && (
    <Button type="button" size="sm" variant={pendente ? "primary" : "secondary"} disabled={!!dados.motivo || semItens && !pendente} data-reagendar
      onClick={() => (mudadas ? toast("Salve ou descarte a mudança do item antes de reagendar.", "info") : setReagendando(true))}
      title={dados.motivo ? TEXTO_SEM_GERAR[dados.motivo] : undefined}>
      <RefreshCw className="w-4 h-4" /> Reagendar atividades
    </Button>
  );
  const aviso = !pendente ? !somenteLeitura && !semItens && (
    <p data-aviso-cronograma className="flex items-start gap-2 text-sm text-previsto-texto bg-previsto-claro px-4 py-2 border-b border-surface-border">
      <Info className="w-4 h-4 shrink-0 mt-0.5" />
      <span>Mudar o cronograma não altera as OS agendadas. Use “Reagendar atividades”.</span>
    </p>
  ) : (
    <p data-pendencias className="flex items-start gap-2 text-sm text-atencao-texto bg-atencao-claro px-4 py-2 border-b border-atencao/20">
      <CalendarClock className="w-4 h-4 shrink-0 mt-0.5" />
      <span>A agenda está diferente do cronograma. {somenteLeitura ? "Falta reagendar as atividades." : "Use “Reagendar atividades” para acertar."}</span>
    </p>
  );

  return (
    <div>
    <div className="space-y-5" data-cronograma>
      {dados.motivo && (
        <p data-sem-gerar={dados.motivo} className="flex items-start gap-2 text-sm text-previsto-texto bg-previsto-claro rounded-lg px-3 py-2">
          <Info className="w-4 h-4 shrink-0 mt-0.5" /> {TEXTO_SEM_GERAR[dados.motivo]}
        </p>
      )}

      {/* Itens do cronograma */}
      <div className="bg-white border border-surface-border rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-surface-border flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h2 className="font-semibold text-ink flex items-center gap-1.5">Itens do cronograma ({dados.itens.length}) <Dica texto={AJUDA_SUBSTITUICAO} rotulo="Itens do cronograma" lado="direita" /></h2>
            <p className="text-xs text-ink-muted" data-regra-substituicao>Uma OS por execução e por local.</p>
          </div>
          {!somenteLeitura && (
            <div className="flex flex-wrap items-center gap-2">
              {reagendar}
              <Button type="button" size="sm" variant={pendente ? "secondary" : "primary"} onClick={() => setEditando("novo")} data-novo-item><Plus className="w-4 h-4" /> Novo item</Button>
            </div>
          )}
        </div>
        {aviso}
        {semItens ? (
          <PrimeiraVez compacto frase="Nenhum item no cronograma." texto={somenteLeitura ? undefined : "O primeiro sai em Novo item."} data-sem-itens />
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm" data-tabela-itens>
                <thead className="bg-surface-alt text-xs uppercase tracking-wider text-ink-muted text-left">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Nome</th><th className="px-2 py-2.5 font-semibold">Inicia em</th>
                    <th className="px-2 py-2.5 font-semibold whitespace-nowrap">Termina em</th><th className="px-2 py-2.5 font-semibold">Frequência</th>
                    <th className="px-2 py-2.5 font-semibold whitespace-nowrap">A cada</th><th className="px-2 py-2.5 font-semibold">Dia de execução</th>
                    <th className="px-2 py-2.5 font-semibold">Próxima execução</th><th className="w-20" />
                  </tr>
                </thead>
                <tbody>
                  {dados.itens.map((i) => {
                    const r = rascunhos[i.id] ?? doItem(i);
                    return (
                      <Fragment key={i.id}>
                        <tr data-item={i.id} className="border-t border-surface-border"
                          onKeyDown={(e) => { if (!rascunhos[i.id] || !(e.target instanceof HTMLInputElement)) return; if (e.key === "Enter") { e.preventDefault(); void salvarLinha(i); } else if (e.key === "Escape") { e.stopPropagation(); descartar(i.id); } }}>
                          <td className="px-4 py-2.5 min-w-[11rem]">
                            <span className="font-medium text-ink">{i.tipoOs.nome}</span>
                            <span className="block text-xs text-ink-muted">{rotuloEscopo(i)} · {plural(i.equipamentos, "equipamento", "equipamentos")}</span>
                            {i.substituidas > 0 && <span className="block text-xs text-ink-muted" data-substituidas>{cedidas(i)}</span>}
                          </td>
                          <td className="px-2 py-2.5 text-ink-muted whitespace-nowrap">
                            {somenteLeitura ? dataBR(i.dataInicio) : <div className="w-36"><InputData aria-label={`Início de ${i.tipoOs.nome}`} className="[&_input]:py-1.5" value={r.dataInicio} disabled={ocupado} onChange={(dataInicio) => mudar(i, { dataInicio })} /></div>}
                          </td>
                          <td className="px-2 py-2.5 text-ink-muted whitespace-nowrap" title="A expiração do plano" data-termina>{dataBR(dataExpiracao)}</td>
                          <td className="px-2 py-2.5 text-ink-muted whitespace-nowrap">
                            {somenteLeitura ? rotuloFrequencia(i.intervaloMeses) : <div className="w-36"><SeletorFrequencia rotulo={`Frequência de ${i.tipoOs.nome}`} disabled={ocupado} className={CAMPO_LINHA} meses={r.intervaloMeses} onChange={(intervaloMeses) => mudar(i, { intervaloMeses })} /></div>}
                          </td>
                          <td className="px-2 py-2.5 text-ink-muted whitespace-nowrap">
                            {somenteLeitura ? plural(i.intervaloMeses, "mês", "meses") : (
                              <span className="flex items-center gap-1.5">
                                <span className="w-16"><Input aria-label={`Intervalo em meses de ${i.tipoOs.nome}`} type="number" inputMode="numeric" min={1} max={INTERVALO_MESES_MAX} step={1} className={CAMPO_LINHA} value={r.intervaloMeses} disabled={ocupado} onChange={(e) => mudar(i, { intervaloMeses: e.target.value })} /></span>
                                {Number(r.intervaloMeses) === 1 ? "mês" : "meses"}
                              </span>
                            )}
                          </td>
                          <td className="px-2 py-2.5 text-ink-muted">
                            {somenteLeitura ? i.diaExecucao : <div className="w-16"><Input aria-label={`Dia de execução de ${i.tipoOs.nome}`} title="De 1 a 28" type="number" inputMode="numeric" min={1} max={DIA_EXECUCAO_MAX} step={1} className={CAMPO_LINHA} value={r.diaExecucao} disabled={ocupado} onChange={(e) => mudar(i, { diaExecucao: e.target.value })} /></div>}
                          </td>
                          <td className="px-2 py-2.5 text-ink-muted whitespace-nowrap">
                            {i.proxima ? dataBR(i.proxima) : "—"}
                            {i.fimSemana !== "MANTER" && <span className="block text-xs" data-fim-semana={i.fimSemana}>{FIM_SEMANA_CURTO[i.fimSemana]}</span>}
                          </td>
                          <td className="px-2">{acoesDaLinha(i)}</td>
                        </tr>
                        {erroLinha?.id === i.id && (
                          <tr><td colSpan={8} className="px-4 pb-2.5"><p role="alert" data-erro-linha className="text-sm text-atrasado-texto">{erroLinha.texto}</p></td></tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <ul className="md:hidden divide-y divide-surface-border">
              {dados.itens.map((i) => (
                <li key={i.id} data-item-card={i.id} className="px-4 py-3 flex items-start gap-2">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-sm font-medium text-ink">{i.tipoOs.nome}</p>
                    <p className="text-xs text-ink-muted">{rotuloEscopo(i)} · {plural(i.equipamentos, "equipamento", "equipamentos")}</p>
                    <p className="text-xs text-ink-muted">{rotuloFrequencia(i.intervaloMeses)}, dia {i.diaExecucao}{i.fimSemana !== "MANTER" ? ` (${FIM_SEMANA_CURTO[i.fimSemana]})` : ""}</p>
                    <p className="text-xs text-ink-muted">De {dataBR(i.dataInicio)} a {dataBR(dataExpiracao)} · Próxima {i.proxima ? dataBR(i.proxima) : "—"}</p>
                    {i.substituidas > 0 && <p className="text-xs text-ink-muted" data-substituidas>{cedidas(i)}</p>}
                  </div>
                  {acoes(i)}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {!semItens && fora.length > 0 && (
        <div data-fora-do-cronograma className="flex items-start gap-2 text-sm text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span><strong>{plural(fora.length, "equipamento do plano está", "equipamentos do plano estão")} fora do cronograma:</strong> {fora.map((e) => e.rotulo).join("; ")}.</span>
        </div>
      )}

      {/* OS geradas */}
      {!semAtividades && <div className="bg-white border border-surface-border rounded-xl overflow-hidden scroll-mt-24" data-atividades-geradas
        ref={irParaAtividades ? irPara : undefined}>
        <div className="px-4 py-3 border-b border-surface-border flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h2 className="font-semibold text-ink">Atividades geradas</h2>
            <p className="text-xs text-ink-muted" data-totais>{plural(dados.totais.futuras, "OS por vir", "OS por vir")} · {plural(dados.totais.passadas, "anterior", "anteriores")}</p>
          </div>
          {dados.ordens.length > 0 && <SelectFiltro rotulo="Situação das atividades" vazio="Situação: todas" valor={filtro} onChange={(v) => setFiltro(v as FiltroAtividades)} opcoes={FILTROS_ATIVIDADES} />}
        </div>
        {dados.ordens.length === 0 ? (
          <PrimeiraVez compacto frase="Nenhuma OS gerada por este cronograma." data-sem-os />
        ) : atividades.length === 0 ? (
          <SemResultado compacto onLimpar={() => setFiltro("")} data-sem-atividades />
        ) : (
          <ListaDeOs ordens={atividades} podeAbrir={pode("ordens", "visualizar")} />
        )}
      </div>}
    </div>

      {/* Os diálogos ficam FORA de qualquer bloco com space-y (a margem entre blocos deslocaria a camada fixa) */}
      {editando && (
        <ModalItem
          item={editando === "novo" ? null : editando} dados={dados} dataExpiracao={dataExpiracao} url={url}
          onFechar={() => setEditando(null)}
          onSalvo={(c, texto) => { setDados(c); setEditando(null); onMudou?.(); toast(texto); }}
        />
      )}
      {reagendando && (
        <ModalReagendar
          previa={dados.previa} url={url} podeCancelarOs={pode("ordens", "excluir")}
          onFechar={() => setReagendando(false)}
          onFeito={(c, texto, tipo) => { setDados(c); setReagendando(false); onMudou?.(); toast(texto, tipo); }}
        />
      )}
    </div>
  );
}

function ListaDeOs({ ordens, podeAbrir }: { ordens: OsDoCronograma[]; podeAbrir: boolean }) {
  const hoje = hojeISO();
  const numero = (o: OsDoCronograma) => (podeAbrir
    ? <Link href={`/ordens/${o.id}`} className="font-medium text-acento hover:underline">{o.numero}</Link>
    : <span className="font-medium text-ink">{o.numero}</span>);
  const data = (o: OsDoCronograma) => (o.data ? dataBR(chaveDiaBR(o.data)) : "—");
  const passada = (o: OsDoCronograma) => !!o.data && chaveDiaBR(o.data) < hoje;
  // O dia passou e a visita não começou: atrasada, como na lista de PMOCs e no relatório (antes, seguia "Agendada")
  const situacao = (o: OsDoCronograma) => (visitaDaOs(o, hoje) === "ATRASADA"
    ? <StatusPill tom="atrasado" tamanho="sm">Atrasada</StatusPill>
    : <StatusPill tom={TOM_ESTAGIO_OS[o.status] ?? "previsto"} tamanho="sm">{LABELS_STATUS_OS[o.status] ?? o.status}</StatusPill>);
  return (
    <>
      <div className="hidden md:block overflow-x-auto max-h-[28rem] overflow-y-auto">
        <table className="w-full text-sm" data-tabela-os>
          <thead className="bg-surface-alt text-xs uppercase tracking-wider text-ink-muted text-left sticky top-0">
            <tr>
              <th className="px-4 py-2.5 font-semibold">Data</th><th className="px-4 py-2.5 font-semibold">OS</th><th className="px-4 py-2.5 font-semibold">Tipo de OS</th>
              <th className="px-4 py-2.5 font-semibold">Local</th><th className="px-4 py-2.5 font-semibold">Equipamentos</th><th className="px-4 py-2.5 font-semibold">Situação</th>
            </tr>
          </thead>
          <tbody>
            {ordens.map((o) => (
              <tr key={o.id} data-os={o.id} data-periodo={o.periodo} className={cn("border-t border-surface-border", passada(o) && "text-ink-muted")}>
                <td className="px-4 py-2.5 whitespace-nowrap">{data(o)}</td>
                <td className="px-4 py-2.5 whitespace-nowrap">{numero(o)}</td>
                <td className="px-4 py-2.5 text-ink-muted">{o.tipoOs}</td>
                <td className="px-4 py-2.5 text-ink-muted">{o.local ?? "—"}</td>
                <td className="px-4 py-2.5 text-ink-muted">{o.equipamentos}</td>
                <td className="px-4 py-2.5">{situacao(o)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="md:hidden divide-y divide-surface-border">
        {ordens.map((o) => (
          <li key={o.id} data-os-card={o.id} className="px-4 py-3 flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm text-ink">{data(o)} · {numero(o)}</p>
              <p className="text-xs text-ink-muted">{o.tipoOs} · {o.local ?? "—"} · {plural(o.equipamentos, "equipamento", "equipamentos")}</p>
            </div>
            {situacao(o)}
          </li>
        ))}
      </ul>
    </>
  );
}

function ModalItem({ item, dados, dataExpiracao, url, onFechar, onSalvo }: {
  item: ItemCronogramaTela | null; dados: CronogramaTela; dataExpiracao: string; url: string;
  onFechar: () => void; onSalvo: (c: CronogramaTela, texto: string) => void;
}) {
  // Equipamentos de uma obra entregue: a primeira preventiva sai um período depois da entrega, até alguém mexer na data
  const sugerida = (meses: number) => (item ? null : primeiraPreventiva(dados.entrega, meses, hojeISO()));
  const [dataMexida, setDataMexida] = useState(false);
  const [f, setF] = useState<FormItem>(() => ({
    escopo: item ? escopoDoItem(item) : "TODOS",
    tipoEquipamentoId: item?.tipoEquipamentoId ?? "", equipamentoId: item?.equipamentoId ?? "",
    tipoOsId: item?.tipoOsId ?? (dados.opcoes.tiposOs.length === 1 ? dados.opcoes.tiposOs[0].id : ""),
    dataInicio: item?.dataInicio ?? sugerida(1)?.dataInicio ?? hojeISO(), intervaloMeses: String(item?.intervaloMeses ?? 1), diaExecucao: String(item?.diaExecucao ?? sugerida(1)?.diaExecucao ?? ""),
    fimSemana: item?.fimSemana ?? FIM_SEMANA_PADRAO,
    // PMOC B-1: "" = o padrão do plano; "t:<id>" / "e:<id>" = troca só neste item
    executor: codificarExecutor({ tecnicoId: item?.tecnicoId, equipeId: item?.equipeId }),
  }));
  // Os técnicos com competência no tipo de OS escolhido, e as equipes
  const opcoesExecutor = useOpcoesExecutor(f.tipoOsId || null);
  const executorAtual = item?.tecnico ? { valor: `t:${item.tecnico.id}`, nome: item.tecnico.nome }
    : item?.equipe ? { valor: `e:${item.equipe.id}`, nome: rotuloEquipe(item.equipe.nome) } : null;
  const set = <K extends keyof FormItem>(k: K, v: FormItem[K]) => setF((x) => ({ ...x, [k]: v }));
  // Item e plano em branco: a equipe do contrato, se o tipo de OS a usa
  const doContrato = dados.opcoes.tiposOs.find((t) => t.id === f.tipoOsId)?.usarEquipeContrato === false ? null : dados.executorContrato;
  // D-19: trocou quem executa o item? A caixa marcada leva o novo às OS futuras não iniciadas dele
  const executorNovo = decodificarExecutor(f.executor);
  const nFuturasExecutor = useContagemFuturas(item && f.executor !== codificarExecutor({ tecnicoId: item.tecnicoId, equipeId: item.equipeId })
    ? `${url.replace(/\/cronograma$/, "/executor")}?item=${item.id}&tecnicoId=${executorNovo.tecnicoId ?? ""}&equipeId=${executorNovo.equipeId ?? ""}` : null);
  const [levarExecutor, setLevarExecutor] = useState(true);
  useEffect(() => { setLevarExecutor(true); }, [f.executor]);
  /** Há outro item no plano? Então a substituição pode valer para este */
  const outrosItens = dados.itens.filter((i) => i.id !== item?.id).length;
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  /** O intervalo mudou: a data sugerida acompanha; a que a pessoa escolheu fica */
  const mudarIntervalo = (v: string) => setF((x) => {
    const s = dataMexida || !dados.entrega || item ? null : sugerida(Number(v));
    return { ...x, intervaloMeses: v, ...(s ? { dataInicio: s.dataInicio, diaExecucao: String(s.diaExecucao) } : !dataMexida && dados.entrega && !item && Number(v) >= 1 ? { dataInicio: hojeISO() } : {}) };
  });
  const naSugestao = !dataMexida && sugerida(Number(f.intervaloMeses))?.dataInicio === f.dataInicio;

  // O que já está gravado continua escolhível mesmo que tenha saído das opções (tipo inativado, equipamento inativo)
  const tiposOs = useMemo(() => (item && !dados.opcoes.tiposOs.some((t) => t.id === item.tipoOsId) ? [...dados.opcoes.tiposOs, { id: item.tipoOs.id, nome: item.tipoOs.nome }] : dados.opcoes.tiposOs), [item, dados.opcoes.tiposOs]);
  const tiposEquip = useMemo(() => (item?.tipoEquipamento && !dados.opcoes.tiposEquipamento.some((t) => t.id === item.tipoEquipamento!.id)
    ? [...dados.opcoes.tiposEquipamento, { ...item.tipoEquipamento, equipamentos: 0 }] : dados.opcoes.tiposEquipamento), [item, dados.opcoes.tiposEquipamento]);

  const intervalo = Number(f.intervaloMeses);
  const dia = Number(f.diaExecucao);
  const feriados = useMemo(() => ({ datas: new Set(dados.feriados.datas), todoAno: new Set(dados.feriados.todoAno) }), [dados.feriados]);
  const proximas = useMemo(() => {
    if (!f.dataInicio || !Number.isInteger(intervalo) || intervalo < 1 || !Number.isInteger(dia) || dia < 1 || dia > DIA_EXECUCAO_MAX) return [];
    const hoje = hojeISO();
    return ocorrenciasDoItem({ dataInicio: f.dataInicio, intervaloMeses: intervalo, diaExecucao: dia, fimSemana: f.fimSemana }, dataExpiracao, feriados).map((o) => chaveDiaBR(o.data)).filter((d) => d >= hoje);
  }, [f.dataInicio, intervalo, dia, f.fimSemana, dataExpiracao, feriados]);

  async function salvar() {
    setErro("");
    if (f.escopo === "TIPO" && !f.tipoEquipamentoId) { setErro("Selecione o tipo de equipamento."); return; }
    if (f.escopo === "EQUIPAMENTO" && !f.equipamentoId) { setErro("Selecione o equipamento."); return; }
    setSalvando(true);
    try {
      const res = await fetch(item ? `${url}/${item.id}` : url, {
        method: item ? "PUT" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipoEquipamentoId: f.escopo === "TIPO" ? f.tipoEquipamentoId : null, equipamentoId: f.escopo === "EQUIPAMENTO" ? f.equipamentoId : null,
          tipoOsId: f.tipoOsId, dataInicio: f.dataInicio, intervaloMeses: f.intervaloMeses === "" ? NaN : intervalo, diaExecucao: f.diaExecucao === "" ? NaN : dia,
          fimSemana: f.fimSemana, ...decodificarExecutor(f.executor),
          ...(nFuturasExecutor && levarExecutor ? { levarExecutor: true } : {}),
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(d.erro ?? "Não foi possível salvar o item. Tente de novo."); return; }
      const geradas = d.gerado ? textoResultado(d.gerado) : "";
      onSalvo(d.cronograma, `Item ${item ? "salvo" : "criado"}.${geradas ? ` ${geradas}.` : ""}${d.osExecutor ?? ""}`);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo={item ? "Editar item do cronograma" : "Novo item do cronograma"} tamanho="lg">
      <div className="space-y-4" data-form-item>
        {erro && <p ref={aVista} role="alert" data-erro-item className="text-sm text-atrasado-texto bg-atrasado-claro border border-atrasado/20 rounded-lg px-3 py-2">{erro}</p>}
        <FormGrid>
          <FormField label="Aplica-se a" required>
            <Select aria-label="Aplica-se a" value={f.escopo} onChange={(e) => set("escopo", e.target.value as EscopoItem)}>
              <option value="TODOS">Todos os equipamentos do plano</option>
              <option value="TIPO">Um tipo de equipamento</option>
              <option value="EQUIPAMENTO">Um equipamento</option>
            </Select>
          </FormField>
          {f.escopo === "TIPO" && (
            <FormField label="Tipo de equipamento" required>
              <Select aria-label="Tipo de equipamento" value={f.tipoEquipamentoId} onChange={(e) => set("tipoEquipamentoId", e.target.value)} placeholder="Selecione o tipo">
                {tiposEquip.map((t) => <option key={t.id} value={t.id}>{t.nome} ({t.equipamentos})</option>)}
              </Select>
            </FormField>
          )}
          {f.escopo === "EQUIPAMENTO" && (
            <FormField label="Equipamento" required>
              <Select aria-label="Equipamento" value={f.equipamentoId} onChange={(e) => set("equipamentoId", e.target.value)} placeholder="Selecione o equipamento">
                {dados.opcoes.equipamentos.map((e) => <option key={e.id} value={e.id}>{e.rotulo}{e.local ? ` — ${e.local}` : ""}</option>)}
              </Select>
            </FormField>
          )}
        </FormGrid>
        <FormGrid>
          <FormField label="Tipo de OS" required dica={AJUDA_TIPO_OS}>
            <Select aria-label="Tipo de OS" value={f.tipoOsId} onChange={(e) => set("tipoOsId", e.target.value)} placeholder="Selecione o tipo de OS">
              {tiposOs.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </Select>
          </FormField>
          <FormField label="Data de início" required hint={naSugestao ? `Sugestão: ${Number(f.intervaloMeses) === 1 ? "1 mês" : `${f.intervaloMeses} meses`} após a entrega da ${dados.entrega!.obra}.` : undefined}>
            <InputData aria-label="Data de início" value={f.dataInicio} onChange={(iso) => { setDataMexida(true); set("dataInicio", iso); }} />
          </FormField>
        </FormGrid>
        <FormGrid cols={3}>
          <FormField label="Frequência" required>
            <SeletorFrequencia meses={f.intervaloMeses} onChange={mudarIntervalo} />
          </FormField>
          <FormField label="A cada (meses)" required>
            <Input aria-label="A cada quantos meses" type="number" inputMode="numeric" min={1} max={INTERVALO_MESES_MAX} step={1} value={f.intervaloMeses} onChange={(e) => mudarIntervalo(e.target.value)} />
          </FormField>
          <FormField label="Dia de execução" required hint="De 1 a 28">
            <Input aria-label="Dia de execução" type="number" inputMode="numeric" min={1} max={DIA_EXECUCAO_MAX} step={1} value={f.diaExecucao} onChange={(e) => { setDataMexida(true); set("diaExecucao", e.target.value); }} placeholder="Ex: 25" />
          </FormField>
        </FormGrid>
        <FormGrid>
          <FormField label="Se cair em dia não útil" required dica="Dia não útil: sábado, domingo, feriado nacional e os de Configurações › Feriados. A data nunca passa do fim da vigência: a postergada que passaria é adiantada.">
            <Select aria-label="Se cair em dia não útil" value={f.fimSemana} onChange={(e) => set("fimSemana", e.target.value as FimSemana)}>
              {FINS_DE_SEMANA.map((v) => <option key={v} value={v}>{LABELS_TRATAMENTO_FIM_SEMANA[v]}</option>)}
            </Select>
          </FormField>
          <FormField label="Quem executa" name="executor" hint="As OS deste item são criadas com ele."
            dica="Só aparecem os técnicos com competência neste tipo de OS e as equipes com alguém que a tenha.">
            <CampoExecutor rotulo="Quem executa" valor={f.executor} onChange={(v) => set("executor", v)} opcoes={opcoesExecutor} atual={executorAtual}
              vazio={dados.executorPlano ? `O do plano (${dados.executorPlano})` : doContrato ? textoDoContrato(doContrato) : "O do plano (ninguém: atribuir na OS)"} />
            <CaixaOsFuturas id="executor-item" n={nFuturasExecutor} marcado={levarExecutor} onChange={setLevarExecutor} texto={textoLevarExecutor}
              detalhe="Só as que estão com o executor anterior ou sem ninguém." />
          </FormField>
        </FormGrid>
        <p data-proximas className="text-xs text-ink-muted">
          {proximas.length
            ? <>Próximas execuções: <strong className="text-ink">{proximas.slice(0, 4).map((d) => dataBR(d)).join(", ")}</strong>{proximas.length > 4 ? ` e mais ${proximas.length - 4}` : ""}. Vão até a expiração do plano ({dataBR(dataExpiracao)}).</>
            : "Sem execução na validade do plano. Confira o mês e o intervalo."}
        </p>
        {outrosItens > 0 && (
          <p data-aviso-substituicao className="text-xs text-ink-muted">No mês de um item de maior intervalo, este não gera OS.</p>
        )}
        <div className="flex justify-end gap-2 pt-2 border-t border-surface-border">
          <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button type="button" loading={salvando} onClick={salvar} data-salvar-item>Salvar</Button>
        </div>
      </div>
    </Modal>
  );
}

function ModalReagendar({ previa, url, podeCancelarOs, onFechar, onFeito }: {
  previa: ResumoPlano; url: string; podeCancelarOs: boolean;
  onFechar: () => void; onFeito: (c: CronogramaTela, texto: string, tipo: "sucesso" | "info") => void;
}) {
  const [erro, setErro] = useState("");
  const [rodando, setRodando] = useState(false);
  const linhas = linhasDaPrevia(previa);

  async function reagendar() {
    setErro(""); setRodando(true);
    try {
      const res = await fetch(`${url}/reagendar`, { method: "POST" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(d.erro ?? "Não foi possível reagendar. Tente de novo."); return; }
      const texto = textoResultado(d.resultado);
      const n = Number(d.resultado.aCancelar) || 0;
      const resta = n ? ` ${plural(n, "OS ficou", "OS ficaram")} sem equipamento, à espera de quem pode cancelar OS.` : "";
      onFeito(d.cronograma, (texto ? `Agenda atualizada: ${texto}.` : "A agenda já estava igual ao cronograma.") + resta, texto ? "sucesso" : "info");
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setRodando(false); }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Reagendar atividades" tamanho="sm">
      <div className="space-y-4" data-modal-reagendar>
        <p className="text-sm text-ink">A agenda fica igual ao cronograma. OS que já começou não muda.</p>
        {erro && <p ref={aVista} role="alert" className="text-sm text-atrasado-texto bg-atrasado-claro border border-atrasado/20 rounded-lg px-3 py-2">{erro}</p>}
        {linhas.length ? (
          <ul data-previa className="text-sm text-ink bg-surface-alt rounded-lg px-3 py-2 space-y-1 list-disc list-inside">
            {linhas.map((l) => <li key={l}>{l}</li>)}
          </ul>
        ) : <p data-previa-vazia className="text-sm text-ink-muted bg-surface-alt rounded-lg px-3 py-2">A agenda já está igual ao cronograma.</p>}
        {previa.mantidas > 0 && <p data-mantidas className="text-xs text-ink-muted">{plural(previa.mantidas, "OS em outro dia (à mão ou pela jornada) fica como está", "OS em outro dia (à mão ou pela jornada) ficam como estão")}.</p>}
        {previa.cancelar > 0 && !podeCancelarOs && (
          <p data-sem-cancelar className="text-xs text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2">Sem permissão para cancelar OS: essas ficam como estão. Fale com o administrador.</p>
        )}
        <div className="flex justify-end gap-2 pt-2 border-t border-surface-border">
          <Button type="button" variant="secondary" onClick={onFechar}>{linhas.length ? "Voltar" : "Fechar"}</Button>
          {linhas.length > 0 && <Button type="button" loading={rodando} onClick={reagendar} data-confirmar-reagendar><RefreshCw className="w-4 h-4" /> Reagendar</Button>}
        </div>
      </div>
    </Modal>
  );
}
