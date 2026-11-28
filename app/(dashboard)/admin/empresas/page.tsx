import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { ehDonoDoFrivo } from "@/lib/anotacoes/dono";
import { listarEmpresas } from "@/lib/empresa/criar-empresa";
import { EmpresasAdmin } from "@/components/admin/empresas-admin";
import { diagnosticoArmazenamento, textoDiagnostico } from "@/lib/arquivos/diagnostico";

export const metadata: Metadata = { title: "Empresas" };

/** Área do dono do Frivo: as empresas cadastradas e "Nova empresa" (só SUPER_ADMIN; a API também recusa). */
export default async function EmpresasAdminPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!ehDonoDoFrivo(session.user)) redirect("/sem-permissao");
  // O diagnóstico nunca derruba a página: se a contagem falhar, a linha só não aparece
  const [empresas, armazenamento] = await Promise.all([
    listarEmpresas(),
    diagnosticoArmazenamento().then(textoDiagnostico).catch(() => null),
  ]);
  return <EmpresasAdmin inicial={empresas} empresaDoDono={session.user.empresaId as string} armazenamento={armazenamento} />;
}
