import Link from "next/link";
import { FileBadge } from "lucide-react";
import { dataBR } from "@/lib/pmoc";

/** PMOC B-1: na ficha do contrato, o(s) plano(s) PMOC ligado(s) a ele (o vínculo é feito no plano) */
export function PlanosDoContrato({ planos }: { planos: { id: string; nome: string; dataInicio: Date | string; dataExpiracao: Date | string }[] }) {
  if (!planos.length) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted" data-pmoc-do-contrato>
      <FileBadge className="w-3.5 h-3.5 shrink-0" aria-hidden />
      <span>PMOC:</span>
      {planos.map((p) => (
        <Link key={p.id} href={`/pmoc/${p.id}`} className="font-medium text-primary-600 hover:underline" data-pmoc-ligado={p.id}>
          {p.nome} <span className="text-ink-muted font-normal">({dataBR(p.dataInicio)} – {dataBR(p.dataExpiracao)})</span>
        </Link>
      ))}
    </span>
  );
}
