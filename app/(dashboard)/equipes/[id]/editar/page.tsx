import { ExcluirRegistro } from "@/components/exclusao/excluir-registro";
import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { notFound, redirect } from "next/navigation";
import { pode, rotaInternaSegura } from "@/lib/permissoes";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/ui/page-header";
import { InativarRegistro } from "@/components/ui/inativar-registro";
import { StatusPill } from "@/components/ui/status-pill";
import { Dica } from "@/components/ui/dica";
import { EquipeForm } from "@/components/forms/equipe-form";
import { fotosDasEquipes } from "@/lib/equipes/foto";
import { enderecoDaGaveta } from "@/lib/equipes/endereco";
import Link from "next/link";
import { Users } from "lucide-react";

export const metadata: Metadata = { title: "Editar equipe" };

/** `?de=`: a tela de onde a pessoa veio (só caminho deste sistema); voltar e salvar levam para lá */
export default async function EditarEquipePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams?: Promise<{ de?: string }> }) {
  const { id } = await params;
  const voltar = rotaInternaSegura((await searchParams)?.de) ?? "/colaboradores?equipes=1";
  const session = await exigirSessao();
  const empresaId = session.user.empresaId;
  // Editar exige "gerenciar"; quem só visualiza vê as equipes no montador (somente leitura)
  if (!pode(session.user.permissoes, "equipes", "gerenciar", session.user.role)) redirect("/colaboradores?equipes=1");

  const equipe = await prisma.equipe.findFirst({
    where: { id, empresaId },
    omit: { foto: true },
    include: { membros: { select: { id: true, nome: true } }, veiculos: { select: { id: true, placa: true } } },
  });
  if (!equipe) notFound();
  // A foto vai como endereço (a rota serve a imagem); o formulário só manda a foto de novo se ela mudar
  const fotoUrl = (await fotosDasEquipes([equipe.id])).get(equipe.id) ?? null;

  return (
    <div >
      <PageHeader
        title="Editar equipe" description={equipe.nome} backHref={voltar}
        actions={<>
          {equipe.status !== "ATIVA" && (
            <span data-aviso-inativo className="inline-flex items-center gap-1">
              <StatusPill tom="previsto">Inativa</StatusPill>
              <Dica rotulo="Inativa" texto="Fora do montador e dos seletores. Reativar volta a mostrar." />
            </span>
          )}
          {/* EQ-07: nome, cor, líder e membros são do montador (a gaveta abre já nesta equipe) */}
          {equipe.status === "ATIVA" && (
            <Link href={enderecoDaGaveta({ q: equipe.nome })} data-abrir-montador
              className="inline-flex items-center gap-1.5 text-sm text-ink border border-surface-border rounded-lg px-3 py-2 hover:border-primary-300 hover:text-primary-600">
              <Users className="w-4 h-4" aria-hidden /> Montar equipe
            </Link>
          )}
          <InativarRegistro url={`/api/equipes/${equipe.id}`} modulo="equipes" acaoReativar="gerenciar" variante="botao" ativo={equipe.status === "ATIVA"} nome={equipe.nome} entidade="equipe" feminino />
          <ExcluirRegistro tipo="equipe" id={equipe.id} nome={equipe.nome} variante="botao" voltarPara={voltar} />
        </>}
      />
      <ProtegerSaida><EquipeForm key={equipe.status} initialData={{ ...equipe, fotoUrl }} voltarPara={voltar} /></ProtegerSaida>
    </div>
  );
}
