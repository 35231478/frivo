"use client";

import { useEffect, useState } from "react";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { MODOS_DESFAZER, opcoesDoDesfazer, type ModoDesfazer, type PreviaDesfazer } from "@/lib/financeiro/conciliacao-desfazer";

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
 * Desfazer conciliação com as 3 opções do Conta Azul (lib/financeiro/conciliacao-desfazer): só desfazer, voltar o
 * lançamento para em aberto ou excluí-lo. A opção que não serve fica desabilitada com o motivo (fatura, contrato,
 * boleto pago no banco...). `movimento` é a linha do extrato ("r-", "p-", "ts-", "te-" e o id).
 */
export function DesfazerConciliacao({ movimento, onFechar }: { movimento: string; onFechar: (feito: boolean) => void }) {
  const [previa, setPrevia] = useState<PreviaDesfazer | null>(null);
  const [erroPrevia, setErroPrevia] = useState("");
  const [modo, setModo] = useState<ModoDesfazer>("MANTER");
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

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

  async function desfazer() {
    if (!previa) return;
    if (modo !== "MANTER" && motivo.trim().length < 3) { setErro("Informe o motivo."); return; }
    setErro(""); setEnviando(true);
    const r = await fetch("/api/financeiro/conciliacao/desfazer", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ movimento, modo, ...(modo !== "MANTER" && { motivo: motivo.trim() }) }),
    }).catch(() => null);
    const d = await r?.json().catch(() => null);
    setEnviando(false);
    if (!r?.ok) { setErro(d?.erro ?? "Não foi possível desfazer a conciliação. Tente de novo."); return; }
    toast(FEITO[modo]);
    onFechar(true);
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
  const l = previa.linha;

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

      <div className="space-y-2" role="radiogroup" aria-label="Como desfazer">
        {MODOS_DESFAZER.map((m) => {
          const motivoBloqueio = bloqueio(m);
          return (
            <label key={m} className={cn("flex items-start gap-2 rounded-lg border px-3 py-2 text-sm", motivoBloqueio ? "border-surface-border opacity-70 cursor-not-allowed" : "cursor-pointer", modo === m ? "border-primary-500 bg-primary-50" : "border-surface-border")} data-modo-desfazer={m} data-bloqueado={motivoBloqueio ? "" : undefined}>
              <input type="radio" name="modo-desfazer" className="mt-1" checked={modo === m} disabled={!!motivoBloqueio} onChange={() => { setModo(m); setErro(""); }} />
              <span className="min-w-0">
                <span className="font-medium text-ink">{opcoes[m].titulo}</span>
                <span className="block text-xs text-ink-muted">{opcoes[m].texto}</span>
                {motivoBloqueio && <span className="block text-xs text-atrasado-texto mt-0.5" data-motivo-bloqueio>{motivoBloqueio}</span>}
              </span>
            </label>
          );
        })}
      </div>

      <div className="space-y-1 text-xs text-ink-muted">
        <p>{MSG_LINHA_PENDENTE}</p>
        {modo === "EXCLUIR" && previa.outrasLinhas > 0 && <p data-aviso-outra-conta>{MSG_OUTRA_CONTA}</p>}
        {modo !== "MANTER" && <p>{NADA_CANCELA}</p>}
      </div>

      {modo !== "MANTER" && (
        <FormField label="Motivo" required>
          <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={500} aria-label="Motivo" data-motivo-desfazer />
        </FormField>
      )}

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="secondary" onClick={() => onFechar(false)} disabled={enviando}>Voltar</Button>
        <Button variant={modo === "MANTER" ? "primary" : "danger"} onClick={desfazer} loading={enviando} data-confirmar-desfazer={modo}>{opcoes[modo].botao}</Button>
      </div>
    </div>
  );
}
