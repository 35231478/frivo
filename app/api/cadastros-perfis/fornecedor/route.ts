import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { hrefFornecedorAvulso, podePerfilFornecedor } from "@/lib/clientes/perfis";
import { dadosFornecedorAvulso, gravarPartesDoFornecedor } from "@/lib/clientes/fornecedor-avulso-server";

/** Novo cadastro só com a etiqueta Fornecedor (formulário único). Quem grava fornecedores; a empresa da sessão. */
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user;
  if (!podePerfilFornecedor((m, a) => pode(u.permissoes, m, a, u.role)))
    return NextResponse.json({ erro: "Sem permissão para cadastrar fornecedor (Financeiro › Fluxo de caixa ou Configurações). Fale com o administrador." }, { status: 403 });
  const r = await dadosFornecedorAvulso(u.empresaId, await req.json().catch(() => null));
  if ("resposta" in r) return r.resposta;
  const criado = await prisma.$transaction(async (tx) => {
    const f = await tx.fornecedor.create({ data: { empresaId: u.empresaId, ...r.dados, perfilFornecedor: true }, select: { id: true } });
    await gravarPartesDoFornecedor(tx, u.empresaId, f.id, r.partes);
    return f;
  });
  return NextResponse.json({ id: criado.id, href: hrefFornecedorAvulso(criado.id) }, { status: 201 });
}
