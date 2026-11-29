"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, Ban, CheckCircle2, Copy, ExternalLink, FileText, Mail, MessageCircle, Plus, RefreshCw, Send, Settings2, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { StatusPill } from "@/components/ui/status-pill";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { confirmar, toast } from "@/components/ui/avisos";
import { abaPendente } from "@/components/orcamento/envio-proposta";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { cn, formatarData } from "@/lib/utils";
import { lerNumero, reais, textoNumero } from "@/lib/projetos/planilha";
import { LABEL_DOCUMENTO } from "@/lib/projetos/recebimento";
import {
  acumuladoAtual, LABEL_PERIODICIDADE, LABEL_SITUACAO_MEDICAO, MSG_QUANTIDADE_MEDICAO, msgPassaDe100, percentualDe, PERIODICIDADES, quantidadeDoPercentual,
  textoPeriodo, TOM_SITUACAO_MEDICAO, valorContratadoLinha, valorPeriodoLinha, valoresDaMedicao, type CanalEnvioMedicao, type Periodicidade,
} from "@/lib/projetos/medicao";
import type { MedicaoTela, MedicoesTela } from "@/lib/projetos/medicao-server";
import type { ProjetoTela } from "@/lib/projetos/servidor";

type Linha = MedicaoTela["linhas"][number];
type Modo = "QTD" | "PCT";
const EPS = 1e-6;
const r4 = (n: number) => Math.round(n * 10000) / 10000;
const quando = (iso: string | null) => (iso ? formatarData(iso, "dd/MM/yyyy HH:mm") : "");
const pct = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;

/** O erro da linha na tela (o servidor confere de novo ao salvar): negativa, ou passa do saldo do item */
function erroLinha(l: Linha, q: number | null): string | null {
  if (q === null || !Number.isFinite(q) || q < 0) return MSG_QUANTIDADE_MEDICAO;
  if (q > l.limite + EPS) return msgPassaDe100({ quantidadeContratada: l.limite, quantidadeAnterior: 0 }, l.unidade);
  return null;
}

/**
 * A aba Medições da obra (O-4, PR B): o resumo (contratado, medido, saldo, retido), a lista e a medição aberta —
 * a proposta pela execução, a quantidade (ou o %) do período de cada item, os valores, o boletim, o envio e a aprovação.
 * Emitir, enviar, aprovar e configurar pedem Projetos › Medições.
 */
export function ProjetoMedicoes({ projeto }: { projeto: ProjetoTela }) {
  const { pode } = usePermissoes();
  const podeMedir = projeto.ativo && pode("projetos", "medicoes");
  const base = `/api/projetos/${projeto.id}/medicoes`;
  const [dados, setDados] = useState<MedicoesTela | null>(null);
  const [erroCarga, setErroCarga] = useState("");
  const [aberta, setAberta] = useState<string | null>(null);
  const [nova, setNova] = useState(false);
  const [config, setConfig] = useState(false);

  const carregar = useCallback(async () => {
    const r = await fetch(base, { cache: "no-store" }).catch(() => null);
    if (r?.ok) { setDados(await r.json()); setErroCarga(""); } else setErroCarga("Não foi possível carregar as medições.");
  }, [base]);
  useEffect(() => { void carregar(); }, [carregar]);

  if (!dados) return <p className="text-sm text-ink-muted" data-medicoes-carregando>{erroCarga || "Carregando…"}</p>;
  if (aberta) return <MedicaoDetalhe base={base} medicaoId={aberta} podeMedir={podeMedir} onVoltar={() => { setAberta(null); void carregar(); }} onMudou={carregar} />;

  const r = dados.resumo;
  const cartoes: [string, string, string][] = [
    ["Contratado", reais(r.contratado), "contratado"], ["Medido", reais(r.medido), "medido"], ["A medir", reais(r.saldo), "saldo"],
    ...(r.entrada > 0 ? [["Entrada descontada", `${reais(r.descontoEntrada)} de ${reais(r.entrada)}`, "entrada"] as [string, string, string]] : []),
    ...(dados.config.retencaoPercentual !== null || r.retido > 0 ? [["Retido", reais(r.retido), "retido"] as [string, string, string]] : []),
  ];
  return (
    <div className="space-y-4" data-aba-medicoes>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3" data-resumo-medicoes>
        {cartoes.map(([rotulo, valor, k]) => (
          <div key={k} className="card p-3" data-resumo={k}>
            <p className="text-xs text-ink-muted">{rotulo}</p>
            <p className="text-base font-semibold text-ink tabular-nums break-words">{valor}</p>
          </div>
        ))}
      </div>
      <section className="card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink">Medições</h2>
          <div className="flex flex-wrap gap-2">
            {podeMedir && <Button variant="secondary" onClick={() => setConfig(true)} data-config-medicoes><Settings2 className="w-4 h-4" aria-hidden /> Configurar</Button>}
            {podeMedir && (
              <Button onClick={() => setNova(true)} disabled={!!dados.bloqueioNova} title={dados.bloqueioNova ?? undefined} data-nova-medicao>
                <Plus className="w-4 h-4" aria-hidden /> Nova medição
              </Button>
            )}
          </div>
        </div>
        {podeMedir && dados.bloqueioNova && <p className="text-xs text-ink-muted" data-bloqueio-nova>{dados.bloqueioNova}</p>}
        <p className="text-xs text-ink-muted" data-config-resumo>
          {LABEL_PERIODICIDADE[dados.config.periodicidade]}
          {dados.config.diasVencimento !== null && ` · vencimento ${dados.config.diasVencimento} dias após a aprovação`}
          {dados.config.retencaoPercentual !== null && ` · retenção ${textoNumero(dados.config.retencaoPercentual, 2)}%`}
          {dados.config.assinatura && " · aprovação com assinatura"}
        </p>
        {!dados.medicoes.length ? <p className="text-sm text-ink-muted border-t border-surface-border/60 pt-3" data-sem-medicoes>Nenhuma medição</p> : (
          <div className="text-sm" data-lista-medicoes>
            <div className="hidden sm:grid grid-cols-[7rem_1fr_10rem_8rem_8rem] gap-2 text-xs text-ink-muted font-medium pb-1">
              <span>Medição</span><span>Período</span><span>Situação</span><span className="text-right">Medido</span><span className="text-right">A faturar</span>
            </div>
            {dados.medicoes.map((m) => (
              <button key={m.id} type="button" onClick={() => setAberta(m.id)} data-medicao={m.numero}
                className="w-full text-left grid grid-cols-2 sm:grid-cols-[7rem_1fr_10rem_8rem_8rem] gap-x-2 gap-y-1 items-center border-t border-surface-border/60 py-2.5 hover:bg-surface-alt rounded">
                <span className="font-medium text-acento">{m.titulo}</span>
                <span className="text-ink-muted sm:text-ink text-right sm:text-left">{textoPeriodo(m.periodoInicio, m.periodoFim)}</span>
                <span><StatusPill tom={TOM_SITUACAO_MEDICAO[m.situacao]} tamanho="sm" data-situacao-medicao={m.situacao}>{LABEL_SITUACAO_MEDICAO[m.situacao]}</StatusPill></span>
                <span className="text-right tabular-nums text-ink-muted sm:text-ink"><span className="sm:hidden text-xs">Medido </span>{reais(m.valorBruto)}</span>
                <span className="col-span-2 sm:col-span-1 text-right tabular-nums font-medium"><span className="sm:hidden text-xs text-ink-muted font-normal">A faturar </span>{reais(m.valorLiquido)}</span>
              </button>
            ))}
          </div>
        )}
      </section>
      {nova && <NovaMedicao base={base} sugerido={dados.periodoSugerido} onFechar={() => setNova(false)} onCriada={(id) => { setNova(false); setAberta(id); }} />}
      {config && <ConfigMedicoes base={base} inicial={dados.config} onFechar={() => setConfig(false)} onSalvo={() => { setConfig(false); void carregar(); }} />}
    </div>
  );
}

/* ───────── nova medição ───────── */

function NovaMedicao({ base, sugerido, onFechar, onCriada }: { base: string; sugerido: { inicio: string; fim: string }; onFechar: () => void; onCriada: (id: string) => void }) {
  const [inicio, setInicio] = useState(sugerido.inicio);
  const [fim, setFim] = useState(sugerido.fim);
  const [salvando, setSalvando] = useState(false);
  const erros = useErrosDoFormulario();
  async function criar() {
    const e: Record<string, string> = {};
    if (!inicio) e.periodoInicio = "Informe o início do período.";
    if (!fim) e.periodoFim = "Informe o fim do período.";
    else if (inicio && fim < inicio) e.periodoFim = "O fim não pode ser antes do início.";
    if (!erros.validar(e)) return;
    setSalvando(true);
    try {
      const res = await fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ periodoInicio: inicio, periodoFim: fim }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) { erros.erroDaApi(d ?? {}, "Não foi possível criar a medição."); return; }
      toast(`Medição ${d.numero} criada.`);
      onCriada(d.id);
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }
  return (
    <Modal aberto onFechar={onFechar} titulo="Nova medição" tamanho="sm">
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-3" data-nova-medicao-dialogo>
          {erros.temErros && <ResumoDeErros />}
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Início" required name="periodoInicio" valor={inicio}><InputData value={inicio} onChange={setInicio} aria-label="Início do período" /></FormField>
            <FormField label="Fim" required name="periodoFim" valor={fim}><InputData value={fim} onChange={setFim} aria-label="Fim do período" /></FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
            <Button onClick={criar} loading={salvando} data-criar-medicao>Criar com a proposta</Button>
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}

/* ───────── configuração ───────── */

function ConfigMedicoes({ base, inicial, onFechar, onSalvo }: { base: string; inicial: MedicoesTela["config"]; onFechar: () => void; onSalvo: () => void }) {
  const [periodicidade, setPeriodicidade] = useState<Periodicidade>(inicial.periodicidade);
  const [dias, setDias] = useState(inicial.diasVencimento === null ? "" : String(inicial.diasVencimento));
  const [retencao, setRetencao] = useState(inicial.retencaoPercentual !== null);
  const [retPct, setRetPct] = useState(inicial.retencaoPercentual === null ? "" : textoNumero(inicial.retencaoPercentual, 2));
  const [assinatura, setAssinatura] = useState(inicial.assinatura);
  const [salvando, setSalvando] = useState(false);
  const erros = useErrosDoFormulario();
  async function salvar() {
    const e: Record<string, string> = {};
    const d = dias.trim() ? Number(dias) : null;
    if (d !== null && (!Number.isInteger(d) || d < 0 || d > 365)) e.diasVencimento = "Informe de 0 a 365 dias.";
    const p = lerNumero(retPct);
    if (retencao && (p === null || p <= 0 || p >= 100)) e.retencaoPercentual = "A retenção vai de 0,01% a 99,99%.";
    if (!erros.validar(e)) return;
    setSalvando(true);
    try {
      const res = await fetch(`${base}/config`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ periodicidade, diasVencimento: dias.trim() || null, retencao, retencaoPercentual: retencao ? retPct : null, assinatura }) });
      const r = await res.json().catch(() => null);
      if (!res.ok) { erros.erroDaApi(r ?? {}, "Não foi possível salvar."); return; }
      toast("Configuração das medições salva.");
      onSalvo();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }
  return (
    <Modal aberto onFechar={onFechar} titulo="Configurar medições" tamanho="sm">
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-3" data-config-dialogo>
          {erros.temErros && <ResumoDeErros />}
          <FormField label="Periodicidade" required name="periodicidade">
            <Select value={periodicidade} onChange={(e) => setPeriodicidade(e.target.value as Periodicidade)} aria-label="Periodicidade" data-campo-periodicidade>
              {PERIODICIDADES.map((p) => <option key={p} value={p}>{LABEL_PERIODICIDADE[p]}</option>)}
            </Select>
          </FormField>
          <FormField label="Vencimento após a aprovação (dias)" name="diasVencimento">
            <Input value={dias} onChange={(e) => { setDias(e.target.value); erros.limpar("diasVencimento"); }} inputMode="numeric" data-campo-dias-vencimento />
          </FormField>
          <ToggleSwitch checked={retencao} onChange={(v) => { setRetencao(v); erros.limpar("retencaoPercentual"); }} label="Retenção contratual" />
          {retencao && (
            <FormField label="Retenção (%)" required name="retencaoPercentual">
              <Input value={retPct} onChange={(e) => { setRetPct(e.target.value); erros.limpar("retencaoPercentual"); }} inputMode="decimal" data-campo-retencao />
            </FormField>
          )}
          <ToggleSwitch checked={assinatura} onChange={setAssinatura} label="Aprovação pelo link com assinatura" />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
            <Button onClick={salvar} loading={salvando} data-salvar-config>Salvar</Button>
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}

/* ───────── a medição aberta ───────── */

function MedicaoDetalhe({ base, medicaoId, podeMedir, onVoltar, onMudou }: { base: string; medicaoId: string; podeMedir: boolean; onVoltar: () => void; onMudou: () => void }) {
  const router = useRouter();
  const url = `${base}/${medicaoId}`;
  const [m, setM] = useState<MedicaoTela | null>(null);
  const [erroCarga, setErroCarga] = useState("");
  const [modo, setModo] = useState<Modo>("QTD");
  const [texto, setTexto] = useState<Record<string, string>>({});
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [obs, setObs] = useState("");
  const [sujo, setSujo] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [modal, setModal] = useState<"enviar" | "aprovar" | "recusar" | "cancelar" | null>(null);
  const erros = useErrosDoFormulario();

  const aplicar = useCallback((d: MedicaoTela, modoAtual?: Modo) => {
    const md = modoAtual ?? (d.base === "ETAPAS" ? "PCT" : "QTD");
    setM(d); setModo(md);
    setTexto(Object.fromEntries(d.linhas.map((l) => [l.id, paraTexto(l, l.quantidadePeriodo, md)])));
    setInicio(d.periodoInicio); setFim(d.periodoFim); setObs(d.observacao ?? ""); setSujo(false);
  }, []);
  const carregar = useCallback(async (modoAtual?: Modo) => {
    const r = await fetch(url, { cache: "no-store" }).catch(() => null);
    if (r?.ok) { aplicar(await r.json(), modoAtual); setErroCarga(""); } else setErroCarga("Não foi possível abrir a medição.");
  }, [url, aplicar]);
  useEffect(() => { void carregar(); }, [carregar]);

  const quantidade = useCallback((l: Linha): number | null => {
    const n = lerNumero(texto[l.id] ?? "");
    if (n === null) return (texto[l.id] ?? "").trim() === "" ? 0 : null;
    return modo === "PCT" ? quantidadeDoPercentual(n, l.quantidadeContratada) : r4(n);
  }, [texto, modo]);

  const calc = useMemo(() => {
    if (!m) return null;
    const linhas = m.linhas.map((l) => {
      const q = m.podeEditar ? quantidade(l) : l.quantidadePeriodo;
      const qp = q ?? 0;
      const linha = { quantidadeContratada: l.quantidadeContratada, valorUnitario: l.valorUnitario, quantidadeAnterior: l.quantidadeAnterior, quantidadePeriodo: qp };
      return { l, q, erro: m.podeEditar ? erroLinha(l, q) : null, acumulado: acumuladoAtual(linha), saldo: r4(l.quantidadeContratada - acumuladoAtual(linha)), valor: m.podeEditar ? valorPeriodoLinha(linha) : l.valorPeriodo };
    });
    const valores = m.calculo ? valoresDaMedicao({ brutoLinhas: linhas.map((x) => x.valor), ...m.calculo }) : m.valores;
    const capitulos: { nome: string | null; linhas: typeof linhas }[] = [];
    for (const x of linhas) {
      const ult = capitulos[capitulos.length - 1];
      if (ult && ult.nome === x.l.capitulo) ult.linhas.push(x); else capitulos.push({ nome: x.l.capitulo, linhas: [x] });
    }
    return { linhas, valores, capitulos, nErros: linhas.filter((x) => x.erro).length };
  }, [m, quantidade]);

  if (!m || !calc) return <p className="text-sm text-ink-muted">{erroCarga || "Carregando…"}</p>;

  function trocarModo(novo: Modo) {
    if (!m || novo === modo) return;
    setTexto(Object.fromEntries(m.linhas.map((l) => [l.id, paraTexto(l, quantidade(l) ?? 0, novo)])));
    setModo(novo);
  }
  const mexer = (id: string, v: string) => { setTexto((t) => ({ ...t, [id]: v })); setSujo(true); erros.limpar(`linha:${id}`); };

  async function chamar(rotulo: string, caminho: string, init: RequestInit, sucesso: string): Promise<boolean> {
    setOcupado(rotulo);
    try {
      const res = await fetch(caminho, init);
      const d = await res.json().catch(() => null);
      if (!res.ok) { erros.erroDaApi(d ?? {}, "Não foi possível concluir."); return false; }
      if (sucesso) toast(sucesso);
      return true;
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); return false; } finally { setOcupado(null); }
  }
  async function salvar(): Promise<boolean> {
    if (!m) return false;
    const e: Record<string, string> = {};
    if (!inicio) e.periodoInicio = "Informe o início do período.";
    if (!fim) e.periodoFim = "Informe o fim do período.";
    else if (inicio && fim < inicio) e.periodoFim = "O fim não pode ser antes do início.";
    for (const x of calc!.linhas) if (x.erro) e[`linha:${x.l.id}`] = x.erro;
    if (!erros.validar(e, calc!.nErros > 1 ? `${calc!.nErros} itens passam de 100%. Ajuste as quantidades.` : null)) return false;
    const ok = await chamar("salvar", url, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ periodoInicio: inicio, periodoFim: fim, observacao: obs || null, versao: m.versao, linhas: calc!.linhas.map((x) => ({ id: x.l.id, quantidadePeriodo: x.q ?? 0 })) }),
    }, "Medição salva.");
    if (ok) { await carregar(modo); onMudou(); }
    return ok;
  }
  async function refazer() {
    if (sujo && !(await confirmar({ titulo: "Refazer a proposta?", mensagem: "As quantidades digitadas e não salvas são trocadas pela proposta da execução.", confirmarTexto: "Refazer" }))) return;
    if (await chamar("refazer", `${url}/proposta`, { method: "POST" }, "Proposta refeita pela execução.")) await carregar(modo);
  }
  async function excluir() {
    if (!(await confirmar({ titulo: `Excluir a ${m!.titulo.toLowerCase()}?`, mensagem: "O rascunho e as quantidades saem da obra.", confirmarTexto: "Excluir", perigo: true }))) return;
    if (await chamar("excluir", url, { method: "DELETE" }, `${m!.titulo} excluída.`)) onVoltar();
  }
  async function abrirEnvio() {
    if (sujo && !(await salvar())) return;
    setModal("enviar");
  }
  const depois = async () => { setModal(null); await carregar(modo); onMudou(); router.refresh(); };

  const editar = podeMedir && m.podeEditar;
  const s = m.situacao;
  const v = calc.valores;
  const pdf = `${url}/boletim`;
  return (
    <ErrosDoFormulario valor={erros}>
      <div ref={erros.ref} className="space-y-4" data-medicao-aberta={m.numero}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button type="button" onClick={onVoltar} className="p-1.5 rounded hover:bg-surface-alt text-ink-muted" aria-label="Voltar às medições" data-voltar-medicoes><ArrowLeft className="w-4 h-4" aria-hidden /></button>
            <h2 className="text-base font-semibold text-ink">{m.titulo}</h2>
            <StatusPill tom={TOM_SITUACAO_MEDICAO[s]} data-situacao-aberta={s}>{LABEL_SITUACAO_MEDICAO[s]}</StatusPill>
          </div>
          <div className="flex flex-wrap gap-2" data-acoes-medicao>
            <a href={pdf} target="_blank" rel="noopener noreferrer" data-ver-boletim
              className="inline-flex items-center gap-1.5 text-sm border border-surface-border rounded-lg px-3 py-2 bg-white text-ink hover:bg-surface-alt font-medium"><FileText className="w-4 h-4" aria-hidden /> Boletim</a>
            {podeMedir && m.podeEditar && <Button variant="secondary" onClick={refazer} loading={ocupado === "refazer"} disabled={!!ocupado} data-refazer-proposta><RefreshCw className="w-4 h-4" aria-hidden /> Refazer proposta</Button>}
            {podeMedir && m.podeEditar && <Button variant="secondary" onClick={salvar} loading={ocupado === "salvar"} disabled={!sujo || !!ocupado} data-salvar-medicao>Salvar</Button>}
            {podeMedir && (s === "RASCUNHO" || s === "ENVIADA") && (
              <Button onClick={abrirEnvio} disabled={!!ocupado} data-enviar-medicao><Send className="w-4 h-4" aria-hidden /> {s === "ENVIADA" ? "Enviar de novo" : "Enviar ao cliente"}</Button>
            )}
            {podeMedir && (s === "RASCUNHO" || s === "ENVIADA") && <Button variant="success" onClick={async () => { if (!sujo || (await salvar())) setModal("aprovar"); }} disabled={!!ocupado} data-aprovar-medicao><CheckCircle2 className="w-4 h-4" aria-hidden /> Marcar como aprovada</Button>}
            {podeMedir && s === "ENVIADA" && <Button variant="secondary" onClick={() => setModal("recusar")} disabled={!!ocupado} data-recusar-medicao><Undo2 className="w-4 h-4" aria-hidden /> Registrar recusa</Button>}
            {podeMedir && m.podeExcluir && <Button variant="ghost" onClick={excluir} loading={ocupado === "excluir"} disabled={!!ocupado} data-excluir-medicao><Trash2 className="w-4 h-4" aria-hidden /> Excluir</Button>}
            {podeMedir && m.podeCancelar && s !== "RASCUNHO" && <Button variant="ghost" onClick={() => setModal("cancelar")} disabled={!!ocupado} data-cancelar-medicao><Ban className="w-4 h-4" aria-hidden /> Cancelar</Button>}
          </div>
        </div>

        {erros.temErros && <ResumoDeErros />}
        {s === "RASCUNHO" && m.recusaMotivo && (
          <p className="flex items-start gap-2 text-sm text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2" data-aviso-recusa>
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden /> Recusada em {quando(m.recusadaEm)}: {m.recusaMotivo}
          </p>
        )}
        {s === "CANCELADA" && (
          <p className="flex items-start gap-2 text-sm text-atrasado-texto bg-atrasado-claro border border-atrasado/20 rounded-lg px-3 py-2" data-aviso-cancelada>
            <Ban className="w-4 h-4 shrink-0 mt-0.5" aria-hidden /> Cancelada em {quando(m.canceladaEm)}: {m.cancelamentoMotivo}
          </p>
        )}
        {m.aprovadaEm && s !== "CANCELADA" && (
          <p className="flex items-start gap-2 text-sm text-ok-texto bg-ok-claro border border-ok/20 rounded-lg px-3 py-2" data-aviso-aprovada>
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden /> Aprovada {m.aprovadoPorNome ? `por ${m.aprovadoPorNome} ` : ""}em {quando(m.aprovadaEm)}{m.aprovacaoOrigem === "LINK" ? ", pelo link" : ", com documento do cliente"}
          </p>
        )}

        <section className="card p-4 space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            {editar ? (
              <div className="grid grid-cols-2 gap-3 w-full sm:w-auto">
                <FormField label="Início" required name="periodoInicio" valor={inicio}><InputData value={inicio} onChange={(x) => { setInicio(x); setSujo(true); }} aria-label="Início do período" /></FormField>
                <FormField label="Fim" required name="periodoFim" valor={fim}><InputData value={fim} onChange={(x) => { setFim(x); setSujo(true); }} aria-label="Fim do período" /></FormField>
              </div>
            ) : <p className="text-sm text-ink" data-periodo>Período {textoPeriodo(m.periodoInicio, m.periodoFim)}</p>}
            {editar && (
              <div className="inline-flex rounded-lg border border-surface-border overflow-hidden text-sm" role="group" aria-label="Medir em" data-modo-medicao>
                {(["QTD", "PCT"] as const).map((x) => (
                  <button key={x} type="button" onClick={() => trocarModo(x)} aria-pressed={modo === x} data-modo={x}
                    className={cn("px-3 py-1.5", modo === x ? "bg-acento text-white" : "bg-white text-ink hover:bg-surface-alt")}>{x === "QTD" ? "Quantidade" : "%"}</button>
                ))}
              </div>
            )}
          </div>

          <div className="text-sm" data-grade-medicao>
            <div className="hidden lg:grid grid-cols-[1fr_3rem_6rem_6rem_7rem_6rem_6rem_7.5rem] gap-2 text-xs text-ink-muted font-medium pb-1">
              <span>Item</span><span>Un.</span><span className="text-right">Contratado</span><span className="text-right">Anterior</span>
              <span className="text-right">{modo === "PCT" && editar ? "Período (%)" : "Período"}</span><span className="text-right">Acumulado</span><span className="text-right">Saldo</span><span className="text-right">Valor</span>
            </div>
            {calc.capitulos.map((c, ci) => (
              <div key={ci} data-capitulo={c.nome ?? ""}>
                {c.nome && <p className="pt-3 pb-1 text-xs font-semibold text-ink uppercase tracking-wide border-t border-surface-border">{c.nome}</p>}
                {c.linhas.map(({ l, erro, acumulado, saldo, valor }) => {
                  const rotulo = (t: string) => <span className="lg:hidden text-xs text-ink-muted">{t}</span>;
                  return (
                    <div key={l.id} className="grid grid-cols-2 lg:grid-cols-[1fr_3rem_6rem_6rem_7rem_6rem_6rem_7.5rem] gap-x-2 gap-y-1 items-start border-t border-surface-border/60 py-2" data-linha-medicao={l.id} data-erro={erro ? "1" : undefined}>
                      <span className="col-span-2 lg:col-span-1 min-w-0 text-ink"><span className="text-ink-muted tabular-nums">{l.codigo ? `${l.codigo} ` : ""}</span>{l.descricao}</span>
                      <span className="hidden lg:block text-ink-muted">{l.unidade}</span>
                      <span className="text-left lg:text-right tabular-nums">{rotulo("Contratado ")}{textoNumero(l.quantidadeContratada)}<span className="lg:hidden"> {l.unidade}</span></span>
                      <span className="text-right tabular-nums">{rotulo("Anterior ")}{textoNumero(l.quantidadeAnterior)}</span>
                      <div className="col-span-2 lg:col-span-1">
                        {editar ? (
                          <>
                            <label className="lg:hidden text-xs text-ink-muted" htmlFor={`q-${l.id}`}>{modo === "PCT" ? "Período (%)" : `Período (${l.unidade ?? "un."})`}</label>
                            <input id={`q-${l.id}`} value={texto[l.id] ?? ""} onChange={(e) => mexer(l.id, e.target.value)} inputMode="decimal" data-campo-quantidade={l.id}
                              aria-label={`Período, ${l.descricao}`} aria-invalid={!!erro || !!erros.erroDe(`linha:${l.id}`) || undefined}
                              className={cn("w-full rounded border bg-white px-2 py-1.5 text-sm text-right tabular-nums", erro || erros.erroDe(`linha:${l.id}`) ? "border-atrasado ring-1 ring-atrasado" : "border-surface-border")} />
                            {(erro || erros.erroDe(`linha:${l.id}`)) && <p className="text-xs text-atrasado-texto mt-0.5" role="alert" data-erro-linha={l.id}>{erro ?? erros.erroDe(`linha:${l.id}`)}</p>}
                          </>
                        ) : <span className="block text-right tabular-nums font-medium">{rotulo("Período ")}{textoNumero(l.quantidadePeriodo)}</span>}
                      </div>
                      <span className="text-left lg:text-right tabular-nums">{rotulo("Acumulado ")}{textoNumero(acumulado)} <span className="text-xs text-ink-muted">{pct(percentualDe(acumulado, l.quantidadeContratada))}</span></span>
                      <span className="text-right tabular-nums">{rotulo("Saldo ")}{textoNumero(Math.max(0, saldo))}</span>
                      <span className="col-span-2 lg:col-span-1 text-right tabular-nums font-medium" data-valor-linha={l.id}>{rotulo("Valor ")}{reais(valor)}<span className="block text-[11px] text-ink-muted font-normal">de {reais(valorContratadoLinha(l))}</span></span>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[1fr_20rem] gap-4 border-t border-surface-border pt-3">
            {editar ? (
              <FormField label="Observação" name="observacao"><Textarea value={obs} onChange={(e) => { setObs(e.target.value); setSujo(true); }} rows={3} maxLength={2000} data-campo-observacao /></FormField>
            ) : m.observacao ? <p className="text-sm text-ink whitespace-pre-line">{m.observacao}</p> : <span />}
            <dl className="text-sm space-y-1.5" data-valores-medicao>
              <div className="flex justify-between gap-3"><dt className="text-ink-muted">Medido no período</dt><dd className="tabular-nums" data-valor="bruto">{reais(v.valorBruto)}</dd></div>
              {v.descontoEntrada > 0 && <div className="flex justify-between gap-3"><dt className="text-ink-muted">Desconto da entrada</dt><dd className="tabular-nums" data-valor="entrada">- {reais(v.descontoEntrada)}</dd></div>}
              {v.retencaoPercentual !== null && <div className="flex justify-between gap-3"><dt className="text-ink-muted">Retenção ({textoNumero(v.retencaoPercentual, 2)}%)</dt><dd className="tabular-nums" data-valor="retencao">- {reais(v.retencaoValor)}</dd></div>}
              <div className="flex justify-between gap-3 border-t border-surface-border pt-1.5 font-semibold"><dt>A faturar</dt><dd className="tabular-nums" data-valor="liquido">{reais(v.valorLiquido)}</dd></div>
              {m.documentos && !sujo && <p className="text-xs text-ink-muted tabular-nums" data-previa-documentos>{m.documentos.map((x) => `${x.documento ? LABEL_DOCUMENTO[x.documento] : "Único"} ${reais(x.valor)}`).join(" · ")}</p>}
            </dl>
          </div>
        </section>

        <section className="card p-4" data-trilha-medicao>
          <h3 className="text-sm font-semibold text-ink mb-2">Histórico</h3>
          <ul className="space-y-2">
            {m.eventos.map((e) => (
              <li key={e.id} className="text-sm">
                <span className="text-ink-muted tabular-nums">{quando(e.criadoEm)}</span> · <span className="font-medium text-ink">{e.usuarioNome}</span> · {e.acao}
                {e.detalhes && <span className="block text-xs text-ink-muted break-words">{e.detalhes}</span>}
              </li>
            ))}
          </ul>
        </section>

        {modal === "enviar" && <EnviarMedicao url={url} pdf={pdf} reenvio={s === "ENVIADA"} onFechar={() => setModal(null)} onEnviado={depois} />}
        {modal === "aprovar" && <AprovarMedicao url={url} titulo={m.titulo} onFechar={() => setModal(null)} onAprovada={depois} />}
        {modal === "recusar" && <MotivoMedicao url={`${url}/recusar`} titulo="Registrar recusa do cliente" botao="Voltar a rascunho" rotulo="Motivo da recusa" sucesso={`${m.titulo} voltou a rascunho.`} onFechar={() => setModal(null)} onFeito={depois} />}
        {modal === "cancelar" && <MotivoMedicao url={`${url}/cancelar`} titulo={`Cancelar a ${m.titulo.toLowerCase()}`} botao="Cancelar medição" rotulo="Motivo do cancelamento" sucesso={`${m.titulo} cancelada.`} perigo onFechar={() => setModal(null)} onFeito={depois} />}
      </div>
    </ErrosDoFormulario>
  );
}

function paraTexto(l: Linha, q: number, modo: Modo): string {
  if (!q) return "";
  return modo === "PCT" ? textoNumero(percentualDe(q, l.quantidadeContratada), 2) : textoNumero(q);
}

/* ───────── enviar ───────── */

interface RespostaEnvio { erro?: string; publicUrl?: string; whatsappUrl?: string; mailtoUrl?: string; emailEnviado?: boolean; erroEmail?: string | null; para?: string | null }

function EnviarMedicao({ url, pdf, reenvio, onFechar, onEnviado }: { url: string; pdf: string; reenvio: boolean; onFechar: () => void; onEnviado: () => void }) {
  const [enviando, setEnviando] = useState<CanalEnvioMedicao | null>(null);
  const [erro, setErro] = useState("");
  async function pedir(canal: CanalEnvioMedicao): Promise<RespostaEnvio | null> {
    setErro(""); setEnviando(canal);
    try {
      const res = await fetch(`${url}/enviar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ canal }) });
      const d: RespostaEnvio = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(d.erro ?? "Não foi possível enviar."); return null; }
      return d;
    } catch { setErro("Sem conexão. Tente de novo."); return null; } finally { setEnviando(null); }
  }
  async function whatsapp() {
    const aba = abaPendente();
    const d = await pedir("WHATSAPP");
    if (!d?.whatsappUrl) { aba.fechar(); return; }
    aba.ir(d.whatsappUrl);
    toast(d.para ? `Conversa aberta com ${d.para}.` : "WhatsApp aberto: escolha o contato do cliente.", d.para ? "sucesso" : "info");
    onEnviado();
  }
  async function email() {
    const d = await pedir("EMAIL");
    if (!d) return;
    if (d.emailEnviado) { toast(`E-mail enviado para ${d.para}.`); onEnviado(); return; }
    if (d.erroEmail) { setErro(d.erroEmail); return; }
    if (d.mailtoUrl) window.location.href = d.mailtoUrl;
    onEnviado();
  }
  async function link() {
    const d = await pedir("LINK");
    if (!d?.publicUrl) return;
    try { await navigator.clipboard.writeText(d.publicUrl); toast("Link copiado."); onEnviado(); }
    catch { setErro(`Copie o link: ${d.publicUrl}`); }
  }
  return (
    <Modal aberto onFechar={onFechar} titulo={reenvio ? "Enviar de novo" : "Enviar ao cliente"} tamanho="sm">
      <div className="space-y-4" data-modal-enviar-medicao>
        <a href={pdf} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-acento hover:underline font-medium" data-ver-pdf>
          Ver o boletim <ExternalLink className="w-3.5 h-3.5" aria-hidden />
        </a>
        <div className="grid gap-2">
          <Button variant="secondary" loading={enviando === "WHATSAPP"} disabled={!!enviando} onClick={whatsapp} data-canal="WHATSAPP"><MessageCircle className="w-4 h-4" aria-hidden /> Enviar por WhatsApp</Button>
          <Button variant="secondary" loading={enviando === "EMAIL"} disabled={!!enviando} onClick={email} data-canal="EMAIL"><Mail className="w-4 h-4" aria-hidden /> Enviar por e-mail</Button>
          <Button variant="secondary" loading={enviando === "LINK"} disabled={!!enviando} onClick={link} data-canal="LINK"><Copy className="w-4 h-4" aria-hidden /> Copiar link</Button>
        </div>
        {erro && <p role="alert" className="text-sm text-atrasado-texto bg-atrasado-claro border border-atrasado/20 rounded-lg px-3 py-2 break-words" data-erro-envio>{erro}</p>}
        <div className="flex justify-end pt-2 border-t border-surface-border"><Button variant="secondary" onClick={onFechar}>Fechar</Button></div>
      </div>
    </Modal>
  );
}

/* ───────── aprovar no escritório ───────── */

function AprovarMedicao({ url, titulo, onFechar, onAprovada }: { url: string; titulo: string; onFechar: () => void; onAprovada: () => void }) {
  const [nome, setNome] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [salvando, setSalvando] = useState(false);
  const erros = useErrosDoFormulario();
  async function aprovar() {
    const e: Record<string, string> = {};
    if (nome.trim().length < 3) e.nome = "Informe o nome de quem aprova.";
    if (!arquivo) e.arquivo = "Anexe o arquivo.";
    if (!erros.validar(e)) return;
    const f = new FormData();
    f.set("nome", nome.trim()); f.set("arquivo", arquivo!);
    setSalvando(true);
    try {
      const res = await fetch(`${url}/aprovar`, { method: "POST", body: f });
      const d = await res.json().catch(() => null);
      if (!res.ok) { erros.erroDaApi(d ?? {}, "Não foi possível aprovar."); return; }
      toast(`${titulo} aprovada.`);
      onAprovada();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }
  return (
    <Modal aberto onFechar={onFechar} titulo="Marcar como aprovada" tamanho="sm">
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-3" data-aprovar-dialogo>
          {erros.temErros && <ResumoDeErros />}
          <FormField label="Aprovado por" required name="nome">
            <Input value={nome} onChange={(e) => { setNome(e.target.value); erros.limpar("nome"); }} maxLength={120} data-campo-aprovado-por />
          </FormField>
          <FormField label="Documento de aprovação do cliente" required name="arquivo" valor={arquivo?.name}>
            <input type="file" accept="application/pdf,image/*,.doc,.docx,.xls,.xlsx" onChange={(e) => { setArquivo(e.target.files?.[0] ?? null); erros.limpar("arquivo"); }} className="block w-full text-sm" data-campo-arquivo-aprovacao />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
            <Button variant="success" onClick={aprovar} loading={salvando} data-confirmar-aprovacao>Aprovar</Button>
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}

/* ───────── recusa e cancelamento: só o motivo ───────── */

function MotivoMedicao({ url, titulo, botao, rotulo, sucesso, perigo, onFechar, onFeito }: {
  url: string; titulo: string; botao: string; rotulo: string; sucesso: string; perigo?: boolean; onFechar: () => void; onFeito: () => void;
}) {
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const erros = useErrosDoFormulario();
  async function enviar() {
    if (!erros.validar(motivo.trim().length < 3 ? { motivo: `Informe o ${rotulo.toLowerCase()}.` } : {})) return;
    setSalvando(true);
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ motivo: motivo.trim() }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) { erros.erroDaApi(d ?? {}, "Não foi possível concluir."); return; }
      toast(sucesso);
      onFeito();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }
  return (
    <Modal aberto onFechar={onFechar} titulo={titulo} tamanho="sm">
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-3" data-motivo-dialogo>
          {erros.temErros && <ResumoDeErros />}
          <FormField label={rotulo} required name="motivo">
            <Textarea value={motivo} onChange={(e) => { setMotivo(e.target.value); erros.limpar("motivo"); }} rows={3} maxLength={500} data-campo-motivo />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onFechar}>Voltar</Button>
            <Button variant={perigo ? "danger" : "primary"} onClick={enviar} loading={salvando} data-confirmar-motivo>{botao}</Button>
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}
