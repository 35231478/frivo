import { FileX } from "lucide-react";

/**
 * SEG-12: o link público de um documento CANCELADO (orçamento, medição, relatório da OS, pedido de compra, aceite)
 * mostra só isto. Nenhum dado do documento (cliente, CNPJ, endereço, valores) e nenhuma marca, como o
 * LinkIndisponivel. Antes a página mostrava o documento inteiro com um aviso de cancelado em cima.
 */
export function DocumentoCancelado() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center" data-documento-cancelado>
      <FileX className="w-12 h-12 text-ink-subtle mb-4" aria-hidden />
      <h1 className="text-xl font-bold text-ink">Documento cancelado</h1>
      <p className="text-sm text-ink-muted mt-2 max-w-sm">
        Este documento foi cancelado pela empresa que o enviou. Se precisar dele, fale com a empresa.
      </p>
    </div>
  );
}
