import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { MAX_EM_QUANTIDADE } from "@/lib/equipamento/em-quantidade";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { resolverTipoEquipamento } from "@/lib/tipo-equipamento";
import { equipamentoSchema } from "@/lib/validations";

const corpoSchema = equipamentoSchema.pick({ unidadeId: true, tipo: true, tipoEquipamentoId: true, marca: true, modelo: true, capacidade: true }).extend({
  /** O levantamento da venda (PMOC) sai na proposta e no plano: aqui a marca e o modelo continuam pedidos */
  marca: z.string().trim().min(1, "Informe a marca.").max(120),
  modelo: z.string().trim().min(1, "Informe o modelo.").max(120),
  /** O começo do nome, numerado em sequência ("Recepção 01"); vazio = sem nome, como no cadastro de um */
  nome: z.string().trim().max(80, "Use até 80 caracteres").optional(),
  quantidade: z.coerce.number({ invalid_type_error: "Informe a quantidade." }).int("Informe um número inteiro.").min(1, "Informe a quantidade.").max(MAX_EM_QUANTIDADE, `Até ${MAX_EM_QUANTIDADE} por vez.`),
});

/**
 * PMOC do zero: cadastra vários equipamentos iguais de uma vez (o levantamento da venda). As mesmas regras do cadastro de
 * um: permissão Equipamentos › Criar, local da empresa, tipo ativo, marca e modelo. Ou entram todos, ou nenhum.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("equipamentos", "criar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!, empresaId = u.empresaId;
  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const d = parsed.data;
  if (!(await prisma.unidade.findFirst({ where: { id: d.unidadeId, empresaId }, select: { id: true } }))) return erroNoCampo("unidadeId", "Local não encontrado. Atualize a página.");
  const tipo = await resolverTipoEquipamento(empresaId, d.tipo, d.tipoEquipamentoId);
  if ("erro" in tipo) return NextResponse.json({ erro: tipo.erro, campos: { tipo: tipo.erro } }, { status: 400 });
  const casas = Math.max(2, String(d.quantidade).length);
  const criados = await prisma.$transaction(async (tx) => {
    const lista = await tx.equipamento.createManyAndReturn({
      data: Array.from({ length: d.quantidade }, (_, i) => ({
        empresaId, unidadeId: d.unidadeId, tipo: tipo.tipo as (typeof d)["tipo"], tipoEquipamentoId: tipo.tipoEquipamentoId, marca: d.marca, modelo: d.modelo,
        capacidade: d.capacidade || null, nome: d.nome ? (d.quantidade === 1 ? d.nome : `${d.nome} ${String(i + 1).padStart(casas, "0")}`) : null,
      })),
      select: { id: true },
    });
    await tx.equipamentoAlteracao.createMany({ data: lista.map((e) => ({ empresaId, equipamentoId: e.id, acao: "CRIADO" as const, usuarioId: u.id, usuarioNome: u.name?.trim() || null, alteracoes: [] })) });
    return lista;
  });
  return NextResponse.json({ ids: criados.map((e) => e.id) }, { status: 201 });
}
