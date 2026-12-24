/** O lado do banco de "Configurar cobrança": a prévia e a gravação, contrato a contrato, só os da empresa e só os suspensos. */
import { prisma } from "@/lib/prisma";
import { validarRefEmpresa } from "@/lib/ref-empresa";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { itensDaCobranca } from "@/lib/contratos/itens";
import { gravarItensDoContrato, itensDoContrato } from "@/lib/contratos/itens-server";
import { faturamentoParaGravar } from "@/lib/contratos/faturamento-server";
import { faltaPermissaoAutomacao } from "@/lib/contratos/automacao";
import { SERVICO_VENDIDO } from "@/lib/servicos/tipo";
import { planoDaCobranca, type CobrancaLote, type LinhaCobranca, type NomesDaCobranca } from "@/lib/contratos/cobranca-lote";
import type { Prisma } from "@prisma/client";

type Db = Prisma.TransactionClient | typeof prisma;
type Usuario = { id: string; empresaId: string; permissoes?: unknown; role?: string | null };

/** Os serviços vendidos e as contas ativas da empresa, para os campos da janela */
export async function opcoesDaCobranca(empresaId: string) {
  const [servicos, contas] = await Promise.all([
    prisma.servico.findMany({ where: { empresaId, ativo: true, ...SERVICO_VENDIDO }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    prisma.contaBancaria.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
  ]);
  return { servicos, contas };
}

async function planoDoContrato(db: Db, empresaId: string, id: string, e: CobrancaLote, nomes: NomesDaCobranca) {
  const c = await db.contrato.findFirst({ where: { id, empresaId }, include: { cliente: { select: { nome: true, nomeFantasia: true } } } });
  if (!c) return null;
  const itens = itensDaCobranca({ ...c, itens: await itensDoContrato(db, id) });
  const plano = planoDaCobranca({ ...c, valorMensal: c.valorMensal == null ? null : Number(c.valorMensal), servicos: itens.map((i) => i.servicoId) }, e, nomes);
  return { c, itens, plano };
}

/** Configura (ou só simula) a cobrança dos contratos escolhidos, na ordem pedida. Cada um grava inteiro ou não grava. */
export async function configurarCobrancas(u: Usuario, ids: readonly string[], e: CobrancaLote, simular: boolean): Promise<LinhaCobranca[]> {
  const { empresaId } = u;
  await Promise.all([
    e.servicoId ? validarRefEmpresa("servico", e.servicoId, empresaId, "Serviço", { novoAtivo: true }) : null,
    faturamentoParaGravar(empresaId, { contaBancariaId: e.contaBancariaId || undefined }),
  ]);
  const [servico, conta] = await Promise.all([
    e.servicoId ? prisma.servico.findFirst({ where: { id: e.servicoId, empresaId }, select: { nome: true } }) : null,
    e.contaBancariaId ? prisma.contaBancaria.findFirst({ where: { id: e.contaBancariaId, empresaId }, select: { nome: true } }) : null,
  ]);
  const nomes = { servico: servico?.nome, conta: conta?.nome };
  const linhas: LinhaCobranca[] = [];
  for (const id of new Set(ids)) {
    const uma = async (db: Db) => {
      const r = await planoDoContrato(db, empresaId, id, e, nomes);
      if (!r) return { id, numero: "Contrato", cliente: "", mudancas: [], avisos: [], motivo: "Contrato não encontrado. Atualize a página." };
      const { c, itens, plano } = r;
      const linha: LinhaCobranca = { id, numero: c.numero, cliente: nomeExibido(c.cliente), mudancas: plano.mudancas, avisos: plano.avisos, motivo: plano.motivo };
      if (!linha.motivo) linha.motivo = faltaPermissaoAutomacao(plano.dados, c, u);
      if (linha.motivo || simular) return linha;
      await db.contrato.update({ where: { id }, data: { ...(plano.dados as Prisma.ContratoUncheckedUpdateInput), ...(plano.servico ? { servicoId: c.servicoId ?? e.servicoId } : {}) } });
      if (plano.servico) await gravarItensDoContrato(db, id, itens.map((i) => ({ ...i, servicoId: i.servicoId ?? e.servicoId! })));
      await db.contratoHistoricoStatus.create({
        data: { empresaId, contratoId: id, statusAnterior: c.status, statusNovo: c.status, motivo: `Cobrança configurada em lote: ${plano.mudancas.join("; ")}.`.slice(0, 500), usuarioId: u.id },
      });
      return linha;
    };
    try {
      linhas.push(simular ? await uma(prisma) : await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM contratos WHERE id = ${id} FOR UPDATE`;
        return uma(tx);
      }));
    } catch (err) {
      console.error("[contratos] configurar cobrança", id, err);
      linhas.push({ id, numero: "Contrato", cliente: "", mudancas: [], avisos: [], motivo: "Não foi possível salvar. Tente de novo." });
    }
  }
  return linhas;
}
