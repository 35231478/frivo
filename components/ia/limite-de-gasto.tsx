"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { InputNumero } from "@/components/ui/input-numero";
import { toast } from "@/components/ui/avisos";
import { VoltarAoPadrao } from "@/components/config/voltar-ao-padrao";

/** Configurações › Frivo IA: o limite de gasto da empresa no mês, em dólar (a cobrança da Anthropic é em dólar) */
export function LimiteDeGasto({ inicial, padrao, minimo, maximo }: { inicial: number; padrao: number; minimo: number; maximo: number }) {
  const router = useRouter();
  const [valor, setValor] = useState<number | null>(inicial);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    if (valor == null || valor < minimo || valor > maximo) { setErro(`Informe um limite de ${minimo} a ${maximo.toLocaleString("pt-BR")} dólares.`); return; }
    setSalvando(true);
    setErro(null);
    try {
      const r = await fetch("/api/configuracoes/limite-ia", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ limite: valor }) });
      const j = await r.json().catch(() => null) as { limite?: number; erro?: string } | null;
      if (!r.ok || j?.limite == null) { setErro(j?.erro ?? "Não foi possível salvar. Tente de novo."); return; }
      setValor(j.limite);
      toast("Limite de gasto salvo.");
      router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return (
    <section className="bg-white rounded-card border border-surface-border p-4" aria-label="Limite de gasto no mês" data-limite-ia>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <label htmlFor="limite-ia" className="text-sm font-semibold text-ink">Limite de gasto no mês (US$)</label>
            <Dica rotulo="Limite de gasto no mês"
              texto="Ao chegar ao limite, a Frivo IA para até o mês seguinte: chat, orçamento, leitura de documento e textos. O resto do sistema segue normal." />
          </div>
          <InputNumero id="limite-ia" valor={valor} onChange={(v) => { setValor(v); setErro(null); }} className="mt-1.5 w-36"
            aria-invalid={!!erro || undefined} aria-describedby={erro ? "limite-ia-erro" : undefined} data-campo-limite-ia />
        </div>
        <div className="flex flex-wrap gap-2">
          <VoltarAoPadrao aplicar={() => { setValor(padrao); setErro(null); }} disabled={salvando} />
          <Button type="button" onClick={() => void salvar()} loading={salvando} data-salvar-limite-ia>Salvar</Button>
        </div>
      </div>
      {erro && <p id="limite-ia-erro" role="alert" className="mt-2 text-sm font-medium text-atrasado-texto">{erro}</p>}
    </section>
  );
}
