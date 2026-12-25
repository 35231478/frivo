import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { TelaCheia } from "@/components/ui/tela-cheia";
import { NomeNaTrilha } from "@/components/layout/nome-na-trilha";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { podeVerFornecedores } from "@/lib/clientes/perfis";
import { ClienteForm } from "@/components/forms/cliente-form";
import { CADASTRO_COMPLETO_FORNECEDOR } from "@/lib/clientes/perfis-server";

export const metadata: Metadata = { title: "Editar cadastro" };

/**
 * Tela única (22/12): o cadastro de quem existe só como fornecedor abre no mesmo formulário dos clientes. Ligado a um
 * cliente, vai para o cadastro do cliente (é um só). Outra empresa: 404. Quem não vê fornecedores: sem permissão.
 */
export default async function FornecedorAvulsoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ perfil?: string }> }) {
  const session = await exigirSessao();
  const u = session.user;
  if (!podeVerFornecedores((m, a) => pode(u.permissoes, m, a, u.role))) redirect("/sem-permissao");
  const { id } = await params;
  const f = await prisma.fornecedor.findFirst({
    where: { id, empresaId: u.empresaId },
    select: { id: true, nome: true, documento: true, telefone: true, email: true, observacoes: true, perfilFornecedor: true, clienteId: true, categoriaPadraoId: true, centroCustoPadraoId: true, ...CADASTRO_COMPLETO_FORNECEDOR,
      contatos: { select: { id: true, nome: true, cargo: true, tipo: true, telefone: true, whatsapp: true, email: true, principal: true }, orderBy: { criadoEm: "asc" } },
      marcadores: { select: { marcador: { select: { id: true, nome: true, cor: true } } }, orderBy: { criadoEm: "asc" } } },
  });
  if (!f) notFound();
  if (f.clienteId) redirect(`/clientes/${f.clienteId}/editar`);
  const { perfil } = await searchParams;
  const { clienteId: _, marcadores, ...avulso } = f;
  return (
    <TelaCheia titulo="Editar cadastro" lista="/clientes?perfil=fornecedores" aoLadoDoTitulo={f.nome}>
      <ProtegerSaida>
        <NomeNaTrilha id={f.id} nome={f.nome} />
        <ClienteForm fornecedorAvulso={{ ...avulso, marcadores: marcadores.map((v) => v.marcador) }} perfilInicial={perfil === "cliente" ? "cliente" : undefined} />
      </ProtegerSaida>
    </TelaCheia>
  );
}
