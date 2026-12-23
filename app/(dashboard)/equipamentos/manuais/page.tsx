import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { listarManuais } from "@/lib/manuais/servidor";
import { ManuaisClient } from "@/components/equipamentos/manuais-client";

export const metadata: Metadata = { title: "Manuais" };
export const dynamic = "force-dynamic";

/**
 * Frivo IA › Equipamentos › Manuais: o escritório envia o PDF do manual ou a tabela de códigos de erro (CSV) por marca
 * e modelo; o técnico consulta no app, dentro do equipamento. Ver: Equipamentos › Visualizar; enviar: Editar; excluir:
 * Excluir. Só com o módulo Frivo IA.
 */
export default async function ManuaisPage() {
  const session = await exigirModuloNaPagina("frivoIa");
  const u = session.user;
  if (!pode(u.permissoes, "equipamentos", "visualizar", u.role)) redirect("/sem-permissao");
  return (
    <ManuaisClient
      inicial={await listarManuais(u.empresaId)}
      podeEnviar={pode(u.permissoes, "equipamentos", "editar", u.role)}
      podeExcluir={pode(u.permissoes, "equipamentos", "excluir", u.role)}
    />
  );
}
