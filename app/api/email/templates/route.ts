import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { modeloAtual } from "@/lib/relatorio-envio/modelo";
import { MODELOS_DE_ACESSO, MSG_MODELO_DE_ACESSO, TEMPLATES_PARA_CARREGAR } from "@/lib/email-templates";

const schema = z.object({
  tipo: z.string().min(1),
  nome: z.string().min(1),
  assunto: z.string().min(1),
  corpo: z.string().min(1),
  ativo: z.boolean().default(true),
});

export async function GET() {
  const guard = await exigirPermissao("configuracoes", "visualizar");
  if (guard.erro) return guard.resposta;
  const templates = await prisma.emailTemplate.findMany({ where: { empresaId: guard.session.user.empresaId }, orderBy: { nome: "asc" } });
  return NextResponse.json(templates.map(modeloAtual));
}

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user.empresaId;
  const body = await req.json();

  // Ação especial: criar os modelos padrão que faltam (CF-03: sem os tipos que nada envia; os já gravados ficam)
  if (body.restaurarPadroes) {
    for (const t of TEMPLATES_PARA_CARREGAR) {
      await prisma.emailTemplate.upsert({
        where: { empresaId_tipo: { empresaId, tipo: t.tipo } },
        create: { empresaId, tipo: t.tipo, nome: t.nome, assunto: t.assunto, corpo: t.corpo, ativo: true },
        update: {},
      });
    }
    const templates = await prisma.emailTemplate.findMany({ where: { empresaId }, orderBy: { nome: "asc" } });
    return NextResponse.json(templates.map(modeloAtual));
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  if (!parsed.data.ativo && MODELOS_DE_ACESSO.has(parsed.data.tipo)) return NextResponse.json({ erro: MSG_MODELO_DE_ACESSO }, { status: 400 });
  const tpl = await prisma.emailTemplate.upsert({
    where: { empresaId_tipo: { empresaId, tipo: parsed.data.tipo } },
    create: { empresaId, ...parsed.data },
    update: parsed.data,
  });
  return NextResponse.json(tpl, { status: 201 });
}
