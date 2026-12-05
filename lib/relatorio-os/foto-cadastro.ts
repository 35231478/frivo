/**
 * R4 (pedido do Edione): a FOTO DO CADASTRO de cada equipamento atendido, na miniatura do cabeçalho do bloco
 * (link e PDF). É a capa do cadastro (equipamentos.fotos[0], a foto do equipamento inteiro; a da etiqueta nunca é a
 * capa). Sem foto, o cabeçalho leva o ícone do tipo (lib/equipamento/icones).
 *
 *  - página do link (carga por referência): só se existe; a miniatura vem pela rota de foto do link ("eq:<id>",
 *    lib/relatorio-os/foto-servir, que só lê equipamento atendido no escopo do link);
 *  - PDF (carga completa): o arquivo, nos dois formatos (data URL antiga ou `arquivo:<chave>`), lido só da empresa.
 *
 * Só a capa é lida do banco (fotos[1] no SQL), nunca a lista inteira.
 */
import { prisma } from "@/lib/prisma";
import { fotoEquipamentoComoDataUrl } from "@/lib/arquivos/foto-equipamento";
import { refFoto } from "@/lib/relatorio-os/foto-link";
import type { BlocoEquipamento, CargaFotos } from "@/lib/relatorio-os/dados";

export const LEGENDA_FOTO_CADASTRO = "Foto do cadastro";

export async function comFotoCadastro(empresaId: string, blocos: BlocoEquipamento[], carga: CargaFotos): Promise<BlocoEquipamento[]> {
  const ids = blocos.map((b) => b.id);
  if (!ids.length) return blocos;
  const capas = new Map<string, string>();
  if (carga === "referencia") {
    const com = await prisma.equipamento.findMany({ where: { id: { in: ids }, empresaId, fotos: { isEmpty: false } }, select: { id: true } });
    for (const e of com) capas.set(e.id, "");
  } else {
    const linhas = await prisma.$queryRaw<{ id: string; capa: string | null }[]>`
      SELECT id, fotos[1] AS capa FROM equipamentos WHERE empresa_id = ${empresaId} AND id = ANY(${ids}) AND cardinality(fotos) > 0`;
    const lidas = await Promise.all(linhas.map(async (l) => [l.id, await fotoEquipamentoComoDataUrl(empresaId, l.capa)] as const));
    for (const [id, url] of lidas) if (url) capas.set(id, url);
  }
  return blocos.map((b) => (capas.has(b.id)
    ? { ...b, fotoCadastro: { url: capas.get(b.id)!, legenda: LEGENDA_FOTO_CADASTRO, ref: refFoto("eq", b.id) } }
    : b));
}
