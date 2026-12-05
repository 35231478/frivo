"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useFiltroUrl, useListagemUrl } from "@/components/listagem/use-listagem-url";
import Link from "next/link";
import { AlertTriangle, Check, Clock3, FastForward, Image as ImageIcon, Info, Loader2, MapPin, Settings2, X } from "lucide-react";
import { cn, formatarDataHora, formatarMoeda } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Drawer } from "@/components/ui/drawer";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { InputData } from "@/components/ui/input-data";
import { Lightbox } from "@/components/ui/lightbox";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/avisos";
import { atualizarSino } from "@/lib/ui/sino";
import { chaveHojeBR } from "@/lib/fuso";
import {
  CATEGORIAS_DESPESA, PAGAMENTO_ESCRITORIO, resumoDespesas,
  type CategoriaDespesa, type MapaCategorias, type StatusDespesa,
} from "@/lib/tecnico/despesas";
import { semSinalDeAtencao } from "@/lib/reembolso/sinais";
import { ROTULO_QUANDO, type QuandoTipo } from "@/lib/reembolso/config";
import type { DespesaEscritorio, DespesaExcluida } from "@/lib/execucao/despesas";

type Filtro = StatusDespesa | "TODAS" | "EXCLUIDAS";
const FILTROS: { id: Filtro; nome: string }[] = [
  { id: "PENDENTE", nome: "A aprovar" }, { id: "APROVADA", nome: "Aprovadas" }, { id: "RECUSADA", nome: "Recusadas" }, { id: "TODAS", nome: "Todas" },
  // D7: o colaborador exclui pelo app enquanto não houve decisão; aqui fica o que ela era
  { id: "EXCLUIDAS", nome: "Excluídas pelo colaborador" },
];
const TOM: Record<StatusDespesa, TomStatus> = { PENDENTE: "atencao", APROVADA: "ok", RECUSADA: "atrasado" };
const ROTULO: Record<StatusDespesa, string> = { PENDENTE: "A aprovar", APROVADA: "Aprovada", RECUSADA: "Recusada" };
const TIPO_REEMBOLSO: Record<string, string> = { AGRUPADO: "com as outras do colaborador", ANTECIPADO: "antecipado", AVULSO: "conta própria" };
const dataBR = (dia: string) => dia.split("-").reverse().join("/");
interface Categorias { mapa: MapaCategorias; ativas: { id: string; nome: string }[]; efetivas: Record<CategoriaDespesa, string | null> }
const comSinal = (d: DespesaEscritorio) => !semSinalDeAtencao(d.contexto?.sinais ?? []);
/** O reembolso ainda pode ser antecipado: aprovado do bolso, com a conta nova ainda não paga */
const podeAntecipar = (d: DespesaEscritorio) => d.status === "APROVADA" && d.pagamento === "PROPRIO" && !!d.reembolso && d.reembolso.status === "PENDENTE";

/**
 * Financeiro › Despesas de campo: o que o técnico lançou pelo app, com a foto do cupom e o CONTEXTO para decidir sem
 * abrir outras telas (OS, cliente, a atividade naquele dia, onde o colaborador estava, os sinais de atenção). Aprovar a
 * do bolso põe o reembolso na conta a pagar do colaborador (a do grupo, no dia da regra da empresa); a paga pela empresa
 * fica como custo da OS. Recusar pede o motivo. Aprovar/recusar em massa só as sem sinal.
 */
export function DespesasCampoView({ podeDecidir, podeAnteciparReembolso = false }: { podeDecidir: boolean; podeAnteciparReembolso?: boolean }) {
  // A situação e os filtros vão para a URL e são lembrados ao voltar (o mesmo das outras listas); padrão: a aprovar
  const { navegar } = useListagemUrl({ chave: "despesas-campo", qAtual: "" });
  const [situacao, setSituacao] = useFiltroUrl("situacao", navegar, { vazio: "PENDENTE" });
  const [colaborador, setColaborador] = useFiltroUrl("colaborador", navegar);
  const [osBusca, setOsBusca] = useFiltroUrl("os", navegar);
  const [de, setDe] = useFiltroUrl("de", navegar);
  const [ate, setAte] = useFiltroUrl("ate", navegar);
  const [categoria, setCategoria] = useFiltroUrl("categoria", navegar);
  const [sinal, setSinal] = useFiltroUrl("sinal", navegar);
  const filtro: Filtro = FILTROS.some((f) => f.id === situacao) ? (situacao as Filtro) : "PENDENTE";
  const setFiltro = (f: Filtro) => setSituacao(f);
  const [lista, setLista] = useState<DespesaEscritorio[] | null>(null);
  const [excluidas, setExcluidas] = useState<DespesaExcluida[]>([]);
  const [cats, setCats] = useState<Categorias | null>(null);
  const [colaboradores, setColaboradores] = useState<{ id: string; nome: string }[]>([]);
  const [cupom, setCupom] = useState<DespesaEscritorio | null>(null);
  const [aberta, setAberta] = useState<DespesaEscritorio | null>(null);
  const [aprovando, setAprovando] = useState<DespesaEscritorio | null>(null);
  const [recusando, setRecusando] = useState<DespesaEscritorio | null>(null);
  const [antecipando, setAntecipando] = useState<DespesaEscritorio | null>(null);
  const [mapaAberto, setMapaAberto] = useState(false);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [recusaEmMassa, setRecusaEmMassa] = useState(false);
  const [emMassa, setEmMassa] = useState(false);

  const consulta = useMemo(() => {
    const q = new URLSearchParams({ status: filtro });
    if (colaborador) q.set("colaborador", colaborador);
    if (osBusca.trim()) q.set("os", osBusca.trim());
    if (de) q.set("de", de);
    if (ate) q.set("ate", ate);
    if (categoria) q.set("categoria", categoria);
    if (sinal) q.set("sinal", sinal);
    return q.toString();
  }, [filtro, colaborador, osBusca, de, ate, categoria, sinal]);

  // Erro de leitura: mensagem e "Tentar de novo" (antes virava lista vazia, "Nenhuma despesa esperando aprovação")
  const [erroLista, setErroLista] = useState<string | null>(null);
  const carregar = useCallback(async () => {
    setLista(null); setMarcadas(new Set()); setErroLista(null);
    try {
      const r = await fetch(`/api/despesas-campo?${consulta}`, { cache: "no-store" });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j) { setErroLista((j && typeof j.erro === "string" && j.erro) || "Não foi possível carregar as despesas."); return; }
      setExcluidas(j.excluidas ?? []);
      setLista(j.despesas ?? []);
    } catch { setErroLista("Sem conexão. Tente de novo."); }
  }, [consulta]);
  const carregarCats = useCallback(async () => {
    // Sem categorias a tela segue (a aprovação usa a regra da empresa); a queda de rede não vira erro solto
    try {
      const r = await fetch("/api/despesas-campo/categorias", { cache: "no-store" });
      if (r.ok) setCats(await r.json());
    } catch { /* segue sem a lista de categorias */ }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  useEffect(() => { void carregarCats(); }, [carregarCats]);
  useEffect(() => {
    fetch("/api/tecnicos").then((r) => (r.ok ? r.json() : [])).then((d) => setColaboradores(Array.isArray(d) ? d.map((t: { id: string; nome: string }) => ({ id: t.id, nome: t.nome })) : [])).catch(() => {});
  }, []);
  const decidiu = () => { setAberta(null); void carregar(); atualizarSino(); };

  const resumo = resumoDespesas(lista ?? []);
  const elegiveis = (lista ?? []).filter((d) => d.status === "PENDENTE" && !comSinal(d));
  const marcar = (id: string, v: boolean) => setMarcadas((m) => { const n = new Set(m); if (v) n.add(id); else n.delete(id); return n; });

  async function decidirEmMassa(acao: "aprovar" | "recusar", motivo?: string) {
    setEmMassa(true);
    try {
      const r = await fetch("/api/despesas-campo/lote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [...marcadas], acao, ...(motivo && { motivo }) }) });
      const j = await r.json().catch(() => null);
      if (!r.ok) { toast(j?.erro ?? "Não foi possível.", "erro"); return; }
      const feitas = j.feitas.length, puladas = j.puladas.length;
      toast(`${feitas} ${acao === "aprovar" ? (feitas === 1 ? "aprovada" : "aprovadas") : (feitas === 1 ? "recusada" : "recusadas")}${puladas ? ` · ${puladas} ficaram de fora (${j.puladas[0].motivo})` : ""}.`, puladas ? "info" : undefined);
      setRecusaEmMassa(false);
      decidiu();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setEmMassa(false); }
  }

  const filtrosAtivos = !!(colaborador || osBusca || de || ate || categoria || sinal);
  return (
    <div data-tela="despesas-campo">
      <PageHeader title="Despesas de campo" backHref="/financeiro"
        dica="Despesas que os técnicos lançaram pelo app, com a foto do cupom. Aprovar a paga do bolso do colaborador põe o reembolso na conta a pagar dele (no dia de reembolso da empresa); a paga pela empresa fica registrada como custo da OS. Os sinais de atenção pedem um segundo olhar e tiram a despesa da aprovação em massa. Até a decisão, o colaborador pode corrigir ou excluir pelo app."
        actions={podeDecidir && (
          <div className="flex gap-2">
            <Link href="/configuracoes?aba=financeiras&secao=despesas-reembolso" className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg border border-surface-border bg-white text-sm font-semibold text-ink hover:bg-surface-page" data-abrir-politica>
              <Settings2 className="w-4 h-4" /> Política e reembolso
            </Link>
            <Button variant="secondary" onClick={() => setMapaAberto(true)} data-abrir-mapa>
              <Settings2 className="w-4 h-4" /> Categorias
            </Button>
          </div>
        )} />

      <div className="flex flex-wrap items-center gap-2 mb-3" role="tablist" aria-label="Situação">
        {FILTROS.map((f) => (
          <button key={f.id} type="button" role="tab" aria-selected={filtro === f.id} onClick={() => setFiltro(f.id)} data-filtro={f.id}
            className={cn("rounded-full px-3.5 py-1.5 min-h-[44px] text-sm font-semibold border transition-colors",
              filtro === f.id ? "bg-acento text-white border-acento" : "bg-white text-ink border-surface-border hover:bg-surface-page")}>
            {f.nome}
          </button>
        ))}
        {filtro === "PENDENTE" && lista && resumo.pendentes > 0 && (
          <span className="ml-auto text-sm text-ink-muted" data-resumo>
            {resumo.pendentes} a aprovar · {formatarMoeda(resumo.totalPendente)}
            {resumo.aReembolsar > 0 && <> · <span className="font-semibold text-ink">{formatarMoeda(resumo.aReembolsar)} de reembolso</span></>}
          </span>
        )}
      </div>

      {filtro !== "EXCLUIDAS" && (
        <div className="flex flex-wrap items-end gap-2 mb-4" data-filtros-despesas>
          <Select value={colaborador} onChange={(e) => setColaborador(e.target.value)} aria-label="Colaborador" className="min-h-[44px] w-48" data-filtro-colaborador>
            <option value="">Todos os colaboradores</option>
            {colaboradores.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </Select>
          <Input value={osBusca} onChange={(e) => setOsBusca(e.target.value)} placeholder="Nº da OS" aria-label="Número da OS" className="min-h-[44px] w-32" data-filtro-os />
          <InputData value={de} onChange={setDe} aria-label="De" />
          <InputData value={ate} onChange={setAte} aria-label="Até" />
          <Select value={categoria} onChange={(e) => setCategoria(e.target.value)} aria-label="Categoria" className="min-h-[44px] w-44" data-filtro-categoria>
            <option value="">Todas as categorias</option>
            {CATEGORIAS_DESPESA.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </Select>
          <Select value={sinal} onChange={(e) => setSinal(e.target.value)} aria-label="Sinal de atenção" className="min-h-[44px] w-48" data-filtro-sinal>
            <option value="">Com ou sem sinal</option>
            <option value="com">Com sinal de atenção</option>
            <option value="sem">Sem sinal de atenção</option>
          </Select>
          {filtrosAtivos && (
            <Button variant="ghost" onClick={() => { navegar({ colaborador: null, os: null, de: null, ate: null, categoria: null, sinal: null }); setColaborador(""); setOsBusca(""); setDe(""); setAte(""); setCategoria(""); setSinal(""); }} data-limpar-filtros>
              Limpar filtros
            </Button>
          )}
        </div>
      )}

      {podeDecidir && filtro === "PENDENTE" && elegiveis.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-surface-border bg-white px-3 py-2" data-barra-massa>
          <label className="flex items-center gap-2 text-sm min-h-[44px]">
            <input type="checkbox" checked={marcadas.size > 0 && marcadas.size === elegiveis.length} aria-label="Marcar todas as sem sinal"
              onChange={(e) => setMarcadas(e.target.checked ? new Set(elegiveis.map((d) => d.id)) : new Set())} data-marcar-todas />
            {marcadas.size ? `${marcadas.size} ${marcadas.size === 1 ? "marcada" : "marcadas"}` : `Marcar as ${elegiveis.length} sem sinal de atenção`}
          </label>
          {marcadas.size > 0 && (
            <div className="ml-auto flex gap-2">
              <Button variant="secondary" size="sm" className="min-h-[44px]" onClick={() => setRecusaEmMassa(true)} disabled={emMassa} data-recusar-massa><X className="w-4 h-4" /> Recusar</Button>
              <Button size="sm" className="min-h-[44px]" onClick={() => void decidirEmMassa("aprovar")} loading={emMassa} data-aprovar-massa><Check className="w-4 h-4" /> Aprovar</Button>
            </div>
          )}
        </div>
      )}

      {erroLista && (
        <div className="rounded-card bg-white border border-surface-border p-6 flex flex-col items-center gap-3 text-center" data-despesas-erro>
          <p role="alert" className="text-sm text-atrasado-texto">{erroLista}</p>
          <Button variant="secondary" onClick={() => void carregar()} data-tentar-de-novo>Tentar de novo</Button>
        </div>
      )}
      {lista === null && !erroLista && <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-ink-subtle" /></div>}
      {lista && filtro === "EXCLUIDAS" && (excluidas.length ? (
        <ul className="space-y-2" data-excluidas>
          {excluidas.map((x, i) => (
            <li key={`${x.id}-${i}`} className="rounded-card bg-white border border-surface-border p-4 space-y-1" data-despesa-excluida={x.id}>
              <p className="font-semibold text-ink">{x.colaborador}</p>
              <p className="text-sm text-ink-muted">{x.detalhes}</p>
              <p className="text-xs text-ink-subtle">Excluída pelo colaborador no app em {formatarDataHora(x.em)}</p>
            </li>
          ))}
        </ul>
      ) : <p className="rounded-card bg-white border border-surface-border p-6 text-sm text-ink-muted text-center" data-vazio>Nenhuma despesa excluída nos últimos 90 dias.</p>)}
      {lista && !lista.length && filtro !== "EXCLUIDAS" && (
        <p className="rounded-card bg-white border border-surface-border p-6 text-sm text-ink-muted text-center" data-vazio>
          {filtrosAtivos ? "Nenhuma despesa com estes filtros." : filtro === "PENDENTE" ? "Nenhuma despesa esperando aprovação." : "Nenhuma despesa."}
        </p>
      )}
      {lista && lista.length > 0 && (
        <ul className="space-y-2">
          {lista.map((d) => {
            const c = d.contexto;
            const elegivel = podeDecidir && d.status === "PENDENTE" && !comSinal(d);
            return (
              <li key={d.id} className={cn("rounded-card bg-white border p-4 flex flex-col sm:flex-row sm:items-start gap-3", comSinal(d) && d.status === "PENDENTE" ? "border-atencao/50" : "border-surface-border")}
                data-despesa-campo={d.id} data-status={d.status} data-com-sinal={comSinal(d) ? "sim" : "nao"}>
                {podeDecidir && d.status === "PENDENTE" && (
                  <label className="-m-2.5 flex min-h-[44px] min-w-[44px] shrink-0 items-start justify-center pt-2.5" data-alvo-marcar>
                    <input type="checkbox" className="w-5 h-5" disabled={!elegivel} checked={marcadas.has(d.id)} onChange={(e) => marcar(d.id, e.target.checked)}
                      aria-label={elegivel ? `Marcar a despesa de ${d.colaborador}` : "Com sinal de atenção: decida esta sozinha"} title={elegivel ? undefined : "Com sinal de atenção: decida esta sozinha"} data-marcar={d.id} />
                  </label>
                )}
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">{d.colaborador}</span>
                    {c && <span className="text-xs text-ink-muted">{c.colaborador.equipe}</span>}
                    <span className="text-ink-muted">·</span>
                    <span className="text-ink">{d.categoriaNome}</span>
                    <StatusPill tom={TOM[d.status]} tamanho="sm">{ROTULO[d.status]}</StatusPill>
                    {(d.correcoes ?? []).length > 0 && <StatusPill tom="atencao" tamanho="sm" data-corrigida>Corrigida pelo colaborador</StatusPill>}
                  </div>
                  <p className="text-sm text-ink-muted">
                    {dataBR(d.data)} · {PAGAMENTO_ESCRITORIO[d.pagamento]}
                    {d.os && <> · <Link href={`/ordens/${d.os.id}`} className="text-acento hover:underline" data-os-despesa>{d.os.numero}</Link></>}
                    {c?.os && <> · {c.os.cliente}{c.os.cidade ? ` (${c.os.cidade})` : ""}</>}
                    {d.descricao && <> · {d.descricao}</>}
                  </p>
                  {c && (
                    <p className="text-xs text-ink-muted flex items-center gap-1" data-momento><Clock3 className="w-3.5 h-3.5" aria-hidden /> {c.momento}{c.distancia ? ` · ${c.distancia}` : ""}</p>
                  )}
                  {!!c?.sinais.length && (
                    <ul className="flex flex-wrap gap-1.5" data-sinais>
                      {c.sinais.map((x) => (
                        <li key={x.id} title={x.detalhe} data-sinal={x.id}
                          className="inline-flex items-center gap-1 rounded-full bg-atencao-claro px-2 py-0.5 text-xs font-medium text-atencao-texto">
                          <AlertTriangle className="w-3 h-3" aria-hidden /> {x.texto}
                        </li>
                      ))}
                    </ul>
                  )}
                  {d.pagamento === "PROPRIO" && c?.semDadosPagamento && (
                    <p className="text-xs text-atrasado-texto" data-sem-dados-pagamento>Sem dados de pagamento: a conta nasce incompleta.</p>
                  )}
                  {d.status === "RECUSADA" && d.motivoRecusa && <p className="text-sm text-atrasado-texto" data-motivo>Motivo: {d.motivoRecusa}</p>}
                  {d.status !== "PENDENTE" && d.decididoEm && (
                    <p className="text-xs text-ink-subtle">{d.status === "APROVADA" ? "Aprovada" : "Recusada"}{d.decididoPor ? ` por ${d.decididoPor}` : ""} em {formatarDataHora(d.decididoEm)}</p>
                  )}
                  {d.reembolso && (
                    <Link href={`/financeiro/contas-pagar/${d.reembolso.id}`} className="inline-block text-sm text-acento hover:underline" data-conta-reembolso>
                      Reembolso: {d.reembolso.numero}{d.reembolso.dia ? ` · ${d.reembolso.status === "PAGO_TOTAL" ? "pago" : `vence ${dataBR(d.reembolso.dia)}`}` : ""}{d.reembolso.tipo ? ` (${TIPO_REEMBOLSO[d.reembolso.tipo] ?? ""})` : ""}
                    </Link>
                  )}
                  {!d.reembolso && d.contaPagar && (
                    <Link href={`/financeiro/contas-pagar/${d.contaPagar.id}`} className="inline-block text-sm text-acento hover:underline" data-conta-reembolso>
                      Reembolso: {d.contaPagar.numero}
                    </Link>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  <span className="text-lg font-bold text-ink tabular-nums mr-auto sm:mr-2" data-valor>{formatarMoeda(d.valor)}</span>
                  <Button variant="secondary" size="sm" className="min-h-[44px]" onClick={() => setAberta(d)} aria-label="Ver detalhes" data-ver-detalhes>
                    <Info className="w-4 h-4" /> Detalhes
                  </Button>
                  <Button variant="secondary" size="sm" className="min-h-[44px]" onClick={() => setCupom(d)} aria-label="Ver cupom" data-ver-cupom disabled={c ? !c.temFoto : false}>
                    <ImageIcon className="w-4 h-4" /> Cupom
                  </Button>
                  {podeDecidir && d.status === "PENDENTE" && (
                    <>
                      <Button variant="secondary" size="sm" className="min-h-[44px]" onClick={() => setRecusando(d)} data-recusar><X className="w-4 h-4" /> Recusar</Button>
                      <Button size="sm" className="min-h-[44px]" onClick={() => setAprovando(d)} data-aprovar><Check className="w-4 h-4" /> Aprovar</Button>
                    </>
                  )}
                  {podeAnteciparReembolso && podeAntecipar(d) && d.reembolso?.tipo !== "ANTECIPADO" && (
                    <Button variant="secondary" size="sm" className="min-h-[44px]" onClick={() => setAntecipando(d)} data-antecipar><FastForward className="w-4 h-4" /> Antecipar</Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {aberta && (
        <DetalhesDespesa d={aberta} onFechar={() => setAberta(null)} onCupom={() => setCupom(aberta)} podeDecidir={podeDecidir}
          podeAntecipar={podeAnteciparReembolso && podeAntecipar(aberta) && aberta.reembolso?.tipo !== "ANTECIPADO"}
          onAprovar={() => setAprovando(aberta)} onRecusar={() => setRecusando(aberta)} onAntecipar={() => setAntecipando(aberta)} />
      )}
      {cupom && (
        <Lightbox indice={0} onIndice={() => {}} onFechar={() => setCupom(null)}
          itens={[{
            src: `/api/despesas-campo/${cupom.id}/foto`, baixar: `/api/despesas-campo/${cupom.id}/foto`, nomeArquivo: `cupom-${cupom.data}.jpg`,
            titulo: `${cupom.categoriaNome} · ${formatarMoeda(cupom.valor)}`, detalhes: [cupom.colaborador, dataBR(cupom.data), cupom.os?.numero],
          }]} />
      )}
      {aprovando && <ModalAprovar d={aprovando} cats={cats} podeAntecipar={podeAnteciparReembolso} onFechar={() => setAprovando(null)} onFeito={() => { setAprovando(null); decidiu(); }} />}
      {recusando && <ModalRecusar d={recusando} onFechar={() => setRecusando(null)} onFeito={() => { setRecusando(null); decidiu(); }} />}
      {antecipando && <ModalAntecipar d={antecipando} onFechar={() => setAntecipando(null)} onFeito={() => { setAntecipando(null); decidiu(); }} />}
      {recusaEmMassa && <ModalRecusarMassa total={marcadas.size} salvando={emMassa} onFechar={() => setRecusaEmMassa(false)} onRecusar={(m) => void decidirEmMassa("recusar", m)} />}
      {mapaAberto && cats && <ModalCategorias cats={cats} onFechar={() => setMapaAberto(false)} onSalvo={() => { setMapaAberto(false); void carregarCats(); }} />}
    </div>
  );
}

/** A gaveta da despesa: tudo para decidir sem abrir outras telas — a foto grande, a OS, a atividade naquele dia, onde
 *  o colaborador estava, os sinais, as correções (D7), a antecipação e para onde vai o reembolso. */
function DetalhesDespesa({ d, onFechar, onCupom, podeDecidir, podeAntecipar, onAprovar, onRecusar, onAntecipar }: {
  d: DespesaEscritorio; onFechar: () => void; onCupom: () => void; podeDecidir: boolean; podeAntecipar: boolean;
  onAprovar: () => void; onRecusar: () => void; onAntecipar: () => void;
}) {
  const c = d.contexto;
  const linha = (rotulo: string, valor: React.ReactNode, attr?: string) => (
    <div className="flex gap-3 py-1.5" data-linha={attr}><dt className="w-36 shrink-0 text-sm text-ink-muted">{rotulo}</dt><dd className="text-sm text-ink min-w-0">{valor}</dd></div>
  );
  return (
    <Drawer aberto onFechar={onFechar} titulo={`${d.colaborador} · ${d.categoriaNome} · ${formatarMoeda(d.valor)}`}
      rodape={podeDecidir && d.status === "PENDENTE" ? (
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onRecusar} data-gaveta-recusar><X className="w-4 h-4" /> Recusar</Button>
          <Button onClick={onAprovar} data-gaveta-aprovar><Check className="w-4 h-4" /> Aprovar</Button>
        </div>
      ) : podeAntecipar ? (
        <div className="flex justify-end"><Button variant="secondary" onClick={onAntecipar} data-gaveta-antecipar><FastForward className="w-4 h-4" /> Antecipar este reembolso</Button></div>
      ) : undefined}>
      <div className="space-y-4" data-gaveta-despesa={d.id}>
        {c?.temFoto !== false ? (
          <button type="button" onClick={onCupom} className="block w-full rounded-lg border border-surface-border overflow-hidden bg-surface-alt" aria-label="Ampliar o cupom" data-cupom-grande>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/despesas-campo/${d.id}/foto`} alt={`Cupom: ${d.categoriaNome}, ${formatarMoeda(d.valor)}`} className="w-full max-h-[420px] object-contain" />
          </button>
        ) : <p className="rounded-lg bg-atencao-claro px-3 py-2 text-sm text-atencao-texto">Despesa sem a foto do cupom.</p>}

        {!!c?.sinais.length && (
          <section data-gaveta-sinais>
            <h3 className="text-sm font-semibold text-ink mb-1">Sinais de atenção</h3>
            <ul className="space-y-1">
              {c.sinais.map((x) => <li key={x.id} className="text-sm text-atencao-texto flex gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden /><span><strong>{x.texto}.</strong> {x.detalhe}</span></li>)}
            </ul>
          </section>
        )}

        <dl className="divide-y divide-surface-border">
          {linha("Colaborador", <>{d.colaborador}{c ? ` · ${c.colaborador.equipe}` : ""}</>)}
          {linha("Despesa", <>{d.categoriaNome} · {formatarMoeda(d.valor)} · {dataBR(d.data)}</>)}
          {linha("Quem pagou", PAGAMENTO_ESCRITORIO[d.pagamento])}
          {d.descricao && linha("Descrição", d.descricao)}
          {linha("OS", c?.os ? <><Link href={`/ordens/${c.os.id}`} className="text-acento hover:underline">{c.os.numero}</Link> · {c.os.cliente}{c.os.unidade ? ` · ${c.os.unidade}` : ""}{c.os.cidade ? ` (${c.os.cidade})` : ""}{c.os.contrato ? ` · contrato ${c.os.contrato}` : ""}</> : "Sem OS", "os")}
          {c?.atividade && linha("Atividade", <>{c.atividade.titulo} · {c.atividade.status === "CONCLUIDA" ? "concluída" : c.atividade.status === "EM_ANDAMENTO" ? "em andamento" : c.atividade.status.toLowerCase()}
            {c.atividade.iniciadaEm ? ` · início ${formatarDataHora(c.atividade.iniciadaEm)}` : ""}{c.atividade.concluidaEm ? ` · fim ${formatarDataHora(c.atividade.concluidaEm)}` : ""}
            {c.atividade.pausas ? ` · ${c.atividade.pausas} ${c.atividade.pausas === 1 ? "pausa" : "pausas"}` : ""}</>, "atividade")}
          {c && linha("Onde estava", <><span className="flex items-center gap-1"><Clock3 className="w-3.5 h-3.5" aria-hidden /> Lançada em {formatarDataHora(c.lancadaEm)}: {c.momento}</span>
            {c.distancia && <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" aria-hidden /> {c.distancia} (posição do app na hora)</span>}</>, "onde")}
          {d.pagamento === "PROPRIO" && c && linha("Reembolso para", <span className={c.semDadosPagamento ? "text-atrasado-texto" : undefined}>{c.destino}</span>, "destino")}
          {d.reembolso && linha("Conta a pagar", <Link href={`/financeiro/contas-pagar/${d.reembolso.id}`} className="text-acento hover:underline">{d.reembolso.numero}{d.reembolso.dia ? ` · vence ${dataBR(d.reembolso.dia)}` : ""}{d.reembolso.tipo ? ` · ${TIPO_REEMBOLSO[d.reembolso.tipo] ?? ""}` : ""}</Link>)}
          {d.antecipacao && linha("Antecipado", <>{formatarDataHora(d.antecipacao.em)}{d.antecipacao.motivo ? `: ${d.antecipacao.motivo}` : ""}</>, "antecipacao")}
          {d.status !== "PENDENTE" && d.decididoEm && linha(d.status === "APROVADA" ? "Aprovada" : "Recusada", <>{d.decididoPor ? `${d.decididoPor} · ` : ""}{formatarDataHora(d.decididoEm)}{d.motivoRecusa ? ` · ${d.motivoRecusa}` : ""}</>)}
        </dl>

        {(d.correcoes ?? []).length > 0 && (
          <section data-correcoes>
            <h3 className="text-sm font-semibold text-ink mb-1">Corrigida pelo colaborador</h3>
            <ul className="text-sm text-ink-muted space-y-1">
              {d.correcoes.map((x) => <li key={x.em}>{formatarDataHora(x.em)}: {x.detalhes}</li>)}
            </ul>
          </section>
        )}
      </div>
    </Drawer>
  );
}

/** Envia e devolve a mensagem de erro (null = deu certo). Sem conexão também vira mensagem: o botão não fica preso. */
export async function enviar(url: string, corpo: unknown, method = "POST"): Promise<string | null> {
  try {
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    if (r.ok) return null;
    return (await r.json().catch(() => null))?.erro ?? "Não foi possível salvar.";
  } catch { return "Sem conexão. Tente de novo."; }
}

interface Previa { quando: QuandoTipo; dia: string; agrupa: boolean; destino: string; semDadosPagamento: boolean; grupo: { id: string; numero: string; valor: number; despesas: number } | null }

function ModalAprovar({ d, cats, podeAntecipar, onFechar, onFeito }: { d: DespesaEscritorio; cats: Categorias | null; podeAntecipar: boolean; onFechar: () => void; onFeito: () => void }) {
  const doBolso = d.pagamento === "PROPRIO";
  const [categoriaId, setCategoriaId] = useState(cats?.efetivas[d.categoria] ?? "");
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [antecipar, setAntecipar] = useState(false);
  const [dia, setDia] = useState(chaveHojeBR());
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  // Prévia que falha não fica em "Calculando…" para sempre: avisa e a aprovação segue a regra da empresa
  const [previaFalhou, setPreviaFalhou] = useState(false);
  useEffect(() => {
    if (!doBolso) return;
    setPreviaFalhou(false);
    fetch(`/api/despesas-campo/${d.id}/previa`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (j?.dia) setPrevia(j); else setPreviaFalhou(true); })
      .catch(() => setPreviaFalhou(true));
  }, [d.id, doBolso]);
  const contaPropria = antecipar || (previa ? !previa.agrupa : false);
  async function aprovar() {
    if (antecipar && motivo.trim().length < 3) { toast("Diga o motivo da antecipação.", "erro"); return; }
    setSalvando(true);
    const erro = await enviar(`/api/despesas-campo/${d.id}/aprovar`, doBolso ? { ...(contaPropria && categoriaId && { categoriaId }), ...(antecipar && { antecipar: { dia, motivo: motivo.trim() } }) } : {});
    setSalvando(false);
    if (erro) { toast(erro, "erro"); return; }
    toast(!doBolso ? "Aprovada." : antecipar ? `Aprovada. Reembolso antecipado para ${dataBR(dia)}.` : previa ? `Aprovada. Reembolso em ${dataBR(previa.dia)}${previa.agrupa ? " (com as outras do colaborador)" : ""}.` : "Aprovada.");
    onFeito();
  }
  return (
    <Modal aberto titulo="Aprovar despesa" onFechar={onFechar} tamanho="sm">
      <div className="space-y-4" data-modal-aprovar>
        <p className="text-sm text-ink">{d.colaborador} · {d.categoriaNome} · <span className="font-semibold">{formatarMoeda(d.valor)}</span></p>
        {!!d.contexto?.sinais.length && (
          <p className="text-sm rounded-lg bg-atencao-claro px-3 py-2 text-atencao-texto" data-aprovar-sinais>
            {d.contexto.sinais.map((x) => x.texto).join(" · ")}
          </p>
        )}
        {doBolso ? (
          <>
            <div className="rounded-lg border border-surface-border px-3 py-2 text-sm space-y-1" data-previa-reembolso>
              {previa ? (
                <>
                  <p className="text-ink">{ROTULO_QUANDO[previa.quando]}: reembolso em <strong>{dataBR(previa.dia)}</strong>
                    {previa.agrupa && (previa.grupo
                      ? <>, na conta {previa.grupo.numero} ({previa.grupo.despesas} {previa.grupo.despesas === 1 ? "despesa" : "despesas"}, {formatarMoeda(previa.grupo.valor)})</>
                      : <>, numa conta nova do colaborador</>)}.</p>
                  <p className={previa.semDadosPagamento ? "text-atrasado-texto" : "text-ink-muted"} data-previa-destino>
                    {previa.semDadosPagamento ? "Sem dados de pagamento: a conta nasce incompleta (cadastre o PIX ou a conta na ficha do colaborador)." : previa.destino}
                  </p>
                </>
              ) : previaFalhou
                ? <p className="text-atencao-texto" data-previa-falhou>Não foi possível calcular o dia do reembolso agora. A aprovação segue a regra de reembolso da empresa.</p>
                : <p className="text-ink-muted">Calculando o dia do reembolso…</p>}
            </div>
            {contaPropria && (
              <label className="block space-y-1">
                <span className="text-sm font-semibold text-ink">Categoria financeira</span>
                <Select value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)} aria-label="Categoria financeira" data-categoria-financeira>
                  <option value="">{d.categoriaNome} (nova)</option>
                  {cats?.ativas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </Select>
              </label>
            )}
            {podeAntecipar && (
              <div className="space-y-2" data-antecipar-na-aprovacao>
                <label className="flex items-center gap-2 text-sm font-medium text-ink min-h-[44px]">
                  <input type="checkbox" checked={antecipar} onChange={(e) => setAntecipar(e.target.checked)} data-marcar-antecipar /> Antecipar este reembolso
                </label>
                {antecipar && (
                  <>
                    <label className="block space-y-1"><span className="text-sm font-semibold text-ink">Pagar em</span>
                      <InputData value={dia} onChange={setDia} aria-label="Data do reembolso antecipado" />
                    </label>
                    <label className="block space-y-1"><span className="text-sm font-semibold text-ink">Motivo</span>
                      <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} rows={2} aria-label="Motivo da antecipação" data-motivo-antecipar />
                    </label>
                  </>
                )}
              </div>
            )}
          </>
        ) : (
          <p className="text-sm text-ink-muted" data-sem-reembolso>Paga pela empresa: fica registrada como custo{d.os ? ` da ${d.os.numero}` : ""}, sem conta a pagar.</p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button onClick={aprovar} loading={salvando} disabled={antecipar && motivo.trim().length < 3} data-confirmar-aprovar>Aprovar</Button>
        </div>
      </div>
    </Modal>
  );
}

/** Antecipar o reembolso de uma aprovada (a conta ainda não paga): sai do grupo para uma conta própria. */
function ModalAntecipar({ d, onFechar, onFeito }: { d: DespesaEscritorio; onFechar: () => void; onFeito: () => void }) {
  const [dia, setDia] = useState(chaveHojeBR());
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const ok = motivo.trim().length >= 3 && !!dia;
  async function antecipar() {
    setSalvando(true);
    const erro = await enviar(`/api/despesas-campo/${d.id}/antecipar`, { dia, motivo: motivo.trim() });
    setSalvando(false);
    if (erro) { toast(erro, "erro"); return; }
    toast(`Reembolso antecipado para ${dataBR(dia)}. O colaborador vê no app.`);
    onFeito();
  }
  return (
    <Modal aberto titulo="Antecipar este reembolso" onFechar={onFechar} tamanho="sm">
      <div className="space-y-4" data-modal-antecipar>
        <p className="text-sm text-ink">{d.colaborador} · {d.categoriaNome} · <span className="font-semibold">{formatarMoeda(d.valor)}</span>
          {d.reembolso?.dia && <span className="text-ink-muted"> · previsto para {dataBR(d.reembolso.dia)}</span>}</p>
        <p className="text-sm text-ink-muted">Sai da conta do colaborador para uma conta própria, na data escolhida.</p>
        <label className="block space-y-1"><span className="text-sm font-semibold text-ink">Pagar em</span>
          <InputData value={dia} onChange={setDia} aria-label="Data do reembolso antecipado" />
        </label>
        <label className="block space-y-1"><span className="text-sm font-semibold text-ink">Motivo</span>
          <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} rows={2} aria-label="Motivo da antecipação" data-motivo-antecipar />
        </label>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button onClick={antecipar} loading={salvando} disabled={!ok} data-confirmar-antecipar>Antecipar</Button>
        </div>
      </div>
    </Modal>
  );
}

function ModalRecusarMassa({ total, salvando, onFechar, onRecusar }: { total: number; salvando: boolean; onFechar: () => void; onRecusar: (motivo: string) => void }) {
  const [motivo, setMotivo] = useState("");
  return (
    <Modal aberto titulo={`Recusar ${total} ${total === 1 ? "despesa" : "despesas"}`} onFechar={onFechar} tamanho="sm">
      <div className="space-y-4" data-modal-recusar-massa>
        <p className="text-sm text-ink-muted">O mesmo motivo vai para todas (o colaborador vê no app).</p>
        <label className="block space-y-1"><span className="text-sm font-semibold text-ink">Motivo</span>
          <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} rows={3} aria-label="Motivo da recusa" />
        </label>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button variant="danger" onClick={() => onRecusar(motivo.trim())} loading={salvando} disabled={motivo.trim().length < 3} data-confirmar-recusar-massa>Recusar</Button>
        </div>
      </div>
    </Modal>
  );
}

function ModalRecusar({ d, onFechar, onFeito }: { d: DespesaEscritorio; onFechar: () => void; onFeito: () => void }) {
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const ok = motivo.trim().length >= 3;
  async function recusar() {
    setSalvando(true);
    const erro = await enviar(`/api/despesas-campo/${d.id}/recusar`, { motivo: motivo.trim() });
    setSalvando(false);
    if (erro) { toast(erro, "erro"); return; }
    toast("Recusada. O colaborador vê o motivo no app.");
    onFeito();
  }
  return (
    <Modal aberto titulo="Recusar despesa" onFechar={onFechar} tamanho="sm">
      <div className="space-y-4" data-modal-recusar>
        <p className="text-sm text-ink">{d.colaborador} · {d.categoriaNome} · <span className="font-semibold">{formatarMoeda(d.valor)}</span></p>
        <label className="block space-y-1">
          <span className="text-sm font-semibold text-ink">Motivo</span>
          <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} rows={3} aria-label="Motivo da recusa" data-motivo-recusa-campo />
        </label>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button variant="danger" onClick={recusar} loading={salvando} disabled={!ok} data-confirmar-recusar>Recusar</Button>
        </div>
      </div>
    </Modal>
  );
}

/** Cada categoria da despesa → a categoria financeira da conta de reembolso (padrão: a de mesmo nome). */
function ModalCategorias({ cats, onFechar, onSalvo }: { cats: Categorias; onFechar: () => void; onSalvo: () => void }) {
  const [mapa, setMapa] = useState<Record<string, string>>(
    Object.fromEntries(CATEGORIAS_DESPESA.map((c) => [c.id, cats.efetivas[c.id] ?? ""])),
  );
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    setSalvando(true);
    const limpo = Object.fromEntries(Object.entries(mapa).filter(([, v]) => v));
    const erro = await enviar("/api/despesas-campo/categorias", { mapa: limpo }, "PUT");
    setSalvando(false);
    if (erro) { toast(erro, "erro"); return; }
    toast("Categorias salvas.");
    onSalvo();
  }
  return (
    <Modal aberto titulo="Categorias das despesas de campo" onFechar={onFechar}>
      <div className="space-y-3" data-modal-categorias>
        {CATEGORIAS_DESPESA.map((c) => (
          <label key={c.id} className="grid grid-cols-1 sm:grid-cols-2 gap-1 sm:gap-3 sm:items-center">
            <span className="text-sm font-semibold text-ink">{c.nome}</span>
            <Select value={mapa[c.id]} onChange={(e) => setMapa((m) => ({ ...m, [c.id]: e.target.value }))} aria-label={`Categoria financeira de ${c.nome}`} data-mapa={c.id}>
              <option value="">{c.nome} (nova)</option>
              {cats.ativas.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
            </Select>
          </label>
        ))}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button onClick={salvar} loading={salvando} data-salvar-mapa>Salvar</Button>
        </div>
      </div>
    </Modal>
  );
}
