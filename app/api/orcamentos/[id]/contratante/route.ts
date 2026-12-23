import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { definirContratante } from "@/lib/orcamentos/marcadores-server";
import { prepararEscolha } from "@/lib/clientes/escolha-server";
import { prisma } from "@/lib/prisma";

/** PUT { contratanteId | null }: o CONTRATANTE do orçamento (parte 18e), outro cliente que contrata e paga. */
const corpoSchema = z.object({ contratanteId: z.string().min(1).max(60).nullable() }).strict();

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("orcamentos", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("orcamento", id);
  if (foraDoEscopo) return foraDoEscopo;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const u = guard.session.user!;
  // Cadastro único, fase 2: o contratante pode ser quem ainda não é Cliente (ganha a etiqueta ao salvar). Confere sem
  // gravar, confere o orçamento e só então marca
  const escolha = await prepararEscolha(u, "cliente", corpo.data.contratanteId, "contratanteId");
  if (!escolha.ok) return escolha.resposta;
  let contratanteId = corpo.data.contratanteId;
  if (escolha.marca) {
    const o = await prisma.orcamento.findFirst({ where: { id, empresaId: u.empresaId }, select: { clienteId: true } });
    if (!o) return NextResponse.json({ erro: "Orçamento não encontrado. Atualize a página." }, { status: 404 });
    if (escolha.paraConferir && escolha.paraConferir === o.clienteId) return NextResponse.json({ erro: "O contratante é outro cliente, não o próprio." }, { status: 400 });
    const g = await escolha.gravar();
    if (!g.ok) return g.resposta;
    contratanteId = g.id;
  }
  const r = await definirContratante(u.empresaId, id, contratanteId, u.id ?? null);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ contratante: r.dados });
}
