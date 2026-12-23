import type { Metadata } from "next";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { periodoTela } from "@/lib/periodo";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { listarManuais } from "@/lib/estoque/movimentacoes-lista-server";
import { MovimentacoesManuais } from "@/components/estoque/movimentacoes-manuais";

export const metadata: Metadata = { title: "Movimentações manuais" };

/** MOVIMENTAÇÕES MANUAIS, como no Conta Azul (Estoque › visualizar no middleware); lançar, editar e excluir pede gerenciar */
export default async function MovimentacoesManuaisPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const [u, sp] = await Promise.all([exigirModuloNaPagina("estoque").then((s) => s.user), searchParams]);
  const veCusto = usuarioVeCustoDeCompra(u);
  const { periodo, localId: _local, ...dados } = await listarManuais(u.empresaId, sp, { comCusto: veCusto });
  return <MovimentacoesManuais {...dados} periodo={periodoTela(periodo)} q={sp.q ?? ""} podeLancar={pode(u.permissoes, "estoque", "gerenciar", u.role)} veCusto={veCusto} />;
}
