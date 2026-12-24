"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DevolverFornecedor } from "@/components/compras/receber-compra";
import type { DevolucaoDaNota } from "@/lib/compras/devolucao-nota-server";

/** Devolver ao fornecedor, na nota lançada: o mesmo diálogo da compra sem NF */
export function DevolverNota({ notaId, devolucao, contas, jaAberto = false }: {
  notaId: string; devolucao: DevolucaoDaNota; contas: { status: string; saldoRestante: number }[];
  /** Veio do Devolver da lista Compras (?devolver=1): o diálogo já abre */
  jaAberto?: boolean;
}) {
  const router = useRouter();
  const [aberto, setAberto] = useState(jaAberto);
  if (!devolucao.itens.some((i) => i.quantidade - i.devolvido > 1e-6)) return null;
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setAberto(true)} className="max-md:min-h-11" data-devolver-nota><Undo2 className="w-4 h-4" /> Devolver ao fornecedor</Button>
      {aberto && (
        <DevolverFornecedor url={`/api/compras/notas/${notaId}/devolver`} compra={{ ...devolucao.acrescimos, itens: devolucao.itens, contas }}
          onFechar={() => setAberto(false)} onFeito={() => { setAberto(false); router.refresh(); }} />
      )}
    </>
  );
}
