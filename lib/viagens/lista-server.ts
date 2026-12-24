import { prisma } from "@/lib/prisma";
import { chaveDiaBR, diaCivilDeChave } from "@/lib/fuso";
import { comEscopo, filtroOrdens, type QuemVe } from "@/lib/escopo/proprios";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { janela, lerPaginacao, paginaValida, TAMANHO_OPERACIONAL, um, type ParamsUrl } from "@/lib/listagem";
import type { Periodo } from "@/lib/periodo";
import { chaveDiaBR } from "@/lib/fuso";
import { trechos } from "@/lib/viagens/conferencia";

/**
 * Frota › Histórico de viagens (como no Field): cada deslocamento até o cliente, do "A caminho" ao "Cheguei" (ou ao
 * início do serviço, quando ninguém tocou em "Cheguei"). Só leitura: a viagem é o que o app já registrou.
 *
 * O veículo é o da atividade; sem ele, o do checklist diário daquele dia; sem ele, o veículo padrão do colaborador.
 */
export interface Viagem {
  id: string; osId: string; os: string; cliente: string; destino: string | null;
  saida: string; chegada: string | null; minutos: number | null;
  veiculoId: string | null; veiculo: string | null; tecnico: string | null;
  /** Minutos da chegada à conclusão */ noCliente: number | null;
  /** Distância estimada desde a visita anterior do dia (ou a empresa), em km */ km: number | null;
  /** Na última do dia, a volta estimada à empresa */ volta: number | null;
}

/** Acima disto o período é grande demais para uma tela: ficam as mais recentes, e a tela avisa. A planilha leva todas */
const MAX_VIAGENS = 5000;
/** Chegada muito depois da saída é toque esquecido, não viagem: a duração fica vazia */
const MAX_MINUTOS = 12 * 60;

export function duracaoDaViagem(saida: Date, chegada: Date | null): number | null {
  if (!chegada) return null;
  const min = Math.round((chegada.getTime() - saida.getTime()) / 60_000);
  return min >= 0 && min <= MAX_MINUTOS ? min : null;
}

export const nomeVeiculo = (v: { placa: string; marca: string | null; modelo: string }) => `${v.placa} · ${[v.marca, v.modelo].filter(Boolean).join(" ")}`;

export const veiculosDoFiltro = async (empresaId: string) => (await prisma.veiculo.findMany({ where: { empresaId }, select: { id: true, placa: true, marca: true, modelo: true }, orderBy: { placa: "asc" } }))
  .map((v) => ({ valor: v.id, nome: nomeVeiculo(v) }));

/** Os filtros que a consulta resolve; o do veículo vem depois, porque ele pode ser o do checklist do dia */
interface FiltroViagens { clienteId?: string; colaboradores?: string[] }

/** As viagens do período, da mais recente para a mais antiga, com a distância estimada e o tempo no cliente */
export async function lerViagens(empresaId: string, quem: QuemVe, periodo: Pick<Periodo, "gte" | "lt">, { limite, filtro = {} }: { limite?: number; filtro?: FiltroViagens } = {}): Promise<Viagem[]> {
  const registradoEm = { ...(periodo.gte && { gte: periodo.gte }), ...(periodo.lt && { lt: periodo.lt }) };
  const base = { empresaId, evento: "A_CAMINHO", ...(periodo.gte || periodo.lt ? { registradoEm } : {}) };
  const ordem = [{ registradoEm: "desc" as const }, { id: "desc" as const }];
  // Com filtro, a distância continua saindo da visita anterior do carro: as outras viagens daqueles dias entram na conta, não na lista
  const { clienteId, colaboradores = [] } = filtro;
  const pedidas = clienteId || colaboradores.length ? await prisma.atividadeAviso.findMany({
    where: { ...base, atividade: { ordemServico: comEscopo({ empresaId, ...(clienteId && { clienteId }) }, filtroOrdens(quem)), ...(colaboradores.length && { tecnicoId: { in: colaboradores } }) } },
    orderBy: ordem, ...(limite && { take: limite }), select: { id: true, dia: true },
  }) : null;
  if (pedidas && !pedidas.length) return [];
  const [saidas, veiculos, empresa] = await Promise.all([
    prisma.atividadeAviso.findMany({
      where: {
        ...base, ...(pedidas && { dia: { in: [...new Set(pedidas.map((p) => p.dia.getTime()))].map((t) => new Date(t)) } }),
        atividade: { ordemServico: comEscopo({ empresaId }, filtroOrdens(quem)) },
      },
      orderBy: ordem, ...(limite && !pedidas && { take: limite }),
      select: {
        id: true, dia: true, registradoEm: true,
        atividade: { select: {
          iniciadaEm: true, concluidaEm: true, veiculoId: true, tecnicoId: true, tecnico: { select: { nome: true, veiculoId: true } },
          avisosCliente: { where: { evento: "CHEGOU" }, select: { dia: true, registradoEm: true } },
          ordemServico: { select: { id: true, numero: true, chamadoNumero: true, cliente: { select: { nome: true, nomeFantasia: true } }, unidade: { select: { nome: true, latitude: true, longitude: true } } } },
        } },
      },
    }),
    prisma.veiculo.findMany({ where: { empresaId }, select: { id: true, placa: true, marca: true, modelo: true } }),
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { latitude: true, longitude: true } }),
  ]);
  const tecnicos = [...new Set(saidas.map((s) => s.atividade.tecnicoId).filter((x): x is string => !!x))];
  const dias = [...new Set(saidas.map((s) => s.dia.getTime()))].map((t) => new Date(t));
  const doDia = tecnicos.length ? await prisma.checklistDiario.findMany({
    where: { empresaId, tecnicoId: { in: tecnicos }, dia: { in: dias }, veiculoId: { not: null } }, select: { tecnicoId: true, dia: true, veiculoId: true },
  }) : [];
  const veiculoDoDia = new Map(doDia.map((c) => [`${c.tecnicoId}:${c.dia.getTime()}`, c.veiculoId]));
  // A troca de veículo no meio do dia: a viagem é do veículo do último checklist feito antes da saída
  const checklists = doDia.length ? await prisma.checklistPreenchido.findMany({
    where: { empresaId, colaboradorId: { in: tecnicos }, inativadoEm: null, criadoEm: { gte: new Date(Math.min(...dias.map(Number))), lt: new Date(Math.max(...dias.map(Number)) + 27 * 3_600_000) } },
    orderBy: { criadoEm: "asc" }, select: { colaboradorId: true, veiculoId: true, criadoEm: true },
  }) : [];
  const feitos = new Map<string, { em: Date; veiculoId: string }[]>();
  for (const c of checklists) {
    const chave = `${c.colaboradorId}:${diaCivilDeChave(chaveDiaBR(c.criadoEm))!.getTime()}`;
    feitos.set(chave, [...(feitos.get(chave) ?? []), { em: c.criadoEm, veiculoId: c.veiculoId }]);
  }
  const veiculoNaSaida = (tecnicoId: string | null, dia: Date, saida: Date) => {
    const chave = `${tecnicoId}:${dia.getTime()}`, doUltimo = veiculoDoDia.get(chave);
    const lista = doUltimo ? feitos.get(chave) ?? [] : [];
    return (lista.filter((c) => c.em <= saida).at(-1) ?? lista[0])?.veiculoId ?? doUltimo ?? null;
  };
  const porId = new Map(veiculos.map((v) => [v.id, nomeVeiculo(v)]));

  const ponto = (p: { latitude: number | null; longitude: number | null } | null | undefined) => (p && p.latitude !== null && p.longitude !== null ? { lat: p.latitude, lng: p.longitude } : null);
  const destinos = new Map(saidas.map((s) => [s.id, ponto(s.atividade.ordemServico.unidade)]));
  const viagens = saidas.map((s) => {
    const a = s.atividade, o = a.ordemServico;
    const depois = (d: Date | null | undefined) => (d && d >= s.registradoEm ? d : null);
    const chegada = depois(a.avisosCliente.find((c) => c.dia.getTime() === s.dia.getTime())?.registradoEm) ?? depois(a.iniciadaEm);
    const vId = a.veiculoId ?? veiculoNaSaida(a.tecnicoId, s.dia, s.registradoEm) ?? a.tecnico?.veiculoId ?? null;
    return {
      id: s.id, osId: o.id, os: rotuloDaOs(o.chamadoNumero ?? o.numero), cliente: (o.cliente.nomeFantasia ?? "").trim() || o.cliente.nome, destino: o.unidade?.nome ?? null,
      saida: s.registradoEm.toISOString(), chegada: chegada?.toISOString() ?? null, minutos: duracaoDaViagem(s.registradoEm, chegada),
      veiculoId: vId, veiculo: vId ? porId.get(vId) ?? null : null, tecnico: a.tecnico?.nome ?? null, tecnicoId: a.tecnicoId,
      noCliente: chegada && a.concluidaEm ? duracaoDaViagem(chegada, a.concluidaEm) : null,
    };
  });
  const distancias = trechos(viagens.map((v) => ({ id: v.id, veiculoId: v.veiculoId, tecnicoId: v.tecnicoId, dia: chaveDiaBR(v.saida), saida: v.saida, destino: destinos.get(v.id) ?? null })), ponto(empresa));
  const naLista = pedidas && new Set(pedidas.map((p) => p.id));
  return viagens.filter((v) => !naLista || naLista.has(v.id)).map(({ tecnicoId: _, ...v }) => ({ ...v, km: distancias.get(v.id)?.km ?? null, volta: distancias.get(v.id)?.volta ?? null }));
}

export async function carregarViagens(empresaId: string, quem: QuemVe, sp: ParamsUrl, periodo: Pick<Periodo, "gte" | "lt">, { tudo = false }: { /** Sem paginar, para a planilha */ tudo?: boolean } = {}) {
  const veiculoId = um(sp.veiculo), clienteId = um(sp.cliente), colaboradores = um(sp.colaborador).split(",").filter(Boolean).slice(0, 50);
  const comViagem = { avisosCliente: { some: { evento: "A_CAMINHO" } }, ordemServico: comEscopo({ empresaId }, filtroOrdens(quem)) };
  const { pagina: pedida, porPagina } = lerPaginacao(sp, TAMANHO_OPERACIONAL);
  const [lidas, veiculos, equipe, clientes] = await Promise.all([
    lerViagens(empresaId, quem, periodo, { ...(!tudo && { limite: MAX_VIAGENS }), filtro: { clienteId, colaboradores } }),
    veiculosDoFiltro(empresaId),
    // Só entra no filtro quem tem viagem ao alcance de quem vê
    tudo ? [] : prisma.tecnico.findMany({ where: { empresaId, atividadesOs: { some: comViagem } }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    tudo ? [] : prisma.cliente.findMany({ where: { empresaId, ordensServico: { some: { AND: [filtroOrdens(quem), { atividades: { some: { avisosCliente: { some: { evento: "A_CAMINHO" } } } } }] } } }, select: { id: true, nome: true, nomeFantasia: true }, orderBy: { nome: "asc" } }),
  ]);
  const todas = lidas.filter((v) => !veiculoId || v.veiculoId === veiculoId);
  const pagina = paginaValida(pedida, porPagina, todas.length);
  const { skip, take } = janela(pagina, porPagina);
  return {
    viagens: tudo ? todas : todas.slice(skip, skip + take), total: todas.length, limite: !tudo && lidas.length >= MAX_VIAGENS ? MAX_VIAGENS : null, pagina, porPagina, veiculos,
    colaboradores: equipe.map((t) => ({ valor: t.id, nome: t.nome })), clientes: clientes.map((c) => ({ valor: c.id, nome: (c.nomeFantasia ?? "").trim() || c.nome })),
  };
}
