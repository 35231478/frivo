import { ACAO_TROCA_ART, detalheDaTrocaDeArt } from "@/lib/arts/sem-uso";
import { localForaDoPlano } from "@/lib/contratos/locais-fora-server";
import { avisosAoPublicar } from "@/lib/arts/sem-uso-server";
import { NextRequest, NextResponse } from "next/server";
import { levarContratoParaAsOsDoPlano } from "@/lib/pmoc-contrato-server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { cobertoPeloPlano, contarCobertos, dataBR, errosPublicacao, pmocSchema, pendenciasPublicacao } from "@/lib/pmoc";
import { conflitosVigentes, mensagemConflito, outrosPlanosNoLocal } from "@/lib/pmoc-vigente-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { ErroPmoc, SELECT_PMOC, artDoPmoc, dadosArt, mudancaDaArt, paraData, dadosB1, respostaErroPmoc, validarVinculos } from "@/lib/pmoc-server";
import { validarExecutorDoPlano } from "@/lib/pmoc-executor-server";
import { planoAntesDaTroca, registrarTrocaNoEditar } from "@/lib/pmoc-troca-rt-server";
import { registrarHistorico } from "@/lib/pmoc-documento-server";
import { atorDoCronograma, gerarAoSalvar } from "@/lib/pmoc-cronograma-rotas";
import { levarExecutorAsFuturas, textoTroca } from "@/lib/pmoc-executor-futuras-server";

type Params = { params: Promise<{ id: string }> };

export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const pmoc = await prisma.pmoc.findFirst({ where: { id, empresaId: guard.session.user!.empresaId }, select: SELECT_PMOC });
  if (!pmoc) return NextResponse.json({ erro: "PMOC não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(pmoc);
}

/** Atualiza a identificação. Publicar exige RT (nome + CREA), nº da ART e ≥1 equipamento. */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;

  const existente = await prisma.pmoc.findFirst({ where: { id, empresaId }, select: { id: true, ativo: true, clienteId: true, unidadeId: true, status: true, dataInicio: true, dataExpiracao: true, artArquivoNome: true, contratoId: true, tecnicoPadraoId: true, equipePadraoId: true, _count: { select: { equipamentos: true } }, equipamentos: { select: { equipamentoId: true, equipamento: { select: { ativo: true, unidade: { select: { clienteId: true } } } } } } } });
  if (!existente) return NextResponse.json({ erro: "PMOC não encontrado. Atualize a página." }, { status: 404 });
  if (!existente.ativo) return NextResponse.json({ erro: "PMOC inativo: reative antes de editar." }, { status: 409 });

  const corpo = await req.json().catch(() => ({}));
  // D-19: a caixa "Levar para as N OS futuras não iniciadas" (fora do schema do plano: não é dado do PMOC)
  const levarExecutor = corpo?.levarExecutor === true;
  const parsed = pmocSchema.safeParse(corpo);
  // Erro no campo: `campos` diz qual; o `erro` segue a 1ª mensagem de sempre
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const d = parsed.data;
  if (d.clienteId !== existente.clienteId && existente._count.equipamentos > 0)
    return NextResponse.json({ erro: "Para trocar o cliente, exclua antes os equipamentos deste PMOC (eles pertencem ao cliente atual)." }, { status: 409 });
  // Anotações 01/12 (D): a ART do cadastro preenche o número ANTES da conferência de publicação
  let artDoCadastro: { artId?: string | null };
  try { artDoCadastro = await artDoPmoc(empresaId, d); } catch (e) { if (e instanceof ErroPmoc) return respostaErroPmoc(e); throw e; }
  if (d.status === "PUBLICADO") {
    // Só conta o equipamento que o plano cobre: ativo e do mesmo cliente (lib/pmoc › cobertoPeloPlano)
    const cobertos = contarCobertos(existente.equipamentos.map((v) => v.equipamento), existente.clienteId);
    const faltam = pendenciasPublicacao(d, cobertos);
    if (faltam.length) return NextResponse.json({ erro: `Para publicar, falta: ${faltam.join(", ")}.`, campos: errosPublicacao(d, cobertos).campos }, { status: 422 });
    // PMOC B-1 (B3): um equipamento só pode estar em UM plano vigente (a vigência dos dois cruza)
    const ids = existente.equipamentos.filter((v) => cobertoPeloPlano(v.equipamento, existente.clienteId)).map((v) => v.equipamentoId);
    const conflitos = await conflitosVigentes(empresaId, id, ids, { dataInicio: paraData(d.dataInicio), dataExpiracao: paraData(d.dataExpiracao) });
    if (conflitos.length) return NextResponse.json({ erro: mensagemConflito(conflitos) }, { status: 409 });
  }
  try {
    await validarVinculos(empresaId, d);
    await validarExecutorDoPlano(empresaId, id, d);
    // VO-60: a troca de situação é de quem chegou primeiro. Dois "Publicar" ao mesmo tempo (duplo clique, duas abas)
    // gravavam "Plano publicado" duas vezes no histórico; agora só quem mudou a situação registra
    const mudouStatus = d.status !== existente.status
      && (await prisma.pmoc.updateMany({ where: { id, empresaId, status: existente.status }, data: { status: d.status } })).count === 1;
    const antesDaTroca = await planoAntesDaTroca(id, empresaId);
    await prisma.pmoc.update({
      where: { id },
      data: {
        nome: d.nome, descricao: d.descricao || null, clienteId: d.clienteId, unidadeId: d.unidadeId, status: d.status,
        dataInicio: paraData(d.dataInicio), dataExpiracao: paraData(d.dataExpiracao),
        responsavelTecnicoId: d.responsavelTecnicoId, rtNome: d.rtNome, rtCrea: d.rtCrea, artNumero: d.artNumero,
        ...artDoCadastro, ...dadosArt(d), ...dadosB1(d),
      },
    });
    // Mudou o RT do plano publicado: os meses de antes continuam com o anterior
    const trocouRt = antesDaTroca ? await registrarTrocaNoEditar(prisma, antesDaTroca, guard.session.user!.id) : false;
    // Só a ART mudou no plano publicado: o histórico guarda a que saiu
    const saiu = antesDaTroca?.status === "PUBLICADO" ? antesDaTroca.artNumero?.trim() : null, trocouArt = !!saiu && saiu !== (d.artNumero?.trim() ?? "");
    if (trocouArt && !trocouRt) await registrarHistorico(prisma, { pmocId: id, usuarioId: guard.session.user!.id, acao: ACAO_TROCA_ART, detalhes: detalheDaTrocaDeArt(saiu, d.artNumero?.trim() || null) });
    // Etapa 3: o histórico do plano guarda a publicação e as mudanças no arquivo da ART
    const usuarioId = guard.session.user!.id;
    // Decisão C.2 (30/11): ligou, trocou ou desligou o contrato — as OS do plano ainda abertas acompanham
    if (d.contratoId !== undefined && (d.contratoId || null) !== existente.contratoId) {
      await levarContratoParaAsOsDoPlano({ empresaId, pmocId: id, nomePlano: d.nome, de: existente.contratoId, para: d.contratoId || null, usuarioId });
    }
    if (mudouStatus) await registrarHistorico(prisma, { pmocId: id, usuarioId, acao: d.status === "PUBLICADO" ? "Plano publicado" : "Plano voltou para rascunho" });
    const vigencia = [dataBR(existente.dataInicio), dataBR(existente.dataExpiracao)].join(" a "), vigenciaNova = [dataBR(d.dataInicio), dataBR(d.dataExpiracao)].join(" a ");
    if (vigencia !== vigenciaNova) await registrarHistorico(prisma, { pmocId: id, usuarioId, acao: "Vigência alterada", detalhes: `De ${vigencia} para ${vigenciaNova}.` });
    const art = mudancaDaArt(d, existente.artArquivoNome);
    if (art) await registrarHistorico(prisma, { pmocId: id, usuarioId, ...art });
    // Etapa 2: publicado, o cronograma gera as OS que faltam (só cria; mudar datas é "Reagendar atividades")
    const gerado = d.status === "PUBLICADO" ? await gerarAoSalvar(id, atorDoCronograma(guard.session)) : null;
    // D-19: o novo técnico ou a nova equipe vai para as OS futuras não iniciadas que estavam com o anterior
    const trocou = d.tecnicoPadraoId !== undefined && ((d.tecnicoPadraoId ?? null) !== existente.tecnicoPadraoId || (d.equipePadraoId ?? null) !== existente.equipePadraoId);
    const troca = levarExecutor && trocou ? await levarExecutorAsFuturas(id, { empresaId, usuarioId }, {
      itemId: null,
      de: existente.tecnicoPadraoId || existente.equipePadraoId ? { tecnicoId: existente.tecnicoPadraoId, equipeId: existente.tecnicoPadraoId ? null : existente.equipePadraoId } : null,
      para: { tecnicoId: d.tecnicoPadraoId ?? null, equipeId: d.tecnicoPadraoId ? null : d.equipePadraoId ?? null },
    }) : null;
    // PMOC B-1 (B3): outro plano vigente no mesmo local é permitido (um por sistema), mas a tela avisa
    const avisos = d.status === "PUBLICADO" ? await outrosPlanosNoLocal(empresaId, id, d.unidadeId, { dataInicio: paraData(d.dataInicio), dataExpiracao: paraData(d.dataExpiracao) }) : [];
    if (avisos.length && mudouStatus) await registrarHistorico(prisma, { pmocId: id, usuarioId, acao: "Publicado com outro plano vigente no mesmo local", detalhes: avisos.join(" ") });
    // 30/12: publicar (ou trocar a ART) pode deixar a ART anterior sem plano nenhum: a tela avisa, nada é encerrado aqui
    const artsSemUso = d.status === "PUBLICADO" && (mudouStatus || trocouArt) ? await avisosAoPublicar(empresaId, id) : [];
    // Local fora do contrato: publica do mesmo jeito, a tela avisa e oferece incluir
    const contratoId = d.contratoId === undefined ? existente.contratoId : d.contratoId || null;
    const locaisFora = d.status === "PUBLICADO" && (mudouStatus || d.unidadeId !== existente.unidadeId || contratoId !== existente.contratoId)
      ? await localForaDoPlano(empresaId, { clienteId: d.clienteId, unidadeId: d.unidadeId, contratoId }) : [];
    return NextResponse.json({ ...(await prisma.pmoc.findFirst({ where: { id }, select: SELECT_PMOC })), osGeradas: gerado?.criadas.length ?? 0, osAtribuidas: gerado?.atribuidas ?? 0, osExecutor: textoTroca(troca), avisos, artsSemUso, locaisFora });
  } catch (e) {
    if (e instanceof ErroPmoc) return respostaErroPmoc(e);
    throw e;
  }
}

/** Inativa (soft-delete): o PMOC sai da lista padrão; nada é apagado. */
export async function DELETE(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "excluir");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const r = await prisma.pmoc.updateMany({ where: { id, empresaId: guard.session.user!.empresaId }, data: { ativo: false } });
  if (!r.count) return NextResponse.json({ erro: "PMOC não encontrado. Atualize a página." }, { status: 404 });
  await registrarHistorico(prisma, { pmocId: id, usuarioId: guard.session.user!.id, acao: "Plano excluído" });
  return NextResponse.json({ ok: true });
}

/** Reativa. Body: { ativo: true }. Exige "editar". */
export async function PATCH(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  if ((await req.json().catch(() => ({})))?.ativo !== true) return NextResponse.json({ erro: "Ação inválida. Atualize a página e tente de novo." }, { status: 400 });
  const r = await prisma.pmoc.updateMany({ where: { id, empresaId: guard.session.user!.empresaId }, data: { ativo: true } });
  if (!r.count) return NextResponse.json({ erro: "PMOC não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
