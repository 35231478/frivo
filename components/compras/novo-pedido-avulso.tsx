"use client";

import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/avisos";
import { EditorPedido } from "@/components/compras/editor-pedido";
import { useTelaCheia } from "@/components/ui/tela-cheia";

export function NovoPedidoAvulso() {
  const router = useRouter();
  // Na tela cheia, o Cancelar é o X: volta para onde a pessoa estava, perguntando antes de descartar
  const telaCheia = useTelaCheia();
  return (
    <EditorPedido
      avulso
      onCancelar={() => (telaCheia ? telaCheia.voltar() : router.push("/compras/pedidos"))}
      onSalvo={(p) => {
        toast(`Pedido ${p.numero} criado.`);
        router.push(`/compras/pedidos/${p.id}`);
      }}
    />
  );
}
