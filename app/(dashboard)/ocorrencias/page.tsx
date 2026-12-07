import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { pode, type Permissoes } from "@/lib/permissoes";
import { PageHeader } from "@/components/ui/page-header";
import { PainelOcorrencias } from "@/components/ocorrencias/painel-ocorrencias";
import { tiposQuePodeTratar } from "@/lib/ocorrencias/regras";
import { ocorrenciasLigadas } from "@/lib/ocorrencias/quem-trata-server";

export const metadata: Metadata = { title: "Ocorrências" };

/**
 * A34 — Operacional › Ocorrências: os equipamentos parados e em atenção, as reclamações e os impedimentos, cada um no
 * ciclo a orçar › orçamento › corretiva › resolvida. Só os tipos que a pessoa trata (RBAC "Ocorrências › Tratar …").
 * Desligado em Configurações › Ocorrências: o menu some e a página volta para o início.
 */
export default async function OcorrenciasPage({ searchParams }: { searchParams: Promise<{ aba?: string; id?: string; aviso?: string }> }) {
  const session = await auth();
  const u = session?.user;
  if (!u?.empresaId) redirect("/login");
  const tipos = tiposQuePodeTratar(u.permissoes as Permissoes, u.role);
  if (!tipos.length || !(await ocorrenciasLigadas(u.empresaId))) redirect("/");
  const { aba, id, aviso } = await searchParams;
  return (
    <div className="space-y-4">
      <PageHeader
        title="Ocorrências"
        backHref="/dashboard"
        description="Equipamentos parados e em atenção, reclamações e impedimentos até a solução"
        dica="Abre sozinha quando o técnico conclui a visita com o equipamento em Atenção ou Parado, ou não consegue concluir. Quem trata cada tipo fica em Configurações › Ocorrências."
      />
      <PainelOcorrencias
        tipos={tipos} abaInicial={aba ?? "equipamentos"} idInicial={id ?? null} aviso={aviso?.slice(0, 300) ?? null}
        podeOrcar={pode(u.permissoes, "orcamentos", "criar", u.role)} podeCriarOs={pode(u.permissoes, "ordens", "criar", u.role)}
      />
    </div>
  );
}
