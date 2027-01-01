/**
 * OS DO QUE JÁ FOI FEITO, no servidor: da fala e dos equipamentos lidos (QR ou etiqueta) para o cartão. Só lê.
 *
 * Quem acha cliente, local, equipamento, tipo e técnico é o Abrir OS falando (prepararOs), com as mesmas regras: dois
 * parecidos voltam como opções. O que ele SUGERE sem ter sido dito (o tipo mais usado, o veículo) fica em branco aqui.
 */
import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import { WHERE_QR_NAO_CANCELADO } from "@/lib/qrcode-server";
import { lerValorQr } from "@/lib/tecnico/qr-campo";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { PREFIXO_CADASTRO_CLIENTE, clienteDaEscolha } from "@/lib/clientes/escolha";
import { detalheEquipamento, rotuloEquipamento } from "@/lib/os/vincular-equipamentos";
import { prepararOs } from "@/lib/ia/abrir-os-server";
import { tiposDoTecnico } from "@/lib/tecnico/nova-os-server";
import { entradaOs } from "@/lib/ia/abrir-os-entrada";
import { melhores, nomesCitados, normalizarFala } from "@/lib/ia/entender";
import { aplicarCorrecao, contarPelaRegra } from "@/lib/ia/contar";
import { pedirTextoIA } from "@/lib/ia/texto";
import type { ContextoIA } from "@/lib/ia/base";
import type { ClienteIA, RespostaIA } from "@/lib/ia/assistente";
import { INSTRUCOES_JA_FEITA, lerSaidaJaFeita, noOriginal, validarLeitura, type CampoLido, type LeituraFala } from "@/lib/os/ja-feita/leitura";
import { CARTAO_VAZIO, comDiaDaConclusao, type CartaoJaFeita, type Lido } from "@/lib/os/ja-feita/cartao";

/* ───────── o equipamento, pelo QR ou pela etiqueta ───────── */

const SELECT = {
  id: true, nome: true, marca: true, modelo: true, capacidade: true, potencia: true, patrimonio: true, numeroSerie: true, setor: true, localizacao: true, unidadeId: true, ativo: true,
  tipoEquipamento: { select: { id: true, nome: true } },
  unidade: { select: { id: true, nome: true, clienteId: true, cliente: { select: { id: true, nome: true, nomeFantasia: true, perfilCliente: true } } } },
} as const;
const porIds = (empresaId: string, ids: string[]) => (ids.length ? prisma.equipamento.findMany({ where: { empresaId, id: { in: ids } }, select: SELECT }) : Promise.resolve([]));
type DoCadastro = Awaited<ReturnType<typeof porIds>>[number];

/** Um por leitura. Etiqueta cancelada, de outra empresa ou sem equipamento não é reconhecida; a série repetida não escolhe */
export async function equipamentosLidos(empresaId: string, p: { qrs: string[]; series: string[] }): Promise<{ equipamentos: DoCadastro[]; avisos: string[] }> {
  const avisos: string[] = [], ids = new Set<string>();
  if (p.qrs.length && !(await temModulo(empresaId, "qrcodes"))) avisos.push("O módulo QR Codes está desligado.");
  else for (const lido of p.qrs) {
    const { token, codigo } = lerValorQr(lido);
    const qr = await prisma.qrcode.findFirst({ where: { empresaId, ...WHERE_QR_NAO_CANCELADO, OR: [{ tokenPublico: token }, { codigo }] }, select: { equipamentoId: true } });
    if (qr?.equipamentoId) ids.add(qr.equipamentoId);
    else avisos.push("QR Code não reconhecido.");
  }
  for (const serie of p.series) {
    const achados = await prisma.$queryRaw<{ id: string }[]>`SELECT id FROM equipamentos WHERE empresa_id = ${empresaId} AND ativo AND lower(btrim(numero_serie)) = lower(${serie.trim()}) LIMIT 2`;
    if (achados.length === 1) ids.add(achados[0].id);
    else avisos.push(achados.length ? `Mais de um equipamento com o número de série ${serie}. Vincule o certo.` : `Número de série ${serie} não encontrado no cadastro.`);
  }
  const lidos = await porIds(empresaId, [...ids]);
  for (const e of lidos.filter((x) => !x.ativo)) avisos.push(`${rotuloEquipamento(e)} está inativo no cadastro.`);
  return { equipamentos: lidos.filter((e) => e.ativo), avisos };
}

/* ───────── a fala ───────── */

/** O modelo aponta, a regra confere. Sem modelo (ou com ele fora do ar), fica o que a regra lê */
export async function lerFala(fala: string, agora: Date, o: { comModelo: boolean; cliente?: ClienteIA }): Promise<{ leitura: LeituraFala; uso: RespostaIA | null; erro: string | null }> {
  if (!o.comModelo || !fala.trim()) return { leitura: validarLeitura(null, fala, agora), uso: null, erro: null };
  try {
    const r = await pedirTextoIA({ instrucoes: INSTRUCOES_JA_FEITA, texto: `<relato>\n${fala}\n</relato>`, cliente: o.cliente, maxTokens: 1200, recusa: "Não foi possível ler o relato. Preencha os campos." });
    return { leitura: validarLeitura(lerSaidaJaFeita(r.resposta), fala, agora), uso: r, erro: null };
  } catch (e) {
    return { leitura: validarLeitura(null, fala, agora), uso: null, erro: e instanceof Error ? e.message : "A IA está indisponível no momento." };
  }
}

/** Sem modelo: o nome do cadastro que aparece inteiro na fala. Nome pela metade não escolhe: fica em branco */
export async function completarPeloCadastro(l: LeituraFala, fala: string, ctx: ContextoIA): Promise<LeituraFala> {
  const n = normalizarFala(fala);
  const citado = <T extends { nome: string; nomeFantasia?: string | null }>(itens: T[]) => {
    const topo = melhores(nomesCitados(n, itens.map((x) => ({ x, nomes: [x.nome, x.nomeFantasia] })))).filter((a) => a.batida.todas);
    return topo.length === 1 ? { valor: topo[0].item.x.nome, trecho: noOriginal(fala, topo[0].batida.trecho.join(" ")) } : undefined;
  };
  const [clientes, tecnicos, tipos] = await Promise.all([
    l.cliente ? [] : prisma.cliente.findMany({ where: { empresaId: ctx.empresaId, ativo: true, perfilCliente: true }, orderBy: { atualizadoEm: "desc" }, take: 2000, select: { nome: true, nomeFantasia: true } }),
    l.tecnico || l.equipe ? [] : prisma.tecnico.findMany({ where: { empresaId: ctx.empresaId, ativo: true }, select: { nome: true } }),
    l.tipo ? [] : prisma.tipoOs.findMany({ where: { empresaId: ctx.empresaId, ativo: true }, select: { nome: true } }),
  ]);
  const cliente = l.cliente ?? citado(clientes), tecnico = l.tecnico ?? (l.equipe ? undefined : citado(tecnicos)), tipo = l.tipo ?? citado(tipos);
  return { ...l, ...(cliente && { cliente }), ...(tecnico && { tecnico }), ...(tipo && { tipo }) };
}

/** O material citado, sem equipamento: a mesma leitura do Contar o que foi feito, com a OS inteira no lugar do aparelho */
export function materiaisDaFala(fala: string): CartaoJaFeita["materiais"] {
  if (!fala) return [];
  const r = contarPelaRegra(aplicarCorrecao(fala), { equipamentos: [{ id: "os", nome: "", apelidos: [], itens: [], respostas: {} }], atualId: "os", pmoc: false });
  return r.equipamentos.flatMap((e) => e.pecas).map((x) => ({ descricao: x.descricao.slice(0, 160), quantidade: x.quantidade, unidade: x.unidade.slice(0, 12), trecho: x.trecho }));
}

/* ───────── o cartão ───────── */

type Entrada = Partial<Record<"cliente" | "local" | "tipo" | "tecnico" | "equipe", string>> & { equipamentos?: string[]; outrosTecnicos?: string[] };
/** O toque numa opção ("Padaria Pão Quente · Campinas"), no lugar do que foi dito */
export type Escolhas = Partial<Record<"cliente" | "local" | "equipamentos" | "tipo" | "executor", string>>;
const CAMPO: Record<keyof Entrada, CampoLido> = { cliente: "cliente", local: "local", tipo: "tipo", tecnico: "executor", equipe: "executor", equipamentos: "equipamentos", outrosTecnicos: "executor" };

export async function montarCartao(p: { fala: string; leitura: LeituraFala; escolhas: Escolhas; lidos: DoCadastro[]; avisosDaLeitura: string[]; /** App do técnico: a OS é dele, e o nome dito na fala não escolhe outro */ soEu?: boolean }, ctx: ContextoIA): Promise<Lido> {
  const l = p.leitura;
  const opcoes: Lido["opcoes"] = {}, avisos: Lido["avisos"] = {}, trechos: Lido["trechos"] = {};
  const { lidos } = p;
  // O equipamento lido diz de quem ele é: o cliente e o local saem do cadastro dele
  const donos = new Map(lidos.flatMap((e) => (e.unidade?.cliente ? [[e.unidade.clienteId, e.unidade.cliente] as const] : [])));
  const dono = donos.size === 1 ? [...donos.values()][0] : null;
  const lugares = [...new Set(lidos.map((e) => e.unidadeId))];
  if (donos.size > 1) avisos.equipamentos = "Os equipamentos lidos são de clientes diferentes. Remova os que não são deste serviço.";
  else if (p.avisosDaLeitura.length) avisos.equipamentos = [...new Set(p.avisosDaLeitura)].join(" ");

  const completa: Entrada = {
    cliente: dono?.nome ?? p.escolhas.cliente ?? l.cliente?.valor,
    local: p.escolhas.local ?? (lidos.length ? undefined : l.local?.valor),
    // Com o equipamento lido, o que a fala chama de "o split" é ele: não procura outro
    equipamentos: p.escolhas.equipamentos ? [p.escolhas.equipamentos] : lidos.length ? undefined : l.equipamentos?.map((e) => e.valor),
    tipo: p.escolhas.tipo ?? l.tipo?.valor,
    ...(!p.soEu && { tecnico: p.escolhas.executor ?? l.tecnico?.valor, equipe: p.escolhas.executor ? undefined : l.equipe?.valor, outrosTecnicos: l.outros?.map((o) => o.valor) }),
  };
  const chaves = (Object.keys(completa) as (keyof Entrada)[]).filter((k) => completa[k]?.length);
  const tentar = async (e: Entrada) => {
    const lida = entradaOs.safeParse(e);
    return lida.success ? prepararOs(lida.data, ctx) : { erro: lida.error.issues[0]?.message ?? "Não encontrado." };
  };

  let r = completa.cliente ? await tentar(Object.fromEntries(chaves.map((k) => [k, completa[k]])) as Entrada) : null;
  if (r && !("proposta" in r)) {
    // Algum campo não fecha: entra um de cada vez, e o que não fechar fica em branco com o motivo
    let vale: Entrada = {}; r = null;
    for (const k of chaves) {
      const tentada = { ...vale, [k]: completa[k] }, x = await tentar(tentada);
      if ("proposta" in x) { vale = tentada; r = x; continue; }
      if ("opcoes" in x && Array.isArray(x.opcoes)) opcoes[CAMPO[k]] = x.opcoes;
      else if ("erro" in x && typeof x.erro === "string") avisos[CAMPO[k]] = x.erro;
      if (k === "cliente") break; // sem o cliente, local e equipamento não têm onde ser procurados
    }
  }
  const f = r && "proposta" in r ? r.proposta.formulario : undefined;
  const eDoLido = !dono || !f || clienteDaEscolha(f.clienteId) === dono.id;
  const cartao: CartaoJaFeita = comDiaDaConclusao({ ...CARTAO_VAZIO, nomes: {}, dia: l.dia?.valor ?? "", inicio: l.inicio?.valor ?? "", fim: l.fim?.valor ?? "", descricao: l.servico?.valor ?? "" });
  if (f && eDoLido) {
    const tipoDito = !!completa.tipo && !opcoes.tipo && !avisos.tipo;
    Object.assign(cartao, {
      clienteId: f.clienteId, unidadeId: f.unidadeId, contratoId: f.contratoId, tipoOsId: tipoDito ? f.tipoOsId : "", equipamentos: f.equipamentos,
      tecnicos: f.tecnicos, responsavelId: f.responsavelId, equipeId: f.equipeId, nomes: f.nomes,
    });
    for (const a of f.avisos) if (a.campo === "cliente" || a.campo === "local" || a.campo === "equipamentos") avisos[a.campo] ??= a.texto;
  }
  if (lidos.length && donos.size <= 1) {
    cartao.equipamentos = [...lidos.map((e) => ({ id: e.id, nome: rotuloEquipamento(e), detalhe: detalheEquipamento(e, false) })), ...cartao.equipamentos.filter((e) => !lidos.some((x) => x.id === e.id))];
    if (dono) {
      // Homônimos: vale o cadastro do equipamento, não o nome
      if (!eDoLido || !cartao.clienteId) cartao.clienteId = dono.perfilCliente ? dono.id : `${PREFIXO_CADASTRO_CLIENTE}${dono.id}`;
      cartao.nomes = { ...cartao.nomes, [cartao.clienteId]: nomeExibido(dono) };
      delete opcoes.cliente; delete avisos.cliente;
    }
    const onde = lugares.length === 1 ? lidos[0].unidade : null;
    if (onde) { cartao.unidadeId = onde.id; cartao.nomes = { ...cartao.nomes, [onde.id]: onde.nome }; delete opcoes.local; delete avisos.local; }
  }

  if (cartao.clienteId && !dono && l.cliente && !p.escolhas.cliente) trechos.cliente = l.cliente.trecho;
  if (cartao.unidadeId && !lidos.length && l.local && !p.escolhas.local) trechos.local = l.local.trecho;
  if (cartao.equipamentos.length && !lidos.length && l.equipamentos) trechos.equipamentos = l.equipamentos.map((e) => e.trecho).join("; ");
  if (cartao.tipoOsId && l.tipo && !p.escolhas.tipo) trechos.tipo = l.tipo.trecho;
  if (cartao.tecnicos.length && !p.escolhas.executor) trechos.executor = [l.equipe, l.tecnico, ...(l.outros ?? [])].flatMap((x) => (x ? [x.trecho] : [])).join("; ");
  for (const k of ["servico", "dia", "inicio", "fim"] as const) if (l[k]) trechos[k] = l[k]!.trecho;
  if (cartao.diaFim) trechos.diaFim = trechos.dia;
  const eu = ctx.tecnicoId ? await prisma.tecnico.findFirst({ where: { id: ctx.tecnicoId, empresaId: ctx.empresaId, ativo: true }, select: { id: true, nome: true } }) : null;
  if (p.soEu && eu) {
    Object.assign(cartao, { tecnicos: [eu], responsavelId: eu.id, equipeId: null, equipeIds: undefined, contratoId: "" });
    delete trechos.executor; delete opcoes.executor; delete avisos.executor;
    // Só os tipos que ele atende: outro, a abertura recusaria
    if (cartao.tipoOsId && !(await tiposDoTecnico(ctx.empresaId, eu.id)).some((t) => t.id === cartao.tipoOsId)) { cartao.tipoOsId = ""; delete trechos.tipo; avisos.tipo = "Tipo de OS fora das habilidades do cadastro."; }
  }
  // Com equipamento, o material é proposto no checklist dele
  if (!cartao.equipamentos.length) cartao.materiais = materiaisDaFala(p.fala);
  return { cartao, trechos, opcoes, avisos, eu, leitura: l };
}
