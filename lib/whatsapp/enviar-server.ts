/**
 * ATENDIMENTO WHATSAPP — o ENVIO numa conversa (lib do servidor). É o caminho ÚNICO de toda mensagem que sai: a tela
 * de Atendimento, a resposta automática e os modelos passam por aqui.
 *
 *  - JANELA DE 24 H: texto e mídia só com a janela aberta (última mensagem do CLIENTE há menos de 24 h). Fora dela,
 *    só modelo aprovado. A regra é conferida aqui, no servidor, antes de chamar a Meta.
 *  - A mensagem nasce ENVIANDO (antes de chamar a Meta) e vira ENVIADA com o wamid, ou FALHOU com o motivo — nada some.
 *  - A mídia enviada também fica guardada no Blob privado da empresa (o histórico mostra o que foi mandado).
 *  - A mensagem do SISTEMA (sem autor: a resposta automática) não conta como resposta: não mexe na última saída, que
 *    é o "respondeu?" da lista e dos alarmes (PR 5).
 */
import { prisma } from "@/lib/prisma";
import { guardar, camposDoArquivo, criarComArquivo } from "@/lib/arquivos/servidor";
import { dataUrlDe } from "@/lib/arquivos/chave";
import { previa, type TipoMensagem } from "./aviso";
import { janela, MSG_JANELA_FECHADA } from "./janela";
import { conferirEnvio, REGRAS_ENVIO, LIMITE_NO_BANCO_BYTES } from "./midia";
import { enviarMidia, enviarModelo, enviarTexto, subirMidia, ErroMeta } from "./meta";
import { credenciaisDa } from "./conta-server";

export const LIMITE_TEXTO = 4096;

export type Conteudo =
  | { tipo: "texto"; texto: string }
  | { tipo: "midia"; bytes: Uint8Array; mime: string; nome: string; legenda?: string | null }
  | { tipo: "modelo"; nome: string; idioma: string; variaveis?: string[]; textoExibido: string };

export type ResultadoEnvio =
  | { ok: true; mensagemId: string; wamid: string }
  | { ok: false; erro: string; codigo: "NAO_ENCONTRADA" | "DESCONECTADA" | "JANELA_FECHADA" | "INVALIDO" | "META"; mensagemId?: string;
      /** A conexão caiu sem resposta da Meta: a mensagem pode ter saído (quem não pode repetir não tenta de novo) */
      incerto?: boolean };

export interface PedidoEnvio {
  empresaId: string;
  conversaId: string;
  /** Quem da empresa envia; nulo = o sistema (resposta automática) */
  autorId: string | null;
  conteudo: Conteudo;
  respostaAWamid?: string | null;
  agora?: Date;
}

export async function enviarNaConversa(p: PedidoEnvio): Promise<ResultadoEnvio> {
  const agora = p.agora ?? new Date();
  // Sempre pela empresa: a conversa de outra empresa "não existe"
  const conversa = await prisma.whatsappConversa.findFirst({
    where: { id: p.conversaId, empresaId: p.empresaId },
    select: { id: true, telefone: true, ultimaEntradaEm: true, conta: { select: { id: true, ativo: true, phoneNumberId: true, wabaId: true, tokenCifrado: true } } },
  });
  if (!conversa) return { ok: false, codigo: "NAO_ENCONTRADA", erro: "Conversa não encontrada. Atualize a página." };
  if (!conversa.conta.ativo) return { ok: false, codigo: "DESCONECTADA", erro: "O WhatsApp da empresa está desconectado (Configurações › WhatsApp)." };

  const c = p.conteudo;
  if (c.tipo !== "modelo" && !janela(conversa.ultimaEntradaEm, agora).aberta) return { ok: false, codigo: "JANELA_FECHADA", erro: MSG_JANELA_FECHADA };

  // Confere o conteúdo antes de gravar qualquer coisa
  let tipo: TipoMensagem;
  let texto: string | null;
  let metaTipo: string | null = null;
  if (c.tipo === "texto") {
    texto = c.texto.trim();
    if (!texto) return { ok: false, codigo: "INVALIDO", erro: "Escreva a mensagem." };
    if (texto.length > LIMITE_TEXTO) return { ok: false, codigo: "INVALIDO", erro: `A mensagem passa do limite do WhatsApp (${LIMITE_TEXTO} caracteres).` };
    tipo = "texto";
  } else if (c.tipo === "midia") {
    const conf = conferirEnvio(c.mime, c.bytes.length);
    if (!conf.ok) return { ok: false, codigo: "INVALIDO", erro: conf.erro };
    tipo = conf.tipo;
    metaTipo = REGRAS_ENVIO[conf.tipo].metaTipo;
    texto = c.legenda?.trim().slice(0, 1024) || null;
  } else {
    if (!/^[a-z0-9_]{1,512}$/.test(c.nome) || !/^[a-z]{2,3}(_[A-Z]{2})?$/.test(c.idioma)) return { ok: false, codigo: "INVALIDO", erro: "Modelo inválido. Escolha outro." };
    tipo = "modelo";
    texto = c.textoExibido.slice(0, LIMITE_TEXTO);
  }

  const cred = credenciaisDa(conversa.conta);
  if (!cred) return { ok: false, codigo: "DESCONECTADA", erro: "O token do WhatsApp não pôde ser lido: salve o token de novo em Configurações › WhatsApp." };

  // 1) grava ENVIANDO (com o arquivo já guardado, quando há)
  let arquivo: Awaited<ReturnType<typeof guardar>> | null = null;
  if (c.tipo === "midia") {
    arquivo = await guardar(p.empresaId, "whatsapp", c.bytes, c.mime);
    if (!arquivo.ok && c.bytes.length > LIMITE_NO_BANCO_BYTES) {
      return { ok: false, codigo: "INVALIDO", erro: "O armazenamento de arquivos está indisponível agora: tente de novo em instantes." };
    }
  }
  const nomeArquivo = c.tipo === "midia" ? c.nome.replace(/[\\/\u0000-\u001f]/g, "").slice(0, 120) || "arquivo" : null;
  const criada = await criarComArquivo([arquivo?.ok ? arquivo : null], () => prisma.whatsappMensagem.create({
    data: {
      empresaId: p.empresaId, contaId: conversa.conta.id, conversaId: conversa.id, direcao: "SAIDA", tipo, texto,
      respostaAWamid: p.respostaAWamid ?? null, status: "ENVIANDO", autorId: p.autorId, enviadaEm: agora,
      modeloNome: c.tipo === "modelo" ? c.nome : null,
      ...(c.tipo === "midia" && arquivo
        ? { ...camposDoArquivo(arquivo, arquivo.ok ? "" : dataUrlDe(c.mime, c.bytes)), midiaMime: c.mime, midiaNome: nomeArquivo, midiaTamanho: c.bytes.length, midiaSituacao: "OK" }
        : {}),
    },
    select: { id: true },
  }));

  // 2) chama a Meta
  let wamid: string | null = null;
  try {
    if (c.tipo === "texto") wamid = await enviarTexto(cred, conversa.telefone, texto!, p.respostaAWamid);
    else if (c.tipo === "midia") {
      const midiaId = await subirMidia(cred, c.bytes, c.mime, nomeArquivo!);
      wamid = await enviarMidia(cred, conversa.telefone, metaTipo!, midiaId, { legenda: texto, nomeArquivo, respostaA: p.respostaAWamid });
    } else wamid = await enviarModelo(cred, conversa.telefone, c.nome, c.idioma, c.variaveis ?? []);

    // 3) ENVIADA, com o wamid: é por ele que os avisos de entregue/lida/falhou acham a mensagem
    await prisma.whatsappMensagem.update({ where: { id: criada.id }, data: { wamid, status: "ENVIADA" } });
    await prisma.$executeRaw`
      UPDATE "whatsapp_conversas" SET
        "ultima_saida_em"    = CASE WHEN ${p.autorId === null} THEN "ultima_saida_em" ELSE GREATEST(COALESCE("ultima_saida_em", ${agora}), ${agora}) END,
        "ultima_previa"      = CASE WHEN "ultima_mensagem_em" IS NULL OR "ultima_mensagem_em" <= ${agora} THEN ${previa(tipo, texto, nomeArquivo)} ELSE "ultima_previa" END,
        "ultima_mensagem_em" = GREATEST(COALESCE("ultima_mensagem_em", ${agora}), ${agora}),
        "atualizado_em"      = NOW()
      WHERE "id" = ${conversa.id}`;
    return { ok: true, mensagemId: criada.id, wamid };
  } catch (e) {
    // A Meta já aceitou: a falha foi só ao gravar. Marcar FALHOU faria quem chama mandar a mensagem outra vez
    if (wamid) {
      console.error("[whatsapp] registro do envio", (e as Error)?.message);
      await prisma.whatsappMensagem.update({ where: { id: criada.id }, data: { wamid, status: "ENVIADA" } }).catch(() => undefined);
      return { ok: true, mensagemId: criada.id, wamid };
    }
    const erro = e instanceof ErroMeta ? e.message : "Não foi possível enviar agora. Tente de novo.";
    await prisma.whatsappMensagem.update({ where: { id: criada.id }, data: { status: "FALHOU", erro } });
    return { ok: false, codigo: "META", erro, mensagemId: criada.id, incerto: e instanceof ErroMeta && (e.status === 0 || e.status === 200) };
  }
}
