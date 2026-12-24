/**
 * LGPD: encerrar e reativar a conta da empresa (as regras estão em lib/encerramento/regras, o porquê em
 * docs/encerramento-conta.md). NADA é apagado aqui nem na rotina: `empresa.ativo = false` fecha tudo o que já conferia a
 * empresa ativa (login, app, portal, convites, WhatsApp, rotinas), e reativar é só voltar para `true`.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { confirmarIdentidade } from "@/lib/acesso/confirmar-identidade";
import {
  CANCELADO, dataBR, EM_ANDAMENTO, MSG_ASSINATURA_FALHOU, MSG_CONTA_DO_FRIVO, MSG_JA_ENCERRANDO, MSG_NADA_A_REATIVAR,
  nomeConfere, PRAZO_PADRAO_DIAS, ultimoDiaParaReativar, type PendenciasDoEncerramento,
} from "@/lib/encerramento/regras";
import { ondeVigente } from "@/lib/encerramento/acesso-server";
import { cancelarAssinatura } from "@/lib/assinatura/servidor";

type Falha = { ok: false; status: number; erro: string; campo?: string };
type Tx = Prisma.TransactionClient;

/* ───────── o prazo (painel do dono do Frivo) ───────── */

const ID_CONFIG = "frivo";
export async function prazoDoEncerramento(): Promise<number> {
  return (await prisma.plataformaConfig.findUnique({ where: { id: ID_CONFIG }, select: { prazoEncerramentoDias: true } }))?.prazoEncerramentoDias ?? PRAZO_PADRAO_DIAS;
}
/** Vale para os próximos pedidos: quem já pediu fica com o prazo do dia do pedido */
export async function salvarPrazo(dias: number, autorId: string) {
  const dados = { prazoEncerramentoDias: dias, atualizadoPorId: autorId };
  await prisma.plataformaConfig.upsert({ where: { id: ID_CONFIG }, create: { id: ID_CONFIG, ...dados }, update: dados });
}

/* ───────── a assinatura do Frivo ───────── */

/** Tem assinatura no Asaas que vai renovar? O teste grátis e a isenta não têm: nada a cancelar */
export async function assinaturaRenova(empresaId: string): Promise<boolean> {
  return (await prisma.assinaturaFrivo.count({ where: { empresaId, asaasAssinaturaId: { not: null }, situacao: { notIn: ["CANCELADA", "ISENTA"] } } })) > 0;
}

/**
 * A assinatura não renova: cancela no Asaas ANTES de fechar a conta. Se o Asaas não responder, a conta não encerra, para
 * nunca ficar uma conta fechada sendo cobrada.
 */
async function cancelarRenovacao(empresaId: string, autorNome: string): Promise<Falha | null> {
  if (!(await assinaturaRenova(empresaId))) return null;
  try {
    await cancelarAssinatura(empresaId, "FRIVO", autorNome);
    return null;
  } catch (e) {
    // Dois pedidos juntos: o outro já cancelou, e a trava da empresa decide qual dos dois encerra
    if (!(await assinaturaRenova(empresaId))) return null;
    console.error("[encerramento] assinatura", (e as Error)?.name);
    return { ok: false, status: 502, erro: MSG_ASSINATURA_FALHOU };
  }
}

/* ───────── o que ainda está em aberto ───────── */

const NOTA_ANDANDO = { in: ["ENVIANDO", "PROCESSANDO"] };

export async function pendenciasDoEncerramento(empresaId: string): Promise<PendenciasDoEncerramento> {
  const [boletos, nfse, nfe, assinatura, laudos, documentos, contatos] = await Promise.all([
    prisma.contaReceber.aggregate({ where: { empresaId, excluidaEm: null, boletoStatus: "EMITIDO" }, _count: { _all: true }, _sum: { valor: true } }),
    prisma.notaFiscal.count({ where: { empresaId, status: NOTA_ANDANDO } }),
    prisma.notaFiscalProduto.count({ where: { empresaId, status: NOTA_ANDANDO } }),
    assinaturaRenova(empresaId),
    prisma.laudoQualidadeAr.count({ where: { empresaId, ativo: true } }),
    prisma.projetoDocumento.count({ where: { empresaId, ativo: true, visivelCliente: true } }),
    prisma.contatoCliente.count({ where: { empresaId, ativo: true, senha: { not: null }, acessoBloqueadoEm: null, cliente: { ativo: true, portalAtivo: true } } }),
  ]);
  return {
    boletos: { quantidade: boletos._count._all, valor: Number(boletos._sum.valor ?? 0) },
    notas: nfse + nfe, assinatura, portal: { arquivos: laudos + documentos, contatos },
  };
}

/* ───────── encerrar e reativar ───────── */

export const encerramentoVigente = (empresaId: string, agora: Date = new Date()) =>
  prisma.empresaEncerramento.findFirst({ where: { empresaId, ...ondeVigente(agora) }, orderBy: { solicitadoEm: "desc" } });

export const ehContaDoFrivo = async (empresaId: string) => (await prisma.usuario.count({ where: { empresaId, role: "SUPER_ADMIN" } })) > 0;

/** O histórico da empresa (empresa_eventos): a 1ª linha é a ação, as outras são os detalhes */
const historico = (tx: Tx, o: { empresaId: string; usuarioId: string | null; linhas: string[] }) =>
  tx.empresaEvento.create({ data: { empresaId: o.empresaId, usuarioId: o.usuarioId, tipo: "TRILHA_ACESSO", detalhe: o.linhas.join("\n") } });

class Recusa extends Error { constructor(readonly falha: Falha) { super(falha.erro); } }
const recusar = (status: number, erro: string, campo?: string): never => { throw new Recusa({ ok: false, status, erro, campo }); };

/**
 * O administrador encerra a conta: digita o nome da empresa e confirma quem é (senha ou código). O nome vem primeiro, para
 * não gastar o código da verificação em duas etapas à toa. Quem chama já conferiu o papel no banco.
 */
export async function pedirEncerramento(o: { empresaId: string; usuario: { id: string; nome: string }; nomeEmpresa: unknown; confirmacao: unknown }, agora: Date = new Date()):
  Promise<{ ok: true; reativarAte: Date; prazoDias: number } | Falha> {
  const empresa = await prisma.empresa.findUnique({ where: { id: o.empresaId }, select: { nome: true, nomeFantasia: true, ativo: true } });
  if (!empresa) return { ok: false, status: 404, erro: "Empresa não encontrada. Atualize a página." };
  if (await ehContaDoFrivo(o.empresaId)) return { ok: false, status: 409, erro: MSG_CONTA_DO_FRIVO };
  if (!empresa.ativo) return { ok: false, status: 409, erro: MSG_JA_ENCERRANDO };
  if (!nomeConfere(o.nomeEmpresa, empresa.nomeFantasia || empresa.nome)) return { ok: false, status: 400, campo: "nomeEmpresa", erro: "O nome digitado não é o da empresa." };
  const quem = await confirmarIdentidade(o.usuario.id, o.confirmacao);
  if (!quem.ok) return quem;
  const tinhaAssinatura = await assinaturaRenova(o.empresaId);
  const falhou = await cancelarRenovacao(o.empresaId, o.usuario.nome);
  if (falhou) return falhou;

  const prazoDias = await prazoDoEncerramento();
  const reativarAte = ultimoDiaParaReativar(prazoDias, agora);
  try {
    await prisma.$transaction(async (tx) => {
      // Trava a empresa: de dois pedidos juntos, só um passa
      const { count } = await tx.empresa.updateMany({ where: { id: o.empresaId, ativo: true }, data: { ativo: false } });
      if (count !== 1) recusar(409, MSG_JA_ENCERRANDO);
      await tx.empresaEncerramento.create({
        data: { empresaId: o.empresaId, solicitadoEm: agora, solicitadoPorId: o.usuario.id, solicitadoPorNome: o.usuario.nome, prazoDias, reativarAte },
      });
      await historico(tx, { empresaId: o.empresaId, usuarioId: o.usuario.id, linhas: ["Encerrou a conta", `Prazo para reativar: ${prazoDias} dias, até ${dataBR(reativarAte)}`, ...(tinhaAssinatura ? ["Assinatura do Frivo: cancelada"] : [])] });
    });
  } catch (e) {
    if (e instanceof Recusa) return e.falha;
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { ok: false, status: 409, erro: MSG_JA_ENCERRANDO };
    throw e;
  }
  return { ok: true, reativarAte, prazoDias };
}

/** Marca o encerramento em andamento como cancelado. Devolve quantos eram (0 = não havia). */
export async function cancelarEmAndamento(tx: Tx, o: { empresaId: string; porId: string | null; porNome: string; agora?: Date; soNoPrazo?: boolean }): Promise<number> {
  const agora = o.agora ?? new Date();
  const { count } = await tx.empresaEncerramento.updateMany({
    where: { empresaId: o.empresaId, ...(o.soNoPrazo ? ondeVigente(agora) : { situacao: EM_ANDAMENTO }) },
    data: { situacao: CANCELADO, canceladoEm: agora, canceladoPorId: o.porId, canceladoPorNome: o.porNome },
  });
  if (count) await historico(tx, { empresaId: o.empresaId, usuarioId: o.porId, linhas: [o.porId ? "Reativou a conta" : "Conta reativada pelo Frivo"] });
  return count;
}

/** Um clique do administrador, dentro do prazo: a empresa volta como estava */
export async function reativarConta(o: { empresaId: string; usuario: { id: string; nome: string } }, agora: Date = new Date()): Promise<{ ok: true } | Falha> {
  try {
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.empresa.updateMany({ where: { id: o.empresaId, ativo: false }, data: { ativo: true } });
      if (count !== 1 || !(await cancelarEmAndamento(tx, { empresaId: o.empresaId, porId: o.usuario.id, porNome: o.usuario.nome, agora, soNoPrazo: true }))) recusar(409, MSG_NADA_A_REATIVAR);
    });
  } catch (e) {
    if (e instanceof Recusa) return e.falha;
    throw e;
  }
  return { ok: true };
}
