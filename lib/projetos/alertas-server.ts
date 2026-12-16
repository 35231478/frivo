/**
 * PROJETOS / OBRAS (O-6, PR C) — os ALERTAS de todas as obras da empresa num lugar só, das fontes que já existem:
 *  - atrasada: em andamento com o prazo final antes de hoje (a mesma regra das Pendências);
 *  - medição a emitir e aguardando aprovação (lib/projetos/medicao-pendencias-server);
 *  - material faltando para as etapas que começam até daqui a 7 dias (a falta da aba Materiais nesse horizonte);
 *  - custo acima do orçado (lib/projetos/orcado-realizado-server), só para quem vê o custo da obra;
 *  - pendência de entrega aberta com o prazo vencido;
 *  - garantia da obra que vence nos próximos dias de aviso da empresa (GER-05; padrão de fábrica 30).
 * Tudo filtrado pela empresa e só das obras ativas. Em lote: a lista de projetos filtra "Com alerta" por aqui, e a tela
 * inicial conta por aqui.
 */
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { dataISO, paraData, SITUACOES_EM_ANDAMENTO } from "@/lib/projetos/regras";
import { garantiaDaObra } from "@/lib/projetos/entrega";
import { pendenciasDasMedicoes } from "@/lib/projetos/medicao-pendencias-server";
import { obrasComCustoAcima } from "@/lib/projetos/orcado-realizado-server";
import { faltasDaSemanaDasObras } from "@/lib/projetos/materiais-server";
import { DIAS_GARANTIA, ordenarAlertas, type Alerta } from "@/lib/projetos/alertas";
import { prazosAvisoDaEmpresa } from "@/lib/prazos-aviso-server";

const maisDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const dataBR = (iso: string) => iso.split("-").reverse().join("/");

/** `opcoes.medicoes`: as pendências de medição já pedidas por quem chama (a lista usa no filtro; lidas uma vez só) */
export async function alertasDasObras(
  empresaId: string, opcoes: { verCusto: boolean; medicoes?: ReturnType<typeof pendenciasDasMedicoes> }, agora = new Date(),
): Promise<Map<string, Alerta[]>> {
  const hoje = chaveDiaBR(agora);
  const por = new Map<string, Alerta[]>();
  const marcar = (id: string, a: Alerta) => por.set(id, [...(por.get(id) ?? []), a]);

  const [atrasadas, medicoes, pendencias, entregues, comMaterial, custo] = await Promise.all([
    prisma.projeto.findMany({ where: { empresaId, ativo: true, situacao: { in: [...SITUACOES_EM_ANDAMENTO] }, dataFim: { lt: paraData(hoje)! } }, select: { id: true, dataFim: true } }),
    opcoes.medicoes ?? pendenciasDasMedicoes(empresaId, agora),
    prisma.projetoPendencia.groupBy({ by: ["projetoId"], where: { empresaId, situacao: "ABERTA", prazo: { lt: paraData(hoje)! }, projeto: { ativo: true } }, _count: true }),
    prisma.projeto.findMany({ where: { empresaId, ativo: true, dataEntrega: { not: null }, garantiaMeses: { gt: 0 } }, select: { id: true, dataEntrega: true, garantiaMeses: true } }),
    prisma.projeto.findMany({
      where: { empresaId, ativo: true, situacao: { in: [...SITUACOES_EM_ANDAMENTO] }, itens: { some: { planilha: "CUSTO", produtoId: { not: null }, pessoas: null } } },
      select: { id: true },
    }),
    opcoes.verCusto ? obrasComCustoAcima(empresaId) : Promise.resolve([]),
  ]);

  for (const o of atrasadas) {
    const dias = Math.round((Date.parse(`${hoje}T12:00:00Z`) - Date.parse(`${dataISO(o.dataFim)}T12:00:00Z`)) / 86_400_000);
    marcar(o.id, { tipo: "ATRASADA", detalhe: `${dias} ${dias === 1 ? "dia" : "dias"}` });
  }
  for (const id of medicoes.aEmitir) marcar(id, { tipo: "MEDICAO_EMITIR", detalhe: null });
  for (const a of medicoes.aguardando) marcar(a.projetoId, { tipo: "MEDICAO_AGUARDANDO", detalhe: `${a.dias} ${a.dias === 1 ? "dia" : "dias"}` });
  // O material: a falta da aba Materiais para as etapas que começam até daqui a 7 dias (V-01: todas as obras de uma vez)
  const faltas = await faltasDaSemanaDasObras(empresaId, comMaterial.map((o) => o.id), agora);
  for (const o of comMaterial) {
    const n = faltas.get(o.id) ?? 0;
    if (n) marcar(o.id, { tipo: "MATERIAL", detalhe: `${n} ${n === 1 ? "item" : "itens"}` });
  }
  for (const c of custo) marcar(c.projetoId, { tipo: "CUSTO", detalhe: `${c.capitulos.length} ${c.capitulos.length === 1 ? "capítulo" : "capítulos"}` });
  for (const p of pendencias) marcar(p.projetoId, { tipo: "PENDENCIA", detalhe: `${p._count} ${p._count === 1 ? "pendência" : "pendências"}` });
  // GER-05: os dias de aviso da garantia da obra vêm da configuração da empresa (sem ela, DIAS_GARANTIA)
  const limite = maisDias(hoje, entregues.length ? (await prazosAvisoDaEmpresa(empresaId)).garantiaObra : DIAS_GARANTIA);
  for (const o of entregues) {
    const g = garantiaDaObra(dataISO(o.dataEntrega), o.garantiaMeses);
    if (g && g.ate >= hoje && g.ate <= limite) marcar(o.id, { tipo: "GARANTIA", detalhe: `até ${dataBR(g.ate)}` });
  }
  return new Map([...por].map(([id, l]) => [id, ordenarAlertas(l)]));
}

/**
 * A tela inicial do escritório: as obras em andamento (quantas, quantas com alerta, as atrasadas) e as primeiras com
 * alerta. `temObra` false = a empresa não tem obra nenhuma (o bloco não aparece).
 */
export async function resumoDasObras(empresaId: string, opcoes: { verCusto: boolean }, agora = new Date()) {
  const total = await prisma.projeto.count({ where: { empresaId, ativo: true } });
  if (!total) return { temObra: false as const, emAndamento: 0, comAlerta: 0, atrasadas: 0, obras: [] };
  const [emAndamento, alertas] = await Promise.all([
    prisma.projeto.count({ where: { empresaId, ativo: true, situacao: { in: [...SITUACOES_EM_ANDAMENTO] } } }),
    alertasDasObras(empresaId, opcoes, agora),
  ]);
  const nomes = alertas.size
    ? new Map((await prisma.projeto.findMany({ where: { empresaId, id: { in: [...alertas.keys()] } }, select: { id: true, numero: true, titulo: true }, take: alertas.size })).map((o) => [o.id, o]))
    : new Map<string, { id: string; numero: string; titulo: string }>();
  const atrasada = (l: Alerta[]) => l.some((a) => a.tipo === "ATRASADA");
  const obras = [...alertas].map(([id, l]) => ({ id, numero: nomes.get(id)?.numero ?? "", titulo: nomes.get(id)?.titulo ?? "", alertas: l }))
    .sort((a, b) => Number(atrasada(b.alertas)) - Number(atrasada(a.alertas)) || b.alertas.length - a.alertas.length || a.numero.localeCompare(b.numero, "pt-BR", { numeric: true }));
  return { temObra: true as const, emAndamento, comAlerta: alertas.size, atrasadas: obras.filter((o) => atrasada(o.alertas)).length, obras: obras.slice(0, 5) };
}
