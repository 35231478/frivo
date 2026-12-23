import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { ehDonoDoFrivo } from "@/lib/anotacoes/dono";
import { PageHeader } from "@/components/ui/page-header";
import { PrazoEncerramento } from "@/components/admin/prazo-encerramento";
import { ListaDoEncerramento } from "@/components/admin/lista-encerramento";
import { prazoDoEncerramento } from "@/lib/encerramento/servidor";
import { painelDosEncerramentos } from "@/lib/encerramento/lista-server";
import { dataBR } from "@/lib/encerramento/regras";
import { formatarData } from "@/lib/utils";

export const metadata: Metadata = { title: "Encerramentos" };
export const dynamic = "force-dynamic";

const resta = (faltam: number) => (faltam < 0 ? "Prazo encerrado" : faltam === 0 ? "Último dia" : faltam === 1 ? "Falta 1 dia" : `Faltam ${faltam} dias`);

/** Área do dono do Frivo: o prazo para reativar e as contas em encerramento, com a lista do que seria apagado (nada é apagado) */
export default async function EncerramentosAdminPage() {
  const session = await exigirSessao();
  if (!ehDonoDoFrivo(session.user)) redirect("/sem-permissao");
  const [prazo, contas] = await Promise.all([prazoDoEncerramento(), painelDosEncerramentos()]);
  return (
    <div className="space-y-4">
      <PageHeader title="Encerramentos" description="Contas em encerramento e prazo para reativar." backHref="/admin/empresas" />
      <PrazoEncerramento inicial={prazo} />
      <p className="text-sm text-atencao-texto" data-exclusao-desligada>A exclusão está desligada: no fim do prazo, o sistema só lista o que seria apagado.</p>
      {contas.length === 0 ? <div className="card p-6 text-sm text-ink-muted text-center" data-sem-encerramentos>Nenhuma conta em encerramento.</div> : (
        <ul className="space-y-3">
          {contas.map((c) => (
            <li key={c.id} className="card p-4 space-y-3" data-encerramento={c.id}>
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink">{c.empresa}</p>
                  <p className="text-xs text-ink-muted">Pedido por {c.solicitadoPor} em {formatarData(c.solicitadoEm)} · prazo de {c.prazoDias} dias</p>
                </div>
                <div className="sm:text-right">
                  <p className={`text-sm font-medium ${c.faltam < 0 ? "text-atrasado-texto" : "text-ink"}`}>{resta(c.faltam)}</p>
                  <p className="text-xs text-ink-muted">Reativar até {dataBR(c.reativarAte)}</p>
                </div>
              </div>
              <p className="text-xs text-ink-muted" data-avisos-enviados>
                {c.avisos.length ? `Avisos enviados: ${[...c.avisos].sort((a, b) => b - a).map((d) => (d === 1 ? "1 dia" : `${d} dias`)).join(", ")} antes` : "Nenhum aviso enviado ainda"}
              </p>
              {c.listadoEm && <ListaDoEncerramento lista={c.lista} listadoEm={c.listadoEm} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
