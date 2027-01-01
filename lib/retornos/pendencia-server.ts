/**
 * RETORNO PROGRAMADO, PR 3: a pendência "Confirmar manutenção" e as ações dela.
 *
 * - Entra em Pendências o retorno em aberto (Previsto ou Adiado) com a data prevista até hoje + os dias de aviso da
 *   empresa (Configurações, padrão 30). O que passou da data continua até alguém agir.
 * - Cliente com contrato ativo não entra (a manutenção segue o contrato), mesmo que o retorno ainda esteja aberto.
 * - Ações: Adiar (nova data; a primeira data fica guardada), Cliente desistiu (com o motivo; encerra ou avisa de novo no
 *   próximo ciclo) e Cliente confirmou (abre a nova OS ou o orçamento já preenchido; ao salvar, fica Confirmado).
 * Nada daqui entra em faturamento nem em indicador de OS.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { dataBR, dataISO, hojeISO } from "@/lib/pmoc";
import { valoresDasOs } from "@/lib/pedido-cliente/server";
import { nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { configDoRetorno } from "@/lib/retornos/config-servidor";
import {
  MSG_DATA_PASSADA, MSG_RETORNO_FECHADO, MSG_RETORNO_NAO_ENCONTRADO, SITUACOES_EM_ABERTO, dataDoRetorno, dataLimiteDoAviso,
  descricaoDoRetorno, diasAte, montarMensagemRetorno, retornoEmAberto, type SituacaoRetorno,
} from "@/lib/retornos/regras";

type Falha = { ok: false; status: number; erro: string; campo?: string };
const falha = (status: number, erro: string, campo?: string): Falha => ({ ok: false, status, erro, campo });
const diaCivil = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const abertos = { in: [...SITUACOES_EM_ABERTO] };

/** O filtro da pendência: em aberto, dentro dos dias de aviso, cliente sem contrato ativo */
function whereAConfirmar(empresaId: string, limite: string) {
  return {
    empresaId, situacao: abertos, dataPrevista: { lte: diaCivil(limite) },
    cliente: { contratos: { none: { status: "ATIVO" as const } } },
  };
}

export const SEM_RETORNOS_A_CONFIRMAR = { retornosAConfirmar: 0, retornoAConfirmarId: null as string | null };

/** O número da pendência (e o retorno, quando é um só) */
export async function contarRetornosAConfirmar(empresaId: string, agora = new Date()) {
  const { avisoDias } = await configDoRetorno(empresaId);
  const where = whereAConfirmar(empresaId, dataLimiteDoAviso(hojeISO(agora), avisoDias));
  const [n, primeiro] = await Promise.all([
    prisma.retornoProgramado.count({ where }),
    prisma.retornoProgramado.findFirst({ where, orderBy: [{ dataPrevista: "asc" }, { criadoEm: "asc" }], select: { id: true } }),
  ]);
  return { retornosAConfirmar: n, retornoAConfirmarId: n === 1 ? primeiro?.id ?? null : null };
}

/** Os da pendência que ainda não passaram da data: o "Vence nos próximos dias" do Início */
export async function retornosVencendo(empresaId: string, agora = new Date()) {
  const hoje = hojeISO(agora);
  const { avisoDias } = await configDoRetorno(empresaId);
  const where = whereAConfirmar(empresaId, dataLimiteDoAviso(hoje, avisoDias));
  return prisma.retornoProgramado.findMany({
    where: { ...where, dataPrevista: { ...where.dataPrevista, gte: diaCivil(hoje) } }, orderBy: { dataPrevista: "asc" },
    select: { id: true, dataPrevista: true, tipoOs: { select: { nome: true } }, cliente: { select: { nome: true, nomeFantasia: true } } },
  });
}

/** O retorno como a tela da pendência mostra */
export interface RetornoAConfirmar {
  id: string; situacao: SituacaoRetorno; dataPrevista: string; dataOriginal: string | null; dias: number;
  cliente: { id: string; nome: string };
  local: { id: string; nome: string; endereco: string | null } | null;
  equipamentos: string[]; servico: string | null; observacao: string | null;
  ultimaVisita: { osId: string; numero: string; data: string | null; valor: number | null } | null;
  valorEstimado: number | null;
  contato: { nome: string; whatsapp: string | null; email: string | null } | null;
  mensagem: string;
}

const enderecoDe = (u: { logradouro: string | null; numero: string | null; bairro: string | null; cidade: string | null; estado: string | null }) => {
  const rua = [u.logradouro, u.numero].filter(Boolean).join(", ");
  const cidade = [u.cidade, u.estado].filter(Boolean).join("/");
  return [rua, u.bairro, cidade].filter(Boolean).join(" · ") || null;
};

/** Os retornos da pendência, os mais urgentes primeiro, com o que a tela mostra e a mensagem pronta */
export async function retornosAConfirmar(empresaId: string, agora = new Date()): Promise<RetornoAConfirmar[]> {
  const hoje = hojeISO(agora);
  const [config, empresa] = await Promise.all([
    configDoRetorno(empresaId),
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, nomeFantasia: true } }),
  ]);
  const linhas = await prisma.retornoProgramado.findMany({
    where: whereAConfirmar(empresaId, dataLimiteDoAviso(hoje, config.avisoDias)),
    orderBy: [{ dataPrevista: "asc" }, { criadoEm: "asc" }],
    select: {
      id: true, situacao: true, dataPrevista: true, dataOriginal: true, valorEstimado: true, observacao: true, clienteId: true, unidadeId: true,
      cliente: {
        select: {
          id: true, nome: true, nomeFantasia: true, email: true, telefone: true, celular: true,
          contatosCliente: { where: { ativo: true }, orderBy: [{ principal: "desc" }, { nome: "asc" }], take: 1, select: { nome: true, whatsapp: true, telefone: true, email: true } },
        },
      },
      unidade: { select: { id: true, nome: true, logradouro: true, numero: true, bairro: true, cidade: true, estado: true } },
      tipoOs: { select: { nome: true } },
      equipamentos: { select: { equipamento: { select: { id: true, nome: true, marca: true, modelo: true, capacidade: true, tipo: true, tipoEquipamento: { select: { nome: true } } } } } },
    },
  });
  const ultimas = await ultimasVisitas(empresaId, linhas.map((l) => ({ clienteId: l.clienteId, unidadeId: l.unidadeId })));
  const nomeEmpresa = empresa?.nomeFantasia || empresa?.nome || null;
  return linhas.map((l) => {
    const dataPrevista = dataISO(l.dataPrevista)!;
    const c = l.cliente;
    const nomeCliente = c.nomeFantasia || c.nome;
    const pessoa = c.contatosCliente[0];
    const contato = pessoa
      ? { nome: pessoa.nome, whatsapp: pessoa.whatsapp || pessoa.telefone || null, email: pessoa.email || null }
      : (c.celular || c.telefone || c.email) ? { nome: nomeCliente, whatsapp: c.celular || c.telefone || null, email: c.email || null } : null;
    const ultima = ultimas.get(`${l.clienteId}|${l.unidadeId ?? ""}`) ?? null;
    return {
      id: l.id, situacao: l.situacao as SituacaoRetorno, dataPrevista, dataOriginal: dataISO(l.dataOriginal), dias: diasAte(hoje, dataPrevista),
      cliente: { id: c.id, nome: nomeCliente },
      local: l.unidade ? { id: l.unidade.id, nome: l.unidade.nome, endereco: enderecoDe(l.unidade) } : null,
      equipamentos: l.equipamentos.map((e) => nomeDoEquipamento(e.equipamento)).sort((a, b) => a.localeCompare(b, "pt-BR")),
      servico: l.tipoOs?.nome ?? null, observacao: l.observacao,
      ultimaVisita: ultima, valorEstimado: l.valorEstimado == null ? null : Number(l.valorEstimado),
      contato,
      mensagem: montarMensagemRetorno(config.mensagemEfetiva, {
        contato: pessoa?.nome?.split(" ")[0] ?? null, cliente: nomeCliente, local: l.unidade?.nome ?? null,
        servico: l.tipoOs?.nome ?? null, data: dataBR(dataPrevista), empresa: nomeEmpresa,
      }),
    };
  });
}

/** A última OS concluída de cada cliente (no mesmo local, quando há): data, número e valor */
async function ultimasVisitas(empresaId: string, chaves: { clienteId: string; unidadeId: string | null }[]) {
  const mapa = new Map<string, RetornoAConfirmar["ultimaVisita"]>();
  const unicas = [...new Map(chaves.map((k) => [`${k.clienteId}|${k.unidadeId ?? ""}`, k])).values()];
  const achadas = await Promise.all(unicas.map((k) => prisma.ordemServico.findFirst({
    where: { empresaId, clienteId: k.clienteId, status: "CONCLUIDA", ...(k.unidadeId ? { unidadeId: k.unidadeId } : {}) },
    orderBy: [{ dataConclusao: { sort: "desc", nulls: "last" } }, { criadoEm: "desc" }],
    select: { id: true, numero: true, dataConclusao: true },
  })));
  const valores = await valoresDasOs(achadas.filter(Boolean).map((o) => o!.id));
  unicas.forEach((k, i) => {
    const o = achadas[i];
    const v = o ? valores.get(o.id) ?? 0 : 0;
    mapa.set(`${k.clienteId}|${k.unidadeId ?? ""}`, o ? { osId: o.id, numero: o.numero, data: o.dataConclusao ? hojeISO(o.dataConclusao) : null, valor: v > 0 ? v : null } : null);
  });
  return mapa;
}

async function daEmpresa(empresaId: string, id: string) {
  return prisma.retornoProgramado.findFirst({
    where: { id, empresaId },
    select: { id: true, situacao: true, dataPrevista: true, dataOriginal: true, clienteId: true, unidadeId: true, tipoOsId: true, valorEstimado: true, observacao: true, equipamentos: { select: { equipamentoId: true } } },
  });
}

/** Adiar: a nova data; a primeira data prevista fica em dataOriginal (adiar de novo não a perde) */
export async function adiarRetorno(
  autor: { empresaId: string; nome: string }, id: string, e: { dataPrevista: string; observacao?: string | null }, hoje = hojeISO(),
): Promise<Falha | { ok: true; dataPrevista: string }> {
  const r = await daEmpresa(autor.empresaId, id);
  if (!r) return falha(404, MSG_RETORNO_NAO_ENCONTRADO);
  if (!retornoEmAberto(r.situacao)) return falha(409, MSG_RETORNO_FECHADO);
  if (e.dataPrevista < hoje) return falha(400, MSG_DATA_PASSADA, "dataPrevista");
  // Só o que continua em aberto: a OS criada (ou a desistência) no mesmo instante não volta a "Adiado"
  const mudou = await prisma.retornoProgramado.updateMany({
    where: { id, empresaId: autor.empresaId, situacao: abertos },
    data: {
      situacao: "ADIADO", dataPrevista: diaCivil(e.dataPrevista), dataOriginal: r.dataOriginal ?? r.dataPrevista,
      ...(e.observacao?.trim() ? { observacao: e.observacao.trim() } : {}),
    },
  });
  if (!mudou.count) return falha(409, MSG_RETORNO_FECHADO);
  return { ok: true, dataPrevista: e.dataPrevista };
}

/**
 * Cliente desistiu: fecha com o motivo. Com "avisar de novo", nasce um retorno novo (mesmo cliente, local, serviço e
 * equipamentos) N meses depois da data prevista (ou de hoje, se ela já passou).
 */
export async function desistirRetorno(
  autor: { empresaId: string; nome: string }, id: string, e: { motivo: string; avisarDeNovoEmMeses: 0 | 6 | 12 }, hoje = hojeISO(),
): Promise<Falha | { ok: true; novoId: string | null; novaData: string | null }> {
  const r = await daEmpresa(autor.empresaId, id);
  if (!r) return falha(404, MSG_RETORNO_NAO_ENCONTRADO);
  if (!retornoEmAberto(r.situacao)) return falha(409, MSG_RETORNO_FECHADO);
  const prevista = dataISO(r.dataPrevista)!;
  const novaData = e.avisarDeNovoEmMeses ? dataDoRetorno(prevista < hoje ? hoje : prevista, e.avisarDeNovoEmMeses) : null;
  const novoId = await prisma.$transaction(async (tx) => {
    // Dois cliques: só o primeiro fecha, e só ele cria o próximo ciclo
    const fechou = await tx.retornoProgramado.updateMany({
      where: { id, empresaId: autor.empresaId, situacao: abertos },
      data: { situacao: "DESISTIU", motivo: e.motivo.trim(), fechadoPorNome: autor.nome, fechadoEm: new Date() },
    });
    if (!fechou.count) return undefined;
    if (!novaData) return null;
    const novo = await tx.retornoProgramado.create({
      data: {
        empresaId: autor.empresaId, clienteId: r.clienteId, unidadeId: r.unidadeId, tipoOsId: r.tipoOsId, dataPrevista: diaCivil(novaData),
        valorEstimado: r.valorEstimado, observacao: `Novo ciclo: o cliente desistiu da manutenção de ${dataBR(prevista)}.`, criadoPorNome: autor.nome,
        equipamentos: { create: r.equipamentos.map((x) => ({ equipamentoId: x.equipamentoId })) },
      },
      select: { id: true },
    });
    return novo.id;
  });
  if (novoId === undefined) return falha(409, MSG_RETORNO_FECHADO);
  return { ok: true, novoId, novaData };
}

/** O que a Nova OS e o Novo orçamento trazem preenchido (só retorno em aberto) */
export interface PreenchimentoDoRetorno {
  id: string; clienteId: string; unidadeId: string | null; tipoOsId: string | null; equipamentoIds: string[];
  descricao: string; rotulo: string;
  /** O dia combinado ("AAAA-MM-DD"): a visita da Nova OS nasce nele */
  dataPrevista: string;
}

export async function preenchimentoDoRetorno(empresaId: string, id: string): Promise<Falha | { ok: true; dados: PreenchimentoDoRetorno }> {
  const r = await prisma.retornoProgramado.findFirst({
    where: { id, empresaId },
    select: {
      id: true, situacao: true, dataPrevista: true, clienteId: true, unidadeId: true, tipoOsId: true, tipoOs: { select: { nome: true } },
      cliente: { select: { nome: true, nomeFantasia: true } }, equipamentos: { select: { equipamentoId: true } },
    },
  });
  if (!r) return falha(404, MSG_RETORNO_NAO_ENCONTRADO);
  if (!retornoEmAberto(r.situacao)) return falha(409, MSG_RETORNO_FECHADO);
  const data = dataBR(dataISO(r.dataPrevista)!);
  return {
    ok: true,
    dados: {
      id: r.id, clienteId: r.clienteId, unidadeId: r.unidadeId, tipoOsId: r.tipoOsId, equipamentoIds: r.equipamentos.map((e) => e.equipamentoId),
      dataPrevista: dataISO(r.dataPrevista)!,
      descricao: descricaoDoRetorno(r.tipoOs?.nome ?? null, data),
      rotulo: `${r.tipoOs?.nome ?? "Manutenção"} de ${r.cliente.nomeFantasia || r.cliente.nome}, prevista para ${data}`,
    },
  };
}

/**
 * FX-18: duas pessoas confirmando o mesmo retorno abriam duas OS (ou dois orçamentos). A linha do retorno fica travada
 * na transação de quem cria; o segundo recebe o aviso e nada é criado. Outro cliente na tela: a OS não é do retorno.
 */
export class ErroRetornoFechado extends Error {
  constructor() { super(MSG_RETORNO_FECHADO); }
}
export async function travarRetornoAberto(tx: Prisma.TransactionClient, empresaId: string, retornoId: string, clienteId: string): Promise<void> {
  const [r] = await tx.$queryRaw<{ situacao: string }[]>`
    SELECT "situacao" FROM "retornos_programados" WHERE "id" = ${retornoId} AND "empresa_id" = ${empresaId} AND "cliente_id" = ${clienteId} FOR UPDATE`;
  if (r && !retornoEmAberto(r.situacao)) throw new ErroRetornoFechado();
}

/**
 * O cliente confirmou e a OS (ou o orçamento) foi salva: o retorno fica Confirmado e ligado a ela. Só retorno em aberto
 * do MESMO cliente. Com `db`, na transação de quem cria (travarRetornoAberto antes).
 */
export async function confirmarRetorno(
  empresaId: string, retornoId: string, alvo: { osId?: string; orcamentoId?: string; clienteId: string }, autorNome: string,
  db: Pick<typeof prisma, "retornoProgramado"> = prisma,
): Promise<boolean> {
  try {
    const r = await db.retornoProgramado.updateMany({
      where: { id: retornoId, empresaId, clienteId: alvo.clienteId, situacao: abertos },
      data: {
        situacao: "CONFIRMADO", fechadoPorNome: autorNome, fechadoEm: new Date(),
        // O vínculo é só com quem confirmou agora: a OS cancelada de antes não fecha mais este retorno
        osGeradaId: alvo.osId ?? null, orcamentoGeradoId: alvo.orcamentoId ?? null,
      },
    });
    return r.count > 0;
  } catch (e) {
    console.error("[retornos] confirmar", e);
    return false;
  }
}

/**
 * A OS (ou o orçamento) que confirmou o retorno foi cancelada: a manutenção não aconteceu, e o retorno volta a "Confirmar
 * manutenção" (Previsto, ou Adiado se já tinha sido adiado). O vínculo fica: reativada, ela confirma o retorno de novo.
 * Na transação de quem cancela.
 */
export async function reabrirRetornosDe(db: Pick<typeof prisma, "retornoProgramado">, empresaId: string, alvo: { osId: string } | { orcamentoId: string }): Promise<number> {
  const where = { empresaId, situacao: "CONFIRMADO", ...("osId" in alvo ? { osGeradaId: alvo.osId } : { orcamentoGeradoId: alvo.orcamentoId }) };
  const data = { fechadoPorNome: null, fechadoEm: null };
  const previstos = await db.retornoProgramado.updateMany({ where: { ...where, dataOriginal: null }, data: { ...data, situacao: "PREVISTO" } });
  const adiados = await db.retornoProgramado.updateMany({ where, data: { ...data, situacao: "ADIADO" } });
  return previstos.count + adiados.count;
}

/** A OS (ou o orçamento) cancelada voltou a valer: o retorno que ela tinha confirmado, ainda em aberto, fecha de novo */
export async function confirmarRetornosDe(
  db: Pick<typeof prisma, "retornoProgramado">, empresaId: string, alvo: { osId: string } | { orcamentoId: string }, autorNome: string,
): Promise<number> {
  const r = await db.retornoProgramado.updateMany({
    where: { empresaId, situacao: abertos, ...("osId" in alvo ? { osGeradaId: alvo.osId } : { orcamentoGeradoId: alvo.orcamentoId }) },
    data: { situacao: "CONFIRMADO", fechadoPorNome: autorNome, fechadoEm: new Date() },
  });
  return r.count;
}
