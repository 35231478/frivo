/**
 * Fotos da OS na proposta — servidor. A cópia fica congelada no orçamento (lib/orcamentos/anexos-server).
 *  - `gravarFotosNaProposta`: grava as cópias (a escolha à mão em "Fotos da OS" e a automática da vistoria);
 *  - `levarFotosDaVistoria`: o orçamento que nasce da vistoria já leva as fotos dela, sem escolher uma a uma.
 */
import { prisma } from "@/lib/prisma";
import { decodificarDataUrl } from "@/lib/anexos-server";
import { camposDoArquivo, criarComArquivo, guardar } from "@/lib/arquivos/servidor";
import { carregarGaleria } from "@/lib/os/galeria-server";
import { MAX_ANEXOS_ORCAMENTO, SELECT_ANEXO_ORCAMENTO, fotoDaOsParaCopiar, orcamentoParaAnexos, proximaOrdem } from "@/lib/orcamentos/anexos-server";

type Copia = NonNullable<Awaited<ReturnType<typeof fotoDaOsParaCopiar>>>;

export async function gravarFotosNaProposta(empresaId: string, orcamentoId: string, copias: readonly Copia[], usuarioId: string | undefined) {
  const ordem = await proximaOrdem(orcamentoId);
  // Fotos fora do banco (b): a cópia congelada na proposta vai para o armazenamento (antes, a foto que já estava fora
  // voltava para o banco aqui); sem armazenamento, fica no banco como antes. Nada criado: os arquivos são apagados.
  const guardadas = await Promise.all(copias.map((c) => guardar(empresaId, "orcamento-anexo", decodificarDataUrl(c.conteudo) ?? new Uint8Array(), c.mime)));
  return criarComArquivo(guardadas.map((g) => (g.ok ? g : null)), () => prisma.$transaction(copias.map((c, i) => prisma.orcamentoAnexo.create({
    data: {
      empresaId, orcamentoId, tipo: "FOTO", nome: `Foto ${ordem + i + 1}`, mime: c.mime, tamanho: c.tamanho,
      legenda: c.legenda, origem: c.origem, equipamentoId: c.equipamentoId, ordem: ordem + i, criadoPorId: usuarioId, ...camposDoArquivo(guardadas[i], c.conteudo),
    },
    select: SELECT_ANEXO_ORCAMENTO,
  }))));
}

/** A OS é uma vistoria? O tipo pede orçamento ao concluir ou há ambiente medido (a corretiva escolhe as fotos à mão) */
export async function ehVistoria(empresaId: string, osId: string): Promise<boolean> {
  const as = await prisma.atividadeOs.findMany({
    where: { empresaId, ordemServicoId: osId, status: { not: "CANCELADA" } }, select: { medidasOrcamento: true, tipoOs: { select: { pedirOrcamento: true } } },
  });
  return as.some((a) => a.tipoOs?.pedirOrcamento === true || (Array.isArray(a.medidasOrcamento) && a.medidasOrcamento.length > 0));
}

/**
 * As fotos da vistoria que cabem na proposta, na ordem em que foram tiradas. Só fica fora a que o escritório TIROU do
 * relatório: na vistoria a foto é do local, sem equipamento, e a regra de fábrica do relatório a deixaria de fora.
 */
export async function fotosDaVistoria(empresaId: string, osId: string) {
  if (!(await ehVistoria(empresaId, osId))) return [];
  const [g, tirados] = await Promise.all([
    carregarGaleria(empresaId, osId),
    prisma.osAnexo.findMany({ where: { ordemServicoId: osId, ordemServico: { empresaId }, noRelatorio: false }, select: { id: true } }),
  ]);
  const fora = new Set(tirados.map((a) => a.id));
  return g.fotos.filter((f) => (f.origem === "ANEXO" ? !fora.has(f.id) : f.noRelatorio !== false)).sort((a, b) => String(a.enviadoEm ?? "").localeCompare(String(b.enviadoEm ?? ""))).slice(0, MAX_ANEXOS_ORCAMENTO);
}

export async function levarFotosDaVistoria(empresaId: string, orcamentoId: string, osId: string, usuarioId: string): Promise<number> {
  const orc = await orcamentoParaAnexos(empresaId, orcamentoId);
  if (!orc || orc.status !== "RASCUNHO" || orc._count.anexos > 0) return 0;
  const copias: Copia[] = [];
  for (const f of await fotosDaVistoria(empresaId, osId)) {
    // A foto que não abre agora fica de fora (dá para escolher depois em "Fotos da OS"); as outras entram
    const c = await fotoDaOsParaCopiar(empresaId, [osId], f.origem, f.id);
    if (c) copias.push(c);
  }
  return copias.length ? (await gravarFotosNaProposta(empresaId, orcamentoId, copias, usuarioId)).length : 0;
}
