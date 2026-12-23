import Link from "next/link";
import { DoorClosed } from "lucide-react";
import { dataBR } from "@/lib/encerramento/regras";
import { ReativarConta } from "@/components/encerramento/reativar-conta";

/** A faixa do topo da conta em encerramento: explica por que nada grava, até quando dá para voltar, e reativa em um clique */
export function AvisoContaEncerrando({ reativarAte }: { reativarAte: string | null }) {
  return (
    <div role="status" data-aviso-conta-encerrando
      className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-atencao/30 bg-atencao-claro px-4 sm:px-6 py-1.5 text-xs text-atencao-texto print:hidden">
      <DoorClosed className="w-3.5 h-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        Conta em encerramento, somente leitura.{reativarAte ? ` Prazo para reativar: ${dataBR(reativarAte)}.` : ""}{" "}
        <Link href="/configuracoes?secao=encerrar-conta" className="underline underline-offset-2">Ver detalhes</Link>
      </span>
      <ReativarConta variante="secondary" className="h-8 text-xs" />
    </div>
  );
}
