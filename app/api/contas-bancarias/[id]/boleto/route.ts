import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { CODIGO_INTER } from "@/lib/financeiro/bancos";
import { situacaoBoletoDaIntegracao } from "@/lib/financeiro/contas-bancarias-server";

const schema = z.object({ emite: z.boolean() }).strict();

/**
 * "Emite boleto" da conta bancária: em que conta o boleto do banco cai. Ligar aponta a integração da empresa para
 * esta conta (cria a integração, ainda desligada, se não houver: as credenciais vão na tela da integração); desligar
 * solta a conta. Configurar o banco é "Configurações › Gerenciar" (separado de emitir boleto, que é do financeiro).
 * Por ora só o Banco Inter (077) emite. Nada de segredo entra ou sai aqui.
 */
export async function PUT(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user.empresaId;
  const { id } = await ctx.params;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { emite } = parsed.data;

  const conta = await prisma.contaBancaria.findFirst({ where: { id, empresaId }, select: { id: true, ativo: true, codigoBanco: true } });
  if (!conta) return NextResponse.json({ erro: "Conta bancária não encontrada. Atualize a página." }, { status: 404 });

  if (!emite) {
    await prisma.integracaoInter.updateMany({ where: { empresaId, contaBancariaId: id }, data: { contaBancariaId: null } });
    return NextResponse.json({ ok: true, boleto: null });
  }
  if (!conta.ativo) return NextResponse.json({ erro: "Conta inativa não emite boleto: reative antes." }, { status: 400 });
  if (conta.codigoBanco !== CODIGO_INTER) {
    return NextResponse.json({ erro: "Por ora só contas do Banco Inter (077) emitem boleto pelo sistema." }, { status: 400 });
  }

  // Uma integração por empresa: ligar nesta conta tira da anterior
  const integ = await prisma.integracaoInter.upsert({
    where: { empresaId },
    create: { empresaId, contaBancariaId: id },
    update: { contaBancariaId: id },
    select: { ativo: true, certificado: true, ultimoErro: true },
  });
  return NextResponse.json({ ok: true, boleto: situacaoBoletoDaIntegracao(integ) });
}
