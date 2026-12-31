/**
 * O RELATÓRIO EMITIDO NÃO MUDA (servidor). O relatório da OS nasce na primeira atividade concluída (lib/relatorio-server ›
 * gerarRelatoriosDaOs) e guarda, em relatorios_os.modelo_aplicado, a configuração da empresa e o modelo daquele momento.
 * Daí em diante a tela, o link, o portal e o PDF usam o que ficou guardado; trocar a configuração, o modelo do cliente ou
 * do tipo de OS vale para os próximos.
 *
 * O relatório de antes dos modelos (coluna vazia) segue com a configuração da empresa, sem modelo. Quando a empresa muda
 * a configuração, `congelarEmitidos` guarda neles a de antes.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { mesclarConfigRelatorio, type ConfigRelatorioOs } from "@/lib/relatorio-os/config";
import { configComModelo, modeloDaOs, SELECT_MODELO_EMPRESA, type ModeloDaEmpresa } from "@/lib/relatorio-os/modelo-empresa";
import { higienizacaoSalva, type DadosHigienizacao } from "@/lib/relatorio-os/modelos";

type Db = Prisma.TransactionClient | typeof prisma;

/** O que fica guardado no relatório emitido */
export interface RelatorioAplicado {
  /** A configuração de Impressão da OS como estava gravada (null = nunca salva) */
  secoes: unknown;
  especialidades: boolean;
  higienizacao: unknown;
  /** O formato e o limite de fotos de cada tipo de OS: { [tipoOsId]: [formato, limite] } */
  tipos: Record<string, [string | null, number | null]>;
  modelo: ModeloDaEmpresa | null;
  /** A página mostra os materiais, como o PDF sempre mostrou. O relatório de antes dos modelos segue sem eles */
  materiais: boolean;
}

/** O que as telas e o PDF usam para montar o relatório de uma OS */
export interface ConfigDaOs {
  config: ConfigRelatorioOs;
  /** A configuração como foi gravada (lib/relatorio-os/config › secoesNoPdf e telaJaSalva) */
  salvo: unknown;
  especialidades: boolean;
  higienizacaoPadrao: DadosHigienizacao;
  modelo: ModeloDaEmpresa | null;
  materiais: boolean;
  tipos: RelatorioAplicado["tipos"];
}

const guardado = (v: unknown): RelatorioAplicado | null =>
  v && typeof v === "object" && "secoes" in v ? (v as RelatorioAplicado) : null;

/** A configuração da empresa agora, sem o modelo */
async function daEmpresa(empresaId: string, db: Db): Promise<Omit<RelatorioAplicado, "modelo" | "materiais">> {
  const [c, tipos] = await Promise.all([
    db.configuracao.findUnique({ where: { empresaId }, select: { relatorioOsConfig: true, relatorioHigienizacao: true, mostrarEspecialidadesTecnico: true } }),
    db.tipoOs.findMany({ where: { empresaId }, select: { id: true, modeloRelatorio: true, relatorioFotosPorEquipamento: true } }),
  ]);
  return {
    secoes: c?.relatorioOsConfig ?? null, especialidades: c?.mostrarEspecialidadesTecnico ?? true, higienizacao: c?.relatorioHigienizacao ?? null,
    tipos: Object.fromEntries(tipos.map((t) => [t.id, [t.modeloRelatorio, t.relatorioFotosPorEquipamento]])),
  };
}

const COM_MODELO = { select: { relatorioModelo: { select: SELECT_MODELO_EMPRESA } } } as const;
/** O modelo que vale para a OS agora: o do cliente, o do tipo de OS (o da OS; sem ele, o da primeira atividade) ou nenhum */
export async function modeloAtualDaOs(osId: string, empresaId: string, db: Db = prisma): Promise<ModeloDaEmpresa | null> {
  const os = await db.ordemServico.findFirst({
    where: { id: osId, empresaId },
    select: {
      cliente: COM_MODELO, tipoOs: COM_MODELO,
      atividades: { where: { status: { not: "CANCELADA" }, tipoOsId: { not: null } }, orderBy: { criadoEm: "asc" }, take: 1, select: { tipoOs: COM_MODELO } },
    },
  });
  return modeloDaOs(os?.cliente?.relatorioModelo, (os?.tipoOs ?? os?.atividades[0]?.tipoOs)?.relatorioModelo);
}

/** O modelo do relatório da OS: o guardado na emissão; ainda não emitido, o de agora. É o que o app segue ao concluir */
export async function modeloDoRelatorio(osId: string, empresaId: string): Promise<ModeloDaEmpresa | null> {
  const rel = await prisma.relatorioOs.findFirst({
    where: { ordemServicoId: osId, empresaId, escopo: "GERAL" }, orderBy: { criadoEm: "desc" }, select: { modeloAplicado: true },
  });
  return rel ? guardado(rel.modeloAplicado)?.modelo ?? null : modeloAtualDaOs(osId, empresaId);
}

/** O que o relatório da OS guarda ao nascer */
export async function aplicadoDaOs(osId: string, empresaId: string, db: Db = prisma): Promise<RelatorioAplicado> {
  const [base, modelo] = await Promise.all([daEmpresa(empresaId, db), modeloAtualDaOs(osId, empresaId, db)]);
  return { ...base, modelo, materiais: true };
}
const paraGravar = (a: RelatorioAplicado) => a as unknown as Prisma.InputJsonValue;

/** Para criar o relatório da OS: o que ele guarda. Já havia um (o escritório registrou outro): o mesmo dele */
export async function aplicadoParaNovo(osId: string, empresaId: string, tx: Prisma.TransactionClient): Promise<Prisma.InputJsonValue | undefined> {
  const ja = await tx.relatorioOs.findFirst({
    where: { ordemServicoId: osId, empresaId, escopo: "GERAL" }, orderBy: { criadoEm: "desc" }, select: { modeloAplicado: true },
  });
  if (ja) return (ja.modeloAplicado as Prisma.InputJsonValue | null) ?? undefined;
  return paraGravar(await aplicadoDaOs(osId, empresaId, tx));
}

/** O cliente da OS trocou (só antes de alguma visita concluída): o relatório já registrado passa ao modelo do novo */
export async function refazerModeloDaOs(osId: string, empresaId: string, tx: Prisma.TransactionClient): Promise<void> {
  const where = { ordemServicoId: osId, empresaId, escopo: "GERAL" as const };
  if (await tx.relatorioOs.findFirst({ where, select: { id: true } }))
    await tx.relatorioOs.updateMany({ where, data: { modeloAplicado: paraGravar(await aplicadoDaOs(osId, empresaId, tx)) } });
}

/** A configuração do relatório da OS: a guardada na emissão; ainda não emitido, a de agora */
export async function configDaOs(osId: string, empresaId: string): Promise<ConfigDaOs> {
  const rel = await prisma.relatorioOs.findFirst({
    where: { ordemServicoId: osId, empresaId, escopo: "GERAL" }, orderBy: { criadoEm: "desc" }, select: { modeloAplicado: true },
  });
  const antigo = !!rel && rel.modeloAplicado === null;
  const a: RelatorioAplicado = guardado(rel?.modeloAplicado)
    ?? (antigo ? { ...(await daEmpresa(empresaId, prisma)), modelo: null, materiais: false } : await aplicadoDaOs(osId, empresaId));
  const config = configComModelo(mesclarConfigRelatorio(a.secoes), a.modelo);
  return {
    // Com modelo, o PDF mostra o mesmo da página em todas as seções, tenha a empresa salvado a tela ou não
    config, salvo: a.modelo ? config : a.secoes,
    especialidades: a.especialidades, higienizacaoPadrao: higienizacaoSalva(a.higienizacao),
    modelo: a.modelo, materiais: a.modelo ? a.modelo.materiais : a.materiais, tipos: a.tipos,
  };
}

type ComTipo = { tipoOsId?: string | null; tipoOs?: { modeloRelatorio?: string | null; relatorioFotosPorEquipamento?: number | null } | null };
/** O formato e o limite de fotos do tipo de OS como estavam na emissão; o tipo criado depois vale como está */
export function comTiposAplicados<A extends ComTipo>(atividades: A[], tipos: RelatorioAplicado["tipos"]): A[] {
  return atividades.map((a) => {
    const t = a.tipoOsId ? tipos[a.tipoOsId] : undefined;
    return a.tipoOs && t ? { ...a, tipoOs: { ...a.tipoOs, modeloRelatorio: t[0], relatorioFotosPorEquipamento: t[1] } } : a;
  });
}

/** Antes de gravar outra configuração: os relatórios emitidos que ainda não guardam a deles ficam com a de agora */
export async function congelarEmitidos(empresaId: string, tx: Prisma.TransactionClient): Promise<number> {
  const where = { empresaId, escopo: "GERAL" as const, modeloAplicado: { equals: Prisma.DbNull } };
  if (!(await tx.relatorioOs.findFirst({ where, select: { id: true } }))) return 0;
  const a: RelatorioAplicado = { ...(await daEmpresa(empresaId, tx)), modelo: null, materiais: false };
  return (await tx.relatorioOs.updateMany({ where, data: { modeloAplicado: paraGravar(a) } })).count;
}
