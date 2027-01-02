/**
 * Frivo IA, dia a dia pela conversa: o cliente, o local e os equipamentos ditos numa frase só, num cartão só.
 * "Cadastra a Mercearia da Praça, loja do centro, com um split Elgin de 12 mil no salão."
 *
 * Só PREPARA. O que já existe é usado, nunca repetido: o cartão diz o que é novo e o que já está cadastrado. O que a
 * pessoa não disse vira pergunta (a marca, o local) ou aviso (o modelo). Nome parecido, mas não igual, também.
 */
import { TipoEquipamento } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { lista, nomeCli, podeCtx, t, textoCurto, type ContextoIA } from "@/lib/ia/base";
import { citados, type Pendencia } from "@/lib/ia/achar-conta-server";
import { falaNoNome, normalizarFala } from "@/lib/ia/entender";
import { acharClientesIA, rotulosDosClientes } from "@/lib/ia/nomes-server";
import { selar, type ResultadoAcao } from "@/lib/ia/ferramentas-acoes";
import { faltandoNoCliente, resumoFaltando, SELECT_PREFERENCIAS_CLIENTE } from "@/lib/clientes/campos-obrigatorios";
import { cadastroComMesmoDocumento, msgCadastroExistente } from "@/lib/clientes/cadastro-existente-server";
import { erroDocumentoCliente } from "@/lib/clientes/documento-server";
import { enderecoPrincipalEmUmaLinha, mesmoEndereco, temEndereco } from "@/lib/clientes/endereco-principal";
import { nomeOuFabricante } from "@/lib/equipamento-descricao";
import { caixaNome } from "@/lib/texto/zod";
import { formatarTelefone, LABELS_TIPO_EQUIPAMENTO } from "@/lib/utils";
import { capacidadeDita, marcaDita, palavraCerta, tipoDito, UFS } from "@/lib/ia/equipamento-dito";

type Resultado = ResultadoAcao | Pendencia;
export const SEM_MODELO = "Não informado";
/** O que um cartão mostra inteiro, e o que um Confirmar grava em poucos segundos */
const MAX_ITENS = 5, MAX_EQUIPAMENTOS = 10;
/** A opção de quem não é nenhum dos parecidos */
export const CADASTRO_NOVO = "Cadastro novo", LOCAL_NOVO = "Local novo";

const igual = (a: string | null | undefined, b: string) => !!a && normalizarFala(a) === normalizarFala(b);
const digitos = (s: string) => s.replace(/\D/g, "");
/** Ditado, o nome chega todo em minúsculas ("mercearia da praça"): só nesse caso ganha as iniciais; digitado fica como veio */
export const nomeDito = (s: string) => {
  const x = caixaNome(s);
  return /\p{Lu}/u.test(x) ? x : x.replace(/\S+/g, (p, em: number, tudo: string) => ((em > 0 && /^(d[aeo]s?|e)$/.test(p)) || (/^[aà]$/.test(p) && em > 0 && em + p.length < tudo.length) ? p : p.charAt(0).toUpperCase() + p.slice(1)));
};

/** As abreviaturas de antes do nome do lugar: "un. infantil", "fil. centro" */
const LUGAR_CURTO: Record<string, string> = { un: "unidade", fil: "filial", lj: "loja", faz: "fazenda" };
const LUGARES = ["filial", "unidade", "loja", "matriz", "galpao", "bloco", "predio", "anexo", "deposito", "escritorio"];
/** "filal centro" → "Filial Centro": só a palavra que diz que tipo de lugar é; o resto do nome fica como foi dito */
const nomeDoLocal = (s: string) => {
  const [primeira = "", ...resto] = s.trim().split(/\s+/), dita = normalizarFala(primeira), certa = Object.hasOwn(LUGAR_CURTO, dita) ? LUGAR_CURTO[dita] : palavraCerta(dita, LUGARES);
  return nomeDito([certa && certa !== dita ? certa : primeira, ...resto].join(" "));
};

/* ───────── quem é o cliente ───────── */

export interface ClienteDito { nome: string; tipoPessoa?: "FISICA" | "JURIDICA"; documento?: string; telefone?: string; email?: string }
type Identificacao = { tipoPessoa: "FISICA" | "JURIDICA"; contato: Record<string, string>; linhas: string[] };

/** O documento e os contatos, conferidos como na tela, com as linhas do cartão */
export function identificar(i: ClienteDito): Identificacao | Pendencia {
  const doc = digitos(i.documento ?? "");
  const tipoPessoa = doc.length === 11 ? "FISICA" : doc.length === 14 ? "JURIDICA" : i.tipoPessoa ?? "JURIDICA";
  const invalido = i.documento ? erroDocumentoCliente(tipoPessoa, i.documento) : null;
  if (invalido) return { erro: invalido };
  const fone = digitos(i.telefone ?? "");
  if (i.telefone && fone.length !== 10 && fone.length !== 11) return { faltando: "o telefone com o DDD" };
  // Onze números com 9 depois do DDD é celular: vai no campo do WhatsApp
  const celular = fone.length === 11 && fone[2] === "9";
  return {
    tipoPessoa,
    contato: { ...(i.documento && { cpfCnpj: i.documento }), ...(fone && { [celular ? "celular" : "telefone"]: formatarTelefone(fone) }), ...(i.email && { email: i.email }) },
    linhas: [
      `Tipo: ${tipoPessoa === "FISICA" ? "Pessoa física" : "Pessoa jurídica"}`,
      ...(i.documento ? [`${tipoPessoa === "FISICA" ? "CPF" : "CNPJ"}: ${i.documento}`] : []),
      ...(fone ? [`${celular ? "Celular" : "Telefone"}: ${formatarTelefone(fone)}`] : []),
      ...(i.email ? [`E-mail: ${i.email}`] : []),
    ],
  };
}

const VERBO = String.raw`\b(cadastr|inclu|adicion|cri[ae]|registr|abr[aei]|lanc|poe|coloc)\w* (ai |ja |mais )?(o |a |um |uma |esse |essa |este |esta |outr[oa] )?`;
const DIZ_CLIENTE_NOVO = new RegExp(String.raw`\b(cli|client\w*|cadastro) nov[oa]\b|\b(nov[oa]|nv) (cli|client\w*|cadastro)\b|\b(nao|n) e [oa]\b|${VERBO}client`);
const DIZ_LOCAL_NOVO = new RegExp(String.raw`\b(local|filial|loja|unidade|endereco) nov[oa]\b|\bnov[oa] (local|filial|loja|unidade|endereco)\b|${VERBO}(local|filial|loja|unidade)\b`);
const disse = (ctx: ContextoIA, r: RegExp) => (ctx.falas ?? []).some((f) => r.test(normalizarFala(f)));

type Achado = { novo: true; parecidos: { id: string; nome: string }[] } | { novo: false; id: string; nome: string };

/** "hosp sta clara" também é procurado por extenso: abreviatura não pode virar um segundo cadastro do mesmo cliente */
const POR_EXTENSO: Record<string, string> = { hosp: "hospital", sta: "santa", sto: "santo", esc: "escola", rest: "restaurante", merc: "mercado", pad: "padaria", clin: "clinica", cond: "condominio", farm: "farmacia", dr: "doutor", dra: "doutora" };
const porExtenso = (s: string) => normalizarFala(s).split(" ").map((p) => (Object.hasOwn(POR_EXTENSO, p) ? POR_EXTENSO[p] : p)).join(" ");

async function quemEhOCliente(i: ClienteDito, ctx: ContextoIA): Promise<Achado | Pendencia> {
  const usar = async (id: string): Promise<Achado | Pendencia> => {
    const c = await prisma.cliente.findFirstOrThrow({ where: { id, empresaId: ctx.empresaId }, select: { id: true, nome: true, nomeFantasia: true, ativo: true, perfilCliente: true } });
    const nome = nomeCli(c)!;
    if (!c.ativo) return { erro: `O cadastro ${nome} está inativo. Reative na tela Clientes.` };
    return c.perfilCliente ? { novo: false, id, nome } : { erro: `${nome} ainda não é cliente. Marque o tipo Cliente no cadastro.` };
  };
  const mesmoDoc = i.documento ? await cadastroComMesmoDocumento(ctx.empresaId, i.documento) : null;
  if (mesmoDoc) return mesmoDoc.tipo === "cliente" ? usar(mesmoDoc.id) : { erro: msgCadastroExistente(mesmoDoc) };

  let parecidos = await acharClientesIA(i.nome, ctx.empresaId, { take: 6, todos: true });
  const extenso = porExtenso(i.nome), abreviado = extenso !== normalizarFala(i.nome);
  if (!parecidos.length && abreviado) parecidos = await acharClientesIA(extenso, ctx.empresaId, { take: 6, todos: true });
  // A opção tocada na pergunta ("Padaria São João · Campinas", "Bom Preço (Cliente)") já é um cadastro só
  const opcao = / \(Cliente[^)]*\)$| · /.test(i.nome);
  const iguais = parecidos.filter((c) => [i.nome, extenso].some((n) => igual(c.nome, n) || igual(c.nomeFantasia, n)));
  if (iguais.length === 1) return usar(iguais[0].id);
  const comTipo = (l: typeof parecidos) => rotulosDosClientes(l).slice(0, 4).map((r) => `${r} (Cliente)`);
  if (iguais.length) return { escolher: "cadastro", opcoes: comTipo(iguais) };
  if (!parecidos.length || disse(ctx, DIZ_CLIENTE_NOVO)) return { novo: true, parecidos: parecidos.slice(0, 3).map((c) => ({ id: c.id, nome: nomeCli(c)! })) };
  // Um só com todas as palavras ditas é ele, como em qualquer pedido pelo nome
  if (parecidos.length === 1 && (opcao || [i.nome, extenso].some((n) => falaNoNome(n, [parecidos[0].nomeFantasia, parecidos[0].nome].filter(Boolean).join(" "))))) return usar(parecidos[0].id);
  return { escolher: "cadastro", opcoes: [...comTipo(parecidos), CADASTRO_NOVO] };
}

/* ───────── o local ───────── */

const enderecoDito = z.object({
  logradouro: textoCurto(160).optional(), numero: textoCurto(20).optional(), bairro: textoCurto(80).optional(), cidade: textoCurto(80).optional(), estado: textoCurto(20).optional(), cep: textoCurto(12).optional(),
}).strict();
type EnderecoDito = z.infer<typeof enderecoDito>;

/** O endereço com a grafia do cadastro; CEP e estado que a tela recusaria viram pergunta */
function endereco(e: EnderecoDito | undefined): { nos: EnderecoDito | null } | Pendencia {
  if (!e || !Object.values(e).some(Boolean)) return { nos: null };
  const cep = digitos(e.cep ?? ""), uf = e.estado?.trim().toUpperCase();
  if (e.cep && cep.length !== 8) return { faltando: "o CEP com os 8 números" };
  if (uf && !UFS.has(uf)) return { faltando: "a sigla do estado" };
  const nos = {
    ...(e.logradouro && { logradouro: nomeDito(e.logradouro) }), ...(e.numero && { numero: e.numero }), ...(e.bairro && { bairro: nomeDito(e.bairro) }),
    ...(e.cidade && { cidade: nomeDito(e.cidade) }), ...(uf && { estado: uf }), ...(cep && { cep: `${cep.slice(0, 5)}-${cep.slice(5)}` }),
  };
  return temEndereco({ endereco: nos.logradouro, cep: nos.cep, cidade: nos.cidade }) ? { nos } : { faltando: "a rua ou o CEP do endereço" };
}
const noCliente = ({ logradouro, ...resto }: EnderecoDito) => ({ ...(logradouro && { endereco: logradouro }), ...resto });

type Local = { novo: false; id: string; nome: string } | { novo: true; nome: string; existentes: string[]; mesmoLugar?: string };

async function qualLocal(clienteId: string, dito: string | undefined, onde: EnderecoDito | null, ctx: ContextoIA): Promise<Local | Pendencia> {
  const todos = await prisma.unidade.findMany({
    where: { empresaId: ctx.empresaId, clienteId }, orderBy: { nome: "asc" }, select: { id: true, nome: true, ativo: true, logradouro: true, numero: true, cep: true },
  });
  const ativos = todos.filter((l) => l.ativo);
  if (!dito) {
    if (onde) return { faltando: "o nome do local novo" };
    if (ativos.length === 1) return { novo: false, id: ativos[0].id, nome: ativos[0].nome };
    return ativos.length ? { escolher: "local", opcoes: ativos.slice(0, 5).map((l) => l.nome) } : { faltando: "o local do cliente (o nome ou o endereço)" };
  }
  const mesmo = todos.find((l) => l.ativo && igual(l.nome, dito)) ?? todos.find((l) => igual(l.nome, dito));
  if (mesmo) return mesmo.ativo ? { novo: false, id: mesmo.id, nome: mesmo.nome } : { erro: `O local ${mesmo.nome} está inativo no cadastro do cliente.` };
  const parecidos = disse(ctx, DIZ_LOCAL_NOVO) ? [] : citados(dito, ativos, (l) => [l.nome]);
  if (parecidos.length === 1 && falaNoNome(dito, parecidos[0].nome)) return { novo: false, id: parecidos[0].id, nome: parecidos[0].nome };
  if (parecidos.length) return { escolher: "local", opcoes: [...parecidos.slice(0, 4).map((l) => l.nome), LOCAL_NOVO] };
  const ali = onde && ativos.find((l) => mesmoEndereco(l, { endereco: onde.logradouro, numero: onde.numero, cep: onde.cep }));
  return { novo: true, nome: nomeDoLocal(dito), existentes: ativos.map((l) => l.nome), ...(ali && { mesmoLugar: ali.nome }) };
}

/* ───────── os equipamentos ───────── */

const equipamentoDito = z.object({
  tipo: textoCurto(60), marca: textoCurto(80).optional(), modelo: textoCurto(80).optional(), capacidade: textoCurto(40).optional(),
  ambiente: textoCurto(80).optional(), numeroSerie: textoCurto(80).optional(), quantidade: z.number().int().min(1).max(MAX_EQUIPAMENTOS).optional(),
}).strict();

export interface EquipamentoDoCartao { corpo: Record<string, string>; quantidade: number }

async function osEquipamentos(itens: z.infer<typeof equipamentoDito>[], clienteId: string | null, localId: string | null, ctx: ContextoIA): Promise<{ prontos: EquipamentoDoCartao[]; linhas: string[]; avisos: string[] } | Pendencia> {
  const { empresaId } = ctx;
  const [tipos, marcas, noLocal] = await Promise.all([
    prisma.tipoEquipamentoCustom.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true, chaveEnum: true } }),
    prisma.equipamento.findMany({ where: { empresaId }, distinct: ["marca"], take: 500, select: { marca: true } }),
    localId ? prisma.equipamento.findMany({ where: { empresaId, unidadeId: localId, ativo: true }, take: 500, select: { nome: true, marca: true, modelo: true, setor: true } }) : [],
  ]);
  const jaTem: string[] = [], marcasDaEmpresa = marcas.map((m) => m.marca);
  const prontos: EquipamentoDoCartao[] = [], linhas: string[] = [], ocupados: string[] = [], series = new Set<string>();
  const varios = itens.length > 1;
  for (const e of itens) {
    const qual = ` do equipamento${varios ? ` (${[e.tipo, e.ambiente].filter(Boolean).join(", ")})` : ""}`;
    const quantidade = e.quantidade ?? 1;
    if (e.numeroSerie) {
      if (quantidade > 1) return { faltando: "o número de série de cada equipamento" };
      const serie = normalizarFala(e.numeroSerie);
      const mesma = await prisma.equipamento.findFirst({ where: { empresaId, numeroSerie: { equals: e.numeroSerie, mode: "insensitive" } }, select: { id: true, nome: true, marca: true, modelo: true, setor: true, unidade: { select: { clienteId: true } } } });
      // A mesma série no mesmo cliente é o equipamento que já existe: fica como está, e o cartão diz
      if (mesma && mesma.unidade.clienteId === clienteId) { jaTem.push([nomeOuFabricante(mesma), `série ${e.numeroSerie}`, mesma.setor].filter(Boolean).join(", ")); continue; }
      if (mesma) {
        const nome = nomeOuFabricante(mesma);
        return { erro: `Já existe um equipamento com a série ${e.numeroSerie}: ${nome}.`, listas: [lista("Equipamento encontrado", `/equipamentos/${mesma.id}`, 1, [{ rotulo: nome, href: `/equipamentos/${mesma.id}` }], 1, undefined, ["equipamento", "equipamentos"])] };
      }
      if (series.has(serie)) return { erro: `A série ${e.numeroSerie} aparece em dois equipamentos.` };
      series.add(serie);
    }
    // O tipo que a empresa criou, pelo nome; senão, o do Frivo, com as palavras do dia a dia
    const daEmpresa = tipos.find((x) => igual(x.nome, e.tipo));
    const chave = daEmpresa ? (daEmpresa.chaveEnum as TipoEquipamento | null) ?? "OUTRO" : tipoDito(e.tipo);
    if (!chave) return { faltando: `o tipo${qual}: split, cassete, piso-teto ou outro` };
    const tipo = daEmpresa ?? tipos.find((x) => x.chaveEnum === chave);
    if (tipo && !tipo.ativo) return { erro: `O tipo ${tipo.nome} está inativo em Configurações.` };
    if (!e.marca) return { faltando: `a marca${qual}` };
    // "eljin" vira a Elgin que a empresa já usa e "lg", LG; marca desconhecida entra como a pessoa disse
    const citadas = citados(e.marca, marcasDaEmpresa, (m) => [m]);
    const marca = marcaDita(e.marca, marcasDaEmpresa) ?? (citadas.length === 1 ? citadas[0] : nomeDito(e.marca));
    const capacidade = capacidadeDita(e.capacidade, chave), setor = e.ambiente && nomeDito(e.ambiente);
    prontos.push({
      quantidade,
      corpo: {
        tipo: chave, ...(daEmpresa && { tipoEquipamentoId: daEmpresa.id }), marca, modelo: e.modelo ?? SEM_MODELO,
        ...(capacidade && { capacidade }), ...(setor && { setor }), ...(e.numeroSerie && { numeroSerie: e.numeroSerie }),
      },
    });
    linhas.push(`${quantidade > 1 ? `${quantidade} equipamentos` : "Equipamento"}: ${[
      tipo?.nome ?? LABELS_TIPO_EQUIPAMENTO[chave], marca, capacidade, e.modelo && `modelo ${e.modelo}`, e.numeroSerie && `série ${e.numeroSerie}`, setor,
    ].filter(Boolean).join(", ")}`);
    if (setor) ocupados.push(...noLocal.filter((x) => igual(x.setor, setor)).map((x) => `${setor}, ${nomeOuFabricante(x)}`));
  }
  const total = prontos.reduce((s, x) => s + x.quantidade, 0);
  if (total > MAX_EQUIPAMENTOS) return { erro: `São até ${MAX_EQUIPAMENTOS} equipamentos por vez. Para mais, use Importações.` };
  return {
    prontos, linhas,
    avisos: [
      ...(jaTem.length ? [`Já cadastrado, fica como está: ${jaTem.join("; ")}.`] : []),
      ...(ocupados.length ? [`Já há equipamento no mesmo ambiente: ${[...new Set(ocupados)].slice(0, 3).join("; ")}.`] : []),
      ...(itens.some((x) => !x.modelo) ? [`Sem o modelo. Complete na ficha do equipamento.`] : []),
    ],
  };
}

/* ───────── o cartão ───────── */

export const ENTRADA_CONJUNTO = { local: textoCurto(120).optional(), endereco: enderecoDito.optional(), equipamentos: z.array(equipamentoDito).max(MAX_ITENS).optional() };
export type ConjuntoDito = ClienteDito & { local?: string; endereco?: EnderecoDito; equipamentos?: z.infer<typeof equipamentoDito>[] };
export const ehConjunto = (i: ConjuntoDito) => !!i.local || !!i.equipamentos?.length || Object.values(i.endereco ?? {}).some(Boolean);

/** O que o Confirmar grava: o que é novo vai com o corpo da tela; o que já existe, só com o id */
export interface DadosDoConjunto {
  cliente: { id: string; nome: string } | { corpo: Record<string, unknown>; nome: string };
  local: { id: string; nome: string } | { corpo: Record<string, unknown>; nome: string };
  equipamentos: EquipamentoDoCartao[];
}

export async function prepararConjunto(i: ConjuntoDito, ctx: ContextoIA): Promise<Resultado> {
  const itens = i.equipamentos ?? [];
  if (itens.length && !podeCtx(ctx, "equipamentos", "criar")) return { erro: "Sem permissão para cadastrar equipamento. Fale com o administrador." };
  const quem = identificar(i);
  if (!("linhas" in quem)) return quem;
  const onde = endereco(i.endereco);
  if (!("nos" in onde)) return onde;
  const cliente = await quemEhOCliente(i, ctx);
  if (!("novo" in cliente)) return cliente;
  const e = onde.nos, emLinha = e && enderecoPrincipalEmUmaLinha(noCliente(e));
  const avisos: string[] = [], registros: { rotulo: string; href: string }[] = [], linhas: string[] = [];
  let dados: Pick<DadosDoConjunto, "cliente" | "local">, localId: string | null = null;

  if (cliente.novo) {
    if (!i.local && !e) return { faltando: "o local do cliente (o nome ou o endereço)" };
    const nome = nomeDito(i.nome), local = i.local ? nomeDoLocal(i.local) : nome;
    const corpo: Record<string, unknown> = {
      tipoPessoa: quem.tipoPessoa, nome, ...quem.contato,
      // O endereço é o do cliente, e a rota cria o local principal com ele; com o nome do local, os dois são o mesmo lugar
      ...(e && noCliente(e)), ...(i.local && { unidades: [{ nome: local, principal: true, ...e }] }),
    };
    const cfg = await prisma.configuracao.findUnique({ where: { empresaId: ctx.empresaId }, select: SELECT_PREFERENCIAS_CLIENTE });
    const falta = resumoFaltando(faltandoNoCliente(cfg, corpo));
    if (falta) return { erro: falta };
    dados = { cliente: { corpo, nome }, local: { corpo: {}, nome: local } };
    linhas.push(`Cliente novo: ${nome}`, ...quem.linhas, `Local novo: ${local}`);
    if (cliente.parecidos.length) avisos.push(`Nome parecido já cadastrado: ${cliente.parecidos.map((c) => c.nome).join(", ")}.`);
    registros.push(...cliente.parecidos.map((c) => ({ rotulo: c.nome, href: `/clientes/${c.id}` })));
    if (!e) avisos.push("Sem endereço. Complete no cadastro do cliente.");
  } else {
    const l = await qualLocal(cliente.id, i.local, e, ctx);
    if (!("novo" in l)) return l;
    if (l.novo && !podeCtx(ctx, "clientes", "editar")) return { erro: "Sem permissão para cadastrar local. Fale com o administrador." };
    if (!l.novo && !itens.length) return { erro: `${cliente.nome} já tem o local ${l.nome}.`, listas: [lista("Cadastro encontrado", `/clientes/${cliente.id}`, 1, [{ rotulo: cliente.nome, href: `/clientes/${cliente.id}` }], 1, undefined, ["cliente", "clientes"])] };
    localId = l.novo ? null : l.id;
    dados = { cliente: { id: cliente.id, nome: cliente.nome }, local: l.novo ? { corpo: { clienteId: cliente.id, nome: l.nome, ...e }, nome: l.nome } : { id: l.id, nome: l.nome } };
    linhas.push(`Cliente: ${cliente.nome}, já cadastrado`, l.novo ? `Local novo: ${l.nome}` : `Local: ${l.nome}, já cadastrado`);
    registros.push({ rotulo: cliente.nome, href: `/clientes/${cliente.id}` });
    if (quem.linhas.length > 1) avisos.push(`O cadastro de ${t(cliente.nome, 60)} não muda: documento, telefone e e-mail ficam como estão.`);
    if (l.novo && l.existentes.length) avisos.push(`Locais já cadastrados: ${l.existentes.slice(0, 5).join(", ")}${l.existentes.length > 5 ? ` e mais ${l.existentes.length - 5}` : ""}.`);
    if (l.novo && l.mesmoLugar) avisos.push(`O endereço é o mesmo do local ${l.mesmoLugar}.`);
    if (l.novo && !e) avisos.push("Local sem endereço. Complete no cadastro do cliente.");
    if (!l.novo && e) avisos.push("O endereço do local não muda.");
  }
  if (emLinha && (cliente.novo || !localId)) {
    linhas.push(`Endereço: ${emLinha}`);
    if (!e!.cidade) avisos.push("Endereço sem a cidade. Complete no cadastro do cliente.");
  }
  const equip = itens.length ? await osEquipamentos(itens, cliente.novo ? null : cliente.id, localId, ctx) : { prontos: [], linhas: [], avisos: [] };
  if (!("prontos" in equip)) return equip;
  if (!cliente.novo && localId && !equip.prontos.length) return { erro: `Nada novo para cadastrar em ${cliente.nome}. ${equip.avisos[0]}` };
  // Os quatro avisos que o cartão mostra: os que mudam a decisão vêm primeiro
  return selar(ctx, "novo_conjunto", { ...dados, equipamentos: equip.prontos } satisfies DadosDoConjunto as unknown as Record<string, unknown>,
    "Novo cadastro", [...linhas, ...equip.linhas], [...avisos, ...equip.avisos].slice(0, 4), registros);
}
