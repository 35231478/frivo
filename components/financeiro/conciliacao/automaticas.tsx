"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { SEM_PERMISSAO_CONCILIAR } from "@/lib/financeiro/conciliacao-permissao";
import { MSG_AUTOMATICA } from "@/lib/financeiro/conciliacao-automatica";

/** Desfaz, num clique, as conciliações automáticas de uma importação (sem perguntar antes: refazer é importar de novo) */
export function useDesfazerAutomaticas(importacaoId: string, aoDesfazer?: () => void) {
  const router = useRouter();
  const [desfazendo, setDesfazendo] = useState(false);
  async function desfazer() {
    if (desfazendo) return;
    setDesfazendo(true);
    try {
      const r = await fetch("/api/financeiro/conciliacao/automaticas/desfazer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ importacaoId }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível desfazer. Tente de novo.", "erro"); return; }
      const falhas: { erro: string }[] = d.falhas ?? [];
      if (falhas.length) toast(`${MSG_AUTOMATICA.desfeitas(d.desfeitas)} ${falhas.length === 1 ? "1 não deu" : `${falhas.length} não deram`}: ${falhas[0].erro}`, "erro");
      else { toast(MSG_AUTOMATICA.desfeitas(d.desfeitas)); aoDesfazer?.(); }
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setDesfazendo(false); }
  }
  return { desfazer, desfazendo };
}

const CHAVE = "frivo:conciliacao-automatica-vista";

/**
 * "N lançamentos conciliados sozinhos", com o Desfazer, no detalhe da conta: fica até a pessoa fechar (o aviso fechado
 * não volta para aquela importação, neste navegador).
 */
export function AvisoAutomaticas({ importacaoId, quantidade }: { importacaoId: string; quantidade: number }) {
  const podeConc = usePermissoes().pode("financeiro", "conciliar");
  const [visto, setVisto] = useState(true);
  useEffect(() => { try { setVisto(localStorage.getItem(CHAVE) === importacaoId); } catch { setVisto(false); } }, [importacaoId]);
  const { desfazer, desfazendo } = useDesfazerAutomaticas(importacaoId);
  if (visto) return null;
  const fechar = () => { setVisto(true); try { localStorage.setItem(CHAVE, importacaoId); } catch { /* sem armazenamento: some só agora */ } };
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-ok/30 bg-ok-claro px-4 py-3 text-sm text-ok-texto" data-aviso-automaticas>
      <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1"><b>{MSG_AUTOMATICA.sozinhos(quantidade)}</b> na última importação.</p>
      <Button size="sm" variant="outline" onClick={() => void desfazer()} loading={desfazendo} disabled={!podeConc} title={podeConc ? undefined : SEM_PERMISSAO_CONCILIAR} data-desfazer-automaticas>Desfazer</Button>
      <button type="button" onClick={fechar} aria-label="Fechar aviso" className="p-1 rounded-lg hover:bg-white/60" data-fechar-aviso><X className="w-4 h-4" /></button>
    </div>
  );
}
