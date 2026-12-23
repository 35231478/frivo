import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { NomeNaTrilha } from "@/components/layout/nome-na-trilha";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { podeVerFornecedores } from "@/lib/clientes/perfis";
import { ClienteForm } from "@/components/forms/cliente-form";

export const metadata: Metadata = { title: "Cadastro" };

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
    select: { id: true, nome: true, documento: true, telefone: true, email: true, observacoes: true, perfilFornecedor: true, clienteId: true },
  });
  if (!f) notFound();
  if (f.clienteId) redirect(`/clientes/${f.clienteId}/editar`);
  const { perfil } = await searchParams;
  const { clienteId: _, ...avulso } = f;
  return (
    <ProtegerSaida>
      <NomeNaTrilha id={f.id} nome={f.nome} />
      <ClienteForm fornecedorAvulso={avulso} perfilInicial={perfil === "cliente" ? "cliente" : undefined} />
    </ProtegerSaida>
  );
}
