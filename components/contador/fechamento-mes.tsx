"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, Lock, LockOpen } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { FormField } from "@/components/ui/form-field";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { MSG_MES_EM_ANDAMENTO, MSG_MOTIVO_REABRIR, ROTULO_ATO, type SituacaoDoMes } from "@/lib/financeiro/mes-fechado";
import { rotuloMes } from "@/lib/financeiro/relacao-contas";
import type { AvisoFechamento } from "@/lib/contador/fechamento";
import { ErroAoCarregar } from "@/components/ui/sem-dado";
import { formatarDataHora } from "@/lib/utils";

/** O que vai no arquivo do mês (curto: a lista completa está no LEIA-ME de dentro do ZIP) */
const CONTEUDO = [
  "Notas emitidas e recebidas (XML e PDF)",
  "Contas pagas e recebidas",
  "Extrato de cada conta",
  "Comprovantes",
  "DRE",
];

/** O que falta conferir no mês (busca a cada troca de mês) */
export function ConferenciaFechamento({ mes, inicial, onSituacao, onConferido }: {
  mes: string; inicial?: { mes: string; avisos: AvisoFechamento[] };
  /** A situação do mês que chega junto (fechado ou aberto) */
  onSituacao?: (s: SituacaoDoMes) => void;
  /** O que falta no mês, para quem envia repetir na confirmação */
  onConferido?: (d: { mes: string; avisos: AvisoFechamento[] }) => void;
}) {
  const [dados, setDados] = useState(inicial ?? null);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    if (dados?.mes === mes) return;
    let vivo = true;
    setErro(false);
    fetch(`/api/contador/fechamento?mes=${mes}`)
      .then(async (r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then((d) => { if (vivo) { setDados(d); onSituacao?.(d.situacao); onConferido?.(d); } })
      .catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [mes, dados?.mes, tentativa, onSituacao, onConferido]);

  if (erro) return <ErroAoCarregar compacto oque="a conferência do mês" onTentar={() => setTentativa((n) => n + 1)} data-conferencia-erro />;
  if (!dados || dados.mes !== mes) return <p className="text-sm text-ink-muted" role="status">Conferindo o mês…</p>;
  if (!dados.avisos.length) {
    return (
      <p className="flex items-center gap-2 text-sm text-ok-texto" data-conferencia-ok>
        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden /> Nada pendente em {rotuloMes(mes)}.
      </p>
    );
  }
  return (
    <ul className="space-y-2" data-conferencia>
      {dados.avisos.map((a) => (
        <li key={a.id} className="flex items-start gap-2 text-sm" data-aviso-fechamento={a.id}>
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-atencao" aria-hidden />
          <span className="min-w-0 text-ink">
            {a.texto} <a href={a.href} className="text-primary-600 font-medium whitespace-nowrap hover:underline">Abrir</a>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** O nome que o servidor deu ao arquivo (leva a empresa) */
const nomeNaResposta = (cabecalho: string | null) => cabecalho?.match(/filename="([^"]+)"/)?.[1] ?? null;

/** Baixa o ZIP do mês com o estado na tela (as notas vêm do PlugNotas: pode levar minutos) */
export function BotaoBaixarFechamento({ mes, rotulo = "Baixar o fechamento", variante = "btn-primary", onBaixou }: { mes: string; rotulo?: string; variante?: string; onBaixou?: () => void }) {
  const [baixando, setBaixando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  async function baixar() {
    setBaixando(true); setErro(null);
    try {
      const r = await fetch(`/api/contador/pacote/baixar?mes=${mes}`);
      if (!r.ok) { setErro((await r.json().catch(() => ({}))).erro ?? "Não foi possível montar o arquivo. Tente de novo."); return; }
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url; a.download = nomeNaResposta(r.headers.get("content-disposition")) ?? `pacote-contador-${mes}.zip`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      onBaixou?.();
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally {
      setBaixando(false);
    }
  }
  return (
    <>
      <button type="button" className={variante} onClick={baixar} disabled={baixando} data-baixar-fechamento>
        <Download className="w-4 h-4" aria-hidden /> {baixando ? "Montando o arquivo…" : rotulo}
      </button>
      {erro && <p className="basis-full text-sm text-atrasado-texto" role="alert" data-fechamento-erro>{erro}</p>}
    </>
  );
}

type DadosDoMes = { mes: string; avisos: AvisoFechamento[]; situacao: SituacaoDoMes };

interface Props {
  meses: { valor: string; rotulo: string }[];
  padrao: string;
  inicial: DadosDoMes;
  /** A permissão Fechar e reabrir o mês */
  podeFechar: boolean;
  /** "AAAA-MM": o mês em andamento não fecha */
  mesDeHoje: string;
}

const DICA_FECHAR = "Mês fechado não aceita lançar, mudar nem excluir naquela competência. Receber e pagar continuam: o dinheiro entra na data da baixa.";

/** Os atos do mês: quem fechou, quem reabriu, quando e por quê */
function HistoricoDoFechamento({ situacao }: { situacao: SituacaoDoMes }) {
  if (!situacao.historico.length) return null;
  return (
    <ul className="divide-y divide-surface-border border-t border-surface-border" data-fechamento-historico>
      {situacao.historico.map((a) => (
        <li key={`${a.em}-${a.acao}`} className="py-2 text-sm flex flex-wrap gap-x-3 gap-y-0.5">
          <span className="text-ink font-medium">{ROTULO_ATO(a)}</span>
          <span className="text-ink-muted">{formatarDataHora(a.em)}{a.quem ? `, ${a.quem}` : a.envio ? ", envio automático" : ""}</span>
          {a.motivo && <span className="basis-full text-ink-muted break-words">Motivo: {a.motivo}</span>}
        </li>
      ))}
    </ul>
  );
}

/** Fechar mês e Reabrir mês, com a situação e quem fez */
function SituacaoDoFechamento({ situacao, podeFechar, emAndamento, onMudou }: { situacao: SituacaoDoMes; podeFechar: boolean; emAndamento: boolean; onMudou: (s: SituacaoDoMes) => void }) {
  const router = useRouter();
  const [aberta, setAberta] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [gravando, setGravando] = useState(false);
  const { mes, fechado } = situacao;
  const rotulo = fechado ? "Reabrir mês" : "Fechar mês";
  const abrir = () => { setMotivo(""); setErro(null); setAberta(true); };

  async function confirmar(e: React.FormEvent) {
    e.preventDefault();
    if (fechado && !motivo.trim()) { setErro(MSG_MOTIVO_REABRIR); return; }
    setGravando(true); setErro(null);
    try {
      const r = await fetch("/api/contador/fechamento", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mes, acao: fechado ? "REABRIR" : "FECHAR", motivo: motivo.trim() || null }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível gravar. Tente de novo."); return; }
      setAberta(false);
      toast(fechado ? `${rotuloMes(mes)} reaberto.` : `${rotuloMes(mes)} fechado.`);
      router.refresh();
      onMudou(d.situacao);
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally {
      setGravando(false);
    }
  }

  return (
    <section className="bg-white rounded-card border border-surface-border p-4 sm:p-6 space-y-3" data-situacao-mes={fechado ? "fechado" : "aberto"}>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="text-base font-semibold text-ink flex items-center gap-2">
          {fechado ? <Lock className="w-4 h-4 text-ink-muted" aria-hidden /> : <LockOpen className="w-4 h-4 text-ink-muted" aria-hidden />}
          {rotuloMes(mes)}: {fechado ? "fechado" : "aberto"} <Dica texto={DICA_FECHAR} rotulo="Mês fechado" />
        </h2>
        {podeFechar && (
          <Button type="button" variant="outline" onClick={abrir} disabled={emAndamento && !fechado} title={emAndamento && !fechado ? MSG_MES_EM_ANDAMENTO : undefined} data-mudar-fechamento>
            {rotulo}
          </Button>
        )}
      </div>
      {emAndamento && !fechado && <p className="text-sm text-ink-muted">{MSG_MES_EM_ANDAMENTO}</p>}
      <HistoricoDoFechamento situacao={situacao} />
      <Modal aberto={aberta} onFechar={() => setAberta(false)} titulo={`${rotulo}: ${rotuloMes(mes)}`}>
        <form onSubmit={confirmar} className="space-y-4" noValidate>
          <p className="text-sm text-ink">
            {fechado
              ? "Lançar, mudar e excluir voltam a valer nesta competência. Os números já enviados ao contador podem mudar."
              : "Nada mais será lançado, mudado nem excluído nesta competência até o mês ser reaberto."}
          </p>
          <FormField label={fechado ? "Motivo" : "Observação"} required={fechado}>
            <Textarea rows={3} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} data-motivo-fechamento />
          </FormField>
          {erro && <p className="text-sm text-atrasado-texto" role="alert" data-situacao-erro>{erro}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAberta(false)}>Cancelar</Button>
            <Button type="submit" disabled={gravando} data-confirmar-fechamento>{gravando ? "Gravando…" : rotulo}</Button>
          </div>
        </form>
      </Modal>
    </section>
  );
}

/** Financeiro › Fechamento do mês: escolher o mês, ver o que falta, baixar um arquivo só, fechar e reabrir */
export function FechamentoMes({ meses, padrao, inicial, podeFechar, mesDeHoje }: Props) {
  const [mes, setMes] = useState(padrao);
  const [situacao, setSituacao] = useState<SituacaoDoMes>(inicial.situacao);
  // O escritório fecha e reabre o mês com a tela do contador aberta: relê ao baixar e ao voltar para a aba.
  // Sem internet, fica o que estava na tela
  const [lido, setLido] = useState({ ...inicial, vez: 0 });
  const mesAtual = useRef(mes);
  mesAtual.current = mes;
  const reler = useCallback(async () => {
    const d: DadosDoMes | null = await fetch(`/api/contador/fechamento?mes=${mesAtual.current}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (d?.mes !== mesAtual.current) return;
    setLido((l) => ({ ...d, vez: l.vez + 1 }));
    setSituacao(d.situacao);
  }, []);
  useEffect(() => {
    const voltou = () => { if (document.visibilityState === "visible") void reler(); };
    document.addEventListener("visibilitychange", voltou);
    return () => document.removeEventListener("visibilitychange", voltou);
  }, [reler]);
  return (
    <div className="space-y-4" data-fechamento-mes>
      <section className="bg-white rounded-card border border-surface-border p-4 sm:p-6 space-y-4">
        <div className="flex items-end gap-3 flex-wrap">
          <FormField label="Mês" className="w-full sm:w-56">
            <Select id="mes-fechamento" value={mes} onChange={(e) => setMes(e.target.value)} data-mes-fechamento>
              {meses.map((m) => <option key={m.valor} value={m.valor}>{m.rotulo}</option>)}
            </Select>
          </FormField>
          <BotaoBaixarFechamento mes={mes} onBaixou={reler} />
        </div>
        <ul className="flex flex-wrap gap-2" data-fechamento-conteudo>
          {CONTEUDO.map((c) => (
            <li key={c} className="rounded-full border border-surface-border px-3 py-1 text-xs text-ink-muted">{c}</li>
          ))}
        </ul>
      </section>
      <section className="bg-white rounded-card border border-surface-border p-4 sm:p-6 space-y-3">
        <h2 className="text-base font-semibold text-ink">Antes de fechar</h2>
        <ConferenciaFechamento key={lido.vez} mes={mes} inicial={lido} onSituacao={setSituacao} />
      </section>
      {situacao.mes === mes && <SituacaoDoFechamento key={mes} situacao={situacao} podeFechar={podeFechar} emAndamento={mes >= mesDeHoje} onMudou={setSituacao} />}
    </div>
  );
}
