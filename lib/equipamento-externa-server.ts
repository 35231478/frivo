/**
 * T3 (17, leva de campo 05/12): a unidade externa do equipamento — o lado do SERVIDOR (o puro está em
 * lib/equipamento-externa). Sempre restrito à empresa da sessão.
 */
import { prisma } from "@/lib/prisma";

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
