"use client";

import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/avisos";
import { EditorPedido } from "@/components/compras/editor-pedido";
import { useTelaCheia } from "@/components/ui/tela-cheia";

import type { PedidoTela } from "@/lib/compras/pedido";

export function NovoPedidoAvulso({ modelo }: { modelo?: PedidoTela }) {
  const router = useRouter();
  // Na tela cheia, o Cancelar é o X: volta para onde a pessoa estava, perguntando antes de descartar
  const telaCheia = useTelaCheia();
  return (
    <EditorPedido
      modelo={modelo}
      avulso={!modelo || modelo.origem.tipo === "AVULSO"}
      ordemServicoId={modelo?.origem.os?.id}
      orcamentoId={modelo?.origem.os ? undefined : modelo?.origem.orcamento?.id}
      projetoId={modelo?.origem.obra?.id}
      onCancelar={() => (telaCheia ? telaCheia.voltar() : router.push("/compras/pedidos"))}
      onSalvo={(p) => {
        toast(`Pedido ${p.numero} criado.`);
        router.push(`/compras/pedidos/${p.id}`);
      }}
    />
  );
}
