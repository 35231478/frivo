/**
 * COMANDO PELO WHATSAPP: o celular de cada usuário. O telefone do cadastro não serve de prova (qualquer um o digita), então
 * a pessoa pede um código em Meu perfil, já logada, e manda de dentro do próprio WhatsApp. O número que a Meta diz que
 * mandou é o que fica conectado. Mandar o código também é o consentimento dela para receber as respostas.
 */
import { createHash, randomInt } from "node:crypto";
import { Prisma, type WhatsappConta } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { aindaEntra } from "@/lib/acesso/identidade-servidor";
import { MODULO_IA } from "@/lib/ia/ferramentas";
import { mapaDeModulos } from "@/lib/modulos/servidor";
import { contaDaEmpresa } from "@/lib/whatsapp/conta-server";
import { ALFABETO_CODIGO, comandoAtivo, TAMANHO_CODIGO, VALIDADE_CODIGO_MS } from "./regras";

const hash = (empresaId: string, codigo: string) => createHash("sha256").update(`whatsapp-comando:${empresaId}:${codigo}`).digest("hex");

/** O SQL já foi aplicado? Sem as tabelas, a chave não liga */
export async function tabelasProntas(): Promise<boolean> {
  try {
    const r = await prisma.$queryRaw<{ ok: boolean }[]>`SELECT to_regclass('whatsapp_numeros') IS NOT NULL AND to_regclass('whatsapp_comandos') IS NOT NULL AS ok`;
    return r[0]?.ok === true;
  } catch { return false; }
}

/** Um código novo para a pessoa (o anterior deixa de valer). Só o hash fica no banco */
export async function gerarCodigo(quem: { usuarioId: string; empresaId: string }, agora = new Date()): Promise<{ codigo: string; expiraEm: Date }> {
  const codigo = Array.from({ length: TAMANHO_CODIGO }, () => ALFABETO_CODIGO[randomInt(ALFABETO_CODIGO.length)]).join("");
  const dados = { codigoHash: hash(quem.empresaId, codigo), codigoExpiraEm: new Date(agora.getTime() + VALIDADE_CODIGO_MS) };
  await prisma.whatsappNumero.upsert({ where: { usuarioId: quem.usuarioId }, create: { ...quem, ...dados }, update: { empresaId: quem.empresaId, ...dados } });
  return { codigo, expiraEm: dados.codigoExpiraEm };
}

const ehUnico = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/**
 * Conecta o celular que mandou o código. null = o código não vale nesta empresa: a mensagem segue como a de qualquer
 * cliente, sem dizer nada a quem está tentando adivinhar. `registrar` grava a mensagem na mesma transação: o reenvio da
 * Meta a encontra e não tenta de novo.
 */
export async function conectarPorCodigo(
  conta: Pick<WhatsappConta, "empresaId">, telefone: string, codigo: string, agora: Date,
  registrar: (tx: Prisma.TransactionClient, usuarioId: string, conectado: boolean) => Promise<string>,
): Promise<string | null> {
  const { empresaId } = conta;
  const codigoHash = hash(empresaId, codigo);
  const pedido = await prisma.whatsappNumero.findFirst({ where: { empresaId, codigoHash, codigoExpiraEm: { gt: agora } }, select: { id: true, usuarioId: true } });
  if (!pedido || !(await aindaEntra({ usuarioId: pedido.usuarioId, empresaId }))) return null;
  const outro = await prisma.whatsappNumero.findFirst({ where: { empresaId, telefone, usuarioId: { not: pedido.usuarioId } }, select: { id: true, usuarioId: true } });
  // O celular de quem saiu da empresa volta a ficar livre
  const livre = !outro || !(await aindaEntra({ usuarioId: outro.usuarioId, empresaId }));
  const recusar = () => prisma.$transaction((tx) => registrar(tx, pedido.usuarioId, false));
  if (!livre) return recusar();
  try {
    return await prisma.$transaction(async (tx) => {
      if (outro) await tx.whatsappNumero.deleteMany({ where: { id: outro.id, empresaId, telefone } });
      const r = await tx.whatsappNumero.updateMany({ where: { id: pedido.id, empresaId, codigoHash }, data: { telefone, confirmadoEm: agora, codigoHash: null, codigoExpiraEm: null } });
      return r.count ? registrar(tx, pedido.usuarioId, true) : null;
    });
  } catch (e) {
    if (!ehUnico(e)) throw e;
    return recusar(); // outra pessoa conectou o mesmo celular neste instante
  }
}

/** De quem é este celular NESTA empresa (null: desconhecido, ou de quem não entra mais no Frivo) */
export async function donoDoCelular(empresaId: string, telefone: string): Promise<string | null> {
  const n = await prisma.whatsappNumero.findFirst({ where: { empresaId, telefone, confirmadoEm: { not: null } }, select: { usuarioId: true } });
  return n && (await aindaEntra({ usuarioId: n.usuarioId, empresaId })) ? n.usuarioId : null;
}

/** Desconecta o celular da pessoa. Os cartões à espera deixam de valer na mesma hora: o Confirmar confere o dono de novo */
export async function desconectar(quem: { usuarioId: string; empresaId: string }): Promise<boolean> {
  return (await prisma.whatsappNumero.deleteMany({ where: { empresaId: quem.empresaId, usuarioId: quem.usuarioId } })).count > 0;
}

/** A conta da empresa, quando os pedidos pelo WhatsApp estão ligados e podem funcionar (null: não aparece em Meu perfil) */
export async function contaComComando(empresaId: string): Promise<WhatsappConta | null> {
  const conta = await contaDaEmpresa(empresaId);
  if (!conta?.ativo || !comandoAtivo(conta.config)) return null;
  const ligados = await mapaDeModulos(empresaId, ["whatsapp", MODULO_IA]);
  return ligados.whatsapp && ligados[MODULO_IA] ? conta : null;
}
