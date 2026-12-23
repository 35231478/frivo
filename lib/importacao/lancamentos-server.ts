/**
 * Importar receitas e despesas numa planilha só — o servidor: os contextos dos dois lados (só o que a pessoa pode
 * lançar), a conferência, os cadastros que nascem junto (categoria, centro, cliente, fornecedor) e a gravação, linha a
 * linha, pelo caminho da Nova receita e da Nova despesa. Tudo da empresa da sessão, e um lote só (com desfazer).
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { Tabela } from "@/lib/folha/planilha";
import { pode, type Permissoes } from "@/lib/permissoes";
import { CADASTROS, type Requisito } from "@/lib/cadastros/registro";
import { REGRAS, type Ator } from "@/lib/cadastros/especificos";
import { formatarDocumento, tipoDocumento } from "@/lib/documento";
import { padronizarNome } from "@/lib/texto/normalizar";
import { faltandoNoCliente, SELECT_PREFERENCIAS_CLIENTE, CAMPOS_OBRIGATORIOS_CLIENTE } from "@/lib/clientes/campos-obrigatorios";
import { clienteComMesmoDocumento } from "@/lib/clientes/documento-server";
import { registrarAlteracaoClienteFora } from "@/lib/clientes/alteracoes-server";
import { criarCategoria } from "@/lib/financeiro/plano-categorias-server";
import { ErroRefEmpresa } from "@/lib/ref-empresa";
import { analisar, mapearCabecalho, type Analise, type ContextoImportacao, type Ligacoes, type LinhaAnalisada, type OpcaoRef } from "@/lib/importacao/motor";
import { ErroLinha } from "@/lib/importacao/erro-linha";
import { carregarContextoReceitas, gravarReceita } from "@/lib/importacao/receitas-server";
import { carregarContextoDespesas, gravarDespesa } from "@/lib/importacao/despesas-server";
import {
  COLUNAS_LANCAMENTOS, comNovos, defLancamentos, ehVirtual, ENTIDADE_LANCAMENTOS, escolhidos, inexistentesDaPlanilha, leituraSugerida, tipoDaLinhaLida, totaisDaPlanilha,
  type CadastrosNovos, type ContextosLancamentos, type Criar, type Leitura, type PreviaLancamentos, type SemCriar, type TipoLancamento,
} from "@/lib/importacao/lancamentos";

export interface QuemImporta extends Ator { role?: string; permissoes: Permissoes }
const tem = (q: QuemImporta, r: Requisito) => !r || r.some(([m, a]) => pode(q.permissoes, m, a, q.role));
export const podeLancar = (q: QuemImporta, t: TipoLancamento) => tem(q, [["financeiro", t === "RECEITA" ? "contasReceber" : "fluxoCaixa"]]);

/** Os dois lados da empresa; o lado que a pessoa não pode lançar nem é carregado */
async function contextos(q: QuemImporta): Promise<ContextosLancamentos> {
  const lado = async (carregar: typeof carregarContextoReceitas): Promise<ContextoImportacao> => {
    const existentes = new Map<string, string>(), refs: Record<string, OpcaoRef[]> = {}, mapas: Record<string, Map<string, string>> = {};
    await carregar(q.empresaId, existentes, refs, mapas);
    return { existentes, refs, mapas, podeAtualizar: false };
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
  const faltam = inexistentesDaPlanilha(crua.linhas, leitura, ctx);
  const marcados = escolhidos(faltam, p.criar);
  // Sem o poder de cadastrar, marcar não cria
  const novos: CadastrosNovos = {
    categorias: semCriar.categorias ? [] : marcados.categorias, centros: semCriar.centros ? [] : marcados.centros,
    pessoas: marcados.pessoas.filter((x) => !(x.tipo === "RECEITA" ? semCriar.clientes : semCriar.fornecedores)),
  };
  const algum = novos.categorias.length || novos.centros.length || novos.pessoas.length;
  const analise = algum ? analisar(p.tabela, defLancamentos(leitura, comNovos(ctx, novos), contaId), { existentes: new Map(), refs: {}, podeAtualizar: false }, p.ligacoes) : crua;
  return {
    contaId, analise, leitura, novos,
    previa: {
      leitura, faltam, semCriar, contas,
      linhas: analise.linhas.map((l) => ({ linha: l.linha, status: l.status, rotulo: l.rotulo, erros: l.erros, valores: l.valores, tipo: tipoDaLinhaLida(l, leitura) })),
      resumo: analise.resumo, totais: totaisDaPlanilha(analise.linhas), colunasIgnoradas: analise.colunasIgnoradas, colunas: analise.colunas,
      precisaDeConta: analise.linhas.some((l) => !l.valores.conta_financeira?.trim()),
    },
  };
}

/** Cria o cliente com o que a planilha traz (nome e documento); o resto se completa na ficha */
async function criarCliente(q: QuemImporta, nome: string, documento: string): Promise<string> {
  const ja = await clienteComMesmoDocumento(q.empresaId, documento);
  if (ja) return ja.id;
  const c = await prisma.cliente.create({
    data: { empresaId: q.empresaId, nome: padronizarNome(nome), cpfCnpj: formatarDocumento(documento), tipoPessoa: tipoDocumento(documento) === "cpf" ? "FISICA" : "JURIDICA" },
  });
  await registrarAlteracaoClienteFora(c.id, "CRIADO", { empresaId: q.empresaId, usuarioId: q.id, usuarioNome: q.nome }, null, c);
  return c.id;
}

/** Os cadastros que as linhas válidas usam nascem agora: id de mentira → id de verdade, ou o motivo de não ter nascido */
async function criarCadastros(q: QuemImporta, novos: CadastrosNovos, usados: Set<string>) {
  const ids = new Map<string, string>(), falhas = new Map<string, string>(), feitos = { categorias: 0, centros: 0, clientes: 0, fornecedores: 0 };
  const um = async (idVirtual: string, o: keyof typeof feitos, criar: () => Promise<string>) => {
    if (!usados.has(idVirtual)) return;
    try { ids.set(idVirtual, await criar()); feitos[o]++; } catch (e) { falhas.set(idVirtual, e instanceof Error && !(e instanceof Prisma.PrismaClientKnownRequestError) ? e.message : "Não foi possível criar o cadastro."); }
  };
  const pelaRegra = async (cadastro: "centros-custo" | "fornecedores", dados: Record<string, unknown>) => {
    const r = await REGRAS[cadastro]!.criar!(dados, q);
    if (!r.ok) throw new Error(r.erro);
    return String(r.item.id);
  };
  for (const c of novos.categorias) await um(c.idVirtual, "categorias", async () => (await criarCategoria(q.empresaId, { nome: c.nome, tipo: c.tipo, grupo: false, grupoId: null, codigo: null } as Parameters<typeof criarCategoria>[1])).id);
  for (const c of novos.centros) await um(c.idVirtual, "centros", () => pelaRegra("centros-custo", { nome: c.nome }));
  for (const p of novos.pessoas)
    await um(p.idVirtual, p.tipo === "RECEITA" ? "clientes" : "fornecedores", () => (p.tipo === "RECEITA" ? criarCliente(q, p.nome, p.documento!)
      : pelaRegra("fornecedores", { nome: padronizarNome(p.nome), documento: p.documento ? formatarDocumento(p.documento) : null })));
  return { ids, falhas, feitos };
}

export interface ResultadoLancamentos {
  receitas: number; despesas: number; baixados: number; comErro: number;
  erros: Pick<LinhaAnalisada, "linha" | "rotulo" | "erros" | "valores">[];
  criados: { categorias: number; centros: number; clientes: number; fornecedores: number };
  loteId: string | null;
}

/**
 * Grava as linhas válidas, uma por vez (cada uma espera a numeração da empresa). A linha que falhar vira erro e as
 * outras seguem; os cadastros novos nascem antes, só os que alguma linha válida usa.
 */
export async function gravarLancamentos(q: QuemImporta, c: Conferencia, arquivo: string): Promise<ResultadoLancamentos> {
  const gravar = c.analise.linhas.filter((l) => l.status === "criar");
  const usados = new Set(gravar.flatMap((l) => Object.values(l.dados ?? {}).filter(ehVirtual)));
  const { ids, falhas, feitos } = await criarCadastros(q, c.novos, usados);
  const res: ResultadoLancamentos = { receitas: 0, despesas: 0, baixados: 0, comErro: 0, criados: feitos, loteId: null,
    erros: c.analise.linhas.filter((l) => l.status === "erro").map(({ linha, rotulo, erros, valores }) => ({ linha, rotulo, erros, valores })) };
  const itens: { entidade: string; registroId: string; acao: "CRIADO"; linha: number }[] = [];
  for (const l of gravar) {
    try {
      const dados = Object.fromEntries(Object.entries(l.dados ?? {}).map(([k, v]) => {
        if (!ehVirtual(v)) return [k, v];
        const falha = falhas.get(v);
        if (falha) throw new ErroLinha(falha);
        return [k, ids.get(v)];
      }));
      if (dados.tipo === "RECEITA") {
        const r = await gravarReceita(l, dados, q.empresaId, q.id, arquivo);
        res.receitas++; if (r.recebida) res.baixados++;
        itens.push({ entidade: "receitas", registroId: r.id, acao: "CRIADO", linha: l.linha });
      } else {
        const r = await gravarDespesa(l, dados, q.empresaId, q.id);
        res.despesas++; if (r.paga) res.baixados++;
        itens.push({ entidade: "despesas", registroId: r.id, acao: "CRIADO", linha: l.linha });
      }
    } catch (e) {
      const dito = e instanceof ErroLinha || e instanceof ErroRefEmpresa || (e instanceof Error && e.name === "ErroConta");
      if (!dito) console.error("[importacao] linha não gravada", l.linha, e);
      res.erros.push({ linha: l.linha, rotulo: l.rotulo, valores: l.valores, erros: [dito ? (e as Error).message : "Não foi possível gravar esta linha."] });
    }
  }
  res.erros.sort((a, b) => a.linha - b.linha);
  res.comErro = res.erros.length;
  // O lançamento já está gravado: registrar o lote nunca derruba a importação
  try {
    const lote = await prisma.importacaoLote.create({
      data: {
        empresaId: q.empresaId, usuarioId: (await prisma.usuario.count({ where: { id: q.id, empresaId: q.empresaId } })) ? q.id : null, entidade: ENTIDADE_LANCAMENTOS,
        arquivo: arquivo.slice(0, 200) || "planilha", criados: itens.length, comErro: res.comErro,
        itens: { createMany: { data: itens.map((x) => ({ ...x, empresaId: q.empresaId })) } },
      },
      select: { id: true },
    });
    res.loteId = lote.id;
  } catch (e) { console.error("[importacao] lote não registrado", e); }
  return res;
}

/** O modelo da planilha com os nomes da empresa na aba de instruções (só o que a pessoa pode lançar) */
export async function opcoesDoModelo(q: QuemImporta): Promise<Record<string, OpcaoRef[]>> {
  const { receitas: r, despesas: d } = await contextos(q);
  const categorias = [...(r?.refs.categoria ?? []).map((o) => ({ ...o, rotulo: `${o.rotulo} (receita)` })), ...(d?.refs.categoria ?? []).map((o) => ({ ...o, rotulo: `${o.rotulo} (despesa)` }))];
  return { categoria: categorias, centro_de_custo: (r ?? d)?.refs.centro_de_custo ?? [], conta_financeira: r?.refs.conta_de_recebimento ?? d?.refs.conta_de_pagamento ?? [] };
}
