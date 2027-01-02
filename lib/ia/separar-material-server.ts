/**
 * Frivo IA: SEPARAR O MATERIAL DA OS. NADA é gravado aqui: a ferramenta acha a OS e o que falta separar dela e monta o
 * cartão; quem grava é o Confirmar (app/api/ia/acoes/separar-material), pela rota da tela.
 *
 * - Sem a quantidade dita, separa o que falta ou o que há no estoque, o que for menor. Dita acima disso: pergunta. Quem
 *   quer separar além do saldo faz pela tela.
 * - A peça que não está no material previsto não entra: incluir é na OS.
 * - Duas OS ou duas peças que servem viram pergunta.
 * - Sem preço nem custo: o cartão é de quantidade.
 */
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { comEscopo } from "@/lib/escopo/proprios";
import { arred, formatarQtd } from "@/lib/estoque/regras";
import { siglaNaTela } from "@/lib/estoque/unidades-medida";
import { faltaSeparar } from "@/lib/estoque/separacao";
import { paraSeparavel, separacaoDaOs, STATUS_FORA_DA_FILA, type MaterialSeparacaoTela } from "@/lib/estoque/separacao-server";
import { citados, type Pendencia } from "@/lib/ia/achar-conta-server";
import { comAbreviacao } from "@/lib/ia/abrir-os-server";
import { numeroDito, quandoVisita, semOs } from "@/lib/ia/achar-visita-server";
import { escopoOs, filtroNumero, lista, t, textoCurto, type ContextoIA, type Ferramenta } from "@/lib/ia/base";
import { porNome } from "@/lib/ia/fechar-os-server";
import { naUnidadeDoCadastro } from "@/lib/ia/fechar-os-unidade";
import { acharCliente, nivelBloqueia, selar, type ResultadoAcao } from "@/lib/ia/ferramentas-acoes";
import { doProblemaDito, palavras, pelaAbreviacao, serve } from "@/lib/ia/palavras-ditas";
import { pecasDitas, quantidadeFoiDita, semNome } from "@/lib/ia/peca-dita";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { LABELS_STATUS_OS } from "@/lib/utils";

const entradaSeparar = z.object({
  os: textoCurto(30).optional(), cliente: textoCurto(120).optional(), servico: textoCurto(160).optional(), tudo: z.boolean().optional(),
  itens: z.array(z.object({ peca: textoCurto(120), quantidade: z.number().positive().max(100_000).optional(), unidade: textoCurto(20).optional() }).strict()).max(15).optional(),
}).strict();
type Entrada = z.infer<typeof entradaSeparar>;

/* ───────── a OS ───────── */

const SELECT_OS = {
  id: true, numero: true, chamadoNumero: true, descricao: true, clienteId: true, cliente: { select: { nome: true, nomeFantasia: true } }, unidade: { select: { nome: true } },
  atividades: { where: { status: "AGENDADA" }, orderBy: [{ dataAgendada: "asc" }, { criadoEm: "asc" }], take: 1, select: { titulo: true, dataAgendada: true, semHorario: true, tecnico: { select: { nome: true } } } },
  materiais: {
    where: { quantidade: { gt: 0 } }, orderBy: [{ ordem: "asc" }, { id: "asc" }],
    select: { id: true, produtoId: true, descricao: true, unidade: true, quantidade: true, quantidadeSeparada: true, quantidadeConsumida: true, estadoSeparacao: true },
  },
} satisfies Prisma.OrdemServicoSelect;
const lerOs = (ctx: ContextoIA, where: object) => prisma.ordemServico.findMany({
  where: comEscopo({ empresaId: ctx.empresaId, status: { notIn: [...STATUS_FORA_DA_FILA] }, ...where }, escopoOs(ctx)), orderBy: { criadoEm: "desc" }, select: SELECT_OS,
});
type Os = Awaited<ReturnType<typeof lerOs>>[number];

const numeroDe = (o: { numero: string; chamadoNumero: string | null }) => o.chamadoNumero ?? o.numero;
const servicoDe = (o: Pick<Os, "descricao">, n: number) => t(o.descricao.replace(/\s+/g, " "), n);
const textoDe = (o: Os) => [o.descricao, o.unidade?.nome, ...o.atividades.map((v) => v.titulo)].filter(Boolean).join(" ");
const nomesDe = (o: Os) => [o.cliente.nome, nomeExibido(o.cliente)];
const faltaNa = (o: Os) => o.materiais.filter((m) => faltaSeparar(paraSeparavel(m)) > 0);

const perguntarOs = (l: Os[], total = l.length): Pendencia => ({
  escolher: "OS", opcoes: l.slice(0, 5).map((o) => `${numeroDe(o)}, ${nomeExibido(o.cliente)}, ${servicoDe(o, 50)}`),
  listas: [lista("OS com material a separar", "/estoque/separacao", total, l.map((o) => ({
    rotulo: `${numeroDe(o)} · ${nomeExibido(o.cliente)}`, detalhe: `${servicoDe(o, 60)} · falta: ${faltaNa(o).slice(0, 3).map((m) => m.descricao).join(", ") || "nada"}`, href: `/ordens/${o.id}`,
  })), 10, undefined, ["OS", "OS"])],
});

/** As OS que têm, entre o que falta separar, tudo o que foi dito */
const comAsPecas = (l: Os[], itens: NonNullable<Entrada["itens"]>) => l.filter((o) => itens.every((i) => pecasDitas(i.peca, faltaNa(o), (m) => m.descricao, porNome).achadas.length));

async function acharOsDoPedido(i: Entrada, ctx: ContextoIA): Promise<{ id: string; avisos: string[] } | Pendencia> {
  const avisos: string[] = [], itens = (i.itens ?? []).filter((x) => !semNome(x.peca));
  if (i.os) {
    // "3O5", "OS-3o1": a letra O no lugar do zero
    const dito = numeroDito(i.os.trim().replace(/(?<=\d)o|o(?=\d)/gi, "0"));
    const os = await prisma.ordemServico.findFirst({ where: comEscopo(filtroNumero(dito, ctx.empresaId), escopoOs(ctx)), orderBy: { criadoEm: "desc" }, select: { id: true, numero: true, chamadoNumero: true, status: true, cliente: { select: { nome: true, nomeFantasia: true } } } });
    if (!os) return semOs(i.os);
    if ((STATUS_FORA_DA_FILA as readonly string[]).includes(os.status)) return { erro: `A ${numeroDe(os)} está ${LABELS_STATUS_OS[os.status]?.toLowerCase() ?? "fechada"}. O material dela não se separa mais.` };
    // O número de uma OS com o nome de outro cliente: um dos dois está errado, e quem sabe é a pessoa
    const nomes = [os.cliente.nome, nomeExibido(os.cliente)];
    if (i.cliente && !citados(i.cliente, [os], () => nomes).length && !pelaAbreviacao(i.cliente, [os], () => nomes).length) return { erro: `A ${numeroDe(os)} é de ${nomeExibido(os.cliente)}, e não de "${t(i.cliente, 60)}".` };
    return { id: os.id, avisos };
  }
  const fila = async () => (await lerOs(ctx, { materiais: { some: { quantidade: { gt: 0 } } } }));
  let achadas: Os[], duvida: Pendencia | null = null;
  if (i.cliente) {
    i.cliente = i.cliente.replace(/\bfil\b\.?/i, "filial");
    const c = await comAbreviacao(i.cliente, (dito) => acharCliente(dito, ctx));
    // "merc b.preço fil.": cada palavra dita é uma do nome, inteira ou abreviada
    const pelasLetras = "erro" in c ? pelaAbreviacao(i.cliente, await prisma.cliente.findMany({ where: { empresaId: ctx.empresaId, ativo: true }, select: { id: true, nome: true, nomeFantasia: true } }), (x) => [x.nome, nomeExibido(x)]) : [];
    const cliente = "cliente" in c && c.cliente ? c.cliente : pelasLetras.length === 1 ? pelasLetras[0] : null;
    if (cliente) {
      achadas = await lerOs(ctx, { clienteId: cliente.id });
      if (!achadas.length) return { erro: `${nomeExibido(cliente)} não tem OS aberta.` };
    } else {
      // "Bom Preço" serve à loja e à filial: a OS só se escolhe se o serviço ou a peça decidir. "Bom preço loja" e o nome
      // com erro valem entre as OS com material
      const todas = await fila(), soPeloNome = [...new Set([...citados(i.cliente, todas, nomesDe), ...pelaAbreviacao(i.cliente, todas, nomesDe)])];
      achadas = soPeloNome.length ? soPeloNome : pelaAbreviacao(i.cliente, todas, (o) => nomesDe(o).map((n) => `${n} ${textoDe(o)}`));
      // "Merc b. preço fil." não é a loja: a palavra que não é do nome nem do serviço dela desfaz a escolha
      achadas = achadas.filter((o) => { const dela = palavras([...nomesDe(o), textoDe(o)].join(" ")); return palavras(i.cliente!).every((p) => p.length < 3 || serve(p, dela)); });
      if (!achadas.length) return c as Pendencia;
      if ("escolher" in c && soPeloNome.length) duvida = c as Pendencia;
    }
  } else if (i.servico) achadas = await fila();
  else {
    const todas = (await fila()).filter((o) => faltaNa(o).length), comElas = itens.length ? comAsPecas(todas, itens) : todas;
    if (!todas.length) return { erro: "Nenhuma OS com material a separar." };
    return perguntarOs(comElas.length ? comElas : todas);
  }
  if (i.servico) {
    const r = doProblemaDito(i.servico, achadas, textoDe);
    if (r.achadas.length && !(r.soGenerica && !i.cliente)) { achadas = r.achadas; if (!r.soGenerica) duvida = null; }
    else if (!i.cliente) return { erro: `Nenhuma OS com material a separar fala de "${t(i.servico, 60)}".` };
    if (achadas.length === 1 && !r.inteiro && !r.soGenerica) avisos.push("O serviço dito não confere por inteiro com a descrição da OS.");
  }
  if (itens.length) { const comElas = comAsPecas(achadas, itens); if (comElas.length) { achadas = comElas; if (comElas.length === 1) duvida = null; } }
  if (duvida) return duvida;
  if (achadas.length > 1) { const comFalta = achadas.filter((o) => faltaNa(o).length); if (comFalta.length) achadas = comFalta; }
  if (achadas.length > 1) return perguntarOs(achadas);
  return { id: achadas[0].id, avisos };
}

/* ───────── o que separar ───────── */

/** O mesmo produto em duas linhas da OS (um ambiente em cada) conta junto, com um saldo só */
interface Peca { descricao: string; unidade: string; linhas: MaterialSeparacaoTela[]; falta: number; saldo: number }
function pecasDaOs(materiais: MaterialSeparacaoTela[]): Peca[] {
  const porProduto = new Map<string, Peca>();
  for (const m of materiais) {
    const chave = m.produtoId ?? m.id, p = porProduto.get(chave);
    if (p) { p.linhas.push(m); p.falta = arred(p.falta + m.falta); } else porProduto.set(chave, { descricao: m.descricao, unidade: m.unidade, linhas: [m], falta: m.falta, saldo: Math.max(0, m.saldoLocal ?? 0) });
  }
  return [...porProduto.values()];
}
const qtd = (n: number, p: Pick<Peca, "unidade">) => `${formatarQtd(n)} ${siglaNaTela(p.unidade)}`;

/** O estado de que o cartão depende: o material de cada linha e o saldo de onde ela sai */
export interface LinhaSelada { id: string; antes: number; alvo: number }

async function prepararSeparacao(i: Entrada, ctx: ContextoIA): Promise<ResultadoAcao | Pendencia> {
  const achada = await acharOsDoPedido(i, ctx);
  if (!("id" in achada)) return achada;
  const sep = (await separacaoDaOs(ctx.empresaId, achada.id))!, { os } = sep, numero = numeroDe(os), avisos = [...achada.avisos];
  const pecas = pecasDaOs(sep.materiais), comFalta = pecas.filter((p) => p.falta > 0);
  if (!pecas.length) return { erro: `A ${numero} não tem material previsto.` };

  const ditos = (i.itens ?? []).filter((x) => !semNome(x.peca));
  if (!ditos.length && (i.itens ?? []).some((x) => x.quantidade)) return { faltando: `quais peças da ${numero}: ${comFalta.slice(0, 5).map((p) => p.descricao).join(", ") || "nenhuma a separar"}` };
  const separar: { p: Peca; quanto: number }[] = [], semSaldo: Peca[] = [];
  if (!ditos.length) {
    if (!comFalta.length) return { erro: `O material da ${numero} já está separado.` };
    for (const p of comFalta) { const quanto = arred(Math.min(p.falta, p.saldo)); if (quanto > 0) separar.push({ p, quanto }); else semSaldo.push(p); }
  }
  for (const x of ditos) {
    const r = pecasDitas(x.peca, pecas, (p) => p.descricao, porNome), nome = t(x.peca, 60);
    if (!r.achadas.length) return { erro: `"${nome}" não está no material previsto da ${numero}. Previsto: ${pecas.slice(0, 5).map((p) => p.descricao).join(", ")}.` };
    if (r.achadas.length > 1) return { escolher: `material para "${nome}"`, opcoes: r.achadas.slice(0, 5).map((p) => p.descricao) };
    const [p] = r.achadas;
    if (separar.some((s) => s.p === p) || semSaldo.includes(p)) return { erro: `${p.descricao}: dito mais de uma vez.` };
    if (!p.falta) { if (ditos.length === 1) return { erro: `${p.descricao}: já separado na ${numero}.` }; avisos.push(`${p.descricao}: já separado.`); continue; }
    if (!p.saldo) { semSaldo.push(p); continue; }
    if (!r.inteiro) avisos.push(`"${nome}" foi lido como ${p.descricao}.`);
    if (x.quantidade === undefined) { separar.push({ p, quanto: arred(Math.min(p.falta, p.saldo)) }); continue; }
    const quanto = quantidadeFoiDita(x.quantidade, ctx.falas ?? []) ? naUnidadeDoCadastro(x.quantidade, x.unidade, p.unidade) : null;
    if (quanto === null) return { faltando: `a quantidade de ${p.descricao}, em ${siglaNaTela(p.unidade)}` };
    if (quanto > p.falta) return { faltando: `a quantidade de ${p.descricao}: falta separar ${qtd(p.falta, p)}, e não ${qtd(quanto, p)}` };
    if (quanto > p.saldo) return { faltando: `a quantidade de ${p.descricao}: há ${qtd(p.saldo, p)} em estoque, e não ${qtd(quanto, p)}` };
    separar.push({ p, quanto });
  }
  const nomesSemSaldo = semSaldo.map((p) => p.descricao).join(", ");
  if (!separar.length) return { erro: semSaldo.length ? `Sem estoque para separar: ${nomesSemSaldo}.` : `O material da ${numero} já está separado.` };
  for (const { p, quanto } of separar) if (quanto < p.falta) avisos.push(`${p.descricao}: separa ${qtd(quanto, p)} dos ${qtd(p.falta, p)} que faltam.`);
  if (semSaldo.length) avisos.push(`Sem estoque, fica fora: ${nomesSemSaldo}.`);

  // Cada linha recebe o que falta nela, na ordem da tela
  const linhas: LinhaSelada[] = [];
  for (const { p, quanto } of separar) {
    let resta = quanto;
    for (const m of p.linhas) {
      const vai = arred(Math.min(m.falta, resta));
      if (vai <= 0) continue;
      resta = arred(resta - vai);
      linhas.push({ id: m.id, antes: m.quantidadeSeparada, alvo: arred(m.quantidadeSeparada + vai) });
    }
  }
  const visita = await prisma.atividadeOs.findFirst({
    where: { ordemServicoId: os.id, status: "AGENDADA" }, orderBy: [{ dataAgendada: "asc" }, { criadoEm: "asc" }], select: { dataAgendada: true, semHorario: true, tecnico: { select: { nome: true } } },
  });
  const resumo = separar.map(({ p, quanto }) => `${qtd(quanto, p)} de ${p.descricao}`).join(", ");
  return selar(ctx, "separar_material", { ordemServicoId: os.id, numero, linhas, resumo }, "Separar material", [
    `OS: ${numero}, ${os.cliente}`,
    `Serviço: ${t(os.descricao.replace(/\s+/g, " "), 120)}`,
    ...(visita ? [`Próxima visita: ${quandoVisita(visita)}${visita.tecnico ? `, com ${visita.tecnico.nome}` : ""}`] : []),
    ...separar.map(({ p, quanto }) => `${p.descricao}: ${qtd(quanto, p)} (em estoque: ${qtd(p.saldo, p)})`),
    `Sai de: ${sep.local}`,
  ], avisos.slice(0, 5), [{ rotulo: numero, href: `/ordens/${os.id}` }]);
}

/** O Confirmar lê de novo: null se o material ainda é o do cartão e o saldo cobre; senão, o que mudou */
export async function mudouDesdeOCartao(empresaId: string, osId: string, linhas: LinhaSelada[]): Promise<string | null> {
  const sep = await separacaoDaOs(empresaId, osId);
  if (!sep) return "OS não encontrada.";
  if ((STATUS_FORA_DA_FILA as readonly string[]).includes(sep.os.status)) return `A OS está ${LABELS_STATUS_OS[sep.os.status]?.toLowerCase() ?? "fechada"}.`;
  const sai = new Map<string, number>();
  for (const l of linhas) {
    const m = sep.materiais.find((x) => x.id === l.id);
    if (!m || !m.produtoId || m.quantidadeSeparada !== l.antes || arred(l.alvo - l.antes) > m.falta) return "O material da OS mudou depois do cartão.";
    sai.set(m.produtoId, arred((sai.get(m.produtoId) ?? 0) + l.alvo - l.antes));
    if (sai.get(m.produtoId)! > (m.saldoLocal ?? 0)) return `O estoque de ${m.descricao} mudou depois do cartão.`;
  }
  return null;
}

// Textos curtos de propósito: vão em todo pedido ao modelo, e contam no custo da pergunta
const texto = (description: string) => ({ type: "string", description });
export const FERRAMENTAS_SEPARAR: Ferramenta[] = [{
  nome: "preparar_separacao",
  descricao: "Prepara a separação do material previsto da OS: sai do estoque e fica reservado para ela. Material já usado é preparar_fechamento_os.",
  entrada: entradaSeparar,
  schema: {
    type: "object",
    properties: {
      os: texto("Número, se dito"), cliente: texto("Se dito"), servico: texto("O serviço, se dito"), tudo: { type: "boolean", description: "Pediu o material todo" },
      itens: { type: "array", items: { type: "object", properties: { peca: { type: "string" }, quantidade: { type: "number", description: "Só se dita" }, unidade: { type: "string" } }, required: ["peca"] } },
    },
    required: [],
  },
  exige: [["estoque", "separar"]],
  executar: async (i, ctx) => (await nivelBloqueia(ctx, "separar_material")) ?? prepararSeparacao(i, ctx),
}];
