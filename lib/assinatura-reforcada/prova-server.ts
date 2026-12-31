/**
 * A PROVA DA ASSINATURA REFORÇADA no servidor: os vistos, a conferência e a gravação. A admissão digital e os documentos do
 * colaborador usam o mesmo código; quem chama já conferiu o acesso (link, sessão do app ou RH) e a empresa.
 *
 * O TEXTO É O QUE A PESSOA LEU: cada visto guarda o código da parte lida e a assinatura guarda o do texto inteiro. Se o
 * texto muda entre um e outro (o cadastro corrigido, o dia seguinte no {{data}}), o visto daquela parte deixa de valer e a
 * assinatura é recusada até a nova leitura.
 */
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { erroDaAssinatura } from "@/lib/formularios/assinatura-resposta";
import type { ParteTexto } from "@/lib/assinatura-reforcada/partes";
import {
  MSG_FALTA_DESENHO, MSG_FALTA_VISTO, MSG_TEXTO_MUDOU, lerLocalizacao, type CanalDaAssinatura, type LeituraDaAssinatura,
} from "@/lib/assinatura-reforcada/regras";

export const sha256 = (texto: string) => createHash("sha256").update(texto, "utf8").digest("hex");
const hashDaParte = (p: ParteTexto) => sha256(`${p.titulo}\n${p.texto}`);
export const textoInteiro = (partes: readonly ParteTexto[]) => partes.map((p) => p.texto).join("");

/** De quem é a prova: uma admissão ou um documento gerado, sempre com a empresa */
export type AlvoDaProva = { empresaId: string } & ({ admissaoId: string } | { documentoEmitidoId: string });
const chave = (a: AlvoDaProva) => ("admissaoId" in a ? { admissaoId: a.admissaoId } : { documentoEmitidoId: a.documentoEmitidoId });

/** O motivo da recusa, com o status da resposta: quem chama troca pelo erro do módulo dele */
export class RecusaDaAssinatura extends Error {
  constructor(message: string, readonly status: number) { super(message); this.name = "RecusaDaAssinatura"; }
}

/** A chave da empresa e quem assina por ela */
export async function configDaAssinatura(empresaId: string): Promise<{ reforcada: boolean; nome: string | null; cargo: string | null }> {
  const c = await prisma.admissaoConfig.findUnique({ where: { empresaId }, select: { assinaturaReforcada: true, representanteNome: true, representanteCargo: true } });
  return { reforcada: !!c?.assinaturaReforcada, nome: c?.representanteNome ?? null, cargo: c?.representanteCargo ?? null };
}

/** O texto por partes, com a hora do visto de cada uma (só o visto dado no texto de agora) */
export async function leituraDe(alvo: AlvoDaProva, partes: readonly ParteTexto[]): Promise<LeituraDaAssinatura> {
  const prova = await prisma.assinaturaProva.findFirst({ where: { ...chave(alvo), empresaId: alvo.empresaId }, select: { vistos: { select: { ordem: true, hash: true, em: true } } } });
  const vistos = new Map((prova?.vistos ?? []).map((v) => [`${v.ordem}:${v.hash}`, v.em]));
  return {
    hash: sha256(textoInteiro(partes)),
    partes: partes.map((p) => {
      const hash = hashDaParte(p);
      return { ...p, hash, vistoEm: vistos.get(`${p.ordem}:${hash}`)?.toISOString() ?? null };
    }),
  };
}

/** Dá o visto numa parte, com a hora do servidor. Repetido, fica a hora do primeiro. */
export async function darVisto(alvo: AlvoDaProva, partes: readonly ParteTexto[], pedido: { ordem: number; hash: string }, agora: Date): Promise<{ ordem: number; vistoEm: string }> {
  const parte = partes.find((p) => p.ordem === pedido.ordem);
  if (!parte || hashDaParte(parte) !== pedido.hash) throw new RecusaDaAssinatura(MSG_TEXTO_MUDOU, 409);
  // createMany + skipDuplicates: dois toques ao mesmo tempo não brigam pela linha da prova nem pela do visto
  await prisma.assinaturaProva.createMany({ data: [{ empresaId: alvo.empresaId, ...chave(alvo), criadoEm: agora }], skipDuplicates: true });
  const prova = await prisma.assinaturaProva.findFirstOrThrow({ where: { ...chave(alvo), empresaId: alvo.empresaId }, select: { id: true } });
  await prisma.assinaturaVisto.createMany({ data: [{ provaId: prova.id, ordem: parte.ordem, titulo: parte.titulo, hash: pedido.hash, em: agora }], skipDuplicates: true });
  const visto = await prisma.assinaturaVisto.findFirstOrThrow({ where: { provaId: prova.id, ordem: parte.ordem, hash: pedido.hash }, select: { em: true } });
  return { ordem: parte.ordem, vistoEm: visto.em.toISOString() };
}

/** O que a tela manda a mais na assinatura reforçada (dado de fora: nada aqui é confiável) */
export interface ReforcoDaAssinatura { hash?: unknown; desenho?: unknown; localizacao?: unknown }

/** A foto, o desenho e a localização que vieram de outra assinatura da mesma admissão: as horas em que foram colhidos */
export interface OrigemDaSequencia { em: Date; localizacaoEm: Date | null }

/** Confere a leitura e o desenho. Devolve o que gravar com a assinatura, na mesma transação. */
export async function conferirReforco(alvo: AlvoDaProva, partes: readonly ParteTexto[], dados: ReforcoDaAssinatura, canal: CanalDaAssinatura, agora: Date, sequencia: OrigemDaSequencia | null = null) {
  const leitura = await leituraDe(alvo, partes);
  if (dados.hash !== leitura.hash) throw new RecusaDaAssinatura(MSG_TEXTO_MUDOU, 409);
  if (leitura.partes.some((p) => !p.vistoEm)) throw new RecusaDaAssinatura(MSG_FALTA_VISTO, 409);
  if (typeof dados.desenho !== "string" || !dados.desenho) throw new RecusaDaAssinatura(MSG_FALTA_DESENHO, 400);
  const falha = erroDaAssinatura(dados.desenho);
  if (falha) throw new RecusaDaAssinatura(falha, 400);
  const local = lerLocalizacao(dados.localizacao), cfg = await configDaAssinatura(alvo.empresaId);
  const valores = {
    canal, assinadaEm: agora, texto: textoInteiro(partes), hash: leitura.hash, desenho: dados.desenho,
    latitude: local?.latitude ?? null, longitude: local?.longitude ?? null, precisao: local?.precisao ?? null, localizacaoEm: local ? (sequencia ? sequencia.localizacaoEm : agora) : null,
    sequenciaEm: sequencia?.em ?? null,
    representanteNome: cfg.nome, representanteCargo: cfg.cargo, representanteEm: cfg.nome ? agora : null,
  };
  return {
    texto: valores.texto,
    /** Grava dentro da transação da assinatura. O visto de um texto que mudou antes dela sai: não é do que foi assinado. */
    gravar: async (tx: Prisma.TransactionClient) => {
      const prova = await tx.assinaturaProva.findFirstOrThrow({ where: { ...chave(alvo), empresaId: alvo.empresaId, assinadaEm: null }, select: { id: true } });
      await tx.assinaturaVisto.deleteMany({ where: { provaId: prova.id, NOT: { OR: leitura.partes.map((p) => ({ ordem: p.ordem, hash: p.hash })) } } });
      await tx.assinaturaProva.update({ where: { id: prova.id }, data: valores });
    },
  };
}

/** O que o PDF precisa da prova */
export const SELECT_PROVA = {
  canal: true, assinadaEm: true, hash: true, desenho: true, latitude: true, longitude: true, precisao: true, localizacaoEm: true, sequenciaEm: true,
  representanteNome: true, representanteCargo: true, representanteEm: true,
  vistos: { select: { titulo: true, em: true }, orderBy: { ordem: "asc" } },
} satisfies Prisma.AssinaturaProvaSelect;
export type LinhaProva = Prisma.AssinaturaProvaGetPayload<{ select: typeof SELECT_PROVA }>;
