"use client";

import { useEffect, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { aVista } from "@/components/ui/a-vista";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { ErroAoCarregar } from "@/components/ui/sem-dado";
import { Textarea } from "@/components/ui/textarea";
import { enviarConferindoRepetida } from "@/lib/ao-mesmo-tempo/enviar";
import { lerMotivoExclusao, type PreviaExcluir } from "@/lib/financeiro/excluir-lancamento";
import { MAX_MOTIVO_CANCELAMENTO } from "@/lib/financeiro/motivo-cancelamento";
import { cn, formatarData, formatarMoeda, LABELS_STATUS_CONTA_RECEBER } from "@/lib/utils";
import { LABELS_STATUS_CONTA_PAGAR } from "@/lib/financeiro-status";

const FALHOU = "Não foi possível excluir. Tente de novo.";
const FAIXA = "bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2";

/**
 * Excluir o lançamento (receita e despesa), com todas as parcelas quando é parcelado, e a conta a pagar cancelada. Mostra o que vai
 * sair e, na parcela que impede, o porquê, antes de pedir o motivo. A regra é a do servidor (lib/financeiro/excluir-lancamento).
 */
export function ExcluirParcelado({ lado, contaId, inteiro, onPronto, onCancelar }: {
  lado: "receber" | "pagar";
  /** O lançamento ou qualquer parcela dele */
  contaId: string;
  /** O lançamento, com as parcelas que houver; senão, só a conta a pagar cancelada */
  inteiro: boolean;
  onPronto: () => void; onCancelar: () => void;
}) {
  const base = `/api/contas-${lado}/${contaId}`, alcance = lado === "pagar" && inteiro ? "?lancamento=1" : "";
  const [previa, setPrevia] = useState<PreviaExcluir | null>(null);
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  /** A prévia não veio: o motivo e o Tentar de novo */
  const [semPrevia, setSemPrevia] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let vivo = true;
    fetch(`${base}/exclusao${alcance}`)
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (vivo) { if (r.ok) setPrevia(j); else setSemPrevia(j.erro ?? "Não foi possível carregar. Tente de novo."); }
      })
      .catch(() => vivo && setSemPrevia("Sem conexão. Tente de novo."));
    return () => { vivo = false; };
  }, [base, alcance, tentativa]);

  async function excluir() {
    const lido = lerMotivoExclusao({ motivo });
    if (lido.erro !== undefined) { setErro(lido.erro); return; }
    setErro(""); setSalvando(true);
    try {
      const r = await enviarConferindoRepetida(lado === "pagar" ? `${base}/exclusao${alcance}` : `/api/contas-receber/${previa!.id}`, { motivo: lido.motivo }, "DELETE");
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.erro ?? FALHOU); return; }
      toast(inteiro ? `Lançamento ${previa!.numero} excluído${n ? " com as parcelas" : ""}.` : `Conta ${previa!.numero} excluída.`);
      onPronto();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  const n = previa?.parcelas.length ?? 0;
  const presa = !!previa && (!!previa.impede || previa.parcelas.some((p) => p.impede));
  const situacoes = lado === "receber" ? LABELS_STATUS_CONTA_RECEBER : LABELS_STATUS_CONTA_PAGAR;
  return (
    <div className="space-y-4" data-excluir-parcelado={inteiro ? "inteiro" : "conta"}>
      {erro && <div ref={aVista} role="alert" className={FAIXA} data-erro-excluir>{erro}</div>}
      {semPrevia && <ErroAoCarregar oque="o lançamento" motivo={semPrevia} onTentar={() => { setSemPrevia(""); setTentativa((n) => n + 1); }} data-erro-previa />}
      {!previa && !semPrevia && <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" /> Carregando…</p>}
      {previa && (
        <>
          <p className="text-sm text-ink break-words"><strong>{previa.descricao}</strong> · {previa.pessoa} · {formatarMoeda(previa.valor)}</p>
          {previa.impede && <div role="alert" className={FAIXA} data-impede>{previa.impede}</div>}
          {n > 0 && (
            <ul className="max-h-72 overflow-y-auto divide-y divide-surface-border text-sm border border-surface-border rounded-lg" data-parcelas-excluir>
              {previa.parcelas.map((p) => (
                <li key={p.id} className="px-3 py-2" data-parcela-excluir={p.rotulo}>
                  <div className="flex items-center gap-3">
                    <span className="w-10 shrink-0 tabular-nums text-ink-muted">{p.rotulo}</span>
                    <span className="shrink-0 tabular-nums text-ink-muted">{p.vencimento ? formatarData(p.vencimento) : "—"}</span>
                    <span className="min-w-0 truncate text-ink-muted">{situacoes[p.status] ?? p.status}</span>
                    <span className={cn("ml-auto tabular-nums font-medium", p.status === "CANCELADO" ? "text-ink-muted line-through" : "text-ink")}>{formatarMoeda(p.valor)}</span>
                  </div>
                  {p.impede && <p className="mt-1 text-atrasado-texto" data-parcela-impede>Impede a exclusão: {p.impede}</p>}
                </li>
              ))}
            </ul>
          )}
          {!presa && (
            <>
              <p className="text-sm text-ink-muted">
                {n > 0 ? `O lançamento e ${n === 1 ? "a parcela" : `as ${n} parcelas`} saem das listas e dos totais.` : inteiro ? "O lançamento sai das listas e dos totais." : "A conta sai das listas."} O registro e o histórico ficam guardados.
              </p>
              <FormField label="Motivo" required>
                <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={MAX_MOTIVO_CANCELAMENTO} placeholder={n > 0 ? "Ex.: parcelamento lançado errado" : "Ex.: lançado em duplicidade"} aria-label="Motivo" data-motivo-exclusao />
              </FormField>
            </>
          )}
        </>
      )}
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="secondary" onClick={onCancelar} disabled={salvando}>Voltar</Button>
        {previa && !presa && (
          <Button variant="danger" loading={salvando} onClick={excluir} data-confirmar-excluir><Trash2 className="w-4 h-4" /> {inteiro ? "Excluir lançamento" : "Excluir conta"}</Button>
        )}
      </div>
    </div>
  );
}
