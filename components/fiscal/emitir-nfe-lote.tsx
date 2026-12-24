"use client";

/**
 * NF-e de produto em lote (PR3b), só homologação (sandbox do PlugNotas). Duas etapas no mesmo diálogo:
 *  1. Conferir: cada receita escolhida diz se está pronta, o que falta (com o atalho para corrigir) ou se já tem nota.
 *     O que falta no emitente aparece uma vez, em cima. Nada é enviado nem numerado.
 *  2. Emitir: só as prontas, uma por vez (os números saem em sequência). Cada nota acompanha a própria situação;
 *     a que voltar com falha mostra o motivo e pode ser enviada de novo ali mesmo, com o mesmo número.
 */
import { clienteDaPendencia, CompletarCliente } from "@/components/clientes/completar-cliente";
import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";
import { formatarMoeda } from "@/lib/utils";
import { formatarNumeroNfe, formatarSerieNfe } from "@/lib/nfe/serie-nfe";
import { aguardandoNfe, rotuloNumeroNfe } from "@/lib/nfe/nota-nfe";
import type { Pendencia } from "@/lib/nfse/nota";
import { lerJson, ListaPendencias, SituacaoNfe, useNotaNfe, type NotaNfeTela, type OrigemNfeTela } from "@/components/fiscal/emitir-nfe";
import { LinkSePode } from "@/components/ui/link-se-pode";

interface Conferida {
  origem: OrigemNfeTela; rotulo: string | null; link: string | null; destinatario: string | null; naturezaNome: string | null;
  valorTotal: number | null; itens: number; pendencias: Pendencia[]; avisos: string[];
  notaExistente: { id: string; status: string; serie: number; numero: number } | null; pronta: boolean;
}
interface Conferencia { origens: Conferida[]; pendenciasEmitente: Pendencia[]; serie: { serie: number; proximoNumero: number } | null; prontas: number }
interface Resultado { origem: OrigemNfeTela; nota: NotaNfeTela | null; erro: string | null; pendencias: Pendencia[] }

const chave = (o: OrigemNfeTela) => `${o.tipo}:${o.id}`;
/** As origens de volta a partir das chaves (a conferência depende só da lista, não da identidade do array) */
const origensDaChave = (chaves: string) => chaves.split(",").filter(Boolean).map((k) => {
  const [tipo, ...resto] = k.split(":");
  return { tipo: tipo as OrigemNfeTela["tipo"], id: resto.join(":") };
});

/** Uma linha da conferência: o que a nota vai levar ou o que falta para emitir */
function LinhaConferida({ c, rotuloPadrao, aoCompletar }: { c: Conferida; rotuloPadrao: string; aoCompletar: () => void }) {
  return (
    <li className="px-3 py-2.5 space-y-1" data-conferida={c.origem.id} data-pronta={c.pronta ? "" : undefined}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink truncate">{c.destinatario ?? rotuloPadrao}</p>
          <p className="text-xs text-ink-muted truncate">
            {c.rotulo ?? rotuloPadrao}{c.naturezaNome ? ` · ${c.naturezaNome}` : ""}{c.itens ? ` · ${c.itens} ${c.itens === 1 ? "produto" : "produtos"}` : ""}
          </p>
        </div>
        <div className="text-right shrink-0">
          {c.valorTotal != null && <p className="text-sm font-semibold text-ink">{formatarMoeda(c.valorTotal)}</p>}
          {c.notaExistente ? <SituacaoNfe status={c.notaExistente.status} />
            : c.pronta ? <span className="text-xs font-semibold text-ok-texto">Pronta</span>
            : <span className="text-xs font-semibold text-atencao-texto">Falta corrigir</span>}
        </div>
      </div>
      {c.notaExistente && (
        <p className="text-xs text-ink-muted">Já tem NF-e: {rotuloNumeroNfe(c.notaExistente.serie, c.notaExistente.numero)}. Fica de fora.</p>
      )}
      {!c.notaExistente && c.pendencias.length > 0 && (
        <ul className="space-y-0.5" data-pendencias-origem>
          {c.pendencias.map((p, i) => (
            <li key={i} className="text-xs text-atencao-texto">
              {p.texto}
              {clienteDaPendencia(p) ? <> <CompletarCliente clienteId={clienteDaPendencia(p)!} aoSalvar={aoCompletar} className="underline font-semibold" /></>
                : p.link && <> <LinkSePode semAcesso={null} href={p.link} target="_blank" className="underline font-semibold whitespace-nowrap">{p.rotuloLink ?? "Corrigir"}</LinkSePode></>}
            </li>
          ))}
        </ul>
      )}
      {c.pronta && c.avisos.map((a, i) => <p key={i} className="text-xs text-ink-muted">{a}</p>)}
    </li>
  );
}

/** Uma nota emitida no lote: acompanha a situação e reenvia a que falhou (com o mesmo número) */
function LinhaResultado({ r, c }: { r: Resultado; c: Conferida | undefined }) {
  const a = useNotaNfe(r.nota);
  const nome = c?.destinatario ?? c?.rotulo ?? "Receita";
  return (
    <li className="px-3 py-2.5 space-y-1.5" data-resultado-lote={r.origem.id} data-situacao={a.nota?.status ?? "NAO_EMITIDA"}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink truncate">{nome}</p>
          <p className="text-xs text-ink-muted truncate">{c?.rotulo ?? ""}{a.nota ? ` · ${rotuloNumeroNfe(a.nota.serie, a.nota.numero)}` : ""}</p>
        </div>
        <div className="text-right shrink-0">
          {a.nota ? <SituacaoNfe status={a.nota.status} /> : <span className="text-xs font-semibold text-atencao-texto">Não emitida</span>}
        </div>
      </div>
      {!a.nota && r.erro && <p className="text-xs text-atencao-texto">{r.erro}</p>}
      {!a.nota && <ListaPendencias pendencias={r.pendencias} />}
      {a.nota && (a.nota.status === "REJEITADO" || a.nota.status === "DENEGADO") && a.nota.motivo && (
        <p role="alert" className="text-xs bg-atrasado-claro text-atrasado-texto rounded-lg px-2.5 py-1.5" data-motivo-nfe>{a.nota.motivo}</p>
      )}
      <ListaPendencias pendencias={a.pendencias} />
      <div className="flex flex-wrap items-center gap-2">
        {a.nota && aguardandoNfe(a.nota.status) && (
          <Button variant="outline" size="sm" onClick={a.consultar} loading={a.consultando} data-acao="consultar-nfe"><RefreshCw className="w-4 h-4" />Atualizar situação</Button>
        )}
        {a.nota?.status === "REJEITADO" && (
          <Button size="sm" onClick={a.reenviar} loading={a.reenviando} data-acao="reenviar-nfe">Enviar de novo</Button>
        )}
        {c?.link && (!a.nota || a.nota.status === "REJEITADO") && (
          <LinkSePode semAcesso={null} href={c.link} target="_blank" className="text-xs font-semibold text-acento hover:underline inline-flex items-center gap-1">Abrir a receita<ExternalLink className="w-3 h-3" /></LinkSePode>
        )}
      </div>
    </li>
  );
}

export function EmitirNfeLote({ origens, aberto, onFechar, onConcluido }: {
  origens: OrigemNfeTela[]; aberto: boolean; onFechar: () => void;
  /** O lote foi enviado (para recarregar a lista ao fechar) */
  onConcluido?: () => void;
}) {
  const [conferencia, setConferencia] = useState<Conferencia | null>(null);
  const [erro, setErro] = useState("");
  const [conferindo, setConferindo] = useState(false);
  const [emitindo, setEmitindo] = useState(false);
  const [resultados, setResultados] = useState<Resultado[] | null>(null);
  const chaves = origens.map(chave).join(",");

  // manterErro: depois da conexão que caiu no envio, o aviso fica enquanto a conferência mostra o que já saiu
  const conferir = useCallback(async (manterErro = false) => {
    setConferindo(true);
    if (!manterErro) setErro("");
    try {
      const res = await fetch("/api/fiscal/nfe/lote/conferir", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ origens: origensDaChave(chaves) }) });
      const d = await lerJson(res);
      if (!res.ok || !Array.isArray(d?.origens)) { setErro(d?.erro ?? "Não foi possível conferir as receitas. Tente de novo."); setConferencia(null); return; }
      setConferencia(d);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setConferindo(false); }
  }, [chaves]);

  useEffect(() => {
    if (!aberto) return;
    setResultados(null); setConferencia(null);
    void conferir();
  }, [aberto, conferir]);

  const prontas = conferencia?.origens.filter((c) => c.pronta) ?? [];
  async function emitir() {
    if (!prontas.length) return;
    setEmitindo(true); setErro("");
    try {
      const res = await fetch("/api/fiscal/nfe/lote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ origens: prontas.map((c) => c.origem) }) });
      const d = await lerJson(res);
      if (!res.ok || !Array.isArray(d?.resultados)) { setErro(d?.erro ?? "Não foi possível emitir o lote. Tente de novo."); return; }
      setResultados(d.resultados);
      const enviadas = d.resultados.filter((r: Resultado) => r.nota).length;
      toast(enviadas === 1 ? "1 NF-e enviada." : `${enviadas} NF-e enviadas.`);
      onConcluido?.();
    } catch {
      // a conexão caiu no meio: parte pode ter saído. Confere de novo para mostrar o que já tem nota.
      setErro("A conexão caiu durante o envio. Confira abaixo o que já saiu.");
      void conferir(true);
    } finally { setEmitindo(false); }
  }

  const porChave = new Map((conferencia?.origens ?? []).map((c) => [chave(c.origem), c]));
  const s = conferencia?.serie;
  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Emitir NF-e em lote" tamanho="lg">
      <div className="space-y-4" data-emitir-nfe-lote>
        <span className="inline-flex rounded-full bg-atencao-claro text-atencao-texto text-xs font-semibold px-2.5 py-1" data-homologacao>
          Homologação: notas de teste, sem valor fiscal
        </span>
        {erro && <div role="alert" className="bg-atrasado-claro text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-lote>{erro}</div>}
        {conferindo && !conferencia && (
          <p className="text-sm text-ink-muted flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />Conferindo {origens.length === 1 ? "a receita" : `as ${origens.length} receitas`}…</p>
        )}

        {resultados ? (
          <>
            <p className="text-sm text-ink" data-resumo-lote>
              {resultados.filter((r) => r.nota).length} de {resultados.length} enviadas. Cada nota mostra a situação abaixo.
            </p>
            <ul className="border border-surface-border rounded-xl divide-y divide-surface-border">
              {resultados.map((r) => <LinhaResultado key={chave(r.origem)} r={r} c={porChave.get(chave(r.origem))} />)}
            </ul>
            <div className="flex justify-end">
              <Button variant="outline" onClick={onFechar} data-acao="fechar-lote">Fechar</Button>
            </div>
          </>
        ) : conferencia && (
          <>
            {conferencia.pendenciasEmitente.length > 0 && <ListaPendencias pendencias={conferencia.pendenciasEmitente} />}
            <p className="text-sm text-ink" data-resumo-conferencia>
              {conferencia.prontas} de {conferencia.origens.length} prontas para emitir
              {s && conferencia.prontas > 0 ? ` · Série ${formatarSerieNfe(s.serie)}, a partir do nº ${formatarNumeroNfe(s.proximoNumero)}` : ""}
            </p>
            <ul className="border border-surface-border rounded-xl divide-y divide-surface-border">
              {conferencia.origens.map((c) => <LinhaConferida key={chave(c.origem)} c={c} rotuloPadrao="Receita" aoCompletar={() => void conferir()} />)}
            </ul>
            {conferencia.origens.some((c) => !c.pronta && !c.notaExistente) && (
              <p className="text-xs text-ink-muted flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />As que faltam corrigir ficam de fora. Corrija e confira de novo.
              </p>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" onClick={onFechar}>Cancelar</Button>
              <Button variant="outline" onClick={() => void conferir()} loading={conferindo} data-acao="conferir-lote"><RefreshCw className="w-4 h-4" />Conferir de novo</Button>
              <Button onClick={emitir} loading={emitindo} disabled={!prontas.length || conferindo} data-acao="emitir-lote">
                <CheckCircle2 className="w-4 h-4" />{prontas.length === 1 ? "Emitir 1 NF-e" : `Emitir ${prontas.length} NF-e`}
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
