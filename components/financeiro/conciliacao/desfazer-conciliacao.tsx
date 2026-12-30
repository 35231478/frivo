"use client";

import { useEffect, useState } from "react";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { AlcanceDaExclusao, avisoDoAlcance } from "@/components/financeiro/alcance-exclusao";
import type { AlcanceExcluir } from "@/lib/financeiro/excluir-lancamento";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { MODOS_DESFAZER, MSG_DESFAZER, opcoesDoDesfazer, type ModoDesfazer, type PreviaDesfazer } from "@/lib/financeiro/conciliacao-desfazer";

const MSG_LINHA_PENDENTE = "A linha do banco volta para as conciliações pendentes da conta.";
const MSG_OUTRA_CONTA = "A linha da outra conta, conciliada com esta transferência, também volta para as pendentes.";
const NADA_CANCELA = "Nota fiscal e boleto não são cancelados por aqui.";

const ROTULO_TIPO = { RECEITA: "Receita", DESPESA: "Despesa", TRANSFERENCIA: "Transferência" } as const;

/** O toast depois de desfazer, pelo modo */
const FEITO: Record<ModoDesfazer, string> = {
  MANTER: "Conciliação desfeita.",
  ESTORNAR: "Conciliação desfeita e lançamento de volta em aberto.",
  EXCLUIR: "Conciliação desfeita e lançamento excluído.",
};

/**
 * Desfazer conciliação com as 3 opções do Conta Azul (lib/financeiro/conciliacao-desfazer), em três cartões lado a lado,
 * cada um com o próprio botão: só desfazer, voltar o lançamento para em aberto ou excluí-lo. Um clique conclui. A opção que não serve fica desabilitada com o motivo (fatura, contrato,
 * boleto pago no banco...). O lançamento que se repete, ao excluir, pergunta antes o alcance. `movimento` é a linha do extrato ("r-", "p-", "ts-", "te-" e o id).
 */
export function DesfazerConciliacao({ movimento, onFechar }: { movimento: string; onFechar: (feito: boolean, modo?: ModoDesfazer) => void }) {
  const [previa, setPrevia] = useState<PreviaDesfazer | null>(null);
  const [erroPrevia, setErroPrevia] = useState("");
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState<ModoDesfazer | null>(null);
  /** O lançamento se repete e a pessoa escolheu excluir: a pergunta do alcance no lugar dos cartões */
  const [alcance, setAlcance] = useState<AlcanceExcluir | null>(null);

  useEffect(() => {
    let vivo = true;
    void (async () => {
      const r = await fetch(`/api/financeiro/conciliacao/desfazer?movimento=${encodeURIComponent(movimento)}`, { cache: "no-store" }).catch(() => null);
      const d = await r?.json().catch(() => null);
      if (!vivo) return;
      if (!r?.ok) setErroPrevia(d?.erro ?? "Não foi possível abrir a conciliação. Tente de novo.");
      else setPrevia(d as PreviaDesfazer);
    })();
    return () => { vivo = false; };
  }, [movimento]);

  async function desfazer(modo: ModoDesfazer) {
    if (!previa || enviando) return;
    setErro(""); setEnviando(modo);
    const r = await fetch("/api/financeiro/conciliacao/desfazer", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ movimento, modo, ...(modo !== "MANTER" && motivo.trim() && { motivo: motivo.trim() }), ...(modo === "EXCLUIR" && alcance && { alcance }) }),
    }).catch(() => null);
    const d = await r?.json().catch(() => null);
    setEnviando(null);
    if (!r?.ok) { setErro(d?.erro ?? "Não foi possível desfazer a conciliação. Tente de novo."); return; }
    toast(modo === "EXCLUIR" && alcance && alcance !== "esta" ? `Conciliação desfeita. ${avisoDoAlcance(d?.excluidos ?? 0, d?.ficaram?.length ?? 0)}` : FEITO[modo]);
    onFechar(true, modo);
  }

  if (erroPrevia) {
    return (
      <div className="space-y-4" data-desfazer-conciliacao-erro>
        <div role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2">{erroPrevia}</div>
        <div className="flex justify-end"><Button variant="secondary" onClick={() => onFechar(false)}>Voltar</Button></div>
      </div>
    );
  }
  if (!previa) return <p className="text-sm text-ink-muted py-6 text-center" data-desfazer-carregando>Carregando…</p>;

  const opcoes = opcoesDoDesfazer(previa.lancamentos);
  const bloqueio = (m: ModoDesfazer) => (m === "MANTER" ? null : previa.bloqueio[m]);
  const l = previa.linha, repetido = previa.lancamentos.find((x) => x.repeticao);

  return (
    <div className="space-y-4" data-desfazer-conciliacao>
      {erro && <div role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-desfazer>{erro}</div>}

      <div className="rounded-lg border border-surface-border bg-surface-alt/40 px-3 py-2 text-sm" data-linha-banco={l.itemId}>
        <p className="text-xs text-ink-muted">Linha do banco · {l.conta}</p>
        <p className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate text-ink">{formatarData(new Date(`${l.dia}T12:00:00Z`))} · {l.descricao}</span>
          <span className={cn("shrink-0 tabular-nums font-medium", l.valor < 0 ? "text-atrasado" : "text-ink")}>{formatarMoeda(l.valor)}</span>
        </p>
        {previa.lancamentos.map((x) => (
          <p key={`${x.tipo}:${x.baixaId ?? x.id}`} className="mt-1 flex items-baseline justify-between gap-3 text-ink-muted" data-lancamento-ligado={x.tipo}>
            <span className="min-w-0 truncate">{ROTULO_TIPO[x.tipo]} {x.numero && <span className="font-mono text-xs">{x.numero}</span>} · {x.descricao}</span>
            <span className="shrink-0 tabular-nums">{formatarMoeda(x.valor)}</span>
          </p>
        ))}
      </div>

      {alcance && repetido?.repeticao ? (
        <AlcanceDaExclusao lado={repetido.tipo === "RECEITA" ? "receber" : "pagar"} repeticao={repetido.repeticao} valor={alcance} onChange={setAlcance} />
      ) : <div className="grid gap-3 md:grid-cols-3" data-cartoes-desfazer>
        {MODOS_DESFAZER.map((m) => {
          const motivoBloqueio = bloqueio(m);
          return (
            <section key={m} className="flex flex-col gap-3 rounded-card border border-surface-border bg-white p-4" data-modo-desfazer={m} data-bloqueado={motivoBloqueio ? "" : undefined}>
              <div className="flex-1 space-y-1">
                <h4 className="text-sm font-semibold text-ink">{opcoes[m].titulo}</h4>
                <p className="text-xs text-ink-muted">{opcoes[m].texto}</p>
                {m === "EXCLUIR" && !motivoBloqueio && previa.outrasLinhas > 0 && <p className="text-xs text-ink-muted" data-aviso-outra-conta>{MSG_OUTRA_CONTA}</p>}
                {motivoBloqueio && <p className="text-xs text-atrasado-texto" data-motivo-bloqueio>{motivoBloqueio}</p>}
              </div>
              <Button variant={m === "MANTER" ? "primary" : m === "ESTORNAR" ? "secondary" : "danger"} className="w-full" disabled={!!motivoBloqueio || (!!enviando && enviando !== m)}
                loading={enviando === m} onClick={() => (m === "EXCLUIR" && repetido ? setAlcance("esta") : void desfazer(m))} data-confirmar-desfazer={m}>{opcoes[m].botao}</Button>
            </section>
          );
        })}
      </div>}

      <p className="text-xs text-ink-muted">{MSG_LINHA_PENDENTE} {previa.tarifa > 0 && <span data-tarifa-sai>{MSG_DESFAZER.tarifaSai(formatarMoeda(previa.tarifa))} </span>}{NADA_CANCELA}</p>

      <FormField label="Motivo (opcional)">
        <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={500} aria-label="Motivo" placeholder="Fica no histórico do lançamento" data-motivo-desfazer />
      </FormField>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="secondary" onClick={() => (alcance ? setAlcance(null) : onFechar(false))} disabled={!!enviando}>Voltar</Button>
        {alcance && <Button variant="danger" loading={enviando === "EXCLUIR"} onClick={() => void desfazer("EXCLUIR")} data-confirmar-alcance>{opcoes.EXCLUIR.botao}</Button>}
      </div>
    </div>
  );
}
