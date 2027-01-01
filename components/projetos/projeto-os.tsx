"use client";

import { nomeComSituacao, paraEscolher } from "@/lib/cadastros/manter";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, ChevronDown, Ban, Gauge, Link2, Unlink, CalendarPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { StatusPill, TOM_ESTAGIO_OS } from "@/components/ui/status-pill";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { confirmar, toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { numeroDigitado } from "@/lib/forms/erros";
import { cn, LABELS_STATUS_OS } from "@/lib/utils";
import { BuscaSelect } from "@/components/ui/busca-select";
import { dataBR, FREQUENCIAS, LABEL_FREQUENCIA, LIMITE_OS_DA_OBRA, type Frequencia } from "@/lib/projetos/regras";
import type { PreviaEtapa } from "@/lib/projetos/geracao";
import type { OpcoesProjeto, ProjetoTela } from "@/lib/projetos/servidor";
import type { OsCandidata, OsDaObraTela } from "@/lib/projetos/os-server";
import { PrimeiraVez, SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";
import { TestePressao } from "@/components/projetos/teste-pressao";

const numTexto = (v: number | null) => (v === null ? "" : String(v).replace(".", ","));
/** "1 OS movida", "3 OS movidas" (PRJ-11: sem "(s)") */
const contarOs = (n: number, um: string, varios: string) => `${n} OS ${n === 1 ? um : varios}`;

/** A aba "Ordens de serviço" da obra: as OS geradas pelas etapas e as ligadas à mão, e as ações em lote */
export function ProjetoOs({ projeto, os, opcoes, podeEditar }: { projeto: ProjetoTela; os: OsDaObraTela[]; opcoes: OpcoesProjeto; podeEditar: boolean }) {
  const { pode } = usePermissoes();
  const podeGerar = podeEditar && pode("ordens", "criar");
  const podeReagendar = podeEditar && pode("ordens", "editar");
  const podeCancelar = podeEditar && pode("ordens", "excluir");
  const podeLigar = podeEditar && pode("ordens", "editar");
  const [etapa, setEtapa] = useState("");
  const [canceladas, setCanceladas] = useState(false);
  const [dialogo, setDialogo] = useState<null | "gerar" | "reagendar" | "cancelar" | "ligar">(null);
  const lista = useMemo(() => os.filter((o) => (canceladas || o.status !== "CANCELADA") && (!etapa || o.etapaId === etapa)), [os, etapa, canceladas]);

  return (
    <div className="space-y-3" data-aba-os>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="min-w-0 flex items-center gap-2 flex-wrap">
          <Select value={etapa} onChange={(e) => setEtapa(e.target.value)} aria-label="Filtrar por etapa" className="w-auto min-w-[180px] max-w-full sm:max-w-sm" data-filtro-etapa>
            <option value="">Todas as etapas</option>
            {projeto.etapas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
          </Select>
          <label className="inline-flex items-center gap-2 text-sm text-ink min-h-[40px]">
            <input type="checkbox" checked={canceladas} onChange={(e) => setCanceladas(e.target.checked)} className="w-4 h-4 rounded border-surface-border" data-mostrar-canceladas />
            Mostrar canceladas
          </label>
        </div>
        {(podeGerar || podeReagendar || podeCancelar || podeLigar) && (
          <div className="flex items-center gap-2 w-full sm:w-auto">
            {podeGerar && <Button onClick={() => setDialogo("gerar")} className="flex-1 sm:flex-none" data-gerar-os><CalendarPlus className="w-4 h-4" aria-hidden /> Gerar OS</Button>}
            {(podeReagendar || podeCancelar || podeLigar) && (
              <MenuAcoes rotulo="Mais opções das OS" largura="min-w-60" dadosGatilho={{ "data-menu-os": "" }}
                classeGatilho="inline-flex items-center gap-1.5 text-sm border border-surface-border rounded-lg px-3 py-2 bg-white text-ink hover:bg-surface-alt font-medium"
                gatilho={<>Mais <ChevronDown className="w-4 h-4" aria-hidden /></>}>
                {(fechar) => (
                  <>
                    {podeReagendar && <ItemMenu id="reagendar" icone={CalendarClock} onClick={() => { fechar(); setDialogo("reagendar"); }}>Reagendar pelas etapas</ItemMenu>}
                    {podeCancelar && <ItemMenu id="cancelar-futuras" icone={Ban} perigo onClick={() => { fechar(); setDialogo("cancelar"); }}>Cancelar OS futuras</ItemMenu>}
                    {podeLigar && <ItemMenu id="ligar-os" icone={Link2} onClick={() => { fechar(); setDialogo("ligar"); }}>Adicionar OS existente</ItemMenu>}
                  </>
                )}
              </MenuAcoes>
            )}
          </div>
        )}
      </div>

      {!lista.length ? (
        <div className="card">
          {os.length ? <SemResultado frase="Nenhuma OS com este filtro." onLimpar={() => { setEtapa(""); setCanceladas(true); }} data-os-vazio /> : <PrimeiraVez frase="Nenhuma OS gerada." texto={podeGerar ? "Gere as OS a partir das etapas." : undefined} data-os-vazio />}
        </div>
      ) : (
        <ul className="card divide-y divide-surface-border" data-lista-os-obra>
          {lista.map((o) => <LinhaOs key={o.vinculoId} o={o} projetoId={projeto.id} podeEditar={podeEditar} podeLigar={podeLigar} />)}
        </ul>
      )}
      {os.length >= LIMITE_OS_DA_OBRA && (
        <p className="text-xs text-ink-muted" data-os-limite>{`Mostrando as ${LIMITE_OS_DA_OBRA} OS mais recentes da obra. As demais estão em Ordens de serviço.`}</p>
      )}

      {dialogo === "gerar" && <GerarOs projeto={projeto} opcoes={opcoes} onFechar={() => setDialogo(null)} />}
      {dialogo === "reagendar" && <Reagendar projetoId={projeto.id} onFechar={() => setDialogo(null)} />}
      {dialogo === "cancelar" && <CancelarFuturas projeto={projeto} onFechar={() => setDialogo(null)} />}
      {dialogo === "ligar" && <LigarOs projeto={projeto} onFechar={() => setDialogo(null)} />}
    </div>
  );
}

function LinhaOs({ o, projetoId, podeEditar, podeLigar }: { o: OsDaObraTela; projetoId: string; podeEditar: boolean; podeLigar: boolean }) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const [qtd, setQtd] = useState(numTexto(o.quantidadeExecutada));
  const [salvando, setSalvando] = useState(false);
  const [testando, setTestando] = useState(false);
  const podeTestar = podeLigar && !["CONCLUIDA", "CANCELADA"].includes(o.status);
  const podeQtd = (podeEditar || pode("ordens", "editar")) && o.quantidadePrevista !== null && o.status !== "CANCELADA";

  async function salvarQtd() {
    const n = qtd.trim() ? numeroDigitado(qtd) : null;
    if (qtd.trim() && (n === null || n < 0)) { toast("Quantidade inválida. Confira o campo.", "erro"); return; }
    if (n === o.quantidadeExecutada) return;
    setSalvando(true);
    try {
      const res = await fetch(`/api/projetos/os/${o.osId}/quantidade`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ quantidadeExecutada: n }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) { toast(d?.erro ?? "Não foi possível salvar a quantidade. Tente de novo.", "erro"); return; }
      toast("Quantidade salva."); router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setSalvando(false); }
  }

  async function desligar() {
    const sim = await confirmar({ titulo: `Remover a ${o.numero} da obra?`, mensagem: "A OS continua como está, só deixa de contar na obra.", confirmarTexto: "Remover" });
    if (!sim) return;
    const res = await fetch(`/api/projetos/${projetoId}/os/${o.vinculoId}`, { method: "DELETE" }).catch(() => null);
    const d = await res?.json().catch(() => null);
    if (!res?.ok) { toast(d?.erro ?? "Não foi possível remover a OS. Tente de novo.", "erro"); return; }
    toast("OS removida da obra."); router.refresh();
  }

  return (
    <li className={cn("p-3 sm:p-4 grid grid-cols-[1fr_auto] sm:grid-cols-[120px_1fr_150px_auto] lg:grid-cols-[160px_1.5fr_1fr_auto] gap-x-3 gap-y-1 items-center", o.status === "CANCELADA" && "opacity-60")} data-os-obra={o.numero}>
      <div className="min-w-0">
        <Link href={`/ordens/${o.osId}`} className="text-sm font-semibold text-acento hover:underline tabular-nums">{o.numero}</Link>
        <p className="text-xs text-ink-muted tabular-nums">{dataBR(o.dia)}</p>
      </div>
      <div className="min-w-0 col-span-2 sm:col-span-1 row-start-2 sm:row-start-auto">
        <p className="text-sm text-ink break-words">{o.etapa ?? "Sem etapa"}{o.origem === "VINCULADA" && <span className="ml-1.5 text-[11px] font-semibold bg-surface-alt text-ink-muted px-1.5 py-0.5 rounded-full" data-ligada>Avulsa</span>}</p>
        <p className="text-xs text-ink-muted">{o.executor ?? "Sem técnico"}{o.teste > 0 && <span data-os-teste>{` · Teste de pressão e vácuo: ${o.teste} ${o.teste === 1 ? "equipamento" : "equipamentos"}`}</span>}</p>
      </div>
      <div className="flex items-center gap-1.5 flex-wrap justify-end sm:justify-start row-start-1 col-start-2 sm:row-start-auto sm:col-start-auto">
        <StatusPill tom={TOM_ESTAGIO_OS[o.status] ?? "previsto"} tamanho="sm">{LABELS_STATUS_OS[o.status] ?? o.status}</StatusPill>
        {o.atrasada && <StatusPill tom="atrasado" tamanho="sm" data-os-atrasada>Atrasada</StatusPill>}
      </div>
      <div className="col-span-2 sm:col-span-1 flex items-center gap-2 justify-start sm:justify-end">
        {o.quantidadePrevista !== null && (
          podeQtd ? (
            <label className="flex items-center gap-1.5 text-xs text-ink-muted">
              <span>Executado</span>
              <Input inputMode="decimal" value={qtd} onChange={(e) => setQtd(e.target.value.replace(/[^\d.,]/g, ""))} onBlur={salvarQtd} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                disabled={salvando} aria-label={`Quantidade executada na ${o.numero}`} className="w-20 h-9 text-right" placeholder="0" data-qtd-executada />
              <span>{o.unidadeQuantidade ?? ""}</span>
            </label>
          ) : <span className="text-xs text-ink-muted" data-qtd-executada-texto>{numTexto(o.quantidadeExecutada) || "0"} {o.unidadeQuantidade ?? ""}</span>
        )}
        {podeTestar && (
          <button type="button" onClick={() => setTestando(true)} aria-label={`Teste de pressão e vácuo na ${o.numero}`} title="Teste de pressão e vácuo" className="p-2 sm:p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-surface-alt" data-teste-pressao><Gauge className="w-4 h-4" aria-hidden /></button>
        )}
        {testando && <TestePressao projetoId={projetoId} vinculoId={o.vinculoId} numero={o.numero} onFechar={() => setTestando(false)} />}
        {podeLigar && o.origem === "VINCULADA" && (
          <button type="button" onClick={desligar} aria-label={`Remover a ${o.numero} da obra`} title="Remover da obra" className="p-2 sm:p-1.5 rounded-md text-ink-muted hover:text-atrasado hover:bg-surface-alt" data-desligar-os><Unlink className="w-4 h-4" aria-hidden /></button>
        )}
      </div>
    </li>
  );
}

/* ───────── Gerar OS ───────── */

interface LinhaGerar { id: string; incluir: boolean; frequenciaOs: Frequencia; tipoOsId: string; executor: string }

function GerarOs({ projeto, opcoes, onFechar }: { projeto: ProjetoTela; opcoes: OpcoesProjeto; onFechar: () => void }) {
  const router = useRouter();
  const [linhas, setLinhas] = useState<LinhaGerar[]>(() => projeto.etapas.map((e) => ({
    id: e.id, incluir: !!(e.dataInicio && e.dataFim), frequenciaOs: e.frequenciaOs, tipoOsId: e.tipoOsId ?? "",
    executor: e.tecnicoId ? `t:${e.tecnicoId}` : e.equipeId ? `e:${e.equipeId}` : "",
  })));
  const [sabado, setSabado] = useState(projeto.incluiSabado);
  const [domingo, setDomingo] = useState(projeto.incluiDomingo);
  const [previa, setPrevia] = useState<{ previa: PreviaEtapa[]; total: number; feriados?: string[] } | null>(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const mudar = (id: string, p: Partial<LinhaGerar>) => { setLinhas((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x))); setPrevia(null); };
  const escolhidas = linhas.filter((l) => l.incluir);

  async function chamar(confirmarGerar: boolean) {
    setErro(""); setOcupado(true);
    try {
      const corpo = {
        etapas: escolhidas.map((l) => ({ id: l.id, frequenciaOs: l.frequenciaOs, tipoOsId: l.tipoOsId || null, tecnicoId: l.executor.startsWith("t:") ? l.executor.slice(2) : null, equipeId: l.executor.startsWith("e:") ? l.executor.slice(2) : null })),
        incluiSabado: sabado, incluiDomingo: domingo, confirmar: confirmarGerar,
      };
      const res = await fetch(`/api/projetos/${projeto.id}/os/gerar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const d = await res.json().catch(() => null);
      if (!res.ok) { setErro(d?.erro ?? "Não foi possível gerar as OS. Tente de novo."); return; }
      if (!confirmarGerar) { setPrevia({ previa: d.previa, total: d.total, feriados: d.feriados }); return; }
      toast(d.criadas.length ? `${d.criadas.length} ${d.criadas.length === 1 ? "OS gerada" : "OS geradas"}.` : "Nenhuma OS nova: as etapas já estão na agenda.");
      onFechar(); router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setOcupado(false); }
  }

  const etapaDe = (id: string) => projeto.etapas.find((e) => e.id === id)!;
  return (
    <Modal aberto onFechar={onFechar} titulo="Gerar OS das etapas" tamanho="lg">
      <div className="space-y-4" data-gerar-os-dialogo>
        <fieldset className="flex items-center gap-4 flex-wrap" data-dias-trabalho>
          <legend className="text-sm font-medium text-ink mb-1">Dias de trabalho</legend>
          <span className="text-sm text-ink-muted">Segunda a sexta</span>
          <label className="inline-flex items-center gap-2 text-sm text-ink min-h-[40px]"><input type="checkbox" checked={sabado} onChange={(e) => { setSabado(e.target.checked); setPrevia(null); }} className="w-4 h-4 rounded border-surface-border" data-gerar-sabado /> Sábado</label>
          <label className="inline-flex items-center gap-2 text-sm text-ink min-h-[40px]"><input type="checkbox" checked={domingo} onChange={(e) => { setDomingo(e.target.checked); setPrevia(null); }} className="w-4 h-4 rounded border-surface-border" data-gerar-domingo /> Domingo</label>
        </fieldset>
        {!!previa?.feriados?.length && (
          <p className="text-xs text-ink-muted" data-previa-feriados>{previa.feriados.length === 1 ? "Feriado sem OS" : "Feriados sem OS"}: {previa.feriados.map((d) => dataBR(d)).join(", ")}</p>
        )}
        {!linhas.length ? <PrimeiraVez compacto frase="Nenhuma etapa nesta obra." data-sem-etapas /> : (
          <ul className="space-y-2 max-h-[50vh] overflow-y-auto pr-1">
            {linhas.map((l) => {
              const e = etapaDe(l.id);
              const equipes = paraEscolher(opcoes.equipes, e.equipeId);
              const tecnicos = paraEscolher(opcoes.tecnicos, e.tecnicoId);
              const p = previa?.previa.find((x) => x.etapaId === l.id);
              return (
                <li key={l.id} className={cn("rounded-lg border p-3 space-y-2", l.incluir ? "border-surface-border" : "border-surface-border opacity-60")} data-gerar-etapa={l.id}>
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input type="checkbox" checked={l.incluir} onChange={(ev) => mudar(l.id, { incluir: ev.target.checked })} className="mt-1 w-4 h-4 rounded border-surface-border" data-incluir-etapa />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-ink break-words">{e.nome}</span>
                      <span className="block text-xs text-ink-muted">{e.dataInicio && e.dataFim ? `${dataBR(e.dataInicio)} a ${dataBR(e.dataFim)}` : "Sem período: defina na etapa"}</span>
                    </span>
                  </label>
                  {l.incluir && (
                    <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2" data-gerar-colunas>
                      <Select value={l.frequenciaOs} onChange={(ev) => mudar(l.id, { frequenciaOs: ev.target.value as Frequencia })} aria-label={`Frequência das OS de ${e.nome}`} data-gerar-frequencia>
                        {FREQUENCIAS.map((f) => <option key={f} value={f}>{LABEL_FREQUENCIA[f]}</option>)}
                      </Select>
                      <Select value={l.tipoOsId} onChange={(ev) => mudar(l.id, { tipoOsId: ev.target.value })} aria-label={`Tipo de OS de ${e.nome}`} data-gerar-tipo>
                        <option value="">Tipo de OS</option>
                        {paraEscolher(opcoes.tiposOs, e.tipoOsId).map((t) => <option key={t.id} value={t.id}>{nomeComSituacao(t)}</option>)}
                      </Select>
                      <Select value={l.executor} onChange={(ev) => mudar(l.id, { executor: ev.target.value })} aria-label={`Quem executa ${e.nome}`} data-gerar-executor>
                        <option value="">Sem técnico</option>
                        {equipes.length > 0 && <optgroup label="Equipes">{equipes.map((x) => <option key={x.id} value={`e:${x.id}`}>{nomeComSituacao(x, true)}</option>)}</optgroup>}
                        {tecnicos.length > 0 && <optgroup label="Técnicos">{tecnicos.map((x) => <option key={x.id} value={`t:${x.id}`}>{nomeComSituacao(x)}</option>)}</optgroup>}
                      </Select>
                    </div>
                  )}
                  {p && (
                    <p className={cn("text-xs", p.problema ? "text-atencao-texto" : "text-ink-muted")} data-previa-etapa>
                      {p.problema ?? (p.novas ? `${p.novas} ${p.novas === 1 ? "OS nova" : "OS novas"}: ${dataBR(p.primeira)}${p.ultima !== p.primeira ? ` a ${dataBR(p.ultima)}` : ""}` : "Nenhuma OS nova")}
                      {p.jaGeradas > 0 && ` · ${p.jaGeradas} já ${p.jaGeradas === 1 ? "gerada" : "geradas"}`}
                    </p>
                  )}
                  {p?.semTecnico && <p className="text-xs text-atencao-texto" role="status" data-previa-sem-tecnico>As OS nascem sem técnico: {p.semTecnico}.</p>}
                </li>
              );
            })}
          </ul>
        )}
        {erro && <p className="text-sm text-atrasado-texto" role="alert" data-erro-gerar>{erro}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          {!previa
            ? <Button onClick={() => chamar(false)} loading={ocupado} disabled={!escolhidas.length} data-ver-previa>Ver prévia</Button>
            : <Button onClick={() => chamar(true)} loading={ocupado} disabled={!previa.total} data-confirmar-gerar>{previa.total ? `Gerar ${previa.total} OS` : "Nada a gerar"}</Button>}
        </div>
      </div>
    </Modal>
  );
}

/* ───────── Reagendar ───────── */

function Reagendar({ projetoId, onFechar }: { projetoId: string; onFechar: () => void }) {
  const router = useRouter();
  const [plano, setPlano] = useState<{ mover: { numero: string; de: string; para: string }[]; criar: number; cancelar: { numero: string; dia: string }[]; mantidas: string[] } | null>(null);
  const [motivo, setMotivo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const erros = useErrosDoFormulario();
  const url = `/api/projetos/${projetoId}/os/reagendar`;
  useEffect(() => {
    fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmar: false }) })
      .then((r) => r.json()).then((d) => (d?.erro ? erros.definirGeral(d.erro) : setPlano(d))).catch(() => erros.definirGeral("Sem conexão. Tente de novo."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);
  const nada = plano && !plano.mover.length && !plano.criar && !plano.cancelar.length;

  async function aplicar() {
    if (plano?.cancelar.length && !erros.validar(motivo.trim().length >= 3 ? {} : { motivo: "Informe o motivo (mín. 3 caracteres)." })) return;
    setOcupado(true);
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmar: true, motivo: motivo.trim() || undefined }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) { erros.erroDaApi(d ?? {}, "Não foi possível reagendar. Tente de novo."); return; }
      const f = d.feito;
      toast(`Agenda atualizada: ${contarOs(f.movidas, "movida", "movidas")}, ${contarOs(f.criadas, "criada", "criadas")}, ${contarOs(f.canceladas.length, "cancelada", "canceladas")}.${f.travadas.length ? ` Ficaram: ${f.travadas.map((t: { numero: string }) => t.numero).join(", ")}.` : ""}`);
      onFechar(); router.refresh();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setOcupado(false); }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Reagendar pelas etapas" tamanho="md">
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-4" data-reagendar>
          {erros.temErros && <ResumoDeErros />}
          {!plano ? <p className="text-sm text-ink-muted">Calculando…</p> : nada ? <p className="text-sm text-ink" data-reagendar-nada>A agenda já está igual às etapas.</p> : (
            <div className="space-y-3 text-sm">
              {plano.mover.length > 0 && <div data-reagendar-mover><p className="font-semibold text-ink">{plano.mover.length} mudam de data</p><ul className="text-ink-muted">{plano.mover.slice(0, 30).map((m) => <li key={m.numero} className="tabular-nums">{m.numero}: {dataBR(m.de)} → {dataBR(m.para)}</li>)}{plano.mover.length > 30 && <li>e mais {plano.mover.length - 30}.</li>}</ul></div>}
              {plano.criar > 0 && <p className="font-semibold text-ink" data-reagendar-criar>{plano.criar} OS novas</p>}
              {plano.cancelar.length > 0 && <div data-reagendar-cancelar><p className="font-semibold text-atrasado-texto">{plano.cancelar.length} canceladas</p><ul className="text-ink-muted">{plano.cancelar.slice(0, 30).map((c) => <li key={c.numero} className="tabular-nums">{c.numero} · {dataBR(c.dia)}</li>)}{plano.cancelar.length > 30 && <li>e mais {plano.cancelar.length - 30}.</li>}</ul></div>}
              {plano.mantidas.length > 0 && <p className="text-xs text-ink-muted" data-reagendar-mantidas>Ficam como estão (data mudada à mão): {plano.mantidas.join(", ")}</p>}
            </div>
          )}
          {!!plano?.cancelar.length && (
            <FormField label="Motivo do cancelamento" required name="motivo">
              <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={300} data-motivo-reagendar />
            </FormField>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onFechar}>{nada ? "Fechar" : "Voltar"}</Button>
            {plano && !nada && <Button onClick={aplicar} loading={ocupado} data-confirmar-reagendar>Reagendar</Button>}
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}

/* ───────── Cancelar futuras ───────── */

export function CancelarFuturas({ projeto, onFechar, motivoSugerido }: { projeto: Pick<ProjetoTela, "id" | "etapas">; onFechar: () => void; motivoSugerido?: string }) {
  const router = useRouter();
  const [etapaId, setEtapaId] = useState("");
  const [falhou, setFalhou] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [impacto, setImpacto] = useState<{ numero: string; dia: string; etapa: string | null }[] | null>(null);
  const [motivo, setMotivo] = useState(motivoSugerido ?? "");
  const [ocupado, setOcupado] = useState(false);
  const erros = useErrosDoFormulario();
  const url = `/api/projetos/${projeto.id}/os/cancelar`;
  useEffect(() => {
    setImpacto(null); setFalhou(null);
    fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ etapaId: etapaId || null, confirmar: false }) })
      .then(async (r) => { const d = await r.json().catch(() => null); if (r.ok && d) setImpacto(d.impacto); else setFalhou(d?.erro ?? "Não foi possível carregar. Tente de novo."); }).catch(() => setFalhou("Sem conexão. Tente de novo."));
  }, [url, etapaId, tentativa]);

  async function cancelar() {
    if (!erros.validar(motivo.trim().length >= 3 ? {} : { motivo: "Informe o motivo (mín. 3 caracteres)." })) return;
    setOcupado(true);
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ etapaId: etapaId || null, motivo: motivo.trim(), confirmar: true }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) { erros.erroDaApi(d ?? {}, "Não foi possível cancelar. Tente de novo."); return; }
      const f = d.feito;
      toast(`${contarOs(f.canceladas.length, "cancelada", "canceladas")}.${f.travadas.length ? ` Ficaram: ${f.travadas.map((t: { numero: string; motivo: string }) => `${t.numero} (${t.motivo})`).join(", ")}.` : ""}`);
      onFechar(); router.refresh();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setOcupado(false); }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Cancelar OS futuras" tamanho="md">
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-4" data-cancelar-futuras>
          {erros.temErros && <ResumoDeErros />}
          <FormField label="Etapa" name="etapaId">
            <Select value={etapaId} onChange={(e) => setEtapaId(e.target.value)} aria-label="Etapa" data-cancelar-etapa>
              <option value="">Todas as etapas</option>
              {projeto.etapas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
            </Select>
          </FormField>
          {falhou && !impacto ? <ErroAoCarregar compacto oque="as OS futuras" motivo={falhou} onTentar={() => setTentativa((n) => n + 1)} /> : !impacto ? <p className="text-sm text-ink-muted">Calculando…</p> : !impacto.length ? <PrimeiraVez compacto frase="Nenhuma OS futura que ainda não começou." data-cancelar-nada /> : (
            <div className="text-sm" data-cancelar-impacto>
              <p className="font-semibold text-ink">{impacto.length} {impacto.length === 1 ? "OS sai" : "OS saem"} da agenda</p>
              <ul className="text-ink-muted max-h-48 overflow-y-auto">{impacto.map((x) => <li key={x.numero} className="tabular-nums">{x.numero} · {dataBR(x.dia)}{x.etapa ? ` · ${x.etapa}` : ""}</li>)}</ul>
            </div>
          )}
          {!!impacto?.length && (
            <FormField label="Motivo" required name="motivo">
              <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={300} data-motivo-cancelar />
            </FormField>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onFechar}>Voltar</Button>
            {!!impacto?.length && <Button variant="danger" onClick={cancelar} loading={ocupado} data-confirmar-cancelar>Cancelar {impacto.length} OS</Button>}
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}

/* ───────── Adicionar OS existente ───────── */

/** PRJ-08: a OS é escolhida entre as do cliente da obra que estão fora de obra (busca por número, situação ou local) */
function LigarOs({ projeto, onFechar }: { projeto: ProjetoTela; onFechar: () => void }) {
  const router = useRouter();
  const [candidatas, setCandidatas] = useState<OsCandidata[] | null>(null);
  const [falhou, setFalhou] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [osId, setOsId] = useState("");
  const [etapaId, setEtapaId] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const erros = useErrosDoFormulario();
  useEffect(() => {
    fetch(`/api/projetos/${projeto.id}/os/candidatas`)
      .then(async (r) => { const d = await r.json().catch(() => null); if (r.ok && d) setCandidatas(d.os); else setFalhou(d?.erro ?? "Não foi possível carregar. Tente de novo."); }).catch(() => setFalhou("Sem conexão. Tente de novo."));
  }, [projeto.id, tentativa]);
  const opcoesOs = (candidatas ?? []).map((c) => ({
    value: c.id, label: [c.numero, LABELS_STATUS_OS[c.status] ?? c.status, `aberta em ${dataBR(c.aberta)}`, c.local].filter(Boolean).join(" · "),
    atributos: { "data-os-candidata": c.numero },
  }));

  async function ligar() {
    const numero = candidatas?.find((c) => c.id === osId)?.numero;
    if (!erros.validar(numero ? {} : { numero: "Escolha a OS." })) return;
    setOcupado(true);
    try {
      const res = await fetch(`/api/projetos/${projeto.id}/os`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ numero, etapaId: etapaId || null }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) { erros.erroDaApi(d ?? {}, "Não foi possível adicionar a OS. Tente de novo."); return; }
      toast(`${d.numero} adicionada à obra.`); onFechar(); router.refresh();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setOcupado(false); }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Adicionar OS existente" tamanho="sm">
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-4" data-ligar-os>
          {erros.temErros && <ResumoDeErros />}
          <FormField label="OS do cliente" required name="numero">
            {falhou && !candidatas ? <ErroAoCarregar compacto oque="as OS do cliente" motivo={falhou} onTentar={() => { setFalhou(null); setTentativa((n) => n + 1); }} />
              : !candidatas ? <p className="text-sm text-ink-muted">Carregando…</p>
              : !candidatas.length ? <PrimeiraVez compacto frase="Nenhuma OS deste cliente fora de obra." data-sem-candidatas />
              : <BuscaSelect value={osId} onChange={(v) => { setOsId(v); erros.limpar("numero"); }} options={opcoesOs} placeholder="Escolha a OS" rotulo="OS do cliente" atributos={{ "data-campo-os": true }} />}
          </FormField>
          <FormField label="Etapa" name="etapaId">
            <Select value={etapaId} onChange={(e) => setEtapaId(e.target.value)} aria-label="Etapa" data-campo-etapa-os>
              <option value="">Sem etapa</option>
              {projeto.etapas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
            </Select>
          </FormField>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
            <Button onClick={ligar} loading={ocupado} disabled={!candidatas?.length} data-confirmar-ligar>Adicionar</Button>
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}
