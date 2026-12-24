/**
 * Frivo IA: os ALERTAS do painel do topo, no servidor (a regra e os textos em lib/ia/alertas).
 *
 * Cada alerta usa a consulta da tela que o botão abre (a mesma do painel de Pendências), então o número bate. Quem vê
 * cada um: a mesma regra do sino (lib/alertas/sino › escopoDoSino) e o módulo ligado; o técnico não recebe nenhum. O
 * botão que resolve só vem para quem pode resolver; quem só consulta recebe "Ver". Uma consulta que falha não derruba
 * as outras. Só lê: o que grava aqui é o dispensar da própria pessoa.
 */
import { prisma } from "@/lib/prisma";
import type { EscopoDoSino } from "@/lib/alertas/sino";
import { SP_CONTAS_VENCIDAS } from "@/lib/alertas/sino-server";
import { CONTAS_VENCIDAS } from "@/lib/alertas/pendencias";
import { whereListaReceber } from "@/lib/listas/filtros";
import { filtroListaPagar } from "@/lib/financeiro/lista-pagar-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { lerPeriodo } from "@/lib/periodo";
import { chaveDiaCivil } from "@/lib/fuso";
import { situacaoCertificadoDosBancos } from "@/lib/bancos/certificados-server";
import { diasParaVencer } from "@/lib/nfse/regras";
import { STATUS_AVISO_PROBLEMA } from "@/lib/nfse/webhook";
import { whereFalhaResolvida } from "@/lib/nfse/nota";
import { hrefMedicao } from "@/lib/nfse/central";
import { contarReceitasSemNfse } from "@/lib/financeiro/receitas-sem-nfse-server";
import { hrefReceitasSemNfse } from "@/lib/financeiro/receitas-sem-nfse";
import { telaDuplicadas } from "@/lib/financeiro/despesas-duplicadas-server";
import { URL_DESPESAS_DUPLICADAS } from "@/lib/financeiro/despesas-duplicadas";
import { URL_INADIMPLENTES } from "@/lib/financeiro/inadimplentes";
import { condContratoVencendo } from "@/lib/contratos/vigencia";
import { diasAvisoContratoDaEmpresa } from "@/lib/contratos/renovacao-server";
import { whereNotasSemDespesa } from "@/lib/notas-recebidas/servidor";
import { empresaTemModulo } from "@/lib/modulos/catalogo";
import { ehTecnico, podeCtx, type ContextoIA } from "@/lib/ia/base";
import { formatarData } from "@/lib/utils";
import {
  CHAVE_ALERTAS_IA, DIAS_DOCUMENTO_PARADO, IDS_ALERTA, acompanharQueda, certificadoAvisa, lerDispensados, montarAlertas,
  type AlertaIA, type BotaoAlerta, type DadoAlerta, type IdAlerta,
} from "@/lib/ia/alertas";

export interface QuemVeAlertas {
  ctx: ContextoIA;
  escopo: EscopoDoSino;
  /** Perfil somente leitura (Contador): vê os alertas, sem os botões que gravam */
  somenteLeitura?: boolean;
}

const dia = (d: Date | null | undefined) => (d ? chaveDiaCivil(d) : "");
type Achado = Omit<DadoAlerta, "id"> | null;

/** Um alerta por função; null = a pessoa não vê (permissão ou módulo) ou não há nada */
function consultas({ ctx, escopo: e, somenteLeitura = false }: QuemVeAlertas): Record<IdAlerta, () => Promise<Achado>> {
  const { empresaId } = ctx;
  const agora = ctx.agora ?? new Date();
  const pode = (modulo: string, acao: Parameters<typeof podeCtx>[2]) => podeCtx(ctx, modulo, acao);
  const grava = (modulo: string, acao: Parameters<typeof podeCtx>[2]) => !somenteLeitura && pode(modulo, acao);
  const temNfse = empresaTemModulo(ctx.desligados, "fiscal");
  const vencidas = lerPeriodo(SP_CONTAS_VENCIDAS, agora, { permitirTodos: true });

  return {
    async receberVencidas() {
      if (!e.contasReceberHoje || !pode("financeiro", "contasReceber")) return null;
      const where = whereListaReceber(empresaId, SP_CONTAS_VENCIDAS, vencidas, agora);
      const [soma, ultima] = await Promise.all([
        prisma.contaReceber.aggregate({ where, _count: { _all: true }, _sum: { valor: true, valorRecebido: true, valorPerda: true } }),
        prisma.contaReceber.findFirst({ where, orderBy: [{ dataVencimento: "desc" }, { id: "desc" }], select: { id: true, dataVencimento: true } }),
      ]);
      const quantidade = soma._count._all;
      const lista = `/financeiro/contas-receber?${CONTAS_VENCIDAS}`;
      const botoes: BotaoAlerta[] = grava("financeiro", "contasReceber")
        ? [{ rotulo: "Dar baixa", href: quantidade === 1 && ultima ? `${lista}&conta=${ultima.id}&painel=receber` : lista }, { rotulo: "Cobrar", href: URL_INADIMPLENTES }]
        : [{ rotulo: "Ver contas", href: lista }];
      const total = Number(soma._sum.valor ?? 0) - Number(soma._sum.valorRecebido ?? 0) - Number(soma._sum.valorPerda ?? 0);
      return { quantidade, total: Math.max(0, total), recente: ultima && `${dia(ultima.dataVencimento)}/${ultima.id}`, botoes };
    },

    async pagarVencidas() {
      if (!e.contasPagarHoje || !pode("financeiro", "visualizar")) return null;
      const { where } = await filtroListaPagar(empresaId, SP_CONTAS_VENCIDAS, agora, semFolhaPara(ctx));
      const [soma, ultima] = await Promise.all([
        prisma.contaPagar.aggregate({ where, _count: { _all: true }, _sum: { saldoRestante: true } }),
        prisma.contaPagar.findFirst({ where, orderBy: [{ dataVencimento: "desc" }, { id: "desc" }], select: { id: true, dataVencimento: true } }),
      ]);
      const quantidade = soma._count._all;
      const lista = `/financeiro/contas-pagar?${CONTAS_VENCIDAS}`;
      return {
        quantidade, total: Number(soma._sum.saldoRestante ?? 0), recente: ultima && `${dia(ultima.dataVencimento)}/${ultima.id}`,
        botoes: grava("financeiro", "fluxoCaixa")
          ? [{ rotulo: "Dar baixa", href: quantidade === 1 && ultima ? `${lista}&conta=${ultima.id}&painel=pagar` : lista }]
          : [{ rotulo: "Ver contas", href: lista }],
      };
    },

    async certificadoDigital() {
      if (!e.certificadoDigital || !pode("financeiro", "fiscal") || !temNfse) return null;
      const f = await prisma.empresaFiscal.findUnique({ where: { empresaId }, select: { certificadoId: true, certificadoValidoAte: true } });
      const dias = f?.certificadoId && f.certificadoValidoAte ? diasParaVencer(f.certificadoValidoAte, agora) : null;
      if (!certificadoAvisa(dias)) return null;
      return { quantidade: 1, dias, validade: formatarData(f!.certificadoValidoAte!), recente: `${dia(f!.certificadoValidoAte)}/${dias < 0 ? "vencido" : "vencendo"}`, botoes: [{ rotulo: "Atualizar certificado", href: "/financeiro/fiscal" }] };
    },

    async certificadoBanco() {
      if (!e.certificadoBanco || somenteLeitura || !pode("financeiro", "visualizar")) return null;
      const sit = await situacaoCertificadoDosBancos(empresaId, agora);
      const dias = sit?.dias ?? null;
      if (!sit || !certificadoAvisa(dias)) return null;
      return { quantidade: 1, dias, validade: formatarData(sit.validoAte), recente: dias < 0 ? "vencido" : "vencendo", botoes: [{ rotulo: "Atualizar certificado", href: "/configuracoes/integracoes/inter" }] };
    },

    async notasComFalha() {
      if (!e.fiscal || !pode("financeiro", "fiscal") || !temNfse) return null;
      const where = { empresaId, avisoVistoEm: null, status: { in: [...STATUS_AVISO_PROBLEMA] }, NOT: whereFalhaResolvida() };
      const [quantidade, ultima] = await Promise.all([
        prisma.notaFiscal.count({ where }),
        prisma.notaFiscal.findFirst({ where, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { id: true, medicaoId: true } }),
      ]);
      const medicaoId = quantidade === 1 && pode("financeiro", "medicoes") ? ultima?.medicaoId : null;
      return {
        quantidade, recente: ultima?.id ?? null,
        botoes: [{ rotulo: somenteLeitura ? "Ver notas" : "Corrigir nota", href: medicaoId ? hrefMedicao(medicaoId) : "/financeiro/notas-fiscais?situacao=falha&periodo=todos" }],
      };
    },

    async receitasSemNota() {
      if (!e.receitasSemNfse || !pode("financeiro", "medicoes") || !temNfse) return null;
      const r = await contarReceitasSemNfse(empresaId);
      return {
        quantidade: r.receitasSemNfse, total: r.receitasSemNfseTotal, recente: r.receitasSemNfse === 1 ? r.receitaSemNfseMedicaoId : null,
        botoes: [{ rotulo: somenteLeitura ? "Ver faturas" : "Emitir nota", href: hrefReceitasSemNfse(r.receitasSemNfse, r.receitaSemNfseMedicaoId) }],
      };
    },

    async documentosParados() {
      if (!e.contasPagarHoje || !pode("financeiro", "visualizar")) return null;
      const where = { empresaId, situacao: "PENDENTE", criadoEm: { lt: new Date(agora.getTime() - DIAS_DOCUMENTO_PARADO * 86_400_000) } };
      const [quantidade, ultimo] = await Promise.all([
        prisma.documentoImportado.count({ where }),
        prisma.documentoImportado.findFirst({ where, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { id: true } }),
      ]);
      return { quantidade, recente: ultimo?.id ?? null, botoes: [{ rotulo: grava("financeiro", "fluxoCaixa") ? "Revisar documentos" : "Ver documentos", href: "/financeiro/importacoes" }] };
    },

    async notasSemDespesa() {
      if (!e.contasPagarHoje || !pode("financeiro", "visualizar") || !temNfse) return null;
      const where = whereNotasSemDespesa(empresaId);
      const [porTipo, ultima] = await Promise.all([
        prisma.notaRecebida.groupBy({ by: ["tipo"], where, _count: { _all: true }, _sum: { valor: true } }),
        prisma.notaRecebida.findFirst({ where, orderBy: [{ recebidaEm: "desc" }, { id: "desc" }], select: { id: true } }),
      ]);
      const quantidade = porTipo.reduce((s, t) => s + t._count._all, 0);
      // A tela separa NFS-e e NF-e: abre na aba que tem mais nota esperando
      const aba = [...porTipo].sort((a, b) => b._count._all - a._count._all)[0]?.tipo;
      return {
        quantidade, total: porTipo.reduce((s, t) => s + Number(t._sum.valor ?? 0), 0), recente: ultima?.id ?? null,
        botoes: [{ rotulo: grava("financeiro", "fluxoCaixa") ? "Lançar despesas" : "Ver notas", href: `/financeiro/notas-recebidas?${aba === "NFE" ? "tipo=nfe&" : ""}situacao=A_INFORMAR&periodo=todos` }],
      };
    },

    async despesasDuplicadas() {
      if (!e.despesasDuplicadas || !pode("financeiro", "visualizar")) return null;
      const grupos = await telaDuplicadas(empresaId, semFolhaPara(ctx));
      const chaves = grupos.map((g) => g.contas.map((c) => c.id).sort().at(-1)!).sort();
      return { quantidade: grupos.length, recente: chaves.at(-1) ?? null, botoes: [{ rotulo: "Conferir despesas", href: URL_DESPESAS_DUPLICADAS }] };
    },

    async contratosVencendo() {
      if (!e.reajustes || !pode("contratos", "editar")) return null;
      const where = { empresaId, ...condContratoVencendo(await diasAvisoContratoDaEmpresa(empresaId), agora) };
      const [quantidade, ultimo] = await Promise.all([
        prisma.contrato.count({ where }),
        prisma.contrato.findFirst({ where, orderBy: [{ dataFim: "desc" }, { id: "desc" }], select: { id: true, dataFim: true } }),
      ]);
      return {
        quantidade, recente: ultimo && `${dia(ultimo.dataFim)}/${ultimo.id}`,
        botoes: [{ rotulo: somenteLeitura ? "Ver contratos" : "Renovar contrato", href: quantidade === 1 && ultimo ? `/contratos/${ultimo.id}` : "/contratos?status=VENCENDO" }],
      };
    },
  };
}

/** Os alertas da pessoa, com os dispensados no fim */
export async function alertasDaPessoa(quem: QuemVeAlertas): Promise<AlertaIA[]> {
  if (ehTecnico(quem.ctx)) return [];
  const cs = consultas(quem);
  const falhas = new Set<IdAlerta>();
  const [achados, guardado] = await Promise.all([
    Promise.all(IDS_ALERTA.map(async (id): Promise<DadoAlerta | null> => {
      try {
        const a = await cs[id]();
        return a && a.quantidade > 0 ? { id, ...a } : null;
      } catch (err) {
        console.error(`[frivo-ia] alerta ${id}:`, err instanceof Error ? err.message : err);
        falhas.add(id);
        return null;
      }
    })),
    dispensadosDe(quem.ctx.usuarioId),
  ]);
  const dados = achados.filter((d): d is DadoAlerta => !!d);
  const queda = acompanharQueda(guardado, dados, IDS_ALERTA.filter((id) => !falhas.has(id)));
  if (queda) await gravar(quem.ctx.usuarioId, queda).catch((err) => console.error("[frivo-ia] dispensados:", err instanceof Error ? err.message : err));
  return montarAlertas(dados, queda ?? guardado);
}

const chaveDe = (usuarioId: string) => ({ usuarioId_chave: { usuarioId, chave: CHAVE_ALERTAS_IA } });
async function dispensadosDe(usuarioId: string) {
  return lerDispensados((await prisma.preferenciaUsuario.findUnique({ where: chaveDe(usuarioId), select: { valor: true } }))?.valor);
}
const gravar = (usuarioId: string, valor: Partial<Record<IdAlerta, string>>) =>
  prisma.preferenciaUsuario.upsert({ where: chaveDe(usuarioId), create: { usuarioId, chave: CHAVE_ALERTAS_IA, valor }, update: { valor } });

/** Dispensa (com a assinatura que a tela mostrava) ou volta a mostrar (null). Só o estado da própria pessoa. */
export async function dispensarAlerta(usuarioId: string, id: IdAlerta, assinatura: string | null) {
  const guardado = await dispensadosDe(usuarioId);
  if (assinatura) guardado[id] = assinatura; else delete guardado[id];
  await gravar(usuarioId, guardado);
}
