/**
 * PMOC — PRORROGAR (servidor): o mesmo plano, com a expiração mais à frente. Serve ao cliente que só vai assinar a
 * renovação no mês que vem: as visitas dos meses que entram nascem do mesmo cronograma e o documento continua um só.
 */
import type { Session } from "next-auth";
import { prisma } from "@/lib/prisma";
import { cobertoPeloPlano, dataBR, dataISO } from "@/lib/pmoc";
import { planejarCronograma } from "@/lib/pmoc-cronograma";
import { carregarCronograma } from "@/lib/pmoc-cronograma-server";
import { atorDoCronograma, gerarAoSalvar } from "@/lib/pmoc-cronograma-rotas";
import { registrarHistorico } from "@/lib/pmoc-documento-server";
import { erroDaProrrogacao } from "@/lib/pmoc-renovacao";
import { paraData } from "@/lib/pmoc-server";
import { conflitosVigentes, mensagemConflito } from "@/lib/pmoc-vigente-server";
import { chaveDiaBR } from "@/lib/fuso";
import { itemQueCobre } from "@/lib/arts/art";

export class ErroProrrogar extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export interface PreviaProrrogacao {
  /** As visitas (OS) que o cronograma gera a mais, em ordem de data */
  visitas: { data: string; servico: string }[];
  /** O que acaba antes da nova expiração: a ART do plano e o contrato ligado */
  avisos: string[];
}

/** Lê o plano e confere tudo o que impede prorrogar */
async function conferir(id: string, empresaId: string, ate: string) {
  const p = await prisma.pmoc.findFirst({
    where: { id, empresaId },
    select: {
      ativo: true, status: true, clienteId: true, contratoId: true, unidadeId: true, dataInicio: true, dataExpiracao: true,
      art: { select: { numero: true, tipo: true, clienteId: true, termino: true, itens: { where: { encerradoEm: null }, select: { clienteId: true, contratoId: true, unidadeId: true, termino: true } } } }, contrato: { select: { numero: true, dataFim: true } },
      equipamentos: { select: { equipamentoId: true, equipamento: { select: { ativo: true, unidade: { select: { clienteId: true } } } } } },
    },
  });
  if (!p) throw new ErroProrrogar("PMOC não encontrado. Atualize a página.", 404);
  const erro = erroDaProrrogacao({ ativo: p.ativo, status: p.status, dataExpiracao: dataISO(p.dataExpiracao)! }, ate);
  if (erro) throw new ErroProrrogar(erro, 409);
  // A renovação já publicada cobre os mesmos equipamentos: os dois planos não valem juntos
  const ids = p.equipamentos.filter((v) => cobertoPeloPlano(v.equipamento, p.clienteId)).map((v) => v.equipamentoId);
  const conflitos = await conflitosVigentes(empresaId, id, ids, { dataInicio: p.dataInicio, dataExpiracao: paraData(ate) });
  if (conflitos.length) throw new ErroProrrogar(mensagemConflito(conflitos), 409);
  return p;
}

export async function previaDaProrrogacao(id: string, empresaId: string, ate: string, agora = new Date()): Promise<PreviaProrrogacao> {
  const p = await conferir(id, empresaId, ate);
  const c = (await carregarCronograma(prisma, id, empresaId))!;
  const plano = planejarCronograma({ ...c.estado, pmoc: { ...c.estado.pmoc, dataExpiracao: ate } }, agora);
  const servico = new Map(c.linhas.map((l) => [l.id, l.tipoOs.nome]));
  // Na múltipla, vale o término do item que cobre o plano
  const terminoDaArt = (p.art?.tipo === "MULTIPLA" && itemQueCobre(p.art, p)?.termino) || p.art?.termino;
  const antes = (rotulo: string, fim: Date | null | undefined) => { const f = dataISO(fim); return f && f < ate ? [`${rotulo} termina em ${dataBR(f)}, antes da nova expiração.`] : []; };
  return {
    visitas: plano.criar.map((v) => ({ data: chaveDiaBR(v.data), servico: servico.get(v.itemId) ?? "Visita" })).sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0)),
    avisos: [...antes(`A ART ${p.art?.numero}`, terminoDaArt), ...antes(`O contrato ${p.contrato?.numero}`, p.contrato?.dataFim)],
  };
}

export async function prorrogarPmoc(session: Session, id: string, ate: string): Promise<{ dataExpiracao: string; osGeradas: number | null }> {
  const empresaId = session.user!.empresaId;
  const p = await conferir(id, empresaId, ate);
  // Quem chega primeiro prorroga: o segundo clique não repete o histórico
  const mudou = (await prisma.pmoc.updateMany({ where: { id, empresaId, ativo: true, status: "PUBLICADO", dataExpiracao: p.dataExpiracao }, data: { dataExpiracao: paraData(ate) } })).count === 1;
  if (!mudou) throw new ErroProrrogar("Outra pessoa mudou a vigência. Atualize a página.", 409);
  await registrarHistorico(prisma, { pmocId: id, usuarioId: session.user!.id, acao: "Vigência prorrogada", detalhes: `A expiração passou de ${dataBR(p.dataExpiracao)} para ${dataBR(ate)}.` });
  const gerado = await gerarAoSalvar(id, atorDoCronograma(session));
  return { dataExpiracao: ate, osGeradas: gerado?.criadas.length ?? null };
}
