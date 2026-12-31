/**
 * Importar receitas por planilha (Contas a receber, PR 9) — o servidor: o contexto da empresa (clientes, categorias de
 * receita, centros, contas, as receitas que já existem), a gravação de UMA linha pelo caminho da Nova receita e, no
 * desfazer do lote, a exclusão da receita importada que não teve movimento. Tudo da empresa da sessão.
 */
import type { Acao } from "@/lib/permissoes";
import { resolverEscolha, type MarcarSemCampo } from "@/lib/clientes/escolha-server";
import { PREFIXO_SO_FORNECEDOR } from "@/lib/clientes/escolha";
import type { FormaPagamento, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveNome, tipoChave, type LinhaAnalisada, type OpcaoRef } from "@/lib/importacao/motor";
import { mapaDeClientes } from "@/lib/clientes/sem-documento";
import { clientesPeloNome } from "@/lib/clientes/por-nome";
import { ErroLinha } from "@/lib/importacao/erro-linha";
import {
  chaveNumeroContrato, CHAVE_RECEITA, chaveCobrancaDoMes, MOTIVO_DESFAZER_IMPORTACAO, OBS_RECEBIMENTO_IMPORTADO,
} from "@/lib/importacao/receitas";
import {
  chavesDaLinha, contasParaComparar, detalheDoSaldo, indicePorChave, PAGA_EM_PARTE, parcelaDoDetalhe, type ContaLida, type ContasNoFrivo,
} from "@/lib/importacao/ja-lancada";
import { lancadasDepois } from "@/lib/importacao/contas-iguais";
import { saldoDaConta } from "@/lib/financeiro/parcelas";
import { categoriaParaGravar, centroCustoParaGravar, contaBancariaParaGravar } from "@/lib/ref-empresa";
import { criarReceita } from "@/lib/financeiro/nova-receita-server";
import { registrarRecebimento } from "@/lib/financeiro/parcelas-server";
import { motivoSemConta } from "@/lib/financeiro/conta-obrigatoria";
import { estornarRecebimento } from "@/lib/financeiro/perda-estorno-server";
import { motivoNaoExcluir } from "@/lib/financeiro/conta-receber-gestao";
import { excluirContaReceber } from "@/lib/financeiro/conta-receber-server";
import { ehRenegociacao } from "@/lib/financeiro/renegociacao-server";
import { recusaComo } from "@/lib/financeiro/mes-fechado-server";

type Tx = Prisma.TransactionClient;

/**
 * Nomes do cadastro → opções da planilha. Só as que servem entram nas opções; o nome repetido entre as que servem
 * fica "ambíguo" (com a dica de como escolher) e o nome que existe mas não serve fica "recusado" (com o porquê).
 */
export function porNome<T extends { id: string; nome: string; codigo?: string | null }>(
  todas: T[], serve: (x: T) => boolean, porque: (x: T) => string, comoEscolher: (xs: T[]) => string,
) {
  const validas = todas.filter(serve).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const opcoes: OpcaoRef[] = validas.map((x) => ({ valor: x.id, rotulo: x.nome, aceitos: x.codigo ? [x.codigo, `${x.codigo} ${x.nome}`] : [] }));
  const grupos = new Map<string, T[]>();
  for (const x of validas) grupos.set(chaveNome(x.nome), [...(grupos.get(chaveNome(x.nome)) ?? []), x]);
  const ambiguas = new Map([...grupos].filter(([, xs]) => xs.length > 1).map(([k, xs]) => [k, comoEscolher(xs)]));
  const recusadas = new Map<string, string>();
  for (const x of todas) {
    const k = chaveNome(x.nome);
    if (!serve(x) && !grupos.has(k) && !recusadas.has(k)) recusadas.set(k, porque(x));
  }
  return { opcoes, ambiguas, recusadas };
}

/** O contexto da planilha de receitas: tudo DA EMPRESA da sessão */
export async function carregarContextoReceitas(
  empresaId: string, existentes: Map<string, string>, refs: Record<string, OpcaoRef[]>, mapas: Record<string, Map<string, string>>,
  permitido?: (m: string, a: Acao) => boolean,
): Promise<ContasNoFrivo> {
  const [clientes, categorias, centros, contas, crs, fornecedores, contratos, cobrancas] = await Promise.all([
    prisma.cliente.findMany({ where: { empresaId }, select: { id: true, nome: true, nomeFantasia: true, cpfCnpj: true } }),
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, codigo: true, tipo: true, grupo: true, ativo: true } }),
    prisma.centroCusto.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true } }),
    prisma.contaBancaria.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true, padrao: true, saldoInicialEm: true } }),
    lerReceitas(prisma, empresaId),
    // Para dizer "é fornecedor, não cliente" quando a planilha traz o documento de quem é só fornecedor
    prisma.fornecedor.findMany({ where: { empresaId, documento: { not: null } }, select: { nome: true, documento: true } }),
    // Coluna "contrato" (virada): os contratos da empresa e as cobranças que já estão ligadas a um contrato e mês
    prisma.contrato.findMany({ where: { empresaId }, select: { id: true, numero: true, clienteId: true } }),
    prisma.contaReceber.findMany({
      // Uma conta por contrato e mês (chave única do banco, de qualquer situação, até a excluída): a que ocupa o mês barra a linha
      where: { empresaId, contratoId: { not: null }, refAno: { not: null }, refMes: { not: null } },
      select: { numero: true, contratoId: true, refAno: true, refMes: true },
    }),
  ]);
  mapas.contratos = new Map(contratos.map((c) => [chaveNumeroContrato(c.numero), c.id]));
  mapas.clienteDoContrato = new Map(contratos.map((c) => [c.id, c.clienteId]));
  mapas.numeroDoContrato = new Map(contratos.map((c) => [c.id, c.numero]));
  mapas.cobrancaDoMes = new Map(cobrancas.map((c) => [chaveCobrancaDoMes(c.contratoId!, c.refAno!, c.refMes!), c.numero]));
  mapas.fornecedoresPorDoc = new Map(fornecedores.map((f) => [String(f.documento).replace(/\D/g, ""), f.nome]));
  mapas.clientes = mapaDeClientes(clientes);
  mapas.nomesClientes = new Map(clientes.map((c) => [c.id, c.nome]));
  // Pelo nome ou nome fantasia (a planilha única, lib/importacao/lancamentos): só o que é de um cliente só
  const peloNome = clientesPeloNome(clientes);
  mapas.clientesNome = peloNome.docs;
  mapas.clientesNomeAmbiguos = peloNome.ambiguos;
  // Cadastro único, fase 2: o CPF/CNPJ de quem é só Fornecedor também casa; a linha avisa e, ao gravar, o cadastro
  // ganha a etiqueta Cliente. Só para quem pode criar cliente (conferido de novo ao gravar)
  if (permitido?.("clientes", "criar")) {
    const soFornecedor = await prisma.fornecedor.findMany({ where: { empresaId, ativo: true, clienteId: null, documento: { not: null } }, select: { id: true, nome: true, documento: true } });
    for (const f of soFornecedor) {
      const doc = (f.documento ?? "").replace(/\D/g, "");
      if (!doc || mapas.clientes.has(doc)) continue;
      mapas.clientes.set(doc, `${PREFIXO_SO_FORNECEDOR}${f.id}`);
      mapas.nomesClientes.set(`${PREFIXO_SO_FORNECEDOR}${f.id}`, f.nome);
    }
  }

  // Categoria: de receita (ou "A classificar"), ativa, e não grupo — a regra do seletor da Nova receita
  const cat = porNome(categorias, (c) => c.ativo && !c.grupo && c.tipo !== "DESPESA",
    (c) => (c.grupo ? "é um grupo: escolha uma categoria dentro dele." : c.tipo === "DESPESA" ? "é uma categoria de despesa." : "está inativa."),
    (xs) => (xs.some((x) => x.codigo) ? `Use o código: ${xs.map((x) => x.codigo).filter(Boolean).join(" ou ")}.` : "Renomeie uma delas em Financeiro › Categorias."));
  refs.categoria = cat.opcoes;
  mapas.categoriasAmbiguas = cat.ambiguas;
  mapas.categoriasRecusadas = cat.recusadas;

  const cen = porNome(centros, (c) => c.ativo, () => "está inativo.", () => "Renomeie um deles em Financeiro › Centros de custo.");
  refs.centro_de_custo = cen.opcoes;
  mapas.centrosAmbiguas = cen.ambiguas;
  mapas.centrosRecusadas = cen.recusadas;

  const cb = porNome(contas, (c) => c.ativo, () => "está inativa.", () => "Renomeie uma delas em Contas bancárias.");
  refs.conta_de_recebimento = cb.opcoes;
  mapas.contasAmbiguas = cb.ambiguas;
  mapas.contasRecusadas = cb.recusadas;
  const padrao = contas.find((c) => c.ativo && c.padrao);
  mapas.padroes = new Map(padrao ? [["conta", padrao.id]] : []);

  for (const [k, c] of indicePorChave(crs.vivas, CHAVE_RECEITA)) existentes.set(k, c.id);
  return {
    ...contasParaComparar(crs.vivas, chaveNome, CHAVE_RECEITA), tiradas: new Map([...indicePorChave(crs.tiradas, CHAVE_RECEITA)].map(([k, c]) => [k, c.numero])),
    semSaldoInicial: new Map(contas.filter((c) => !c.saldoInicialEm).map((c) => [c.id, c.nome])),
  };
}

/**
 * As receitas que já existem, de qualquer origem. `tiradas`: as que a pessoa excluiu (a que saiu pelo desfazer da
 * importação não conta: desfeita, dá para importar de novo sem aviso). Sem cliente ou sem vencimento, não há o que comparar.
 */
async function lerReceitas(db: Tx | typeof prisma, empresaId: string): Promise<{ vivas: ContaLida[]; tiradas: ContaLida[] }> {
  const select = {
    id: true, numero: true, clienteId: true, codigoReferencia: true, descricao: true, valor: true, valorRecebido: true, status: true,
    dataVencimento: true, vencimentoOriginal: true,
  } as const;
  const onde = { empresaId, dataVencimento: { not: null }, clienteId: { not: null } };
  const [vivas, tiradas, saldos] = await Promise.all([
    db.contaReceber.findMany({ where: { ...onde, excluidaEm: null }, select }),
    db.contaReceber.findMany({ where: { ...onde, excluidaEm: { not: null }, eventos: { none: { tipo: "EXCLUIDA", detalhe: { contains: MOTIVO_DESFAZER_IMPORTACAO } } } }, select }),
    db.contaReceberEvento.findMany({ where: { empresaId, tipo: "CRIADA", detalhe: { contains: PAGA_EM_PARTE } }, select: { contaReceberId: true, detalhe: true } }),
  ]);
  const parcela = new Map(saldos.map((e) => [e.contaReceberId, parcelaDoDetalhe(e.detalhe)]));
  const lida = (c: (typeof vivas)[number]): ContaLida => {
    const aberto = saldoDaConta(c);
    return {
      id: c.id, numero: c.numero, pessoa: c.clienteId, descricao: c.descricao, codigoReferencia: c.codigoReferencia, valor: Number(c.valor), aberto, parcela: parcela.get(c.id),
      vencimento: c.dataVencimento!.toISOString().slice(0, 10), vencimentoOriginal: c.vencimentoOriginal?.toISOString().slice(0, 10) ?? null,
      situacao: c.status === "CANCELADO" ? "cancelada" : aberto > 0 ? "aberta" : "baixada",
    };
  };
  return { vivas: vivas.map(lida), tiradas: tiradas.map(lida) };
}

/** O que vale para a planilha inteira: lido uma vez, e não a cada linha */
export interface PreparoReceitas {
  empresaId: string; autor: string | null; numeros: string[]; arquivo?: string;
  /** Chave → número das receitas lançadas depois da conferência da planilha */
  chaves: Map<string, string>;
  clientes: Map<string, string | null>;
  /** Quem importa pode marcar a etiqueta que falta no cadastro único */
  marcar?: MarcarSemCampo | null;
  ref: <T>(chave: string, ler: () => Promise<T>) => Promise<T>;
}
/** Lê uma vez cada categoria, centro, conta ou fornecedor citado na planilha */
export function lerUmaVez() {
  const lidos = new Map<string, Promise<unknown>>();
  return <T,>(chave: string, ler: () => Promise<T>) => {
    if (!lidos.has(chave)) lidos.set(chave, ler());
    return lidos.get(chave) as Promise<T>;
  };
}
export async function prepararReceitas(tx: Tx, p: { empresaId: string; usuarioId: string | null; numeros: string[]; arquivo?: string; marcar?: MarcarSemCampo | null; vistas?: ReadonlySet<string> }): Promise<PreparoReceitas> {
  const clientes = await tx.cliente.findMany({ where: { empresaId: p.empresaId }, select: { id: true, cpfCnpj: true } });
  // Relidas com a trava da importação: a receita lançada depois da conferência barra a linha. As que ela viu (`vistas`) já foram
  // ligadas às linhas delas: a linha igual que sobrou entra
  const { vivas } = await lerReceitas(tx, p.empresaId);
  return {
    empresaId: p.empresaId, numeros: [...p.numeros], arquivo: p.arquivo, marcar: p.marcar, ref: lerUmaVez(),
    autor: p.usuarioId && (await tx.usuario.count({ where: { id: p.usuarioId, empresaId: p.empresaId } })) ? p.usuarioId : null,
    clientes: new Map(clientes.map((c) => [c.id, c.cpfCnpj])),
    chaves: new Map([...indicePorChave(lancadasDepois(vivas, p.vistas), CHAVE_RECEITA)].map(([k, c]) => [k, c.numero])),
  };
}

interface DadosLinhaReceita {
  clienteId: string; descricao: string; valor: number; vencimento: string; competencia?: string; categoriaId?: string;
  centroCustoId?: string; contaBancariaId?: string; formaPagamento?: FormaPagamento; codigoReferencia?: string; nsu?: string;
  observacao?: string; dataRecebimento?: string; contratoId?: string; refAno?: number; refMes?: number;
  /** Paga em parte no sistema anterior: o valor inteiro da parcela (`valor` é o saldo) */
  parcela?: number;
}

/**
 * Grava UMA linha, na transação da planilha: confere de novo as referências na empresa (as mesmas funções da rota da
 * Nova receita) e que a receita não existe, e cria pelo caminho da Nova receita (criarReceita). Com data do
 * recebimento, registra o recebimento TOTAL pela função do "Informar recebimento" da linha. Não envia o e-mail de
 * confirmação.
 */
export function gravarReceita(tx: Tx, l: LinhaAnalisada, dados: Record<string, unknown>, p: PreparoReceitas) {
  // Competência em mês fechado entra (a conferência avisa); o recebimento com data nele recusa, e a planilha inteira volta
  return recusaComo((m) => new ErroLinha(m), () => gravarReceitaSemTrava(tx, l, dados, p));
}

async function gravarReceitaSemTrava(tx: Tx, l: LinhaAnalisada, dados: Record<string, unknown>, p: PreparoReceitas) {
  const d = dados as unknown as DadosLinhaReceita;
  const { empresaId, autor, arquivo, marcar } = p;
  // Cadastro único, fase 2: quem é só Fornecedor ganha a etiqueta Cliente (com a linha no Histórico) antes da receita
  if (d.clienteId.startsWith(PREFIXO_SO_FORNECEDOR)) {
    if (!marcar?.podeCliente) throw new ErroLinha("cnpj_cpf: o cadastro é só Fornecedor e falta permissão para marcar a etiqueta Cliente (Clientes › Criar).");
    const r = await resolverEscolha(tx, { empresaId, usuarioId: marcar.usuarioId, usuarioNome: marcar.usuarioNome }, "cliente", d.clienteId,
      { clienteEditar: false, clienteCriar: true, fornecedor: false });
    if (!r.ok || !r.id) throw new ErroLinha(`cnpj_cpf: ${r.ok ? "cadastro não encontrado." : r.motivo}`);
    d.clienteId = r.id;
    if (!p.clientes.has(r.id)) {
      const novo = await tx.cliente.findFirst({ where: { id: r.id, empresaId }, select: { cpfCnpj: true } });
      if (novo) p.clientes.set(r.id, novo.cpfCnpj);
    }
  }
  const cpfCnpj = p.clientes.get(d.clienteId);
  if (cpfCnpj === undefined) throw new ErroLinha("cnpj_cpf: o cliente não foi encontrado nesta empresa. Gere a prévia de novo.");
  const categoria = await p.ref(`cat:${d.categoriaId}`, () => categoriaParaGravar(d.categoriaId ?? null, empresaId, null, "RECEITA", tx));
  const centro = await p.ref(`cen:${d.centroCustoId}`, () => centroCustoParaGravar(d.centroCustoId ?? null, empresaId, null, tx));
  const conta = await p.ref(`con:${d.contaBancariaId}`, () => contaBancariaParaGravar(d.contaBancariaId ?? null, empresaId, null, tx));
  if (d.dataRecebimento && motivoSemConta("receber", conta.contaBancariaId))
    throw new ErroLinha("conta_de_recebimento: a receita já recebida precisa da conta de recebimento.");
  const ref = d.contratoId && d.refAno && d.refMes ? { contratoId: d.contratoId, refAno: d.refAno, refMes: d.refMes } : null;
  if (ref) {
    const ct = await p.ref(`ct:${ref.contratoId}`, () => tx.contrato.findFirst({ where: { id: ref.contratoId, empresaId }, select: { clienteId: true } }));
    if (!ct) throw new ErroLinha("contrato: o contrato não foi encontrado nesta empresa. Gere a prévia de novo.");
    if (ct.clienteId !== d.clienteId) throw new ErroLinha("contrato: o contrato é de outro cliente. Gere a prévia de novo.");
    // O mês do contrato que ganhou cobrança enquanto a importação rodava (a rotina ou outra linha) não ganha outra
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`receita-contrato:${empresaId}:${chaveCobrancaDoMes(ref.contratoId, ref.refAno, ref.refMes)}`}))`;
    const cobrada = await tx.contaReceber.findFirst({ where: { contratoId: ref.contratoId, refAno: ref.refAno, refMes: ref.refMes }, select: { numero: true } });
    if (cobrada) throw new ErroLinha(`contrato: o mês ${String(ref.refMes).padStart(2, "0")}/${ref.refAno} desse contrato já tem a conta ${cobrada.numero}.`);
  }
  const chave = chavesDaLinha({ ...d, pessoa: d.clienteId, codigoReferencia: d.codigoReferencia ?? null }, CHAVE_RECEITA).find((k) => p.chaves.has(k));
  if (chave) throw new ErroLinha(`Já lançada: ${p.chaves.get(chave)} (mesmo ${tipoChave(chave)}). A planilha só lança receitas novas. Gere a prévia de novo.`);
  const c = await criarReceita(tx, {
    empresaId, usuarioId: autor, numero: p.numeros.shift(), mesesAceitos: "TODOS",
    detalhe: `Importada por planilha${arquivo ? ` (${arquivo.slice(0, 120)}, linha ${l.linha})` : ` (linha ${l.linha})`}${d.parcela ? `: ${detalheDoSaldo(d.valor, d.parcela)}` : ""}`,
    entrada: {
      clienteId: d.clienteId, clienteCnpj: cpfCnpj, descricao: d.descricao, valor: d.valor,
      dataVencimento: new Date(d.vencimento), dataCompetencia: new Date(d.competencia ?? d.vencimento),
      categoriaId: categoria.categoriaId ?? null, categoria: categoria.nome ?? null, centroCustoId: centro.centroCustoId ?? null,
      contaBancariaId: conta.contaBancariaId ?? null, banco: conta.banco ?? null, formaPagamento: d.formaPagamento ?? null,
      observacao: d.observacao ?? null, codigoReferencia: d.codigoReferencia ?? null, nsu: d.nsu ?? null,
    },
  });
  if (ref) await tx.contaReceber.update({ where: { id: c.id }, data: ref });
  if (d.dataRecebimento)
    await registrarRecebimento(tx, {
      empresaId, contaId: c.id, data: new Date(d.dataRecebimento), formaPagamento: d.formaPagamento ?? null,
      contaBancariaId: conta.contaBancariaId ?? null, origem: "MANUAL", observacao: OBS_RECEBIMENTO_IMPORTADO, usuarioId: autor,
    });
  return { id: c.id, recebida: !!d.dataRecebimento, ...(ref ? { refAno: ref.refAno, refMes: ref.refMes } : {}) };
}

/* ───────────────────────── Desfazer o lote ───────────────────────── */

/** O recebimento lançado pela própria importação (o lote é registrado depois de gravar tudo) */
export const recebimentoDaImportacao = (loteEm: Date): Prisma.ContaReceberRecebimentoWhereInput =>
  ({ origem: "MANUAL", observacao: OBS_RECEBIMENTO_IMPORTADO, criadoEm: { lte: loteEm } });

/**
 * Desfaz UMA receita importada (o desfazer já conferiu que ela não teve movimento): estorna o recebimento da própria
 * importação, como o "Estornar recebimento" da linha, e exclui a conta como o Excluir da linha (some da lista e dos
 * totais; o registro e o histórico ficam). Conta lançada não se apaga. Algo fora do lugar → erro, e o desfazer
 * inteiro volta atrás.
 */
export async function excluirReceitaImportada(tx: Tx, p: { empresaId: string; contaId: string; loteEm: Date; usuarioId: string | null }) {
  const recs = await tx.contaReceberRecebimento.findMany({
    where: { empresaId: p.empresaId, contaReceberId: p.contaId, estornadoEm: null, ...recebimentoDaImportacao(p.loteEm) }, select: { id: true },
  });
  for (const r of recs)
    await estornarRecebimento(tx, { empresaId: p.empresaId, contaId: p.contaId, recebimentoId: r.id, motivo: MOTIVO_DESFAZER_IMPORTACAO, usuarioId: p.usuarioId });
  const conta = await tx.contaReceber.findFirst({ where: { id: p.contaId, empresaId: p.empresaId }, include: { notasFiscais: { select: { status: true } } } });
  if (!conta) throw new Error("A receita mudou durante o desfazer. Tente de novo.");
  // A ligação ao contrato feita pela própria planilha (coluna "contrato", sem medição) não a torna conta de contrato:
  // o desfazer a tira como tira as outras, e o mês volta a ser cobrável pelo contrato
  const ligadaPelaPlanilha = !!conta.contratoId && !conta.medicaoId;
  const motivo = motivoNaoExcluir({ ...conta, ...(ligadaPelaPlanilha ? { contratoId: null } : {}), notas: conta.notasFiscais, renegociacao: await ehRenegociacao(tx, conta) });
  if (motivo) throw new Error(`A receita ${conta.numero} mudou durante o desfazer (${motivo}). Tente de novo.`);
  if (!(await excluirContaReceber(tx, { empresaId: p.empresaId, conta, justificativa: MOTIVO_DESFAZER_IMPORTACAO, usuarioId: p.usuarioId })))
    throw new Error(`A receita ${conta.numero} mudou durante o desfazer. Tente de novo.`);
  // Solta o mês do contrato (uma conta por contrato e mês, até a excluída): a rotina e uma nova importação podem usá-lo
  if (ligadaPelaPlanilha) await tx.contaReceber.update({ where: { id: conta.id }, data: { contratoId: null, refAno: null, refMes: null } });
}
