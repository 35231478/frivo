import { PageHeader } from "@/components/ui/page-header";
import { AcessosContador } from "@/components/contador/acessos-contador";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { limiteDeContadores, listarContadores } from "@/lib/contador/acessos-server";

/** Acesso e contador, PR 4: Configurações › Contador (convidar até 2, reenviar, revogar). Permissão: Configurações › Gerenciar */
export async function TelaContador() {
  const session = await auth();
  const empresaId = session?.user?.empresaId;
  if (!empresaId) return null;
  const [contadores, limite, empresa] = await Promise.all([
    listarContadores(empresaId),
    limiteDeContadores(empresaId),
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, nomeFantasia: true } }),
  ]);
  return (
    <div className="max-w-3xl mx-auto">
      <PageHeader title="Contador" description="Acesso do contador ao financeiro e ao fiscal, somente leitura" backHref="/configuracoes" />
      <div className="bg-white rounded-card border border-surface-border p-4 sm:p-6">
        <AcessosContador inicial={contadores} limiteInicial={limite} empresaNome={empresa?.nomeFantasia || empresa?.nome || ""} />
      </div>
    </div>
  );
}
