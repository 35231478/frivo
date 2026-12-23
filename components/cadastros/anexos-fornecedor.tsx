"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { AnexosManager } from "@/components/forms/anexos-manager";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

type Anexo = { id: string; nome: string; tipo: string; tamanho: number; criadoEm: string };

/**
 * Anexos do fornecedor (contrato, tabela de preços, certidões), no fim da gaveta do cadastro: na visualização só lista
 * e abre; na edição envia e tira (cada arquivo grava na hora, como os anexos do cliente). Rota: /api/fornecedores/[id]/anexos.
 */
export function AnexosFornecedor({ fornecedorId, somenteLeitura, semTitulo = false }: { fornecedorId: string; somenteLeitura: boolean; semTitulo?: boolean }) {
  const base = `/api/fornecedores/${fornecedorId}/anexos`;
  const [anexos, setAnexos] = useState<Anexo[] | null>(null);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    let vivo = true;
    fetch(base).then((r) => (r.ok ? r.json() : Promise.reject())).then((d: Anexo[]) => { if (vivo) setAnexos(d); }).catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [base, tentativa]);
  return (
    <section data-anexos-fornecedor={fornecedorId}>
      {!semTitulo && <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-muted pt-2 pb-1 border-b border-surface-border mb-3">Anexos</h4>}
      {erro ? <ErroAoCarregar compacto oque="os anexos" onTentar={() => { setErro(false); setTentativa((n) => n + 1); }} />
        : !anexos ? <p className="text-sm text-ink-muted inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</p>
        : <AnexosManager base={base} anexosIniciais={anexos} somenteLeitura={somenteLeitura} />}
    </section>
  );
}
