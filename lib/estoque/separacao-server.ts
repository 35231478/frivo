import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { textoQuantidade, usoDoProduto } from "@/lib/estoque/unidade-uso";
import { ErroEstoque, movimentar } from "@/lib/estoque/servidor";
import { nomesDosLocais, saldosPorLocal } from "@/lib/estoque/locais-server";
import { bloqueiaSaidaSemEstoque } from "@/lib/estoque/bloqueio";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { arred, situacaoEstoque, type Situacao } from "@/lib/estoque/regras";
import { aDevolver, faltaPorProduto, faltaSeparar, pendenteDevolucao, planoSeparacao, precisaSeparar, produtosForaDaSeparacao, resumoSeparacao, situacaoDoMaterial, type EstadoSeparacao, type MaterialSeparavel, type ProdutoForaDaSeparacao, type SituacaoMaterial } from "@/lib/estoque/separacao";

/**
 * Estoque E4.1 — separação de material da OS, lado do banco: a fila "A separar", os materiais de uma OS com o saldo
 * disponível de cada produto, e a separação em si (RESERVA no razão da E1 + estado por material na os_materiais,
 * tudo na MESMA transação). A regra é a pura (lib/estoque/separacao). Empresa sempre da sessão.
 */

/** Regra de negócio recusada (vira 400 na API). */
export class ErroSeparacao extends Error {}

/** A fila é das OS vivas: concluída/cancelada não pede separação (o estado continua visível na OS). */
export const STATUS_FORA_DA_FILA = ["CONCLUIDA", "CANCELADA"] as const;

const SELECT_MATERIAL = {
  id: true, osItemId: true, produtoId: true, descricao: true, unidade: true, comportamento: true, quantidade: true, kitNome: true, ordem: true,
  quantidadeSeparada: true, estadoSeparacao: true, separadoEm: true,
  quantidadeConsumida: true, consumidoEm: true,
  quantidadeDevolvida: true, devolvidoEm: true,
  separadoPor: { select: { nome: true } },
  consumidoPor: { select: { nome: true } },
  devolvidoPor: { select: { nome: true } },
  produto: { select: { nome: true, saldo: true, estoqueMinimo: true, controlaEstoque: true, unidadeUso: true, fatorUso: true } },
  item: { select: { descricao: true, ordem: true } },
} as const;
type MaterialBanco = Prisma.OsMaterialGetPayload<{ select: typeof SELECT_MATERIAL }>;

export interface MaterialSeparacaoTela extends MaterialSeparavel {
  /** ESTOQUE-CONTAGEM (parte 2): "5 m · 0,615 kg" do necessário (null = sem unidade de uso) */
  necessarioEmUso: string | null;
  osItemId: string;
  item: string;
  kitNome: string | null;
  comportamento: "VENDA_A_PARTE" | "INCLUSO_NO_SERVICO";
  falta: number;
  situacao: SituacaoMaterial;
  separadoEm: string | null;
  separadoPor: string | null;
  /** E4.2: consumo informado (estado CONSUMIDO) e a sobra ainda reservada */
  consumidoEm: string | null;
  consumidoPor: string | null;
  pendenteDevolucao: number;
  /** E4.3: o que volta ao estoque nesta OS (sobra, ou o reservado de OS cancelada) e a devolução feita */
  aDevolver: number;
  devolvidoEm: string | null;
  devolvidoPor: string | null;
  /** Saldo disponível do produto na empresa toda (null = produto saiu do cadastro) */
  saldo: number | null;
  /** O que há no local principal, de onde a separação sai, e o que está nos outros locais e nos veículos */
  saldoLocal: number | null;
  emOutrosLocais: number;
  situacaoSaldo: Situacao | null;
}

export const paraSeparavel = (m: { id: string; produtoId: string | null; descricao: string; unidade: string; quantidade: unknown; quantidadeSeparada: unknown; quantidadeConsumida?: unknown; quantidadeDevolvida?: unknown; consumidoEm?: Date | string | null; estadoSeparacao: EstadoSeparacao | null }): MaterialSeparavel => ({
  id: m.id, produtoId: m.produtoId, descricao: m.descricao, unidade: m.unidade,
  quantidade: arred(Number(m.quantidade)), quantidadeSeparada: arred(Number(m.quantidadeSeparada)), quantidadeConsumida: arred(Number(m.quantidadeConsumida ?? 0)),
  quantidadeDevolvida: arred(Number(m.quantidadeDevolvida ?? 0)), consumoInformado: m.consumidoEm != null, estadoSeparacao: m.estadoSeparacao,
});

export function materialParaTela(m: MaterialBanco, osCancelada = false, noPrincipal?: number): MaterialSeparacaoTela {
  const s = paraSeparavel(m);
  const saldo = m.produto ? arred(Number(m.produto.saldo)) : null;
  return {
    ...s, osItemId: m.osItemId, item: m.item.descricao, kitNome: m.kitNome, comportamento: m.comportamento,
    falta: faltaSeparar(s), situacao: situacaoDoMaterial(s), separadoEm: m.separadoEm?.toISOString() ?? null, separadoPor: m.separadoPor?.nome ?? null,
    consumidoEm: m.consumidoEm?.toISOString() ?? null, consumidoPor: m.consumidoPor?.nome ?? null, pendenteDevolucao: pendenteDevolucao(s),
    aDevolver: aDevolver(s, osCancelada), devolvidoEm: m.devolvidoEm?.toISOString() ?? null, devolvidoPor: m.devolvidoPor?.nome ?? null,
    saldo, saldoLocal: saldo == null ? null : noPrincipal ?? saldo, emOutrosLocais: saldo == null || noPrincipal == null ? 0 : Math.max(0, arred(saldo - noPrincipal)),
    situacaoSaldo: m.produto ? situacaoEstoque(saldo!, m.produto.estoqueMinimo) : null,
    necessarioEmUso: m.produto && usoDoProduto({ ...m.produto, unidade: m.unidade }) ? textoQuantidade(s.quantidade, { ...m.produto, unidade: m.unidade }) : null,
  };
}

const ordemMaterial = (a: MaterialBanco, b: MaterialBanco) => a.item.ordem - b.item.ordem || a.osItemId.localeCompare(b.osItemId) || a.ordem - b.ordem || a.id.localeCompare(b.id);

/**
 * A OS cancelada que volta a abrir: o material reservado que já tinha voltado ao estoque fica de novo "A separar". O
 * razão não muda: a RESERVA e a DEVOLUCAO dele já se anularam. A sobra devolvida depois do consumo continua como está.
 */
export async function liberarDevolvidosAoReabrir(tx: Prisma.TransactionClient, osId: string) {
  await tx.osMaterial.updateMany({
    where: { ordemServicoId: osId, estadoSeparacao: "DEVOLVIDO", consumidoEm: null },
    data: { estadoSeparacao: null, quantidadeSeparada: 0, quantidadeDevolvida: 0, separadoEm: null, separadoPorId: null, devolvidoEm: null, devolvidoPorId: null },
  });
}

/* ───────── Fila "A separar" ───────── */
export interface OsNaFila {
  id: string; numero: string; chamadoNumero: string | null; status: string; descricao: string; previsaoConclusao: Date | null; criadoEm: Date;
  cliente: string; unidade: string | null;
  /** Quantos materiais ainda têm o que separar, de quantos físicos */
  aSeparar: number; total: number; parciais: number;
  /** Os primeiros que faltam (para a lista bater o olho) */
  faltam: { descricao: string; falta: number; unidade: string }[];
  /** Há mais produtos a separar além dos listados em `faltam` */
  maisFaltam: boolean;
}

/**
 * Toda OS viva com material (produto) ainda não separado por inteiro entra sozinha; sai quando tudo foi separado.
 * Ordem: previsão mais próxima primeiro (sem previsão por último), depois a mais antiga.
 */
export async function filaSeparacao(empresaId: string, escopo: Prisma.OrdemServicoWhereInput = {}): Promise<OsNaFila[]> {
  const materiais = await prisma.osMaterial.findMany({
    // ES-02: `escopo` = filtroOrdens da pessoa ("Ver só os próprios"), o mesmo que a rota da OS aplica
    where: { ordemServico: { empresaId, status: { notIn: [...STATUS_FORA_DA_FILA] }, AND: [escopo] }, produtoId: { not: null }, quantidade: { gt: 0 }, OR: [{ estadoSeparacao: null }, { estadoSeparacao: "SEPARADO" }] },
    select: {
      id: true, produtoId: true, descricao: true, unidade: true, quantidade: true, quantidadeSeparada: true, estadoSeparacao: true, ordem: true,
      ordemServico: { select: { id: true, numero: true, chamadoNumero: true, status: true, descricao: true, previsaoConclusao: true, criadoEm: true, cliente: { select: { nome: true, nomeFantasia: true } }, unidade: { select: { nome: true } } } },
    },
    orderBy: [{ ordemServicoId: "asc" }, { ordem: "asc" }, { id: "asc" }],
  });
  const porOs = new Map<string, OsNaFila>();
  const pendentes = new Map<string, MaterialSeparavel[]>();
  for (const m of materiais) {
    const s = paraSeparavel(m);
    const os = m.ordemServico;
    const linha = porOs.get(os.id) ?? {
      id: os.id, numero: os.numero, chamadoNumero: os.chamadoNumero, status: os.status, descricao: os.descricao, previsaoConclusao: os.previsaoConclusao, criadoEm: os.criadoEm,
      cliente: os.cliente.nomeFantasia || os.cliente.nome, unidade: os.unidade?.nome ?? null, aSeparar: 0, total: 0, parciais: 0, faltam: [], maisFaltam: false,
    };
    linha.total++;
    if (precisaSeparar(s)) {
      linha.aSeparar++;
      if (s.quantidadeSeparada > 0) linha.parciais++;
      pendentes.set(os.id, [...(pendentes.get(os.id) ?? []), s]);
    }
    porOs.set(os.id, linha);
  }
  for (const [id, ms] of pendentes) {
    const faltam = faltaPorProduto(ms);
    Object.assign(porOs.get(id)!, { faltam: faltam.slice(0, 3), maisFaltam: faltam.length > 3 });
  }
  return [...porOs.values()].filter((o) => o.aSeparar > 0).sort((a, b) => {
    const pa = a.previsaoConclusao?.getTime() ?? Infinity, pb = b.previsaoConclusao?.getTime() ?? Infinity;
    return pa - pb || a.criadoEm.getTime() - b.criadoEm.getTime() || a.numero.localeCompare(b.numero);
  });
}

/** Quantas OS estão na fila (o sino de quem tem "Estoque › Separar material"). */
export async function contarFilaSeparacao(empresaId: string, escopo: Prisma.OrdemServicoWhereInput = {}): Promise<number> {
  return (await filaSeparacao(empresaId, escopo)).length;
}

/* ───────── Materiais de uma OS ───────── */
export interface SeparacaoDaOs {
  os: { id: string; numero: string; chamadoNumero: string | null; status: string; descricao: string; previsaoConclusao: string | null; cliente: string; unidade: string | null };
  /** O nome do local principal ("Almoxarifado", "Depósito"…) */
  local: string;
  materiais: MaterialSeparacaoTela[];
  resumo: ReturnType<typeof resumoSeparacao>;
  /** QA-38: produtos do catálogo nos itens da OS, ainda sem material (lançados antes de entrarem na separação) */
  produtosFora: ProdutoForaDaSeparacao[];
}

/** null = OS não é da empresa (a rota responde 404). */
export async function separacaoDaOs(empresaId: string, osId: string): Promise<SeparacaoDaOs | null> {
  const os = await prisma.ordemServico.findFirst({
    where: { id: osId, empresaId },
    select: { id: true, numero: true, chamadoNumero: true, status: true, descricao: true, previsaoConclusao: true, cliente: { select: { nome: true, nomeFantasia: true } }, unidade: { select: { nome: true } } },
  });
  if (!os) return null;
  const cancelada = os.status === "CANCELADA";
  const [linhas, produtos] = await Promise.all([
    prisma.osMaterial.findMany({ where: { ordemServicoId: osId, quantidade: { gt: 0 } }, select: SELECT_MATERIAL }),
    prisma.osItemOrcamento.findMany({
      where: { ordemServicoId: osId, tipo: "PRODUTO", produtoId: { not: null }, materialId: null, materialCampoId: null, materiais: { none: {} } },
      orderBy: [{ ordem: "asc" }, { id: "asc" }],
      select: { id: true, tipo: true, produtoId: true, materialId: true, materialCampoId: true, descricao: true, quantidade: true, produto: { select: { controlaEstoque: true, unidade: true } } },
    }),
  ]);
  // A separação sai do local principal: o que está num veículo ou em outro local não está à mão de quem separa
  const [locais, nomes] = await Promise.all([saldosPorLocal(empresaId, [...new Set(linhas.flatMap((l) => (l.produtoId ? [l.produtoId] : [])))]), nomesDosLocais(empresaId)]);
  const noPrincipal = (id: string | null) => (id ? locais.get(id)?.[0]?.quantidade ?? undefined : undefined);
  const materiais = linhas.sort(ordemMaterial).map((m) => materialParaTela(m, cancelada, noPrincipal(m.produtoId)));
  return {
    os: { id: os.id, numero: os.numero, chamadoNumero: os.chamadoNumero, status: os.status, descricao: os.descricao, previsaoConclusao: os.previsaoConclusao?.toISOString() ?? null, cliente: os.cliente.nomeFantasia || os.cliente.nome, unidade: os.unidade?.nome ?? null },
    local: nomes.de(null), materiais, resumo: resumoSeparacao(materiais, cancelada), produtosFora: produtosForaDaSeparacao(produtos),
  };
}

/* ───────── Separar / desfazer ───────── */
export interface ResultadoSeparacao { separacao: SeparacaoDaOs; avisos: string[]; movimentos: number }

/**
 * Leva cada material ao alvo informado, na MESMA transação: a RESERVA (ou o estorno) no razão — `movimentar` da E1
 * tranca a linha do produto (UPDATE … saldo + 0 = FOR UPDATE): duas separações simultâneas do mesmo produto entram
 * em fila e nenhuma reserva se perde — e o estado por material (quantidade separada, quem, quando). Saldo que não
 * cobre NÃO trava: a reserva é feita e volta um aviso (coerente com a E1). Material de outra OS/empresa = recusado.
 * null = OS não é da empresa.
 */
export async function separarMateriais(empresaId: string, osId: string, usuarioId: string, alvos: { id: string; quantidade: number }[]): Promise<ResultadoSeparacao | null> {
  const feito = await prisma.$transaction((tx) => separarNaTransacao(tx, empresaId, osId, usuarioId, alvos));
  if (!feito) return null;
  const separacao = (await separacaoDaOs(empresaId, osId))!;
  return { separacao, ...feito };
}

/**
 * Trava os materiais da OS até o fim da transação, ANTES de ler o que já foi separado, consumido ou devolvido: dois
 * cliques ao mesmo tempo não lançam a mesma quantidade duas vezes no razão (o segundo lê o que o primeiro gravou).
 */
export async function travarMateriais(tx: Prisma.TransactionClient, osId: string) {
  await tx.$queryRaw`SELECT id FROM os_materiais WHERE ordem_servico_id = ${osId} ORDER BY id FOR NO KEY UPDATE`;
}

/**
 * A separação dentro da transação de quem chama (Projetos O-3: a reserva para a obra cria o material na OS e separa na
 * MESMA transação). As mesmas regras de `separarMateriais`. null = OS não é da empresa.
 */
export async function separarNaTransacao(tx: Prisma.TransactionClient, empresaId: string, osId: string, usuarioId: string, alvos: { id: string; quantidade: number }[]): Promise<{ avisos: string[]; movimentos: number } | null> {
  const ids = alvos.map((a) => a.id);
  if (new Set(ids).size !== ids.length) throw new ErroSeparacao("Material repetido no pedido.");
  {
    const os = await tx.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { id: true, numero: true, chamadoNumero: true } });
    if (!os) return null;
    await travarMateriais(tx, osId);
    const materiais = await tx.osMaterial.findMany({ where: { id: { in: ids }, ordemServicoId: osId }, select: SELECT_MATERIAL });
    if (materiais.length !== ids.length) throw new ErroSeparacao("Material não pertence a esta OS.");
    const alvoDe = new Map(alvos.map((a) => [a.id, a.quantidade]));
    const avisos: string[] = [];
    const feitos: string[] = [];
    let movimentos = 0;
    const agora = new Date();
    // Lacunas de Compras e Estoque: a empresa que bloqueia saída sem estoque não separa além do saldo
    const bloquearNegativo = await bloqueiaSaidaSemEstoque(empresaId, tx);
    // Ordem fixa (produto, id): duas separações com os mesmos produtos trancam na mesma ordem — sem deadlock
    for (const m of [...materiais].sort((a, b) => (a.produtoId ?? "").localeCompare(b.produtoId ?? "") || a.id.localeCompare(b.id))) {
      const plano = planoSeparacao(paraSeparavel(m), alvoDe.get(m.id)!);
      if (!plano.ok) throw new ErroSeparacao(`${m.descricao}: ${plano.erro}`);
      if (plano.delta === 0 && plano.estado === m.estadoSeparacao) continue;
      if (plano.delta !== 0) {
        const r = await movimentar({
          empresaId, produtoId: m.produtoId!, operacao: plano.delta < 0 ? "RESERVA" : "ESTORNO_RESERVA", valor: Math.abs(plano.delta), usuarioId, refId: osId,
          observacao: `${plano.delta < 0 ? "Separação" : "Separação desfeita"} — ${rotuloDaOs(os.chamadoNumero ?? os.numero)} · ${m.descricao}`,
          bloquearNegativo,
        }, tx).catch((e) => { throw e instanceof ErroEstoque ? new ErroSeparacao(`${m.descricao}: ${e.message}`) : e; });
        movimentos++;
        if (r.aviso) avisos.push(`${m.descricao}: ${r.aviso}`);
      }
      await tx.osMaterial.update({
        where: { id: m.id },
        data: { quantidadeSeparada: plano.quantidadeSeparada, estadoSeparacao: plano.estado, separadoEm: plano.estado ? agora : null, separadoPorId: plano.estado ? usuarioId : null },
      });
      feitos.push(`${m.descricao}: ${plano.quantidadeSeparada} ${m.unidade}${plano.quantidadeSeparada < arred(Number(m.quantidade)) ? ` de ${arred(Number(m.quantidade))}` : ""}`);
    }
    if (feitos.length) {
      const desfez = alvos.every((a) => a.quantidade === 0);
      await tx.osHistorico.create({ data: { ordemServicoId: osId, usuarioId, acao: desfez ? "Separação de material desfeita" : "Material separado", detalhes: feitos.join("; ").slice(0, 1000) } });
    }
    return { avisos, movimentos };
  }
}

/** Há material separado (reservado) ou consumido (baixado) neste item da OS? Editar/apagar o item apagaria o snapshot e deixaria o razão órfão. */
export async function itemTemMaterialSeparado(itemId: string): Promise<boolean> {
  return (await prisma.osMaterial.count({ where: { osItemId: itemId, OR: [{ quantidadeSeparada: { gt: 0 } }, { quantidadeConsumida: { gt: 0 } }, { quantidadeDevolvida: { gt: 0 } }] } })) > 0;
}
export const ERRO_ITEM_SEPARADO = "Há material separado ou consumido para este item: desfaça a separação/consumo antes de alterar.";
