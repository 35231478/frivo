/**
 * Frivo IA, Fase 7 — as PISTAS que a regra tira da pergunta antes do modelo (consulta e regra antes do modelo):
 *  - o período citado, já em datas (e a outra leitura, quando a fala é ambígua: a conversa pergunta qual);
 *  - o número de OS citado;
 *  - os clientes e técnicos citados, mesmo sem acento, com erro de digitação ou pelo apelido, e os parecidos quando
 *    há mais de um (a IA pergunta qual, nunca escolhe);
 *  - quem pergunta, quando é técnico ("minhas OS").
 * Vão junto da pergunta, como texto, e a IA usa os nomes exatos e as datas nas ferramentas. Só lê, só a empresa da
 * sessão. Falhou? A pergunta segue sem pistas (nunca derruba o chat).
 */
import { prisma } from "@/lib/prisma";
import { tecnicoDoUsuario } from "@/lib/tecnico/escopo";
import { melhores, nomesCitados, normalizarFala, numeroOsDaFala, periodoDaFala, type PeriodoFala } from "@/lib/ia/entender";
import { clientesVisiveis, ehTecnico, podeCtx, t, type ContextoIA } from "@/lib/ia/base";
import { comTecnico } from "@/lib/ia/privacidade-app-server";

const MAX_NOMES = 5000;

export interface Citado { citado: string; nomes: string[] }

export interface Pistas {
  periodo?: PeriodoFala;
  os?: string;
  clientes: Citado[];
  tecnicos: Citado[];
  /** Quem pergunta é técnico: o nome dele no cadastro */
  eu?: string;
}

const vazias = (): Pistas => ({ clientes: [], tecnicos: [] });

/** Agrupa os citados pelo trecho da fala: o mesmo trecho com mais de um nome = ambíguo */
function agrupar<T>(achados: { item: T; batida: { trecho: string[] } }[], nome: (x: T) => string): Citado[] {
  const grupos = new Map<string, Set<string>>();
  for (const a of achados) {
    const k = a.batida.trecho.join(" ");
    grupos.set(k, (grupos.get(k) ?? new Set()).add(nome(a.item)));
  }
  // o nome vem do banco: vai cortado aqui e entre aspas no texto das pistas (é dado, não instrução)
  return [...grupos].map(([citado, nomes]) => ({ citado, nomes: [...nomes].map((n) => (t(n, 80) ?? "").replace(/"/g, "")) }));
}

export async function pistasDaPergunta(pergunta: string, sessao: ContextoIA): Promise<Pistas> {
  // No app, os clientes citados são só os das OS da pessoa: o limite precisa do colaborador do login
  const ctx = await comTecnico(sessao);
  const norm = normalizarFala(pergunta);
  const p = vazias();
  const periodo = periodoDaFala(norm, ctx.agora ?? new Date());
  if (periodo) p.periodo = periodo;
  const os = numeroOsDaFala(norm);
  if (os) p.os = os;

  const verClientes = podeCtx(ctx, "clientes", "visualizar") || podeCtx(ctx, "ordens", "visualizar");
  const [clientes, tecnicos, eu] = await Promise.all([
    verClientes
      ? prisma.cliente.findMany({ where: { ...clientesVisiveis(ctx), empresaId: ctx.empresaId }, take: MAX_NOMES, orderBy: { atualizadoEm: "desc" }, select: { nome: true, nomeFantasia: true } })
      : [],
    // Quem não vê OS, agenda nem equipe (o contador, por exemplo) não recebe o nome de colaborador
    (["ordens", "calendario", "equipes"] as const).some((m) => podeCtx(ctx, m))
      ? prisma.tecnico.findMany({ where: { empresaId: ctx.empresaId, ativo: true }, take: MAX_NOMES, select: { nome: true } })
      : [],
    ehTecnico(ctx)
      ? prisma.usuario.findFirst({ where: { id: ctx.usuarioId, empresaId: ctx.empresaId }, select: { email: true } })
        .then((u) => (u ? tecnicoDoUsuario(ctx.empresaId, u.email) : null))
      : null,
  ]);
  const nomeCliente = (c: { nome: string; nomeFantasia: string | null }) => c.nomeFantasia || c.nome;
  p.clientes = agrupar(melhores(nomesCitados(norm, clientes.map((c) => ({ ...c, nomes: [c.nomeFantasia, c.nome] })))), nomeCliente);
  // um técnico com o mesmo trecho de um cliente: vale o cliente (ex.: "Escola Rita Alves" e a técnica Rita Alves)
  const trechosCliente = new Set(p.clientes.map((c) => c.citado));
  p.tecnicos = agrupar(melhores(nomesCitados(norm, tecnicos.map((x) => ({ ...x, nomes: [x.nome] })), { pessoa: true })), (x) => x.nome)
    .filter((t) => !trechosCliente.has(t.citado));
  // "OS do Marco" é a pessoa, não o mês; "fluxo de março" é o mês, não a pessoa
  if (p.periodo && /^marco\b(?! de \d)/.test(p.periodo.expressao)) {
    const mes = /março/i.test(pergunta), chamaMarco = (c: Citado) => c.citado.split(" ").includes("marco");
    if (mes) p.tecnicos = p.tecnicos.filter((c) => c.citado !== "marco");
    else if ([...p.tecnicos, ...p.clientes].some(chamaMarco)) delete p.periodo;
  }
  if (eu) p.eu = eu.nome;
  return p;
}

/** As pistas em texto, para ir junto da pergunta (vazio = sem pistas). A dúvida de período só chega aqui num pedido de ação: a consulta já perguntou antes (lib/ia/duvida) */
export function textoDasPistas(p: Pistas): string {
  const linhas: string[] = [];
  if (p.periodo) {
    const q = p.periodo;
    linhas.push(`Período "${q.expressao}" = ${q.rotulo} (de=${q.de}, ate=${q.ate}${q.mes ? `, mes=${q.mes}` : ""}).${q.ambiguo ? ` Pode ser também ${q.ambiguo.rotulo}.` : ""}`);
  }
  if (p.os) linhas.push(`OS citada: ${p.os}.`);
  for (const c of p.clientes) {
    linhas.push(c.nomes.length === 1
      ? `Cliente citado "${c.citado}" = "${c.nomes[0]}" (use este nome).`
      : `Cliente citado "${c.citado}": há ${c.nomes.length} parecidos (${c.nomes.map((n) => `"${n}"`).join("; ")}). Pergunte qual antes de responder.`);
  }
  for (const c of p.tecnicos) {
    linhas.push(c.nomes.length === 1
      ? `Técnico citado "${c.citado}" = "${c.nomes[0]}" (use este nome).`
      : `Técnico citado "${c.citado}": há ${c.nomes.length} parecidos (${c.nomes.map((n) => `"${n}"`).join("; ")}). Pergunte qual antes de responder.`);
  }
  if (p.eu) linhas.push(`Quem pergunta é o técnico ${p.eu} ("eu", "minhas OS" = as dele).`);
  return linhas.length ? `[Pistas da regra: ${linhas.join(" ")}]` : "";
}
