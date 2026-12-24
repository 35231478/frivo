"use client";

import { useEffect, useState } from "react";
import { BarraAcoesMassa } from "@/components/acoes-massa/barra";
import { fraseDoLote, type PendenciasDoLote } from "@/lib/clientes/pendencias";

function PreviaInativar({ ids }: { ids: string[] }) {
  const [p, setP] = useState<PendenciasDoLote | "falhou" | null>(null);
  const chave = ids.join(",");
  useEffect(() => {
    let vivo = true;
    fetch("/api/clientes/pendencias", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: chave.split(",") }) })
      .then(async (r) => { const d = await r.json().catch(() => null); if (vivo) setP(r.ok && d ? d : "falhou"); })
      .catch(() => { if (vivo) setP("falhou"); });
    return () => { vivo = false; };
  }, [chave]);
  if (!p) return <p className="text-ink-muted">Verificando pendências…</p>;
  if (p === "falhou") return <p role="alert">Não foi possível verificar as pendências. Confira contratos, OS e contas antes de inativar.</p>;
  return (
    <div data-pendencias-lote={p.comPendencia}>
      <p className={p.comPendencia ? "font-medium" : undefined}>{fraseDoLote(p)}</p>
      {p.nomes.length > 0 && <p className="mt-1 text-ink-muted break-words">{p.nomes.join(", ")}{p.comPendencia > p.nomes.length ? ` e mais ${p.comPendencia - p.nomes.length}` : ""}</p>}
      {p.comPendencia > 0 && <p className="mt-1 text-ink-muted">Contratos seguem gerando OS e cobrança até o encerramento.</p>}
    </div>
  );
}

/** A barra de seleção de Clientes e fornecedores: antes de inativar em lote, o que segue em andamento */
export function BarraMassaClientes(props: Omit<NonNullable<Parameters<typeof BarraAcoesMassa>[0]>, "previa">) {
  return <BarraAcoesMassa {...props} previa={(acao, ids) => (acao === "inativar" ? <PreviaInativar ids={ids} /> : null)} />;
}
