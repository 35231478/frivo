import { Lock } from "lucide-react";
import { PortalVazio } from "@/components/portal/portal-ui";

/** Sem a permissão do contato para a seção: o mesmo estado vazio das telas do portal */
export function SemAcesso() {
  return (
    <div className="bg-white rounded-card border border-surface-border shadow-card" data-sem-acesso>
      <PortalVazio icone={Lock} titulo="Sem permissão para ver esta seção." texto="Peça o acesso ao responsável pelo portal na empresa." />
    </div>
  );
}
