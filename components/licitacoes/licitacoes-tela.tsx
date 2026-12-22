"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, CheckSquare, ExternalLink, FileText, MoveRight, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { ItemMenu, MenuAcoes, SeparadorMenu } from "@/components/ui/menu-acoes";
import { confirmar, toast } from "@/components/ui/avisos";
import { ErroAoCarregar } from "@/components/cadastros/cadastro-padrao";
import { BotaoNovo, CabecalhoLista } from "@/components/listagem/cabecalho-lista";
import { CampoBusca } from "@/components/listagem/listagem-ui";
import { Campo, FormLicitacao, licitacaoVazia, valorParaCampo, type Pessoa, type ValoresLicitacao } from "@/components/licitacoes/form-licitacao";
import { formatarMoeda } from "@/lib/utils";
import {
  ETAPAS_ABERTAS, ETAPAS_ENCERRADAS, MOTIVOS, ROTULO_ETAPA, ROTULO_MOTIVO, proximaEtapa, sessaoNoCartao,
  type EtapaEncerrada, type ResumoEncerradas,
} from "@/lib/licitacoes/regras";
import type { LicitacaoLinha } from "@/lib/licitacoes/servidor";
import { LeituraLicitacao } from "@/components/licitacoes/leitura-licitacao";
import { DatasDoCartao, FormDataCritica, ListaDeDatas, type Cartao } from "@/components/licitacoes/datas-licitacao";
import { JANELA_PROXIMAS_DIAS, nomeDaData, situacaoData, type DataDoCartao } from "@/lib/licitacoes/datas";
import type { ItemData } from "@/lib/licitacoes/datas-servidor";

const TOM_RESULTADO: Record<EtapaEncerrada, TomStatus> = { GANHA: "ok", PERDIDA: "atrasado", DESISTIDA: "previsto" };
const dataBr = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "");

interface Dados { licitacoes: LicitacaoLinha[]; resumo?: ResumoEncerradas; pessoas: Pessoa[] }
type Aba = "abertas" | "datas" | "encerradas";
const ABAS: { id: Aba; rotulo: string }[] = [{ id: "abertas", rotulo: "Abertas" }, { id: "datas", rotulo: "Datas" }, { id: "encerradas", rotulo: "Encerradas" }];
interface DadosDatas { itens: ItemData[]; pessoas: Pessoa[]; cartoes: Cartao[] }

/** A data do cartão: a sessão como antes ("Hoje 14:00"); as outras com o nome ("Proposta · Amanhã") */
function pillDoCartao(p: DataDoCartao | null) {
  if (!p) return null;
  if (p.tipo === "SESSAO") return sessaoNoCartao(p.quando);
  const s = situacaoData(p.quando, p.temHora, { curto: true });
  return { texto: `${nomeDaData(p.tipo, p.descricao)} · ${s.texto}`, tom: s.tom };
}

/** Quantas datas a faixa "Próximas datas" mostra; o resto fica na aba Datas */
const MAX_NA_FAIXA = 5;

/** Os grupos da aba Datas */
function gruposDeDatas(itens: ItemData[]) {
  const g: { id: string; rotulo: string; itens: ItemData[] }[] = [
    { id: "passou", rotulo: "Passaram", itens: [] }, { id: "hoje", rotulo: "Hoje", itens: [] },
    { id: "semana", rotulo: `Próximos ${JANELA_PROXIMAS_DIAS} dias`, itens: [] }, { id: "depois", rotulo: "Depois", itens: [] },
  ];
  for (const i of itens) {
    const s = situacaoData(i.quando, i.temHora);
    g[s.passou ? 0 : s.dias === 0 ? 1 : s.dias <= JANELA_PROXIMAS_DIAS ? 2 : 3].itens.push(i);
  }
  return g.filter((x) => x.itens.length);
}
type Etapa = { tipo: "mover" | "reabrir"; l: LicitacaoLinha; etapa: string };
interface Encerrar { l: LicitacaoLinha; resultado: string; posicao: string; valorProposta: string; valorVencedor: string; vencedor: string; motivo: string; resultadoObs: string }

/**
 * Licitações (fase 1): o quadro das abertas por etapa (Triagem → Recurso) e a lista das encerradas (Ganha, Perdida,
 * Desistida) com o resumo. Cartão com cadastrar, alterar, mover, encerrar, reabrir e excluir.
 * PR C: as datas críticas — "Próximas datas" em cima do quadro, a aba Datas, e as datas de cada cartão (menu › Datas);
 * o cartão mostra a data mais próxima (ou a sessão).
 * CO-05: clicar no cartão (ou no número da encerrada) abre em leitura; alterar só pelo Editar. CO-09: um jeito só de
 * mudar de etapa, o "Mover", que já vem com a etapa seguinte escolhida (o antigo "Avançar para" fazia o mesmo).
 */
export function LicitacoesTela({ podeCriar, podeEditar, podeExcluir }: { podeCriar: boolean; podeEditar: boolean; podeExcluir: boolean }) {
  const [aba, setAba] = useState<Aba>("abertas");
  const encerradas = aba === "encerradas";
  const [proximas, setProximas] = useState<ItemData[]>([]);
  const [todasDatas, setTodasDatas] = useState<DadosDatas | null>(null);
  const [datasDe, setDatasDe] = useState<string | null>(null);
  const [novaData, setNovaData] = useState(false);
  const [dados, setDados] = useState<Dados | null>(null);
  const [erroLista, setErroLista] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [form, setForm] = useState<{ titulo: string; valores: ValoresLicitacao } | null>(null);
  const [vendo, setVendo] = useState<LicitacaoLinha | null>(null);
  const [etapa, setEtapa] = useState<Etapa | null>(null);
  const [encerrar, setEncerrar] = useState<Encerrar | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);

  // As datas: as próximas (o quadro) e todas (a aba Datas, com as pessoas e os cartões para "Nova data")
  const carregarDatas = useCallback(async () => {
    const r = await fetch(`/api/licitacoes/datas${aba === "datas" ? "?todas=1" : ""}`).catch(() => null);
    // O JSON também no erro: a mensagem da API ({ erro }) aparece na aba Datas
    const d = r ? await r.json().catch(() => null) : null;
    if (aba === "datas") {
      if (!r) { setErroLista("Erro de conexão: as datas não foram carregadas."); return; }
      if (!r.ok || !Array.isArray(d?.itens)) { setErroLista(d?.erro ?? "Não foi possível carregar as datas."); return; }
      setTodasDatas(d);
    } else setProximas(r?.ok && Array.isArray(d?.itens) ? d.itens : []);
  }, [aba]);

  const carregar = useCallback(async () => {
    setErroLista(null);
    if (aba === "datas") { await carregarDatas(); return; }
    void carregarDatas();
    const r = await fetch(`/api/licitacoes${encerradas ? "?encerradas=1" : ""}`).catch(() => null);
    const d = r ? await r.json().catch(() => null) : null;
    if (!r) { setDados(null); setErroLista("Erro de conexão: as licitações não foram carregadas."); return; }
    if (!r.ok || !Array.isArray(d?.licitacoes)) { setDados(null); setErroLista(d?.erro ?? "Não foi possível carregar as licitações."); return; }
    setDados(d);
  }, [aba, encerradas, carregarDatas]);
  useEffect(() => { setDados(null); setTodasDatas(null); void carregar(); }, [carregar]);
  // O toque no sino e nas Pendências: ?aba=datas (a aba) ou ?datas=<cartão> (as datas dele)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("aba") === "datas") setAba("datas");
    const id = q.get("datas");
    if (id) setDatasDe(id);
  }, []);
  const numeroDe = (id: string | null) => (id ? (dados?.licitacoes.find((l) => l.id === id) ?? todasDatas?.cartoes.find((c) => c.id === id))?.numero ?? "" : "");

  const filtradas = useMemo(() => {
    const t = texto.trim().toLowerCase();
    return (dados?.licitacoes ?? []).filter((l) => !t || [l.numero, l.orgao, l.objeto, l.responsavelNome ?? "", l.portal ?? ""].some((x) => x.toLowerCase().includes(t)));
  }, [dados, texto]);

  const novo = () => setForm({ titulo: "Nova licitação", valores: licitacaoVazia() });
  const editar = (l: LicitacaoLinha) => setForm({
    titulo: "Editar licitação",
    valores: {
      id: l.id, numero: l.numero, orgao: l.orgao, objeto: l.objeto, modalidade: l.modalidade ?? "", regulamento: l.regulamento ?? "",
      portal: l.portal ?? "", linkEdital: l.linkEdital ?? "", valorEstimado: valorParaCampo(l.valorEstimado), valorProposta: valorParaCampo(l.valorProposta),
      sessaoEm: l.sessaoEm ?? "", etapa: l.etapa, responsavelId: l.responsavelId ?? "", observacao: l.observacao ?? "", arquivoNome: l.arquivo?.nome ?? null,
    },
  });

  async function patch(id: string, corpo: Record<string, unknown>, msg: string, fechar: () => void) {
    setOcupado(true); setErros({});
    const r = await fetch(`/api/licitacoes/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }).catch(() => null);
    const d = await r?.json().catch(() => null);
    setOcupado(false);
    if (!r) { setErros({ geral: "Erro de conexão: nada foi salvo." }); return false; }
    if (!r.ok) { setErros({ geral: d?.erro ?? "Não foi possível salvar.", ...(d?.campos ?? {}) }); return false; }
    fechar(); toast(msg); await carregar(); return true;
  }
  const abrirEncerrar = (l: LicitacaoLinha) => { setErros({}); setEncerrar({ l, resultado: "", posicao: "", valorProposta: valorParaCampo(l.valorProposta), valorVencedor: "", vencedor: "", motivo: "", resultadoObs: "" }); };

  async function excluir(l: LicitacaoLinha) {
    const ok = await confirmar({ titulo: "Excluir licitação", mensagem: `Excluir "${l.numero}" e o edital anexado? Esta ação não pode ser desfeita.`, confirmarTexto: "Excluir", perigo: true });
    if (!ok) return;
    const r = await fetch(`/api/licitacoes/${l.id}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { toast((await r?.json().catch(() => null))?.erro ?? "Não foi possível excluir.", "erro"); return; }
    toast("Licitação excluída."); await carregar();
  }

  const menu = (l: LicitacaoLinha) => (
    <MenuAcoes rotulo={`Ações de ${l.numero}`}>
      {(fechar) => (
        <>
          {l.arquivo && <ItemMenu id="edital" icone={FileText} href={`/api/licitacoes/${l.id}/arquivo?inline=1`} novaAba>Ver o edital</ItemMenu>}
          {l.linkEdital && <ItemMenu id="link" icone={ExternalLink} href={l.linkEdital} novaAba>Abrir o link</ItemMenu>}
          <ItemMenu id="datas" icone={CalendarClock} onClick={() => { fechar(); setDatasDe(l.id); }}>Datas</ItemMenu>
          {podeEditar && <ItemMenu id="editar" icone={Pencil} onClick={() => { fechar(); editar(l); }}>Editar</ItemMenu>}
          {podeEditar && !encerradas && (
            <ItemMenu id="mover" icone={MoveRight} onClick={() => { fechar(); setErros({}); setEtapa({ tipo: "mover", l, etapa: proximaEtapa(l.etapa) ?? l.etapa }); }}>Mover</ItemMenu>
          )}
          {podeEditar && !encerradas && <ItemMenu id="encerrar" icone={CheckSquare} onClick={() => { fechar(); abrirEncerrar(l); }}>Encerrar</ItemMenu>}
          {podeEditar && encerradas && <ItemMenu id="reabrir" icone={RotateCcw} onClick={() => { fechar(); setErros({}); setEtapa({ tipo: "reabrir", l, etapa: "RECURSO" }); }}>Reabrir</ItemMenu>}
          {podeExcluir && (
            <>
              <SeparadorMenu />
              <ItemMenu id="excluir" icone={Trash2} perigo onClick={() => { fechar(); void excluir(l); }}>Excluir</ItemMenu>
            </>
          )}
        </>
      )}
    </MenuAcoes>
  );

  const valorDoCartao = (l: LicitacaoLinha) => (l.valorProposta ?? l.valorEstimado);

  return (
    <div className="space-y-4" data-licitacoes-tela>
      <CabecalhoLista
        titulo="Licitações" total={aba === "datas" ? todasDatas?.itens.length : dados ? filtradas.length : undefined}
        busca={aba !== "datas" ? <CampoBusca valor={texto} onChange={setTexto} placeholder="Pesquisar licitações" rotulo="Número, órgão, objeto, responsável ou portal" atalho={false} /> : null}
        novo={aba === "datas"
          ? podeEditar ? <BotaoNovo rotulo="Nova data" onClick={() => { if (todasDatas?.cartoes.length) setNovaData(true); else toast("Nenhuma licitação aberta para receber a data.", "erro"); }} dados={{ "data-nova-data-aba": "" }} /> : null
          : podeCriar ? <BotaoNovo rotulo="Nova licitação" onClick={novo} dados={{ "data-nova-licitacao": "" }} /> : null}
      />
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-surface-border bg-surface-card p-0.5" role="tablist">
          {ABAS.map((a) => (
            <button key={a.id} type="button" role="tab" aria-selected={aba === a.id} onClick={() => setAba(a.id)}
              className={`rounded-md px-3 py-1 text-sm ${aba === a.id ? "bg-surface-alt font-medium text-ink" : "text-ink-muted hover:text-ink"}`} data-aba={a.id}>
              {a.rotulo}
            </button>
          ))}
        </div>
      </div>

      {erroLista !== null && <ErroAoCarregar mensagem={erroLista} onTentar={() => void carregar()} />}

      {aba === "abertas" && proximas.length > 0 && (
        <section data-proximas-datas>
          <h2 className="mb-1 flex items-baseline gap-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Próximas datas <span className="font-normal normal-case">{JANELA_PROXIMAS_DIAS} dias</span>
            {proximas.length > MAX_NA_FAIXA && (
              <button type="button" className="ml-auto rounded font-medium normal-case tracking-normal text-acento hover:underline focus-visible:ring-2 focus-visible:ring-acento"
                onClick={() => setAba("datas")} data-ver-todas>
                Ver todas ({proximas.length})
              </button>
            )}
          </h2>
          <ListaDeDatas itens={proximas.slice(0, MAX_NA_FAIXA)} onAbrir={setDatasDe} podeEditar={podeEditar} onMudou={() => void carregar()} compacta />
        </section>
      )}

      {aba === "datas" && todasDatas && (
        !todasDatas.itens.length
          ? <p className="text-sm text-ink-muted" data-sem-datas>Nenhuma data pela frente.</p>
          : gruposDeDatas(todasDatas.itens).map((g) => (
            <section key={g.id} data-grupo-datas={g.id}>
              <h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">{g.rotulo} <span className="font-normal">{g.itens.length}</span></h2>
              <ListaDeDatas itens={g.itens} onAbrir={setDatasDe} podeEditar={podeEditar} onMudou={() => void carregar()} />
            </section>
          ))
      )}

      {dados && aba === "abertas" && (
        !dados.licitacoes.length
          ? <p className="text-sm text-ink-muted" data-sem-licitacoes>Nenhuma licitação aberta.</p>
          : (
            <div className="flex flex-col gap-3 md:flex-row md:overflow-x-auto md:pb-2" data-quadro>
              {ETAPAS_ABERTAS.map((e) => {
                const daEtapa = filtradas.filter((l) => l.etapa === e);
                return (
                  <section key={e} className={`flex-col gap-2 rounded-lg bg-surface-alt p-2 md:min-w-[10.5rem] md:flex-1 md:basis-0 ${daEtapa.length ? "flex" : "hidden md:flex"}`} data-coluna={e}>
                    <h2 className="flex items-center justify-between px-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                      {ROTULO_ETAPA[e]} <span className="font-normal">{daEtapa.length}</span>
                    </h2>
                    {daEtapa.map((l) => {
                      const s = pillDoCartao(l.proxima);
                      const valor = valorDoCartao(l);
                      return (
                        <article key={l.id} className="rounded-md border border-surface-border bg-surface-card p-2.5 text-sm shadow-sm" data-cartao={l.id}>
                          <div className="flex items-start gap-1">
                            <button type="button" className="min-w-0 flex-1 text-left focus-visible:ring-2 focus-visible:ring-acento rounded" onClick={() => setVendo(l)} data-abrir-licitacao={l.id}>
                              <span className="block font-medium text-ink" data-numero>{l.numero}</span>
                              <span className="line-clamp-2 text-xs text-ink-muted" title={l.orgao}>{l.orgao}</span>
                            </button>
                            {menu(l)}
                          </div>
                          <p className="mt-1 line-clamp-2 text-xs text-ink">{l.objeto}</p>
                          {(s || valor != null || l.responsavelNome) && (
                            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                              {s && <StatusPill tom={s.tom} tamanho="sm" className="max-w-full truncate" data-sessao>{s.texto}</StatusPill>}
                              {valor != null && <span>{formatarMoeda(valor)}</span>}
                              {l.responsavelNome && <span className="ml-auto truncate">{l.responsavelNome}</span>}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </section>
                );
              })}
            </div>
          )
      )}

      {dados && encerradas && (
        <>
          {dados.resumo && dados.resumo.total > 0 && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink" data-resumo>
              <span><b>{dados.resumo.ganhas}</b> {dados.resumo.ganhas === 1 ? "ganha" : "ganhas"}{dados.resumo.valorGanho > 0 && ` · ${formatarMoeda(dados.resumo.valorGanho)}`}</span>
              <span><b>{dados.resumo.perdidas}</b> {dados.resumo.perdidas === 1 ? "perdida" : "perdidas"}</span>
              <span><b>{dados.resumo.desistidas}</b> {dados.resumo.desistidas === 1 ? "desistida" : "desistidas"}</span>
            </div>
          )}
          {!filtradas.length
            ? <p className="text-sm text-ink-muted" data-sem-licitacoes>{texto ? "Nada encontrado." : "Nenhuma licitação encerrada."}</p>
            : (
              <ul className="divide-y divide-surface-border rounded-lg border border-surface-border bg-surface-card" data-encerradas>
                {filtradas.map((l) => (
                  <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2.5 text-sm" data-encerrada={l.id}>
                    <span className="min-w-0 flex-1 basis-full sm:basis-56">
                      <button type="button" className="rounded font-medium text-ink hover:underline focus-visible:ring-2 focus-visible:ring-acento" onClick={() => setVendo(l)} data-abrir-licitacao={l.id}>
                        {l.numero}
                      </button>
                      <span className="text-ink-muted"> · {l.orgao}</span>
                      <span className="block text-xs text-ink-muted">
                        {[
                          dataBr(l.encerradaEm),
                          l.posicao && `${l.posicao}º lugar`,
                          l.valorProposta != null && `nossa ${formatarMoeda(l.valorProposta)}`,
                          l.vencedor && `vencedor ${l.vencedor}`,
                          l.valorVencedor != null && formatarMoeda(l.valorVencedor),
                          l.motivo && ROTULO_MOTIVO[l.motivo as keyof typeof ROTULO_MOTIVO],
                        ].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <span className="ml-auto flex items-center gap-1">
                      <StatusPill tom={TOM_RESULTADO[l.etapa as EtapaEncerrada] ?? "previsto"} tamanho="sm" className="mr-1" data-resultado={l.etapa}>
                        {ROTULO_ETAPA[l.etapa as EtapaEncerrada]}
                      </StatusPill>
                      {menu(l)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
        </>
      )}

      <Modal aberto={!!datasDe} onFechar={() => setDatasDe(null)} titulo={`Datas ${numeroDe(datasDe)}`.trim()} tamanho="md">
        {datasDe && <DatasDoCartao licitacaoId={datasDe} podeEditar={podeEditar} onMudou={() => void carregar()} />}
      </Modal>

      <Modal aberto={novaData} onFechar={() => setNovaData(false)} titulo="Nova data" tamanho="md">
        {novaData && todasDatas && (
          <FormDataCritica cartoes={todasDatas.cartoes} pessoas={todasDatas.pessoas}
            onSalvo={async () => { setNovaData(false); toast("Data cadastrada."); await carregar(); }} onCancelar={() => setNovaData(false)} />
        )}
      </Modal>

      <Modal aberto={!!vendo} onFechar={() => setVendo(null)} titulo={`Licitação ${vendo?.numero ?? ""}`.trim()} tamanho="lg">
        {vendo && (
          <LeituraLicitacao l={vendo} podeEditar={podeEditar} onFechar={() => setVendo(null)}
            onEditar={() => { const l = vendo; setVendo(null); editar(l); }} />
        )}
      </Modal>

      <Modal aberto={!!form} onFechar={() => setForm(null)} titulo={form?.titulo ?? ""} tamanho="lg">
        {form && dados && (
          <FormLicitacao inicial={form.valores} pessoas={dados.pessoas}
            onSalvo={async () => { const msg = form.valores.id ? "Licitação salva." : "Licitação cadastrada."; setForm(null); toast(msg); await carregar(); }}
            onCancelar={() => setForm(null)} />
        )}
      </Modal>

      <Modal aberto={!!etapa} onFechar={() => setEtapa(null)} titulo={etapa?.tipo === "reabrir" ? `Reabrir ${etapa.l.numero}` : `Mover ${etapa?.l.numero ?? ""}`} tamanho="sm">
        {etapa && (
          <div className="space-y-3" data-form-etapa>
            <Campo rotulo={etapa.tipo === "reabrir" ? "Voltar para" : "Etapa"} erro={erros.etapa}>
              <Select value={etapa.etapa} onChange={(e) => setEtapa({ ...etapa, etapa: e.target.value })} data-campo-etapa-destino>
                {ETAPAS_ABERTAS.map((e) => <option key={e} value={e}>{ROTULO_ETAPA[e]}</option>)}
              </Select>
            </Campo>
            {etapa.tipo === "reabrir" && <p className="text-xs text-ink-muted">O resultado gravado é apagado.</p>}
            {erros.geral && <p role="alert" className="text-sm text-atrasado-texto">{erros.geral}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setEtapa(null)} disabled={ocupado}>Cancelar</Button>
              <Button size="sm" loading={ocupado} data-salvar-etapa
                onClick={() => void patch(etapa.l.id, { acao: etapa.tipo, etapa: etapa.etapa }, etapa.tipo === "reabrir" ? "Licitação reaberta." : "Licitação movida.", () => setEtapa(null))}>
                {etapa.tipo === "reabrir" ? "Reabrir" : "Mover"}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal aberto={!!encerrar} onFechar={() => setEncerrar(null)} titulo={`Encerrar ${encerrar?.l.numero ?? ""}`} tamanho="md">
        {encerrar && (
          <div className="space-y-3" data-form-encerrar>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Resultado">
              {ETAPAS_ENCERRADAS.map((r) => (
                <button key={r} type="button" role="radio" aria-checked={encerrar.resultado === r} onClick={() => setEncerrar({ ...encerrar, resultado: r })}
                  className={`rounded-md border px-3 py-1.5 text-sm ${encerrar.resultado === r ? "border-acento bg-surface-alt font-medium text-ink" : "border-surface-border text-ink-muted hover:text-ink"}`} data-resultado-opcao={r}>
                  {ROTULO_ETAPA[r]}
                </button>
              ))}
            </div>
            {erros.resultado && <p role="alert" className="text-xs text-atrasado-texto">{erros.resultado}</p>}
            {encerrar.resultado && (
              <div className="grid gap-3 sm:grid-cols-2">
                {encerrar.resultado !== "DESISTIDA" && (
                  <>
                    <Campo rotulo="Nossa posição" erro={erros.posicao}>
                      <Input value={encerrar.posicao} onChange={(e) => setEncerrar({ ...encerrar, posicao: e.target.value.replace(/\D/g, "") })} inputMode="numeric" placeholder="Opcional" data-campo-posicao />
                    </Campo>
                    <Campo rotulo="Valor da proposta" erro={erros.valorProposta}>
                      <Input value={encerrar.valorProposta} onChange={(e) => setEncerrar({ ...encerrar, valorProposta: e.target.value.replace(/[^\d.,]/g, "") })} inputMode="decimal" placeholder="0,00" />
                    </Campo>
                  </>
                )}
                {encerrar.resultado === "PERDIDA" && (
                  <>
                    <Campo rotulo="Vencedor" erro={erros.vencedor}>
                      <Input value={encerrar.vencedor} onChange={(e) => setEncerrar({ ...encerrar, vencedor: e.target.value })} maxLength={200} placeholder="Opcional" data-campo-vencedor />
                    </Campo>
                    <Campo rotulo="Valor do vencedor" erro={erros.valorVencedor}>
                      <Input value={encerrar.valorVencedor} onChange={(e) => setEncerrar({ ...encerrar, valorVencedor: e.target.value.replace(/[^\d.,]/g, "") })} inputMode="decimal" placeholder="0,00" />
                    </Campo>
                  </>
                )}
                {encerrar.resultado !== "GANHA" && (
                  <Campo rotulo="Motivo" erro={erros.motivo} className="sm:col-span-2">
                    <Select value={encerrar.motivo} onChange={(e) => setEncerrar({ ...encerrar, motivo: e.target.value })} placeholder={encerrar.resultado === "PERDIDA" ? "Escolha" : "Opcional"} data-campo-motivo>
                      {MOTIVOS.map((m) => <option key={m} value={m}>{ROTULO_MOTIVO[m]}</option>)}
                    </Select>
                  </Campo>
                )}
                <Campo rotulo="Observação" erro={erros.resultadoObs} className="sm:col-span-2">
                  <Input value={encerrar.resultadoObs} onChange={(e) => setEncerrar({ ...encerrar, resultadoObs: e.target.value })} maxLength={500} placeholder="Opcional" />
                </Campo>
              </div>
            )}
            {erros.geral && <p role="alert" className="text-sm text-atrasado-texto" data-erro-encerrar>{erros.geral}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setEncerrar(null)} disabled={ocupado}>Cancelar</Button>
              <Button size="sm" loading={ocupado} disabled={!encerrar.resultado} data-salvar-encerrar
                onClick={() => {
                  const { l, ...resto } = encerrar;
                  void patch(l.id, { acao: "encerrar", ...resto }, "Licitação encerrada.", () => setEncerrar(null));
                }}>
                Encerrar
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
