import { trilhaDoVeiculo } from "@/lib/veiculos/trilha-server";
import { erroEquipeRepetida } from "@/lib/equipes/nome-repetido";
import { erroNoCampo } from "@/lib/forms/erros-server";
import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { z } from "zod";
import { caixaNome } from "@/lib/texto/zod";
import { prisma } from "@/lib/prisma";
import { equipeEdicaoSchema } from "@/lib/validations";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { impactoEquipe, lerMotivo } from "@/lib/inativacao-server";
import { inativarEquipe, reativarEquipe, statusHttp } from "@/lib/acoes-massa/regras";
import { aplicarVeiculosEquipe, planejarVeiculosEquipe, validarPessoasEquipe } from "@/lib/equipe-veiculos";
import { fotoParaGravar } from "@/lib/equipes/foto";
import { levarVeiculoAsFuturas, mudancaDaEquipe } from "@/lib/veiculos/veiculo-futuras-server";
import { textoVeiculoLevado } from "@/lib/veiculos/veiculo-futuras";

type Params = { params: Promise<{ id: string }> };

export async function GET(_: NextRequest, { params }: Params) {
  // Exige ver equipes (não só estar logado); id de outra empresa = 404
  const guard = await exigirPermissao("equipes", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;

  const equipe = await prisma.equipe.findFirst({
    where: { id, empresaId },
    // A foto vai pela rota própria (/api/equipes/:id/foto), não no JSON
    omit: { foto: true },
    include: {
      membros: { select: { id: true, nome: true } },
      veiculos: { select: { id: true } },
    },
  });
  if (!equipe) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(equipe);
}

export async function PUT(req: NextRequest, { params }: Params) {
  // Editar equipe exige "Equipes / Colaboradores › gerenciar" (antes bastava estar logado)
  const guard = await exigirPermissao("equipes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id } = await params;

  const existente = await prisma.equipe.findFirst({ where: { id, empresaId } });
  if (!existente) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

  const body = await req.json();
  // Campo ausente = não muda (a ficha manda só foto, veículos e observações; o montador cuida do resto)
  const parsed = equipeEdicaoSchema.safeParse(body);
  if (!parsed.success) return erroDeValidacao(parsed.error);

  const { membroIds, veiculoId, veiculoIds, confirmarDesvinculo, liderId, status, foto: fotoEnviada, ...rest } = parsed.data;
  // Só quando o nome muda: a equipe antiga com nome igual ao de outra continua podendo ser editada
  const repetida = rest.nome !== undefined && rest.nome !== existente.nome ? await erroEquipeRepetida(empresaId, rest.nome, id) : null;
  if (repetida) return erroNoCampo("nome", repetida, 409);
  const foto = fotoParaGravar(fotoEnviada);
  if (!foto.ok) return NextResponse.json({ erro: foto.erro }, { status: 400 });
  // Status "Inativa" no formulário = inativar pela MESMA função do botão (impacto/bloqueio, motivo,
  // anotação; exige "excluir"); sair de "Inativa" = reativar pela mesma função. O status só muda por elas.
  const u = session.user!;
  const ctxStatus = { empresaId, usuarioId: u.id, usuarioNome: u.name ?? "usuário", motivo: lerMotivo({ motivo: body?.motivoInativacao }) };
  const virandoInativa = status === "INATIVA" && existente.status !== "INATIVA";
  const saindoDeInativa = status !== undefined && status !== "INATIVA" && existente.status === "INATIVA";
  if (virandoInativa) {
    if (!pode(u.permissoes, "equipes", "excluir", u.role))
      return NextResponse.json({ erro: "Sem permissão para inativar equipes. Fale com o administrador." }, { status: 403 });
    const impacto = await impactoEquipe(id, empresaId);
    if (impacto?.bloqueio) return NextResponse.json({ erro: impacto.bloqueio }, { status: 409 });
  }

  if (!(await validarPessoasEquipe(empresaId, membroIds ?? [], liderId)))
    return NextResponse.json({ erro: "Colaborador inválido. Escolha outro." }, { status: 400 });

  // Veículos: nunca desvincula sem confirmação explícita
  let plano;
  try { plano = await planejarVeiculosEquipe(empresaId, id, { veiculoIds, veiculoId }); }
  catch { return NextResponse.json({ erro: "Veículo inválido. Escolha outro." }, { status: 400 }); }
  if (plano.desvincular.length && !confirmarDesvinculo) {
    return NextResponse.json({
      erro: `Salvar vai desvincular ${plano.desvincular.length === 1 ? "o veículo" : "os veículos"} ${plano.desvincular.map((v) => v.placa).join(", ")} desta equipe. Confirme para continuar.`,
      requerConfirmacao: true, desvincular: plano.desvincular.map((v) => v.placa),
    }, { status: 409 });
  }

  if (saindoDeInativa) {
    const r = await reativarEquipe(id, ctxStatus);
    if (!r.ok) return NextResponse.json({ erro: r.motivo }, { status: statusHttp(r) });
  }
  const equipe = await prisma.equipe.update({
    where: { id },
    data: {
      ...Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)),
      ...(foto.foto !== undefined && { foto: foto.foto }),
      ...(liderId !== undefined && { liderId: liderId || null }),
      ...(membroIds !== undefined && { membros: { set: membroIds.map((mid) => ({ id: mid })) } }),
    },
    omit: { foto: true },
  });

  // "Levar o veículo às N OS futuras" (a caixa da tela). Mexer na OS pede também Ordens de serviço › Editar.
  const levar = body?.levarVeiculo === true && veiculoIds !== undefined && !virandoInativa && pode(u.permissoes, "ordens", "editar", u.role);
  const mudancas = levar ? await mudancaDaEquipe(prisma, empresaId, id, plano.vincular) : [];
  const trilha = await trilhaDoVeiculo({ empresaId, usuarioId: session.user!.id }, [...plano.vincular, ...plano.desvincular.map((v) => v.id)]);
  await aplicarVeiculosEquipe(empresaId, id, plano);
  await trilha.gravar();
  const osVeiculo = textoVeiculoLevado(await levarVeiculoAsFuturas({ empresaId, usuarioId: u.id }, mudancas));

  if (virandoInativa) {
    const r = await inativarEquipe(id, ctxStatus);
    if (!r.ok) return NextResponse.json({ erro: r.motivo }, { status: statusHttp(r) });
    return NextResponse.json({ ...equipe, status: "INATIVA" });
  }
  return NextResponse.json(osVeiculo ? { ...equipe, osVeiculo } : equipe);
}

/**
 * Inativa a equipe — soft-delete (status INATIVA). Membros, líder e veículos ficam
 * vinculados; nada é apagado. Body opcional: { motivo } (vai para as observações).
 */
export async function DELETE(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("equipes", "excluir");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id } = await params;

  const u = session.user!;
  const motivo = lerMotivo(await req.json().catch(() => ({})));
  // Mesma função do select de status do formulário (lib/acoes-massa/regras.ts)
  const r = await inativarEquipe(id, { empresaId, usuarioId: u.id, usuarioNome: u.name ?? "usuário", motivo });
  if (!r.ok) return NextResponse.json({ erro: r.codigo === "nao_encontrado" ? "Registro não encontrado. Atualize a página." : r.motivo }, { status: statusHttp(r) });
  return NextResponse.json({ ok: true });
}

const edicaoRapidaSchema = z.object({
  nome: z.string().trim().min(1, "Informe o nome.").transform(caixaNome).optional(),
  cor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida. Escolha outra.").optional(),
}).strict().refine((d) => Object.keys(d).length > 0, "Nada para alterar");

/** Exige "gerenciar". { ativo: true } reativa a equipe; { nome?, cor? } corrige esses campos. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("equipes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const corpo = await req.json().catch(() => null);
  if (corpo?.ativo !== true) {
    // Edição parcial pelo "editar no contexto" de um seletor: só o nome e a cor (membros e veículos são da ficha)
    const parsed = edicaoRapidaSchema.safeParse(corpo);
    if (!parsed.success) {
      const campo = parsed.error.issues.find((i) => i.code !== "unrecognized_keys" && i.path.length > 0);
      return NextResponse.json({ erro: campo?.message ?? "Ação inválida. Atualize a página e tente de novo." }, { status: 400 });
    }
    const atual = await prisma.equipe.findFirst({ where: { id, empresaId }, select: { id: true } });
    if (!atual) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
    const e = await prisma.equipe.update({ where: { id }, data: parsed.data, select: { id: true, nome: true, cor: true, status: true } });
    return NextResponse.json(e);
  }

  const u = guard.session.user!;
  const r = await reativarEquipe(id, { empresaId, usuarioId: u.id, usuarioNome: u.name ?? "usuário" });
  if (!r.ok) return NextResponse.json({ erro: r.codigo === "nao_encontrado" ? "Registro não encontrado. Atualize a página." : r.motivo }, { status: statusHttp(r) });
  return NextResponse.json({ ok: true });
}
