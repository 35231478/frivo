/** Troca do responsável técnico: a leitura e a gravação (regras em lib/pmoc-troca-rt). Sempre preso à empresa. */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { dataISO, hojeISO, locaisDoPlano, resumoDosLocais } from "@/lib/pmoc";
import { mesesDoRelatorio, tituloCompetencia } from "@/lib/pmoc-relatorio-mensal";
import { ErroPmoc } from "@/lib/pmoc-server";
import { itemQueCobre, type AlvoDoPlano } from "@/lib/arts/art";
import { ondeArtDoCliente } from "@/lib/arts/art-server";
import { responsaveisParaArt } from "@/lib/rt/responsaveis-server";
import {
  ACAO_TROCA_RT, detalheDaTroca, erroDoDia, lerTrocas, MSG_ART_DO_NOVO, MSG_MESMO_RT, periodosDeRt, podeAprovarMes, rtDoMes,
  type PlanoDaTroca, type ResultadoDaTroca, type RtDoPlano, type TrocaDeRt,
} from "@/lib/pmoc-troca-rt";

type Banco = Prisma.TransactionClient | typeof prisma;

/** As trocas de cada plano, da mais antiga para a mais nova */
export async function trocasDosPlanos(db: Banco, pmocIds: string[]): Promise<Map<string, TrocaDeRt[]>> {
  if (!pmocIds.length) return new Map();
  // sem-empresa: quem chama passa os planos já lidos da empresa
  const linhas = await db.pmocHistorico.findMany({ where: { pmocId: { in: pmocIds }, acao: ACAO_TROCA_RT }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: { pmocId: true, detalhes: true } });
  const por = new Map<string, typeof linhas>();
  for (const l of linhas) por.set(l.pmocId, [...(por.get(l.pmocId) ?? []), l]);
  return new Map([...por].map(([id, ls]) => [id, lerTrocas(ls)]));
}

/** O que o plano precisa ter lido para se saber o RT de cada mês */
export const SELECT_RT_DO_PLANO = {
  responsavelTecnicoId: true, rtNome: true, rtCrea: true, artId: true, artNumero: true,
  responsavelTecnico: { select: { nome: true, crea: true, registroUf: true, rnp: true } },
} satisfies Prisma.PmocSelect;
type PlanoComRt = Prisma.PmocGetPayload<{ select: typeof SELECT_RT_DO_PLANO }>;

export const rtAtual = (p: PlanoComRt): RtDoPlano => ({
  tecnicoId: p.responsavelTecnicoId, nome: (p.rtNome ?? "").trim() || (p.responsavelTecnico?.nome ?? null), crea: p.rtCrea ?? p.responsavelTecnico?.crea ?? null,
  registroUf: p.responsavelTecnico?.registroUf ?? null, rnp: p.responsavelTecnico?.rnp ?? null, artId: p.artId, artNumero: p.artNumero,
});

/** Quem responde por cada mês do plano e quem pode aprovar (o de fora da empresa ou inativo passa para o RT de agora) */
export async function rtsDosPlanos(planos: ({ id: string } & PlanoComRt)[]) {
  const trocas = await trocasDosPlanos(prisma, planos.map((p) => p.id));
  const anteriores = [...new Set([...trocas.values()].flat().map((t) => t.antes.tecnicoId).filter((id): id is string => !!id))];
  const ativos = new Set(anteriores.length ? (await prisma.tecnico.findMany({ where: { id: { in: anteriores }, ativo: true }, select: { id: true } })).map((t) => t.id) : []);
  return new Map(planos.map((p) => {
    const atual = rtAtual(p), doPlano = trocas.get(p.id) ?? [];
    const doMes = (mes: string) => rtDoMes(doPlano, atual, mes);
    return [p.id, {
      atual, trocas: doPlano, doMes,
      podeAprovar: (tecnicoId: string | null | undefined, mes: string) => podeAprovarMes(tecnicoId, doMes(mes), atual, ativos),
      /** Com que nome e registro este técnico aprova o mês: os que ele tinha no plano */
      quemAprova: (tecnicoId: string, mes: string) => (doMes(mes).tecnicoId === tecnicoId ? doMes(mes) : atual),
    }] as const;
  }));
}

/* ───────── gravar ───────── */

const SELECT_TROCA = {
  id: true, status: true, ativo: true, clienteId: true, dataInicio: true, dataExpiracao: true, artArquivoNome: true, ...SELECT_RT_DO_PLANO,
  aprovacoesMes: { where: { ativo: true }, orderBy: { mes: "desc" }, take: 1, select: { mes: true, rtNome: true } },
} satisfies Prisma.PmocSelect;

/**
 * O plano publicado mudou de RT pela aba Identificação: a troca fica no histórico, a partir de hoje. O rascunho e o plano que
 * ainda não começou não têm mês nenhum para guardar.
 */
export async function registrarTrocaNoEditar(tx: Banco, antes: Prisma.PmocGetPayload<{ select: typeof SELECT_TROCA }>, usuarioId: string): Promise<boolean> {
  const hoje = hojeISO();
  if (antes.status !== "PUBLICADO" || !antes.responsavelTecnicoId || dataISO(antes.dataInicio)! >= hoje) return false;
  // sem-empresa: o plano foi lido com a empresa em planoAntesDaTroca
  const p = await tx.pmoc.findUniqueOrThrow({ where: { id: antes.id }, select: SELECT_RT_DO_PLANO });
  if (p.responsavelTecnicoId === antes.responsavelTecnicoId) return false;
  const troca: TrocaDeRt = { desde: hoje, antes: rtAtual(antes), depois: rtAtual(p), arquivoAnterior: antes.artArquivoNome };
  await tx.pmocHistorico.create({ data: { pmocId: antes.id, usuarioId, acao: ACAO_TROCA_RT, detalhes: detalheDaTroca(troca) } });
  return true;
}
export const planoAntesDaTroca = (id: string, empresaId: string) => prisma.pmoc.findFirst({ where: { id, empresaId }, select: SELECT_TROCA });

interface Pedido { tecnicoId: string; desde: string; motivo: string; planos: { id: string; artId?: string | null; artNumero?: string | null }[] }
/** Troca o RT e a ART de cada plano. O que falhar em um não para os outros */
export async function trocarRt(empresaId: string, usuarioId: string, d: Pedido): Promise<ResultadoDaTroca[]> {
  const novo = await prisma.tecnico.findFirst({ where: { id: d.tecnicoId, empresaId, ativo: true }, select: { id: true, nome: true, crea: true, registroUf: true, rnp: true } });
  if (!novo) throw new ErroPmoc("Responsável técnico não encontrado. Atualize a página.", 404);
  if (!novo.crea?.trim()) throw new ErroPmoc(`Falta o registro profissional de ${novo.nome} (Configurações, Dados da empresa).`, 422);
  const saida: ResultadoDaTroca[] = [];
  for (const pedido of d.planos) {
    try { await trocarNoPlano(empresaId, usuarioId, novo, d, pedido); saida.push({ id: pedido.id, ok: true }); }
    catch (e) { if (!(e instanceof ErroPmoc)) throw e; saida.push({ id: pedido.id, ok: false, erro: e.message }); }
  }
  return saida;
}

type NovoRt = { id: string; nome: string; crea: string | null; registroUf: string | null; rnp: string | null };
const trocarNoPlano = (empresaId: string, usuarioId: string, novo: NovoRt, d: Pedido, pedido: Pedido["planos"][number]) => prisma.$transaction(async (tx) => {
  const p = await tx.pmoc.findFirst({ where: { id: pedido.id, empresaId }, select: SELECT_TROCA });
  if (!p) throw new ErroPmoc("PMOC não encontrado. Atualize a página.", 404);
  if (!p.ativo) throw new ErroPmoc("PMOC inativo: reative antes de trocar.", 409);
  if (p.responsavelTecnicoId === novo.id) throw new ErroPmoc(MSG_MESMO_RT, 409);
  const rascunho = p.status !== "PUBLICADO";
  const art = pedido.artId ? await tx.art.findFirst({ where: { id: pedido.artId, empresaId, ...ondeArtDoCliente(p.clienteId), encerradaEm: null }, select: { id: true, numero: true, responsavelTecnicoId: true } }) : null;
  if (pedido.artId && !art) throw new ErroPmoc("ART não encontrada neste cliente. Atualize a página.", 404);
  if (art?.responsavelTecnicoId && art.responsavelTecnicoId !== novo.id) throw new ErroPmoc(`A ART ${art.numero} é de outro responsável técnico.`, 409);
  const artNumero = art?.numero ?? (pedido.artNumero?.trim() || null);
  if (!artNumero && !rascunho) throw new ErroPmoc(MSG_ART_DO_NOVO, 422);
  if (!rascunho) {
    const ultimo = p.aprovacoesMes[0];
    const erro = erroDoDia(d.desde, {
      inicio: dataISO(p.dataInicio)!, fim: dataISO(p.dataExpiracao)!, hoje: hojeISO(), ultimaTroca: (await trocasDosPlanos(tx, [p.id])).get(p.id)?.at(-1)?.desde ?? null,
      ultimoAprovado: ultimo ? { mes: ultimo.mes, titulo: tituloCompetencia(ultimo.mes), por: ultimo.rtNome } : null,
    });
    if (erro) throw new ErroPmoc(erro, 409);
  }
  const depois: RtDoPlano = { tecnicoId: novo.id, nome: novo.nome, crea: novo.crea, registroUf: novo.registroUf, rnp: novo.rnp, artId: art?.id ?? null, artNumero };
  // Só quem ainda está com o RT que foi lido: duas trocas ao mesmo tempo não gravam duas linhas
  const r = await tx.pmoc.updateMany({
    where: { id: p.id, empresaId, responsavelTecnicoId: p.responsavelTecnicoId },
    data: { responsavelTecnicoId: novo.id, rtNome: novo.nome, rtCrea: novo.crea, artId: depois.artId, artNumero },
  });
  if (!r.count) throw new ErroPmoc("O responsável técnico deste plano acabou de mudar. Atualize a página.", 409);
  const troca: TrocaDeRt = { desde: d.desde, antes: rtAtual(p), depois, arquivoAnterior: p.artArquivoNome };
  await tx.pmocHistorico.create({ data: { pmocId: p.id, usuarioId, acao: rascunho ? "Responsável técnico do rascunho trocado" : ACAO_TROCA_RT, detalhes: rascunho ? [`${troca.antes.nome ?? "Não informado"} por ${novo.nome}`, d.motivo].filter(Boolean).join("\n") : detalheDaTroca(troca, d.motivo) } });
});

/* ───────── a janela ───────── */

export async function dadosDaTroca(empresaId: string, pmocId?: string | null): Promise<{ rts: { id: string; nome: string; crea: string | null }[]; planos: PlanoDaTroca[] }> {
  const [rts, planos] = await Promise.all([
    responsaveisParaArt(empresaId),
    prisma.pmoc.findMany({
      where: { empresaId, ativo: true, ...(pmocId ? { id: pmocId } : { OR: [{ status: "RASCUNHO" }, { status: "PUBLICADO", dataExpiracao: { gte: new Date(`${hojeISO()}T00:00:00Z`) } }] }) },
      orderBy: [{ cliente: { nome: "asc" } }, { dataInicio: "asc" }],
      select: {
        id: true, nome: true, status: true, clienteId: true, contratoId: true, unidadeId: true, dataInicio: true, dataExpiracao: true, responsavelTecnicoId: true, rtNome: true, responsavelTecnico: { select: { nome: true } },
        cliente: { select: { nome: true, nomeFantasia: true } }, unidade: { select: { nome: true } },
        equipamentos: { select: { equipamento: { select: { ativo: true, unidadeId: true, unidade: { select: { nome: true, clienteId: true } } } } } },
      },
    }),
  ]);
  const artes = await prisma.art.findMany({
    where: { empresaId, ...ondeArtDoCliente([...new Set(planos.map((p) => p.clienteId))], { abertos: true }), encerradaEm: null, responsavelTecnicoId: { not: null } },
    orderBy: { criadoEm: "desc" },
    select: { id: true, numero: true, tipo: true, termino: true, clienteId: true, responsavelTecnicoId: true, itens: { where: { encerradoEm: null }, select: { clienteId: true, contratoId: true, unidadeId: true, termino: true } } },
  });
  // O término que vale para o plano: na múltipla, o do item que o cobre. A vencida não é oferecida
  const artesDoPlano = (p: AlvoDoPlano) => artes.flatMap((a) => {
    if (a.clienteId !== p.clienteId && !(a.tipo === "MULTIPLA" && a.itens.some((i) => i.clienteId === p.clienteId))) return [];
    const termino = dataISO((a.tipo === "MULTIPLA" && itemQueCobre(a, p)?.termino) || a.termino);
    return termino && termino < hojeISO() ? [] : [{ id: a.id, numero: a.numero, termino, tecnicoId: a.responsavelTecnicoId }];
  });
  return {
    rts: rts.map(({ id, nome, crea }) => ({ id, nome, crea })),
    planos: planos.map((p) => {
      const rt = p.responsavelTecnico?.nome ?? ((p.rtNome ?? "").trim() || "Sem responsável técnico");
      return {
        id: p.id, nome: p.nome, cliente: nomeExibido(p.cliente), local: resumoDosLocais(locaisDoPlano(p)), rascunho: p.status !== "PUBLICADO", rtChave: p.responsavelTecnicoId ?? `nome:${rt}`, rt,
        inicio: dataISO(p.dataInicio)!, fim: dataISO(p.dataExpiracao)!,
        artes: artesDoPlano(p),
      };
    }),
  };
}

export interface ResponsavelNoPlano { de: string; ate: string; nome: string; crea: string | null; artId: string | null; artNumero: string | null; meses: number; aprovados: number }
/** Os responsáveis do plano, período a período, e quantos meses encerrados estão aprovados (vazio = nunca trocou) */
export async function responsaveisDoPlano(empresaId: string, id: string): Promise<ResponsavelNoPlano[]> {
  const p = await prisma.pmoc.findFirst({ where: { id, empresaId }, select: { id: true, dataInicio: true, dataExpiracao: true, ...SELECT_RT_DO_PLANO, aprovacoesMes: { where: { ativo: true }, select: { mes: true } } } });
  if (!p) throw new ErroPmoc("PMOC não encontrado. Atualize a página.", 404);
  const { trocas, atual } = (await rtsDosPlanos([p])).get(p.id)!;
  if (!trocas.length) return [];
  const inicio = dataISO(p.dataInicio)!, fim = dataISO(p.dataExpiracao)!, hoje = hojeISO();
  const encerrados = mesesDoRelatorio({ dataInicio: inicio, dataExpiracao: fim }, hoje).filter((m) => m < hoje.slice(0, 7));
  const periodos = periodosDeRt(trocas, atual, inicio, fim);
  return periodos.map((x, i) => {
    // O mês é de quem estava no último dia dele (o último mês da vigência pode acabar antes do fim do mês)
    const meses = encerrados.filter((m) => { const f = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).toISOString().slice(0, 10); return f >= x.de && (f <= x.ate || i === periodos.length - 1); });
    return { de: x.de, ate: x.ate, nome: x.rt.nome ?? "Não informado", crea: x.rt.crea, artId: x.rt.artId, artNumero: x.rt.artNumero, meses: meses.length, aprovados: meses.filter((m) => p.aprovacoesMes.some((a) => a.mes === m)).length };
  }).reverse();
}
