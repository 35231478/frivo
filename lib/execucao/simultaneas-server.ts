/**
 * OS SIMULTÂNEAS no SERVIDOR (leva campo 05/12, item 18): a gravação que chega da fila do aparelho ("A caminho",
 * "Cheguei", "Retomar") é conferida de novo com a regra da empresa — o aparelho pode ter decidido com a lista velha,
 * ou o técnico usa dois aparelhos. Recusa com a mensagem do conflito (o app mostra na fila: pausar a outra e tentar de
 * novo). A regra (pura) e o local são os mesmos do aparelho: lib/tecnico/simultaneas e lib/tecnico/cartao.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { atividadesDoTecnico } from "@/lib/tecnico/escopo";
import { localDoAtendimento } from "@/lib/tecnico/cartao";
import { conflitoSimultanea, msgConflitoServidor, type Ocupada } from "@/lib/tecnico/simultaneas";
import type { ContextoExecucao } from "@/lib/execucao/contexto";

const SELECT_LOCAL = {
  id: true, status: true, concluidaEm: true,
  pausas: { where: { fim: null }, select: { id: true }, take: 1 },
  ordemServico: {
    select: {
      numero: true, clienteId: true, unidadeId: true,
      cliente: { select: { nome: true, nomeFantasia: true, endereco: true, numero: true, bairro: true, cidade: true, estado: true, cep: true } },
      unidade: { select: { nome: true, logradouro: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true, latitude: true, longitude: true } },
    },
  },
} satisfies Prisma.AtividadeOsSelect;

/**
 * A atividade de `ctx` pode passar a ocupar o técnico agora? null = pode; texto = a recusa. Quem não é técnico (sem
 * `tecnicoId`), a atividade que já está em andamento sem pausa e a regra "sem restrição" passam direto.
 */
export async function conferirSimultanea(ctx: ContextoExecucao): Promise<string | null> {
  const tecnicoId = ctx.escopo.tecnicoId;
  if (!tecnicoId) return null;
  const { osSimultaneas: modo } = await carregarConfigApp(ctx.empresaId);
  if (modo === "LIVRE") return null;
  const [alvo, emAndamento] = await Promise.all([
    prisma.atividadeOs.findFirst({ where: { id: ctx.atividade.id, empresaId: ctx.empresaId }, select: SELECT_LOCAL }),
    prisma.atividadeOs.findMany({
      where: {
        AND: [
          { empresaId: ctx.empresaId, id: { not: ctx.atividade.id }, status: "EM_ANDAMENTO", concluidaEm: null, ordemServico: { status: { not: "CANCELADA" } }, pausas: { none: { fim: null } } },
          atividadesDoTecnico(tecnicoId),
        ],
      },
      select: SELECT_LOCAL, orderBy: { iniciadaEm: "asc" }, take: 50,
    }),
  ]);
  if (!alvo) return null;
  // Registrada depois de feita (em andamento, com o término já informado): completar os dados não ocupa o técnico
  if (alvo.status === "EM_ANDAMENTO" && (!alvo.pausas.length || alvo.concluidaEm)) return null;
  const ocupadas: Ocupada[] = emAndamento.map((a) => ({ atividadeId: a.id, osNumero: a.ordemServico.numero, local: localDoAtendimento(a.ordemServico).local }));
  const conflito = conflitoSimultanea(modo, { atividadeId: alvo.id, local: localDoAtendimento(alvo.ordemServico).local }, ocupadas);
  return conflito ? msgConflitoServidor(conflito, modo) : null;
}
