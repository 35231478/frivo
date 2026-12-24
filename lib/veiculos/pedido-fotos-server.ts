/**
 * FOTOS DO VEÍCULO PELO APP — o servidor: o pedido do escritório (pedir, cancelar, ler), o que o app recebe (os
 * pedidos abertos do colaborador) e as fotos que voltam pela fila do app (op `fotosVeiculo`).
 *
 * Multiempresa: tudo pela empresa da sessão — o veículo, o responsável e o pedido são da mesma empresa; o id de outra
 * empresa é "não encontrado". Sem o módulo Veículos, o app não recebe pedido nenhum.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import { validarFoto } from "@/lib/anexos-server";
import type { Ator } from "@/lib/execucao/contexto";
import type { ResultadoAcao } from "@/lib/execucao/acoes";
import { ANGULOS_VEICULO } from "@/lib/veiculo-fotos";
import {
  MSG_ANGULO_NAO_PEDIDO, MSG_JA_ATENDIDO, MSG_OUTRO_RESPONSAVEL, MSG_PEDIDO_CANCELADO, MSG_PEDIDO_NAO_ENCONTRADO,
  angulosDoPedido, motivoSemPedir, substituirAngulos,
  type DadosFotosVeiculo, type FotosPedidasPorteiro, type PedidoFotosApp,
} from "@/lib/veiculos/pedido-fotos";

type Tx = Prisma.TransactionClient;
/** Uma trava por veículo: pedir, cancelar e gravar as fotos não correm juntos (um aberto por veículo) */
const travar = (tx: Tx, veiculoId: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`veiculo-pedido-fotos:${veiculoId}`}))`;

const ABERTO = { atendidoEm: null, canceladoEm: null } as const;

export interface PedidoTela {
  id: string;
  tecnico: { id: string; nome: string };
  pedidoEm: string;
  angulos: string[];
}
export interface SituacaoPedidoVeiculo {
  /** O responsável do veículo agora (null = sem responsável) */
  responsavel: { id: string; nome: string } | null;
  status: string;
  /** O motivo do botão apagado (null = pode pedir) */
  motivoSemPedir: string | null;
  aberto: PedidoTela | null;
  /** O último pedido atendido (a linha "Fotos recebidas de … em …") */
  ultimoAtendido: { tecnicoNome: string; atendidoEm: string } | null;
}

export type ResultadoPedido<T> = { ok: true; status: number; dados: T } | { ok: false; status: number; erro: string };

const telaDoPedido = (p: { id: string; pedidoEm: Date; angulos: string[]; tecnico: { id: string; nome: string } }): PedidoTela =>
  ({ id: p.id, tecnico: { id: p.tecnico.id, nome: p.tecnico.nome }, pedidoEm: p.pedidoEm.toISOString(), angulos: angulosDoPedido(p.angulos) });

/** A situação do pedido na tela do veículo (null = veículo não encontrado nesta empresa) */
export async function situacaoDoPedido(empresaId: string, veiculoId: string): Promise<SituacaoPedidoVeiculo | null> {
  const v = await prisma.veiculo.findFirst({
    where: { id: veiculoId, empresaId },
    select: { status: true, responsavelId: true, responsavel: { select: { id: true, nome: true } } },
  });
  if (!v) return null;
  const [aberto, atendido] = await Promise.all([
    prisma.veiculoPedidoFotos.findFirst({
      where: { empresaId, veiculoId, ...ABERTO }, orderBy: { pedidoEm: "desc" },
      select: { id: true, pedidoEm: true, angulos: true, tecnico: { select: { id: true, nome: true } } },
    }),
    prisma.veiculoPedidoFotos.findFirst({
      where: { empresaId, veiculoId, atendidoEm: { not: null } }, orderBy: { atendidoEm: "desc" },
      select: { atendidoEm: true, tecnico: { select: { nome: true } } },
    }),
  ]);
  return {
    responsavel: v.responsavel ? { id: v.responsavel.id, nome: v.responsavel.nome } : null,
    status: v.status,
    motivoSemPedir: motivoSemPedir(v),
    aberto: aberto ? telaDoPedido(aberto) : null,
    ultimoAtendido: atendido?.atendidoEm ? { tecnicoNome: atendido.tecnico.nome, atendidoEm: atendido.atendidoEm.toISOString() } : null,
  };
}

/**
 * "Pedir fotos ao responsável": cria o pedido para o responsável de agora. Já aberto para ele: devolve o mesmo (não
 * duplica). Aberto para outro (o responsável mudou depois do pedido): o antigo é cancelado e nasce o novo.
 */
export async function pedirFotos(p: { empresaId: string; usuarioId: string; veiculoId: string; angulos?: readonly unknown[] | null }): Promise<ResultadoPedido<{ pedido: PedidoTela; novo: boolean }>> {
  const angulos = angulosDoPedido(p.angulos);
  return prisma.$transaction(async (tx) => {
    await travar(tx, p.veiculoId);
    const v = await tx.veiculo.findFirst({ where: { id: p.veiculoId, empresaId: p.empresaId }, select: { status: true, responsavelId: true } });
    if (!v) return { ok: false as const, status: 404, erro: "Veículo não encontrado. Atualize a página." };
    const motivo = motivoSemPedir(v);
    if (motivo) return { ok: false as const, status: 409, erro: `${motivo}.` };
    // O responsável precisa ser da mesma empresa e estar ativo (dado antigo de outra empresa não recebe pedido)
    const tecnico = await tx.tecnico.findFirst({ where: { id: v.responsavelId!, empresaId: p.empresaId, ativo: true }, select: { id: true } });
    if (!tecnico) return { ok: false as const, status: 409, erro: "O responsável do veículo não está ativo." };
    const sel = { id: true, pedidoEm: true, angulos: true, tecnico: { select: { id: true, nome: true } } } as const;
    const aberto = await tx.veiculoPedidoFotos.findFirst({ where: { empresaId: p.empresaId, veiculoId: p.veiculoId, ...ABERTO }, select: sel });
    if (aberto && aberto.tecnico.id === tecnico.id) return { ok: true as const, status: 200, dados: { pedido: telaDoPedido(aberto), novo: false } };
    if (aberto) await tx.veiculoPedidoFotos.update({ where: { id: aberto.id }, data: { canceladoEm: new Date() } });
    const criado = await tx.veiculoPedidoFotos.create({
      data: { empresaId: p.empresaId, veiculoId: p.veiculoId, tecnicoId: tecnico.id, pedidoPorId: p.usuarioId, angulos },
      select: sel,
    });
    return { ok: true as const, status: 201, dados: { pedido: telaDoPedido(criado), novo: true } };
  });
}

/** "Cancelar pedido": o aberto do veículo deixa de valer (some do app na próxima leitura do dia) */
export async function cancelarPedido(p: { empresaId: string; veiculoId: string }): Promise<ResultadoPedido<{ cancelado: string }>> {
  return prisma.$transaction(async (tx) => {
    await travar(tx, p.veiculoId);
    const v = await tx.veiculo.findFirst({ where: { id: p.veiculoId, empresaId: p.empresaId }, select: { id: true } });
    if (!v) return { ok: false as const, status: 404, erro: "Veículo não encontrado. Atualize a página." };
    const aberto = await tx.veiculoPedidoFotos.findFirst({ where: { empresaId: p.empresaId, veiculoId: p.veiculoId, ...ABERTO }, select: { id: true } });
    if (!aberto) return { ok: false as const, status: 404, erro: "Não há pedido de fotos aberto para este veículo." };
    await tx.veiculoPedidoFotos.update({ where: { id: aberto.id }, data: { canceladoEm: new Date() } });
    return { ok: true as const, status: 200, dados: { cancelado: aberto.id } };
  });
}

/**
 * Os pedidos abertos do colaborador, como o app recebe: só de veículo da empresa, em uso, de que ele AINDA é o
 * responsável. Sem o módulo Veículos: nenhum (quem não usa não vê nada).
 */
export async function pedidosFotosDoTecnico(empresaId: string, tecnicoId: string | null | undefined): Promise<PedidoFotosApp[]> {
  if (!tecnicoId || !(await temModulo(empresaId, "veiculos"))) return [];
  const lista = await prisma.veiculoPedidoFotos.findMany({
    where: { empresaId, tecnicoId, ...ABERTO, veiculo: { empresaId, responsavelId: tecnicoId, status: { not: "INATIVO" } } },
    orderBy: { pedidoEm: "asc" },
    select: { id: true, pedidoEm: true, angulos: true, veiculo: { select: { id: true, placa: true, modelo: true } } },
  });
  return lista.map((p) => ({ id: p.id, veiculoId: p.veiculo.id, placa: p.veiculo.placa, modelo: p.veiculo.modelo, angulos: angulosDoPedido(p.angulos), pedidoEm: p.pedidoEm.toISOString() }));
}

/** O passo "Fotos do veículo" do checklist do veículo: o pedido aberto do colaborador para AQUELE veículo */
export function fotosPedidasNoChecklist(pedidos: readonly PedidoFotosApp[], veiculoId: string): FotosPedidasPorteiro | null {
  const p = pedidos.find((x) => x.veiculoId === veiculoId);
  return p ? { pedidoId: p.id, angulos: p.angulos } : null;
}

/**
 * As fotos do pedido chegaram do app (op `fotosVeiculo` da fila, sem OS): substitui no cadastro do veículo só os
 * ângulos enviados e marca o pedido atendido. Reenviar o mesmo envio (`clientId`) devolve o mesmo resultado sem gravar
 * de novo. Recusa curta (sem travar nada no app): pedido cancelado, veículo agora de outro responsável, já atendido
 * por outro envio, ângulo que não foi pedido, foto inválida.
 */
export async function atenderPedidoFotos(ator: Ator, d: DadosFotosVeiculo): Promise<ResultadoAcao<unknown>> {
  const tecnicoId = ator.escopo.tecnicoId;
  if (!tecnicoId) return { ok: false, status: 403, erro: "Usuário sem colaborador ligado: as fotos não podem ser enviadas. Fale com o escritório." };
  if (!(await temModulo(ator.empresaId, "veiculos"))) return { ok: false, status: 403, erro: "A empresa não usa o módulo de veículos." };
  const fotos: { angulo: (typeof ANGULOS_VEICULO)[number]; dataUrl: string }[] = [];
  for (const f of d.fotos) {
    const r = validarFoto(f.dataUrl);
    if (!r.ok) return { ok: false, status: 400, erro: r.erro };
    fotos.push({ angulo: f.angulo, dataUrl: r.arquivo.conteudo });
  }
  const pedido = await prisma.veiculoPedidoFotos.findFirst({ where: { id: d.pedidoId, empresaId: ator.empresaId }, select: { veiculoId: true } });
  if (!pedido) return { ok: false, status: 404, erro: MSG_PEDIDO_NAO_ENCONTRADO };
  return prisma.$transaction(async (tx): Promise<ResultadoAcao<unknown>> => {
    await travar(tx, pedido.veiculoId);
    const p = await tx.veiculoPedidoFotos.findFirst({
      where: { id: d.pedidoId, empresaId: ator.empresaId },
      select: { id: true, tecnicoId: true, angulos: true, atendidoEm: true, atendidoClientId: true, canceladoEm: true, veiculo: { select: { id: true, responsavelId: true, fotos: true, fotosRotulos: true } } },
    });
    if (!p) return { ok: false, status: 404, erro: MSG_PEDIDO_NAO_ENCONTRADO };
    if (p.atendidoEm) {
      return p.atendidoClientId === d.clientId
        ? { ok: true, status: 200, dados: { pedidoId: p.id, veiculoId: p.veiculo.id, jaEstava: true } }
        : { ok: false, status: 409, erro: MSG_JA_ATENDIDO };
    }
    if (p.canceladoEm) return { ok: false, status: 409, erro: MSG_PEDIDO_CANCELADO };
    if (p.tecnicoId !== tecnicoId || p.veiculo.responsavelId !== tecnicoId) return { ok: false, status: 409, erro: MSG_OUTRO_RESPONSAVEL };
    const pedidos = new Set(angulosDoPedido(p.angulos));
    if (fotos.some((f) => !pedidos.has(f.angulo))) return { ok: false, status: 400, erro: MSG_ANGULO_NAO_PEDIDO };
    const novo = substituirAngulos(p.veiculo.fotos, p.veiculo.fotosRotulos, fotos);
    await tx.veiculo.update({ where: { id: p.veiculo.id }, data: { fotos: novo.fotos, fotosRotulos: novo.fotosRotulos } });
    await tx.veiculoPedidoFotos.update({ where: { id: p.id }, data: { atendidoEm: new Date(), atendidoClientId: d.clientId } });
    return { ok: true, status: 200, dados: { pedidoId: p.id, veiculoId: p.veiculo.id, angulos: fotos.map((f) => f.angulo) } };
  });
}
