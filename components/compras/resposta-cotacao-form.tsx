"use client";

import { InputData } from "@/components/ui/input-data";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { formatarMoeda } from "@/lib/utils";
import { erroDaResposta, totalDaCotacao, type ItemCotado } from "@/lib/compras/cotacao";

export interface RespostaInicial {
  precos: { pedidoItemId: string; valorUnitario: number | null; disponivel: boolean; observacao: string | null }[];
  prazoEntregaDias: number | null; validadeEm: string | null; frete: number | null; condicaoPagamento: string | null; observacao: string | null;
}

export interface DadosResposta {
  precos: { pedidoItemId: string; valorUnitario: number | null; disponivel: boolean }[];
  prazoEntregaDias: number | null; validadeEm: string | null; frete: number | null;
  condicaoPagamento: string | null; observacao: string | null; respondente?: string | null;
}

/** "12,50" ou "1.234,5" → número; vazio = null; inválido = NaN */
function lerValor(v: string): number | null {
  const t = v.trim();
  if (!t) return null;
  return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
}
const paraCampo = (n: number | null) => (n == null ? "" : String(n).replace(".", ","));

/**
 * Frente F, item 3: o formulário da resposta da cotação. O mesmo no link do fornecedor (público, com "Seu nome") e na
 * tela do pedido, quando o comprador digita o que recebeu por telefone ou e-mail. Cada item tem o preço unitário ou
 * "Não tenho"; embaixo, frete, prazo, validade, condição de pagamento e observação. O total aparece enquanto digita.
 */
export function RespostaCotacaoForm({ itens, inicial, publico = false, rotuloEnviar, onEnviar, onCancelar }: {
  itens: ItemCotado[]; inicial: RespostaInicial; publico?: boolean; rotuloEnviar: string;
  /** Devolve a mensagem de erro (ou null quando deu certo) */
  onEnviar: (d: DadosResposta) => Promise<string | null>;
  onCancelar?: () => void;
}) {
  const doItem = (id: string) => inicial.precos.find((p) => p.pedidoItemId === id);
  const [valores, setValores] = useState<Record<string, string>>(() => Object.fromEntries(itens.map((i) => [i.id, paraCampo(doItem(i.id)?.valorUnitario ?? null)])));
  const [semItem, setSemItem] = useState<Record<string, boolean>>(() => Object.fromEntries(itens.map((i) => [i.id, doItem(i.id)?.disponivel === false])));
  const [frete, setFrete] = useState(paraCampo(inicial.frete));
  const [prazo, setPrazo] = useState(inicial.prazoEntregaDias == null ? "" : String(inicial.prazoEntregaDias));
  const [validade, setValidade] = useState(inicial.validadeEm ?? "");
  const [condicao, setCondicao] = useState(inicial.condicaoPagamento ?? "");
  const [obs, setObs] = useState(inicial.observacao ?? "");
  const [respondente, setRespondente] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const precos = itens.map((i) => ({ pedidoItemId: i.id, valorUnitario: semItem[i.id] ? null : lerValor(valores[i.id] ?? ""), disponivel: !semItem[i.id] }));
  const freteN = lerValor(frete);
  const invalido = precos.some((p) => p.valorUnitario != null && !(Number.isFinite(p.valorUnitario) && p.valorUnitario >= 0)) || (freteN != null && !(Number.isFinite(freteN) && freteN >= 0));
  const { total, cobertos } = totalDaCotacao(itens, { frete: invalido ? null : freteN, precos: precos.map((p) => ({ ...p, valorUnitario: p.valorUnitario != null && Number.isFinite(p.valorUnitario) ? p.valorUnitario : null })) });

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (invalido) { setErro("Confira os valores: use números como 12,50."); return; }
    const falta = erroDaResposta({ precos });
    if (falta) { setErro(falta); return; }
    const prazoN = prazo.trim() ? Number(prazo) : null;
    if (prazoN != null && !(Number.isInteger(prazoN) && prazoN >= 0)) { setErro("Prazo de entrega em dias inteiros."); return; }
    setEnviando(true); setErro(null);
    const msg = await onEnviar({
      precos, prazoEntregaDias: prazoN, validadeEm: validade || null, frete: freteN,
      condicaoPagamento: condicao.trim() || null, observacao: obs.trim() || null, ...(publico && { respondente: respondente.trim() || null }),
    });
    setEnviando(false);
    if (msg) setErro(msg);
  }

  return (
    <form onSubmit={enviar} className="space-y-4" noValidate data-form-resposta-cotacao>
      <ul className="divide-y divide-surface-border border border-surface-border rounded-lg" data-itens-resposta>
        {itens.map((i) => (
          <li key={i.id} className="px-3 py-2.5 flex flex-col sm:flex-row sm:items-center gap-2" data-item-resposta={i.id}>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-ink">{i.descricao}</p>
              <p className="text-xs text-ink-muted">{i.quantidade.toLocaleString("pt-BR")} {i.unidade}</p>
            </div>
            <div className="flex items-center gap-3">
              <Input
                inputMode="decimal" aria-label={`Preço unitário de ${i.descricao}`} placeholder="R$ por unidade" className="w-36"
                value={semItem[i.id] ? "" : valores[i.id] ?? ""} disabled={semItem[i.id]}
                onChange={(e) => { setValores((v) => ({ ...v, [i.id]: e.target.value })); setErro(null); }} data-preco-item={i.id}
              />
              <label className="inline-flex items-center gap-1.5 text-xs text-ink-muted whitespace-nowrap">
                <input type="checkbox" checked={!!semItem[i.id]} onChange={(e) => { setSemItem((s) => ({ ...s, [i.id]: e.target.checked })); setErro(null); }} data-sem-item={i.id} />
                Não tenho
              </label>
            </div>
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <FormField label="Frete (R$)"><Input inputMode="decimal" value={frete} onChange={(e) => setFrete(e.target.value)} data-frete-cotacao /></FormField>
        <FormField label="Entrega (dias)"><Input inputMode="numeric" value={prazo} onChange={(e) => setPrazo(e.target.value)} data-prazo-cotacao /></FormField>
        <FormField label="Válida até"><span data-validade-cotacao><InputData value={validade} onChange={setValidade} /></span></FormField>
        <FormField label="Pagamento"><Input value={condicao} maxLength={200} placeholder="Ex.: 28 dias" onChange={(e) => setCondicao(e.target.value)} data-condicao-cotacao /></FormField>
      </div>
      <FormField label="Observação"><Textarea rows={2} value={obs} maxLength={1000} onChange={(e) => setObs(e.target.value)} data-observacao-cotacao /></FormField>
      {publico && <FormField label="Seu nome"><Input value={respondente} maxLength={120} onChange={(e) => setRespondente(e.target.value)} data-respondente-cotacao /></FormField>}
      <p className="text-sm text-ink" data-total-resposta>
        Total: <span className="font-semibold tabular-nums">{formatarMoeda(total)}</span>
        <span className="text-ink-muted"> · {cobertos} de {itens.length} {itens.length === 1 ? "item" : "itens"}{freteN ? " · com frete" : ""}</span>
      </p>
      {erro && <p role="alert" className="text-sm text-atrasado font-medium" data-erro-resposta>{erro}</p>}
      <div className="flex justify-end gap-2">
        {onCancelar && <Button type="button" variant="secondary" onClick={onCancelar}>Cancelar</Button>}
        <Button type="submit" loading={enviando} data-enviar-resposta>{rotuloEnviar}</Button>
      </div>
    </form>
  );
}
