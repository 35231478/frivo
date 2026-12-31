"use client";

import { useState } from "react";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { ExcluirParcelado } from "@/components/financeiro/excluir-parcelado";
import { MENSAGEM_EXCLUIR } from "@/lib/financeiro/extrato-acoes";

/** Um lançamento a excluir: a lista dele (receber ou pagar), o id da conta e o número */
export interface ItemExclusao { lista: "receber" | "pagar"; id: string; numero: string }

/** O DELETE de cada lista que tira o lançamento inteiro, com as parcelas */
const urlDe = (i: ItemExclusao) =>
  i.lista === "receber" ? `/api/contas-receber/${encodeURIComponent(i.id)}` : `/api/contas-pagar/${encodeURIComponent(i.id)}/exclusao?lancamento=1`;

/**
 * Excluir lançamento(s) no Extrato e na Competência. Um só: a mesma janela de Contas a receber e a pagar, que mostra as
 * parcelas e o que impede antes de pedir o motivo. Vários: um por um, com o mesmo motivo; o que a regra recusa fica, e a
 * tela diz quantos e por quê.
 */
export function ExcluirLancamento({ itens, onFechar }: { itens: ItemExclusao[]; onFechar: (feito: boolean) => void }) {
  if (itens.length === 1)
    return <ExcluirParcelado lado={itens[0].lista} contaId={itens[0].id} inteiro onPronto={() => onFechar(true)} onCancelar={() => onFechar(false)} />;
  return <ExcluirVarios itens={itens} onFechar={onFechar} />;
}

function ExcluirVarios({ itens, onFechar }: { itens: ItemExclusao[]; onFechar: (feito: boolean) => void }) {
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const listas = [...new Set(itens.map((i) => i.lista))];

  async function excluir() {
    if (motivo.trim().length < 3) { setErro("Informe o motivo."); return; }
    setErro(""); setEnviando(true);
    const recusas: string[] = [];
    for (const i of itens) {
      const res = await fetch(urlDe(i), { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ motivo: motivo.trim() }) }).catch(() => null);
      if (!res?.ok) recusas.push(`${i.numero ? `${i.numero}: ` : ""}${(await res?.json().catch(() => null))?.erro ?? "Não foi possível excluir. Tente de novo."}`);
    }
    setEnviando(false);
    const feitos = itens.length - recusas.length;
    if (recusas.length) {
      if (!feitos) { setErro(recusas.join(" ")); return; }
      toast(`${feitos} de ${itens.length} excluídos. ${recusas.join(" ")}`, "erro");
      onFechar(true);
      return;
    }
    toast(`${feitos} lançamentos excluídos.`);
    onFechar(true);
  }

  return (
    <div className="space-y-4" data-excluir-lancamento={listas.join(" ")}>
      {erro && <div role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-excluir>{erro}</div>}
      <div className="space-y-1 text-sm text-ink" data-resumo-excluir>
        <p><strong>{itens.length}</strong> lançamentos.</p>
        {listas.map((l) => <p key={l}>{MENSAGEM_EXCLUIR[l]}</p>)}
      </div>
      <FormField label="Motivo" required><Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={500} aria-label="Motivo" data-motivo-excluir /></FormField>
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="secondary" onClick={() => onFechar(false)} disabled={enviando}>Voltar</Button>
        <Button variant="danger" onClick={excluir} disabled={enviando} data-confirmar-excluir>Excluir</Button>
      </div>
    </div>
  );
}
