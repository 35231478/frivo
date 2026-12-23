"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { RodapeTelaCheia, SairDaTela } from "@/components/ui/tela-cheia";
import type { TipoPersonalizado } from "@/lib/relatorios/tipos-personalizado";

const MAX_DESCRICAO = 600;

/** O tipo do relatório em cartões e, com a IA ligada, a descrição. O relatório abre já em edição; nada é salvo aqui */
export function NovoPersonalizado({ tipos, comIa }: { tipos: TipoPersonalizado[]; comIa: boolean }) {
  const router = useRouter();
  const [id, setId] = useState(tipos[0].id);
  const [descricao, setDescricao] = useState("");
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const tipo = tipos.find((t) => t.id === id) ?? tipos[0];
  const ia = comIa && tipo.comIa;

  async function gerar() {
    if (descricao.trim().length < 5) { setErro("Descreva o relatório em uma frase."); return; }
    setGerando(true);
    setErro(null);
    try {
      const r = await fetch("/api/financeiro/relatorios/sugestao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ modelo: tipo.id, descricao: descricao.trim() }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.href) { setErro(d.erro ?? "Não foi possível montar o relatório. Tente de novo."); setGerando(false); return; }
      router.push(d.href);
    } catch { setErro("Sem conexão. Tente de novo."); setGerando(false); }
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6" data-novo-personalizado>
      <fieldset>
        <legend className="text-base font-semibold text-ink mb-3">Tipo de relatório</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {tipos.map((t) => (
            <label key={t.id} data-tipo-relatorio={t.id}
              className={cn("flex items-start gap-3 rounded-card border bg-white p-4 cursor-pointer hover:bg-surface-alt/50", t.id === id ? "border-acento ring-1 ring-acento" : "border-surface-border")}>
              <input type="radio" name="tipo" value={t.id} checked={t.id === id} onChange={() => { setId(t.id); setErro(null); }} className="mt-1" />
              <span className="min-w-0"><span className="block font-medium text-ink">{t.nome}</span><span className="block text-sm text-ink-muted">{t.descricao}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      {ia && (
        <div>
          <label htmlFor="descricao-relatorio" className="text-base font-semibold text-ink inline-flex items-center gap-1.5">
            Descrição para a IA
          </label>
          <Dica rotulo="Descrição para a IA" texto="A IA recebe só a descrição e os nomes dos campos. Nenhum lançamento, cliente ou valor é enviado." />
          <textarea id="descricao-relatorio" value={descricao} maxLength={MAX_DESCRICAO} rows={3} onChange={(e) => { setDescricao(e.target.value); setErro(null); }}
            placeholder="Vendas por vendedor, mês a mês, com gráfico" className="input-base w-full mt-2" data-descricao-relatorio />
        </div>
      )}
      <RodapeTelaCheia>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <SairDaTela aoSairFora={() => router.push("/financeiro/relatorios")} />
          <div className="flex items-center gap-3 flex-wrap max-sm:w-full max-sm:justify-end">
            {erro && <p className="text-sm text-atrasado" role="alert">{erro}</p>}
            {ia && <Button type="button" variant="secondary" disabled={gerando} onClick={() => void gerar()} data-gerar-com-ia><Sparkles className="w-4 h-4" aria-hidden /> {gerando ? "Montando…" : "Montar com a IA"}</Button>}
            <Button type="button" disabled={gerando} onClick={() => router.push(tipo.href)} data-continuar>Continuar</Button>
          </div>
        </div>
      </RodapeTelaCheia>
    </div>
  );
}
