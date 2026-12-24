"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { createPortal } from "react-dom";
import { BadgeCheck, ExternalLink, Send, ShieldAlert, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { FormField } from "@/components/ui/form-field";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { StatusPill } from "@/components/ui/status-pill";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/avisos";
import { ErroAoCarregar, PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { Skeleton } from "@/components/ui/skeleton";
import { CabecalhoLista } from "@/components/listagem/cabecalho-lista";
import { CampoBusca } from "@/components/listagem/listagem-ui";
import { CheckboxSelecao, CheckboxSelecaoPaginaComMenu, SelecaoLinhasProvider, useSelecaoLinhas } from "@/components/listagem/selecao-linhas";
import { TabelaPro, type ColunaPro, type LinhaPro } from "@/components/listagem/tabela-pro";
import { semAcento } from "@/lib/listagem";
import { chaveDiaBR, horaBR } from "@/lib/fuso";
import { dataBR } from "@/lib/pmoc";
import { PLANILHA } from "@/lib/planilha";
import { plural } from "@/lib/texto/plural";
import { listaDeMudancas } from "@/lib/pmoc-aprovacao-conteudo";
import { tituloCompetencia } from "@/lib/pmoc-relatorio-mensal";
import { aprovavel, entraNoLote, FILTROS_DA_MESA, mesInicial, passaNoFiltro, pendente, ROTULO_SITUACAO_MES, type FiltroDaMesa, type LinhaDaMesa, type SituacaoDoMes } from "@/lib/pmoc-mesa-rt";

const AJUDA = "Os meses encerrados de todos os planos: o que falta o responsável técnico aprovar, o que ele devolveu e o que mudou depois da aprovação. A aprovação é opcional e não substitui a assinatura.";
const TOM: Record<SituacaoDoMes, "previsto" | "atrasado" | "atencao" | "ok"> = { PARA_APROVAR: "previsto", DEVOLVIDO: "atrasado", ALTERADO: "atencao", APROVADO: "ok" };
const TODOS = "todos";
const quando = (iso: string) => `${dataBR(chaveDiaBR(iso))} às ${horaBR(iso)}`;
const urlPdf = (l: LinhaDaMesa) => `/api/pmocs/${l.pmocId}/relatorio-mensal?mes=${l.mes}&inline=1`;
const realizadas = (l: LinhaDaMesa) => (l.total ? `${l.realizadas} de ${l.total}` : "–");

/** O que a linha tem de diferente, numa frase */
function observacao(l: LinhaDaMesa): string {
  if (l.situacao === "DEVOLVIDO") return l.devolucao!.motivo.texto;
  if (l.situacao === "ALTERADO") return l.alterado!.titulo;
  if (l.devolucao?.resposta) return `Reenviado${l.devolucao.resposta.texto ? `: ${l.devolucao.resposta.texto}` : "."}`;
  return l.motivos.join("; ");
}

async function pedir(url: string, method: string, corpo: unknown): Promise<string | null> {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }).catch(() => null);
  if (r?.ok) return null;
  return (await r?.json().catch(() => null))?.erro ?? "Sem conexão. Tente de novo.";
}
const aprovarLinha = (l: LinhaDaMesa) => pedir(`/api/pmocs/${l.pmocId}/aprovacao`, "POST", { mes: l.mes });

/**
 * A mesa do RT: numa tela só, os meses encerrados de todos os clientes. O RT vê os planos dele, abre o mês, aprova (um
 * ou vários) ou devolve com o motivo; o escritório vê todos, corrige o devolvido e reenvia.
 */
export function MesaRt({ podeEditar }: { podeEditar: boolean }) {
  const [dados, setDados] = useState<{ souRt: boolean; linhas: LinhaDaMesa[] } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const sp = useSearchParams(); // o toque da Pendência chega já filtrado (?mes=todos&situacao=DEVOLVIDO)
  const [mes, setMes] = useState(sp.get("mes") ?? "");
  const [filtro, setFiltro] = useState<FiltroDaMesa>(FILTROS_DA_MESA.find((f) => f.value === sp.get("situacao"))?.value ?? "PENDENTES");
  const [rt, setRt] = useState("");
  const [texto, setTexto] = useState("");
  const [aberta, setAberta] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setErro(null);
    const r = await fetch("/api/pmocs/aprovacoes", { cache: "no-store" }).catch(() => null);
    const d = r ? await r.json().catch(() => null) : null;
    if (!r?.ok || !Array.isArray(d?.linhas)) { setErro(d?.erro ?? "Sem conexão. Tente de novo."); return; }
    setDados(d);
    setMes((m) => (m === TODOS || d.linhas.some((l: LinhaDaMesa) => l.mes === m) ? m : mesInicial(d.linhas)));
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const linhas = useMemo(() => dados?.linhas ?? [], [dados]);
  const meses = useMemo(() => [...new Set(linhas.map((l) => l.mes))].sort().reverse(), [linhas]);
  const rts = useMemo(() => [...new Map(linhas.flatMap((l) => (l.rtId ? [[l.rtId, l.rt ?? "RT"] as const] : [])))].sort((a, b) => a[1].localeCompare(b[1])), [linhas]);
  const pendentesDe = (m: string) => linhas.filter((l) => l.mes === m && (!rt || l.rtId === rt) && pendente(l)).length;
  const deOutros = meses.filter((m) => m !== mes).reduce((n, m) => n + pendentesDe(m), 0);
  const doRecorte = useMemo(() => {
    const t = semAcento(texto.trim());
    return linhas.filter((l) => (mes === TODOS || l.mes === mes) && (!rt || l.rtId === rt) && (!t || semAcento(`${l.cliente} ${l.plano} ${l.local}`).includes(t)));
  }, [linhas, mes, rt, texto]);
  const visiveis = doRecorte.filter((l) => passaNoFiltro(l, filtro));
  const comRt = !dados?.souRt && rts.length > 0;
  const comSelecao = visiveis.some(entraNoLote);
  const linhaAberta = linhas.find((l) => l.id === aberta) ?? null;

  const colunas: ColunaPro[] = [
    ...(comSelecao ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 56, cabecalho: <CheckboxSelecaoPaginaComMenu />, classe: "pl-3" }] : []),
    { id: "cliente", titulo: "Cliente", obrigatoria: true, minimo: 180, classe: "truncate" },
    { id: "local", titulo: "Local", minimo: 110, largura: 150, classe: "truncate", saiSemEspaco: 1 },
    ...(mes === TODOS ? [{ id: "mes", titulo: "Mês", largura: 150 }] : []),
    { id: "situacao", titulo: "Situação", largura: 124 },
    { id: "realizadas", titulo: "Realizadas", largura: 104, alinhar: "centro" as const },
    { id: "observacao", titulo: "Observação", minimo: 240, classe: "truncate" },
    ...(comRt ? [{ id: "rt", titulo: "Responsável técnico", largura: 160, classe: "truncate" }] : []),
    { id: "pdf", titulo: "PDF", fixa: true, semTitulo: true, largura: 84, alinhar: "direita" as const },
  ];
  const limpar = () => { setFiltro("TODAS"); setTexto(""); setRt(""); };

  return (
    <SelecaoLinhasProvider idsPagina={visiveis.filter(entraNoLote).map((l) => l.id)}>
      <div className="space-y-3" data-mesa-rt>
        <CabecalhoLista
          titulo="Aprovações do RT" voltar="/pmoc" total={dados ? visiveis.length : undefined} ajuda={<Dica texto={AJUDA} rotulo="Aprovações do RT" lado="direita" />}
          busca={<CampoBusca valor={texto} onChange={setTexto} placeholder="Pesquisar cliente ou local" rotulo="Pesquisar cliente, plano ou local" atalho={false} />}
        />
        {linhas.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-sm" data-filtros-mesa>
            <Select value={mes} onChange={(e) => setMes(e.target.value)} className="w-full sm:w-64" aria-label="Mês" data-mes-da-mesa>
              {meses.map((m) => <option key={m} value={m}>{tituloCompetencia(m)}{pendentesDe(m) ? ` (${pendentesDe(m)})` : ""}</option>)}
              <option value={TODOS}>Todos os meses</option>
            </Select>
            <Select value={filtro} onChange={(e) => setFiltro(e.target.value as FiltroDaMesa)} className="w-full sm:w-52" aria-label="Situação" data-situacao-da-mesa>
              {FILTROS_DA_MESA.map((f) => <option key={f.value} value={f.value}>{f.label} ({doRecorte.filter((l) => passaNoFiltro(l, f.value)).length})</option>)}
            </Select>
            {comRt && (
              <Select value={rt} onChange={(e) => setRt(e.target.value)} className="w-full sm:w-60" aria-label="Responsável técnico" data-rt-da-mesa>
                <option value="">Todos os RTs</option>
                {rts.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
              </Select>
            )}
            {mes !== TODOS && deOutros > 0 && (
              <button type="button" onClick={() => { setMes(TODOS); setFiltro("PENDENTES"); }} className="min-h-11 sm:min-h-9 px-1 font-semibold text-atencao-texto underline" data-outros-meses={deOutros}>
                {plural(deOutros, "pendente em outros meses", "pendentes em outros meses")}
              </button>
            )}
          </div>
        )}

        {erro !== null && <ErroAoCarregar oque="os meses" motivo={erro} onTentar={() => void carregar()} />}
        {!dados && erro === null && <div className="card p-4 space-y-3" aria-busy="true" aria-label="Carregando">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-8" />)}</div>}
        {dados && !visiveis.length && (
          <div className="card">
            {!linhas.length ? <PrimeiraVez frase="Nenhum mês encerrado nos planos publicados." />
              : filtro === "PENDENTES" && !texto.trim() && !rt ? <SemResultado frase={mes === TODOS ? "Nenhuma aprovação pendente." : `Nenhuma aprovação pendente em ${tituloCompetencia(mes).toLowerCase()}.`} onLimpar={limpar} />
              : <SemResultado busca={texto.trim()} onLimpar={limpar} />}
          </div>
        )}
        {visiveis.length > 0 && (
          <div className="card overflow-hidden"><TabelaPro
            tela="pmoc-mesa-rt" colunas={colunas} atributos={{ "data-tabela-mesa": true }} barra={<span>{plural(visiveis.length, "mês", "meses")}</span>}
            linhas={visiveis.map((l): LinhaPro => ({
              id: l.id, aoAbrir: () => setAberta(l.id), atributos: { "data-mesa-linha": l.id, "data-mesa-situacao": l.situacao },
              titulos: { cliente: `${l.cliente} · ${l.plano}`, local: l.local, observacao: observacao(l) },
              celulas: {
                ...(comSelecao ? { sel: entraNoLote(l) ? <CheckboxSelecao id={l.id} rotulo={`${l.cliente}, ${tituloCompetencia(l.mes)}`} /> : null } : {}),
                cliente: <span className={PLANILHA.nome}>{l.cliente}</span>,
                local: <span className={PLANILHA.apagado}>{l.local}</span>,
                ...(mes === TODOS ? { mes: tituloCompetencia(l.mes) } : {}),
                situacao: <StatusPill tom={TOM[l.situacao]} tamanho="sm">{ROTULO_SITUACAO_MES[l.situacao]}</StatusPill>,
                realizadas: <span className="tabular-nums">{realizadas(l)}</span>,
                observacao: <span className={PLANILHA.apagado}>{observacao(l) || "–"}</span>,
                ...(comRt ? { rt: <span className={PLANILHA.apagado}>{l.rt ?? "Sem RT"}</span> } : {}),
                pdf: <LinkPdf l={l} />,
              },
            }))}
            cartoes={
              <ul className="divide-y divide-surface-border" data-cartoes-mesa>
                {visiveis.map((l) => (
                  <li key={l.id} className="flex items-start gap-2 p-3" data-mesa-cartao={l.id}>
                    {entraNoLote(l) && <CheckboxSelecao id={l.id} rotulo={`${l.cliente}, ${tituloCompetencia(l.mes)}`} className="shrink-0" />}
                    <button type="button" onClick={() => setAberta(l.id)} className="min-w-0 flex-1 text-left text-sm space-y-1">
                      <span className="flex items-start justify-between gap-2"><span className="font-semibold text-ink">{l.cliente}</span><StatusPill tom={TOM[l.situacao]} tamanho="sm">{ROTULO_SITUACAO_MES[l.situacao]}</StatusPill></span>
                      <span className="block text-xs text-ink-muted">{[mes === TODOS ? tituloCompetencia(l.mes) : "", l.local, l.total ? `${realizadas(l)} realizadas` : ""].filter(Boolean).join(" · ")}</span>
                      {observacao(l) && <span className="block text-xs text-ink-muted line-clamp-2">{observacao(l)}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            }
          /></div>
        )}
      </div>
      <BarraDaMesa linhas={visiveis} aoTerminar={carregar} />
      {linhaAberta && <JanelaDoMes key={linhaAberta.id} l={linhaAberta} podeEditar={podeEditar} onFechar={() => setAberta(null)} aoMudar={async () => { setAberta(null); await carregar(); }} />}
    </SelecaoLinhasProvider>
  );
}

function LinkPdf({ l }: { l: LinhaDaMesa }) {
  return (
    <a href={urlPdf(l)} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} data-pdf-do-mes className="inline-flex items-center gap-1 text-sm font-medium text-primary-600 hover:underline whitespace-nowrap">
      Ver PDF <ExternalLink className="w-3.5 h-3.5" aria-hidden />
    </a>
  );
}

/** Aprovar os marcados: a janela mostra, antes, o que não foi realizado em cada um. A falha de um não para os outros. */
function BarraDaMesa({ linhas, aoTerminar }: { linhas: LinhaDaMesa[]; aoTerminar: () => Promise<void> }) {
  const { selecionados, limpar } = useSelecaoLinhas();
  const [janela, setJanela] = useState(false);
  const [feitas, setFeitas] = useState<number | null>(null);
  const [falhas, setFalhas] = useState<{ l: LinhaDaMesa; motivo: string }[] | null>(null);
  const marcadas = linhas.filter((l) => selecionados.has(l.id) && entraNoLote(l));
  if (typeof document === "undefined") return null;
  const aplicando = feitas !== null, comFalta = marcadas.filter((l) => l.faltas.length > 0).length;
  const fechar = () => { if (aplicando) return; setJanela(false); if (falhas) { setFalhas(null); limpar(); void aoTerminar(); } };

  async function aprovar() {
    const ruins: { l: LinhaDaMesa; motivo: string }[] = [], fila = [...marcadas], total = fila.length;
    setFeitas(0);
    await Promise.all([1, 2, 3].map(async () => {
      for (let l = fila.shift(); l; l = fila.shift()) {
        const motivo = await aprovarLinha(l);
        if (motivo) ruins.push({ l, motivo });
        setFeitas((n) => (n ?? 0) + 1);
      }
    }));
    setFeitas(null);
    if (total > ruins.length) toast(`${plural(total - ruins.length, "mês aprovado", "meses aprovados")}.`);
    if (ruins.length) { setFalhas(ruins); return; }
    setJanela(false); limpar(); await aoTerminar();
  }

  return createPortal(
    <>
      {marcadas.length > 0 && (
        <div className="fixed z-40 inset-x-2 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 bottom-20 lg:bottom-6 sm:w-max" role="region" aria-label="Ações nos meses marcados" data-barra-mesa>
          <div className="rounded-card bg-white text-ink border border-surface-border shadow-elevated px-3 sm:px-4 py-2.5 flex items-center gap-2 sm:gap-3">
            <button type="button" onClick={limpar} className="alvo-44 p-1 rounded-md text-ink-muted hover:text-ink hover:bg-surface-page" aria-label="Limpar seleção" title="Limpar seleção"><X className="w-4 h-4" /></button>
            <p className="text-sm font-semibold tabular-nums whitespace-nowrap">{plural(marcadas.length, "marcado", "marcados")}</p>
            <Button size="sm" className="ml-auto whitespace-nowrap" onClick={() => setJanela(true)} data-aprovar-marcados><BadgeCheck className="w-4 h-4" aria-hidden /> Aprovar</Button>
          </div>
        </div>
      )}
      <Modal aberto={janela} onFechar={fechar} titulo="Aprovar os meses marcados" tamanho="lg">
        <div className="space-y-4 text-sm" data-janela-aprovar>
          {falhas ? (
            <ul className="space-y-1.5" data-falhas-aprovar>{falhas.map((f) => <li key={f.l.id}><span className="font-semibold text-ink">{f.l.cliente}</span> <span className="text-atrasado-texto">{f.motivo}</span></li>)}</ul>
          ) : (
            <>
              {comFalta > 0 && <p className="text-atencao-texto font-semibold" data-com-falta>{comFalta === 1 ? "1 mês tem manutenção não realizada" : `${comFalta} meses têm manutenção não realizada`}</p>}
              <ul className="divide-y divide-surface-border rounded-lg border border-surface-border max-h-[45vh] overflow-y-auto">
                {marcadas.map((l) => (
                  <li key={l.id} className="px-3 py-2" data-vai-aprovar={l.id}>
                    <span className="sm:flex items-baseline justify-between gap-3"><span className="block font-semibold text-ink min-w-0">{l.cliente}</span><span className="block text-ink-muted tabular-nums sm:text-right sm:whitespace-nowrap">{tituloCompetencia(l.mes)} · {realizadas(l)}</span></span>
                    {l.faltas.length > 0 && <span className="block text-xs text-atencao-texto">{listaDeMudancas(l.faltas, 2).join("; ")}</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="flex justify-end gap-2 pt-2 border-t border-surface-border">
            <Button type="button" variant="secondary" onClick={fechar} disabled={aplicando}>{falhas ? "Fechar" : "Cancelar"}</Button>
            {!falhas && <Button type="button" onClick={aprovar} loading={aplicando} data-confirmar-aprovar>{aplicando ? `Aprovando ${feitas} de ${marcadas.length}` : <><BadgeCheck className="w-4 h-4" aria-hidden /> Aprovar {plural(marcadas.length, "mês", "meses")}</>}</Button>}
          </div>
        </div>
      </Modal>
    </>,
    document.body,
  );
}

function Lista({ itens, limite, ...dados }: { itens: string[]; limite: number } & Record<`data-${string}`, string>) {
  return <ul className="list-disc pl-5 space-y-0.5 break-words text-ink" {...dados}>{listaDeMudancas(itens, limite).map((x) => <li key={x}>{x}</li>)}</ul>;
}

/** Um mês de um plano: o que foi e o que não foi feito, o que mudou, a devolução, e as ações de quem abriu */
function JanelaDoMes({ l, podeEditar, onFechar, aoMudar }: { l: LinhaDaMesa; podeEditar: boolean; onFechar: () => void; aoMudar: () => Promise<void> }) {
  const [escrevendo, setEscrevendo] = useState<"devolver" | "reenviar" | null>(null);
  const [texto, setTexto] = useState("");
  const [salvando, setSalvando] = useState("");
  const [erro, setErro] = useState("");
  const mes = tituloCompetencia(l.mes), devolvido = l.situacao === "DEVOLVIDO";
  async function enviar(qual: string, feito: string, f: () => Promise<string | null>) {
    setErro(""); setSalvando(qual);
    const e = await f();
    setSalvando("");
    if (e) { setErro(e); return; }
    toast(feito); await aoMudar();
  }
  const aprovar = () => enviar("aprovar", `${mes} aprovado.`, () => aprovarLinha(l));
  const confirmar = () => (escrevendo === "devolver"
    ? enviar("texto", `${mes} devolvido.`, () => pedir(`/api/pmocs/${l.pmocId}/devolucao`, "POST", { mes: l.mes, motivo: texto }))
    : enviar("texto", `${mes} reenviado ao RT.`, () => pedir(`/api/pmocs/${l.pmocId}/devolucao`, "PUT", { mes: l.mes, resposta: texto })));

  return (
    <Modal aberto onFechar={onFechar} titulo={`${l.cliente} · ${mes}`} tamanho="lg">
      <div className="space-y-4 text-sm" data-janela-do-mes={l.id}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <StatusPill tom={TOM[l.situacao]}>{ROTULO_SITUACAO_MES[l.situacao]}</StatusPill>
          <Link href={`/pmoc/${l.pmocId}`} className="text-ink-muted underline hover:text-ink">{l.plano}</Link>
          <span className="text-ink-muted">{l.local}</span>
          <span className="ml-auto"><LinkPdf l={l} /></span>
        </div>
        {l.devolucao && (
          <div className="rounded-lg border border-surface-border px-3 py-2.5 space-y-2" data-devolucao-do-mes>
            {([["Devolvido", l.devolucao.motivo], ["Reenviado", l.devolucao.resposta]] as const).map(([rotulo, r]) => r && (
              <div key={rotulo}>
                <p className="text-xs text-ink-muted">{rotulo}{r.por ? ` por ${r.por}` : ""} em {quando(r.em)}</p>
                {r.texto && <p className="whitespace-pre-line break-words text-ink">{r.texto}</p>}
              </div>
            ))}
          </div>
        )}
        {l.alterado && (
          <div className="rounded-lg border border-atencao/30 bg-atencao-claro px-3 py-2.5 space-y-1" data-alterado-do-mes>
            <p className="font-semibold text-atencao-texto flex items-start gap-1.5"><ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> {l.alterado.titulo}</p>
            <Lista itens={l.alterado.mudancas} limite={12} />
          </div>
        )}
        <div className="space-y-1" data-resumo-do-mes>
          <p className="font-semibold text-ink">{l.total ? `${l.realizadas} de ${plural(l.total, "manutenção realizada", "manutenções realizadas")}` : "Nenhuma manutenção prevista neste mês"}{l.ocorrencias ? ` · ${plural(l.ocorrencias, "ocorrência", "ocorrências")}` : ""}</p>
          {l.faltas.length > 0 && <Lista itens={l.faltas} limite={12} data-faltas="" />}
        </div>
        {l.aprovacao && <p className="text-ink-muted flex items-start gap-1.5"><BadgeCheck className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> {l.aprovacao}</p>}
        {escrevendo && (
          <FormField label={escrevendo === "devolver" ? "Motivo da devolução" : "Resposta ao RT"} required={escrevendo === "devolver"}>
            <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} maxLength={1000} autoFocus aria-label={escrevendo === "devolver" ? "Motivo da devolução" : "Resposta ao RT"} data-texto-devolucao />
          </FormField>
        )}
        {erro && <p role="alert" className="text-atrasado-texto" data-erro-do-mes>{erro}</p>}
        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-surface-border">
          {escrevendo ? (
            <>
              <Button type="button" variant="secondary" onClick={() => { setEscrevendo(null); setTexto(""); setErro(""); }} disabled={!!salvando}>Cancelar</Button>
              <Button type="button" onClick={confirmar} loading={salvando === "texto"} disabled={escrevendo === "devolver" && texto.trim().length < 3} data-confirmar-devolucao>
                {escrevendo === "devolver" ? <><Undo2 className="w-4 h-4" aria-hidden /> Devolver</> : <><Send className="w-4 h-4" aria-hidden /> Reenviar ao RT</>}
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="secondary" onClick={onFechar} disabled={!!salvando}>Fechar</Button>
              {l.souRt && !devolvido && <Button type="button" variant="secondary" onClick={() => setEscrevendo("devolver")} disabled={!!salvando} data-devolver><Undo2 className="w-4 h-4" aria-hidden /> Devolver</Button>}
              {devolvido && podeEditar && !l.souRt && <Button type="button" onClick={() => setEscrevendo("reenviar")} disabled={!!salvando} data-reenviar><Send className="w-4 h-4" aria-hidden /> Reenviar ao RT</Button>}
              {aprovavel(l) && <Button type="button" onClick={aprovar} loading={salvando === "aprovar"} data-aprovar-o-mes><BadgeCheck className="w-4 h-4" aria-hidden /> {l.alterado ? "Aprovar de novo" : "Aprovar"}</Button>}
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
