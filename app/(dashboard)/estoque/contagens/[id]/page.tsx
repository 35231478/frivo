import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode, type Permissoes } from "@/lib/permissoes";
import { conferenciaDaContagem, ErroContagem, pessoasQueContam } from "@/lib/estoque/contagem-server";
import { TelaCheia } from "@/components/ui/tela-cheia";
import { Conferencia } from "@/components/estoque/contagem/conferencia";

export const metadata: Metadata = { title: "Resumo do inventário" };
export const dynamic = "force-dynamic";

/** O RESUMO do inventário em tela cheia (Estoque › Aprovar contagem): todos os produtos, com o ajuste e o valor; concluir, aprovar, recontar, cancelar. */
export default async function ConferenciaPage({ params }: { params: Promise<{ id: string }> }) {
  const u = (await exigirModuloNaPagina("estoque"))!.user!;
  if (!pode(u.permissoes, "estoque", "aprovarContagem", u.role)) redirect("/sem-permissao");
  const { id } = await params;
  try {
    const c = await conferenciaDaContagem({ empresaId: u.empresaId, usuarioId: u.id, role: u.role, permissoes: u.permissoes as Permissoes }, id);
    // ES-09: a aberta troca quem conta; o seletor é o mesmo do Novo inventário
    const pessoas = c.situacao === "ABERTA" ? await pessoasQueContam(u.empresaId) : [];
    const { diferencas: _d, naoContados: _n, ...dados } = c;
    return (
      <TelaCheia titulo={c.nome} lista="/estoque/contagens">
        <Conferencia dados={JSON.parse(JSON.stringify(dados))} pessoas={pessoas} souQuemConta={c.responsavelId === u.id && pode(u.permissoes, "estoque", "contar", u.role)} />
      </TelaCheia>
    );
  } catch (e) {
    if (e instanceof ErroContagem && e.status === 404) notFound();
    throw e;
  }
}
