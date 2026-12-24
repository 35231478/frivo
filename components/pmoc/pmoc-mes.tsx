"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { CalendarClock, CalendarPlus, MessageSquareText } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { ErroAoCarregar } from "@/components/ui/sem-dado";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { dataBR, hojeISO } from "@/lib/pmoc";
import {
  diasRemarcados, MOTIVOS_DO_MES, MSG_EXPLIQUE_OUTRO, type MesesDoPlano, type PedidoDoMes, type ResultadoDaVisita, type TipoDeVisita, type VisitaNaTela,
} from "@/lib/pmoc-mes";
import { tituloCompetencia } from "@/lib/pmoc-relatorio-mensal";
import { plural } from "@/lib/texto/plural";

const TOM: Record<TipoDeVisita, { tom: TomStatus; rotulo: string }> = {
  ATRASADA: { tom: "atrasado", rotulo: "Atrasada" }, POR_VIR: { tom: "acento", rotulo: "Agendada" },
  NAO_ATENDIDOS: { tom: "atencao", rotulo: "Não atendidos" }, CANCELADA: { tom: "previsto", rotulo: "Cancelada" },
};
/** Os últimos meses e, sempre, o que tem visita atrasada */
const MESES_A_VISTA = 3;
const diaDaSemana = (dia: string) => (dia ? new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: "UTC" }).format(new Date(`${dia}T00:00:00Z`)).replace(".", "") : "");
const equipamentos = (n: number) => plural(n, "equipamento", "equipamentos");
const CAIXA = "mt-0.5 w-4 h-4 shrink-0 accent-primary-500";

type Janela = { tipo: "remarcar" | "justificar"; mes: string } | { tipo: "nova-visita"; visita: VisitaNaTela };

/**
 * O mês que não foi feito, na aba Acompanhamento: as visitas que ficaram sem fazer, mês a mês, com Remarcar, Justificar e
 * Nova visita. Remarcar e Justificar servem também para o mês que ainda vem. As regras ficam em lib/pmoc-mes.
 */
export function VisitasSemFazer({ pmocId, onMudou }: { pmocId: string; onMudou?: () => void }) {
  const { pode } = usePermissoes();
  const [dados, setDados] = useState<MesesDoPlano | null>(null);
  const [erro, setErro] = useState("");
  const [janela, setJanela] = useState<Janela | null>(null);
  const [todos, setTodos] = useState(false);
  const url = `/api/pmocs/${pmocId}/mes`;
  const carregar = useCallback(async () => {
    try {
      const r = await fetch(url, { cache: "no-store" }), d = await r.json().catch(() => null);
      if (!r.ok || !Array.isArray(d?.visitas)) { setErro(d?.erro ?? "Não foi possível carregar as visitas. Tente de novo."); return; }
      setDados(d); setErro("");
    } catch { setErro("Sem conexão. Tente de novo."); }
  }, [url]);
  useEffect(() => { void carregar(); }, [carregar]);

  async function retirar(v: VisitaNaTela) {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "retirar", osId: v.osId }) }).catch(() => null);
    const d = await r?.json().catch(() => null);
    if (!r?.ok) { toast(d?.erro ?? "Sem conexão. Tente de novo.", "erro"); return; }
    toast("Justificativa retirada."); void carregar();
  }
  if (erro) return <ErroAoCarregar compacto oque="as visitas não feitas" motivo={erro} onTentar={() => { setErro(""); void carregar(); }} data-erro-mes />;
  if (!dados) return null;
  const daqui = dados.visitas.filter((v) => v.pmocId === pmocId), faltam = daqui.filter((v) => v.tipo !== "POR_VIR");
  if (!daqui.length) return null;
  const meses = [...new Set(faltam.map((v) => v.mes))].reverse(), aVista = todos ? meses : meses.filter((m, i) => i < MESES_A_VISTA || faltam.some((v) => v.mes === m && v.tipo === "ATRASADA"));
  const remarcaveis = daqui.filter((v) => v.remarcavel), justificaveis = daqui.filter((v) => !v.justificativa && (v.tipo !== "POR_VIR" || dados.podeCancelar));
  const numero = (v: VisitaNaTela) => (pode("ordens", "visualizar") ? <Link href={`/ordens/${v.osId}`} className="font-semibold text-acento hover:underline whitespace-nowrap">{v.numero}</Link> : <span className="font-semibold text-ink whitespace-nowrap">{v.numero}</span>);
  return (
    <section className="rounded-xl border border-surface-border bg-white overflow-hidden" data-visitas-sem-fazer>
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-ink">Visitas não feitas {faltam.length > 0 && <span className="text-ink-muted font-normal">({faltam.length})</span>}</h2>
        {dados.podeEditar && (
          <div className="flex flex-wrap gap-2">
            {remarcaveis.length > 0 && <Button type="button" size="sm" variant="secondary" onClick={() => setJanela({ tipo: "remarcar", mes: remarcaveis[0].mes })} data-remarcar-mes><CalendarClock className="w-4 h-4" aria-hidden /> Remarcar mês</Button>}
            {justificaveis.length > 0 && <Button type="button" size="sm" variant="secondary" onClick={() => setJanela({ tipo: "justificar", mes: justificaveis[0].mes })} data-justificar-mes><MessageSquareText className="w-4 h-4" aria-hidden /> Justificar mês</Button>}
          </div>
        )}
      </div>
      {!faltam.length && <p className="px-4 pb-4 text-sm text-ink-muted" data-nada-sem-fazer>Nenhuma visita ficou sem fazer.</p>}
      {aVista.map((mes) => {
        const vs = faltam.filter((v) => v.mes === mes);
        return (
          <div key={mes} className="border-t border-surface-border" data-mes-sem-fazer={mes}>
            <div className="px-4 py-2 bg-surface-alt flex flex-wrap items-center gap-2">
              <h3 className="flex-1 text-sm font-semibold text-ink">{tituloCompetencia(mes)}</h3>
              {dados.podeEditar && vs.some((v) => v.remarcavel) && <Button type="button" size="sm" onClick={() => setJanela({ tipo: "remarcar", mes })} data-remarcar={mes}>Remarcar</Button>}
              {dados.podeEditar && vs.some((v) => !v.justificativa) && <Button type="button" size="sm" variant="secondary" onClick={() => setJanela({ tipo: "justificar", mes })} data-justificar={mes}>Justificar</Button>}
            </div>
            <ul className="divide-y divide-surface-linha">
              {vs.map((v) => (
                <li key={v.osId} className="px-4 py-2.5 text-sm sm:flex items-start gap-4" data-visita-sem-fazer={v.osId}>
                  <div className="flex items-center gap-2 sm:w-64 shrink-0">{numero(v)}<span className="text-ink-muted tabular-nums">{dataBR(v.dia)}</span><StatusPill tom={TOM[v.tipo].tom} tamanho="sm">{TOM[v.tipo].rotulo}</StatusPill></div>
                  <div className="flex-1 min-w-0 space-y-0.5 mt-1 sm:mt-0">
                    <p className="text-ink">{[v.servico, v.local].filter(Boolean).join(" · ")}</p>
                    {v.tipo === "NAO_ATENDIDOS" ? <NaoAtendidos v={v} /> : <p className="text-ink-muted">{equipamentos(v.equipamentos.length)}</p>}
                    {v.justificativa && (
                      <p className="text-ink" data-justificativa><span className="font-semibold">Justificada:</span> {[v.justificativa.motivo, v.justificativa.observacao].filter(Boolean).join(". ")}
                        {dados.podeEditar && <button type="button" onClick={() => void retirar(v)} className="ml-2 text-acento hover:underline" data-retirar-justificativa>Retirar</button>}</p>
                    )}
                  </div>
                  {dados.podeEditar && !v.remarcavel && v.tipo !== "ATRASADA" && <Button type="button" size="sm" variant="secondary" className="mt-2 sm:mt-0" onClick={() => setJanela({ tipo: "nova-visita", visita: v })} data-nova-visita><CalendarPlus className="w-4 h-4" aria-hidden /> Nova visita</Button>}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {meses.length > aVista.length && <button type="button" onClick={() => setTodos(true)} className="w-full min-h-10 px-4 py-2 border-t border-surface-border text-sm font-medium text-acento hover:bg-surface-alt" data-todos-os-meses>Mais {plural(meses.length - aVista.length, "mês", "meses")}</button>}
      {janela && <JanelaDoMes key={JSON.stringify([janela.tipo, "mes" in janela ? janela.mes : janela.visita.osId])} janela={janela} pmocId={pmocId} url={url} dados={dados} onFechar={() => setJanela(null)} onFeito={() => { void carregar(); onMudou?.(); }} />}
    </section>
  );
}

/** Quem ficou sem atender, junto pelo motivo que o técnico escreveu */
function NaoAtendidos({ v }: { v: VisitaNaTela }) {
  const porMotivo = new Map<string, string[]>();
  for (const e of v.equipamentos) porMotivo.set(e.motivo ?? "", [...(porMotivo.get(e.motivo ?? "") ?? []), e.rotulo]);
  return (
    <>
      <p className="text-ink-muted">{v.equipamentos.length} de {equipamentos(v.total)}</p>
      {[...porMotivo].map(([motivo, nomes]) => <p key={motivo} className="text-ink-muted break-words">{nomes.slice(0, 3).join("; ")}{nomes.length > 3 ? ` e mais ${nomes.length - 3}` : ""}{motivo ? `: ${motivo}` : ""}</p>)}
    </>
  );
}

function JanelaDoMes({ janela, pmocId, url, dados, onFechar, onFeito }: { janela: Janela; pmocId: string; url: string; dados: MesesDoPlano; onFechar: () => void; onFeito: () => void }) {
  const erros = useErrosDoFormulario();
  const nova = janela.tipo === "nova-visita" ? janela.visita : null, remarcar = janela.tipo === "remarcar", justificar = janela.tipo === "justificar";
  const [mes, setMes] = useState("mes" in janela ? janela.mes : "");
  const [outros, setOutros] = useState(false);
  const [fora, setFora] = useState<Set<string>>(new Set());
  const [dia, setDia] = useState("");
  const [dias, setDias] = useState<Record<string, string>>({});
  const [motivo, setMotivo] = useState("");
  const [observacao, setObservacao] = useState("");
  const [cancelar, setCancelar] = useState(dados.podeCancelar);
  const [avisar, setAvisar] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [falhas, setFalhas] = useState<Map<string, ResultadoDaVisita>>(new Map());
  const [feitas, setFeitas] = useState<Set<string>>(new Set());

  const serve = (v: VisitaNaTela) => !feitas.has(v.osId) && (remarcar ? v.remarcavel : !v.justificativa && (v.tipo !== "POR_VIR" || dados.podeCancelar));
  const possiveis = nova ? [] : dados.visitas.filter(serve), daqui = possiveis.filter((v) => v.pmocId === pmocId);
  const meses = [...new Set(daqui.map((v) => v.mes))];
  const doMes = possiveis.filter((v) => v.mes === mes), dosOutros = doMes.filter((v) => v.pmocId !== pmocId);
  const visitas = doMes.filter((v) => outros || v.pmocId === pmocId), vao = visitas.filter((v) => !fora.has(v.osId));
  const sugeridos = dia && remarcar ? diasRemarcados(vao, dia) : new Map<string, string>();
  const novoDia = (v: VisitaNaTela) => dias[v.osId] ?? sugeridos.get(v.osId) ?? "";
  const abertas = vao.filter((v) => v.remarcavel).length, comConflito = [...falhas.values()].some((f) => f.conflito);
  const alternar = (id: string) => setFora((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const trocarMes = (m: string) => { setMes(m); setFora(new Set()); setDias({}); setFalhas(new Map()); };

  async function enviar(corpo: PedidoDoMes) {
    setSalvando(true);
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }), d = await r.json().catch(() => null);
      if (!r.ok || !Array.isArray(d?.resultados)) { erros.erroDaApi(d ?? {}, "Não foi possível salvar. Tente de novo."); return; }
      const resultados = d.resultados as ResultadoDaVisita[], ruins = resultados.filter((x) => !x.ok), n = resultados.length - ruins.length, semAviso = resultados.filter((x) => x.aviso).length;
      if (n) {
        toast(nova ? `${resultados[0].numero} marcada para ${dataBR(d.dia)}.` : `${plural(n, "visita", "visitas")} ${remarcar ? (n === 1 ? "remarcada" : "remarcadas") : (n === 1 ? "justificada" : "justificadas")}.${semAviso ? ` ${plural(semAviso, "cliente ficou", "clientes ficaram")} sem o aviso: ${resultados.find((x) => x.aviso)!.aviso}` : ""}`);
        onFeito();
      }
      if (!ruins.length) { onFechar(); return; }
      setFeitas((f) => new Set([...f, ...resultados.filter((x) => x.ok).map((x) => x.osId)]));
      setFalhas(new Map(ruins.map((x) => [x.osId, x])));
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }
  function salvar(confirmarConflito = false) {
    const hoje = hojeISO(), e: Record<string, string> = {};
    if (nova || remarcar) { if (!dia) e.dia = "Informe o novo dia."; else if (dia < hoje || (remarcar && vao.some((v) => novoDia(v) < hoje))) e.dia = "Escolha hoje ou um dia à frente."; }
    if (justificar && !motivo) e.motivo = "Escolha o motivo.";
    if (justificar && motivo === "Outro motivo" && !observacao.trim()) e.observacao = MSG_EXPLIQUE_OUTRO;
    if (!erros.validar(e)) return;
    if (nova) void enviar({ acao: "nova-visita", osId: nova.osId, dia, equipamentoIds: nova.equipamentos.filter((x) => !fora.has(x.id)).map((x) => x.id) });
    else if (remarcar) void enviar({ acao: "remarcar", motivo: observacao || null, confirmarConflito, avisarCliente: avisar, visitas: vao.map((v) => ({ osId: v.osId, dia: novoDia(v) })) });
    else void enviar({ acao: "justificar", motivo: motivo as (typeof MOTIVOS_DO_MES)[number], observacao: observacao || null, cancelar: cancelar && abertas > 0, osIds: vao.map((v) => v.osId) });
  }

  const marcados = nova ? nova.equipamentos.filter((e) => !fora.has(e.id)).length : vao.length;
  const caixa = (marcado: boolean, mudar: () => void, texto: ReactNode, marca: string) => (
    <label className="flex items-start gap-2 text-sm text-ink cursor-pointer min-h-10 sm:min-h-0"><input type="checkbox" className={CAIXA} checked={marcado} disabled={salvando} onChange={mudar} {...{ [marca]: "" }} /><span>{texto}</span></label>
  );
  return (
    <Modal aberto onFechar={() => { if (!salvando) onFechar(); }} titulo={nova ? `Nova visita da ${nova.numero}` : remarcar ? "Remarcar o mês" : "Justificar o mês"} tamanho="lg">
      <ErrosDoFormulario valor={erros}>
        <div className="space-y-4" ref={erros.ref} data-janela-mes={janela.tipo}>
          <ResumoDeErros />
          <FormGrid>
            {!nova && (
              <FormField label="Mês" name="mes" valor={mes}>
                <Select aria-label="Mês" value={mes} disabled={salvando} onChange={(e) => trocarMes(e.target.value)} data-escolher-mes>{(meses.includes(mes) ? meses : [mes, ...meses]).map((m) => <option key={m} value={m}>{tituloCompetencia(m)}</option>)}</Select>
              </FormField>
            )}
            {!justificar && (
              <FormField label={nova ? "Dia" : visitas.length > 1 ? "Primeira visita em" : "Nova data"} required name="dia" valor={dia} dica={nova ? "Mesmo técnico, na primeira hora livre do dia. A manutenção conta no mês original." : "As outras mantêm o intervalo. A manutenção conta no mês original."}>
                <InputData aria-label="Dia" value={dia} disabled={salvando} onChange={(v) => { setDia(v); setDias({}); }} />
              </FormField>
            )}
            {justificar && (
              <FormField label="Motivo" required name="motivo" valor={motivo} dica="Sai no relatório do mês e no documento. A manutenção segue como não realizada.">
                <Select aria-label="Motivo" value={motivo} disabled={salvando} placeholder="Selecione" onChange={(e) => setMotivo(e.target.value)} data-motivo-do-mes>{MOTIVOS_DO_MES.map((m) => <option key={m} value={m}>{m}</option>)}</Select>
              </FormField>
            )}
          </FormGrid>
          {!nova && (
            <FormField label={remarcar ? "Motivo" : "Descrição"} required={motivo === "Outro motivo"} name="observacao" valor={observacao}>
              <Input aria-label={remarcar ? "Motivo" : "Descrição"} value={observacao} maxLength={500} disabled={salvando} onChange={(e) => setObservacao(e.target.value)} />
            </FormField>
          )}
          {nova && dia > nova.fimDoPlano && <p className="text-sm text-atencao-texto" data-depois-do-plano>Depois do fim do plano, em {dataBR(nova.fimDoPlano)}</p>}
          <ul className="divide-y divide-surface-border rounded-lg border border-surface-border text-sm max-h-[40vh] overflow-y-auto" data-lista-do-mes>
            {nova?.equipamentos.map((e) => (
              <li key={e.id} className="px-3 py-2">{caixa(!fora.has(e.id), () => alternar(e.id), <>{e.rotulo}{e.motivo && <span className="block text-ink-muted">{e.motivo}</span>}</>, "data-equipamento")}</li>
            ))}
            {visitas.map((v) => (
              <li key={v.osId} className="px-3 py-2 sm:flex items-center gap-3" data-visita-na-janela={v.osId}>
                <div className="flex-1 min-w-0">
                  {caixa(!fora.has(v.osId), () => alternar(v.osId), <>
                    <span className="font-semibold">{v.numero}</span> · {[v.pmocId === pmocId ? null : v.plano, v.local, equipamentos(v.equipamentos.length)].filter(Boolean).join(" · ")}
                    <span className="block text-ink-muted">{[`${dataBR(v.dia)}${v.hora ? ` às ${v.hora}` : ""}`, v.tecnico, TOM[v.tipo].rotulo].filter(Boolean).join(" · ")}</span>
                    {remarcar && !!dia && novoDia(v) > v.fimDoPlano && <span className="block text-atencao-texto" data-depois-do-plano>Depois do fim do plano, em {dataBR(v.fimDoPlano)}</span>}
                    {falhas.has(v.osId) && <span className="block text-atrasado-texto" role="alert" data-falha-visita>{falhas.get(v.osId)!.erro}</span>}
                  </>, "data-visita")}
                </div>
                {remarcar && dia && !fora.has(v.osId) && (
                  <div className="flex items-center gap-2 pl-6 sm:pl-0"><span className="w-8 text-right text-ink-muted" data-dia-da-semana>{diaDaSemana(novoDia(v))}</span><div className="w-40"><InputData aria-label={`Nova data da ${v.numero}`} value={novoDia(v)} disabled={salvando} onChange={(d) => setDias((x) => ({ ...x, [v.osId]: d }))} /></div></div>
                )}
              </li>
            ))}
          </ul>
          {dosOutros.length > 0 && caixa(outros, () => setOutros((x) => !x), `Incluir os outros planos do cliente (${plural(dosOutros.length, "visita", "visitas")})`, "data-outros-planos")}
          {remarcar && caixa(avisar, () => setAvisar((x) => !x), "Avisar o cliente por e-mail", "data-avisar-cliente")}
          {justificar && abertas > 0 && (dados.podeCancelar
            ? caixa(cancelar, () => setCancelar((x) => !x), abertas === 1 ? "Cancelar a OS que ainda está aberta" : `Cancelar as ${abertas} OS que ainda estão abertas`, "data-cancelar-os")
            : <p className="text-sm text-ink-muted" data-sem-cancelar>A OS continua aberta. Para cancelar, é preciso a permissão Ordens de serviço › Excluir.</p>)}
          <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-surface-border">
            <Button type="button" variant="secondary" onClick={onFechar} disabled={salvando}>{falhas.size ? "Fechar" : "Cancelar"}</Button>
            {comConflito
              ? <Button type="button" onClick={() => salvar(true)} loading={salvando} disabled={!marcados} data-mesmo-assim>Remarcar mesmo assim</Button>
              : <Button type="button" onClick={() => salvar()} loading={salvando} disabled={!marcados} data-salvar-mes>{nova ? "Marcar visita" : `${remarcar ? "Remarcar" : "Justificar"} ${plural(marcados, "visita", "visitas")}`}</Button>}
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}
