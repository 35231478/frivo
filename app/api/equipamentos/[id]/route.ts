import { fecharAvisoDeEtiqueta } from "@/lib/equipamento/etiqueta-ilegivel-server";
import { MSG_EQUIPAMENTO_ALTERADO, versaoVencida } from "@/lib/equipamento/versao";
import { prepararFotosEquipamento } from "@/lib/arquivos/foto-equipamento-gravar";
import { criarComArquivo } from "@/lib/arquivos/servidor";
import { NextRequest, NextResponse } from "next/server";
import { aplicarMudanca } from "@/lib/equipamento/mudanca-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { definirAtivoEquipamento } from "@/lib/acoes-massa/regras";
import { pode, type Permissoes } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { faixaTrocada, MSG_FAIXA_TROCADA } from "@/lib/equipamento/temperatura";
import { dadosParciais, equipamentoContextoSchema, equipamentoSchema } from "@/lib/validations";
import { resolverTipoEquipamento } from "@/lib/tipo-equipamento";
import { colunasDaExterna } from "@/lib/equipamento-externa";
import { ligacaoDoFormulario } from "@/lib/equipamento-externa-server";
import { nomesDoEquipamento, registrarAlteracaoEquipamento } from "@/lib/equipamento/historico-cadastro-server";

type Params = { params: Promise<{ id: string }> };

export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("equipamentos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const eq = await prisma.equipamento.findFirst({
    where: { id, empresaId },
    include: {
      unidade: {
        include: { cliente: { select: { id: true, nome: true, nomeFantasia: true } } },
      },
    },
  });
  if (!eq) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(eq);
}

export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("equipamentos", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const existente = await prisma.equipamento.findFirst({ where: { id, empresaId } });
  if (!existente) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

  const body = await req.json();
  // VO-41: a tela manda a versão que abriu (`versao`, o atualizadoEm de então). Se outra pessoa salvou depois (trocou o
  // local, a garantia, as fotos), o cadastro inteiro desta tela desfaria a mudança dela sem aviso: recusa e pede recarregar
  if (versaoVencida(body?.versao, existente.atualizadoEm)) {
    return NextResponse.json({ erro: MSG_EQUIPAMENTO_ALTERADO, codigo: "VERSAO_VENCIDA" }, { status: 409 });
  }
  const parsed = equipamentoSchema.safeParse(body);
  if (!parsed.success) {
    return erroDeValidacao(parsed.error);
  }

  const unidade = await prisma.unidade.findFirst({ where: { id: parsed.data.unidadeId, empresaId } });
  if (!unidade) return NextResponse.json({ erro: "Unidade não encontrada. Atualize a página." }, { status: 404 });


  const { dataInstalacao, dataFabricacao, garantiaInicio, garantiaAte, tipoEquipamentoId: tipoCustomId, externaMarca, externaModelo, externaNumeroSerie, externaLocal, ligadaAId: ligadaPedida, ...resto } = parsed.data;
  if (garantiaInicio && garantiaAte && garantiaInicio > garantiaAte)
    return NextResponse.json({ erro: "O início da garantia deve ser anterior ao fim." }, { status: 400 });
  if (faixaTrocada(resto.temperaturaMin === undefined ? existente.temperaturaMin : resto.temperaturaMin, resto.temperaturaMax === undefined ? existente.temperaturaMax : resto.temperaturaMax))
    return NextResponse.json({ erro: MSG_FAIXA_TROCADA }, { status: 400 });
  // T3 (17): a unidade externa (opcional) e o "Ligada a" (condensadora do mesmo cliente, nunca ele mesmo). Quem não manda
  // esses campos (outra tela) não apaga o que está gravado
  const ligacao = await ligacaoDoFormulario(empresaId, unidade.clienteId, ligadaPedida, id);
  if (!ligacao.ok) return NextResponse.json({ erro: ligacao.erro }, { status: 400 });
  const veioExterna = [externaMarca, externaModelo, externaNumeroSerie, externaLocal].some((v) => v !== undefined);
  const externa = veioExterna ? colunasDaExterna({ marca: externaMarca, modelo: externaModelo, numeroSerie: externaNumeroSerie, local: externaLocal }) : {};
  const tipoResolvido = await resolverTipoEquipamento(empresaId, resto.tipo, tipoCustomId, existente.tipoEquipamentoId);
  if ("erro" in tipoResolvido) return NextResponse.json({ erro: tipoResolvido.erro }, { status: 400 });
  // Fotos: tipo pelos BYTES (HTML/SVG disfarçado é recusado); as novas são reduzidas e guardadas fora do banco
  // (lib/arquivos/foto-equipamento-gravar); as que o equipamento já tinha ficam como estão, nos dois formatos
  const fotosValidadas = await prepararFotosEquipamento(empresaId, parsed.data.fotos, existente.fotos);
  if (!fotosValidadas.ok) return NextResponse.json({ erro: fotosValidadas.erro }, { status: 400 });
  const atualizado = await criarComArquivo(fotosValidadas.guardados, () => prisma.equipamento.update({
    where: { id },
    data: {
      ...resto,
      ...externa,
      ...(ligacao.ligadaAId !== undefined && { ligadaAId: ligacao.ligadaAId }),
      fotos: fotosValidadas.fotos,
      tipo: tipoResolvido.tipo as any,
      tipoEquipamentoId: tipoResolvido.tipoEquipamentoId,
      dataInstalacao: dataInstalacao ? new Date(dataInstalacao) : null,
      // A tela não tem este campo: sem ele no pedido, fica o que está gravado
      ...(dataFabricacao !== undefined && { dataFabricacao: dataFabricacao ? new Date(dataFabricacao) : null }),
      garantiaInicio: garantiaInicio ? new Date(garantiaInicio) : null,
      garantiaAte: garantiaAte ? new Date(garantiaAte) : null,
    },
  }));
  // Histórico do cadastro (como no Field): o que mudou, de e para, com o nome do local e do tipo (não o id)
  const [nomesAntes, nomesDepois] = await Promise.all([
    nomesDoEquipamento(empresaId, existente.unidadeId, existente.tipoEquipamentoId, existente.tipo),
    nomesDoEquipamento(empresaId, atualizado.unidadeId, atualizado.tipoEquipamentoId, atualizado.tipo),
  ]);
  await registrarAlteracaoEquipamento(id, "ATUALIZADO", { empresaId, usuarioId: session.user!.id, usuarioNome: session.user!.name },
    { ...existente, ...nomesAntes }, { ...atualizado, ...nomesDepois });
  await fecharAvisoDeEtiqueta(empresaId, id, session.user!.id);
  // Outro local ou outro cliente: OS futuras dos planos e evaporadoras ligadas (lib/equipamento/mudanca-server)
  const pmoc = await aplicarMudanca(id, {
    empresaId, usuarioId: session.user!.id, usuarioNome: session.user!.name, podeCancelarOs: pode(session.user!.permissoes, "ordens", "excluir", session.user!.role),
  }, existente.unidadeId, { unidadeId: unidade.id, clienteId: unidade.clienteId });
  return NextResponse.json({ ...atualizado, pmoc });
}

// Reativa/inativa sem mexer no cadastro. Inativar exige "excluir" (mesma regra do DELETE).
export async function PATCH(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("equipamentos", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const existente = await prisma.equipamento.findFirst({ where: { id, empresaId } });
  if (!existente) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  // Edição no contexto (de dentro da OS): identificação do equipamento, e só o que mudou. Mesma permissão
  // da edição completa (conferida acima); tipo, unidade, fotos e dados técnicos seguem no cadastro.
  if (body && typeof body === "object" && !Array.isArray(body) && !("ativo" in body)) {
    const parsed = equipamentoContextoSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
    const dados = dadosParciais(parsed.data);
    if (typeof dados.numeroSerie === "string") dados.numeroSerie = dados.numeroSerie.trim() || (null as unknown as string);
    if (!Object.keys(dados).length) return NextResponse.json({ erro: "Nada para alterar." }, { status: 400 });
    const atualizado = await prisma.equipamento.update({
      where: { id }, data: dados,
      select: { id: true, nome: true, marca: true, modelo: true, numeroSerie: true, patrimonio: true, localizacao: true, unidadeId: true },
    });
    // Histórico do cadastro: a edição de dentro da OS também conta
    await registrarAlteracaoEquipamento(id, "ATUALIZADO", { empresaId, usuarioId: session.user!.id, usuarioNome: session.user!.name }, existente, dados);
    await fecharAvisoDeEtiqueta(empresaId, id, session.user!.id);
    return NextResponse.json(atualizado);
  }
  if (typeof body.ativo !== "boolean") {
    return NextResponse.json({ erro: "Informe se o cadastro fica ativo." }, { status: 400 });
  }
  if (body.ativo === false && !pode(session.user!.permissoes, "equipamentos", "excluir", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });

  const r = await definirAtivoEquipamento(id, body.ativo, { empresaId, usuarioId: session.user!.id, usuarioNome: session.user!.name ?? "usuário", role: session.user!.role, permissoes: session.user!.permissoes as Permissoes });
  // PMOC B-1: o que saiu das OS futuras dos planos (o aviso; o histórico do plano guarda a trilha)
  return NextResponse.json({ ok: true, ativo: body.ativo, pmoc: (r.ok && r.detalhe) || null });
}

export async function DELETE(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("equipamentos", "excluir");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const existente = await prisma.equipamento.findFirst({ where: { id, empresaId } });
  if (!existente) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

  const r = await definirAtivoEquipamento(id, false, { empresaId, usuarioId: session.user!.id, usuarioNome: session.user!.name ?? "usuário", role: session.user!.role, permissoes: session.user!.permissoes as Permissoes });
  return NextResponse.json({ ok: true, pmoc: (r.ok && r.detalhe) || null });
}
