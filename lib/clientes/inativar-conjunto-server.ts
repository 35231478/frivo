/** Inativar o local com os equipamentos e o plano em rascunho, e o Desfazer. Sempre da empresa da sessão; nada é apagado. */
import type { Prisma } from "@prisma/client";
import { numeroArt } from "@/lib/arts/rotulo";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { conjuntoGravado, linhasDoConjunto, motivosDoConjunto, textoDoConjunto, type PreviaDoConjunto } from "@/lib/clientes/inativar-conjunto";
import { OS_EM_ABERTO } from "@/lib/clientes/pendencias";
import { ORIGEM_QR_INATIVO } from "@/lib/equipamento/etiqueta-inativo";
import { fecharAvisoDeQrInativo } from "@/lib/equipamento/etiqueta-inativo-server";
import { diferencasDoEquipamento } from "@/lib/equipamento/historico-cadastro";
import { nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { diferencasDoLocal } from "@/lib/localizacoes/alteracoes-server";
import { hojeISO } from "@/lib/pmoc";
import { registrarHistorico } from "@/lib/pmoc-documento-server";
import { prisma } from "@/lib/prisma";

type Db = typeof prisma | Prisma.TransactionClient;
interface Quem { empresaId: string; id: string; name?: string | null }
export class ErroConjunto extends Error { constructor(message: string, readonly status = 409) { super(message); } }

/** O que sai junto com o local e o que impede. Sem equipamento ativo, null: o local se inativa sozinho */
export async function previaDoConjunto(empresaId: string, unidadeId: string, db: Db = prisma): Promise<PreviaDoConjunto | null> {
  const equipamentos = await db.equipamento.findMany({
    where: { empresaId, unidadeId, ativo: true }, orderBy: [{ nome: "asc" }, { marca: "asc" }, { modelo: "asc" }, { id: "asc" }],
    select: { id: true, nome: true, tipo: true, capacidade: true, marca: true, modelo: true, localizacao: true, setor: true, patrimonio: true, tipoEquipamento: { select: { nome: true } } },
  });
  if (!equipamentos.length) return null;
  const doLocal = { unidadeId, ativo: true } satisfies Prisma.EquipamentoWhereInput;
  const vale = { OR: [{ termino: null }, { termino: { gte: new Date(hojeISO()) } }] };
  const [rascunhos, publicados, os, arts, itens] = await Promise.all([
    db.pmoc.findMany({
      where: { empresaId, unidadeId, ativo: true, status: "RASCUNHO" }, orderBy: [{ nome: "asc" }, { id: "asc" }],
      select: { id: true, nome: true, equipamentos: { where: { equipamento: { ativo: true, unidadeId: { not: unidadeId } } }, select: { id: true }, take: 1 } },
    }),
    db.pmoc.findMany({ where: { empresaId, ativo: true, status: "PUBLICADO", OR: [{ unidadeId }, { equipamentos: { some: { equipamento: doLocal } } }] }, orderBy: { nome: "asc" }, select: { nome: true } }),
    db.ordemServico.findMany({
      where: { empresaId, ...OS_EM_ABERTO, OR: [{ unidadeId }, { equipamento: doLocal }, { atividades: { some: { equipamentos: { some: { equipamento: doLocal } } } } }] },
      orderBy: { criadoEm: "desc" }, select: { numero: true, chamadoNumero: true },
    }),
    // A ART do plano em rascunho
    db.art.findMany({ where: { empresaId, encerradaEm: null, ...vale, pmocs: { some: { unidadeId, ativo: true } } }, select: { numero: true } }),
    // O item que diz o local ou, sem dizer nenhum, o contrato que atende o local. O término próprio vale antes do da ART
    db.artItem.findMany({
      where: {
        empresaId, encerradoEm: null, art: { encerradaEm: null }, AND: [
          { OR: [{ unidadeId }, { unidadeId: null, contrato: { unidades: { some: { unidadeId } } } }] },
          { OR: [{ termino: { gte: new Date(hojeISO()) } }, { termino: null, art: vale }] },
        ],
      }, select: { art: { select: { numero: true } } },
    }),
  ]);
  return {
    equipamentos: equipamentos.map((e) => ({ id: e.id, nome: nomeDoEquipamento(e) })),
    planos: rascunhos.map((p) => ({ id: p.id, nome: p.nome })),
    motivos: motivosDoConjunto({
      osAbertas: os.map((o) => o.chamadoNumero ?? o.numero), planosPublicados: publicados.map((p) => p.nome),
      artsVigentes: [...new Set([...arts, ...itens.map((i) => i.art)].map((a) => numeroArt(a.numero)))],
      planosDeOutrosLocais: rascunhos.filter((p) => p.equipamentos.length).map((p) => p.nome),
    }),
  };
}

const iguais = (a: readonly string[], b: readonly string[]) => a.length === b.length && new Set([...a, ...b]).size === a.length;
const OPCOES = { timeout: 60_000, maxWait: 20_000 };

/** A mesma linha de Histórico em cada equipamento */
const historicoDosEquipamentos = (tx: Prisma.TransactionClient, quem: Quem, ids: readonly string[], ativo: boolean) => tx.equipamentoAlteracao.createMany({
  data: ids.map((equipamentoId) => ({
    empresaId: quem.empresaId, equipamentoId, acao: ativo ? "REATIVADO" : "INATIVADO", usuarioId: quem.id, usuarioNome: quem.name?.trim() || null,
    alteracoes: diferencasDoEquipamento({ ativo: !ativo }, { ativo }) as unknown as Prisma.InputJsonValue,
  })),
});

/**
 * Inativa o local, os equipamentos e o plano em rascunho, tudo ou nada. `visto` é o que a prévia mostrou: se mudou, ou se
 * surgiu um impedimento, nada é gravado.
 */
export async function inativarConjunto(quem: Quem, unidadeId: string, visto: { equipamentos: string[]; planos: string[] }): Promise<{ equipamentos: number; planos: number }> {
  const { empresaId } = quem;
  return prisma.$transaction(async (tx) => {
    // Trava o local, os equipamentos e os planos: a OS, a ART ou a publicação que chegar agora espera o fim
    await tx.$queryRaw`SELECT id FROM unidades WHERE id = ${unidadeId} AND empresa_id = ${empresaId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM equipamentos WHERE unidade_id = ${unidadeId} AND empresa_id = ${empresaId} ORDER BY id FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM pmocs WHERE unidade_id = ${unidadeId} AND empresa_id = ${empresaId} ORDER BY id FOR UPDATE`;
    const local = await tx.unidade.findFirst({ where: { id: unidadeId, empresaId }, select: { nome: true, ativo: true, principal: true } });
    if (!local) throw new ErroConjunto("Local não encontrado. Atualize a página.", 404);
    if (!local.ativo) throw new ErroConjunto("Este local já está inativo. Atualize a página.");
    if (local.principal) throw new ErroConjunto("O local principal não pode ser inativado: marque outro local como principal antes.");
    const previa = await previaDoConjunto(empresaId, unidadeId, tx);
    if (previa?.motivos.length) throw new ErroConjunto(previa.motivos.join(" "));
    const equipamentos = previa?.equipamentos.map((e) => e.id) ?? [], planos = previa?.planos.map((p) => p.id) ?? [];
    if (!previa || !iguais(equipamentos, visto.equipamentos) || !iguais(planos, visto.planos)) throw new ErroConjunto("Os equipamentos ou os planos mudaram desde a prévia. Abra de novo e confira.");

    await tx.unidade.update({ where: { id: unidadeId }, data: { ativo: false } });
    await tx.equipamento.updateMany({ where: { empresaId, id: { in: equipamentos } }, data: { ativo: false } });
    await tx.pmoc.updateMany({ where: { empresaId, id: { in: planos } }, data: { ativo: false } });
    await tx.unidadeAlteracao.create({ data: {
      empresaId, unidadeId, acao: "ARQUIVADO", usuarioId: quem.id, usuarioNome: quem.name?.trim() || null,
      alteracoes: [...diferencasDoLocal({ ativo: true }, { ativo: false }), ...linhasDoConjunto({ equipamentos, planos }, false)] as unknown as Prisma.InputJsonValue,
    } });
    await historicoDosEquipamentos(tx, quem, equipamentos, false);
    for (const pmocId of planos) await registrarHistorico(tx, { pmocId, usuarioId: quem.id, acao: "Plano inativado", detalhes: `Inativado com o local ${local.nome}.` });
    await registrarTrilha({ empresaId, usuarioId: quem.id, grupo: "CLIENTE", acao: "Inativou o local com os equipamentos", nome: local.nome, mudancas: [textoDoConjunto(equipamentos.length, planos.length)] }, tx);
    return { equipamentos: equipamentos.length, planos: planos.length };
  }, OPCOES);
}

/** O que o Desfazer reativa: o último conjunto inativado com o local, só com o que continua inativo e neste local */
export async function conjuntoParaDesfazer(empresaId: string, unidadeId: string, db: Db = prisma): Promise<{ equipamentos: string[]; planos: string[] } | null> {
  const ultima = await db.unidadeAlteracao.findFirst({
    where: { empresaId, unidadeId, acao: { in: ["ARQUIVADO", "DESARQUIVADO"] }, unidade: { ativo: false } }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { alteracoes: true },
  });
  const gravado = conjuntoGravado(ultima?.alteracoes);
  if (!gravado) return null;
  const [equipamentos, planos] = await Promise.all([
    db.equipamento.findMany({ where: { empresaId, unidadeId, ativo: false, id: { in: gravado.equipamentos } }, select: { id: true } }),
    db.pmoc.findMany({ where: { empresaId, unidadeId, ativo: false, status: "RASCUNHO", id: { in: gravado.planos } }, select: { id: true } }),
  ]);
  return equipamentos.length || planos.length ? { equipamentos: equipamentos.map((e) => e.id), planos: planos.map((p) => p.id) } : null;
}

/** Desfaz a inativação em conjunto: o local, os equipamentos e os planos voltam como estavam, com Histórico em cada um */
export async function desfazerConjunto(quem: Quem, unidadeId: string): Promise<{ equipamentos: number; planos: number }> {
  const { empresaId } = quem;
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM unidades WHERE id = ${unidadeId} AND empresa_id = ${empresaId} FOR UPDATE`;
    const local = await tx.unidade.findFirst({ where: { id: unidadeId, empresaId }, select: { nome: true } });
    if (!local) throw new ErroConjunto("Local não encontrado. Atualize a página.", 404);
    const c = await conjuntoParaDesfazer(empresaId, unidadeId, tx);
    if (!c) throw new ErroConjunto("Nada para desfazer neste local. Atualize a página.");
    await tx.unidade.update({ where: { id: unidadeId }, data: { ativo: true } });
    await tx.equipamento.updateMany({ where: { empresaId, id: { in: c.equipamentos } }, data: { ativo: true } });
    await tx.pmoc.updateMany({ where: { empresaId, id: { in: c.planos } }, data: { ativo: true } });
    await tx.unidadeAlteracao.create({ data: {
      empresaId, unidadeId, acao: "DESARQUIVADO", usuarioId: quem.id, usuarioNome: quem.name?.trim() || null,
      alteracoes: [...diferencasDoLocal({ ativo: false }, { ativo: true }), ...linhasDoConjunto(c, true)] as unknown as Prisma.InputJsonValue,
    } });
    await historicoDosEquipamentos(tx, quem, c.equipamentos, true);
    // O cadastro voltou: o aviso "etiqueta de cadastro inativo" perde o motivo, como em toda reativação
    const avisados = await tx.equipamentoAlteracaoCampo.findMany({ where: { empresaId, equipamentoId: { in: c.equipamentos }, origem: ORIGEM_QR_INATIVO, situacao: "PENDENTE" }, select: { equipamentoId: true } });
    for (const a of avisados) await fecharAvisoDeQrInativo(empresaId, a.equipamentoId, quem.id, tx);
    for (const pmocId of c.planos) await registrarHistorico(tx, { pmocId, usuarioId: quem.id, acao: "Plano reativado", detalhes: `Reativado com o local ${local.nome}.` });
    await registrarTrilha({ empresaId, usuarioId: quem.id, grupo: "CLIENTE", acao: "Reativou o local com os equipamentos", nome: local.nome, mudancas: [textoDoConjunto(c.equipamentos.length, c.planos.length)] }, tx);
    return { equipamentos: c.equipamentos.length, planos: c.planos.length };
  }, OPCOES);
}
