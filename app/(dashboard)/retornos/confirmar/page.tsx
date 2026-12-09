import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { empresaTemModulo } from "@/lib/modulos/catalogo";
import { retornosAConfirmar } from "@/lib/retornos/pendencia-server";
import { ConfirmarManutencao } from "@/components/retornos/confirmar-manutencao";

export const metadata: Metadata = { title: "Confirmar manutenção" };
export const dynamic = "force-dynamic";

/**
 * RETORNO PROGRAMADO, PR 3: a pendência "Confirmar manutenção". À esquerda os retornos que chegaram nos dias de aviso
 * (os que passaram da data também); à direita o escolhido, com a mensagem pronta e as ações. `?id=` abre um deles.
 * Retorno › gerenciar; módulo desligado redireciona e explica.
 */
export default async function ConfirmarManutencaoPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const session = await exigirModuloNaPagina("retornos");
  const u = session!.user!;
  if (!pode(u.permissoes, "retornos", "gerenciar", u.role)) redirect("/sem-permissao");
  const [{ id }, retornos, desligados] = await Promise.all([searchParams, retornosAConfirmar(u.empresaId), modulosDesligados(u.empresaId)]);
  return (
    <ConfirmarManutencao
      retornos={retornos}
      inicialId={id ?? null}
      podeOs={pode(u.permissoes, "ordens", "criar", u.role)}
      podeOrcamento={empresaTemModulo(desligados, "orcamentos") && pode(u.permissoes, "orcamentos", "criar", u.role)}
      podeLista={pode(u.permissoes, "retornos", "visualizar", u.role)}
    />
  );
}
