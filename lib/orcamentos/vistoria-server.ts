/**
 * O orçamento que nasce da VISTORIA — servidor: os ambientes medidos no app viram as linhas (lib/orcamentos/vistoria), o
 * resumo do técnico na vistoria também é lido (como relato: o que já foi feito não sugere nada) e as fotos são contadas
 * para a tela. Os itens exclusivos da tabela de outro cliente nunca entram.
 */
import { prisma } from "@/lib/prisma";
import { itemDisponivelParaCliente } from "@/lib/precos/catalogo-cliente";
import { pedeOrcamento } from "@/lib/orcamentos/pendencia";
import { nomeDoOrcamentoDaOs, sugerirItensDaOs, type ItemDoCatalogo, type ItemSugeridoDaOs } from "@/lib/orcamentos/sugestoes-os";
import { itensDasMedidas, juntarItens, pedeInstalacao } from "@/lib/orcamentos/vistoria";
import { fotosDaVistoria } from "@/lib/orcamentos/fotos-vistoria-server";
import { lerMedidas } from "@/lib/tecnico/medidas";

type ItemCatalogo = ItemDoCatalogo & { tabelaExclusivaId?: string | null };

export async function vistoriaParaOrcamento(empresaId: string, os: { id: string; numero: string; clienteId: string }, catalogo: { servicos: readonly ItemCatalogo[]; produtos: readonly ItemCatalogo[] }) {
  const [atividades, ordem, cliente, fotos] = await Promise.all([
    prisma.atividadeOs.findMany({
      where: { empresaId, ordemServicoId: os.id, status: { not: "CANCELADA" } }, orderBy: { criadoEm: "asc" },
      select: { resumo: true, precisaOrcamentoObs: true, medidasOrcamento: true, tipoOs: { select: { pedirOrcamento: true } } },
    }),
    prisma.ordemServico.findFirst({ where: { id: os.id, empresaId }, select: { descricao: true } }),
    prisma.cliente.findFirst({ where: { id: os.clienteId, empresaId }, select: { nome: true, nomeFantasia: true, tabelaPrecoId: true } }),
    fotosDaVistoria(empresaId, os.id),
  ]);
  const medidas = atividades.flatMap((a) => lerMedidas(a.medidasOrcamento));
  const vistorias = atividades.filter((a) => pedeOrcamento(a.tipoOs));
  if (!medidas.length && !vistorias.length) return null;
  const doCliente = (l: readonly ItemCatalogo[]) => l.filter((i) => itemDisponivelParaCliente(i, cliente?.tabelaPrecoId));
  const servicos = doCliente(catalogo.servicos), produtos = doCliente(catalogo.produtos);
  const instalacao = pedeInstalacao(ordem?.descricao, ...atividades.flatMap((a) => [a.resumo, a.precisaOrcamentoObs]));
  const medidos = itensDasMedidas({ medidas, servicos, instalacao });
  const doResumo = sugerirItensDaOs({
    trechos: vistorias.filter((a) => a.resumo?.trim()).map((a) => ({ fonte: "RELATO" as const, texto: a.resumo! })), equipamentos: [], servicos, produtos,
  }).itens;
  return {
    medidas, fotos: fotos.length,
    /** O nome já escrito, com os itens medidos na frente (sem medida, vale o de sempre) */
    nome: medidos.length ? nomeDoOrcamentoDaOs({
      itens: medidos.slice(0, 1), equipamentos: [], cliente: cliente ? cliente.nomeFantasia || cliente.nome : null, numeroOs: os.numero,
    }) : undefined,
    /** `unico`: o equipamento da OS, quando é um só (o resumo fala dele). A medida é de aparelho novo: sem equipamento */
    juntar: (daOs: readonly ItemSugeridoDaOs[], unico?: string) => juntarItens(medidos, [...daOs, ...doResumo.map((i) => (unico ? { ...i, equipamentoIds: [unico] } : i))]),
  };
}
