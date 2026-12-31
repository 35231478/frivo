/**
 * Frivo IA, "Abrir OS falando": o Confirmar do cartão da OS nova. O corpo é o da tela Nova OS e vai para a MESMA rota
 * (app/api/ordens), que confere empresa, permissão, cliente, local, contrato, equipamentos e competência. Os campos podem
 * ter sido editados no cartão: valem os que a pessoa confirmou, não os do selo.
 *
 * Os avisos: o do técnico é o de sempre ("Nova OS para você"), que a caixa do cartão pode tirar; o do cliente só sai com a
 * caixa marcada, pelo e-mail da visita, e pede a mesma permissão de remarcar com aviso (ordens.editar). Depois de a OS
 * existir, nada aqui derruba a confirmação: um aviso que falhou é dito no cartão e a OS não é criada de novo.
 */
import { z } from "zod";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import { avisarClienteRemarcacao } from "@/lib/despacho/aviso-cliente-server";
import { ACAO_HISTORICO_AVISO_VISITA, ACAO_HISTORICO_SEM_AVISO_VISITA, TEMPLATE_VISITA_AGENDADA } from "@/lib/despacho/regras";
import { MAX_EQUIPAMENTOS_OS, PRIORIDADES_OS, type EdicaoOs } from "@/lib/ia/abrir-os";
import { nomeCli, type ContextoIA } from "@/lib/ia/base";
import { quando } from "@/lib/ia/ferramentas-acoes";
import type { FeitoIA } from "@/lib/ia/proposta";
import { rotuloEquipamento } from "@/lib/os/vincular-equipamentos";
import { usuarioDeCadaTecnico } from "@/lib/push/servidor";
import { LABELS_PRIORIDADE } from "@/lib/utils";
import { rotuloVeiculo } from "@/lib/veiculo-sugestao";
import { POST as criarOs } from "@/app/api/ordens/route";

const id = z.string().min(1).max(100);
/** Os campos do cartão. O que cada um pode ser quem diz é a rota da tela; aqui, só o formato */
export const edicaoOsSchema: z.ZodType<EdicaoOs> = z.object({
  clienteId: id, unidadeId: id.nullable(), contratoId: id.nullable(), equipamentoIds: z.array(id).max(MAX_EQUIPAMENTOS_OS),
  descricao: z.string().trim().max(2000), prioridade: z.enum(PRIORIDADES_OS),
  execucao: z.object({
    tipoOsId: z.string().max(100), tecnicoIds: z.array(id).max(50), responsavelId: id.nullable(), equipeId: id.nullable(), equipeIds: z.array(id).max(20).optional(),
    veiculoId: id.nullable(), dataAgendada: z.string().max(40).nullable(),
  }).strict(),
  avisarTecnico: z.boolean(), avisarCliente: z.boolean(),
}).strict();

type Resultado = { ok: true; feito: FeitoIA; registro: string } | { ok: false; erro: string; status: number };
interface Ajuda { pedido: (caminho: string, metodo: string, dados: unknown) => NextRequest; erroDa: (r: Response) => Promise<string>; nota: string }

export async function executarAbrirOs(dados: Record<string, unknown>, edicao: EdicaoOs | undefined, ctx: ContextoIA, a: Ajuda): Promise<Resultado> {
  let corpo = dados;
  if (edicao) {
    if (edicao.avisarCliente && !pode(ctx.permissoes, "ordens", "editar", ctx.role)) return { ok: false, erro: "O seu perfil não envia aviso ao cliente. Desmarque a caixa para abrir a OS.", status: 400 };
    if (edicao.avisarCliente && !edicao.execucao.dataAgendada) return { ok: false, erro: "Informe a data da visita para avisar o cliente.", status: 400 };
    corpo = {
      clienteId: edicao.clienteId, ...(edicao.unidadeId && { unidadeId: edicao.unidadeId }), ...(edicao.contratoId && { contratoId: edicao.contratoId }),
      ...(edicao.equipamentoIds.length && { equipamentoIds: edicao.equipamentoIds }), descricao: edicao.descricao, prioridade: edicao.prioridade,
      execucao: { ...edicao.execucao, ...(!edicao.avisarTecnico && { avisarTecnicos: false }) },
    };
  }
  const r = await criarOs(a.pedido("/api/ordens", "POST", corpo));
  if (!r.ok) return { ok: false, erro: await a.erroDa(r), status: r.status };
  const os = await r.json() as { id: string; numero: string };
  const feito: FeitoIA = { texto: `${os.numero} aberta.`, href: `/ordens/${os.id}` };
  // Daqui em diante a OS existe: o que falhar não volta como erro (o Confirmar de novo abriria outra)
  try {
    await prisma.osHistorico.create({ data: { ordemServicoId: os.id, usuarioId: ctx.usuarioId, acao: "Frivo IA", detalhes: `OS aberta. ${a.nota}` } });
    if (edicao) feito.linhas = await oQueFicou(os.id, edicao, ctx);
  } catch (e) {
    console.error("[frivo-ia] a OS foi aberta, mas o resumo do cartão falhou:", e);
    if (edicao) feito.linhas = ["O resumo e os avisos não carregaram. Confira na OS."];
  }
  return { ok: true, feito, registro: os.id };
}

/** O que ficou gravado, relido do banco, e os avisos: as linhas do cartão depois do Confirmar */
async function oQueFicou(osId: string, edicao: EdicaoOs, ctx: ContextoIA): Promise<string[]> {
  const os = await prisma.ordemServico.findFirstOrThrow({
    where: { id: osId, empresaId: ctx.empresaId },
    select: {
      prioridade: true, cliente: { select: { nome: true, nomeFantasia: true } }, unidade: { select: { nome: true } }, contrato: { select: { numero: true } }, tipoOs: { select: { nome: true } },
      atividades: {
        take: 1, orderBy: { criadoEm: "asc" },
        select: {
          dataAgendada: true, tecnicoId: true, tecnico: { select: { id: true, nome: true } }, tecnicosEquipe: { select: { tecnico: { select: { id: true, nome: true } } }, orderBy: { tecnico: { nome: "asc" } } }, equipe: { select: { nome: true } },
          veiculo: { select: { placa: true, marca: true, modelo: true } },
          equipamentos: { select: { equipamento: { select: { id: true, nome: true, marca: true, modelo: true } } } },
        },
      },
    },
  });
  const v = os.atividades[0];
  const gente = [...(v?.tecnico ? [v.tecnico] : []), ...(v?.tecnicosEquipe ?? []).map((x) => x.tecnico).filter((x) => x.id !== v?.tecnicoId)];
  const equipamentos = v?.equipamentos.map((e) => rotuloEquipamento(e.equipamento)) ?? [];
  const linhas = [
    `Cliente: ${nomeCli(os.cliente)}`,
    `Local: ${os.unidade?.nome ?? "não informado"}`,
    ...(os.contrato ? [`Contrato: ${os.contrato.numero}`] : []),
    ...(equipamentos.length ? [`${equipamentos.length > 1 ? "Equipamentos" : "Equipamento"}: ${equipamentos.slice(0, 5).join("; ")}${equipamentos.length > 5 ? ` e mais ${equipamentos.length - 5}` : ""}`] : []),
    ...(os.tipoOs ? [`Tipo de OS: ${os.tipoOs.nome}`] : []),
    `Quem executa: ${v?.equipe ? `${rotuloEquipe(v.equipe.nome)}: ` : ""}${gente.map((x) => x.nome).join(", ")}`,
    ...(v?.veiculo ? [`Veículo: ${rotuloVeiculo(v.veiculo)}`] : []),
    `Quando: ${v?.dataAgendada ? quando(v.dataAgendada) : "sem data (agendar depois)"}`,
    `Prioridade: ${LABELS_PRIORIDADE[os.prioridade] ?? os.prioridade}`,
  ];
  linhas.push(`Aviso ao técnico: ${edicao.avisarTecnico ? await quemTemAcesso(gente, ctx) : "não enviado"}`);
  if (edicao.avisarCliente && v?.dataAgendada) {
    const aviso = await avisarClienteRemarcacao(ctx.empresaId, ctx.usuarioId, {
      osId, quando: v.dataAgendada, modelo: TEMPLATE_VISITA_AGENDADA, historico: [ACAO_HISTORICO_AVISO_VISITA, ACAO_HISTORICO_SEM_AVISO_VISITA],
    }).catch((e) => { console.error("[frivo-ia] aviso da visita ao cliente falhou:", e); return { ok: false as const, motivo: "falha no envio" }; });
    linhas.push(aviso.ok ? `Aviso ao cliente: e-mail para ${aviso.para}` : `Aviso ao cliente: não enviado (${aviso.motivo})`);
  } else linhas.push("Aviso ao cliente: não enviado");
  return linhas;
}

/** Técnico sem usuário no Frivo não recebe o aviso do app: o cartão diz quem é */
async function quemTemAcesso(gente: { id: string; nome: string }[], ctx: ContextoIA) {
  const usuarios = await usuarioDeCadaTecnico(ctx.empresaId, gente.map((x) => x.id)).catch(() => null);
  if (!usuarios) return "no app";
  const nomes = (l: typeof gente) => l.map((x) => x.nome).join(", ");
  const com = gente.filter((x) => usuarios.has(x.id)), sem = gente.filter((x) => !usuarios.has(x.id));
  return [com.length && `no app, para ${nomes(com)}`, sem.length && `sem acesso ao app: ${nomes(sem)}`].filter(Boolean).join("; ");
}
