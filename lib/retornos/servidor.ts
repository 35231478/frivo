/**
 * RETORNO PROGRAMADO: o servidor (ler, combinar, editar, excluir e encerrar quando o cliente ganha contrato ativo).
 * A regra pura está em lib/retornos/regras. Tudo filtra pela empresa: outro cliente ou outra empresa = não encontrado.
 */
import { prisma } from "@/lib/prisma";
import { valoresDasOs } from "@/lib/pedido-cliente/server";
import { nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { dataISO, hojeISO } from "@/lib/pmoc";
import {
  MOTIVO_ENCERRADO_CONTRATO, MSG_CLIENTE_COM_CONTRATO, MSG_DATA_PASSADA, MSG_RETORNO_FECHADO, MSG_RETORNO_NAO_ENCONTRADO,
  SITUACOES_EM_ABERTO, retornoEmAberto, type RetornoEntrada, type SituacaoRetorno,
} from "@/lib/retornos/regras";

export interface Autor { empresaId: string; nome: string }
type Falha = { ok: false; status: number; erro: string; campo?: string };
const falha = (status: number, erro: string, campo?: string): Falha => ({ ok: false, status, erro, campo });
const diaCivil = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/** O retorno como a tela recebe (datas "AAAA-MM-DD", valor em número) */
export interface RetornoDaTela {
  id: string; situacao: SituacaoRetorno; dataPrevista: string; dataOriginal: string | null;
  unidade: { id: string; nome: string } | null; tipoOs: { id: string; nome: string } | null;
  equipamentos: { id: string; nome: string }[]; valorEstimado: number | null; observacao: string | null; motivo: string | null;
  osOrigem: { id: string; numero: string } | null; criadoPorNome: string; criadoEm: string;
}

const EQUIPAMENTO_NOMEAVEL = {
  id: true, nome: true, marca: true, modelo: true, capacidade: true, tipo: true, tipoEquipamento: { select: { nome: true } },
} as const;

const SELECAO = {
  id: true, situacao: true, dataPrevista: true, dataOriginal: true, valorEstimado: true, observacao: true, motivo: true,
  criadoPorNome: true, criadoEm: true,
  unidade: { select: { id: true, nome: true } },
  tipoOs: { select: { id: true, nome: true } },
  osOrigem: { select: { id: true, numero: true } },
  equipamentos: { select: { equipamento: { select: EQUIPAMENTO_NOMEAVEL } } },
} as const;

type Linha = {
  id: string; situacao: string; dataPrevista: Date; dataOriginal: Date | null; valorEstimado: unknown; observacao: string | null;
  motivo: string | null; criadoPorNome: string; criadoEm: Date;
  unidade: { id: string; nome: string } | null; tipoOs: { id: string; nome: string } | null; osOrigem: { id: string; numero: string } | null;
  equipamentos: { equipamento: Parameters<typeof nomeDoEquipamento>[0] & { id: string } }[];
};

const paraTela = (r: Linha): RetornoDaTela => ({
  id: r.id, situacao: r.situacao as SituacaoRetorno, dataPrevista: dataISO(r.dataPrevista)!, dataOriginal: dataISO(r.dataOriginal),
  unidade: r.unidade, tipoOs: r.tipoOs, osOrigem: r.osOrigem,
  equipamentos: r.equipamentos.map(({ equipamento: e }) => ({ id: e.id, nome: nomeDoEquipamento(e) }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
  valorEstimado: num(r.valorEstimado), observacao: r.observacao, motivo: r.motivo,
  criadoPorNome: r.criadoPorNome, criadoEm: r.criadoEm.toISOString(),
});

/** Os retornos do cliente: os em aberto primeiro (pela data), depois os fechados (os mais novos primeiro) */
export async function retornosDoCliente(empresaId: string, clienteId: string): Promise<RetornoDaTela[]> {
  const linhas = await prisma.retornoProgramado.findMany({ where: { empresaId, clienteId }, select: SELECAO, orderBy: [{ dataPrevista: "asc" }, { criadoEm: "asc" }] });
  const telas = linhas.map(paraTela);
  const abertos = telas.filter((r) => retornoEmAberto(r.situacao));
  const fechados = telas.filter((r) => !retornoEmAberto(r.situacao)).reverse();
  return [...abertos, ...fechados];
}

/** O que o formulário da ficha oferece: os locais ativos do cliente com os equipamentos ativos e os tipos de OS ativos */
export interface OpcoesRetorno {
  unidades: { id: string; nome: string; equipamentos: { id: string; nome: string }[] }[];
  tiposOs: { id: string; nome: string }[];
}

export async function opcoesDoRetorno(empresaId: string, clienteId: string): Promise<OpcoesRetorno> {
  const [unidades, tiposOs] = await Promise.all([
    prisma.unidade.findMany({
      where: { empresaId, clienteId, ativo: true }, orderBy: { nome: "asc" },
      select: { id: true, nome: true, equipamentos: { where: { ativo: true }, select: EQUIPAMENTO_NOMEAVEL } },
    }),
    prisma.tipoOs.findMany({ where: { empresaId, ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true } }),
  ]);
  return {
    unidades: unidades.map((u) => ({
      id: u.id, nome: u.nome,
      equipamentos: u.equipamentos.map((e) => ({ id: e.id, nome: nomeDoEquipamento(e) })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    })),
    tiposOs,
  };
}

/** O cliente tem contrato ativo? Então a manutenção segue o contrato (nada de retorno à parte) */
export async function clienteTemContratoAtivo(empresaId: string, clienteId: string) {
  return (await prisma.contrato.count({ where: { empresaId, clienteId, status: "ATIVO" } })) > 0;
}

/** Confere local, equipamentos e serviço: tudo do cliente e da empresa. Devolve o que gravar ou a falha */
async function conferir(empresaId: string, clienteId: string, e: RetornoEntrada, hoje: string, dataGravada?: string | null) {
  // Editar um retorno vencido sem mexer na data (a observação, o local) não obriga a adiar
  if (e.dataPrevista < hoje && e.dataPrevista !== dataGravada) return falha(400, MSG_DATA_PASSADA, "dataPrevista");
  const unidadeId = e.unidadeId || null;
  if (unidadeId) {
    const u = await prisma.unidade.findFirst({ where: { id: unidadeId, clienteId, empresaId }, select: { id: true } });
    if (!u) return falha(400, "Escolha um local deste cliente.", "unidadeId");
  }
  const tipoOsId = e.tipoOsId || null;
  if (tipoOsId) {
    const t = await prisma.tipoOs.findFirst({ where: { id: tipoOsId, empresaId }, select: { id: true } });
    if (!t) return falha(400, "Escolha um serviço da lista.", "tipoOsId");
  }
  const ids = [...new Set(e.equipamentoIds ?? [])];
  if (ids.length) {
    const achados = await prisma.equipamento.count({
      where: { id: { in: ids }, empresaId, unidade: { clienteId }, ...(unidadeId ? { unidadeId } : {}) },
    });
    if (achados !== ids.length) return falha(400, unidadeId ? "Escolha equipamentos deste local." : "Escolha equipamentos deste cliente.", "equipamentoIds");
  }
  return { ok: true as const, unidadeId, tipoOsId, equipamentoIds: ids };
}

/** O valor da última vez: o da última OS concluída do cliente (no mesmo local, quando há local) */
export async function valorDaUltimaVisita(empresaId: string, clienteId: string, unidadeId: string | null): Promise<number | null> {
  const os = await prisma.ordemServico.findFirst({
    where: { empresaId, clienteId, status: "CONCLUIDA", ...(unidadeId ? { unidadeId } : {}) },
    orderBy: [{ dataConclusao: { sort: "desc", nulls: "last" } }, { criadoEm: "desc" }], select: { id: true },
  });
  if (!os) return null;
  const v = (await valoresDasOs([os.id])).get(os.id) ?? 0;
  return v > 0 ? v : null;
}

/** Combina a próxima manutenção na ficha do cliente */
export async function criarRetorno(autor: Autor, clienteId: string, e: RetornoEntrada, hoje = hojeISO()): Promise<Falha | { ok: true; retorno: RetornoDaTela }> {
  const { empresaId } = autor;
  const cliente = await prisma.cliente.findFirst({ where: { id: clienteId, empresaId }, select: { id: true } });
  if (!cliente) return falha(404, "Cliente não encontrado. Atualize a página.");
  if (await clienteTemContratoAtivo(empresaId, clienteId)) return falha(409, MSG_CLIENTE_COM_CONTRATO);
  const c = await conferir(empresaId, clienteId, e, hoje);
  if (!c.ok) return c;
  const valorEstimado = await valorDaUltimaVisita(empresaId, clienteId, c.unidadeId);
  const r = await prisma.retornoProgramado.create({
    data: {
      empresaId, clienteId, unidadeId: c.unidadeId, tipoOsId: c.tipoOsId, dataPrevista: diaCivil(e.dataPrevista),
      valorEstimado, observacao: e.observacao?.trim() || null, criadoPorNome: autor.nome,
      equipamentos: { create: c.equipamentoIds.map((equipamentoId) => ({ equipamentoId })) },
    },
    select: SELECAO,
  });
  return { ok: true, retorno: paraTela(r) };
}

async function doCliente(empresaId: string, clienteId: string, id: string) {
  return prisma.retornoProgramado.findFirst({ where: { id, empresaId, clienteId }, select: { id: true, situacao: true, dataPrevista: true } });
}

/** Edita o retorno em aberto (o fechado é histórico: cria-se um novo) */
export async function editarRetorno(autor: Autor, clienteId: string, id: string, e: RetornoEntrada, hoje = hojeISO()): Promise<Falha | { ok: true; retorno: RetornoDaTela }> {
  const { empresaId } = autor;
  const atual = await doCliente(empresaId, clienteId, id);
  if (!atual) return falha(404, MSG_RETORNO_NAO_ENCONTRADO);
  if (!retornoEmAberto(atual.situacao)) return falha(409, MSG_RETORNO_FECHADO);
  const c = await conferir(empresaId, clienteId, e, hoje, dataISO(atual.dataPrevista));
  if (!c.ok) return c;
  const r = await prisma.$transaction(async (tx) => {
    // Trava a linha: quem confirmou, adiou ou desistiu no mesmo instante vale, e o fechado não muda
    const [linha] = await tx.$queryRaw<{ situacao: string }[]>`SELECT "situacao" FROM "retornos_programados" WHERE "id" = ${id} FOR UPDATE`;
    if (!linha || !retornoEmAberto(linha.situacao)) return null;
    await tx.retornoProgramadoEquipamento.deleteMany({ where: { retornoId: id } });
    return tx.retornoProgramado.update({
      where: { id },
      data: {
        unidadeId: c.unidadeId, tipoOsId: c.tipoOsId, dataPrevista: diaCivil(e.dataPrevista), observacao: e.observacao?.trim() || null,
        equipamentos: { create: c.equipamentoIds.map((equipamentoId) => ({ equipamentoId })) },
      },
      select: SELECAO,
    });
  });
  if (!r) return falha(409, MSG_RETORNO_FECHADO);
  return { ok: true, retorno: paraTela(r) };
}

/** Exclui o retorno (combinado por engano). Não mexe em OS nem em orçamento que tenha nascido dele */
export async function excluirRetorno(autor: Autor, clienteId: string, id: string): Promise<Falha | { ok: true }> {
  const atual = await doCliente(autor.empresaId, clienteId, id);
  if (!atual) return falha(404, MSG_RETORNO_NAO_ENCONTRADO);
  await prisma.retornoProgramado.delete({ where: { id } });
  return { ok: true };
}

/**
 * O cliente ganhou contrato ativo: os retornos em aberto dele ENCERRAM sozinhos (a manutenção segue o contrato).
 * Chamado onde o contrato nasce ATIVO ou passa a ATIVO. Nunca derruba quem chamou.
 */
export async function encerrarRetornosPorContrato(empresaId: string, contratoId: string, autorNome = "Sistema"): Promise<number> {
  try {
    const c = await prisma.contrato.findFirst({ where: { id: contratoId, empresaId, status: "ATIVO" }, select: { clienteId: true } });
    if (!c) return 0;
    const r = await prisma.retornoProgramado.updateMany({
      where: { empresaId, clienteId: c.clienteId, situacao: { in: [...SITUACOES_EM_ABERTO] } },
      data: { situacao: "ENCERRADO", motivo: MOTIVO_ENCERRADO_CONTRATO, fechadoPorNome: autorNome, fechadoEm: new Date() },
    });
    return r.count;
  } catch (e) {
    console.error("[retornos] encerrar por contrato", e);
    return 0;
  }
}
