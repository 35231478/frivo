import Link from "next/link";
import { Lock } from "lucide-react";
import { TelaCheia } from "@/components/ui/tela-cheia";

/** A venda aprovada que já tem nota, recebimento ou boleto: a tela diz o motivo e leva ao registro */
export function VendaSemEdicao({ id, codigo, motivo }: { id: string; codigo?: string | null; motivo: string }) {
  return (
    <TelaCheia titulo={`Editar venda ${codigo ?? ""}`.trim()} lista={`/orcamentos/${id}`}>
      <div className="card-padded flex flex-col items-start gap-4" data-venda-sem-edicao>
        <p className="flex items-start gap-2 text-sm text-ink" role="alert"><Lock className="mt-0.5 h-4 w-4 shrink-0 text-atencao-texto" aria-hidden />{motivo}</p>
        <Link href={`/orcamentos/${id}?aba=cobranca`} className="btn-primary">Abrir a cobrança</Link>
      </div>
    </TelaCheia>
  );
}
