/**
 * Frivo IA: cobrar quem está atrasado ("cobra a padaria no zap", "manda cobrança para todos os atrasados"). Só prepara: o
 * cartão diz o valor, para quem vai e por onde, cliente por cliente, e nada sai antes do Confirmar.
 *
 * As contas e os contatos são os da Análise de inadimplentes, e o envio é o "Enviar lembrete" da tela: o e-mail sai pelo
 * e-mail da empresa; no WhatsApp (e no e-mail sem envio configurado) a mensagem abre pronta e quem manda é a pessoa.
 */
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { formatarMoeda, formatarTelefone } from "@/lib/utils";
import { emailConfigAtiva, getEmailsCobranca, montarDestinatarios } from "@/lib/email";
import { inadimplentesDaEmpresa, type CanalLembrete } from "@/lib/financeiro/inadimplentes-server";
import { hrefVencidasDoCliente, type ClienteInadimplente, type ParcelaVencida } from "@/lib/financeiro/inadimplentes";
import { normalizarFala, pontuarNome } from "@/lib/ia/entender";
import { diaBR, t, textoCurto, type ContextoIA } from "@/lib/ia/base";
import { selar, type ResultadoAcao as Proposta } from "@/lib/ia/ferramentas-acoes";
import { acharContas, carregarContas, citados, mesmoNumero, type Pendencia } from "@/lib/ia/achar-conta-server";

/** Um cartão mostra todos os destinatários: o que passa disso fica para o próximo */
const MAX_CLIENTES = 10;
const MAX_CONTAS = 6;
const COBRADO_HA_POUCO = 7;
const DIA_MS = 86_400_000;
const ROTULO_CANAL: Record<CanalLembrete, string> = { whatsapp: "WhatsApp", email: "e-mail" };
const plural = (n: number, [um, varios]: [string, string]) => `${n} ${n === 1 ? um : varios}`;
const cent = (n: number) => Math.round(n * 100);
const nomes = (l: string[], max = 5) => [...l.slice(0, max), ...(l.length > max ? [`mais ${l.length - max}`] : [])].join(", ");

/** O que o selo leva de cada cliente: com isto o Confirmar confere se nada mudou desde o cartão */
export interface LembreteSelado { clienteId: string; nome: string; canal: CanalLembrete; para: string; valor: number; /** Só quando a pessoa disse os números */ contas?: string[] }

/** As contas do lembrete, como a tela já marca: a que ainda não tem a nota só entra pelo número */
export const contasDoLembrete = (c: ClienteInadimplente, ids?: string[]): ParcelaVencida[] => c.parcelas.filter((p) => (ids ? ids.includes(p.id) : !p.semNota));
export const totalDoLembrete = (l: ParcelaVencida[]) => l.reduce((s, p) => s + cent(p.saldo), 0) / 100;

/** Para onde o lembrete de cada cliente pode ir, com os mesmos destinatários do envio da tela */
export async function contatosDoLembrete(empresaId: string, clientes: ClienteInadimplente[]): Promise<{ porEmpresa: boolean; de: Map<string, Partial<Record<CanalLembrete, string>>> }> {
  const [porEmpresa, cadastros] = await Promise.all([
    emailConfigAtiva(empresaId),
    prisma.cliente.findMany({ where: { empresaId, id: { in: clientes.map((c) => c.clienteId) } }, select: { id: true, nome: true, email: true, emailsFaturamento: true, emailsCopia: true, emailReceberLembretes: true } }),
  ]);
  const de = new Map<string, Partial<Record<CanalLembrete, string>>>();
  for (const c of clientes) {
    const cad = cadastros.find((x) => x.id === c.clienteId);
    if (!cad) continue;
    const dest = !porEmpresa || !cad.emailReceberLembretes ? null : montarDestinatarios(await getEmailsCobranca(cad), cad);
    const email = porEmpresa ? dest && [dest.para, ...(dest.cc ?? [])].join(", ") : cad.emailReceberLembretes ? c.email : null;
    de.set(c.clienteId, { ...((c.whatsapp ?? "").replace(/\D/g, "").length >= 10 && { whatsapp: formatarTelefone(c.whatsapp!) }), ...(email && { email }) });
  }
  return { porEmpresa, de };
}

/** O cartão do lembrete, de um cliente ou de vários. `contas`: só estas contas (a pessoa disse os números) */
export async function cartaoDoLembrete(
  ctx: ContextoIA, clientes: ClienteInadimplente[], o: { canal?: CanalLembrete; contas?: string[]; avisos?: string[] } = {},
): Promise<Proposta | Pendencia> {
  const { porEmpresa, de } = await contatosDoLembrete(ctx.empresaId, clientes);
  const semContato: string[] = [], semNota: string[] = [];
  const vao: (LembreteSelado & { c: ClienteInadimplente; parcelas: ParcelaVencida[] })[] = [];
  for (const c of clientes) {
    const ids = o.contas && c.parcelas.filter((p) => o.contas!.includes(p.id)).map((p) => p.id);
    const parcelas = contasDoLembrete(c, ids), contatos = de.get(c.clienteId) ?? {};
    semNota.push(...c.parcelas.filter((p) => p.semNota && !parcelas.includes(p) && !ids).map((p) => p.numero));
    if (!parcelas.length) continue;
    const canal = o.canal ?? (contatos.whatsapp ? "whatsapp" : "email"), para = contatos[canal];
    if (!para) { semContato.push(c.nome); continue; }
    vao.push({ clienteId: c.clienteId, nome: c.nome, canal, para, valor: totalDoLembrete(parcelas), ...(ids && { contas: ids }), c, parcelas });
  }
  const faltaNota = semNota.length ? [`Fora do lembrete, sem a nota emitida: ${nomes(semNota)}.`] : [];
  if (!vao.length) {
    if (!semContato.length) return { erro: faltaNota[0] ?? "Nenhuma conta vencida." };
    const um = clientes.length === 1 ? clientes[0] : null, outro = um && o.canal ? (o.canal === "email" ? "whatsapp" : "email") : null, ha = outro && de.get(um!.clienteId)?.[outro];
    if (um && ha) return { erro: `${t(um.nome, 60)} não tem ${ROTULO_CANAL[o.canal!]} de cobrança. Há ${ROTULO_CANAL[outro!]}: ${ha}. Pode ser por lá?` };
    return { erro: `Sem ${o.canal ? ROTULO_CANAL[o.canal] : "WhatsApp nem e-mail"} de cobrança no cadastro: ${nomes(semContato)}.` };
  }

  const agora = vao.slice(0, MAX_CLIENTES), resto = vao.length - agora.length, total = totalDoLembrete(agora.flatMap((v) => v.parcelas));
  const unico = clientes.length === 1 ? agora[0] : null;
  const linhas = unico ? [
    `Cliente: ${t(unico.nome, 80)}`,
    ...unico.parcelas.slice(0, MAX_CONTAS).map((p) => `Conta: ${p.numero}, ${t(p.descricao, 80)}, venceu em ${diaBR(p.vencimento)}${unico.parcelas.length > 1 ? `, ${formatarMoeda(p.saldo)}` : ""}`),
    ...(unico.parcelas.length > MAX_CONTAS ? [`E mais ${plural(unico.parcelas.length - MAX_CONTAS, ["conta", "contas"])}`] : []),
    `Valor: ${formatarMoeda(total)}`, `Canal: ${unico.canal === "email" ? "E-mail" : "WhatsApp"}`, `Para: ${unico.para}`,
  ] : [
    ...agora.map((v) => `${t(v.nome, 60)}: ${formatarMoeda(v.valor)}, ${ROTULO_CANAL[v.canal]} ${v.para}`),
    `Total: ${formatarMoeda(total)}, ${plural(agora.length, ["cliente", "clientes"])}`,
    ...(resto ? [`Para outro cartão: ${plural(resto, ["cliente", "clientes"])}`] : []),
  ];
  const sai = agora.filter((v) => v.canal === "email" && porEmpresa).length, abre = agora.length - sai;
  const hoje = Date.parse(chaveDiaBR(ctx.agora ?? new Date()));
  const recentes = agora.flatMap((v) => {
    const em = v.parcelas.flatMap((p) => (p.andamento?.tipo === "COBRADA" ? [p.andamento.em] : [])).sort().at(-1);
    return em && hoje - Date.parse(em) <= COBRADO_HA_POUCO * DIA_MS ? [`${t(v.nome, 60)} em ${diaBR(em)}`] : [];
  });
  const avisos = [
    [...(sai ? [sai === agora.length ? "O e-mail sai no Confirmar." : "Os e-mails saem no Confirmar."] : []),
      ...(!abre ? [] : agora.some((v) => v.canal === "email" && !porEmpresa) ? [abre === 1 ? "A mensagem abre pronta e só sai quando for enviada." : "As mensagens abrem prontas, e cada uma só sai quando for enviada."]
        : ["No WhatsApp, a mensagem abre pronta e só sai quando for enviada por lá."])].join(" "),
    ...(semContato.length ? [`Fora do cartão, sem ${o.canal ? ROTULO_CANAL[o.canal] : "WhatsApp nem e-mail"} de cobrança: ${nomes(semContato)}.`] : []),
    ...(recentes.length ? [`Cobrança recente: ${nomes(recentes)}.`] : []),
    [...(o.avisos ?? []), ...faltaNota].join(" "),
  ].filter(Boolean);
  return selar(ctx, "lembrete_cobranca", { clientes: agora.map(({ c: _c, parcelas: _p, ...v }) => v) }, unico ? "Lembrete de cobrança" : `Lembrete de cobrança a ${plural(agora.length, ["cliente", "clientes"])}`, linhas, avisos,
    agora.slice(0, 6).map((v) => ({ rotulo: unico ? "contas vencidas" : t(v.nome, 50) ?? v.nome, href: hrefVencidasDoCliente(v.clienteId) })));
}

export const entradaLembrete = z.object({
  quem: z.array(textoCurto(120)).max(20).optional(),
  todos: z.boolean().optional(),
  menos: z.array(textoCurto(120)).max(20).optional(),
  contas: z.array(textoCurto(30)).max(50).optional(),
  canal: z.enum(["whatsapp", "email"]).optional(),
  atrasoMinimo: z.number().int().min(0).max(3650).optional(),
}).strict();

export async function prepararLembrete(i: z.infer<typeof entradaLembrete>, ctx: ContextoIA): Promise<Proposta | Pendencia> {
  if (!i.quem?.length && !i.contas?.length && !i.todos && i.atrasoMinimo == null) return { faltando: "de quem cobrar: o cliente, o número da conta ou todos os atrasados" };
  const { clientes } = await inadimplentesDaEmpresa(ctx.empresaId, ctx.agora ?? new Date());
  if (!clientes.length) return { erro: "Nenhuma conta vencida." };
  // A tela mostra o nome fantasia; a pessoa pode dizer o outro ("menos o hospital")
  const cadastros = new Map((await prisma.cliente.findMany({ where: { empresaId: ctx.empresaId, id: { in: clientes.map((c) => c.clienteId) } }, select: { id: true, nome: true, nomeFantasia: true } })).map((c) => [c.id, c]));
  const nomesDe = (c: ClienteInadimplente) => { const x = cadastros.get(c.clienteId); return [c.nome, x?.nome, x?.nomeFantasia].filter((n): n is string => !!n?.trim()); };

  if (i.contas?.length) {
    const ids: string[] = [];
    for (const n of i.contas) {
      const mesmas = clientes.flatMap((c) => c.parcelas).filter((p) => mesmoNumero(n, p.numero));
      if (!mesmas.length) {
        const a = await acharContas({ lado: "receber", contas: [n] }, ctx, "aberta");
        return "contas" in a ? { erro: a.contas[0].saldo > 0 ? naoVenceu(a.contas[0]) : `A ${a.contas[0].numero} não está em aberto.` } : a;
      }
      ids.push(...mesmas.map((p) => p.id));
    }
    return cartaoDoLembrete(ctx, clientes.filter((c) => c.parcelas.some((p) => ids.includes(p.id))), { canal: i.canal, contas: ids });
  }

  const passou = (c: ClienteInadimplente) => i.atrasoMinimo == null || c.maiorAtraso > i.atrasoMinimo;
  if (!i.quem?.length) {
    const fora = new Set<string>();
    for (const nome of i.menos ?? []) {
      const l = citados(nome, clientes, nomesDe);
      // Quem a pessoa tirou e não foi achado: sem saber quem é, ninguém recebe
      if (!l.length && !citados(nome, await carregarContas(ctx, "receber", "aberta"), (c) => c.nomes).length) return { erro: `Nenhum cliente com conta em aberto com "${t(nome, 60)}". Quem fica de fora?` };
      for (const c of l) fora.add(c.clienteId);
    }
    const alvo = clientes.filter((c) => passou(c) && !fora.has(c.clienteId));
    if (!alvo.length) return { erro: i.atrasoMinimo != null ? `Nenhum cliente com mais de ${plural(i.atrasoMinimo, ["dia", "dias"])} de atraso.` : "Nenhum cliente atrasado além dos que ficaram de fora." };
    return cartaoDoLembrete(ctx, alvo, { canal: i.canal });
  }

  const hoje = chaveDiaBR(ctx.agora ?? new Date());
  const alvo: ClienteInadimplente[] = [], avisos: string[] = [];
  for (const nome of i.quem) {
    const l = oDitoInteiro(nome, citados(nome, clientes, nomesDe), nomesDe);
    if (l.length > 1) return { escolher: "cliente", opcoes: l.slice(0, 6).map((c) => `${t(c.nome, 60)}, ${formatarMoeda(c.total)} em atraso`) };
    if (!l.length) {
      const abertas = citados(nome, (await carregarContas(ctx, "receber", "aberta")).filter((c) => c.saldo > 0 && (!c.vencimento || c.vencimento >= hoje)), (c) => c.nomes);
      const aviso = abertas.length ? naoVenceu(abertas.sort((a, b) => (a.vencimento ?? "9").localeCompare(b.vencimento ?? "9"))[0]) : `Nenhuma conta vencida com "${t(nome, 60)}".`;
      if (i.quem.length === 1) return { erro: aviso };
      avisos.push(aviso);
    } else if (!passou(l[0])) {
      const aviso = `${t(l[0].nome, 60)} tem ${plural(l[0].maiorAtraso, ["dia", "dias"])} de atraso.`;
      if (i.quem.length === 1) return { erro: aviso };
      avisos.push(aviso);
    } else if (!alvo.includes(l[0])) alvo.push(l[0]);
  }
  if (!alvo.length) return { erro: avisos.join(" ") };
  return cartaoDoLembrete(ctx, alvo, { canal: i.canal, avisos });
}

/** "mercdo bom preço" serve ao Mercado Bom Preço e à Filial: fica o único que foi dito por inteiro */
function oDitoInteiro<T>(fala: string, l: T[], nomesDe: (x: T) => string[]): T[] {
  if (l.length < 2) return l;
  const inteiros = l.filter((x) => nomesDe(x).some((n) => pontuarNome(normalizarFala(fala), n)?.todas));
  return inteiros.length === 1 ? inteiros : l;
}

const naoVenceu = (c: { numero: string; quem: string; vencimento: string | null }) =>
  `A ${c.numero} de ${t(c.quem, 60)} ainda não está vencida${c.vencimento ? `: vence em ${diaBR(c.vencimento)}` : ""}.`;
