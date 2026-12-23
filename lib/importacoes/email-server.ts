/**
 * IMPORTAÇÕES › e-mail de entrada (Resend), no servidor:
 *  - a caixa de cada empresa: o endereço sorteado, ligada ou não, os remetentes autorizados e a última recusa;
 *  - o recebimento: o aviso `email.received` do Resend (já com a assinatura conferida pela rota) → a caixa pelo
 *    destinatário → o remetente na lista da empresa → os anexos pela API do Resend (lista e download pelo link
 *    assinado, com limite de tipo, tamanho e quantidade) → a fila, com a origem "Recebido por e-mail".
 * O e-mail é DADO, nunca instrução: o assunto e o corpo não são lidos, guardados nem mandados para a leitura; só os
 * anexos entram, e o XML da NF-e é lido na hora (sem IA). PDF e foto esperam alguém pedir a leitura na fila.
 * Nada daqui vai para log além de ids: nem endereço, nem assunto, nem conteúdo.
 */
import { Resend } from "resend";
import { prisma } from "@/lib/prisma";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { empresaTemModulo } from "@/lib/modulos/catalogo";
import { MODULO_IA } from "@/lib/ia/ferramentas";
import { TAMANHO_MAX_DOCUMENTO } from "@/lib/importacoes/fila";
import { ErroFila, lerDocumento, receberArquivos, type ArquivoRecebido } from "@/lib/importacoes/servidor";
import {
  MAX_REMETENTES, anexosParaFila, caixaDoDestino, configRecebimento, enderecoDoCabecalho, listaDeRemetentes, novoEndereco, remetenteAutorizado,
  type AnexoDoEmail, type ConfigRecebimento,
} from "@/lib/importacoes/email";

/* ───────── A caixa na tela ───────── */

export interface TelaCaixaEmail {
  /** O servidor tem o recebimento configurado (domínio, chave e segredo) */
  ligado: boolean;
  endereco: string | null;
  ativa: boolean;
  remetentes: string[];
  ultimaRecusa: string | null;
  ultimaRecusaEm: string | null;
}

export async function telaDaCaixa(empresaId: string, cfg: ConfigRecebimento | null = configRecebimento()): Promise<TelaCaixaEmail> {
  if (!cfg) return { ligado: false, endereco: null, ativa: false, remetentes: [], ultimaRecusa: null, ultimaRecusaEm: null };
  const c = await prisma.caixaEmailImportacao.findUnique({ where: { empresaId } });
  return {
    ligado: true,
    endereco: c ? `${c.endereco}@${cfg.dominio}` : null,
    ativa: c?.ativa ?? false,
    remetentes: c?.remetentes ?? [],
    ultimaRecusa: c?.ultimaRecusa ?? null,
    ultimaRecusaEm: c?.ultimaRecusaEm?.toISOString() ?? null,
  };
}

/** Cria a caixa com um endereço sorteado (tenta de novo se o sorteio repetir um que já existe) */
async function gravarComEnderecoNovo(empresaId: string, dados: { ativa: boolean; remetentes: string[] }, existe: boolean) {
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const endereco = novoEndereco();
    try {
      if (existe) await prisma.caixaEmailImportacao.update({ where: { empresaId }, data: { endereco } });
      else await prisma.caixaEmailImportacao.create({ data: { empresaId, endereco, ...dados } });
      return;
    } catch (e) {
      if ((e as { code?: string })?.code !== "P2002") throw e;
    }
  }
  throw new ErroFila("Não foi possível criar o endereço agora. Tente de novo.", 503);
}

/**
 * Salva a caixa: ligada ou não e a lista de remetentes. Na primeira vez, sorteia o endereço. Com `trocarEndereco`,
 * sorteia outro (o antigo para de receber na hora). Remetente inválido: 400 com a linha.
 */
export async function salvarCaixa(
  empresaId: string, p: { ativa: boolean; remetentes: string[]; trocarEndereco?: boolean }, cfg: ConfigRecebimento | null = configRecebimento(),
): Promise<TelaCaixaEmail> {
  if (!cfg) throw new ErroFila("O recebimento por e-mail ainda não foi configurado no Frivo.", 409);
  const { lista, invalidos } = listaDeRemetentes(p.remetentes);
  if (invalidos.length) throw new ErroFila(`Confira os remetentes: ${invalidos.join(", ")}. Use o e-mail inteiro ou @dominio.com.br.`);
  if (lista.length > MAX_REMETENTES) throw new ErroFila(`Cadastre até ${MAX_REMETENTES} remetentes.`);
  if (p.ativa && !lista.length) throw new ErroFila("Cadastre ao menos um remetente autorizado para ligar o recebimento.");
  const dados = { ativa: p.ativa, remetentes: lista };
  const atual = await prisma.caixaEmailImportacao.findUnique({ where: { empresaId }, select: { empresaId: true } });
  if (!atual) await gravarComEnderecoNovo(empresaId, dados, false);
  else {
    await prisma.caixaEmailImportacao.update({ where: { empresaId }, data: dados });
    if (p.trocarEndereco) await gravarComEnderecoNovo(empresaId, dados, true);
  }
  return telaDaCaixa(empresaId, cfg);
}

/* ───────── O recebimento ───────── */

/** O aviso do Resend (só o que é usado; o resto, inclusive o assunto, é ignorado) */
export interface AvisoEmailRecebido {
  type: string;
  data?: { email_id?: string; from?: string; to?: string[]; cc?: string[] | null };
}

export type ResultadoEmail =
  | { situacao: "ignorado"; motivo: string }
  | { situacao: "recusado"; motivo: string }
  | { situacao: "recebido"; recebidos: number; repetidos: number; recusados: number };

/** A API do Resend e o download, trocáveis no teste */
export interface PortaResend {
  listarAnexos(emailId: string): Promise<(AnexoDoEmail & { download_url: string })[]>;
  baixar(url: string, limite: number): Promise<Uint8Array | null>;
}

export class ErroResend extends Error {}

/** O link de download só por https (http só fora de produção, para o simulador local) */
function urlPermitida(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || (u.protocol === "http:" && process.env.NODE_ENV !== "production");
  } catch {
    return false;
  }
}

export function portaResend(cfg: ConfigRecebimento): PortaResend {
  const resend = new Resend(cfg.chave);
  return {
    async listarAnexos(emailId) {
      const todos: (AnexoDoEmail & { download_url: string })[] = [];
      const r = await resend.emails.receiving.attachments.list({ emailId });
      if (r.error || !r.data) throw new ErroResend(`lista de anexos: ${r.error?.name ?? "sem resposta"}`);
      todos.push(...r.data.data);
      return todos;
    },
    async baixar(url, limite) {
      if (!urlPermitida(url)) return null;
      const res = await fetch(url, { signal: AbortSignal.timeout(30_000), redirect: "error" });
      if (!res.ok) throw new ErroResend(`download: ${res.status}`);
      if (Number(res.headers.get("content-length") ?? 0) > limite) return null;
      const bytes = new Uint8Array(await res.arrayBuffer());
      return bytes.length > limite ? null : bytes;
    },
  };
}

async function registrarRecusa(empresaId: string, texto: string) {
  await prisma.caixaEmailImportacao.update({ where: { empresaId }, data: { ultimaRecusa: texto.slice(0, 300), ultimaRecusaEm: new Date() } });
}

/**
 * Trata um aviso do Resend já autenticado. Endereço que não é de nenhuma caixa, ou empresa sem o Financeiro:
 * ignorado (200, sem detalhe). Caixa desligada, remetente fora da lista ou e-mail sem anexo aceito: recusado e
 * guardado na caixa (a tela mostra). Falha na API do Resend: ErroResend (a rota responde 502 e o Resend reenvia; o
 * mesmo arquivo não entra duas vezes).
 */
export async function receberEmail(aviso: AvisoEmailRecebido, cfg: ConfigRecebimento, porta: PortaResend = portaResend(cfg)): Promise<ResultadoEmail> {
  if (aviso.type !== "email.received" || !aviso.data?.email_id) return { situacao: "ignorado", motivo: "aviso que não é de e-mail recebido" };
  const d = aviso.data;
  const emailId = d.email_id as string;
  const nomeCaixa = caixaDoDestino([...(d.to ?? []), ...(d.cc ?? [])], cfg.dominio);
  if (!nomeCaixa) return { situacao: "ignorado", motivo: "endereço desconhecido" };
  const caixa = await prisma.caixaEmailImportacao.findUnique({ where: { endereco: nomeCaixa } });
  if (!caixa) return { situacao: "ignorado", motivo: "endereço desconhecido" };
  const { empresaId } = caixa;
  const desligados = await modulosDesligados(empresaId);
  if (!empresaTemModulo(desligados, "financeiro")) return { situacao: "ignorado", motivo: "empresa sem o Financeiro" };

  const remetente = enderecoDoCabecalho(d.from);
  const quem = remetente ?? "remetente sem endereço";
  if (!caixa.ativa) {
    await registrarRecusa(empresaId, `${quem}: o recebimento por e-mail está desligado.`);
    return { situacao: "recusado", motivo: "caixa desligada" };
  }
  if (!remetenteAutorizado(remetente, caixa.remetentes)) {
    await registrarRecusa(empresaId, `${quem}: remetente não autorizado.`);
    return { situacao: "recusado", motivo: "remetente não autorizado" };
  }

  const { aceitos, recusados } = anexosParaFila(await porta.listarAnexos(emailId));
  const arquivos: ArquivoRecebido[] = [];
  for (const a of aceitos) {
    const bytes = await porta.baixar(a.download_url, TAMANHO_MAX_DOCUMENTO);
    if (bytes) arquivos.push({ nome: a.filename?.trim() || "anexo", bytes });
    else recusados.push({ nome: a.filename?.trim() || "anexo", motivo: "não foi possível baixar dentro do limite" });
  }
  if (!arquivos.length) {
    const porque = recusados.length ? recusados.map((r) => `${r.nome} (${r.motivo})`).join(", ") : "o e-mail não tinha anexo";
    await registrarRecusa(empresaId, `${quem}: nenhum PDF, foto ou XML entrou: ${porque}.`);
    return { situacao: "recusado", motivo: "sem anexo aceito" };
  }

  const r = await receberArquivos(empresaId, null, arquivos, { origem: "EMAIL", remetente });
  const todosRecusados = [...recusados, ...r.recusados.map((x) => ({ nome: x.nome, motivo: x.erro.replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase()) }))];
  if (todosRecusados.length) await registrarRecusa(empresaId, `${quem}: ficaram de fora ${todosRecusados.map((x) => `${x.nome} (${x.motivo})`).join(", ")}.`);
  const comIa = empresaTemModulo(desligados, MODULO_IA);
  for (const novo of r.recebidos) {
    try { await lerDocumento(empresaId, null, novo.id, { comIa }); } catch (e) { console.error("[importacoes/email] leitura falhou:", novo.id, (e as Error)?.message); }
  }
  return { situacao: "recebido", recebidos: r.recebidos.length, repetidos: r.repetidos.length, recusados: todosRecusados.length };
}
