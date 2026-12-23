"use client";

import { useEffect, useState } from "react";
import { Paperclip, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { formatarData, formatarMoeda } from "@/lib/utils";
import type { ContaDoDocumento } from "@/lib/importacoes/anexar-server";

/** Importações: escolher a conta a pagar que já existe para receber o arquivo. As parecidas vêm primeiro. */
export function AnexarEmConta({ docId, lancamentoId = null, aoFechar, aoAnexar }: { docId: string; lancamentoId?: string | null; aoFechar: () => void; aoAnexar: (numero: string) => void }) {
  const [q, setQ] = useState("");
  const [contas, setContas] = useState<ContaDoDocumento[] | null>(null);
  const [erro, setErro] = useState("");
  const [gravando, setGravando] = useState("");
  const url = `/api/contas-pagar/importacoes/${docId}/conta`;

  useEffect(() => {
    let vale = true;
    const espera = setTimeout(async () => {
      try {
        const r = await fetch(`${url}?q=${encodeURIComponent(q.trim())}${lancamentoId ? `&lancamento=${encodeURIComponent(lancamentoId)}` : ""}`);
        const d = await r.json();
        if (!vale) return;
        if (r.ok) { setContas(d.contas); setErro(""); } else setErro(d.erro ?? "Não foi possível pesquisar.");
      } catch { if (vale) setErro("Sem conexão. Tente de novo."); }
    }, q ? 300 : 0);
    return () => { vale = false; clearTimeout(espera); };
  }, [q, url, lancamentoId]);

  async function anexar(c: ContaDoDocumento) {
    setGravando(c.id);
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contaId: c.id, ...(lancamentoId && { lancamentoId }) }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível anexar.", "erro"); return; }
      aoAnexar(d.numero);
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setGravando(""); }
  }

  const grupo = (titulo: string, lista: ContaDoDocumento[]) => lista.length > 0 && (
    <div className="space-y-1.5">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{titulo}</h3>
      <ul className="divide-y divide-surface-border rounded-lg border border-surface-border">
        {lista.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5" data-conta-para-anexar={c.id} data-parecida={c.parecida || undefined}>
            <span className="min-w-0 flex-1 basis-48 text-sm">
              <span className="block truncate font-medium text-ink">{c.descricao}</span>
              <span className="block text-xs text-ink-muted">{[c.numero, c.fornecedor, c.vencimento && `vence em ${formatarData(c.vencimento)}`, c.paga && "paga"].filter(Boolean).join(" · ")}</span>
            </span>
            <span className="text-sm font-semibold tabular-nums">{formatarMoeda(c.valor)}</span>
            <button type="button" className="btn-secondary h-9 px-3 py-0" disabled={!!gravando} onClick={() => anexar(c)} data-anexar-aqui>{gravando === c.id ? "Anexando…" : "Anexar"}</button>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <Modal aberto onFechar={aoFechar} titulo="Anexar a uma conta" tamanho="lg">
      <div className="space-y-4" data-janela-anexar-conta>
        <p className="flex items-start gap-2 text-sm text-ink-muted"><Paperclip className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />O arquivo entra na conta escolhida. Valor e vencimento da conta não mudam.</p>
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden />
          <Input className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} maxLength={100} placeholder="Número, descrição ou fornecedor" aria-label="Pesquisar conta a pagar" />
        </label>
        {erro ? <p className="text-sm text-atrasado" role="alert">{erro}</p>
          : !contas ? <p className="text-sm text-ink-muted" role="status">Carregando…</p>
          : contas.length === 0 ? <p className="text-sm text-ink-muted" role="status" data-sem-contas>{q.trim() ? "Nenhuma conta encontrada." : "Nenhuma conta parecida. Pesquise pelo número ou pelo fornecedor."}</p>
          : <>{grupo("Contas parecidas", contas.filter((c) => c.parecida))}{grupo("Outras contas", contas.filter((c) => !c.parecida))}</>}
      </div>
    </Modal>
  );
}
