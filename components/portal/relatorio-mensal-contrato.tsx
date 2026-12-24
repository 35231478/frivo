import { Download } from "lucide-react";
import { LocalDoRelatorio } from "@/components/contratos/local-do-relatorio";
import { PortalSecao } from "@/components/portal/portal-ui";
import { mesPadraoDoRelatorio, tituloDoMes } from "@/lib/contratos/relatorio-mensal";
import { hojeISO } from "@/lib/pmoc";

/** `soPorLocal`: o contrato cobre locais que a pessoa não vê (o gerente da loja): só o relatório dos `locais` dela */
export interface ContratoComRelatorio { id: string; numero: string; meses: string[]; locais?: { id: string; nome: string }[]; soPorLocal?: boolean }

/**
 * Portal, rodada 3 (PR 3): o relatório mensal do contrato em PDF, para o fiscal. Um formulário simples por contrato
 * (funciona sem JavaScript): o local (contrato de vários), o mês e "Baixar PDF". O PDF é gerado na hora pela rota do portal.
 */
export function RelatorioMensalContratos({ contratos, hoje = hojeISO() }: { contratos: ContratoComRelatorio[]; hoje?: string }) {
  const comMes = contratos.filter((c) => c.meses.length);
  if (!comMes.length) return null;
  return (
    <PortalSecao titulo="Relatório mensal do contrato" corpo="lista" data-documentos-relatorio-mensal>
      <div className="divide-y divide-surface-linha">
        {comMes.map((c) => (
          <form
            key={c.id} action={`/api/portal/contratos/${encodeURIComponent(c.id)}/relatorio-mensal`} method="get" target="_blank"
            className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4" data-relatorio-mensal-contrato={c.id}
          >
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-ink">Contrato {c.numero}</p>
              {c.soPorLocal && c.locais?.length === 1 && <p className="text-xs text-ink-muted">{c.locais[0].nome}</p>}
            </div>
            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
              <LocalDoRelatorio id={`local-${c.id}`} locais={c.locais ?? []} soPorLocal={c.soPorLocal} className="basis-full sm:basis-auto min-w-0 sm:w-64" />
              <label htmlFor={`mes-${c.id}`} className="sr-only">Mês</label>
              <select
                id={`mes-${c.id}`} name="mes" defaultValue={mesPadraoDoRelatorio(c.meses, hoje)} data-mes-relatorio
                className="bg-white border border-surface-border rounded-lg px-2.5 h-10 text-sm text-ink focus:outline-none focus:border-primary-500 min-w-0 flex-1 sm:flex-none sm:w-48"
              >
                {c.meses.map((m) => <option key={m} value={m}>{tituloDoMes(m)}</option>)}
              </select>
              <button type="submit" className="btn-secondary touch-target shrink-0" data-baixar-relatorio-mensal>
                <Download className="w-4 h-4" aria-hidden /> Baixar PDF
              </button>
            </div>
          </form>
        ))}
      </div>
    </PortalSecao>
  );
}
