/**
 * Frivo IA, tarefas pelo chat, grupo 3 (cadastro e estoque): cliente, local e equipamento novos e o saldo de uma peça.
 * O cadastro só PREPARA: confere o que a tela recusaria e o que já existe com o mesmo nome; quem grava é o Confirmar,
 * pela rota da tela (app/api/ia/acoes/executar-cadastro). O que a pessoa não disse não é inventado: o modelo do
 * equipamento, que a tela exige, entra como "Não informado", e o cartão avisa.
 */
import { TipoEquipamento } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { lista, nomeCli, t, textoCurto, type ContextoIA, type Ferramenta } from "@/lib/ia/base";
import { citados, falaNoNome, type Pendencia } from "@/lib/ia/achar-conta-server";
import { acharClientesIA } from "@/lib/ia/nomes-server";
import { acharLocal } from "@/lib/ia/achar-local-server";
import { normalizarFala } from "@/lib/ia/entender";
import { acharCliente, nivelBloqueia, selar, type ResultadoAcao } from "@/lib/ia/ferramentas-acoes";
import { clienteDaEscolha } from "@/lib/clientes/escolha";
import { faltandoNoCliente, resumoFaltando, SELECT_PREFERENCIAS_CLIENTE } from "@/lib/clientes/campos-obrigatorios";
import { cadastroComMesmoDocumento, msgCadastroExistente } from "@/lib/clientes/cadastro-existente-server";
import { erroDocumentoCliente } from "@/lib/clientes/documento-server";
import { reservadosDe, whereEstoque } from "@/lib/estoque/servidor";
import { ROTULO_SITUACAO_ESTOQUE, situacaoEstoque } from "@/lib/estoque/regras";
import { formatarCapacidade } from "@/lib/equipamento-descricao";
import { caixaNome } from "@/lib/texto/zod";
import { formatarTelefone, LABELS_TIPO_EQUIPAMENTO } from "@/lib/utils";

type Resultado = ResultadoAcao | Pendencia;
const igual = (a: string | null | undefined, b: string) => !!a && normalizarFala(a) === normalizarFala(b);
/** Ditado, o nome chega todo em minúsculas ("mercearia da praça"): só nesse caso ganha as iniciais; digitado fica como veio */
const nomeDito = (s: string) => {
  const x = caixaNome(s);
  return /\p{Lu}/u.test(x) ? x : x.replace(/\S+/g, (p, em: number) => (em > 0 && /^(d[aeo]s?|e)$/.test(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)));
};
const digitos = (s: string) => s.replace(/\D/g, "");

/* ───────── cliente ───────── */

const entradaCliente = z.object({
  nome: textoCurto(120), tipoPessoa: z.enum(["FISICA", "JURIDICA"]).optional(), documento: textoCurto(30).optional(), telefone: textoCurto(30).optional(), email: z.string().trim().email().max(120).optional(),
}).strict();

async function prepararCliente(i: z.infer<typeof entradaCliente>, ctx: ContextoIA): Promise<Resultado> {
  const nome = nomeDito(i.nome);
  const doc = i.documento ? digitos(i.documento) : "";
  const tipoPessoa = doc.length === 11 ? "FISICA" : doc.length === 14 ? "JURIDICA" : i.tipoPessoa ?? "JURIDICA";
  if (i.documento) {
    const invalido = erroDocumentoCliente(tipoPessoa, i.documento);
    if (invalido) return { erro: invalido };
    const mesmo = await cadastroComMesmoDocumento(ctx.empresaId, i.documento);
    if (mesmo) return { erro: msgCadastroExistente(mesmo) };
  }
  const fone = i.telefone ? digitos(i.telefone) : "";
  if (i.telefone && fone.length !== 10 && fone.length !== 11) return { faltando: "o telefone com o DDD" };
  // Onze números com 9 depois do DDD é celular: vai no campo do WhatsApp
  const celular = fone.length === 11 && fone[2] === "9";

  const parecidos = await acharClientesIA(nome, ctx.empresaId, { take: 5, todos: true });
  const mesmoNome = parecidos.find((c) => igual(c.nome, nome) || igual(c.nomeFantasia, nome));
  if (mesmoNome) return { erro: `Já existe o cadastro ${nomeCli(mesmoNome)}. Outro com o mesmo nome é pela tela Clientes.`, listas: [lista("Cadastro encontrado", `/clientes/${mesmoNome.id}`, 1, [{ rotulo: nomeCli(mesmoNome)!, href: `/clientes/${mesmoNome.id}` }], 1, undefined, ["cliente", "clientes"])] };

  const contato = { ...(fone && (celular ? { celular: formatarTelefone(fone) } : { telefone: formatarTelefone(fone) })), ...(i.email && { email: i.email }) };
  const cfg = await prisma.configuracao.findUnique({ where: { empresaId: ctx.empresaId }, select: { clienteExigirUnidade: true, ...SELECT_PREFERENCIAS_CLIENTE } });
  if (cfg?.clienteExigirUnidade) return { erro: "A empresa exige o endereço no cadastro. Use Novo cliente." };
  const falta = resumoFaltando(faltandoNoCliente(cfg, contato));
  if (falta) return { erro: falta };
  return selar(ctx, "novo_cliente", { corpo: { tipoPessoa, nome, ...(i.documento && { cpfCnpj: i.documento }), ...contato } }, "Novo cliente", [
    `Nome: ${nome}`,
    `Tipo: ${tipoPessoa === "FISICA" ? "Pessoa física" : "Pessoa jurídica"}`,
    ...(i.documento ? [`${tipoPessoa === "FISICA" ? "CPF" : "CNPJ"}: ${i.documento}`] : []),
    ...(fone ? [`${celular ? "Celular" : "Telefone"}: ${formatarTelefone(fone)}`] : []),
    ...(i.email ? [`E-mail: ${i.email}`] : []),
  ], [
    ...(parecidos.length ? [`Nome parecido já cadastrado: ${parecidos.slice(0, 3).map((c) => nomeCli(c)).join(", ")}.`] : []),
    "Sem endereço e sem local. A OS pede um local do cliente.",
  ], parecidos.slice(0, 3).map((c) => ({ rotulo: nomeCli(c)!, href: `/clientes/${c.id}` })));
}

/* ───────── local ───────── */

const entradaLocal = z.object({ cliente: textoCurto(120), nome: textoCurto(120) }).strict();

/** O cliente já cadastrado como Cliente, com o id do registro */
async function clientePronto(dito: string, ctx: ContextoIA): Promise<{ id: string; nome: string } | Pendencia> {
  const c = await acharCliente(dito, ctx);
  if (!("cliente" in c)) return c as Pendencia;
  const id = clienteDaEscolha(c.cliente!.id);
  if (!id || c.cliente!.falta) return { erro: `${nomeCli(c.cliente!)} ainda não é cliente. Marque o tipo Cliente no cadastro.` };
  return { id, nome: nomeCli(c.cliente!)! };
}

async function prepararLocal(i: z.infer<typeof entradaLocal>, ctx: ContextoIA): Promise<Resultado> {
  const cliente = await clientePronto(i.cliente, ctx);
  if (!("id" in cliente)) return cliente;
  const nome = nomeDito(i.nome);
  const locais = await prisma.unidade.findMany({ where: { empresaId: ctx.empresaId, clienteId: cliente.id }, orderBy: { nome: "asc" }, select: { nome: true, ativo: true } });
  const mesmo = locais.find((l) => igual(l.nome, nome));
  if (mesmo) return { erro: `${cliente.nome} já tem o local ${mesmo.nome}${mesmo.ativo ? "" : ", inativo"}.` };
  const ativos = locais.filter((l) => l.ativo);
  return selar(ctx, "novo_local", { corpo: { clienteId: cliente.id, nome } }, "Novo local", [
    `Cliente: ${cliente.nome}`, `Local: ${nome}`,
    ...(ativos.length ? [`Já cadastrados: ${ativos.slice(0, 5).map((l) => l.nome).join(", ")}${ativos.length > 5 ? ` e mais ${ativos.length - 5}` : ""}`] : []),
  ], ["Sem endereço. Complete no cadastro do cliente."], [{ rotulo: cliente.nome, href: `/clientes/${cliente.id}` }]);
}

/* ───────── equipamento ───────── */

const SEM_MODELO = "Não informado";
const TIPOS = Object.values(TipoEquipamento) as [TipoEquipamento, ...TipoEquipamento[]];
const entradaEquipamento = z.object({
  cliente: textoCurto(120), local: textoCurto(120).optional(), tipo: z.enum(TIPOS), marca: textoCurto(80).optional(), modelo: textoCurto(80).optional(),
  capacidade: textoCurto(40).optional(), ambiente: textoCurto(80).optional(), numeroSerie: textoCurto(80).optional(),
}).strict();

async function prepararEquipamento(i: z.infer<typeof entradaEquipamento>, ctx: ContextoIA): Promise<Resultado> {
  const cliente = await clientePronto(i.cliente, ctx);
  if (!("id" in cliente)) return cliente;
  const l = await acharLocal(cliente.id, i.local, ctx);
  if ("erro" in l || "escolher" in l) return l;
  if (!l.locais.length) return { erro: `${cliente.nome} não tem local ativo. Cadastre o local antes.` };
  if (!l.local) return { escolher: "local", opcoes: l.locais.slice(0, 5).map((x) => x.nome) };
  if (!i.marca) return { faltando: "a marca do equipamento" };
  const tipo = await prisma.tipoEquipamentoCustom.findFirst({ where: { empresaId: ctx.empresaId, chaveEnum: i.tipo }, select: { nome: true, ativo: true } });
  if (tipo && !tipo.ativo) return { erro: `O tipo ${tipo.nome} está inativo em Configurações.` };
  const capacidade = formatarCapacidade(i.capacidade);
  // "eljin" vira a Elgin que a empresa já usa; marca nova entra como a pessoa disse
  const marcas = (await prisma.equipamento.findMany({ where: { empresaId: ctx.empresaId }, distinct: ["marca"], take: 500, select: { marca: true } })).map((e) => e.marca);
  const conhecidas = citados(i.marca, marcas, (m) => [m]);
  const [marca, modelo, setor] = [conhecidas.length === 1 ? conhecidas[0] : nomeDito(i.marca), i.modelo ?? SEM_MODELO, i.ambiente && nomeDito(i.ambiente)];

  const noLocal = await prisma.equipamento.findMany({ where: { empresaId: ctx.empresaId, unidadeId: l.local.id, ativo: true }, take: 500, select: { id: true, nome: true, marca: true, modelo: true, setor: true, numeroSerie: true } });
  const mesmaSerie = i.numeroSerie ? await prisma.equipamento.findFirst({ where: { empresaId: ctx.empresaId, numeroSerie: { equals: i.numeroSerie, mode: "insensitive" } }, select: { id: true, nome: true, marca: true, modelo: true } }) : null;
  if (mesmaSerie) {
    const nome = mesmaSerie.nome || `${mesmaSerie.marca} ${mesmaSerie.modelo}`;
    return { erro: `Já existe um equipamento com a série ${i.numeroSerie}: ${nome}.`, listas: [lista("Equipamento encontrado", `/equipamentos/${mesmaSerie.id}`, 1, [{ rotulo: nome, href: `/equipamentos/${mesmaSerie.id}` }], 1, undefined, ["equipamento", "equipamentos"])] };
  }
  const noAmbiente = setor ? noLocal.filter((e) => igual(e.setor, setor)) : [];
  return selar(ctx, "novo_equipamento", {
    corpo: { unidadeId: l.local.id, tipo: i.tipo, marca, modelo, ...(capacidade && { capacidade }), ...(setor && { setor }), ...(i.numeroSerie && { numeroSerie: i.numeroSerie }) },
  }, "Novo equipamento", [
    `Cliente: ${cliente.nome}`, `Local: ${l.local.nome}`, ...(setor ? [`Ambiente: ${setor}`] : []),
    `Tipo: ${tipo?.nome ?? LABELS_TIPO_EQUIPAMENTO[i.tipo]}`, `Marca: ${marca}`, `Modelo: ${modelo}`,
    ...(capacidade ? [`Capacidade: ${capacidade}`] : []), ...(i.numeroSerie ? [`Série: ${i.numeroSerie}`] : []),
  ], [
    ...(noAmbiente.length ? [`Já há equipamento nesse ambiente: ${noAmbiente.slice(0, 3).map((e) => e.nome || `${e.marca} ${e.modelo}`).join(", ")}.`] : []),
    ...(i.modelo ? [] : ["Sem o modelo. Complete na ficha do equipamento."]),
  ], noAmbiente.slice(0, 3).map((e) => ({ rotulo: t(e.nome || `${e.marca} ${e.modelo}`, 60)!, href: `/equipamentos/${e.id}` })));
}

/* ───────── o saldo da peça ───────── */

/** "capacitores" → "capacitor": o plural falado não está no nome do produto */
const singular = (s: string) => s.split(" ").map((p) => (p.length > 6 && /[rlz]es$/.test(p) ? p.slice(0, -2) : p.length > 4 && p.endsWith("s") ? p.slice(0, -1) : p)).join(" ");
const qtd = (n: number, un: string) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${un}`;

async function saldoDaPeca(i: { peca: string }, ctx: ContextoIA) {
  // Os produtos da tela Estoque (ativos, com controle de estoque)
  const todos = await prisma.produto.findMany({ where: whereEstoque(ctx.empresaId, {}), take: 5000, orderBy: { nome: "asc" }, select: { id: true, nome: true, unidade: true, saldo: true, estoqueMinimo: true, codigo: true } });
  const dito = singular(normalizarFala(i.peca));
  const achados = todos.filter((p) => String(p.codigo ?? "") === dito || normalizarFala(p.nome).includes(dito) || falaNoNome(dito, p.nome));
  if (!achados.length) return { encontrado: false, mensagem: `Nenhum produto com "${t(i.peca, 60)}" no estoque.` };
  const reservados = await reservadosDe(ctx.empresaId, achados.map((p) => p.id));
  return lista("Estoque", achados.length === 1 ? `/estoque/${achados[0].id}` : "/estoque", achados.length, achados.map((p) => {
    const saldo = Number(p.saldo), separado = reservados.get(p.id) ?? 0, situacao = situacaoEstoque(saldo, p.estoqueMinimo);
    return {
      rotulo: p.nome, href: `/estoque/${p.id}`,
      detalhe: [`saldo ${qtd(saldo, p.unidade)}`, separado > 0 ? `${qtd(separado, p.unidade)} para OS` : null, p.estoqueMinimo != null ? `mínimo ${qtd(p.estoqueMinimo, p.unidade)}` : null, situacao === "ok" ? null : ROTULO_SITUACAO_ESTOQUE[situacao]].filter(Boolean).join(" · "),
    };
  }), 10, undefined, ["produto", "produtos"]);
}

/* ───────── as ferramentas ───────── */

const PROPOSTA = "Só PREPARA: a pessoa confirma no cartão.";
const objeto = (properties: Record<string, unknown>, required: string[]) => ({ type: "object", properties, required, additionalProperties: false });
const texto = (description: string) => ({ type: "string", description });
const CLIENTE = texto("O cliente, do jeito que a pessoa disse");

export const FERRAMENTAS_CADASTRO: Ferramenta[] = [
  {
    nome: "preparar_cliente",
    descricao: `Prepara o cadastro de um cliente novo. ${PROPOSTA}`,
    entrada: entradaCliente,
    schema: objeto({
      nome: texto("O nome, com as palavras da pessoa"), tipoPessoa: { type: "string", enum: ["FISICA", "JURIDICA"], description: "FISICA se for nome de gente; JURIDICA se for empresa" },
      documento: texto("CPF ou CNPJ, se a pessoa disse"), telefone: texto("Com o DDD, só os números que a pessoa disse"), email: texto("E-mail, se a pessoa disse"),
    }, ["nome"]),
    exige: [["clientes", "criar"]],
    executar: async (i, ctx) => (await nivelBloqueia(ctx, "novo_cliente")) ?? prepararCliente(i, ctx),
  },
  {
    nome: "preparar_local",
    descricao: `Prepara um local novo (filial, bloco, unidade) num cliente que já existe. ${PROPOSTA}`,
    entrada: entradaLocal,
    schema: objeto({ cliente: CLIENTE, nome: texto("O nome do local") }, ["cliente", "nome"]),
    exige: [["clientes", "editar"]],
    executar: async (i, ctx) => (await nivelBloqueia(ctx, "novo_local")) ?? prepararLocal(i, ctx),
  },
  {
    nome: "preparar_equipamento",
    descricao: `Prepara o cadastro de um equipamento num local do cliente. ${PROPOSTA}`,
    entrada: entradaEquipamento,
    schema: objeto({
      cliente: CLIENTE, local: texto("O local do cliente, se a pessoa disse"), tipo: { type: "string", enum: [...TIPOS], description: "Split de parede ou split sem dizer qual: AR_CONDICIONADO_SPLIT" },
      marca: texto("A marca"), modelo: texto("O modelo, só se a pessoa disse"), capacidade: texto("Em BTU/h ou TR (ex.: 12000)"), ambiente: texto("A sala ou o setor (ex.: Sala 7)"), numeroSerie: texto("Número de série, se a pessoa disse"),
    }, ["cliente", "tipo"]),
    exige: [["equipamentos", "criar"]],
    executar: async (i, ctx) => (await nivelBloqueia(ctx, "novo_equipamento")) ?? prepararEquipamento(i, ctx),
  },
  {
    nome: "estoque_peca",
    descricao: "Quanto tem de uma peça ou de um material no estoque: saldo, o que já está separado para OS e o mínimo.",
    entrada: z.object({ peca: textoCurto(80) }).strict(),
    schema: objeto({ peca: texto("A peça, com as palavras da pessoa (ex.: capacitor de 35)") }, ["peca"]),
    exige: [["estoque", "visualizar"]],
    executar: saldoDaPeca,
  },
];
