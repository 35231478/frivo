/**
 * T3 (17, leva de campo 05/12): a unidade externa do equipamento — o lado do SERVIDOR (o puro está em
 * lib/equipamento-externa). Sempre restrito à empresa da sessão.
 */
import { prisma } from "@/lib/prisma";
import { ehUnidadeExterna } from "@/lib/equipamento-externa";
import { nomeDoEquipamento } from "@/lib/equipamento-descricao";

/**
 * A condensadora de "Ligada a" vale se for um equipamento da EMPRESA, do MESMO cliente, e não o próprio. A mesma regra
 * no app (cadastro em campo) e no escritório (cadastro/edição do equipamento). null = não vale.
 */
export async function condensadoraDoCliente(empresaId: string, clienteId: string, ligadaAId: string, proprioId?: string | null): Promise<string | null> {
  if (!ligadaAId || ligadaAId === proprioId) return null;
  const alvo = await prisma.equipamento.findFirst({ where: { id: ligadaAId, empresaId, unidade: { clienteId } }, select: { id: true } });
  return alvo?.id ?? null;
}

export const MSG_LIGACAO_INVALIDA = "A unidade externa escolhida não é deste cliente.";

/**
 * Escritório: o "Ligada a" que veio do formulário. Ausente (formulário antigo, outra tela) = não mexe; vazio = solta;
 * um id = confere (empresa + cliente + não o próprio).
 */
export async function ligacaoDoFormulario(
  empresaId: string, clienteId: string, valor: string | null | undefined, proprioId?: string | null,
): Promise<{ ok: true; ligadaAId?: string | null } | { ok: false; erro: string }> {
  if (valor === undefined) return { ok: true };
  const id = (valor ?? "").trim();
  if (!id) return { ok: true, ligadaAId: null };
  const valido = await condensadoraDoCliente(empresaId, clienteId, id, proprioId);
  return valido ? { ok: true, ligadaAId: valido } : { ok: false, erro: MSG_LIGACAO_INVALIDA };
}

/** A ficha do equipamento no escritório: a condensadora a que ele está ligado e as internas ligadas a ele */
export async function ligacoesDoEquipamento(empresaId: string, id: string, ligadaAId: string | null) {
  const sel = { id: true, nome: true, tipo: true, capacidade: true, marca: true, modelo: true, localizacao: true, setor: true, patrimonio: true, tipoEquipamento: { select: { nome: true } } } as const;
  const [ligadaA, internas] = await Promise.all([
    ligadaAId ? prisma.equipamento.findFirst({ where: { id: ligadaAId, empresaId }, select: sel }) : null,
    prisma.equipamento.findMany({ where: { empresaId, ligadaAId: id }, select: sel, orderBy: [{ localizacao: "asc" }, { criadoEm: "asc" }], take: 200 }),
  ]);
  return { ligadaA, internas };
}

// ── A24/A30: Ligar unidade externa, Trocar, Desligar e as Evaporadoras ligadas (ficha do equipamento) ─────────────

const SEL_OPCAO = {
  id: true, nome: true, tipo: true, capacidade: true, marca: true, modelo: true, localizacao: true, setor: true, patrimonio: true,
  tipoEquipamento: { select: { nome: true, chaveEnum: true } }, ligadaA: { select: { id: true, nome: true, tipo: true, capacidade: true, marca: true, modelo: true, tipoEquipamento: { select: { nome: true } } } },
} as const;

/** "Condensadora LG — 48.000 BTU/h, Telhado, TAG C-01" (o mesmo rótulo da ficha) */
export function rotuloDaOpcao(e: Parameters<typeof nomeDoEquipamento>[0] & { localizacao?: string | null; patrimonio?: string | null }): string {
  return [nomeDoEquipamento(e), e.localizacao, e.patrimonio && `TAG ${e.patrimonio}`].filter(Boolean).join(", ");
}

const externo = (e: { tipo: string; tipoEquipamento: { nome: string; chaveEnum: string | null } | null }) =>
  ehUnidadeExterna({ chave: e.tipoEquipamento?.chaveEnum ?? e.tipo, nome: e.tipoEquipamento?.nome ?? null });

async function carregar(empresaId: string, id: string) {
  return prisma.equipamento.findFirst({
    where: { id, empresaId },
    select: { id: true, ligadaAId: true, tipo: true, unidade: { select: { clienteId: true } }, tipoEquipamento: { select: { nome: true, chaveEnum: true } } },
  });
}

export interface OpcaoLigacao { id: string; rotulo: string; ligadaA: string | null }

/**
 * O que dá para escolher na ficha: para uma unidade interna, as condensadoras ATIVAS do mesmo cliente (Ligar / Trocar);
 * para a condensadora, os equipamentos internos ativos do mesmo cliente que ainda não estão nela (Ligar evaporadora),
 * com a condensadora em que cada um está hoje.
 */
export async function opcoesDeLigacao(empresaId: string, id: string): Promise<{ externo: boolean; opcoes: OpcaoLigacao[] } | null> {
  const eq = await carregar(empresaId, id);
  if (!eq) return null;
  const doCliente = await prisma.equipamento.findMany({
    where: { empresaId, ativo: true, id: { not: id }, unidade: { clienteId: eq.unidade.clienteId } },
    select: SEL_OPCAO, orderBy: [{ localizacao: "asc" }, { criadoEm: "asc" }], take: 500,
  });
  const ehExterno = externo(eq);
  const opcoes = ehExterno
    ? doCliente.filter((e) => !externo(e) && e.ligadaA?.id !== id)
    : doCliente.filter((e) => externo(e) && e.id !== eq.ligadaAId);
  return { externo: ehExterno, opcoes: opcoes.map((e) => ({ id: e.id, rotulo: rotuloDaOpcao(e), ligadaA: ehExterno && e.ligadaA ? nomeDoEquipamento(e.ligadaA) : null })) };
}

export const MSG_NAO_E_EXTERNA = "Escolha uma condensadora (unidade externa) deste cliente.";
export const MSG_SO_NA_CONDENSADORA = "Evaporadoras se ligam numa condensadora (unidade externa).";

/** Ligar ou Trocar (`ligadaAId`) e Desligar (null) a condensadora de uma unidade interna */
export async function ligarUnidadeExterna(empresaId: string, id: string, ligadaAId: string | null): Promise<{ ok: true } | { ok: false; status: number; erro: string }> {
  const eq = await carregar(empresaId, id);
  if (!eq) return { ok: false, status: 404, erro: "Equipamento não encontrado. Atualize a página." };
  if (ligadaAId) {
    const valido = await condensadoraDoCliente(empresaId, eq.unidade.clienteId, ligadaAId, id);
    const alvo = valido ? await carregar(empresaId, valido) : null;
    if (!alvo || !externo(alvo)) return { ok: false, status: 400, erro: MSG_NAO_E_EXTERNA };
  }
  await prisma.equipamento.update({ where: { id }, data: { ligadaAId } });
  return { ok: true };
}

/** Na condensadora: ligar evaporadoras (do mesmo cliente, internas; a que estava noutra condensadora passa para esta) e desligar */
export async function ligarEvaporadoras(empresaId: string, condensadoraId: string, p: { adicionar?: string[]; remover?: string[] }): Promise<{ ok: true; ligadas: number; desligadas: number } | { ok: false; status: number; erro: string }> {
  const cond = await carregar(empresaId, condensadoraId);
  if (!cond) return { ok: false, status: 404, erro: "Equipamento não encontrado. Atualize a página." };
  if (!externo(cond)) return { ok: false, status: 400, erro: MSG_SO_NA_CONDENSADORA };
  const adicionar = [...new Set(p.adicionar ?? [])].filter((x) => x !== condensadoraId);
  if (adicionar.length) {
    const alvos = await prisma.equipamento.findMany({ where: { empresaId, id: { in: adicionar }, unidade: { clienteId: cond.unidade.clienteId } }, select: { id: true, tipo: true, tipoEquipamento: { select: { nome: true, chaveEnum: true } } } });
    if (alvos.length !== adicionar.length || alvos.some(externo)) return { ok: false, status: 400, erro: "Escolha evaporadoras deste cliente." };
  }
  const [ligadas, desligadas] = await prisma.$transaction([
    prisma.equipamento.updateMany({ where: { empresaId, id: { in: adicionar } }, data: { ligadaAId: condensadoraId } }),
    prisma.equipamento.updateMany({ where: { empresaId, id: { in: p.remover ?? [] }, ligadaAId: condensadoraId }, data: { ligadaAId: null } }),
  ]);
  return { ok: true, ligadas: ligadas.count, desligadas: desligadas.count };
}
