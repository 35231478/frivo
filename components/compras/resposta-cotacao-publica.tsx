"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatarMoeda } from "@/lib/utils";
import type { ItemCotado } from "@/lib/compras/cotacao";
import type { CotacaoTela } from "@/lib/compras/cotacao-server";
import { RespostaCotacaoForm, type DadosResposta } from "@/components/compras/resposta-cotacao-form";

/**
 * Frente F, item 3: a resposta do fornecedor no link público. Enviar mostra o "Recebemos"; dá para mudar enquanto a
 * empresa não escolher. Fechada (escolhida ou pedido encerrado): só o aviso e o total que ele mandou.
 */
export function RespostaCotacaoPublica({ token, empresa, itens, cotacao, fechada, contato }: {
  token: string; empresa: string; itens: ItemCotado[]; cotacao: CotacaoTela; fechada: boolean; contato: string | null;
}) {
  const [enviada, setEnviada] = useState(false);
  const [atual, setAtual] = useState(cotacao);

  async function enviar(d: DadosResposta): Promise<string | null> {
    try {
      const r = await fetch(`/api/publico/cotacoes/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return j.erro ?? "Não foi possível enviar. Tente de novo.";
      setAtual((c) => ({ ...c, ...d, precos: d.precos.map((p) => ({ ...p, observacao: null })), situacao: "RESPONDIDA" }));
      setEnviada(true);
      return null;
    } catch { return "Sem conexão. Tente de novo."; }
  }

  if (fechada) {
    return (
      <section className="card-padded space-y-2 text-sm" data-cotacao-fechada>
        <p className="font-medium text-ink">Esta cotação foi encerrada.</p>
        <p className="text-ink-muted">{atual.situacao === "ESCOLHIDA" ? `${empresa} escolheu a sua proposta. Obrigado.` : `${empresa} já concluiu esta compra. Obrigado pela atenção.`}</p>
        {atual.respondidaEm && <p className="text-ink-muted">Sua proposta: {formatarMoeda(atual.total)}.</p>}
        {contato && <p className="text-ink-muted">Dúvidas: {contato}</p>}
      </section>
    );
  }

  if (enviada) {
    return (
      <section className="card-padded space-y-3 text-sm" data-cotacao-enviada>
        <p className="flex items-center gap-2 font-semibold text-ok-texto"><CheckCircle2 className="w-5 h-5" aria-hidden /> Recebemos a sua proposta.</p>
        <p className="text-ink-muted">{empresa} vai comparar as propostas e avisar. Dá para mudar a resposta enquanto a compra não for decidida.</p>
        <Button variant="secondary" size="sm" onClick={() => setEnviada(false)} data-mudar-resposta>Mudar a resposta</Button>
      </section>
    );
  }

  return (
    <section className="card-padded space-y-3" data-responder-cotacao>
      <div>
        <h2 className="text-base font-semibold text-ink">{atual.respondidaEm ? "Sua proposta (dá para mudar)" : "Sua proposta"}</h2>
        <p className="text-sm text-ink-muted">Informe o preço por unidade de cada item. Marque “Não tenho” no que não puder fornecer.</p>
      </div>
      <RespostaCotacaoForm itens={itens} inicial={atual} publico rotuloEnviar="Enviar proposta" onEnviar={enviar} />
    </section>
  );
}
