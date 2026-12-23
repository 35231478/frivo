import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { contextoDaSessao } from "@/lib/ia/contexto-server";
import { lerProposta, type ConteudoProposta, type TipoAcao } from "@/lib/ia/acoes-token";
import { iaLigada, MODULO_IA, podeUsar, type ContextoIA } from "@/lib/ia/ferramentas";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { chaveDiaBR, horaBR } from "@/lib/fuso";
import { formatarMoeda } from "@/lib/utils";
import type { FeitoIA } from "@/lib/ia/proposta";
import { POST as criarOs } from "@/app/api/ordens/route";
import { PUT as salvarAtividade } from "@/app/api/ordens/[id]/atividades/[atividadeId]/route";
import { POST as criarContaReceber } from "@/app/api/contas-receber/route";
import { POST as renovarContratoRota } from "@/app/api/contratos/[id]/renovacao/route";
import { POST as lembreteRota } from "@/app/api/financeiro/inadimplentes/lembrete/route";
import { POST as faturarMesRota } from "@/app/api/faturar-mes/route";
import { executarCronograma } from "@/lib/pmoc-cronograma-server";
import { executarContas } from "@/app/api/ia/acoes/executar-contas";
import { executarOs } from "@/app/api/ia/acoes/executar-os";
import { executarComercial } from "@/app/api/ia/acoes/executar-comercial";
import { REQUISITOS_ACAO } from "@/lib/ia/requisitos-acao";
import { AUTONOMIA_DA_ACAO, MSG_NIVEL_SEM_PREPARO } from "@/lib/ia/autonomia";
import { autonomiaDaEmpresa } from "@/lib/ia/autonomia-server";
import { abrirValido } from "@/lib/ia/proposta";

/**
 * Frivo IA, Fase 5: o CONFIRMAR do cartão do chat (nível 2). É o único ponto em que o chat grava, e só depois do
 * clique da pessoa:
 * 1. Empresa, pessoa e permissões vêm da sessão; o corpo traz só o selo da proposta (lib/ia/acoes-token).
 * 2. O selo tem de ser desta empresa e desta pessoa, dentro do prazo. O módulo Frivo IA e a permissão da ferramenta
 *    que preparou são conferidos de novo (módulo desligado ou permissão tirada depois da proposta: nada grava).
 * 3. Cada proposta grava uma vez só: a reserva em ia_uso, pela referência do selo, segura o clique duplo.
 * 4. A gravação passa pela MESMA rota da tela (Nova OS, agenda da atividade, Nova conta a receber), com as regras
 *    e o histórico dela; o que der errado lá volta como erro no cartão, que continua com o Confirmar.
 * 5. O registro do que foi feito fica em ia_uso (origem "chat_acao") e, na OS, uma linha no histórico.
 * Fase 6: os tipos de Sua semana (gerar as OS do PMOC, renovar contrato, lembrete de cobrança, faturar o mês) passam
 * pelo mesmo Confirmar; a permissão é a de lib/ia/requisitos-acao e o nível de autonomia da empresa tem de ser 2 ou 3.
 */

export const maxDuration = 30;

/** O comprovante é a foto (data URL) que a pessoa anexou no cartão da despesa da OS; a rota da despesa confere os bytes */
const corpoSchema = z.object({ token: z.string().min(10).max(8000), comprovante: z.string().startsWith("data:image/").max(6_000_000).optional() }).strict();

const ROTULO: Record<TipoAcao, string> = {
  criar_os: "Nova OS", agendar_visita: "Agendar visita", criar_cobranca: "Nova cobrança",
  gerar_os_pmoc: "Gerar as OS do PMOC", renovar_contrato: "Renovar contrato", lembrete_cobranca: "Lembrete de cobrança", faturar_mes: "Gerar as faturas do mês",
  despesa_os: "Despesa da OS", novo_orcamento: "Novo orçamento", aprovar_orcamento: "Cliente aprovou", os_do_orcamento: "OS do orçamento", faturar_os: "Faturar OS",
  novo_cliente: "Novo cliente", novo_local: "Novo local", novo_equipamento: "Novo equipamento",
  criar_despesa: "Nova despesa", baixar_pagar: "Informar pagamento", baixar_receber: "Informar recebimento", estornar_pagar: "Estornar pagamento", estornar_receber: "Estornar recebimento",
  vencimento_pagar: "Editar vencimento (a pagar)", vencimento_receber: "Editar vencimento (a receber)",
  trocar_tecnico: "Trocar técnico da visita", nova_visita: "Nova visita", cancelar_visita: "Cancelar visita", ajustar_os: "Editar prioridade ou prazo", comentar_os: "Novo comentário na OS",
};
const NOTA_HISTORICO = "Pelo chat do Frivo IA, com confirmação na tela.";
const OBSERVACAO = `Lançada ${NOTA_HISTORICO.charAt(0).toLowerCase()}${NOTA_HISTORICO.slice(1)}`;

const pedido = (base: string, caminho: string, metodo: string, dados: unknown) =>
  new NextRequest(new URL(caminho, base), { method: metodo, body: JSON.stringify(dados), headers: { "content-type": "application/json" } });

/** A frase do erro da rota da tela (a geral ou a do primeiro campo) */
async function erroDa(r: Response) {
  const j = await r.json().catch(() => null) as { erro?: unknown; campos?: Record<string, unknown> } | null;
  const campo = j?.campos ? Object.values(j.campos).find((x) => typeof x === "string") : undefined;
  const geral = typeof j?.erro === "string" ? j.erro : undefined;
  return (geral && !geral.startsWith("Dados inválidos") ? geral : (campo as string | undefined) ?? geral) ?? "Não foi possível salvar. Tente de novo.";
}

type Execucao = { ok: true; feito: FeitoIA; registro: string } | { ok: false; erro: string; status: number };

/** Fase 6 (Sua semana): os quatro tipos preparados pela consulta, cada um pelo mesmo caminho da tela */
async function executarSemana(c: ConteudoProposta, ctx: ContextoIA, base: string): Promise<Execucao | null> {
  const d = c.dados as Record<string, any>;
  if (c.tipo === "gerar_os_pmoc") {
    // O mesmo "criar" que roda ao salvar o cronograma: só cria o que falta, nunca muda data nem cancela
    const ids = (Array.isArray(d.pmocIds) ? d.pmocIds : []).filter((x: unknown): x is string => typeof x === "string").slice(0, 50);
    const ator = { empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, podeCancelarOs: false };
    let criadas = 0;
    const planos: string[] = [];
    for (const id of ids) {
      const r = await executarCronograma(id, ator, "criar");
      if (!r) continue;
      criadas += r.criadas.length;
      if (r.criadas.length || r.incluidos) planos.push(id);
    }
    if (!planos.length) return { ok: false, erro: "Nada a gerar agora: o cronograma já está em dia.", status: 409 };
    const texto = criadas === 1 ? "1 OS do PMOC gerada." : `${criadas} OS do PMOC geradas.`;
    return { ok: true, feito: { texto, href: planos.length === 1 ? `/pmoc/${planos[0]}` : "/pmoc" }, registro: planos.join(",") };
  }
  if (c.tipo === "renovar_contrato") {
    const id = String(d.contratoId);
    const r = await renovarContratoRota(pedido(base, `/api/contratos/${id}/renovacao`, "POST", { fimNovo: d.fimNovo, fimEsperado: d.fimEsperado, reajuste: null }), {
      params: Promise.resolve({ id }),
    });
    if (!r.ok) return { ok: false, erro: await erroDa(r), status: r.status };
    const fim = String(d.fimNovo).split("-").reverse().join("/");
    return { ok: true, feito: { texto: `Contrato${d.numero ? ` ${d.numero}` : ""} renovado até ${fim}.`, href: `/contratos/${id}` }, registro: id };
  }
  if (c.tipo === "lembrete_cobranca") {
    const r = await lembreteRota(pedido(base, "/api/financeiro/inadimplentes/lembrete", "POST", { clienteId: d.clienteId, contas: d.contas, canal: d.canal }));
    if (!r.ok) return { ok: false, erro: await erroDa(r), status: r.status };
    const url = abrirValido(d.url) ? d.url as string : null;
    return {
      ok: true,
      feito: {
        texto: "Lembrete registrado nas contas. A mensagem sai quando for enviada.",
        href: `/financeiro/relatorios/inadimplentes`,
        ...(url && { abrir: { rotulo: d.canal === "whatsapp" ? "Abrir o WhatsApp" : "Abrir o e-mail", url } }),
      },
      registro: String(d.clienteId),
    };
  }
  if (c.tipo === "faturar_mes") {
    const r = await faturarMesRota(pedido(base, "/api/faturar-mes", "POST", { competencia: d.competencia, clientes: d.clientes }));
    if (!r.ok) return { ok: false, erro: await erroDa(r), status: r.status };
    const resumo = await r.json() as { faturas?: unknown[]; fora?: unknown[]; total?: number };
    const n = resumo.faturas?.length ?? 0;
    const fora = resumo.fora?.length ?? 0;
    const texto = `${n === 1 ? "1 fatura gerada" : `${n} faturas geradas`}${typeof resumo.total === "number" ? `, ${formatarMoeda(resumo.total)}` : ""}.${fora ? ` ${fora} ${fora === 1 ? "item ficou" : "itens ficaram"} de fora.` : ""}`;
    return { ok: true, feito: { texto, href: "/financeiro/faturas" }, registro: String(d.competencia) };
  }
  return null;
}

async function executar(c: ConteudoProposta, ctx: ContextoIA, base: string, comprovante?: string): Promise<Execucao> {
  const semana = await executarSemana(c, ctx, base);
  if (semana) return semana;
  const contas = await executarContas(c, ctx, { pedido: (caminho, dados) => pedido(base, caminho, "POST", dados), erroDa, nota: OBSERVACAO });
  if (contas) return contas;
  const os = await executarOs(c, ctx, { pedido: (caminho, metodo, dados) => pedido(base, caminho, metodo, dados), erroDa, nota: NOTA_HISTORICO });
  if (os) return os;
  const comercial = await executarComercial(c, ctx, { pedido: (caminho, metodo, dados) => pedido(base, caminho, metodo, dados), erroDa, nota: NOTA_HISTORICO, comprovante });
  if (comercial) return comercial;
  const d = c.dados as Record<string, any>;
  if (c.tipo === "criar_os") {
    const r = await criarOs(pedido(base, "/api/ordens", "POST", d));
    if (!r.ok) return { ok: false, erro: await erroDa(r), status: r.status };
    const os = await r.json() as { id: string; numero: string };
    await prisma.osHistorico.create({ data: { ordemServicoId: os.id, usuarioId: ctx.usuarioId, acao: "Frivo IA", detalhes: `OS aberta. ${NOTA_HISTORICO}` } });
    return { ok: true, feito: { texto: `${os.numero} aberta.`, href: `/ordens/${os.id}` }, registro: os.id };
  }
  if (c.tipo === "agendar_visita") {
    const os = await prisma.ordemServico.findFirst({ where: { id: String(d.ordemServicoId), empresaId: ctx.empresaId }, select: { id: true, numero: true } });
    if (!os) return { ok: false, erro: "OS não encontrada. Atualize a página.", status: 404 };
    const corpo = { dataAgendada: d.dataAgendada, ...(d.tecnicoId && { tecnicoId: d.tecnicoId }) };
    const r = await salvarAtividade(pedido(base, `/api/ordens/${os.id}/atividades/${d.atividadeId}`, "PUT", corpo), {
      params: Promise.resolve({ id: os.id, atividadeId: String(d.atividadeId) }),
    });
    if (!r.ok) return { ok: false, erro: await erroDa(r), status: r.status };
    const quando = new Date(String(d.dataAgendada));
    const [, m, x] = chaveDiaBR(quando).split("-");
    const texto = `Visita da ${os.numero} agendada para ${x}/${m} às ${horaBR(quando)}.`;
    await prisma.osHistorico.create({ data: { ordemServicoId: os.id, usuarioId: ctx.usuarioId, acao: "Frivo IA", detalhes: `${texto} ${NOTA_HISTORICO}` } });
    return { ok: true, feito: { texto, href: `/ordens/${os.id}` }, registro: String(d.atividadeId) };
  }
  const r = await criarContaReceber(pedido(base, "/api/contas-receber", "POST", { ...d, observacao: OBSERVACAO }));
  if (!r.ok) return { ok: false, erro: await erroDa(r), status: r.status };
  const conta = await r.json() as { id: string; numero?: string | null; parcelas?: unknown[] };
  const venc = String(d.dataVencimento).split("-").reverse().join("/");
  const vezes = Array.isArray(d.parcelas) ? d.parcelas.length : 0;
  return {
    ok: true,
    feito: {
      texto: `Cobrança${conta.numero ? ` ${conta.numero}` : ""} de ${formatarMoeda(Number(d.valor))} lançada${vezes ? ` em ${vezes} parcelas, a primeira em ${venc}` : `, vencimento ${venc}`}.`,
      href: conta.numero ? `/financeiro/contas-receber?q=${encodeURIComponent(conta.numero)}&periodo=todos` : "/financeiro/contas-receber",
    },
    registro: conta.id,
  };
}

export async function POST(req: NextRequest) {
  const ctx = await contextoDaSessao();
  if (!ctx) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!iaLigada(ctx)) return NextResponse.json({ erro: MSG_MODULO_DESLIGADO(MODULO_IA), modulo: MODULO_IA }, { status: 403 });

  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Proposta inválida. Atualize a página e tente de novo." }, { status: 400 });
  const lida = lerProposta(corpo.data.token);
  if (!lida.ok) return NextResponse.json({ erro: lida.erro, ...(lida.vencida && { vencida: true }) }, { status: lida.vencida ? 410 : 400 });
  const c = lida.conteudo;
  // De outra empresa ou de outra pessoa: o mesmo "não vale" de um selo torto (não diz de quem é)
  if (c.empresaId !== ctx.empresaId || c.usuarioId !== ctx.usuarioId) return NextResponse.json({ erro: "Esta proposta não vale mais. Peça de novo no chat." }, { status: 400 });
  if (!podeUsar(REQUISITOS_ACAO[c.tipo], ctx)) return NextResponse.json({ erro: "O seu perfil não permite esta ação." }, { status: 403 });
  // Fase 6: o nível de autonomia da empresa para este tipo (abaixo de 2, nada se confirma por aqui)
  const { niveis } = await autonomiaDaEmpresa(ctx.empresaId);
  if (niveis[AUTONOMIA_DA_ACAO[c.tipo]] < 2) return NextResponse.json({ erro: MSG_NIVEL_SEM_PREPARO }, { status: 403 });

  // Grava uma vez só: a reserva com a referência do selo; entre duas ao mesmo tempo, vale a primeira
  const ref = `ref:${c.ref}`;
  const acao = `acao:${c.tipo}`;
  let reservaId: string;
  try {
    const reserva = await prisma.iaUso.create({
      data: {
        empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, modelo: "confirmacao", pergunta: `Confirmar: ${ROTULO[c.tipo]}`,
        ferramentas: [acao, ref], sucesso: false, erro: "em andamento", origem: "chat_acao",
      },
      select: { id: true },
    });
    reservaId = reserva.id;
    const primeira = await prisma.iaUso.findFirst({
      where: { empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, ferramentas: { has: ref } },
      orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: { id: true },
    });
    if (primeira?.id !== reservaId) {
      await prisma.iaUso.update({ where: { id: reservaId }, data: { ferramentas: [acao, "repetida"], erro: "Confirmação repetida" } });
      return NextResponse.json({ erro: "Esta proposta já foi confirmada." }, { status: 409 });
    }
  } catch (e) {
    console.error("[frivo-ia] reserva da ação falhou:", e);
    return NextResponse.json({ erro: "Não foi possível registrar a confirmação agora. Tente de novo." }, { status: 503 });
  }

  const inicio = Date.now();
  let r: Execucao;
  try {
    r = await executar(c, ctx, req.url, corpo.data.comprovante);
  } catch (e) {
    console.error(`[frivo-ia] ação ${c.tipo} falhou:`, e);
    r = { ok: false, erro: "Não foi possível gravar agora. Tente de novo.", status: 500 };
  }
  // O registro do que foi feito. Se falhou, a referência sai da reserva e o Confirmar pode tentar de novo.
  await prisma.iaUso.update({
    where: { id: reservaId },
    data: r.ok
      ? { pergunta: `Feito pelo chat: ${r.feito.texto}`.slice(0, 300), ferramentas: [acao, ref, `registro:${r.registro}`], sucesso: true, erro: null, duracaoMs: Date.now() - inicio }
      : { ferramentas: [acao], erro: r.erro.slice(0, 300), duracaoMs: Date.now() - inicio },
  }).catch((e) => console.error("[frivo-ia] registro da ação falhou:", e));
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status >= 400 && r.status < 600 ? r.status : 400 });
  return NextResponse.json({ feito: r.feito });
}
