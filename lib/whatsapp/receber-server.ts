/**
 * ATENDIMENTO WHATSAPP — o que o webhook GRAVA (lib do servidor). A assinatura já foi conferida pela rota.
 *
 *  - MULTIEMPRESA: cada mensagem é da conta dona do phone number id — e só se essa conta pode receber por ESTE
 *    caminho (a URL `?c=` da conta, ou o app do Frivo para as contas sem app próprio). Um app da Meta nunca grava em
 *    outra empresa, nem conhecendo o número dela.
 *  - MÓDULO: empresa com o Atendimento WhatsApp desligado (ou a conta desconectada) não grava nada.
 *  - IDEMPOTENTE: (conta, wamid) é único; o mesmo aviso de novo (a Meta reenvia) não grava duas vezes, nem mexe na
 *    conversa de novo.
 *  - MÍDIA: a mensagem nasce com a mídia PENDENTE; o download (Meta → Blob privado, lib/arquivos) roda depois da
 *    resposta (`after`), para a Meta receber o 200 logo. Falhou? Fica FALHOU com o motivo, e a mensagem continua lá.
 */
import { Prisma, type WhatsappConta } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import { guardar, camposDoArquivo } from "@/lib/arquivos/servidor";
import { dataUrlDe } from "@/lib/arquivos/chave";
import { previa, statusAvanca, type AvisoLido, type MensagemRecebida, type StatusRecebido } from "./aviso";
import { baixarMidia, ErroMeta } from "./meta";
import { credenciaisDa } from "./conta-server";
import { LIMITE_BAIXAR_BYTES, LIMITE_NO_BANCO_BYTES } from "./midia";
import { identificarParaNovaConversa } from "./identificar-server";
import { receberComando } from "./comando/receber-server";

/** Por qual caminho o aviso chegou: a URL de uma conta (`?c=`) ou a do app do Frivo */
export type Caminho = { contaId: string } | { appFrivo: true };

/** A conta pode receber por este caminho? */
export function contaAceitaCaminho(conta: Pick<WhatsappConta, "id" | "appSecretCifrado" | "ativo">, caminho: Caminho): boolean {
  if (!conta.ativo) return false;
  if ("contaId" in caminho) return conta.id === caminho.contaId;
  // Pelo app do Frivo, só a conta que NÃO tem app próprio (a do Embedded Signup)
  return !conta.appSecretCifrado;
}

export interface ResultadoAviso {
  gravadas: number;
  repetidas: number;
  ignoradas: number;
  status: number;
  /** Ids das mensagens com mídia a baixar (a rota agenda o download depois da resposta) */
  midiasPendentes: string[];
  /** PR 5: as conversas que receberam mensagem nova (uma vez cada, com a hora da última): a rota confere a resposta
   * automática fora do expediente depois da resposta */
  recebidas: { conversaId: string; recebidaEm: Date }[];
  /** Os pedidos da equipe (lib/whatsapp/comando): fora da caixa do Atendimento, respondidos depois da resposta à Meta */
  comandos: { id: string; empresaId: string }[];
}

const ehUnico = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/**
 * A conversa do telefone nesta conta (cria na 1ª mensagem). Duas mensagens ao mesmo tempo: a 2ª acha a 1ª.
 * A que NASCE já vem com o cliente quando o telefone é de exatamente um cadastro (lib/whatsapp/cliente.ts);
 * a que já existe nunca é revinculada aqui (quem desvinculou decidiu).
 */
async function conversaDe(conta: WhatsappConta, telefone: string, nomePerfil: string | null): Promise<{ id: string; identificado: string | null }> {
  const onde = { contaId_telefone: { contaId: conta.id, telefone } };
  const existente = await prisma.whatsappConversa.findUnique({ where: onde, select: { id: true } });
  if (existente) {
    if (nomePerfil) await prisma.whatsappConversa.update({ where: { id: existente.id }, data: { nomePerfil } });
    return { id: existente.id, identificado: null };
  }
  const cliente = await identificarParaNovaConversa(conta.empresaId, telefone);
  try {
    const nova = await prisma.whatsappConversa.create({
      data: {
        empresaId: conta.empresaId, contaId: conta.id, telefone, nomePerfil,
        clienteId: cliente?.clienteId ?? null, contatoClienteId: cliente?.contatoClienteId ?? null,
      },
      select: { id: true },
    });
    return { id: nova.id, identificado: cliente?.nome ?? null };
  } catch (e) {
    if (!ehUnico(e)) throw e;
    // A outra mensagem do mesmo telefone criou primeiro: vale a dela
    const outra = await prisma.whatsappConversa.findUniqueOrThrow({ where: onde, select: { id: true } });
    return { id: outra.id, identificado: null };
  }
}

async function gravarMensagem(conta: WhatsappConta, m: MensagemRecebida): Promise<{ id: string; conversaId: string; midia: boolean } | null> {
  const conversa = await conversaDe(conta, m.de, m.nomePerfil);
  let criada: { id: string };
  // Rotinas: a mensagem e a conversa gravam juntas (antes, se a 2ª parte falhasse, o reenvio da Meta caía na
  // chave repetida e a conversa nunca era atualizada)
  try {
    criada = await prisma.$transaction(async (tx) => {
    const nova = await tx.whatsappMensagem.create({
      data: {
        empresaId: conta.empresaId, contaId: conta.id, conversaId: conversa.id, wamid: m.wamid, direcao: "ENTRADA", tipo: m.tipo,
        texto: m.texto, respostaAWamid: m.respostaAWamid, status: "RECEBIDA", enviadaEm: m.enviadaEm,
        ...(m.midia ? { midiaIdMeta: m.midia.id, midiaMime: m.midia.mime, midiaNome: m.midia.nome, midiaSituacao: "PENDENTE" } : {}),
      },
      select: { id: true },
    });
  // A conversa: última entrada (a janela de 24 h) e última mensagem só AVANÇAM (aviso atrasado não volta o relógio);
  // a conversa encerrada volta para a caixa (reabre) — com a hora da reabertura
  await tx.$executeRaw`
    UPDATE "whatsapp_conversas" SET
      "ultima_entrada_em"  = GREATEST(COALESCE("ultima_entrada_em", ${m.enviadaEm}), ${m.enviadaEm}),
      "ultima_previa"      = CASE WHEN "ultima_mensagem_em" IS NULL OR "ultima_mensagem_em" <= ${m.enviadaEm} THEN ${previa(m.tipo, m.texto, m.midia?.nome)} ELSE "ultima_previa" END,
      "ultima_mensagem_em" = GREATEST(COALESCE("ultima_mensagem_em", ${m.enviadaEm}), ${m.enviadaEm}),
      "aberta_em"          = CASE WHEN "situacao" = 'ENCERRADA' THEN NOW() ELSE "aberta_em" END,
      "encerrada_em"       = CASE WHEN "situacao" = 'ENCERRADA' THEN NULL ELSE "encerrada_em" END,
      "encerrada_por_id"   = CASE WHEN "situacao" = 'ENCERRADA' THEN NULL ELSE "encerrada_por_id" END,
      "motivo_encerramento" = CASE WHEN "situacao" = 'ENCERRADA' THEN NULL ELSE "motivo_encerramento" END,
      "situacao"           = 'ABERTA',
      "atualizado_em"      = NOW()
    WHERE "id" = ${conversa.id}`;
    return nova;
    });
  } catch (e) {
    if (ehUnico(e)) return null; // a Meta reenviou: já está gravada
    throw e;
  }
  // A conversa nasceu já com o cliente: fica registrado na conversa (logo depois da 1ª mensagem), sem autor
  if (conversa.identificado) {
    await prisma.whatsappMensagem.create({
      data: {
        empresaId: conta.empresaId, contaId: conta.id, conversaId: conversa.id, direcao: "INTERNA", tipo: "evento", status: "REGISTRADA",
        texto: `Cliente identificado pelo telefone: ${conversa.identificado}`, enviadaEm: new Date(m.enviadaEm.getTime() + 1),
      },
    });
  }
  return { id: criada.id, conversaId: conversa.id, midia: !!m.midia };
}

async function gravarStatus(conta: WhatsappConta, s: StatusRecebido): Promise<boolean> {
  const atual = await prisma.whatsappMensagem.findFirst({
    where: { contaId: conta.id, wamid: s.wamid, direcao: "SAIDA" }, select: { id: true, status: true },
  });
  if (!atual || !statusAvanca(atual.status, s.status)) return false;
  // Condicional: se outro aviso mudou no meio, não volta atrás
  const r = await prisma.whatsappMensagem.updateMany({
    where: { id: atual.id, status: atual.status },
    data: { status: s.status, ...(s.status === "FALHOU" ? { erro: s.erro } : {}) },
  });
  return r.count > 0;
}

/**
 * Grava o aviso já lido (lerAviso). `caminho` diz por onde chegou; as contas de outro caminho são ignoradas.
 * Erro de banco sobe (a rota responde 500 e a Meta reenvia: é idempotente).
 */
export async function gravarAviso(aviso: AvisoLido, caminho: Caminho, agora: Date = new Date()): Promise<ResultadoAviso> {
  const r: ResultadoAviso = { gravadas: 0, repetidas: 0, ignoradas: 0, status: 0, midiasPendentes: [], recebidas: [], comandos: [] };
  const ids = [...new Set([...aviso.mensagens, ...aviso.status].map((x) => x.phoneNumberId))];
  if (!ids.length) return r;
  // Rotinas: empresa inativa não recebe (o aviso é ignorado com 200, e a Meta não reenvia)
  const contas = await prisma.whatsappConta.findMany({ where: { phoneNumberId: { in: ids }, empresa: { ativo: true } } });
  const porNumero = new Map<string, WhatsappConta>();
  for (const c of contas) {
    if (contaAceitaCaminho(c, caminho) && (await temModulo(c.empresaId, "whatsapp"))) porNumero.set(c.phoneNumberId, c);
  }

  for (const m of aviso.mensagens) {
    const conta = porNumero.get(m.phoneNumberId);
    if (!conta) { r.ignoradas++; continue; }
    // O celular conectado de alguém da equipe, com a chave ligada: vira pedido e não entra no Atendimento
    const comando = await receberComando(conta, m, agora);
    if (comando) {
      if (comando.novo) r.gravadas++; else r.repetidas++;
      if (comando.processar) r.comandos.push({ id: comando.id, empresaId: conta.empresaId });
      continue;
    }
    const g = await gravarMensagem(conta, m);
    if (!g) { r.repetidas++; continue; }
    r.gravadas++;
    if (g.midia) r.midiasPendentes.push(g.id);
    const ja = r.recebidas.find((x) => x.conversaId === g.conversaId);
    if (!ja) r.recebidas.push({ conversaId: g.conversaId, recebidaEm: m.enviadaEm });
    else if (m.enviadaEm > ja.recebidaEm) ja.recebidaEm = m.enviadaEm;
  }
  for (const s of aviso.status) {
    const conta = porNumero.get(s.phoneNumberId);
    if (!conta) { r.ignoradas++; continue; }
    if (await gravarStatus(conta, s)) r.status++;
  }
  if (porNumero.size) {
    await prisma.whatsappConta.updateMany({ where: { id: { in: [...porNumero.values()].map((c) => c.id) } }, data: { ultimoWebhookEm: agora } });
  }
  return r;
}

/**
 * Baixa a mídia de uma mensagem recebida e guarda no Blob privado da empresa (lib/arquivos). Só mexe na mensagem que
 * ainda está PENDENTE (rodar duas vezes não baixa duas vezes). Nunca lança: a falha vira FALHOU com o motivo.
 */
export async function baixarMidiaDaMensagem(mensagemId: string): Promise<"OK" | "FALHOU" | "NADA"> {
  const msg = await prisma.whatsappMensagem.findUnique({
    where: { id: mensagemId },
    select: { id: true, empresaId: true, midiaIdMeta: true, midiaMime: true, midiaSituacao: true, conta: { select: { phoneNumberId: true, wabaId: true, tokenCifrado: true } } },
  });
  if (!msg || msg.midiaSituacao !== "PENDENTE" || !msg.midiaIdMeta) return "NADA";
  const falhar = async (motivo: string) => {
    await prisma.whatsappMensagem.updateMany({ where: { id: msg.id, midiaSituacao: "PENDENTE" }, data: { midiaSituacao: "FALHOU", erro: motivo } });
    return "FALHOU" as const;
  };
  try {
    const cred = credenciaisDa(msg.conta);
    if (!cred) return await falhar("O token do WhatsApp não pôde ser lido: salve o token de novo em Configurações › WhatsApp.");
    const { bytes, mime: mimeMeta } = await baixarMidia(cred.token, msg.midiaIdMeta, LIMITE_BAIXAR_BYTES);
    const mime = msg.midiaMime || mimeMeta;
    const g = await guardar(msg.empresaId, "whatsapp", bytes, mime);
    if (!g.ok && bytes.length > LIMITE_NO_BANCO_BYTES) {
      return await falhar("O arquivo não pôde ser guardado. Veja no celular.");
    }
    const campos = camposDoArquivo(g, g.ok ? "" : dataUrlDe(mime, bytes));
    const r = await prisma.whatsappMensagem.updateMany({
      where: { id: msg.id, midiaSituacao: "PENDENTE" },
      data: { ...campos, midiaSituacao: "OK", midiaMime: mime, midiaTamanho: bytes.length, erro: null },
    });
    // Outra rodada gravou primeiro: o arquivo desta, nunca referenciado, sai
    if (r.count === 0 && g.ok) {
      const { apagarNuncaReferenciado } = await import("@/lib/arquivos/servidor");
      await apagarNuncaReferenciado(g.chave);
    }
    return "OK";
  } catch (e) {
    return await falhar(e instanceof ErroMeta ? e.message : "Não foi possível baixar o arquivo agora. Tente de novo.");
  }
}
