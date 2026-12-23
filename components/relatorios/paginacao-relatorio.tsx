"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Paginacao } from "@/components/listagem/listagem-ui";

/**
 * O rodapé da lista de um relatório (lib/relatorios/pagina.ts): o mesmo das listas do financeiro. Muda só `pagina` e
 * `por` no endereço da tela; os filtros ficam como estão.
 */
export function PaginacaoRelatorio({ total, pagina, porPagina, rotulo }: { total: number; pagina: number; porPagina: number; rotulo: string }) {
  const router = useRouter();
  const caminho = usePathname();
  const sp = useSearchParams();
  if (total <= porPagina && pagina === 1) return null;
  const navegar = (mudancas: Record<string, string | null>, manterPagina?: boolean) => {
    const q = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(mudancas)) { if (v === null) q.delete(k); else q.set(k, v); }
    if (!manterPagina) q.delete("pagina");
    const s = q.toString();
    router.push(s ? `${caminho}?${s}` : caminho, { scroll: false });
  };
  return (
    <div className="px-3 py-3 border-t border-surface-border" data-paginacao-relatorio>
      <Paginacao total={total} pagina={pagina} porPagina={porPagina} rotulo={rotulo} onNavegar={navegar} />
    </div>
  );
}
