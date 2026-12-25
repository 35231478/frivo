/**
 * PORTAL, RODADA 3 (PR 3): o relatório mensal do contrato, lado do servidor. Lê o contrato (da empresa e, no portal, do
 * cliente da sessão), os planos do PMOC ligados a ele, as preventivas (lib/portal/conformidade-server), os chamados do
 * mês e o cumprimento dos prazos (lib/prazos/cumprimento-server), e devolve o PDF. Gerado na hora: não grava nada.
 */
import { empresaDoTimbre } from "@/lib/pdf/timbre-server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { locaisNaData } from "@/lib/equipamento/local-na-data-server";
import { registroCompletoRt } from "@/lib/rt/registro";
import { chaveDiaBR, inicioDiaBR } from "@/lib/fuso";
import { dataISO, hojeISO } from "@/lib/pmoc";
import { formatarCpfCnpj, formatarData, LABELS_STATUS_OS } from "@/lib/utils";
import { nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { semTravessao } from "@/lib/tecnico/linha-os";
import { carregarPreventivas, toleranciaDoMes } from "@/lib/portal/conformidade-server";
import { relatorioCumprimento } from "@/lib/prazos/cumprimento-server";
import { textoMedidos, textoPercentual } from "@/lib/prazos/cumprimento";
import { mesDoContratoValido, mesesDoContrato, montarRelatorioMensal, type ArtDoRelatorio, type DadosRelatorioMensal, type RelatorioMensal } from "@/lib/contratos/relatorio-mensal";
import { gerarPdfRelatorioMensalContrato } from "@/lib/contratos/relatorio-mensal-pdf";
import type { ArquivoGerado } from "@/lib/pdf/resposta";
import { itemQueCobre } from "@/lib/arts/art";
import { ondeArtDoCliente } from "@/lib/arts/art-server";

/** O contrato que o relatório pode abrir: da empresa e, quando dado, do cliente */
async function contratoDoRelatorio(empresaId: string, contratoId: string, clienteId?: string) {
  return prisma.contrato.findFirst({
    where: { id: contratoId, empresaId, ...(clienteId ? { clienteId } : {}) },
    select: { id: true, numero: true, clienteId: true, dataInicio: true, dataFim: true, cliente: { select: { nome: true, nomeFantasia: true, cpfCnpj: true } },
      unidades: { select: { unidade: { select: { id: true, nome: true, cnpj: true } } } } },
  });
}

const SELECT_ART = {
  numero: true, tipo: true, termino: true, registroRt: true, responsavelTecnico: { select: { nome: true, crea: true, registroUf: true, rnp: true } },
} satisfies Prisma.ArtSelect;

/**
 * A ART do cadastro único que cobre o contrato: a linha (item) aberta do contrato; sem ela, a ART de um plano ligado ao
 * contrato. Só ART não encerrada, da empresa e do cliente. Validade: a do item na múltipla (como o espelho do contrato).
 */
async function artDoRelatorio(c: { empresaId: string; clienteId: string }, contratoId: string, planoIds: string[]): Promise<ArtDoRelatorio | null> {
  const daArt = { empresaId: c.empresaId, ...ondeArtDoCliente(c.clienteId), encerradaEm: null } satisfies Prisma.ArtWhereInput;
  const item = await prisma.artItem.findFirst({
    where: { empresaId: c.empresaId, contratoId, encerradoEm: null, art: daArt },
    orderBy: { criadoEm: "desc" }, select: { termino: true, art: { select: SELECT_ART } },
  });
  const plano = item || !planoIds.length ? null : await prisma.pmoc.findFirst({
    where: { id: { in: planoIds }, empresaId: c.empresaId, art: daArt }, orderBy: { nome: "asc" },
    select: { clienteId: true, contratoId: true, unidadeId: true, art: { select: { ...SELECT_ART, clienteId: true, itens: { where: { encerradoEm: null }, select: { clienteId: true, contratoId: true, unidadeId: true, termino: true } } } } },
  });
  const a = item?.art ?? plano?.art;
  if (!a) return null;
  const cobre = item ?? (plano?.art ? itemQueCobre(plano.art, plano) : null);
  const termino = a.tipo === "MULTIPLA" ? (cobre?.termino ?? a.termino) : a.termino;
  return {
    numero: a.numero.trim(),
    rtNome: a.responsavelTecnico?.nome.trim() || null,
    rtRegistro: registroCompletoRt({ crea: a.registroRt ?? a.responsavelTecnico?.crea, registroUf: a.responsavelTecnico?.registroUf, rnp: a.responsavelTecnico?.rnp }),
    termino: dataISO(termino),
  };
}

const vigencia = (c: { dataInicio: Date; dataFim: Date | null }) => ({ inicio: dataISO(c.dataInicio)!, fim: dataISO(c.dataFim) });

/** Os meses que o portal oferece para o contrato (o mais novo primeiro) */
export const mesesDoRelatorioDoContrato = (c: { dataInicio: Date; dataFim: Date | null }, agora = new Date()) => mesesDoContrato(vigencia(c), hojeISO(agora));

/** `localId`: o relatório de um local só do contrato (a loja da rede); sem ele, o do contrato inteiro */
export interface RefDoRelatorio { empresaId: string; contratoId: string; clienteId?: string; localId?: string | null }
export type MotivoSemRelatorio = "CONTRATO" | "MES" | "LOCAL";

export async function dadosDoRelatorioMensal(
  ref: RefDoRelatorio, mes: unknown, agora = new Date(),
): Promise<{ ok: true; dados: DadosRelatorioMensal } | { ok: false; motivo: MotivoSemRelatorio }> {
  const contrato = await contratoDoRelatorio(ref.empresaId, ref.contratoId, ref.clienteId);
  if (!contrato) return { ok: false, motivo: "CONTRATO" };
  const hoje = hojeISO(agora);
  if (!mesDoContratoValido(mes, vigencia(contrato), hoje)) return { ok: false, motivo: "MES" };
  const locais = contrato.unidades.map((u) => u.unidade);
  const local = ref.localId ? locais.find((l) => l.id === ref.localId) : null;
  if (local === undefined) return { ok: false, motivo: "LOCAL" };
  const c = { empresaId: ref.empresaId, clienteId: contrato.clienteId };
  const [a, m] = mes.split("-").map(Number);
  const inicio = inicioDiaBR(a, m - 1, 1), fim = inicioDiaBR(a, m, 1);

  const [empresa, planos, tolerancia] = await Promise.all([
    prisma.empresa.findUnique({ where: { id: ref.empresaId }, select: { nome: true, nomeFantasia: true, cnpj: true } }),
    // O plano ligado ao contrato (a ficha do plano; decisão C.2 do Relatório de manutenções), publicado e ativo
    prisma.pmoc.findMany({ where: { empresaId: ref.empresaId, clienteId: contrato.clienteId, contratoId: contrato.id, ativo: true, status: "PUBLICADO",
      // o plano que cuida de algum equipamento do local (o de vários locais fica gravado num só), também o já retirado
      ...(local && { OR: [{ equipamentos: { some: { equipamento: { unidadeId: local.id } } } }, { execucoes: { some: { equipamento: { unidadeId: local.id } } } }] }) }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    toleranciaDoMes(ref.empresaId, fim, agora),
  ]);

  const [execucoes, ordens, cumprimento, art] = await Promise.all([
    planos.length ? carregarPreventivas({ pmocId: { in: planos.map((p) => p.id) }, ...(local && { equipamento: { unidadeId: local.id } }) }, c) : Promise.resolve([]),
    // Os chamados do contrato abertos ou concluídos no mês (a OS do cronograma é preventiva: fica na outra seção)
    prisma.ordemServico.findMany({
      where: {
        empresaId: ref.empresaId, clienteId: contrato.clienteId, contratoId: contrato.id, pmocExecucoes: { none: {} }, ...(local && { unidadeId: local.id }),
        OR: [{ criadoEm: { gte: inicio, lt: fim } }, { chamadoAbertoEm: { gte: inicio, lt: fim } }, { dataConclusao: { gte: inicio, lt: fim } }],
      },
      select: {
        numero: true, chamadoNumero: true, unidadeId: true, unidade: { select: { nome: true } }, status: true, descricao: true, criadoEm: true, chamadoAbertoEm: true, dataConclusao: true,
        atividades: { where: { status: { not: "CANCELADA" } }, orderBy: { criadoEm: "asc" }, take: 1, select: { tipoOs: { select: { nome: true } } } },
      },
      orderBy: [{ criadoEm: "asc" }],
    }),
    relatorioCumprimento(ref.empresaId, { gte: inicio, lt: fim, clienteId: contrato.clienteId, contratoId: contrato.id, semPmoc: true, ...(local && { extra: { unidadeId: local.id } }) }, agora),
    artDoRelatorio(c, contrato.id, planos.map((p) => p.id)),
  ]);

  const equipIds = [...new Set(execucoes.map((x) => x.equipamentoId))];
  const equipamentos = equipIds.length ? await prisma.equipamento.findMany({
    where: { id: { in: equipIds }, empresaId: ref.empresaId },
    select: { id: true, nome: true, tipo: true, marca: true, modelo: true, capacidade: true, patrimonio: true, tipoEquipamento: { select: { nome: true } }, unidade: { select: { id: true, nome: true } } },
  }) : [];
  const equip = new Map(equipamentos.map((e) => [e.id, e]));
  // O local em que o equipamento estava no dia da manutenção, e não o de hoje
  const onde = await locaisNaData(ref.empresaId, equipIds);
  const localDe = (x: { equipamentoId: string; feitaEm?: string | null }) => onde(x.equipamentoId, x.feitaEm ? new Date(`${x.feitaEm}T23:59:59-03:00`) : null, { clienteId: contrato.clienteId, unidade: null }).texto;

  return {
    ok: true,
    dados: {
      empresa: { nome: empresa?.nomeFantasia || empresa?.nome || "", documento: formatarCpfCnpj(empresa?.cnpj ?? "") },
      cliente: { nome: contrato.cliente.nomeFantasia || contrato.cliente.nome, documento: formatarCpfCnpj(contrato.cliente.cpfCnpj ?? "") },
      contrato: { numero: contrato.numero, ...vigencia(contrato) },
      // "05/12/2026 13:35", sem "às" (o formato do portal desde o PR 2)
      mes, hoje, geradoEm: formatarData(agora, "dd/MM/yyyy HH:mm"), toleranciaDias: tolerancia,
      planos: planos.map((p) => semTravessao(p.nome)),
      preventivas: execucoes.map((x) => {
        const e = equip.get(x.equipamentoId);
        const nome = e ? semTravessao(nomeDoEquipamento(e)) : "Equipamento retirado";
        // O resumo por local conta a manutenção no mesmo local que a linha mostra: o do dia em que foi feita
        const lugar = localDe(x) ?? "", localId = lugar === e?.unidade.nome ? e?.unidade.id : locais.find((l) => l.nome === lugar)?.id;
        return { ...x, equipamento: e?.patrimonio?.trim() ? `${nome}\nTAG ${e.patrimonio.trim()}` : nome, localId, local: lugar, servico: semTravessao(x.servico) };
      }),
      chamados: ordens.map((o) => ({
        numero: o.chamadoNumero ?? o.numero,
        abertura: chaveDiaBR(o.chamadoAbertoEm ?? o.criadoEm),
        servico: semTravessao(o.atividades[0]?.tipoOs?.nome ?? o.descricao.split("\n")[0].slice(0, 120)),
        situacao: LABELS_STATUS_OS[o.status] ?? o.status,
        conclusao: o.status === "CONCLUIDA" && o.dataConclusao ? chaveDiaBR(o.dataConclusao) : null,
        localId: o.unidadeId, local: o.unidade?.nome,
      })),
      prazos: cumprimento.linhas.length ? { percentual: textoPercentual(cumprimento.resumo.geral), medidos: textoMedidos(cumprimento.resumo.geral) } : null,
      art,
      local: local ? { nome: local.nome, documento: formatarCpfCnpj(local.cnpj ?? "") } : null,
      locais: locais.map(({ id, nome }) => ({ id, nome })),
    },
  };
}

export type ResultadoRelatorioMensal =
  | { ok: true; arquivo: ArquivoGerado; modelo: RelatorioMensal }
  | { ok: false; motivo: MotivoSemRelatorio };

/** A resposta da rota (portal e escritório) quando não há relatório */
export const ERRO_SEM_RELATORIO: Record<MotivoSemRelatorio, { status: number; erro: string }> = {
  CONTRATO: { status: 404, erro: "Contrato não encontrado. Atualize a página." },
  LOCAL: { status: 404, erro: "Local fora deste contrato. Atualize a página." },
  MES: { status: 400, erro: "Mês sem relatório neste contrato." },
};

/** O relatório do mês `mes` ("AAAA-MM") do contrato, em PDF */
export async function gerarRelatorioMensalContrato(ref: RefDoRelatorio, mes: unknown, agora = new Date()): Promise<ResultadoRelatorioMensal> {
  const r = await dadosDoRelatorioMensal(ref, mes, agora);
  if (!r.ok) return r;
  const modelo = montarRelatorioMensal(r.dados), empresa = await empresaDoTimbre(ref.empresaId);
  return { ok: true, arquivo: await gerarPdfRelatorioMensalContrato(modelo, empresa ?? { nome: modelo.empresa, cnpj: "" }), modelo };
}
