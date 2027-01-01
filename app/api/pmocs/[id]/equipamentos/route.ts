import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { SELECT_PMOC } from "@/lib/pmoc-server";
import { ACAO_EQUIPAMENTOS_ENTRARAM, ACAO_EQUIPAMENTO_SAIU } from "@/lib/contratos/valor-e-equipamentos";
import { avisoDoAditivo } from "@/lib/contratos/valor-e-equipamentos-server";
import { nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { pode } from "@/lib/permissoes";
import { registrarHistorico } from "@/lib/pmoc-documento-server";
import { conflitosVigentes, mensagemConflito } from "@/lib/pmoc-vigente-server";
import { atorDoCronograma, gerarAoSalvar } from "@/lib/pmoc-cronograma-rotas";
import { retirarEquipamentoDasFuturas, textoRetirada } from "@/lib/pmoc-futuras-server";
import { semDerrubar, sincronizarOcorrenciasDaOs } from "@/lib/pmoc-ocorrencias-auto-server";

type Params = { params: Promise<{ id: string }> };

const NOME = { id: true, nome: true, tipo: true, marca: true, modelo: true, capacidade: true, tipoEquipamento: { select: { nome: true } } } as const;
/** Até 10 nomes no histórico do plano; o resto vira contagem */
const nomes = (l: Parameters<typeof nomeDoEquipamento>[0][]) => `${l.slice(0, 10).map(nomeDoEquipamento).join(", ")}${l.length > 10 ? ` e mais ${l.length - 10}` : ""}`;

type Sessao = { user?: { empresaId: string; permissoes?: Parameters<typeof pode>[0]; role?: Parameters<typeof pode>[3] } | null };
/** O aditivo pela metade: o plano mudou e o contrato continua no mesmo valor. Só para quem vê contratos */
async function avisoDoValor(contratoId: string | null, session: Sessao) {
  const u = session.user!;
  if (!contratoId || !(pode(u.permissoes, "contratos", "visualizar", u.role) || pode(u.permissoes, "contratos", "editar", u.role))) return null;
  return (await avisoDoAditivo(u.empresaId, contratoId).catch(() => null))?.mudou === "EQUIPAMENTOS" ? contratoId : null;
}

async function pmocEditavel(id: string, empresaId: string) {
  const p = await prisma.pmoc.findFirst({ where: { id, empresaId }, select: { id: true, ativo: true, clienteId: true, contratoId: true, status: true, dataInicio: true, dataExpiracao: true } });
  if (!p) return { erro: NextResponse.json({ erro: "PMOC não encontrado. Atualize a página." }, { status: 404 }) };
  if (!p.ativo) return { erro: NextResponse.json({ erro: "PMOC inativo: reative antes de editar." }, { status: 409 }) };
  return { p };
}

/** Adiciona equipamentos ao PMOC. Body: { equipamentoIds: string[] } — só do mesmo cliente. */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const { p, erro } = await pmocEditavel(id, empresaId);
  if (erro) return erro;

  // Item 4 (PMOC 12/2026): `osId` opcional — o "incluir?" da OS; com o equipamento no plano, a ocorrência da OS entra na hora
  const parsed = z.object({ equipamentoIds: z.array(z.string()).min(1).max(500), osId: z.string().optional() }).safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Selecione ao menos um equipamento." }, { status: 400 });
  const ids = [...new Set(parsed.data.equipamentoIds)];
  const validos = await prisma.equipamento.findMany({
    where: { id: { in: ids }, empresaId, ativo: true, unidade: { clienteId: p!.clienteId } },
    select: { ...NOME, pmocs: { where: { pmocId: id }, select: { id: true } } },
  });
  if (validos.length !== ids.length)
    return NextResponse.json({ erro: "A seleção tem equipamento inativo ou de outro cliente." }, { status: 400 });
  // PMOC B-1 (B3): no plano publicado, o equipamento não pode estar em outro plano vigente no mesmo período
  if (p!.status === "PUBLICADO") {
    const conflitos = await conflitosVigentes(empresaId, id, ids, p!);
    if (conflitos.length) return NextResponse.json({ erro: mensagemConflito(conflitos) }, { status: 409 });
  }
  const novos = validos.filter((e) => !e.pmocs.length);
  await prisma.pmocEquipamento.createMany({ data: ids.map((equipamentoId) => ({ pmocId: id, equipamentoId })), skipDuplicates: true });
  if (p!.status === "PUBLICADO" && novos.length) await registrarHistorico(prisma, { pmocId: id, usuarioId: guard.session.user!.id, acao: ACAO_EQUIPAMENTOS_ENTRARAM, detalhes: nomes(novos) });
  // Plano publicado: as OS do equipamento novo já são geradas (antes, só no próximo salvar ou "Reagendar")
  const gerado = p!.status === "PUBLICADO" ? await gerarAoSalvar(id, atorDoCronograma(guard.session)) : null;
  if (parsed.data.osId) await semDerrubar("incluir no plano pela OS", () => sincronizarOcorrenciasDaOs(parsed.data.osId!, empresaId, guard.session.user!.id));
  return NextResponse.json({ ...(await prisma.pmoc.findFirst({ where: { id }, select: SELECT_PMOC })), osGeradas: gerado?.criadas.length ?? 0, contratoSemMudarValor: await avisoDoValor(p!.contratoId, guard.session) });
}

/**
 * Remove um equipamento do PMOC (?equipamentoId=). Não mexe no cadastro do equipamento. No plano publicado, ele sai das OS
 * futuras não iniciadas, como o inativado (lib/pmoc-futuras-server); o que já foi feito continua registrado.
 */
export async function DELETE(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const { p, erro } = await pmocEditavel(id, empresaId);
  if (erro) return erro;
  const equipamentoId = req.nextUrl.searchParams.get("equipamentoId") ?? "";
  const total = await prisma.pmocEquipamento.count({ where: { pmocId: id } });
  // PMOC publicado não pode ficar sem equipamento (mesma regra de publicação)
  if (p!.status === "PUBLICADO" && total <= 1)
    return NextResponse.json({ erro: "Um PMOC publicado precisa de pelo menos 1 equipamento. Volte para Rascunho antes de excluir o último." }, { status: 409 });
  const noPlano = await prisma.pmocEquipamento.findFirst({ where: { pmocId: id, equipamentoId }, select: { equipamento: { select: NOME } } });
  if (!noPlano) return NextResponse.json({ erro: "Equipamento não está neste PMOC." }, { status: 404 });
  const retirada = p!.status === "PUBLICADO" ? textoRetirada(await retirarEquipamentoDasFuturas(equipamentoId, atorDoCronograma(guard.session), "retirado do plano", new Date(), id)) : null;
  await prisma.pmocEquipamento.deleteMany({ where: { pmocId: id, equipamentoId } });
  // Com OS futura, a retirada já gravou a linha dela
  if (p!.status === "PUBLICADO" && !retirada) await registrarHistorico(prisma, { pmocId: id, usuarioId: guard.session.user!.id, acao: ACAO_EQUIPAMENTO_SAIU, detalhes: nomes([noPlano.equipamento]) });
  return NextResponse.json({ ...(await prisma.pmoc.findFirst({ where: { id }, select: SELECT_PMOC })), retirada, contratoSemMudarValor: await avisoDoValor(p!.contratoId, guard.session) });
}
