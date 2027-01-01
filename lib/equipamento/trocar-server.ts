/**
 * TROCAR POR OUTRO: o equipamento sai de uso e outro entra no mesmo lugar (queimou, foi substituído, veio da garantia).
 *  - o novo nasce no mesmo local, setor e ambiente, com o histórico vazio; o antigo fica inativo, com o histórico dele;
 *  - o novo assume os planos de manutenção e as OS futuras ainda não iniciadas, e as evaporadoras ligadas ao antigo;
 *  - a etiqueta QR colada no lugar passa para o novo, se a pessoa deixar marcado (sem isto, quem escaneia cai no inativo);
 *  - a evaporadora nova herda o fluido da trocada: o circuito é o mesmo da unidade externa;
 *  - as duas fichas apontam uma para a outra (o registro vai no Histórico do cadastro).
 * A OS em aberto que não é do plano continua com o antigo: foi aberta para ele.
 */
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { plural } from "@/lib/texto/plural";
import { hojeDiaCivil } from "@/lib/fuso";
import { fabricanteModelo, nomeDoEquipamento, nomeOuFabricante } from "@/lib/equipamento-descricao";
import type { ContextoItem } from "@/lib/acoes-massa/regras";
import { temModulo } from "@/lib/modulos/servidor";
import { qrUtilizavel, WHERE_QR_VALIDO } from "@/lib/qrcode-server";
import { futurasComEquipamento, recolocarEquipamentoNasFuturas, retirarEquipamentoDasFuturas } from "@/lib/pmoc-futuras-server";

/** O mesmo limite do cadastro (lib/validations) */
const NOME_CADASTRO_MAX = 200;
const texto = (max = NOME_CADASTRO_MAX) => z.string().trim().max(max, "Texto muito longo. Encurte o texto.");
const dia = z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "Data inválida. Confira o dia, o mês e o ano.").optional();
export const trocaSchema = z.object({
  marca: texto().min(1, "Informe a marca."), modelo: texto().min(1, "Informe o modelo."),
  numeroSerie: texto().optional(), patrimonio: texto().optional(), capacidade: texto().optional(),
  dataTroca: dia, garantiaAte: dia, motivo: texto(500).optional(),
  /** O código da etiqueta que a pessoa viu e deixou marcada para o novo; vazio = continua no antigo */
  levarEtiqueta: texto(200).optional(),
}).strict();
export type DadosTroca = z.infer<typeof trocaSchema>;

export class ErroTroca extends Error { constructor(m: string, readonly status = 409) { super(m); } }

/** A marca e o modelo podem faltar (esperam a visita): sem nome e sem eles, fica o tipo */
const rotulo = (e: { nome?: string | null; marca: string; modelo: string; numeroSerie?: string | null; tipo: string; capacidade?: string | null; tipoEquipamento?: { nome: string } | null }) =>
  [e.nome || fabricanteModelo(e) || nomeDoEquipamento(e), e.nome && fabricanteModelo(e), e.numeroSerie && `S/N ${e.numeroSerie}`].filter(Boolean).join(" · ");

export interface PreviaTroca { local: string; avisos: string[]; /** A etiqueta QR em uso no atual (ausente = sem etiqueta ou sem o módulo) */ etiqueta?: string }

/** O que a troca faz, antes de confirmar. null = não é da empresa */
export async function previaDaTroca(empresaId: string, id: string): Promise<PreviaTroca | null> {
  const e = await prisma.equipamento.findFirst({ where: { id, empresaId }, select: { ativo: true, setor: true, localizacao: true, unidade: { select: { nome: true } }, qrcode: { select: { codigo: true, ativo: true, canceladoEm: true } }, _count: { select: { internas: { where: { ativo: true } }, pmocs: { where: { pmoc: { ativo: true } } } } } } });
  if (!e) return null;
  const dele = { OR: [{ equipamentoId: id }, { atividades: { some: { equipamentos: { some: { equipamentoId: id } } } } }] };
  const [futuras, abertas] = await Promise.all([
    futurasComEquipamento(id, empresaId),
    prisma.ordemServico.count({ where: { empresaId, status: { notIn: ["CONCLUIDA", "CANCELADA"] }, NOT: { status: { in: ["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA"] }, pmocExecucoes: { some: {} } }, ...dele } }),
  ]);
  const avisos = ["O atual fica inativo, com o histórico dele. O novo começa sem histórico."];
  for (const p of futuras) avisos.push(`O novo assume ${plural(p.n, "OS futura", "OS futuras")} do ${p.nome}.`);
  if (e._count.pmocs && !futuras.length) avisos.push(`O novo entra ${e._count.pmocs === 1 ? "no plano de manutenção" : `nos ${e._count.pmocs} planos de manutenção`} do atual.`);
  if (abertas) avisos.push(`${plural(abertas, "OS em aberto continua", "OS em aberto continuam")} com o atual.`);
  if (e._count.internas) avisos.push(`${plural(e._count.internas, "evaporadora ligada passa", "evaporadoras ligadas passam")} para o novo.`);
  return { local: [e.unidade.nome, e.setor, e.localizacao].filter(Boolean).join(" · "), avisos, ...(e.qrcode && qrUtilizavel(e.qrcode) && (await temModulo(empresaId, "qrcodes")) && { etiqueta: e.qrcode.codigo }) };
}

export async function trocarEquipamento(id: string, dados: DadosTroca, ctx: ContextoItem): Promise<{ id: string; aviso: string | null }> {
  const { empresaId, usuarioId, usuarioNome } = ctx;
  const troca = dados.dataTroca ? new Date(dados.dataTroca) : hojeDiaCivil();
  const garantia = dados.garantiaAte ? new Date(dados.garantiaAte) : null;
  if (garantia && garantia < troca) throw new ErroTroca("O fim da garantia deve ser depois da troca.", 400);
  const vazio = (s?: string) => s?.trim() || null;
  const novo = await prisma.$transaction(async (tx) => {
    // Dois cliques: só o primeiro acha o equipamento ativo
    const saiu = await tx.equipamento.updateMany({ where: { id, empresaId, ativo: true }, data: { ativo: false } });
    if (!saiu.count) {
      const existe = await tx.equipamento.count({ where: { id, empresaId } });
      throw existe ? new ErroTroca("Equipamento inativo. Reative para trocar.") : new ErroTroca("Registro não encontrado. Atualize a página.", 404);
    }
    const a = await tx.equipamento.findUniqueOrThrow({ where: { id }, include: { tipoEquipamento: { select: { nome: true } } } });
    const n = await tx.equipamento.create({ data: {
      empresaId, unidadeId: a.unidadeId, tipo: a.tipo, tipoEquipamentoId: a.tipoEquipamentoId, nome: a.nome, setor: a.setor, localizacao: a.localizacao, ligadaAId: a.ligadaAId, fluido: a.ligadaAId ? a.fluido : null, projetoId: null,
      marca: dados.marca, modelo: dados.modelo, numeroSerie: vazio(dados.numeroSerie), patrimonio: vazio(dados.patrimonio), capacidade: vazio(dados.capacidade),
      dataInstalacao: troca, garantiaInicio: garantia ? troca : null, garantiaAte: garantia, fotos: [],
    } });
    await tx.equipamento.updateMany({ where: { empresaId, ligadaAId: id }, data: { ligadaAId: n.id } });
    const planos = await tx.pmocEquipamento.findMany({ where: { equipamentoId: id, pmoc: { empresaId, ativo: true } }, select: { pmocId: true } });
    if (planos.length) await tx.pmocEquipamento.createMany({ data: planos.map((p) => ({ pmocId: p.pmocId, equipamentoId: n.id })), skipDuplicates: true });
    // O item do cronograma feito só para o antigo passa a valer para o novo
    if (planos.length) await tx.pmocCronograma.updateMany({ where: { equipamentoId: id, pmocId: { in: planos.map((p) => p.pmocId) } }, data: { equipamentoId: n.id } });
    const linha = (campo: string, r: string, para: string, outroId: string) => [
      { campo, rotulo: r, de: null, para, outroId }, ...(vazio(dados.motivo) ? [{ campo: "motivoTroca", rotulo: "Motivo da troca", de: null, para: vazio(dados.motivo) }] : []),
    ] as unknown as Prisma.InputJsonValue;
    const quem = { empresaId, usuarioId, usuarioNome: usuarioNome?.trim() || null };
    await tx.equipamentoAlteracao.createMany({ data: [
      { ...quem, equipamentoId: id, acao: "TROCADO", alteracoes: linha("trocadoPor", "Trocado por", rotulo(n), n.id) },
      { ...quem, equipamentoId: n.id, acao: "CRIADO", alteracoes: linha("noLugarDe", "No lugar de", rotulo(a), id) },
    ] });
    const codigo = vazio(dados.levarEtiqueta);
    if (codigo) {
      // Só a etiqueta que a pessoa viu: cancelada, inativada ou passada para outro no meio, a troca inteira volta
      const { count } = await tx.qrcode.updateMany({ where: { empresaId, codigo, equipamentoId: id, ...WHERE_QR_VALIDO }, data: { equipamentoId: n.id } });
      if (!count) throw new ErroTroca(`A etiqueta ${codigo} mudou. Abrir a troca de novo.`);
      const etiqueta = (equipamentoId: string, de: string | null, para: string) => ({ ...quem, equipamentoId, acao: "ATUALIZADO", alteracoes: [{ campo: "etiquetaQr", rotulo: "Etiqueta QR", de, para }] as unknown as Prisma.InputJsonValue });
      await tx.equipamentoAlteracao.createMany({ data: [etiqueta(id, codigo, `Passou para ${nomeOuFabricante(n)}`), etiqueta(n.id, null, `${codigo} (era de ${nomeOuFabricante(a)}, inativo)`)] });
    }
    return n;
  });
  // Primeiro o novo entra nas OS futuras (as mesmas do antigo), depois o antigo sai: nenhuma fica vazia e é cancelada à toa
  const ator = { empresaId, usuarioId, podeCancelarOs: !!ctx.permissoes && pode(ctx.permissoes, "ordens", "excluir", ctx.role) };
  const entrou = await recolocarEquipamentoNasFuturas(novo.id, ator, new Date(), "novo, no lugar do trocado: entrou nas OS futuras");
  await retirarEquipamentoDasFuturas(id, ator, "trocado por outro");
  return { id: novo.id, aviso: entrou.length ? entrou.map((p) => `${plural(p.n, "OS futura", "OS futuras")} do ${p.nome} com o novo.`).join(" ") : null };
}

export interface LigacaoDaTroca { id: string; rotulo: string }
/** Por qual foi trocado e no lugar de qual entrou (as duas fichas apontam uma para a outra) */
export async function trocasDoEquipamento(empresaId: string, id: string): Promise<{ trocadoPor: LigacaoDaTroca | null; noLugarDe: LigacaoDaTroca | null }> {
  const linhas = await prisma.equipamentoAlteracao.findMany({ where: { empresaId, equipamentoId: id, acao: { in: ["TROCADO", "CRIADO"] } }, orderBy: { criadoEm: "desc" }, select: { alteracoes: true } }).catch(() => []);
  const achar = (campo: string): LigacaoDaTroca | null => {
    for (const l of linhas) {
      const x = (Array.isArray(l.alteracoes) ? l.alteracoes as unknown as { campo?: string; para?: string; outroId?: string }[] : []).find((y) => y?.campo === campo);
      if (x?.outroId) return { id: x.outroId, rotulo: x.para ?? "Equipamento" };
    }
    return null;
  };
  const [trocadoPor, noLugarDe] = [achar("trocadoPor"), achar("noLugarDe")];
  // O outro pode ter sido excluído depois: sem ficha para abrir, não aparece
  const vivos = new Set((await prisma.equipamento.findMany({ where: { empresaId, id: { in: [trocadoPor?.id, noLugarDe?.id].filter((x): x is string => !!x) } }, select: { id: true } })).map((e) => e.id));
  return { trocadoPor: trocadoPor && vivos.has(trocadoPor.id) ? trocadoPor : null, noLugarDe: noLugarDe && vivos.has(noLugarDe.id) ? noLugarDe : null };
}
