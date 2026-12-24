import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { campoFormularioSchema } from "@/lib/formulario-schema";
import { criarFormulario } from "@/lib/formularios/criar-server";
import { modeloDaBiblioteca, nomeLivre, origemDoModelo } from "@/lib/formularios/biblioteca";

const corpoSchema = z.object({ modelo: z.string().min(1).max(100) }).strict();

/**
 * Importar um modelo da biblioteca: cria um formulário NOVO da empresa, com perguntas e condições próprias. O conteúdo
 * sai do código do servidor (o corpo só diz qual modelo). Nenhum formulário que já existe é alterado, e importar de novo
 * cria outra cópia.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;

  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Dados inválidos. Atualize a página." }, { status: 400 });
  const modelo = modeloDaBiblioteca(corpo.data.modelo);
  if (!modelo) return NextResponse.json({ erro: "Modelo não encontrado na biblioteca." }, { status: 404 });

  const campos = modelo.perguntas.map(({ fonte: _f, ...p }) => campoFormularioSchema.parse(p));
  const formulario = await prisma.$transaction(async (tx) => {
    const existentes = await tx.formularioTemplate.findMany({ where: { empresaId, origemLegado: null, nome: { startsWith: modelo.nome, mode: "insensitive" } }, select: { nome: true } });
    return criarFormulario(tx, { empresaId, usuarioId: session.user!.id }, {
      nome: nomeLivre(modelo.nome, existentes.map((f) => f.nome)), descricao: modelo.descricao, origemBiblioteca: origemDoModelo(modelo),
    }, campos, "importou o formulário da biblioteca");
  }, { timeout: 20_000 });

  return NextResponse.json(formulario, { status: 201 });
}
