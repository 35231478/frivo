/**
 * A34 — o ORÇAMENTO das ocorrências: "Gerar orçamento" no painel abre o construtor de orçamento de sempre
 * (/orcamentos/novo?ocorrencias=...) já com o cliente, o local, a descrição e os itens sugeridos do catálogo pelo que
 * foi visto (lib/orcamentos/sugestoes-os, o mesmo do orçamento que nasce da OS). Ao criar, as ocorrências ficam
 * ligadas a ele (etapa "Orçamento enviado" quando ele sair) e o histórico registra.
 * Junta só ocorrências do MESMO local (cliente e unidade): o painel separa a seleção por local.
 * Comissão por indicação do técnico (Configurações › Ocorrências, desligada de fábrica): ligada, o vendedor do
 * orçamento nasce = o login do técnico que indicou (o mesmo para todas as escolhidas), e a comissão de vendedor dele
 * segue a regra de sempre.
 */
import { prisma } from "@/lib/prisma";
import { itemDisponivelParaCliente } from "@/lib/precos/catalogo-cliente";
import { rotuloDoEquipamento } from "@/lib/pmoc-ocorrencias";
import { NOME_MAX, cortarTexto } from "@/lib/orcamentos/nome";
import { capacidadeBtu, sugerirItensDaOs, type ItemDoCatalogo, type ItemSugeridoDaOs, type TrechoDaOs } from "@/lib/orcamentos/sugestoes-os";
import { ROTULO_TIPO, podeGerarOrcamento, type TipoOcorrencia } from "@/lib/ocorrencias/regras";
import { ABERTA, ErroOcorrencias, atualizarEtapas, etapaDaLinha, registrarEvento, SELECT_LIGACOES } from "@/lib/ocorrencias/servidor";
import { configOcorrencias } from "@/lib/ocorrencias/quem-trata-server";

type ItemCatalogoServidor = ItemDoCatalogo & { tabelaExclusivaId?: string | null };

/** No máximo, quantas ocorrências num orçamento */
export const MAX_OCORRENCIAS_ORCAMENTO = 50;

/** As escolhidas que podem ir para um orçamento: abertas, dos tipos que a pessoa trata, sem orçamento, do mesmo local */
async function escolhidas(empresaId: string, ids: string[], tipos: TipoOcorrencia[]) {
  const linhas = await prisma.pmocOcorrencia.findMany({
    where: { empresaId, ...ABERTA, id: { in: ids.slice(0, MAX_OCORRENCIAS_ORCAMENTO) }, tipo: { in: tipos } },
    orderBy: { criadoEm: "asc" },
    select: {
      id: true, tipo: true, descricao: true, clienteId: true, unidadeId: true, equipamentoId: true, atividadeId: true, indicadaPorTecnicoId: true,
      cliente: { select: { nome: true, nomeFantasia: true } }, unidade: { select: { nome: true } },
      equipamento: { select: { nome: true, marca: true, modelo: true, patrimonio: true, capacidade: true } },
      eventos: { where: { tipo: { in: ["VISITA", "CORRETIVA_CONCLUIDA"] } }, select: { texto: true, atividadeId: true } },
      ...SELECT_LIGACOES,
    },
  });
  const livres = linhas.filter((l) => podeGerarOrcamento(etapaDaLinha(l), l.orcamento));
  if (!livres.length) throw new ErroOcorrencias("Nenhuma das ocorrências escolhidas pode ir para um orçamento agora (já têm orçamento valendo, corretiva ou estão encerradas).", 409);
  const locais = new Set(livres.map((l) => `${l.clienteId ?? ""}:${l.unidadeId ?? ""}`));
  if (locais.size > 1) throw new ErroOcorrencias("Escolha ocorrências do mesmo local (cliente e unidade) para um orçamento.", 400);
  if (!livres[0].clienteId) throw new ErroOcorrencias("A ocorrência não tem cliente.", 400);
  return livres;
}

/**
 * O que o construtor de orçamento abre a partir das ocorrências: o cliente, a unidade, o nome e a descrição feitos
 * delas e os itens do catálogo sugeridos pelo que foi visto (o texto da ocorrência, as visitas e o checklist em Atenção
 * daquele equipamento). Os itens exclusivos da tabela de OUTRO cliente não entram.
 */
export async function orcamentoDasOcorrencias(empresaId: string, ids: string[], tipos: TipoOcorrencia[], catalogo: {
  servicos: readonly ItemCatalogoServidor[]; produtos: readonly ItemCatalogoServidor[];
}): Promise<{ ids: string[]; clienteId: string; unidadeId: string | null; nome: string; descricao: string; itens: ItemSugeridoDaOs[]; resumo: string }> {
  const livres = await escolhidas(empresaId, ids, tipos);
  const clienteId = livres[0].clienteId!;
  const atividades = [...new Set(livres.flatMap((l) => [l.atividadeId, ...l.eventos.map((e) => e.atividadeId)]).filter((x): x is string => !!x))];
  const equipIds = livres.map((l) => l.equipamentoId).filter((x): x is string => !!x);
  const [atencao, cliente] = await Promise.all([
    atividades.length && equipIds.length ? prisma.checklistResposta.findMany({
      where: { empresaId, atividadeId: { in: atividades }, equipamentoId: { in: equipIds }, status: "ATENCAO" },
      orderBy: { respondidoEm: "asc" }, take: 60, select: { textoItem: true, observacao: true, equipamentoId: true },
    }) : Promise.resolve([]),
    prisma.cliente.findFirst({ where: { id: clienteId, empresaId }, select: { tabelaPrecoId: true } }),
  ]);
  const titulo = (l: (typeof livres)[number]) => (l.equipamento ? rotuloDoEquipamento(l.equipamento) : ROTULO_TIPO[l.tipo as TipoOcorrencia]);
  const equipamentos = livres.filter((l) => l.equipamento).map((l) => ({
    id: l.equipamentoId!, titulo: titulo(l), capacidadeBtu: capacidadeBtu(l.equipamento!.capacidade) ?? capacidadeBtu(l.equipamento!.modelo),
  }));
  const trechos: TrechoDaOs[] = [
    ...livres.map((l) => ({ fonte: "EQUIPAMENTO" as const, texto: l.descricao, equipamentoId: l.equipamentoId })),
    ...livres.flatMap((l) => l.eventos.map((e) => ({ fonte: "RELATO" as const, texto: e.texto, equipamentoId: l.equipamentoId }))),
    ...atencao.map((c) => ({ fonte: "ATENCAO" as const, texto: [c.textoItem, c.observacao].filter((x) => x?.trim()).join(": "), equipamentoId: c.equipamentoId })),
  ];
  const doCliente = (l: readonly ItemCatalogoServidor[]) => l.filter((i) => itemDisponivelParaCliente(i, cliente?.tabelaPrecoId));
  const { itens } = sugerirItensDaOs({ trechos, equipamentos, servicos: doCliente(catalogo.servicos), produtos: doCliente(catalogo.produtos) });

  const nomeCliente = livres[0].cliente ? livres[0].cliente.nomeFantasia || livres[0].cliente.nome : "";
  const onde = equipamentos.length === 1 ? equipamentos[0].titulo : equipamentos.length > 1 ? `${equipamentos.length} equipamentos` : "";
  const [primeiro, ...resto] = itens;
  const oQue = primeiro ? `${primeiro.nome.trim()}${resto.length ? ` +${resto.length}` : ""}` : "Corretiva";
  const nome = cortarTexto(`${[oQue, onde].filter(Boolean).join(" · ")}${nomeCliente ? ` — ${nomeCliente}` : ""}`, NOME_MAX);
  const descricao = livres.map((l) => `• ${titulo(l)}: ${l.descricao.trim().replace(/\s+/g, " ")}`).join("\n");
  const resumo = `${livres.length} ${livres.length === 1 ? "ocorrência" : "ocorrências"}${livres[0].unidade?.nome ? ` · ${livres[0].unidade.nome}` : ""}`;
  return { ids: livres.map((l) => l.id), clienteId, unidadeId: livres[0].unidadeId, nome, descricao, itens, resumo };
}

/**
 * Comissão por indicação (ligada): o login do técnico que indicou TODAS as escolhidas (o mesmo técnico), pelo e-mail.
 * Desligada, sem indicação ou técnicos diferentes: null (o vendedor é quem cria, como sempre).
 */
export async function vendedorPorIndicacao(empresaId: string, ids: string[]): Promise<string | null> {
  if (!ids.length || !(await configOcorrencias(empresaId)).comissaoIndicacao) return null;
  const linhas = await prisma.pmocOcorrencia.findMany({ where: { empresaId, id: { in: ids } }, select: { indicadaPorTecnicoId: true } });
  const tecnicos = new Set(linhas.map((l) => l.indicadaPorTecnicoId));
  if (tecnicos.size !== 1 || tecnicos.has(null)) return null;
  const t = await prisma.tecnico.findFirst({ where: { id: [...tecnicos][0]!, empresaId }, select: { email: true } });
  const email = t?.email?.trim();
  if (!email) return null;
  const u = await prisma.usuario.findFirst({ where: { empresaId, ativo: true, email: { equals: email, mode: "insensitive" } }, select: { id: true } });
  return u?.id ?? null;
}

/**
 * Liga as ocorrências ao orçamento criado (só as do mesmo cliente, abertas, sem orçamento, dos tipos que a pessoa
 * trata), registra no histórico e regrava a etapa. Nunca derruba o orçamento (quem chama protege).
 */
export async function ligarOcorrenciasAoOrcamento(
  empresaId: string, ids: string[], orc: { id: string; codigo: string; clienteId: string }, usuarioId: string, tipos: TipoOcorrencia[],
): Promise<number> {
  if (!ids.length || !tipos.length) return 0;
  // Sem orçamento, ou com um que não vale mais (cancelado ou recusado): o novo entra no lugar
  const semOrcamentoValendo = { OR: [{ orcamentoId: null }, { orcamento: { status: { in: ["CANCELADO" as const, "REPROVADO" as const] } } }] };
  const livres = await prisma.pmocOcorrencia.findMany({
    where: { empresaId, ...ABERTA, id: { in: ids.slice(0, MAX_OCORRENCIAS_ORCAMENTO) }, tipo: { in: tipos }, clienteId: orc.clienteId, ...semOrcamentoValendo },
    select: { id: true },
  });
  let n = 0;
  for (const l of livres) {
    const { count } = await prisma.pmocOcorrencia.updateMany({ where: { id: l.id, ...semOrcamentoValendo }, data: { orcamentoId: orc.id } });
    if (!count) continue;
    n++;
    await registrarEvento(prisma, { empresaId, ocorrenciaId: l.id, tipo: "ORCAMENTO", texto: `Orçamento ${orc.codigo} criado.`, usuarioId });
  }
  if (n) await atualizarEtapas(empresaId, { ids: livres.map((l) => l.id), usuarioId });
  return n;
}
