import { UserRound } from "lucide-react";
import { resumoDestino, type DestinoPagamento } from "@/lib/reembolso/pagamento";
import { LinkSePode } from "@/components/ui/link-se-pode";

const TIPO: Record<string, string> = { AGRUPADO: "Reembolso agrupado do colaborador", ANTECIPADO: "Reembolso antecipado", AVULSO: "Reembolso" };

/**
 * REEMBOLSO — na conta a pagar: o FAVORECIDO de verdade (o colaborador, com o link da ficha) e para onde pagar
 * (PIX/conta e o titular). A chave aparece inteira só para quem pode ver os dados de pagamento; para os outros,
 * mascarada. Sem dados: "dados de pagamento pendentes".
 */
export function ReembolsoDaConta({ tecnico, tipo, destino, pendentes, mostrarInteiro }: {
  tecnico: { id: string; nome: string } | null; tipo: string | null; destino: DestinoPagamento | null; pendentes: boolean; mostrarInteiro: boolean;
}) {
  if (!tecnico) return null;
  return (
    <div className="card p-4 sm:p-5 space-y-2" data-reembolso-conta>
      <p className="text-sm font-semibold text-ink flex items-center gap-2"><UserRound className="w-4 h-4 text-primary-600" aria-hidden /> Favorecido</p>
      <p className="text-sm">
        <LinkSePode href={`/colaboradores/${tecnico.id}/editar`} className="font-semibold text-primary-600 hover:underline" data-favorecido-colaborador={tecnico.id}>{tecnico.nome}</LinkSePode>
        <span className="text-ink-muted"> · colaborador{tipo ? ` · ${TIPO[tipo] ?? tipo}` : ""}</span>
      </p>
      {tipo && (pendentes || !destino ? (
        <p className="text-sm rounded-lg bg-atencao-claro px-3 py-2 text-atencao-texto" data-dados-pendentes>
          Dados de pagamento pendentes: cadastre o PIX ou a conta na <LinkSePode href={`/colaboradores/${tecnico.id}/editar?secao=pagamento`} className="underline font-medium">ficha do colaborador</LinkSePode>.
        </p>
      ) : (
        <p className="text-sm text-ink" data-destino-pagamento>Pagar para: {resumoDestino(destino, !mostrarInteiro)}</p>
      ))}
    </div>
  );
}
