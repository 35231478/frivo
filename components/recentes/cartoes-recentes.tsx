import Link from "next/link";
import { Building2, Calculator, ClipboardList, FileText, HardHat, Thermometer, Truck, Users } from "lucide-react";
import { haQuantoTempo, ROTULO_RECENTE, type TipoRecente } from "@/lib/recentes/regras";
import type { RegistroRecente } from "@/lib/recentes/servidor";

const ICONE: Record<TipoRecente, typeof Users> = {
  cliente: Users, ordem: ClipboardList, orcamento: Calculator, contrato: FileText, equipamento: Thermometer,
  projeto: Building2, veiculo: Truck, colaborador: HardHat,
};

/** Os cartões dos últimos registros abertos (Início e "Ver todas") */
export function CartoesRecentes({ itens, agora = new Date() }: { itens: RegistroRecente[]; agora?: Date }) {
  return (
    <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3" data-recentes>
      {itens.map((r) => {
        const Icone = ICONE[r.tipo];
        return (
          <li key={`${r.tipo}-${r.id}`} className="min-w-0">
            <Link href={r.href} data-recente={r.tipo}
              className="flex items-start gap-3 h-full bg-white rounded-card border border-surface-border px-4 py-3 hover:bg-surface-alt">
              <Icone className="w-5 h-5 mt-0.5 shrink-0 text-ink-muted" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ink truncate" title={r.titulo}>{r.titulo}</span>
                <span className="block text-xs text-ink-muted truncate">{[ROTULO_RECENTE[r.tipo], r.detalhe].filter(Boolean).join(" · ")}</span>
                <span className="block mt-1 text-xs text-ink-muted">{haQuantoTempo(r.em, agora)}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
