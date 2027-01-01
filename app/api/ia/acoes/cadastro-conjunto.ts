import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { podeCtx, type ContextoIA } from "@/lib/ia/base";
import type { DadosDoConjunto } from "@/lib/ia/cadastro-conjunto-server";
import type { FeitoIA } from "@/lib/ia/proposta";
import { POST as criarCliente } from "@/app/api/clientes/route";
import { POST as criarLocal } from "@/app/api/unidades/route";
import { POST as criarEquipamento } from "@/app/api/equipamentos/route";

/**
 * Frivo IA: o Confirmar do cartão com cliente, local e equipamentos. Cada registro nasce pela rota da tela (permissão,
 * regras e histórico são os dela). Tudo que dá para conferir é conferido ANTES da primeira gravação: se o cadastro mudou
 * depois do cartão, nada é gravado. Se uma rota recusar no meio, a resposta diz o que entrou e o que ficou de fora.
 * `ids`: o que este cartão criou, para o Desfazer ("cliente:…", "local:…", "equipamento:…").
 */
type Execucao = { ok: true; feito: FeitoIA; registro: string; ids: string[] } | { ok: false; erro: string; status: number };
interface Ajuda { pedido: (caminho: string, metodo: string, dados: unknown) => NextRequest; erroDa: (r: Response) => Promise<string> }

const recusa = (erro: string, status = 409): Execucao => ({ ok: false, erro, status });
const MUDOU = "O cadastro mudou depois que o cartão foi preparado. Peça de novo no chat.";
const nomeIgual = (nome: string) => ({ equals: nome, mode: "insensitive" as const });

export async function executarConjunto(d: DadosDoConjunto, ctx: ContextoIA, a: Ajuda): Promise<Execucao> {
  const { empresaId } = ctx;
  const clienteNovo = "corpo" in d.cliente, localNovo = "corpo" in d.local;
  if (!clienteNovo && localNovo && !podeCtx(ctx, "clientes", "editar")) return recusa("Este perfil não permite cadastrar local.", 403);
  if (d.equipamentos.length && !podeCtx(ctx, "equipamentos", "criar")) return recusa("Este perfil não permite cadastrar equipamento.", 403);

  let clienteId = "id" in d.cliente ? d.cliente.id : "", localId = "id" in d.local ? d.local.id : "";
  if (clienteNovo) {
    // O mesmo cartão pedido duas vezes: o segundo não cria outro cadastro
    if (await prisma.cliente.findFirst({ where: { empresaId, nome: nomeIgual(d.cliente.nome) }, select: { id: true } })) return recusa(`${d.cliente.nome} já está cadastrado.`);
  } else {
    if (!await prisma.cliente.findFirst({ where: { id: clienteId, empresaId, ativo: true }, select: { id: true } })) return recusa(MUDOU);
    const local = await prisma.unidade.findFirst({ where: { empresaId, clienteId, ...(localNovo ? { nome: nomeIgual(d.local.nome) } : { id: localId, ativo: true }) }, select: { id: true } });
    if (localNovo && local) return recusa(`O local ${d.local.nome} já está cadastrado.`);
    if (!localNovo && !local) return recusa(MUDOU);
  }
  const series = d.equipamentos.map((e) => e.corpo.numeroSerie).filter(Boolean);
  for (const s of series) if (await prisma.equipamento.findFirst({ where: { empresaId, numeroSerie: nomeIgual(s) }, select: { id: true } })) return recusa(`Já existe um equipamento com a série ${s}.`);

  const ids: string[] = [], feitos: string[] = [];
  const href = () => `/clientes/${clienteId}`;
  const parou = async (r: Response, oQue: string): Promise<Execucao> => {
    const erro = await a.erroDa(r);
    if (!ids.length) return recusa(erro, r.status);
    return { ok: true, feito: { texto: `Cadastrado em parte: ${frase(feitos)}. Falta ${oQue}: ${erro}`, href: href() }, registro: clienteId, ids };
  };

  if ("corpo" in d.cliente) {
    const r = await criarCliente(a.pedido("/api/clientes", "POST", d.cliente.corpo));
    if (!r.ok) return parou(r, "o cliente");
    const x = await r.json() as { id: string; nome: string; unidades: { id: string; nome: string }[] };
    clienteId = x.id; localId = x.unidades[0].id;
    ids.push(`cliente:${x.id}`, `local:${localId}`);
    feitos.push(`cliente ${x.nome}`, `local ${x.unidades[0].nome}`);
  } else if ("corpo" in d.local) {
    const r = await criarLocal(a.pedido("/api/unidades", "POST", d.local.corpo));
    if (!r.ok) return parou(r, "o local");
    const x = await r.json() as { id: string; nome: string };
    localId = x.id;
    ids.push(`local:${x.id}`);
    feitos.push(`local ${x.nome}`);
  }

  const todos = d.equipamentos.flatMap((e) => Array.from({ length: e.quantidade }, () => e.corpo));
  const antes = [...feitos];
  for (const [k, corpo] of todos.entries()) {
    const r = await criarEquipamento(a.pedido("/api/equipamentos", "POST", { ...corpo, unidadeId: localId }));
    if (!r.ok) return parou(r, todos.length - k === 1 ? "1 equipamento" : `cadastrar ${todos.length - k} equipamentos`);
    ids.push(`equipamento:${(await r.json() as { id: string }).id}`);
    feitos.splice(0, feitos.length, ...antes, k === 0 ? `equipamento ${[corpo.marca, corpo.capacidade].filter(Boolean).join(" ")}` : `${k + 1} equipamentos`);
  }
  const texto = frase(feitos);
  const onde = clienteNovo ? "" : ` em ${localNovo ? d.cliente.nome : `${d.cliente.nome}, ${d.local.nome}`}`;
  return { ok: true, feito: { texto: `${ids.length > 1 ? "Cadastrados" : "Cadastrado"}${onde}: ${texto}.`, href: href() }, registro: clienteId, ids };
}

const frase = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} e ${l.at(-1)}` : l[0] ?? "");
