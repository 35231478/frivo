/**
 * COMANDO PELO WHATSAPP: o desvio na chegada da mensagem (lib/whatsapp/receber-server chama antes de gravar no Atendimento).
 * Com a chave desligada, não faz consulta nenhuma e tudo segue como sempre. Número desconhecido nunca passa daqui: cai no
 * atendimento normal, sem saber que o comando existe.
 */
import { Prisma, type WhatsappConta } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { MODULO_IA } from "@/lib/ia/ferramentas";
import { temModulo } from "@/lib/modulos/servidor";
import type { MensagemRecebida } from "@/lib/whatsapp/aviso";
import type { DadosFoto } from "./ja-feito";
import { conectarPorCodigo, donoDoCelular } from "./numero-server";
import { comandoAtivo, lerCodigo, MSG, paraOAtendimento } from "./regras";

export interface ComandoRecebido { id: string; novo: boolean; processar: boolean }

/** null = não é comando: a mensagem segue para o Atendimento */
export async function receberComando(conta: WhatsappConta, m: MensagemRecebida, agora: Date): Promise<ComandoRecebido | null> {
  if (!comandoAtivo(conta.config)) return null;
  const buscar = () => prisma.whatsappComando.findFirst({ where: { empresaId: conta.empresaId, contaId: conta.id, wamid: m.wamid }, select: { id: true, situacao: true } });
  // A Meta reenviou. O que ficou sem processar (o servidor caiu logo depois do 200) tem outra chance; o resto, não
  const repetido = (r: { id: string; situacao: string }): ComandoRecebido => ({ id: r.id, novo: false, processar: r.situacao === "RECEBIDO" });
  const ja = await buscar();
  if (ja) return repetido(ja);
  // Já entrou no Atendimento (o celular foi conectado depois): não vira pedido agora
  if (await prisma.whatsappMensagem.findFirst({ where: { empresaId: conta.empresaId, contaId: conta.id, wamid: m.wamid }, select: { id: true } })) return null;
  if (!(await temModulo(conta.empresaId, MODULO_IA))) return null;

  const base = { empresaId: conta.empresaId, contaId: conta.id, telefone: m.de, wamid: m.wamid, enviadaEm: m.enviadaEm };
  try {
    const codigo = lerCodigo(m.texto);
    if (codigo) {
      // O código não fica guardado na mensagem
      const id = await conectarPorCodigo(conta, m.de, codigo, agora, async (tx, usuarioId, conectado) =>
        (await tx.whatsappComando.create({ data: { ...base, usuarioId, tipo: "codigo", resposta: conectado ? MSG.conectado : MSG.numeroEmUso }, select: { id: true } })).id);
      if (id) return { id, novo: true, processar: true };
    }
    const usuarioId = await donoDoCelular(conta.empresaId, m.de);
    if (!usuarioId || paraOAtendimento(m.texto)) return null;
    const { id } = await prisma.whatsappComando.create({
      data: { ...base, usuarioId, tipo: m.tipo, texto: m.texto, botaoId: m.botaoId ?? null, ...(m.tipo === "imagem" && m.midia && { dados: { tipo: "foto", midiaId: m.midia.id } satisfies DadosFoto }), ...(m.tipo === "reacao" && { situacao: "RESPONDIDO" }) }, select: { id: true },
    });
    return { id, novo: true, processar: m.tipo !== "reacao" };
  } catch (e) {
    if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
    const outro = await buscar(); // dois avisos iguais ao mesmo tempo: vale o primeiro
    if (!outro) throw e;
    return { ...repetido(outro), processar: false };
  }
}
