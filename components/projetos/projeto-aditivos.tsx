"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Ban, CheckCircle2, Copy, ExternalLink, Mail, MessageCircle, Plus, RotateCcw, Send, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { StatusPill } from "@/components/ui/status-pill";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { confirmar, toast } from "@/components/ui/avisos";
import { abaPendente } from "@/components/orcamento/envio-proposta";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { AprovarMedicao, MotivoMedicao } from "@/components/projetos/projeto-medicoes";
import { cn, formatarData } from "@/lib/utils";
import { lerNumero, reais, textoNumero } from "@/lib/projetos/planilha";
import { hojeISO } from "@/lib/projetos/regras";
import {
  LABEL_SITUACAO_ADITIVO, LABEL_TIPO_ADITIVO, MSG_CAPITULO, MSG_DESCRICAO, MSG_DIFERENCA, MSG_ITEM, MSG_MOTIVO, MSG_PRAZO, MSG_QUANTIDADE, MSG_SEM_ITENS, MSG_TIPOS,
  TIPOS_ADITIVO, TOM_SITUACAO_ADITIVO, textoTipos, tituloAditivo, valorDoAditivo, valorLinhaAditivo, type CanalEnvioAditivo, type TipoAditivo, type TipoLinha,
} from "@/lib/projetos/aditivo";
import type { AditivosTela, AditivoTela } from "@/lib/projetos/aditivo-server";
import type { ProjetoTela } from "@/lib/projetos/servidor";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

const dataBR = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");
const sinal = (v: number) => `${v < 0 ? "−" : v > 0 ? "+" : ""}${reais(Math.abs(v))}`;
const quando = (iso: string) => formatarData(iso, "dd/MM/yyyy HH:mm");
const numDe = (s: string) => lerNumero(s.replace(/−/g, "-"));
const txt = (n: number | null) => (n === null || n === 0 ? "" : textoNumero(n).replace(/\./g, ""));
let seq = 0;
const nova = () => `l${++seq}`;

interface LinhaEd {
  chave: string; tipo: TipoLinha; itemId: string; capitulo: string; codigo: string; descricao: string; unidade: string;
  quantidade: string; valorUnitario: string; custoUnitario: string; etapaId: string;
}
const linhaNova = (capitulo: string): LinhaEd => ({ chave: nova(), tipo: "NOVO", itemId: "", capitulo, codigo: "", descricao: "", unidade: "", quantidade: "", valorUnitario: "", custoUnitario: "", etapaId: "" });
const linhaAlteracao = (): LinhaEd => ({ chave: nova(), tipo: "ALTERACAO", itemId: "", capitulo: "", codigo: "", descricao: "", unidade: "", quantidade: "", valorUnitario: "", custoUnitario: "", etapaId: "" });

/**
 * A aba Aditivos da obra (O-6): o valor e o prazo original e vigente, a lista e o aditivo aberto — itens novos,
 * acréscimos e supressões de itens da planilha do contrato, o novo prazo, o envio ao cliente e a aprovação. Só o
 * aprovado entra na obra. Projetos › Editar para lançar e aprovar.
 */
export function ProjetoAditivos({ projeto, verCusto, novo = false }: { projeto: ProjetoTela; verCusto: boolean; novo?: boolean }) {
  const { pode } = usePermissoes();
  const podeEditar = projeto.ativo && pode("projetos", "editar");
  const base = `/api/projetos/${projeto.id}/aditivos`;
  const [dados, setDados] = useState<AditivosTela | null>(null);
  const [erroCarga, setErroCarga] = useState("");
  const [aberto, setAberto] = useState<string | null>(novo && podeEditar ? "novo" : null);
  const carregar = useCallback(async () => {
    const r = await fetch(base, { cache: "no-store" }).catch(() => null);
    if (r?.ok) { setDados(await r.json()); setErroCarga(""); } else setErroCarga("Não foi possível carregar os aditivos. Tente de novo.");
  }, [base]);
  useEffect(() => { void carregar(); }, [carregar]);

  if (!dados && erroCarga) return <ErroAoCarregar oque="os aditivos" onTentar={() => { setErroCarga(""); void carregar(); }} />;
  if (!dados) return <p className="text-sm text-ink-muted" data-aditivos-carregando>Carregando…</p>;
  if (aberto) {
    return <AditivoAberto base={base} dados={dados} aditivoId={aberto === "novo" ? null : aberto} etapas={projeto.etapas.map((e) => ({ id: e.id, nome: e.nome }))}
      podeEditar={podeEditar} verCusto={verCusto} onVoltar={() => { setAberto(null); void carregar(); }} onCriado={(id) => { setAberto(id); void carregar(); }} onMudou={carregar} />;
  }
  const r = dados.resumo;
  const cartoes: [string, string, string][] = [
    ["Valor original", r.valorOriginal === null ? "—" : reais(r.valorOriginal), "original"],
    ["Aditivos aprovados", sinal(r.aditivos), "aditivos"],
    ["Valor vigente", r.valorVigente === null ? "—" : reais(r.valorVigente), "vigente"],
    ["Prazo original", dataBR(r.prazoOriginal), "prazo-original"],
    ["Prazo vigente", dataBR(r.prazoVigente), "prazo-vigente"],
  ];
  return (
    <div className="space-y-4" data-aba-aditivos>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3" data-resumo-aditivos>
        {cartoes.map(([rotulo, valor, k]) => (
          <div key={k} className="card p-3" data-resumo={k}>
            <p className="text-xs text-ink-muted">{rotulo}</p>
            <p className="text-base font-semibold text-ink tabular-nums whitespace-nowrap">{valor}</p>
          </div>
        ))}
      </div>
      <section className="card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink">Aditivos</h2>
          {podeEditar && <Button onClick={() => setAberto("novo")} data-novo-aditivo><Plus className="w-4 h-4" aria-hidden /> Novo aditivo</Button>}
        </div>
        {!dados.aditivos.length ? <PrimeiraVez frase="Nenhum aditivo cadastrado." data-sem-aditivos /> : (
          <div className="text-sm" data-lista-aditivos>
            <div className="hidden sm:grid grid-cols-[6rem_6rem_1fr_10rem_8rem] lg:grid-cols-[1fr_1fr_2fr_1fr_1fr] gap-2 text-xs text-ink-muted font-medium pb-1">
              <span>Aditivo</span><span>Data</span><span>Tipo</span><span>Situação</span><span className="text-right">Valor</span>
            </div>
            {dados.aditivos.map((a) => (
              <button key={a.id} type="button" onClick={() => setAberto(a.id)} data-aditivo={a.numero}
                className="w-full text-left grid grid-cols-2 sm:grid-cols-[6rem_6rem_1fr_10rem_8rem] lg:grid-cols-[1fr_1fr_2fr_1fr_1fr] gap-x-2 gap-y-1 items-center border-t border-surface-border/60 py-2.5 hover:bg-surface-alt rounded">
                <span className="font-medium text-acento">{a.titulo}</span>
                <span className="text-ink-muted text-right sm:text-left tabular-nums">{dataBR(a.data)}</span>
                <span className="text-ink truncate">{textoTipos(a.tipos)}{a.prazoNovo && <span className="text-ink-muted"> · até {dataBR(a.prazoNovo)}</span>}</span>
                <span><StatusPill tom={TOM_SITUACAO_ADITIVO[a.situacao]} tamanho="sm" data-situacao-aditivo={a.situacao}>{LABEL_SITUACAO_ADITIVO[a.situacao]}</StatusPill></span>
                <span className="text-right tabular-nums font-medium">{sinal(a.valor)}</span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/* ───────── o aditivo aberto (editor no rascunho, leitura nos outros) ───────── */

type Modal_ = "enviar" | "aprovar" | "recusar" | "cancelar" | null;

function AditivoAberto({ base, dados, aditivoId, etapas, podeEditar, verCusto, onVoltar, onCriado, onMudou }: {
  base: string; dados: AditivosTela; aditivoId: string | null; etapas: { id: string; nome: string }[]; podeEditar: boolean; verCusto: boolean;
  onVoltar: () => void; onCriado: (id: string) => void; onMudou: () => void;
}) {
  const router = useRouter();
  const [a, setA] = useState<AditivoTela | null>(null);
  const [erroCarga, setErroCarga] = useState("");
  const url = aditivoId ? `${base}/${aditivoId}` : null;
  const titulo = a ? a.titulo : tituloAditivo(dados.proximoNumero);
  const capPadrao = titulo;
  // O formulário
  const [data, setData] = useState(hojeISO());
  const [tipos, setTipos] = useState<TipoAditivo[]>(["ESCOPO"]);
  const [prazoNovo, setPrazoNovo] = useState("");
  const [motivo, setMotivo] = useState("");
  const [observacao, setObservacao] = useState("");
  const [linhas, setLinhas] = useState<LinhaEd[]>([linhaNova(capPadrao)]);
  const [salvando, setSalvando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [modal, setModal] = useState<Modal_>(null);
  const erros = useErrosDoFormulario();

  const carregar = useCallback(async () => {
    if (!url) return;
    const r = await fetch(url, { cache: "no-store" }).catch(() => null);
    if (!r?.ok) { setErroCarga("Não foi possível carregar o aditivo. Tente de novo."); return; }
    const d: AditivoTela = await r.json();
    setA(d); setData(d.data); setTipos(d.tipos); setPrazoNovo(d.prazoNovo ?? ""); setMotivo(d.motivo); setObservacao(d.observacao ?? "");
    setLinhas(d.linhas.map((l) => ({
      chave: nova(), tipo: l.tipo, itemId: l.itemId ?? "", capitulo: l.capitulo ?? "", codigo: l.codigo ?? "", descricao: l.descricao, unidade: l.unidade ?? "",
      quantidade: l.tipo === "ALTERACAO" ? textoNumero(l.quantidade).replace(/\./g, "") : txt(l.quantidade), valorUnitario: txt(l.valorUnitario), custoUnitario: l.custoUnitario === null ? "" : txt(l.custoUnitario), etapaId: l.etapaId ?? "",
    })));
  }, [url]);
  useEffect(() => { void carregar(); }, [carregar]);

  const editavel = podeEditar && (!aditivoId || !!a?.podeEditar);
  const comItens = tipos.includes("ESCOPO") || tipos.includes("VALOR");
  const itensPorId = useMemo(() => new Map(dados.itens.map((i) => [i.id, i])), [dados.itens]);
  const valorDe = (l: LinhaEd) => {
    const q = numDe(l.quantidade) ?? 0;
    if (l.tipo === "NOVO") return valorLinhaAditivo({ tipo: "NOVO", quantidade: q, valorUnitario: numDe(l.valorUnitario) ?? 0 });
    const it = itensPorId.get(l.itemId);
    return it ? valorLinhaAditivo({ tipo: "ALTERACAO", quantidade: q, valorUnitario: it.valorUnitario, quantidadeAnterior: it.quantidade }) : 0;
  };
  const valorLinhas = editavel ? linhas.filter((l) => comItens).map((l) => ({ valor: valorDe(l) })) : (a?.linhas ?? []);
  const valor = valorDoAditivo(valorLinhas);
  const vigente = dados.resumo.valorVigente === null ? null : dados.resumo.valorVigente + (a?.situacao === "APROVADO" ? 0 : valor);

  if (aditivoId && !a && erroCarga) return <ErroAoCarregar oque="o aditivo" onTentar={() => { setErroCarga(""); void carregar(); }} />;
  if (aditivoId && !a) return <p className="text-sm text-ink-muted" data-aditivo-carregando>Carregando…</p>;

  const setLinha = (chave: string, p: Partial<LinhaEd>, campo?: string) => {
    setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, ...p } : l)));
    if (campo) erros.limpar(campo);
  };
  const paraEnviar = () => ({
    data, motivo: motivo.trim(), tipos, prazoNovo: tipos.includes("PRAZO") ? prazoNovo || null : null, observacao: observacao.trim() || null,
    linhas: comItens ? linhas.filter((l) => l.tipo === "ALTERACAO" ? l.itemId || l.quantidade : l.descricao || l.quantidade || l.valorUnitario).map((l) => ({
      tipo: l.tipo, itemId: l.itemId || null, capitulo: l.capitulo, codigo: l.codigo, descricao: l.descricao, unidade: l.unidade,
      quantidade: l.quantidade.replace(/−/g, "-"), valorUnitario: l.valorUnitario, custoUnitario: verCusto ? l.custoUnitario : null, etapaId: l.etapaId || null,
    })) : [],
  });

  async function salvar(): Promise<string | null> {
    const corpo = paraEnviar();
    const e: Record<string, string> = {};
    if (!data) e.data = "Informe a data.";
    if (corpo.motivo.length < 3) e.motivo = MSG_MOTIVO;
    if (!tipos.length) e.tipos = MSG_TIPOS;
    if (tipos.includes("PRAZO") && !prazoNovo) e.prazoNovo = MSG_PRAZO;
    if (comItens && !corpo.linhas.length) e.linhas = MSG_SEM_ITENS;
    linhas.forEach((l, i) => {
      if (!comItens || !corpo.linhas.length) return;
      if (l.tipo === "NOVO" && (l.descricao || l.quantidade || l.valorUnitario)) {
        if (!l.capitulo.trim()) e[`linhas.${i}.capitulo`] = MSG_CAPITULO;
        if (!l.descricao.trim()) e[`linhas.${i}.descricao`] = MSG_DESCRICAO;
        if (!((numDe(l.quantidade) ?? 0) > 0)) e[`linhas.${i}.quantidade`] = MSG_QUANTIDADE;
      }
      if (l.tipo === "ALTERACAO" && (l.itemId || l.quantidade)) {
        if (!l.itemId) e[`linhas.${i}.itemId`] = MSG_ITEM;
        if (!numDe(l.quantidade)) e[`linhas.${i}.quantidade`] = MSG_DIFERENCA;
      }
    });
    if (!erros.validar(e)) return null;
    setSalvando(true);
    try {
      const res = await fetch(url ?? base, { method: url ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...corpo, versao: a?.versao ?? null }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) { erros.erroDaApi(d ?? {}, "Não foi possível salvar o aditivo. Tente de novo."); return null; }
      if (!url) { toast(`${tituloAditivo(d.numero)} criado.`); router.refresh(); onCriado(d.id); return d.id; }
      toast("Aditivo salvo."); await carregar(); onMudou(); return aditivoId;
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); return null; } finally { setSalvando(false); }
  }

  async function acao(caminho: string, sucesso: string) {
    setOcupado(true);
    try {
      const res = await fetch(`${url}/${caminho}`, { method: "POST" });
      const d = await res.json().catch(() => null);
      if (!res.ok) { toast(d?.erro ?? "Não foi possível concluir. Tente de novo.", "erro"); return; }
      toast(sucesso); await depois();
    } finally { setOcupado(false); }
  }
  async function excluir() {
    if (!(await confirmar({ titulo: `Excluir o ${titulo.toLowerCase()}?`, mensagem: "O rascunho sai da obra.", confirmarTexto: "Excluir", perigo: true }))) return;
    setOcupado(true);
    try {
      const res = await fetch(url!, { method: "DELETE" });
      const d = await res.json().catch(() => null);
      if (!res.ok) { toast(d?.erro ?? "Não foi possível excluir. Tente de novo.", "erro"); return; }
      toast(`${titulo} excluído.`); router.refresh(); onVoltar();
    } finally { setOcupado(false); }
  }
  const depois = async () => { setModal(null); await carregar(); onMudou(); router.refresh(); };
  const s = a?.situacao ?? "RASCUNHO";

  return (
    <div className="space-y-4" data-aditivo-aberto={a?.numero ?? "novo"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button type="button" onClick={onVoltar} className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink" data-voltar-aditivos><ArrowLeft className="w-4 h-4" aria-hidden /> Aditivos</button>
          <h2 className="text-base font-semibold text-ink">{titulo}</h2>
          {a && <StatusPill tom={TOM_SITUACAO_ADITIVO[s]} tamanho="sm" data-situacao-aberto={s}>{LABEL_SITUACAO_ADITIVO[s]}</StatusPill>}
        </div>
        {a && (
          <div className="flex flex-wrap gap-2">
            <a href={`${url}/pdf`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm border border-surface-border rounded-lg px-3 py-2 bg-white text-ink hover:bg-surface-alt font-medium" data-pdf-aditivo>
              PDF <ExternalLink className="w-3.5 h-3.5" aria-hidden />
            </a>
            {podeEditar && a.podeEnviar && <Button variant="secondary" onClick={async () => { if (!editavel || (await salvar())) setModal("enviar"); }} disabled={ocupado || salvando} data-enviar-aditivo><Send className="w-4 h-4" aria-hidden /> {s === "ENVIADO" ? "Enviar de novo" : "Enviar ao cliente"}</Button>}
            {podeEditar && a.podeAprovar && <Button variant="success" onClick={async () => { if (!editavel || (await salvar())) setModal("aprovar"); }} disabled={ocupado || salvando} data-aprovar-aditivo><CheckCircle2 className="w-4 h-4" aria-hidden /> Marcar como aprovado</Button>}
            {podeEditar && a.podeRecusar && <Button variant="secondary" onClick={() => setModal("recusar")} disabled={ocupado} data-recusar-aditivo><Undo2 className="w-4 h-4" aria-hidden /> Registrar recusa</Button>}
            {podeEditar && a.podeReabrir && <Button variant="secondary" onClick={() => acao("reabrir", `${titulo} voltou a rascunho.`)} disabled={ocupado} data-reabrir-aditivo><RotateCcw className="w-4 h-4" aria-hidden /> Voltar a rascunho</Button>}
            {podeEditar && a.podeExcluir && <Button variant="ghost" onClick={excluir} disabled={ocupado} data-excluir-aditivo><Trash2 className="w-4 h-4" aria-hidden /> Excluir</Button>}
            {podeEditar && a.podeCancelar && s !== "RASCUNHO" && <Button variant="ghost" onClick={() => setModal("cancelar")} disabled={ocupado} data-cancelar-aditivo><Ban className="w-4 h-4" aria-hidden /> Cancelar</Button>}
          </div>
        )}
      </div>

      {podeEditar && a && s === "APROVADO" && <p className="text-xs text-ink-muted" data-motivo-aditivo>Aditivo aprovado: para corrigir, cancele e crie outro.</p>}
      {a?.recusaMotivo && s === "RECUSADO" && <p className="text-sm text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2" data-recusa-aditivo>Recusado pelo cliente: {a.recusaMotivo}</p>}
      {a?.cancelamentoMotivo && s === "CANCELADO" && <p className="text-sm text-ink-muted bg-surface-alt border border-surface-border rounded-lg px-3 py-2" data-cancelamento-aditivo>Cancelado: {a.cancelamentoMotivo}</p>}
      {a?.aprovadoEm && <p className="text-sm text-ok-texto bg-ok-claro border border-ok/30 rounded-lg px-3 py-2" data-aprovacao-aditivo>Aprovado por {a.aprovadoPorNome} em {quando(a.aprovadoEm)}{a.aprovacaoOrigem === "LINK" ? ", pelo link" : ", com o documento do cliente"}.</p>}

      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-4">
          {erros.temErros && <ResumoDeErros />}
          <section className="card p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <FormField label="Data" required name="data" valor={data}>
                {editavel ? <InputData value={data} onChange={(v) => { setData(v); erros.limpar("data"); }} /> : <p className="text-sm text-ink">{dataBR(data)}</p>}
              </FormField>
              <FormField label="Tipo" required name="tipos" valor={tipos.join(",")}>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tipo do aditivo">
                  {TIPOS_ADITIVO.map((t) => {
                    const ativo = tipos.includes(t);
                    return (
                      <button key={t} type="button" aria-pressed={ativo} disabled={!editavel} data-tipo-aditivo={t}
                        onClick={() => { setTipos((x) => (ativo ? x.filter((y) => y !== t) : TIPOS_ADITIVO.filter((y) => y === t || x.includes(y)))); erros.limpar("tipos"); }}
                        className={cn("px-3 py-1.5 rounded-lg border text-sm", ativo ? "bg-acento text-white border-acento" : "bg-white text-ink border-surface-border hover:bg-surface-alt", !editavel && "cursor-default")}>
                        {LABEL_TIPO_ADITIVO[t]}
                      </button>
                    );
                  })}
                </div>
              </FormField>
              {tipos.includes("PRAZO") && (
                <FormField label="Novo prazo final" required name="prazoNovo" valor={prazoNovo} hint={`Prazo atual: ${dataBR(a?.prazoAnterior ?? dados.dataFim)}`}>
                  {editavel ? <InputData value={prazoNovo} onChange={(v) => { setPrazoNovo(v); erros.limpar("prazoNovo"); }} /> : <p className="text-sm text-ink">{dataBR(prazoNovo)}</p>}
                </FormField>
              )}
            </div>
            <FormField label="Motivo" required name="motivo">
              {editavel ? <Textarea value={motivo} onChange={(e) => { setMotivo(e.target.value); erros.limpar("motivo"); }} rows={2} maxLength={2000} data-campo-motivo-aditivo />
                : <p className="text-sm text-ink whitespace-pre-line break-words">{motivo}</p>}
            </FormField>
          </section>

          {comItens && (
            <Linhas linhas={linhas} setLinha={setLinha} setLinhas={setLinhas} editavel={editavel} verCusto={verCusto} dados={dados} etapas={etapas}
              capPadrao={capPadrao} valorDe={valorDe} a={a} limparLinhas={() => erros.limpar("linhas")} erroLinhas={erros.erroDe("linhas")} />
          )}

          <section className="card p-4 space-y-3">
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm" data-totais-aditivo>
              <div><dt className="text-xs text-ink-muted">Valor do aditivo</dt><dd className="text-base font-semibold tabular-nums" data-valor-aditivo>{sinal(valor)}</dd></div>
              {vigente !== null && <div><dt className="text-xs text-ink-muted">{s === "APROVADO" ? "Valor vigente" : "Valor vigente com este aditivo"}</dt><dd className="text-base font-semibold tabular-nums" data-vigente-aditivo>{reais(vigente)}</dd></div>}
              {tipos.includes("PRAZO") && prazoNovo && <div><dt className="text-xs text-ink-muted">Prazo final</dt><dd className="text-base font-semibold tabular-nums">{dataBR(a?.prazoAnterior ?? dados.dataFim)} → {dataBR(prazoNovo)}</dd></div>}
            </dl>
            <FormField label="Observação para o cliente" name="observacao">
              {editavel ? <Textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} rows={2} maxLength={2000} data-campo-observacao-aditivo />
                : <p className="text-sm text-ink whitespace-pre-line break-words">{observacao || "—"}</p>}
            </FormField>
            {editavel && <div className="flex justify-end"><Button onClick={() => void salvar()} loading={salvando} data-salvar-aditivo>{aditivoId ? "Salvar" : "Criar aditivo"}</Button></div>}
          </section>
        </div>
      </ErrosDoFormulario>

      {a && a.eventos.length > 0 && (
        <section className="card p-4 space-y-2" data-trilha-aditivo>
          <h3 className="text-sm font-semibold text-ink">Trilha</h3>
          <ol className="divide-y divide-surface-border/60">
            {a.eventos.map((e) => (
              <li key={e.id} className="py-1.5 text-sm"><span className="font-medium text-ink">{e.acao}</span>{e.detalhes && <span className="text-ink-muted"> — {e.detalhes}</span>}
                <span className="block text-xs text-ink-muted">{e.usuarioNome} · {quando(e.criadoEm)}</span></li>
            ))}
          </ol>
        </section>
      )}

      {modal === "enviar" && url && <EnviarAditivo url={url} pdf={`${url}/pdf`} reenvio={s === "ENVIADO"} onFechar={() => setModal(null)} onEnviado={depois} />}
      {modal === "aprovar" && url && <AprovarMedicao url={url} titulo={titulo} janela="Marcar como aprovado" sucesso={`${titulo} aprovado.`} onFechar={() => setModal(null)} onAprovada={depois} />}
      {modal === "recusar" && url && <MotivoMedicao url={`${url}/recusar`} titulo="Registrar recusa do cliente" botao="Registrar recusa" rotulo="Motivo da recusa" sucesso={`${titulo} recusado.`} onFechar={() => setModal(null)} onFeito={depois} />}
      {modal === "cancelar" && url && <MotivoMedicao url={`${url}/cancelar`} titulo={`Cancelar o ${titulo.toLowerCase()}`} botao="Cancelar aditivo" rotulo="Motivo do cancelamento" sucesso={`${titulo} cancelado.`} perigo onFechar={() => setModal(null)} onFeito={depois} />}
    </div>
  );
}

/* ───────── as linhas: itens novos e acréscimos ou supressões ───────── */

function Linhas({ linhas, setLinha, setLinhas, editavel, verCusto, dados, etapas, capPadrao, valorDe, a, limparLinhas, erroLinhas }: {
  linhas: LinhaEd[]; setLinha: (chave: string, p: Partial<LinhaEd>, campo?: string) => void; setLinhas: React.Dispatch<React.SetStateAction<LinhaEd[]>>;
  editavel: boolean; verCusto: boolean; dados: AditivosTela; etapas: { id: string; nome: string }[]; capPadrao: string; valorDe: (l: LinhaEd) => number;
  a: AditivoTela | null; limparLinhas: () => void; erroLinhas?: string;
}) {
  const indice = new Map(linhas.map((l, i) => [l.chave, i]));
  const novos = linhas.filter((l) => l.tipo === "NOVO");
  const alteracoes = linhas.filter((l) => l.tipo === "ALTERACAO");
  const itensPorId = new Map(dados.itens.map((i) => [i.id, i]));
  const tela = (l: LinhaEd) => (a ? a.linhas[indice.get(l.chave)!] : undefined);
  const valorLinha = (l: LinhaEd) => (editavel ? valorDe(l) : tela(l)?.valor ?? 0);
  const remover = (chave: string) => setLinhas((ls) => ls.filter((x) => x.chave !== chave));
  const celula = "h-9 px-2 text-sm";
  // A lista não centraliza o texto como o campo: com o respiro de cima e de baixo, o texto sai cortado nesta altura
  const celulaLista = "h-9 py-0 pl-2 pr-8 text-sm";
  return (
    <>
      {dados.bloqueioItens && editavel && <p className="text-sm text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2" data-bloqueio-itens>{dados.bloqueioItens}</p>}
      {erroLinhas && <p role="alert" className="text-sm text-atrasado-texto" data-erro-linhas>{erroLinhas}</p>}
      <section className="card p-4 space-y-3" data-itens-novos>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-ink">Itens novos</h3>
          {editavel && <Button variant="secondary" onClick={() => { setLinhas((ls) => [...ls, linhaNova(novos.at(-1)?.capitulo || capPadrao)]); limparLinhas(); }} data-novo-item-aditivo><Plus className="w-4 h-4" aria-hidden /> Item novo</Button>}
        </div>
        {!novos.length ? <PrimeiraVez compacto frase="Nenhum item novo." /> : (
          <div className="space-y-2">
            <div className={cn("hidden md:grid gap-2 text-xs text-ink-muted font-medium", verCusto ? "md:grid-cols-[9rem_4.5rem_1fr_3.5rem_5rem_6rem_7rem_8rem_6rem_2rem]" : "md:grid-cols-[9rem_4.5rem_1fr_3.5rem_5rem_6rem_7rem_8rem_2rem]")}>
              <span>Capítulo</span><span>Código</span><span>Descrição</span><span>Un.</span><span className="text-right">Qtd.</span><span className="text-right">Preço unit.</span><span className="text-right">Total</span><span>Etapa</span>{verCusto && <span className="text-right">Custo unit.</span>}<span />
            </div>
            <datalist id="capitulos-aditivo">{[...new Set([...dados.capitulos, capPadrao])].map((c) => <option key={c} value={c} />)}</datalist>
            {novos.map((l) => {
              const i = indice.get(l.chave)!;
              const n = (c: string) => `linhas.${i}.${c}`;
              return (
                <div key={l.chave} data-linha-aditivo={i}
                  className={cn("grid grid-cols-2 gap-2 border-t border-surface-border/60 pt-2 md:border-0 md:pt-0 items-start", verCusto ? "md:grid-cols-[9rem_4.5rem_1fr_3.5rem_5rem_6rem_7rem_8rem_6rem_2rem]" : "md:grid-cols-[9rem_4.5rem_1fr_3.5rem_5rem_6rem_7rem_8rem_2rem]")}>
                  <FormField label="Capítulo" rotuloOculto name={n("capitulo")} className="col-span-2 md:col-span-1">
                    <Input value={l.capitulo} onChange={(e) => setLinha(l.chave, { capitulo: e.target.value }, n("capitulo"))} readOnly={!editavel} list="capitulos-aditivo" placeholder="Capítulo" className={celula} data-cel-aditivo={`${i}-capitulo`} />
                  </FormField>
                  <FormField label="Código" rotuloOculto name={n("codigo")}>
                    <Input value={l.codigo} onChange={(e) => setLinha(l.chave, { codigo: e.target.value })} readOnly={!editavel} placeholder="Código" className={celula} />
                  </FormField>
                  <FormField label="Descrição" rotuloOculto name={n("descricao")} className="col-span-2 md:col-span-1">
                    <Input value={l.descricao} onChange={(e) => setLinha(l.chave, { descricao: e.target.value }, n("descricao"))} readOnly={!editavel} placeholder="Descrição" className={celula} data-cel-aditivo={`${i}-descricao`} />
                  </FormField>
                  <FormField label="Unidade" rotuloOculto name={n("unidade")}>
                    <Input value={l.unidade} onChange={(e) => setLinha(l.chave, { unidade: e.target.value })} readOnly={!editavel} placeholder="Un." className={celula} />
                  </FormField>
                  <FormField label="Quantidade" rotuloOculto name={n("quantidade")}>
                    <Input value={l.quantidade} onChange={(e) => setLinha(l.chave, { quantidade: e.target.value.replace(/[^\d.,]/g, "") }, n("quantidade"))} readOnly={!editavel} inputMode="decimal" placeholder="Qtd." className={cn(celula, "text-right tabular-nums")} data-cel-aditivo={`${i}-quantidade`} />
                  </FormField>
                  <FormField label="Preço unitário" rotuloOculto name={n("valorUnitario")}>
                    <Input value={l.valorUnitario} onChange={(e) => setLinha(l.chave, { valorUnitario: e.target.value.replace(/[^\d.,R$\s]/g, "") }, n("valorUnitario"))} readOnly={!editavel} inputMode="decimal" placeholder="Preço" className={cn(celula, "text-right tabular-nums")} data-cel-aditivo={`${i}-valorUnitario`} />
                  </FormField>
                  <p className="h-9 flex items-center justify-end text-sm tabular-nums font-medium" data-total-linha-aditivo={i}>{reais(valorLinha(l))}</p>
                  <FormField label="Etapa" rotuloOculto name={n("etapaId")}>
                    <Select value={l.etapaId} onChange={(e) => setLinha(l.chave, { etapaId: e.target.value }, n("etapaId"))} disabled={!editavel} className={celulaLista} aria-label="Etapa">
                      <option value="">Sem etapa</option>
                      {etapas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
                    </Select>
                  </FormField>
                  {verCusto && (
                    <FormField label="Custo unitário" rotuloOculto name={n("custoUnitario")}>
                      <Input value={l.custoUnitario} onChange={(e) => setLinha(l.chave, { custoUnitario: e.target.value.replace(/[^\d.,R$\s]/g, "") }, n("custoUnitario"))} readOnly={!editavel} inputMode="decimal" placeholder="Custo" className={cn(celula, "text-right tabular-nums")} data-cel-aditivo={`${i}-custoUnitario`} />
                    </FormField>
                  )}
                  {editavel ? <button type="button" onClick={() => remover(l.chave)} aria-label="Excluir item" className="h-9 p-1 rounded text-ink-muted hover:text-atrasado hover:bg-surface-alt justify-self-end"><Trash2 className="w-4 h-4" aria-hidden /></button> : <span />}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="card p-4 space-y-3" data-alteracoes>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-ink">Acréscimos e supressões</h3>
          {editavel && dados.itens.length > 0 && <Button variant="secondary" onClick={() => { setLinhas((ls) => [...ls, linhaAlteracao()]); limparLinhas(); }} data-nova-alteracao><Plus className="w-4 h-4" aria-hidden /> Alterar quantidade</Button>}
        </div>
        {!alteracoes.length ? <PrimeiraVez compacto frase={dados.itens.length ? "Nenhuma alteração incluída." : "A planilha do contrato não tem itens."} /> : (
          <div className="space-y-2">
            {alteracoes.map((l) => {
              const i = indice.get(l.chave)!;
              const n = (c: string) => `linhas.${i}.${c}`;
              const t = tela(l);
              const it = itensPorId.get(l.itemId);
              const anterior = editavel ? it?.quantidade ?? 0 : t?.quantidadeAnterior ?? 0;
              const medido = editavel ? it?.medido ?? 0 : t?.medido ?? 0;
              const unidade = it?.unidade ?? t?.unidade ?? "";
              const q = numDe(l.quantidade) ?? 0;
              return (
                <div key={l.chave} className={cn("grid grid-cols-2 gap-2 items-start border-t border-surface-border/60 pt-2", verCusto ? "md:grid-cols-[1fr_7rem_7rem_8rem_7rem_2rem]" : "md:grid-cols-[1fr_8rem_8rem_8rem_2rem]")} data-alteracao-aditivo={i}>
                  <FormField label="Item" rotuloOculto name={n("itemId")} valor={l.itemId} className="col-span-2 md:col-span-1">
                    {editavel ? (
                      <Select value={l.itemId} onChange={(e) => setLinha(l.chave, { itemId: e.target.value }, n("itemId"))} className={celulaLista} aria-label="Item da planilha do contrato" data-cel-aditivo={`${i}-itemId`}>
                        <option value="">Escolha o item</option>
                        {dados.itens.map((x) => <option key={x.id} value={x.id}>{[x.capitulo, x.codigo, x.descricao].filter(Boolean).join(" · ")}</option>)}
                      </Select>
                    ) : <p className="text-sm text-ink break-words">{[t?.codigo, t?.descricao].filter(Boolean).join(" ")}</p>}
                    {(it || t) && <p className="text-xs text-ink-muted tabular-nums mt-0.5" data-contratado-item>Contratado {textoNumero(anterior)} {unidade} · medido {textoNumero(medido)}</p>}
                  </FormField>
                  <FormField label="Acréscimo ou supressão" rotuloOculto name={n("quantidade")}>
                    <Input value={l.quantidade} onChange={(e) => setLinha(l.chave, { quantidade: e.target.value.replace(/[^\d.,\-−+]/g, "") }, n("quantidade"))} readOnly={!editavel} inputMode="decimal"
                      placeholder="+ ou −" className={cn(celula, "text-right tabular-nums")} data-cel-aditivo={`${i}-quantidade`} />
                  </FormField>
                  <p className="h-9 flex items-center justify-end text-sm tabular-nums text-ink-muted" data-nova-quantidade={i}>{textoNumero(Math.round((anterior + q) * 10000) / 10000)} {unidade}</p>
                  <p className="h-9 flex items-center justify-end text-sm tabular-nums font-medium" data-total-linha-aditivo={i}>{sinal(valorLinha(l))}</p>
                  {verCusto && (q > 0 ? (
                    <FormField label="Custo unitário" rotuloOculto name={n("custoUnitario")}>
                      <Input value={l.custoUnitario} onChange={(e) => setLinha(l.chave, { custoUnitario: e.target.value.replace(/[^\d.,R$\s]/g, "") }, n("custoUnitario"))} readOnly={!editavel} inputMode="decimal"
                        placeholder="Custo" className={cn(celula, "text-right tabular-nums")} data-cel-aditivo={`${i}-custoUnitario`} />
                    </FormField>
                  ) : <span className="hidden md:block" />)}
                  {editavel ? <button type="button" onClick={() => remover(l.chave)} aria-label="Excluir alteração" className="h-9 p-1 rounded text-ink-muted hover:text-atrasado hover:bg-surface-alt justify-self-end"><Trash2 className="w-4 h-4" aria-hidden /></button> : <span />}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}

/* ───────── enviar ───────── */

interface RespostaEnvio { erro?: string; publicUrl?: string; whatsappUrl?: string; mailtoUrl?: string; emailEnviado?: boolean; erroEmail?: string | null; para?: string | null }

function EnviarAditivo({ url, pdf, reenvio, onFechar, onEnviado }: { url: string; pdf: string; reenvio: boolean; onFechar: () => void; onEnviado: () => void }) {
  const [enviando, setEnviando] = useState<CanalEnvioAditivo | null>(null);
  const [erro, setErro] = useState("");
  async function pedir(canal: CanalEnvioAditivo): Promise<RespostaEnvio | null> {
    setErro(""); setEnviando(canal);
    try {
      const res = await fetch(`${url}/enviar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ canal }) });
      const d: RespostaEnvio = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(d.erro ?? "Não foi possível enviar. Tente de novo."); return null; }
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
      <div className="space-y-4" data-modal-enviar-aditivo>
        <a href={pdf} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-acento hover:underline font-medium" data-ver-pdf>
          Ver o aditivo <ExternalLink className="w-3.5 h-3.5" aria-hidden />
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
