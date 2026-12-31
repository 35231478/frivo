/**
 * Importar receitas e despesas numa planilha só — o servidor: os contextos dos dois lados (só o que a pessoa pode
 * lançar), a conferência, os cadastros que nascem junto (categoria, centro, cliente, fornecedor) e a gravação, tudo ou
 * nada, pelo caminho da Nova receita e da Nova despesa. Tudo da empresa da sessão, e um lote só (com desfazer).
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { Tabela } from "@/lib/folha/planilha";
import { pode, type Acao, type Permissoes } from "@/lib/permissoes";
import { CADASTROS, type Requisito } from "@/lib/cadastros/registro";
import { REGRAS, type Ator } from "@/lib/cadastros/especificos";
import { formatarDocumento, tipoDocumento } from "@/lib/documento";
import { padronizarNome } from "@/lib/texto/normalizar";
import { faltandoNoCliente, SELECT_PREFERENCIAS_CLIENTE, CAMPOS_OBRIGATORIOS_CLIENTE } from "@/lib/clientes/campos-obrigatorios";
import { clienteComMesmoDocumento } from "@/lib/clientes/documento-server";
import { registrarAlteracaoClienteFora } from "@/lib/clientes/alteracoes-server";
import { criarCategoria } from "@/lib/financeiro/plano-categorias-server";
import { analisar, mapearCabecalho, type Analise, type ContextoImportacao, type Ligacoes, type LinhaAnalisada, type OpcaoRef } from "@/lib/importacao/motor";
import { avisarMesFechado } from "@/lib/importacao/mes-fechado-server";
import { baixasSemSaldo } from "@/lib/importacao/ja-lancada";
import { MSG_NADA_GRAVADO, textoComErros } from "@/lib/importacao/erro-linha";
import { ErroGravacao, motivoDaFalha, TEMPO_GRAVACAO_MS, transacaoEncerrada } from "@/lib/importacao/servidor";
import { reservarNumeros } from "@/lib/numeracao-server";
import { podePerfilFornecedor } from "@/lib/clientes/perfis";
import { carregarContextoReceitas, gravarReceita, prepararReceitas } from "@/lib/importacao/receitas-server";
import { carregarContextoDespesas, gravarDespesa, prepararDespesas } from "@/lib/importacao/despesas-server";
import {
  COLUNAS_LANCAMENTOS, comNovos, defLancamentos, ehVirtual, ENTIDADE_LANCAMENTOS, escolhidos, inexistentesDaPlanilha, leituraSugerida, tipoDaLinhaLida, totaisDaPlanilha,
  type CadastrosNovos, type ContextosLancamentos, type Criar, type Leitura, type PreviaLancamentos, type SemCriar, type TipoLancamento,
} from "@/lib/importacao/lancamentos";

export interface QuemImporta extends Ator { role?: string; permissoes: Permissoes }
const permiteA = (q: QuemImporta) => (m: string, a: Acao) => pode(q.permissoes, m, a, q.role);
const tem = (q: QuemImporta, r: Requisito) => !r || r.some(([m, a]) => pode(q.permissoes, m, a, q.role));
export const podeLancar = (q: QuemImporta, t: TipoLancamento) => tem(q, [["financeiro", t === "RECEITA" ? "contasReceber" : "fluxoCaixa"]]);

/** Os dois lados da empresa; o lado que a pessoa não pode lançar nem é carregado */
async function contextos(q: QuemImporta): Promise<ContextosLancamentos> {
  const lado = async (carregar: typeof carregarContextoReceitas): Promise<ContextoImportacao> => {
    const existentes = new Map<string, string>(), refs: Record<string, OpcaoRef[]> = {}, mapas: Record<string, Map<string, string>> = {};
    const contas = await carregar(q.empresaId, existentes, refs, mapas, permiteA(q));
    return { existentes, refs, mapas, contas, podeAtualizar: false };
  };
  const [receitas, despesas] = await Promise.all([
    podeLancar(q, "RECEITA") ? lado(carregarContextoReceitas) : undefined, podeLancar(q, "DESPESA") ? lado(carregarContextoDespesas) : undefined,
  ]);
  return { receitas, despesas };
}

const SEM_PERMISSAO = (o: string) => `Seu perfil não cadastra ${o}. Peça a quem configura a empresa.`;
async function motivosSemCriar(q: QuemImporta): Promise<SemCriar> {
  const cfg = await prisma.configuracao.findUnique({ where: { empresaId: q.empresaId }, select: { clienteExigirUnidade: true, ...SELECT_PREFERENCIAS_CLIENTE } });
  const exige: string[] = Object.keys(faltandoNoCliente(cfg, {})).map((c) => CAMPOS_OBRIGATORIOS_CLIENTE.find((x) => x.campo === c)!.rotulo);
  if (cfg?.clienteExigirUnidade) exige.push("endereço");
  return {
    categorias: tem(q, CADASTROS["categorias-financeiras"].permissoes.criar) ? null : SEM_PERMISSAO("categorias"),
    centros: tem(q, CADASTROS["centros-custo"].permissoes.criar) ? null : SEM_PERMISSAO("centros de custo"),
    clientes: !tem(q, [["clientes", "criar"]]) ? SEM_PERMISSAO("clientes")
      : exige.length ? `A empresa exige ${exige.join(", ")} no cadastro do cliente. Cadastre em Clientes antes.` : null,
    fornecedores: tem(q, CADASTROS.fornecedores.permissoes.criar) ? null : SEM_PERMISSAO("fornecedores"),
  };
}

export interface PedidoImportacao { tabela: Tabela; ligacoes?: Ligacoes; leitura: Leitura | null; criar: Criar; contaId: string | null }
interface Conferencia { contaId: string | null; analise: Analise; leitura: Leitura; novos: CadastrosNovos; previa: PreviaLancamentos }

/** A conferência da planilha: nada é gravado. O que a pessoa marcou para criar já conta como se existisse */
export async function conferirLancamentos(q: QuemImporta, p: PedidoImportacao): Promise<Conferencia> {
  const [ctx, semCriar, contas] = await Promise.all([
    contextos(q), motivosSemCriar(q),
    prisma.contaBancaria.findMany({ where: { empresaId: q.empresaId, ativo: true }, select: { id: true, nome: true, padrao: true }, orderBy: [{ padrao: "desc" }, { nome: "asc" }] }),
  ]);
  const contaId = contas.find((c) => c.id === p.contaId)?.id ?? contas.find((c) => c.padrao)?.id ?? null;
  const iCab = p.tabela.findIndex((l) => l.some((c) => c != null && String(c).trim() !== ""));
  const iValor = iCab < 0 ? undefined : mapearCabecalho(p.tabela[iCab], COLUNAS_LANCAMENTOS, p.ligacoes).mapa.get("valor");
  const leitura = p.leitura ?? (iCab < 0 ? "SINAL" : leituraSugerida(p.tabela[iCab], iValor === undefined ? [] : p.tabela.slice(iCab + 1).map((l) => l[iValor] ?? null)));

  // O que a planilha cita e não existe sai da leitura sem nada criado (a lista não muda quando a pessoa marca)
  const crua = analisar(p.tabela, defLancamentos(leitura, ctx, contaId), { existentes: new Map(), refs: {}, podeAtualizar: false }, p.ligacoes);
  const faltam = inexistentesDaPlanilha(crua.linhas.filter((l) => l.status !== "fora"), leitura, ctx);
  const marcados = escolhidos(faltam, p.criar);
  // Sem o poder de cadastrar, marcar não cria
  const novos: CadastrosNovos = {
    categorias: semCriar.categorias ? [] : marcados.categorias, centros: semCriar.centros ? [] : marcados.centros,
    pessoas: marcados.pessoas.filter((x) => !(x.tipo === "RECEITA" ? semCriar.clientes : semCriar.fornecedores)),
  };
  const algum = novos.categorias.length || novos.centros.length || novos.pessoas.length;
  const lida = algum ? analisar(p.tabela, defLancamentos(leitura, comNovos(ctx, novos), contaId), { existentes: new Map(), refs: {}, podeAtualizar: false }, p.ligacoes) : crua;
  const { analise, mesesFechados } = await avisarMesFechado(q.empresaId, lida);
  return {
    contaId, analise, leitura, novos,
    previa: {
      leitura, faltam, semCriar, contas, mesesFechados,
      linhas: analise.linhas.map((l) => ({ linha: l.linha, status: l.status, rotulo: l.rotulo, erros: l.erros, ...(l.avisos?.length && { avisos: l.avisos }), valores: l.valores, tipo: tipoDaLinhaLida(l, leitura) })),
      resumo: analise.resumo, totais: totaisDaPlanilha(analise.linhas), colunasIgnoradas: analise.colunasIgnoradas, colunas: analise.colunas,
      semSaldo: baixasSemSaldo(analise.linhas, (ctx.receitas ?? ctx.despesas)?.contas?.semSaldoInicial),
      precisaDeConta: analise.linhas.some((l) => l.status !== "fora" && !l.valores.conta_financeira?.trim()),
    },
  };
}

/** Cria o cliente com o que a planilha traz (nome e documento); o resto se completa na ficha */
async function criarCliente(q: QuemImporta, nome: string, documento: string): Promise<{ id: string; novo: boolean }> {
  const ja = await clienteComMesmoDocumento(q.empresaId, documento);
  if (ja) return { id: ja.id, novo: false };
  const c = await prisma.cliente.create({
    data: { empresaId: q.empresaId, nome: padronizarNome(nome), cpfCnpj: formatarDocumento(documento), tipoPessoa: tipoDocumento(documento) === "cpf" ? "FISICA" : "JURIDICA" },
  });
  await registrarAlteracaoClienteFora(c.id, "CRIADO", { empresaId: q.empresaId, usuarioId: q.id, usuarioNome: q.nome }, null, c);
  return { id: c.id, novo: true };
}

/** Os cadastros que a planilha usa nascem antes da gravação: id de mentira → id de verdade. `desfazer` tira os que nasceram agora */
async function criarCadastros(q: QuemImporta, novos: CadastrosNovos, usados: Set<string>) {
  const ids = new Map<string, string>(), feitos = { categorias: 0, centros: 0, clientes: 0, fornecedores: 0 };
  const nascidos: { o: keyof typeof feitos; id: string }[] = [];
  const desfazer = async () => {
    const de = (o: keyof typeof feitos) => ({ where: { empresaId: q.empresaId, id: { in: nascidos.filter((x) => x.o === o).map((x) => x.id) } } });
    await prisma.$transaction([prisma.categoriaFinanceira.deleteMany(de("categorias")), prisma.centroCusto.deleteMany(de("centros")), prisma.cliente.deleteMany(de("clientes")), prisma.fornecedor.deleteMany(de("fornecedores"))])
      .catch((e) => console.error("[importacao] cadastros novos não desfeitos", e));
  };
  const um = async (idVirtual: string, nome: string | null, o: keyof typeof feitos, criar: () => Promise<{ id: string; novo?: boolean }>) => {
    if (!usados.has(idVirtual)) return;
    try {
      const r = await criar();
      ids.set(idVirtual, r.id);
      if (r.novo !== false) { feitos[o]++; nascidos.push({ o, id: r.id }); }
    } catch (e) {
      await desfazer();
      const dito = e instanceof Error && !(e instanceof Prisma.PrismaClientKnownRequestError);
      if (!dito) console.error("[importacao] cadastro novo não criado", { o }, e);
      throw new ErroGravacao(`${nome ? `${nome}: ` : ""}${dito ? (e as Error).message : "não foi possível criar o cadastro."} ${MSG_NADA_GRAVADO}`);
    }
  };
  const pelaRegra = async (cadastro: "centros-custo" | "fornecedores", dados: Record<string, unknown>) => {
    const r = await REGRAS[cadastro]!.criar!(dados, q);
    if (!r.ok) throw new Error(r.erro);
    return { id: String(r.item.id) };
  };
  for (const c of novos.categorias) await um(c.idVirtual, c.nome, "categorias", () => criarCategoria(q.empresaId, { nome: c.nome, tipo: c.tipo, grupo: false, grupoId: null, codigo: null } as Parameters<typeof criarCategoria>[1]));
  for (const c of novos.centros) await um(c.idVirtual, c.nome, "centros", () => pelaRegra("centros-custo", { nome: c.nome }));
  for (const p of novos.pessoas)
    await um(p.idVirtual, p.nome, p.tipo === "RECEITA" ? "clientes" : "fornecedores", () => (p.tipo === "RECEITA" ? criarCliente(q, p.nome, p.documento!)
      : pelaRegra("fornecedores", { nome: padronizarNome(p.nome), documento: p.documento ? formatarDocumento(p.documento) : null })));
  return { ids, feitos, desfazer };
}

export interface ResultadoLancamentos {
  receitas: number; despesas: number; baixados: number;
  criados: { categorias: number; centros: number; clientes: number; fornecedores: number };
  loteId: string;
}

/**
 * Grava a planilha inteira ou nada, como as outras (lib/importacao/servidor): com uma linha em erro, recusa antes de
 * começar; se uma falhar ao gravar, a transação volta, os cadastros novos saem e o erro diz qual linha foi. O lote
 * (com o desfazer) nasce na mesma transação. `inicio`: quando o pedido chegou (a leitura e a conferência contam).
 */
export async function gravarLancamentos(q: QuemImporta, c: Conferencia, arquivo: string, inicio = Date.now()): Promise<ResultadoLancamentos> {
  if (c.analise.resumo.erros > 0) throw new ErroGravacao(textoComErros(c.analise.resumo.erros));
  const gravar = c.analise.linhas.filter((l) => l.status === "criar");
  const usados = new Set(gravar.flatMap((l) => Object.values(l.dados ?? {}).filter(ehVirtual)));
  const { ids, feitos, desfazer } = await criarCadastros(q, c.novos, usados);
  const linhas = gravar.map((l) => ({ l, dados: Object.fromEntries(Object.entries(l.dados ?? {}).map(([k, v]) => [k, ehVirtual(v) ? ids.get(v) : v])) as Record<string, unknown> }));
  const nReceitas = linhas.filter((x) => x.dados.tipo === "RECEITA").length;
  const permitido = permiteA(q);
  const marcar = { usuarioId: q.id, usuarioNome: q.nome, podeFornecedor: podePerfilFornecedor(permitido), podeCliente: permitido("clientes", "criar") };
  try {
    // CR- e CP- são reservados antes, numa transação curta: segurar a numeração até o fim travaria quem lança conta na tela
    const numeros = await prisma.$transaction(async (tx) => ({
      receitas: await reservarNumeros(tx, q.empresaId, "conta_receber", nReceitas), despesas: await reservarNumeros(tx, q.empresaId, "conta_pagar", linhas.length - nReceitas),
    }), { timeout: 20_000 });
    return await prisma.$transaction(async (tx) => {
      // Duas importações da mesma empresa ao mesmo tempo: a segunda espera e enxerga o que a primeira gravou
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`importacao:${q.empresaId}`}))`;
      const base = { empresaId: q.empresaId, usuarioId: q.id, marcar, vistas: c.analise.contasVistas };
      const receitas = nReceitas ? await prepararReceitas(tx, { ...base, numeros: numeros.receitas, arquivo }) : null;
      const despesas = nReceitas < linhas.length ? await prepararDespesas(tx, { ...base, numeros: numeros.despesas }) : null;
      const res = { receitas: 0, despesas: 0, baixados: 0, criados: feitos };
      const itens: { entidade: string; registroId: string; acao: "CRIADO"; linha: number }[] = [];
      for (const { l, dados } of linhas) {
        try {
          if (dados.tipo === "RECEITA") {
            const r = await gravarReceita(tx, l, dados, receitas!);
            res.receitas++; if (r.recebida) res.baixados++;
            itens.push({ entidade: "receitas", registroId: r.id, acao: "CRIADO", linha: l.linha });
          } else {
            const r = await gravarDespesa(tx, l, dados, despesas!);
            res.despesas++; if (r.paga) res.baixados++;
            itens.push({ entidade: "despesas", registroId: r.id, acao: "CRIADO", linha: l.linha });
          }
        } catch (e) {
          if (transacaoEncerrada(e)) throw e;
          const motivo = motivoDaFalha(e, dados.tipo === "RECEITA" ? "receitas" : "despesas");
          console.error("[importacao] linha não gravada", { linha: l.linha }, e);
          throw new ErroGravacao(`Linha ${l.linha}${l.rotulo ? ` (${l.rotulo})` : ""}: ${motivo} ${MSG_NADA_GRAVADO}`, l, motivo);
        }
      }
      const lote = await tx.importacaoLote.create({
        data: {
          empresaId: q.empresaId, usuarioId: (await tx.usuario.count({ where: { id: q.id, empresaId: q.empresaId } })) ? q.id : null, entidade: ENTIDADE_LANCAMENTOS,
          arquivo: arquivo.slice(0, 200) || "planilha", criados: itens.length, comErro: 0, criadoEm: new Date(),
          itens: { createMany: { data: itens.map((x) => ({ ...x, empresaId: q.empresaId })) } },
        },
        select: { id: true },
      });
      return { ...res, loteId: lote.id };
    }, { timeout: Math.max(1_000, TEMPO_GRAVACAO_MS - (Date.now() - inicio)), maxWait: 15_000 });
  } catch (e) {
    await desfazer();
    if (e instanceof ErroGravacao) throw e;
    console.error("[importacao] nada gravado", { entidade: ENTIDADE_LANCAMENTOS, linhas: linhas.length }, e);
    throw new ErroGravacao(transacaoEncerrada(e)
      ? `A gravação não terminou a tempo. ${MSG_NADA_GRAVADO} Tente de novo ou divida a planilha em arquivos menores.`
      : `Não foi possível gravar a planilha. ${MSG_NADA_GRAVADO} Tente de novo.`);
  }
}

/** O modelo da planilha com os nomes da empresa na aba de instruções (só o que a pessoa pode lançar) */
export async function opcoesDoModelo(q: QuemImporta): Promise<Record<string, OpcaoRef[]>> {
  const { receitas: r, despesas: d } = await contextos(q);
  const categorias = [...(r?.refs.categoria ?? []).map((o) => ({ ...o, rotulo: `${o.rotulo} (receita)` })), ...(d?.refs.categoria ?? []).map((o) => ({ ...o, rotulo: `${o.rotulo} (despesa)` }))];
  return { categoria: categorias, centro_de_custo: (r ?? d)?.refs.centro_de_custo ?? [], conta_financeira: r?.refs.conta_de_recebimento ?? d?.refs.conta_de_pagamento ?? [] };
}
