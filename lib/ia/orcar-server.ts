/**
 * Frivo IA, "Orçamento pela conversa": monta o cartão do orçamento novo. Nada é gravado aqui: quem grava é o Confirmar,
 * pela rota da tela (app/api/ia/acoes/orcar).
 *
 * O preço de cada item, nesta ordem: o dito na conversa, o da tabela do cliente, o de orçamento anterior, o do cadastro e o
 * sugerido pela formação de preço. Sem nenhum, fica em branco, com o aviso no item. Item parecido com dois do cadastro não
 * é escolhido: os parecidos vão no cartão.
 */
import { prisma } from "@/lib/prisma";
import { clienteDaEscolha } from "@/lib/clientes/escolha";
import { chaveDiaBR, chaveDiaCivil } from "@/lib/fuso";
import type { Pendencia } from "@/lib/ia/achar-conta-server";
import { acharLocal } from "@/lib/ia/achar-local-server";
import { nomeCli, type ContextoIA } from "@/lib/ia/base";
import { acharCliente, avisoDoCliente, selar, type ResultadoAcao } from "@/lib/ia/ferramentas-acoes";
import { entradaDaFala } from "@/lib/ia/entrada-da-fala";
import { falaPede } from "@/lib/ia/falhas";
import { gatilhoDoNome } from "@/lib/ia/memoria";
import { anotarNome, comMemoriaDoPedido, naoResolveu, regraDoNome, sugeriu } from "@/lib/ia/memoria-uso";
import { cadastroParaCliente } from "@/lib/ia/orcamento/cadastro-server";
import { NOTA_CANDIDATO, NOTA_ESCOLHIDO, notaDoCadastro, palavras, type ItemDoCadastro } from "@/lib/ia/orcamento/itens";
import { basePrincipal, basesDosItens, chaveDaBase, type ItemProcurado } from "@/lib/ia/orcar-base-server";
import { comDescricao, issDoCartao, linhaDoItem, materiaisDoCartao, MAX_OPCOES_ITEM, metrosDoCartao, montarEdicaoOrcar, planoDoCartao, totaisDoCartao, type FormularioOrcar, type ItemOrcar, type BaseDoPreco, type OpcaoItem, type TipoItemOrcar } from "@/lib/ia/orcar";
import type { EntradaOrcar } from "@/lib/ia/orcar-entrada";
import { comoNoCadastro, comSinonimos, semErro } from "@/lib/ia/orcar-fala";
import { sugeridosDosServicos } from "@/lib/ia/orcar-sugerido-server";
import { doMesmoServico, noTermoDaTela, semAbreviacao } from "@/lib/ia/termos-da-tela";
import { textoDaEntrada } from "@/lib/orcamentos/entrada";
import { issDoOrcamento } from "@/lib/orcamentos/iss-orcamento";
import { regraIssOrcamento } from "@/lib/orcamentos/iss-orcamento-server";
import { materiaisPadraoDoServico, metrosPadraoDoServico } from "@/lib/orcamentos/materiais-server";
import { padroesOrcamento, validadeDoPadrao } from "@/lib/orcamentos/padroes-server";
import { tabelaLigadaAoCliente } from "@/lib/precos/catalogo-cliente-server";
import { precosDosItens } from "@/lib/precos/tabela-vigente-server";
import { podeAlterarPrecoTabela } from "@/lib/precos/trava-tabela-server";
import { formatarMoeda } from "@/lib/utils";

type DoCadastro = ItemDoCadastro & { tipo: TipoItemOrcar; valorPadrao: number | null };
type ItemDito = EntradaOrcar["itens"][number];
/** Do outro tipo (produto quando se fala em serviço): só ganha se não houver concorrente */
const PESO_OUTRO_TIPO = 0.7;
/** Diferença de nota para o primeiro valer sem perguntar */
const FOLGA = 0.1;

/** Os itens do cadastro parecidos com o que foi dito, do melhor para o pior, e o escolhido (null: a pessoa escolhe) */
export function acharItens(dito: Pick<ItemDito, "descricao" | "produto">, cadastro: readonly DoCadastro[]): Achado {
  const nomes = cadastro.map((c) => ({ c, nome: comoNoCadastro(c.nome) }));
  const descricao = semErro(comoNoCadastro(dito.descricao), new Set(nomes.flatMap((x) => x.nome.match(/[a-z]{5,}/g) ?? [])));
  // Primeiro com as palavras da pessoa; sem um certo, com os sinônimos ("tirar" acha a desinstalação)
  const direto = procurar(descricao, dito.produto, nomes);
  if (direto.escolhido) return direto;
  const outro = procurar(comSinonimos(descricao), dito.produto, nomes.map((x) => ({ ...x, nome: comSinonimos(x.nome) })));
  const achado = outro.escolhido || !direto.parecidos.length || (outro.inteiro && !direto.inteiro) ? outro : direto;
  if (achado.parecidos.length || !/\d/.test(descricao)) return achado;
  // A capacidade não está no cadastro ("split de 30 mil"): mostra os do mesmo serviço, e a escolha é da pessoa
  return { ...procurar(descricao.replace(/\d+( btu)?/g, " "), dito.produto, nomes), escolhido: null };
}
type Achado = { escolhido: DoCadastro | null; parecidos: DoCadastro[]; mais?: true };
function procurar(descricao: string, produto: boolean | undefined, cadastro: readonly { c: DoCadastro; nome: string }[]): Achado & { inteiro: boolean } {
  const ditas = palavras(descricao);
  const doServico = new Set(produto ? [] : doMesmoServico(descricao, cadastro.filter((x) => x.c.tipo === "SERVICO"), (x) => x.nome));
  const notas = cadastro.map((x) => {
    const { c, nome } = x, doNome = palavras(nome);
    const peso = produto ? (c.tipo === "PRODUTO" ? 1 : PESO_OUTRO_TIPO) : doServico.size ? (doServico.has(x) ? 1 : PESO_OUTRO_TIPO) : 1;
    // Tudo o que foi dito está no nome: é parecido mesmo que o nome tenha mais ("instalação de split" e as capacidades)
    const inteiro = peso === 1 && ditas.length > 0 && ditas.every((p) => doNome.includes(p));
    return { c, inteiro, exato: inteiro && ditas.length > 1 && !doNome.some((p) => /\d/.test(p) && !ditas.includes(p)), nota: notaDoCadastro({ descricao }, { ...c, nome }) * peso };
  }).filter((x) => x.inteiro || x.nota >= NOTA_CANDIDATO).sort((a, b) => Number(b.inteiro) - Number(a.inteiro) || b.nota - a.nota || a.c.nome.localeCompare(b.c.nome, "pt-BR", { numeric: true }));
  const [p, s] = notas;
  const certo = p && (p.nota >= NOTA_ESCOLHIDO ? !s || p.nota - s.nota >= FOLGA : p.exato && !s?.inteiro);
  return { escolhido: certo ? p.c : null, parecidos: notas.slice(0, MAX_OPCOES_ITEM).map((x) => x.c), ...(notas.length > MAX_OPCOES_ITEM && { mais: true as const }), inteiro: !!p?.inteiro };
}

/**
 * Memória da empresa: o outro nome do produto. O nome igual ao de um cadastro ganha dela, e o serviço já identificado
 * também: a regra nasce do nome de um material. O produto que o cliente não pode ter não está no cadastro lido.
 */
async function comNomeAprendido(ctx: ContextoIA, dito: ItemDito, a: Achado, cadastro: readonly DoCadastro[]): Promise<Achado> {
  if (a.escolhido?.tipo === "SERVICO" || cadastro.some((c) => gatilhoDoNome(c.nome) === gatilhoDoNome(dito.descricao))) return a;
  const regra = await regraDoNome(ctx.empresaId, "produto", dito.descricao);
  const produto = regra && cadastro.find((c) => c.tipo === "PRODUTO" && c.id === regra.valor);
  if (!regra || !produto) return a;
  anotarNome(ctx.memoria, "produto", regra, produto.nome);
  return { ...a, escolhido: produto, parecidos: [produto, ...a.parecidos.filter((c) => c.id !== produto.id)].slice(0, MAX_OPCOES_ITEM) };
}
/** O que o cartão sugeriu para cada nome de produto dito, para aprender com o que a pessoa confirmar. Devolve o nome de cada item */
function anotarProdutos(ctx: ContextoIA, achados: readonly (Achado & { dito: ItemDito })[]): Record<string, string> {
  const ditos: Record<string, string> = {};
  achados.forEach(({ dito, escolhido, parecidos }, k) => {
    if (escolhido ? escolhido.tipo !== "PRODUTO" : !parecidos.some((c) => c.tipo === "PRODUTO")) return;
    ditos[`i${k + 1}`] = dito.descricao;
    sugeriu(ctx, { tipo: "produto", dito: dito.descricao, valor: escolhido?.id ?? null });
  });
  for (const { dito, parecidos } of achados) if (dito.produto && !parecidos.length) naoResolveu(ctx, "produto", dito.descricao);
  return ditos;
}

const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export async function prepararOrcar(i: EntradaOrcar, sessao: ContextoIA): Promise<ResultadoAcao | Pendencia> {
  const ctx = comMemoriaDoPedido(sessao, "preparar_orcamento");
  let cl = await acharCliente(i.cliente, ctx);
  // "sta clara", "pad são joão": sem ninguém com o nome dito, procura com a palavra inteira
  if ("erro" in cl && semAbreviacao(i.cliente) !== i.cliente) { const inteiro = await acharCliente(semAbreviacao(i.cliente), ctx); if (!("erro" in inteiro)) cl = inteiro; }
  if (!("cliente" in cl)) return cl as Pendencia;
  const cliente = cl.cliente!, { empresaId } = ctx, clienteId = clienteDaEscolha(cliente.id), nome = nomeCli(cliente) ?? cliente.nome;
  const l = await acharLocal(clienteId, i.local, ctx);
  if ("erro" in l || "escolher" in l) return l;

  const [cadastro, padroes, regraIss, enderecos, doCliente] = await Promise.all([
    tabelaLigadaAoCliente(empresaId, clienteId).then((tabela) => cadastroParaCliente(empresaId, tabela)),
    padroesOrcamento(empresaId), regraIssOrcamento(empresaId),
    prisma.unidade.findMany({ where: { empresaId, id: { in: l.locais.map((x) => x.id) } }, select: { id: true, cidade: true, estado: true } }),
    clienteId ? prisma.cliente.findFirst({ where: { id: clienteId, empresaId }, select: { cidade: true, estado: true } }) : null,
  ]);
  const todos: DoCadastro[] = [...cadastro.servicos.map((c) => ({ ...c, tipo: "SERVICO" as const })), ...cadastro.produtos.map((c) => ({ ...c, tipo: "PRODUTO" as const }))];
  const achados = await Promise.all(i.itens.map(async (x) => ({ dito: x, ...await comNomeAprendido(ctx, x, acharItens(x, todos), todos) })));
  // Sem item do cadastro, vale o orçamento anterior com as mesmas palavras
  const porTexto = (x: ItemDito): ItemProcurado => ({ tipo: x.produto ? "PRODUTO" : "SERVICO", catalogoId: null, descricao: maiuscula(noTermoDaTela(x.descricao)) });
  const bases = await basesDosItens(ctx, clienteId, achados.flatMap((a): ItemProcurado[] => (a.parecidos.length ? a.parecidos.map((c) => ({ tipo: c.tipo, catalogoId: c.id, descricao: c.nome })) : [porTexto(a.dito)])), padroes.cobrancaMateriais);
  const tabela = await precosDosItens(empresaId, { clienteId }, achados.flatMap((a) => a.parecidos.map((c) => ({ tipo: c.tipo, id: c.id }))));
  const podeAlterarTabela = podeAlterarPrecoTabela(ctx);

  const baseDe = (i: ItemProcurado): BaseDoPreco | null => { const b = bases.get(chaveDaBase(i)); return b ? { id: b.id, codigo: b.codigo, data: b.data, cliente: b.cliente, preco: b.preco } : null; };
  const temPreco = (c: DoCadastro) => tabela.has(c.id) || !!baseDe({ tipo: c.tipo, catalogoId: c.id, descricao: c.nome }) || (c.valorPadrao ?? 0) > 0;
  const sugeridos = await sugeridosDosServicos(ctx, achados.flatMap((a) => a.parecidos.filter((c) => c.tipo === "SERVICO" && !temPreco(c)).map((c) => c.id)));
  const comoOpcao = (c: DoCadastro): OpcaoItem => {
    const daTabela = tabela.get(c.id)?.valorFinal ?? null;
    const doCadastro = c.valorPadrao && c.valorPadrao > 0 ? c.valorPadrao : null;
    const base = daTabela === null ? baseDe({ tipo: c.tipo, catalogoId: c.id, descricao: c.nome }) : null;
    const sugerido = sugeridos.get(c.id);
    return {
      id: c.id, tipo: c.tipo, nome: c.nome, preco: daTabela ?? base?.preco ?? doCadastro ?? sugerido?.preco ?? null,
      origem: daTabela !== null ? "TABELA" : base ? "ORCAMENTO" : doCadastro !== null ? "CADASTRO" : sugerido?.preco ? "SUGERIDO" : "SEM",
      tabela: daTabela, base, cadastro: doCadastro, ...(sugerido?.faltas.length && { faltas: sugerido.faltas }),
    };
  };
  const avisos: string[] = [];
  const itens = await Promise.all(achados.map(async ({ dito, escolhido, parecidos, mais }, k): Promise<ItemOrcar> => {
    const o = escolhido && comoOpcao(escolhido);
    const travado = o?.tabela != null && !podeAlterarTabela;
    if (travado && dito.valor != null && dito.valor !== o.tabela) avisos.push(`${o.nome}: vale o preço da tabela do cliente. O perfil não altera esse preço.`);
    const daPessoa = dito.valor != null && !travado;
    const noServico = o?.tipo === "SERVICO" ? await Promise.all([materiaisPadraoDoServico(empresaId, o.id, clienteId), metrosPadraoDoServico(empresaId, o.id)]) : null;
    const metros = metrosDoCartao(noServico?.[1], dito.metros);
    const palavras = maiuscula(noTermoDaTela(dito.descricao));
    const nota = dito.metros && !metros ? `Linha de ${dito.metros.toLocaleString("pt-BR")} m por unidade.` : "";
    if (nota) avisos.push(`${o?.nome ?? palavras}: metro a mais sem preço no cadastro. Confira o valor para ${dito.metros!.toLocaleString("pt-BR")} m.`);
    const base = o ? o.base : parecidos.length ? null : baseDe(porTexto(dito));
    return {
      chave: `i${k + 1}`, dito: palavras, tipo: o?.tipo ?? (dito.produto ? "PRODUTO" : "SERVICO"), catalogoId: o?.id ?? null, nome: o?.nome ?? palavras, quantidade: dito.quantidade ?? 1,
      preco: daPessoa ? dito.valor! : o?.preco ?? base?.preco ?? null, origem: daPessoa ? "DITO" : o?.origem ?? (base ? "ORCAMENTO" : "SEM"), tabela: o?.tabela ?? null, base, cadastro: o?.cadastro ?? null, faltas: o?.faltas,
      metros, materiais: materiaisDoCartao(noServico?.[0]), opcoes: parecidos.map(comoOpcao), ...(mais && { maisOpcoes: true }), nota,
    };
  }));

  // Prazo e garantias: o dito; o do orçamento anterior do cliente; o padrão da empresa; o do orçamento de outro cliente
  const anterior = basePrincipal(achados.flatMap((a, k) => (itens[k].base ? bases.get(chaveDaBase(a.escolhido ? { tipo: a.escolhido.tipo, catalogoId: a.escolhido.id, descricao: a.escolhido.nome } : porTexto(a.dito))) ?? [] : [])));
  const quais: string[] = [];
  const condicao = (rotulo: string, dita: string | undefined, dele: string | undefined, padrao: string | null) => {
    if (dita) return dita;
    if (padrao && !anterior?.doCliente) return padrao;
    if (dele) { if (dele !== padrao) quais.push(rotulo); return dele; }
    return padrao ?? "";
  };
  const condicoes = {
    prazo: condicao("prazo", i.prazo, anterior?.condicoes.prazo, null), garantiaServico: condicao("garantia dos serviços", i.garantia, anterior?.condicoes.garantiaServico, padroes.garantiaServico),
    garantiaPecas: condicao("garantia das peças", undefined, anterior?.condicoes.garantiaPecas, padroes.garantiaPecas),
  };
  const enderecoDe = new Map(enderecos.map((e) => [e.id, e]));
  const iss = (local?: string) => issDoOrcamento(regraIss, [local ? enderecoDe.get(local) : null, doCliente]).aliquota;
  // A entrada dita pela pessoa, nas palavras dela: o modelo não a informa
  const dita = entradaDaFala(ctx.falas ?? [], chaveDiaBR(ctx.agora ?? new Date()), (f) => falaPede("preparar_orcamento", f));
  const orcar: FormularioOrcar = comDescricao({
    cliente: { id: clienteId ?? "", nome }, escolha: cliente.id, unidadeId: l.local?.id ?? "", locais: l.locais.map((x) => ({ id: x.id, nome: x.nome, iss: iss(x.id) })), iss: iss(),
    regra: padroes.cobrancaMateriais, podeAlterarTabela, motivoTabela: "", itens,
    ...condicoes, validade: chaveDiaCivil(validadeDoPadrao(padroes.validadeDias)), descricao: "", descricaoDigitada: false,
    condicoes: anterior && quais.length ? { id: anterior.id, codigo: anterior.codigo, quais } : null, entrada: dita.entrada,
  });
  const codigos = [...new Set([...itens.flatMap((x) => (x.origem === "ORCAMENTO" && x.base ? x.base.codigo : [])), ...(orcar.condicoes ? [orcar.condicoes.codigo] : [])])];
  const total = totaisDoCartao(itens, orcar.regra, issDoCartao(orcar)).totalGeral;
  const semPreco = itens.filter((x) => x.preco === null).length;
  const plano = planoDoCartao(dita.entrada, total);
  const dados = { nome, escolha: cliente.id, ditos: anotarProdutos(ctx, achados) };
  const linhas = [
    `Cliente: ${nome}`,
    ...(l.local ? [`Local: ${l.local.nome}`] : []),
    ...(itens.length > 7 ? [...itens.slice(0, 6).map(linhaDoItem), `E mais ${itens.length - 6} itens`] : itens.map(linhaDoItem)),
    `Total: ${formatarMoeda(total)}${semPreco ? `, sem ${semPreco === 1 ? "o item sem preço" : `os ${semPreco} itens sem preço`}` : ""}`,
    ...(plano.length ? [`Pagamento: ${textoDaEntrada(plano)}`] : []),
    ...(codigos.length ? [`Baseado em: ${codigos.join(", ")}`] : []),
  ];
  const todosAvisos = [
    ...avisoDoCliente(cliente), ...dita.avisos, ...avisos,
    ...(l.locais.length > 1 && !l.local ? [`Sem local: o cliente tem ${l.locais.length}. Escolha no cartão.`] : []),
  ].slice(0, 3);
  // O selo leva o cartão como nasceu: quem confirma sem o formulário grava o que as linhas mostram (com preço em branco, não grava)
  const edicao = montarEdicaoOrcar(orcar);
  const r = selar(ctx, "novo_orcamento", { ...dados, ...(edicao && { edicao }) }, "Novo orçamento", linhas, [...todosAvisos, "Fica em rascunho. Nada vai ao cliente."]);
  return "proposta" in r ? { proposta: { ...r.proposta, orcar } } : r;
}
