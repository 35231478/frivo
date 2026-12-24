"use client";

import { useRef, useState } from "react";
import { TrendingDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { FormField } from "@/components/ui/form-field";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/avisos";
import { formatarMoeda } from "@/lib/utils";

/** Uma conta marcada; `motivo` = por que ela não vira perda (com boleto em aberto, por exemplo) */
export interface ContaDaPerda { id: string; numero: string; saldo: number; motivo: string | null }

const contas = (n: number) => `${n} ${n === 1 ? "conta" : "contas"}`;
const soma = (l: readonly ContaDaPerda[]) => l.reduce((s, c) => s + Math.round(c.saldo * 100), 0) / 100;

/**
 * Marcar como perda as contas marcadas de um cliente, em Inadimplentes. Cada conta passa pela mesma rota e pelas mesmas
 * regras da perda de uma conta só: a que não pode fica de fora, com o motivo, e as outras seguem.
 */
export function PerdaEmLote({ contas: marcadas, onPronto, onMudou, onCancelar }: {
  contas: ContaDaPerda[]; onPronto: () => void; /** Parte das contas virou perda e a janela continua aberta */ onMudou: () => void; onCancelar: () => void;
}) {
  const [lista, setLista] = useState(marcadas);
  const [motivo, setMotivo] = useState("");
  const [comMotivo, setComMotivo] = useState(false);
  const [feitas, setFeitas] = useState<number | null>(null);
  const trava = useRef(false);
  const vao = lista.filter((c) => !c.motivo), ficam = lista.filter((c) => c.motivo);
  const salvando = feitas !== null;

  async function marcar() {
    if (trava.current || !vao.length) return;
    trava.current = true; setFeitas(0);
    const recusas = new Map<string, string>();
    // Uma por vez: cada conta trava o próprio registro e grava o próprio histórico
    for (const [i, c] of vao.entries()) {
      try {
        const r = await fetch(`/api/contas-receber/${c.id}/perda`, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ motivo: motivo.trim() || undefined }),
        });
        if (!r.ok) recusas.set(c.id, (await r.json().catch(() => ({}))).erro ?? "Não foi possível marcar como perda. Tente de novo.");
      } catch { recusas.set(c.id, "Sem conexão. Confira a situação da conta."); }
      setFeitas(i + 1);
    }
    trava.current = false; setFeitas(null);
    const marcou = vao.filter((c) => !recusas.has(c.id));
    if (marcou.length) toast(`${contas(marcou.length)}: perda de ${formatarMoeda(soma(marcou))} registrada.`, "sucesso");
    if (!recusas.size) { onPronto(); return; }
    // As recusadas ficam na janela, com o motivo de cada uma
    setLista([...vao.filter((c) => recusas.has(c.id)).map((c) => ({ ...c, motivo: recusas.get(c.id)! })), ...ficam]);
    if (marcou.length) onMudou();
  }

  return (
    <div className="space-y-4" data-perda-em-lote>
      {vao.length > 0 && (
        <p className="text-sm text-ink" data-texto-perda-lote>
          <strong>{contas(vao.length)}</strong>: <strong className="tabular-nums" data-valor-perda-lote>{formatarMoeda(soma(vao))}</strong> {vao.length === 1 ? "sai" : "saem"} do a receber e {vao.length === 1 ? "passa" : "passam"} a perda.
          {" "}As notas fiscais continuam emitidas.
          {" "}<Dica rotulo="Perda" texto="A perda entra na data de hoje. O valor já recebido continua recebido. Se houver pagamento depois, a ação é Reverter perda, em cada conta." />
        </p>
      )}
      {ficam.length > 0 && (
        <div role="alert" className="rounded-card bg-surface-alt px-3 py-2 text-sm text-ink" data-ficam-de-fora>
          <p className="font-medium">{contas(ficam.length)} {ficam.length === 1 ? "continua" : "continuam"} a receber:</p>
          <ul className="mt-1 space-y-0.5">{ficam.map((c) => <li key={c.id}><span className="text-ink-muted">{c.numero}</span> · {c.motivo}</li>)}</ul>
        </div>
      )}
      {vao.length > 0 && !comMotivo && (
        <button type="button" onClick={() => setComMotivo(true)} className="text-sm font-medium text-acento hover:underline" data-adicionar-motivo>Adicionar motivo</button>
      )}
      {vao.length > 0 && comMotivo && <FormField label="Motivo" hint="Opcional. Fica no histórico de cada conta.">
        <Textarea autoFocus value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={500} aria-label="Motivo da perda" />
      </FormField>}
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="secondary" onClick={onCancelar} disabled={salvando}>{vao.length ? "Voltar" : "Fechar"}</Button>
        {vao.length > 0 && (
          <Button variant="danger" loading={salvando} onClick={marcar} data-confirmar-perda-lote>
            <TrendingDown className="w-4 h-4" /> {salvando && vao.length > 1 ? `Marcando ${Math.min(feitas! + 1, vao.length)} de ${vao.length}` : "Marcar como perda"}
          </Button>
        )}
      </div>
    </div>
  );
}
