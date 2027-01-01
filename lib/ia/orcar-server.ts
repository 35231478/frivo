/**
 * Frivo IA, "Orçamento pela conversa": monta o cartão do orçamento novo. Nada é gravado aqui: quem grava é o Confirmar,
 * pela rota da tela (app/api/ia/acoes/orcar).
 *
 * O preço de cada item, nesta ordem: o dito na conversa, o da tabela do cliente e o do cadastro. Sem nenhum, fica em
 * branco, com o aviso no item. Item parecido com dois do cadastro não é escolhido: os parecidos vão no cartão.
 */
import { prisma } from "@/lib/prisma";
import { clienteDaEscolha } from "@/lib/clientes/escolha";
import { chaveDiaCivil } from "@/lib/fuso";
import type { Pendencia } from "@/lib/ia/achar-conta-server";
import { acharLocal } from "@/lib/ia/achar-local-server";
import { nomeCli, type ContextoIA } from "@/lib/ia/base";
import { acharCliente, avisoDoCliente, selar, type ResultadoAcao } from "@/lib/ia/ferramentas-acoes";
import { cadastroParaCliente } from "@/lib/ia/orcamento/cadastro-server";
import { NOTA_CANDIDATO, NOTA_ESCOLHIDO, notaDoCadastro, palavras, type ItemDoCadastro } from "@/lib/ia/orcamento/itens";
import { issDoCartao, linhaDoItem, materiaisDoCartao, MAX_OPCOES_ITEM, metrosDoCartao, montarEdicaoOrcar, totaisDoCartao, type FormularioOrcar, type ItemOrcar, type OpcaoItem, type TipoItemOrcar } from "@/lib/ia/orcar";
import type { EntradaOrcar } from "@/lib/ia/orcar-entrada";
import { comoNoCadastro } from "@/lib/ia/orcar-fala";
import { doMesmoServico, noTermoDaTela } from "@/lib/ia/termos-da-tela";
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
export function acharItens(dito: Pick<ItemDito, "descricao" | "produto">, cadastro: readonly DoCadastro[]): { escolhido: DoCadastro | null; parecidos: DoCadastro[] } {
  const descricao = comoNoCadastro(dito.descricao);
  const ditas = palavras(descricao);
  const doServico = new Set(dito.produto ? [] : doMesmoServico(descricao, cadastro.filter((c) => c.tipo === "SERVICO"), (c) => c.nome));
  const notas = cadastro.map((c) => {
    const peso = dito.produto ? (c.tipo === "PRODUTO" ? 1 : PESO_OUTRO_TIPO) : doServico.size ? (doServico.has(c) ? 1 : PESO_OUTRO_TIPO) : 1;
    const nome = comoNoCadastro(c.nome), doNome = palavras(nome);
    // Tudo o que foi dito está no nome: é parecido mesmo que o nome tenha mais ("instalação de split" e as capacidades)
    const inteiro = peso === 1 && ditas.length > 0 && ditas.every((x) => doNome.includes(x));
    return { c, inteiro, exato: inteiro && ditas.length > 1 && !doNome.some((x) => /\d/.test(x) && !ditas.includes(x)), nota: notaDoCadastro({ descricao }, { ...c, nome }) * peso };
  }).filter((x) => x.inteiro || x.nota >= NOTA_CANDIDATO).sort((a, b) => Number(b.inteiro) - Number(a.inteiro) || b.nota - a.nota || a.c.nome.localeCompare(b.c.nome, "pt-BR"));
  const [p, s] = notas;
  const certo = p && (p.nota >= NOTA_ESCOLHIDO ? !s || p.nota - s.nota >= FOLGA : p.exato && !s?.inteiro);
  return { escolhido: certo ? p.c : null, parecidos: notas.slice(0, MAX_OPCOES_ITEM).map((x) => x.c) };
}

const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export async function prepararOrcar(i: EntradaOrcar, ctx: ContextoIA): Promise<ResultadoAcao | Pendencia> {
  const cl = await acharCliente(i.cliente, ctx);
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
  const achados = i.itens.map((x) => ({ dito: x, ...acharItens(x, todos) }));
  const tabela = await precosDosItens(empresaId, { clienteId }, achados.flatMap((a) => a.parecidos.map((c) => ({ tipo: c.tipo, id: c.id }))));
  const podeAlterarTabela = podeAlterarPrecoTabela(ctx);

  const comoOpcao = (c: DoCadastro): OpcaoItem => {
    const daTabela = tabela.get(c.id)?.valorFinal ?? null;
    const preco = daTabela ?? (c.valorPadrao && c.valorPadrao > 0 ? c.valorPadrao : null);
    return { id: c.id, tipo: c.tipo, nome: c.nome, preco, origem: daTabela !== null ? "TABELA" : preco !== null ? "CADASTRO" : "SEM", tabela: daTabela };
  };
  const avisos: string[] = [];
  const itens = await Promise.all(achados.map(async ({ dito, escolhido, parecidos }, k): Promise<ItemOrcar> => {
    const o = escolhido && comoOpcao(escolhido);
    const travado = o?.tabela != null && !podeAlterarTabela;
    if (travado && dito.valor != null && dito.valor !== o.tabela) avisos.push(`${o.nome}: vale o preço da tabela do cliente. O perfil não altera esse preço.`);
    const daPessoa = dito.valor != null && !travado;
    const noServico = o?.tipo === "SERVICO" ? await Promise.all([materiaisPadraoDoServico(empresaId, o.id, clienteId), metrosPadraoDoServico(empresaId, o.id)]) : null;
    const metros = metrosDoCartao(noServico?.[1], dito.metros);
    const palavras = maiuscula(noTermoDaTela(dito.descricao));
    const nota = dito.metros && !metros ? `Linha de ${dito.metros.toLocaleString("pt-BR")} m por unidade.` : "";
    if (nota) avisos.push(`${o?.nome ?? palavras}: metro a mais sem preço no cadastro. Confira o valor para ${dito.metros!.toLocaleString("pt-BR")} m.`);
    return {
      chave: `i${k + 1}`, dito: palavras, tipo: o?.tipo ?? (dito.produto ? "PRODUTO" : "SERVICO"), catalogoId: o?.id ?? null, nome: o?.nome ?? palavras, quantidade: dito.quantidade ?? 1,
      preco: daPessoa ? dito.valor! : o?.preco ?? null, origem: daPessoa ? "DITO" : o?.origem ?? "SEM", tabela: o?.tabela ?? null,
      metros, materiais: materiaisDoCartao(noServico?.[0]), opcoes: parecidos.map(comoOpcao), nota,
    };
  }));

  const enderecoDe = new Map(enderecos.map((e) => [e.id, e]));
  const iss = (local?: string) => issDoOrcamento(regraIss, [local ? enderecoDe.get(local) : null, doCliente]).aliquota;
  const orcar: FormularioOrcar = {
    cliente: { id: clienteId ?? "", nome }, escolha: cliente.id, unidadeId: l.local?.id ?? "", locais: l.locais.map((x) => ({ id: x.id, nome: x.nome, iss: iss(x.id) })), iss: iss(),
    regra: padroes.cobrancaMateriais, podeAlterarTabela, motivoTabela: "", itens,
    prazo: i.prazo ?? "", garantiaServico: i.garantia ?? padroes.garantiaServico ?? "", garantiaPecas: padroes.garantiaPecas ?? "", validade: chaveDiaCivil(validadeDoPadrao(padroes.validadeDias)), descricao: "",
  };
  const total = totaisDoCartao(itens, orcar.regra, issDoCartao(orcar)).totalGeral;
  const semPreco = itens.filter((x) => x.preco === null).length;
  const dados = { nome, escolha: cliente.id };
  const linhas = [
    `Cliente: ${nome}`,
    ...(l.local ? [`Local: ${l.local.nome}`] : []),
    ...(itens.length > 7 ? [...itens.slice(0, 6).map(linhaDoItem), `E mais ${itens.length - 6} itens`] : itens.map(linhaDoItem)),
    `Total: ${formatarMoeda(total)}${semPreco ? `, sem ${semPreco === 1 ? "o item sem preço" : `os ${semPreco} itens sem preço`}` : ""}`,
  ];
  const todosAvisos = [
    ...avisoDoCliente(cliente), ...avisos,
    ...(l.locais.length > 1 && !l.local ? [`Sem local: o cliente tem ${l.locais.length}. Escolha no cartão.`] : []),
  ].slice(0, 3);
  // O selo leva o cartão como nasceu: quem confirma sem o formulário grava o que as linhas mostram (com preço em branco, não grava)
  const edicao = montarEdicaoOrcar(orcar);
  const r = selar(ctx, "novo_orcamento", { ...dados, ...(edicao && { edicao }) }, "Novo orçamento", linhas, [...todosAvisos, "Fica em rascunho. Nada vai ao cliente."]);
  return "proposta" in r ? { proposta: { ...r.proposta, orcar } } : r;
}
