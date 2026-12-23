import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * Apoio à seção "Dados fiscais (NFS-e)" do cadastro de serviço: o CNAE principal, o ISS e a classificação do
 * IBS/CBS da empresa (o que o serviço herda quando fica vazio) e os códigos municipais já usados nos serviços (para a
 * busca). Só leitura, só a empresa da sessão; quem vê o cadastro de serviços (basta estar logado) vê.
 */
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 });
  const empresaId = session.user.empresaId;
  const [empresa, config, servicos, fiscal] = await Promise.all([
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { cnaePrincipal: true } }),
    prisma.configuracao.findUnique({ where: { empresaId }, select: { issAliquota: true } }),
    prisma.servico.findMany({
      where: { empresaId, codigoMunicipal: { not: null } }, select: { codigoMunicipal: true, nome: true }, orderBy: { nome: "asc" }, take: 2000,
    }),
    prisma.empresaFiscal.findUnique({ where: { empresaId }, select: { ibscbsClassTribPadrao: true, ibscbsIndOpPadrao: true } }),
  ]);
  return NextResponse.json({
    cnaeEmpresa: empresa?.cnaePrincipal ?? null,
    issEmpresa: config?.issAliquota != null ? Number(config.issAliquota) : null,
    servicos,
    // Reforma tributária: a classificação do IBS/CBS que o serviço herda quando fica vazio
    ibscbsPadrao: { classTrib: fiscal?.ibscbsClassTribPadrao ?? null, indOp: fiscal?.ibscbsIndOpPadrao ?? null },
  });
}
