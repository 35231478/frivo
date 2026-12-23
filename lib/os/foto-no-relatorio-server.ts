/**
 * Relatório ao cliente (revisão do REL-4453): o escritório escolhe, foto a foto, o que SAI NO RELATÓRIO antes de
 * mandar o link (aba Relatórios & Anexos da OS, PATCH /api/ordens/[id]/fotos/[fotoId] com `{ noRelatorio }`).
 * Sem escolha vale a regra de fábrica (lib/relatorio-os/fotos › fotoNoRelatorio): a foto do equipamento entra, a
 * foto geral da OS (estacionamento, veículo) só entra marcada. Vale para as três origens da galeria; fica no
 * histórico da OS quem mudou. A escolha é da empresa da OS (isolamento por empresaId em cada consulta).
 */
import { prisma } from "@/lib/prisma";
import type { OrigemFoto } from "@/lib/os/galeria";

export type ResultadoNoRelatorio = { ok: true; noRelatorio: boolean } | { ok: false; status: number; erro: string };

export async function marcarNoRelatorio(
  empresaId: string, osId: string, usuarioId: string, p: { origem: OrigemFoto; fotoId: string; noRelatorio: unknown },
): Promise<ResultadoNoRelatorio> {
  if (typeof p.noRelatorio !== "boolean") return { ok: false, status: 400, erro: "Diga se a foto sai no relatório." };
  const valor = p.noRelatorio;
  let achou = 0;
  if (p.origem === "EXECUCAO") {
    achou = (await prisma.fotoAtendimento.updateMany({ where: { id: p.fotoId, empresaId, atividade: { ordemServicoId: osId } }, data: { noRelatorio: valor } })).count;
  } else if (p.origem === "ADICIONAL") {
    achou = (await prisma.servicoAdicionalFoto.updateMany({ where: { id: p.fotoId, empresaId, servico: { ordemServicoId: osId } }, data: { noRelatorio: valor } })).count;
  } else {
    achou = (await prisma.osAnexo.updateMany({ where: { id: p.fotoId, ordemServicoId: osId, ordemServico: { empresaId } }, data: { noRelatorio: valor } })).count;
  }
  if (!achou) return { ok: false, status: 404, erro: "Foto não encontrada. Atualize a página." };
  await prisma.osHistorico.create({
    data: { ordemServicoId: osId, usuarioId, acao: valor ? "Foto incluída no relatório" : "Foto tirada do relatório", detalhes: `${p.origem}:${p.fotoId}` },
  });
  return { ok: true, noRelatorio: valor };
}
