/**
 * Os avisos do financeiro no celular: pagamento recebido e contas que vencem hoje. Como os outros eventos
 * (lib/push/eventos): só quem tem a permissão, uma vez por acontecimento, e nunca derruba a gravação.
 */
import { prisma } from "@/lib/prisma";
import { enquantoDerTempo } from "@/lib/rotinas/tempo";
import { chaveDiaBR } from "@/lib/fuso";
import { linksPainel } from "@/lib/financeiro/painel-links";
import { empresasComModulo } from "@/lib/modulos/servidor";
import { falhaNaRotina, soAtivas } from "@/lib/rotinas/servidor";
import { resumoDoDia } from "@/lib/notificacoes-email/avisos-financeiros-server";
import { enviarPush, quemSao, usuariosComAparelho, usuariosDaEmpresa } from "@/lib/push/servidor";
import { msgBoletoSemBaixa, msgContasDoDia, msgPagamentoRecebido, vePagar, veReceber } from "@/lib/push/tipos";

/** O recebimento antigo, registrado agora para acertar o histórico, não é novidade para ninguém */
const DIAS_DE_NOVIDADE = 7;

/**
 * Um recebimento gravado. Boleto pago no banco avisa todos que veem o Contas a receber; o registrado à mão avisa os
 * outros, nunca quem registrou. O aviso fica no sino de cada um, com ou sem aparelho ativado. Lê o recebimento de novo:
 * o estornado antes do envio não avisa.
 */
export async function notificarRecebimento(empresaId: string, recebimentoId: string, agora: Date = new Date()) {
  const r = await prisma.contaReceberRecebimento.findFirst({
    where: { id: recebimentoId, empresaId, estornadoEm: null },
    select: {
      id: true, valor: true, jurosMulta: true, desconto: true, data: true, origem: true, usuarioId: true,
      contaReceber: { select: { id: true, numero: true, status: true, cliente: { select: { nome: true, nomeFantasia: true } } } },
    },
  });
  if (!r || agora.getTime() - r.data.getTime() > DIAS_DE_NOVIDADE * 86_400_000) return null;
  const usuarios = (await usuariosDaEmpresa(empresaId)).filter((u) => u !== r.usuarioId);
  if (!usuarios.length) return null;
  const boleto = r.origem === "BOLETO";
  const pessoa = !boleto && r.usuarioId ? await prisma.usuario.findFirst({ where: { id: r.usuarioId, empresaId }, select: { nome: true } }) : null;
  const c = r.contaReceber;
  return enviarPush({
    empresaId, tipo: "PAGAMENTO_RECEBIDO", alcance: "escritorio", usuarios, chave: `recebimento:${r.id}`,
    mensagem: msgPagamentoRecebido({
      contaId: c.id, numero: c.numero, cliente: c.cliente?.nomeFantasia || c.cliente?.nome,
      valor: Number(r.valor) + Number(r.jurosMulta) - Number(r.desconto), boleto, pessoa: pessoa?.nome, parcial: c.status !== "RECEBIDO",
    }),
  });
}

/** O banco recebeu o boleto e a conta não baixou (encerrada ou já recebida à mão): uma vez por conta, para quem vê o Contas a receber */
export async function notificarBoletoSemBaixa(empresaId: string, contaId: string, valor: number) {
  const c = await prisma.contaReceber.findFirst({
    where: { id: contaId, empresaId, excluidaEm: null },
    select: { id: true, numero: true, status: true, cliente: { select: { nome: true, nomeFantasia: true } } },
  });
  const usuarios = c ? await usuariosDaEmpresa(empresaId) : [];
  if (!c || !usuarios.length) return null;
  return enviarPush({
    empresaId, tipo: "PAGAMENTO_RECEBIDO", alcance: "escritorio", usuarios, chave: `boleto-encerrada:${c.id}`,
    mensagem: msgBoletoSemBaixa({ contaId: c.id, numero: c.numero, status: c.status, cliente: c.cliente?.nomeFantasia || c.cliente?.nome, valor }),
  });
}

/** Avisa as contas que vencem hoje: um aviso por pessoa e por dia, com os mesmos números das listas que ele abre */
export async function avisarContasDoDia(empresaId: string, agora: Date = new Date()) {
  const quem = await quemSao(empresaId, await usuariosComAparelho(empresaId));
  const interessados = [...quem].filter(([, q]) => !q.restrito && (vePagar(q) || veReceber(q)));
  if (!interessados.length) return null;
  const [r, l] = [await resumoDoDia(empresaId, agora), linksPainel(agora)];
  const mensagens = new Map(interessados.flatMap(([id, q]) => {
    const m = msgContasDoDia({
      pagar: vePagar(q) ? r.pagar.hoje : null, receber: veReceber(q) ? r.receber.hoje : null,
      urls: { pagar: l.vencemHojePagar, receber: l.vencemHojeReceber },
    });
    return m ? [[id, m] as const] : [];
  }));
  if (!mensagens.size) return null;
  return enviarPush({
    empresaId, tipo: "CONTA_VENCE", alcance: "escritorio", usuarios: [...mensagens.keys()], chave: `contas-do-dia:${chaveDiaBR(agora)}`,
    mensagem: (_, id) => mensagens.get(id)!,
  });
}

/** A rotina da manhã (a mesma do Resumo financeiro por e-mail): as empresas ativas com algum aparelho ligado */
export async function avisarContasDoDiaDeTodas(agora: Date = new Date()) {
  const comAparelho = await prisma.usuario.findMany({ where: { ativo: true, pushSubscriptions: { some: {} } }, distinct: ["empresaId"], select: { empresaId: true } });
  const empresas = await empresasComModulo(await soAtivas(comAparelho.map((e) => e.empresaId)), "financeiro");
  let avisados = 0;
  for (const id of enquantoDerTempo(empresas)) {
    try { avisados += (await avisarContasDoDia(id, agora))?.enviados.length ?? 0; }
    catch (e) { console.error("[push] contas do dia", id, (e as Error)?.message); await falhaNaRotina(id, e); }
  }
  return { empresas: empresas.length, avisados };
}
