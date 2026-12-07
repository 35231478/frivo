/**
 * A27 — os equipamentos de uma OS como o chat mostra e o seletor escolhe: o rótulo PELA SALA ("Diretoria · Split
 * 9.000"), o bloco, a TAG, a marca, o ícone do tipo, se há foto do cadastro e os códigos do QR (a busca). Os mesmos
 * equipamentos e na mesma ordem da galeria da OS (os das atividades, e o principal da OS). Só da empresa.
 */
import { prisma } from "@/lib/prisma";
import { blocoDoEquipamento, equipamentoCurto, rotuloPorSala, salaDoEquipamento } from "@/lib/equipamento/rotulo-sala";
import { iconeDoTipo } from "@/lib/equipamento/icones";
import { fabricanteModelo } from "@/lib/equipamento-descricao";
import type { EquipamentoFotoTela } from "@/lib/chat/equipamento-foto";

const SELECT = {
  id: true, nome: true, tipo: true, marca: true, modelo: true, capacidade: true, localizacao: true, setor: true, patrimonio: true,
  tipoEquipamento: { select: { nome: true, icone: true, chaveEnum: true } }, qrcode: { select: { codigo: true, ativo: true } },
} as const;
type EquipChat = {
  id: string; nome: string | null; tipo: string; marca: string; modelo: string; capacidade: string | null; localizacao: string | null; setor: string | null;
  patrimonio: string | null; tipoEquipamento: { nome: string; icone: string | null; chaveEnum: string | null } | null; qrcode: { codigo: string; ativo: boolean } | null;
};

const limpo = (v: string | null | undefined) => (v ?? "").trim() || null;

/** Um equipamento como o chat e o seletor mostram */
export function equipamentoDoChat(e: EquipChat, temFoto: boolean): EquipamentoFotoTela {
  const tag = limpo(e.patrimonio);
  return {
    id: e.id, titulo: rotuloPorSala(e), sala: salaDoEquipamento(e), bloco: blocoDoEquipamento(e), equipamento: equipamentoCurto(e) || limpo(e.nome),
    tag, marca: limpo(e.marca), temFoto, icone: iconeDoTipo(e.tipoEquipamento, e.tipo),
    detalhe: [limpo(fabricanteModelo(e)), tag && `TAG ${tag}`].filter(Boolean).join(" · ") || null,
    ...(e.qrcode?.ativo && { codigos: [e.qrcode.codigo] }),
  };
}

/** Os equipamentos da OS para o chat (o mesmo critério da galeria da OS) */
export async function equipamentosDoChat(empresaId: string, osId: string): Promise<EquipamentoFotoTela[]> {
  const [os, vinculos] = await Promise.all([
    prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { equipamento: { select: SELECT } } }),
    prisma.atividadeEquipamento.findMany({
      where: { atividade: { ordemServicoId: osId, empresaId } }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: { equipamento: { select: SELECT } },
    }),
  ]);
  const vistos = new Set<string>();
  const lista = [...vinculos.map((v) => v.equipamento), ...(os?.equipamento ? [os.equipamento] : [])]
    .filter((e) => (vistos.has(e.id) ? false : (vistos.add(e.id), true)));
  if (!lista.length) return [];
  // Só se TEM foto (nunca as fotos em si, que podem ser data URLs grandes)
  const comFoto = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM equipamentos WHERE empresa_id = ${empresaId} AND id = ANY(${lista.map((e) => e.id)}) AND cardinality(fotos) > 0`;
  const fotos = new Set(comFoto.map((l) => l.id));
  return lista.map((e) => equipamentoDoChat(e, fotos.has(e.id)));
}
