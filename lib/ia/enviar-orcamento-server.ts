/**
 * Frivo IA: ENVIAR O ORÇAMENTO AO CLIENTE, por e-mail. NADA sai aqui: a ferramenta acha o orçamento e monta o cartão com o
 * valor, o destinatário e a mensagem inteira. Quem envia é o Confirmar (app/api/ia/acoes/enviar-orcamento), pela mesma regra
 * da tela (lib/orcamentos/envio-server), e só se o orçamento, o destinatário e a mensagem continuarem os do cartão.
 *
 * - Dois orçamentos que servem viram pergunta. "Reenvia" fala do que já foi; "rascunho", do que ainda não foi.
 * - O destinatário é o do cadastro. Outro endereço, WhatsApp e cliente sem e-mail: pela tela do orçamento.
 * - Número, cliente ou valor que não batem: a pessoa confere antes.
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { comEscopo } from "@/lib/escopo/proprios";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { emailConfigAtiva, emailDoOrcamento, textoDoEmail } from "@/lib/email";
import { chaveDiaBR, horaBR } from "@/lib/fuso";
import { bloqueioEnvio } from "@/lib/orcamentos/ciclo";
import { valorComFrequencia, valorDaNegociacao } from "@/lib/orcamentos/valor-da-negociacao";
import { formatarMoeda } from "@/lib/utils";
import { comAbreviacao } from "@/lib/ia/abrir-os-server";
import { citados, mesmoNumero, type Pendencia } from "@/lib/ia/achar-conta-server";
import { escopoOrcamentos, itemDoOrcamento, linhaDoOrcamento, registroDoOrcamento, type OrcamentoAchado } from "@/lib/ia/achar-orcamento-server";
import { diaBR, lista, t, textoCurto, type ContextoIA, type Ferramenta } from "@/lib/ia/base";
import { normalizarFala } from "@/lib/ia/contar";
import { acharCliente, nivelBloqueia, selar, type ResultadoAcao } from "@/lib/ia/ferramentas-acoes";
import { doProblemaDito, palavras, pelaAbreviacao, serve } from "@/lib/ia/palavras-ditas";

const entradaEnvio = z.object({
  orcamento: textoCurto(30).optional(), cliente: textoCurto(120).optional(), servico: textoCurto(160).optional(), valor: z.number().positive().max(100_000_000).optional(),
  canal: z.enum(["email", "whatsapp"]).optional(), email: textoCurto(160).optional(),
}).strict();
type Entrada = z.infer<typeof entradaEnvio>;

/* ───────── o orçamento ───────── */

const SELECT = {
  id: true, codigo: true, nome: true, tipo: true, status: true, validadeEm: true, visualizadoEm: true, enviadoEm: true, totalGeral: true, valorMensal: true, frequenciaContrato: true, intervaloContrato: true,
  clienteId: true, dataVenda: true, descontoAprovacao: true, cliente: { select: { nome: true, nomeFantasia: true } },
} as const;
const ler = (ctx: ContextoIA, where: object, take?: number) => prisma.orcamento.findMany({
  where: comEscopo({ empresaId: ctx.empresaId, ...where }, escopoOrcamentos(ctx)), orderBy: { criadoEm: "desc" }, take, select: SELECT,
});
type Orc = Awaited<ReturnType<typeof ler>>[number];
const nomesDe = (o: Pick<Orc, "cliente">) => [o.cliente.nome, nomeExibido(o.cliente)];

const AINDA = ["RASCUNHO", "ENVIADO", "REPROVADO"];
const perguntar = (l: Orc[], ctx: ContextoIA): Pendencia => ({
  escolher: "orçamento", opcoes: l.slice(0, 5).map((o) => `${o.codigo}, ${nomeExibido(o.cliente)}, ${t(o.nome, 60)}, ${valorComFrequencia(o)}`),
  listas: [lista("Orçamentos", "/orcamentos?periodo=todos", l.length, l.map((o) => itemDoOrcamento(o as OrcamentoAchado, ctx.agora ?? new Date())), 10, undefined, ["orçamento", "orçamentos"])],
});

/** "Reenvia", "de novo", "não receberam": o que já foi. "Rascunho", "ainda não foi": o que falta ir */
const OUTRA_VEZ = /\b(?:re+n?vi\w*|ree?nv\w*|reev\w*|renv\w*|outra vez|(?:mais )?uma vez|(?:de|d|di) ?novo|novamente|segunda via|2a via|repet\w*|ja (?:mand\w*|envi\w*|foi)|nao (?:chegou|ach\w*|receb\w*)|perd\w*)\b/;
const AINDA_NAO = /\b(?:rasc\w*|ainda nao (?:foi|saiu|mand\w*|envi\w*)|nao enviad\w*|falta (?:mandar|enviar|ir))\b/;
const doCiclo = (l: Orc[], ctx: ContextoIA): Orc[] => {
  const fala = normalizarFala(ctx.falas?.[0] ?? ""), de = (status: string) => l.filter((o) => o.status === status);
  const ditos = AINDA_NAO.test(fala) ? de("RASCUNHO") : OUTRA_VEZ.test(fala) ? de("ENVIADO") : [];
  if (ditos.length) return ditos;
  const abertos = l.filter((o) => AINDA.includes(o.status));
  return abertos.length ? abertos : l;
};
/** O mesmo serviço com outro nome no dia a dia */
const servicoDe = (x: string) => normalizarFala(x).replace(/\blimp[ei][sz]a\w*/g, "higienizacao");
const noValor = (o: Orc, valor: number) => Math.round(valorDaNegociacao(o) * 100) === Math.round(valor * 100);

/** "fil." é a filial, "pao kente" é o pão quente. "A loja do Bom Preço" não diz qual das duas: sem a palavra, a dúvida vira pergunta */
const nomeDito = (x: string) => x.replace(/\bfil\b\.?/i, "filial").replace(/k(?=[ei])/gi, "qu").replace(/[()]/g, " ").replace(/(?:^|\s)(?:a )?loja(?: d[aeo])?(?=\s|$)/i, " ").replace(/\s+/g, " ").trim() || x;
/** "MBP" são as iniciais de Mercado Bom Preço */
const iniciais = (nome: string) => palavras(nome).map((p) => p[0]).join("");
const deQuem = <T>(dito: string, l: T[], nomes: (x: T) => string[]) => [...new Set([...citados(dito, l, nomes), ...pelaAbreviacao(dito, l, nomes), ...(dito.length > 2 ? l.filter((x) => nomes(x).some((n) => iniciais(n) === normalizarFala(dito))) : [])])];

async function acharOrcamentoDito(i: Entrada, ctx: ContextoIA): Promise<{ o: Orc; avisos: string[] } | Pendencia> {
  const avisos: string[] = [];
  if (i.orcamento) {
    // "5O4", "orc-5o5": a letra O no lugar do zero
    const dito = i.orcamento.trim().replace(/(?<=\d)o|o(?=\d)/gi, "0"), seq = /(\d+)\D*$/.exec(dito)?.[1]?.replace(/^0+(?=\d)/, "");
    const achados = seq ? (await ler(ctx, { codigo: { endsWith: seq } }, 50)).filter((o) => mesmoNumero(dito, o.codigo)) : [];
    if (!achados.length) return { erro: `Orçamento ${t(i.orcamento, 30)} não encontrado.` };
    if (achados.length > 1) return perguntar(achados, ctx);
    const o = achados[0], nomes = () => nomesDe(o);
    if (i.cliente && !deQuem(nomeDito(i.cliente), [o], nomes).length) return { erro: `O ${o.codigo} é de ${nomeExibido(o.cliente)}, e não de "${t(i.cliente, 60)}".` };
    if (i.valor && !noValor(o, i.valor)) return { erro: `O ${o.codigo} é de ${valorComFrequencia(o)}, e não de ${formatarMoeda(i.valor)}.` };
    if (i.servico && !doProblemaDito(servicoDe(i.servico), [o], (x) => servicoDe(x.nome)).achadas.length) avisos.push(SERVICO_NAO_CONFERE);
    return { o, avisos };
  }
  let achados: Orc[], duvida = false;
  if (i.cliente) {
    const dito = nomeDito(i.cliente);
    const c = await comAbreviacao(dito, (x) => acharCliente(x, ctx));
    if ("cliente" in c && c.cliente) achados = await ler(ctx, { clienteId: c.cliente.id });
    else {
      // "Bom Preço" serve à loja e à filial: só o serviço ou o valor decide. "Merc b. preço" vale entre quem tem orçamento
      const todos = await ler(ctx, {}, 500);
      achados = deQuem(dito, todos, nomesDe);
      if (!achados.length) achados = pelaAbreviacao(dito, todos, (o) => nomesDe(o).map((n) => `${n} ${o.nome}`));
      // A palavra dita que não é do nome nem do serviço desfaz a escolha: "bom preço fil." não é a loja
      achados = achados.filter((o) => { const dele = palavras([...nomesDe(o), o.nome].join(" ")); return palavras(dito).every((p) => p.length < 3 || serve(p, dele)); });
      duvida = new Set(achados.map((o) => o.clienteId)).size > 1;
      if (!achados.length) return c as Pendencia;
    }
    if (!achados.length) return { erro: `Nenhum orçamento de ${"cliente" in c && c.cliente ? nomeExibido(c.cliente) : t(i.cliente, 60)}.` };
  } else if (i.servico || i.valor) achados = await ler(ctx, {}, 500);
  else {
    const abertos = await ler(ctx, { status: { in: ["RASCUNHO", "ENVIADO"] } }, 50);
    return abertos.length ? perguntar(doCiclo(abertos, ctx), ctx) : { erro: "Nenhum orçamento a enviar." };
  }
  if (i.valor) {
    const noPreco = achados.filter((o) => noValor(o, i.valor!));
    if (!noPreco.length) return { erro: `Nenhum orçamento${i.cliente ? ` de ${t(i.cliente, 60)}` : ""} no valor de ${formatarMoeda(i.valor)}.` };
    achados = noPreco;
  }
  if (i.servico) {
    const r = doProblemaDito(servicoDe(i.servico), achados, (o) => servicoDe(o.nome));
    if (r.achadas.length && !(r.soGenerica && !i.cliente && !i.valor)) achados = r.achadas;
    else if (!i.cliente && !i.valor) return { erro: `Nenhum orçamento fala de "${t(i.servico, 60)}".` };
    else avisos.push(SERVICO_NAO_CONFERE);
    if (r.soGenerica && duvida) return perguntar(doCiclo(achados, ctx), ctx);
  }
  if (new Set(achados.map((o) => o.clienteId)).size > 1 && duvida) return perguntar(doCiclo(achados, ctx), ctx);
  const servem = doCiclo(achados, ctx);
  return servem.length > 1 ? perguntar(servem, ctx) : { o: servem[0], avisos };
}
const SERVICO_NAO_CONFERE = "O serviço dito não confere com o nome do orçamento.";

/* ───────── o que o cartão mostra ───────── */

const marca = (x: unknown) => createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 16);

/** O orçamento e o e-mail como estão agora, com uma marca de cada parte: é o que o Confirmar compara */
export async function estadoDoEnvio(orcamentoId: string, ctx: ContextoIA) {
  const o = await prisma.orcamento.findFirst({
    where: comEscopo({ id: orcamentoId, empresaId: ctx.empresaId }, escopoOrcamentos(ctx)),
    select: {
      ...SELECT, servicos: { orderBy: { id: "asc" }, select: { descricao: true, quantidade: true, valorTotal: true } }, produtos: { orderBy: { id: "asc" }, select: { descricao: true, quantidade: true, valorTotal: true } },
      eventos: { where: { tipo: { in: ["ENVIADO", "ENVIADO_EMAIL", "ENVIADO_WHATSAPP"] } }, orderBy: { criadoEm: "desc" }, take: 1, select: { id: true, criadoEm: true } },
    },
  });
  if (!o) return null;
  const email = await emailDoOrcamento(o.id);
  const mensagem = "erro" in email ? null : await textoDoEmail(ctx.empresaId, email);
  const marcas = {
    valor: valorComFrequencia(o), validade: o.validadeEm?.toISOString().slice(0, 10) ?? "", itens: marca([o.nome, o.servicos, o.produtos]),
    destinatario: "erro" in email ? "" : [email.para, ...email.cc].join(", "), mensagem: marca(mensagem), envio: o.eventos[0]?.id ?? "", situacao: o.status as string,
  };
  return { o, email, mensagem, marcas };
}
export type MarcasDoEnvio = NonNullable<Awaited<ReturnType<typeof estadoDoEnvio>>>["marcas"];

const MUDOU: [keyof MarcasDoEnvio, string][] = [
  ["valor", "O valor do orçamento mudou"], ["destinatario", "O destinatário mudou no cadastro"], ["validade", "A validade do orçamento mudou"], ["itens", "Os itens do orçamento mudaram"],
  ["envio", "O orçamento já foi enviado"], ["mensagem", "A mensagem do e-mail mudou"], ["situacao", "A situação do orçamento mudou"],
];
/** A primeira parte que não é mais a do cartão. `menos`: o que o próprio envio muda */
export function oQueMudou(antes: MarcasDoEnvio, agora: MarcasDoEnvio | undefined, menos: (keyof MarcasDoEnvio)[] = []): string | null {
  if (!agora) return "O orçamento não foi encontrado. Atualize a página.";
  const m = MUDOU.find(([k]) => !menos.includes(k) && antes[k] !== agora[k]);
  return m ? `${m[1]} depois do cartão. Peça de novo no chat.` : null;
}

/** Cada linha do cartão leva até 300 letras: a mensagem longa da empresa continua na linha de baixo, inteira */
const linhasDaMensagem = (paragrafos: string[]) => (paragrafos.join(" ").match(/.{1,270}(?:\s|$)|\S{1,270}/g) ?? []).map((x, n) => (n ? x.trim() : `Mensagem: ${x.trim()}`));

async function prepararEnvio(i: Entrada, ctx: ContextoIA): Promise<ResultadoAcao | Pendencia> {
  const achado = await acharOrcamentoDito(i, ctx);
  if (!("o" in achado)) return achado;
  const { o, avisos } = achado, agora = ctx.agora ?? new Date();
  // Não sai daqui: o motivo e o orçamento, para a pessoa seguir pela tela dele
  const naTela = (erro: string): Pendencia => ({ erro, listas: [lista("Orçamento", `/orcamentos/${o.id}`, 1, [itemDoOrcamento(o as OrcamentoAchado, agora)], 1, undefined, ["orçamento", "orçamentos"])] });
  if (o.status === "APROVADO" || o.status === "CONVERTIDA") return naTela(`O ${o.codigo} já está aprovado. O pedido de venda é enviado pela tela dele.`);
  const bloqueio = bloqueioEnvio(o, agora);
  if (bloqueio) return naTela(`O ${o.codigo} não pode ser enviado. ${bloqueio.replace(/\.?$/, ".")}`);
  if (i.canal === "whatsapp") return naTela(`O envio do ${o.codigo} por WhatsApp é pela tela do orçamento.`);

  const e = (await estadoDoEnvio(o.id, ctx))!;
  if ("erro" in e.email) return naTela(`O ${o.codigo} não sai por e-mail. ${e.email.erro}`);
  const { para, cc } = e.email;
  if (i.email && ![para, ...cc].some((x) => x.toLowerCase() === i.email!.trim().toLowerCase())) return naTela(`O e-mail do cadastro é ${para}. Para enviar o ${o.codigo} a outro endereço, altere o contato do cliente.`);
  if (!(await emailConfigAtiva(ctx.empresaId))) return naTela("O e-mail da empresa não está configurado. O envio é pela tela do orçamento.");
  if (!e.mensagem) return naTela("O modelo de e-mail Orçamento enviado está desligado em Configurações.");

  const ultimo = e.o.eventos[0]?.criadoEm ?? e.o.enviadoEm;
  const quando = ultimo && (chaveDiaBR(ultimo) === chaveDiaBR(agora) ? `hoje, às ${horaBR(ultimo)}` : `em ${diaBR(ultimo)}`);
  return selar(ctx, "enviar_orcamento", { orcamentoId: o.id, codigo: o.codigo, marcas: e.marcas }, quando ? "Enviar o orçamento de novo" : "Enviar o orçamento ao cliente", [
    linhaDoOrcamento(o as OrcamentoAchado),
    `Serviço: ${t(o.nome, 120)}`,
    `Total: ${valorComFrequencia(o)}`,
    `Validade: ${o.validadeEm ? diaBR(o.validadeEm) : "não informada"}`,
    `Para: ${para}`,
    ...(cc.length ? [`Cópia: ${cc.join(", ")}`] : []),
    `Assunto: ${e.mensagem.assunto}`,
    ...linhasDaMensagem(e.mensagem.paragrafos),
  ], [
    ...avisos,
    ...(quando && o.status !== "RASCUNHO" ? [`Já enviado ao cliente ${quando}.`] : []),
    ...(o.status === "REPROVADO" ? ["O cliente recusou este orçamento. O envio começa uma nova negociação."] : []),
  ], registroDoOrcamento(o));
}

const texto = (description: string) => ({ type: "string", description });
export const FERRAMENTAS_ENVIO: Ferramenta[] = [{
  nome: "preparar_envio_orcamento",
  descricao: "Prepara o e-mail que envia ou reenvia um orçamento pronto ao cliente. Criar orçamento é preparar_orcamento. Cobrar resposta, boleto e relatório não são aqui.",
  entrada: entradaEnvio,
  schema: {
    type: "object",
    properties: {
      orcamento: texto("Número, se dito"), cliente: texto("Se dito"), servico: texto("O que é o orçamento, se dito"), valor: { type: "number", description: "Só se dito" },
      canal: { type: "string", enum: ["email", "whatsapp"], description: "Só se dito" }, email: texto("Endereço, só se dito"),
    },
    required: [],
  },
  exige: [["orcamentos", "editar"]], mostraValores: true,
  executar: async (i, ctx) => (await nivelBloqueia(ctx, "enviar_orcamento")) ?? prepararEnvio(i, ctx),
}];
