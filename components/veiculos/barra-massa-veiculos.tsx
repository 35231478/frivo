"use client";

import { useEffect, useState } from "react";
import { BarraAcoesMassa } from "@/components/acoes-massa/barra";
import { fraseContasDoLote, listaDeContas, type ContasDoLote } from "@/lib/veiculos/contas-veiculo";

function PreviaInativar({ ids }: { ids: string[] }) {
  const [p, setP] = useState<{ previa: ContasDoLote | null } | "falhou" | null>(null);
  const chave = ids.join(",");
  useEffect(() => {
    let vivo = true;
    fetch("/api/veiculos/contas-em-aberto", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: chave.split(",") }) })
      .then(async (r) => { const d = await r.json().catch(() => null); if (vivo) setP(r.ok && d ? d : "falhou"); })
      .catch(() => { if (vivo) setP("falhou"); });
    return () => { vivo = false; };
  }, [chave]);
  if (!p) return <p className="text-ink-muted">Verificando contas a pagar…</p>;
  if (p === "falhou") return <p role="alert">Não foi possível verificar as contas a pagar. Confira no Financeiro antes de inativar.</p>;
  if (!p.previa) return <p>Os vínculos com colaborador e equipe continuam.</p>;
  return (
    <div data-contas-lote={p.previa.contas}>
      <p className={p.previa.contas ? "font-medium" : undefined}>{fraseContasDoLote(p.previa)}</p>
      {p.previa.contas > 0 && <p className="mt-1 text-ink-muted break-words">{listaDeContas(p.previa.placas)}. As contas continuam no Financeiro.</p>}
    </div>
  );
}

/** A barra de seleção de Veículos: antes de inativar em lote, as contas a pagar que continuam em aberto */
export function BarraMassaVeiculos() {
  return <BarraAcoesMassa previa={(acao, ids) => (acao === "inativar" ? <PreviaInativar ids={ids} /> : null)} />;
}
