/**
 * ATENDIMENTO WHATSAPP — a leitura do aviso (webhook) da WhatsApp Cloud API (puro: servidor e testes).
 *
 * O corpo da Meta é aninhado (entry → changes → value) e traz vários tipos de mensagem. Aqui ele vira uma lista simples
 * e já validada do que interessa ao Frivo: as MENSAGENS recebidas e os STATUS das que a empresa enviou, cada uma com o
 * número da empresa (phone number id) a que pertence. O que não reconhecemos é ignorado, nunca derruba o aviso.
 * Nada de banco aqui: quem grava é lib/whatsapp/receber-server.
 */

export type TipoMensagem =
  | "texto" | "imagem" | "audio" | "video" | "documento" | "figurinha" | "localizacao" | "contato" | "modelo" | "reacao" | "outro";

export const TIPOS_COM_MIDIA: readonly TipoMensagem[] = ["imagem", "audio", "video", "documento", "figurinha"];

export interface MensagemRecebida {
  phoneNumberId: string;
  wamid: string;
  /** wa_id de quem mandou (só dígitos, com DDI) */
  de: string;
  /** O nome do perfil do WhatsApp de quem mandou, quando veio */
  nomePerfil: string | null;
  enviadaEm: Date;
  tipo: TipoMensagem;
  texto: string | null;
  respostaAWamid: string | null;
  /** O id do botão tocado (o comando da equipe, lib/whatsapp/comando); o título do botão vai em `texto` */
  botaoId?: string;
  midia: { id: string; mime: string | null; nome: string | null; sha256: string | null } | null;
}

export type StatusSaida = "ENVIADA" | "ENTREGUE" | "LIDA" | "FALHOU";

export interface StatusRecebido {
  phoneNumberId: string;
  wamid: string;
  status: StatusSaida;
  em: Date;
  erro: string | null;
}

export interface AvisoLido {
  mensagens: MensagemRecebida[];
  status: StatusRecebido[];
}

const MAPA_TIPO: Record<string, TipoMensagem> = {
  text: "texto", image: "imagem", audio: "audio", video: "video", document: "documento", sticker: "figurinha",
  location: "localizacao", contacts: "contato", reaction: "reacao", button: "texto", interactive: "texto",
};

const MAPA_STATUS: Record<string, StatusSaida> = { sent: "ENVIADA", delivered: "ENTREGUE", read: "LIDA", failed: "FALHOU" };

const texto = (v: unknown, max = 4096): string | null => (typeof v === "string" && v.trim() ? v.slice(0, max) : null);
const soDigitos = (v: unknown): string | null => (typeof v === "string" && /^\d{6,20}$/.test(v) ? v : null);
const idMeta = (v: unknown): string | null => (typeof v === "string" && /^[A-Za-z0-9._:=+/-]{1,256}$/.test(v) ? v : null);

/** O "timestamp" da Meta (segundos, em texto) vira data; inválido = agora */
export function dataDaMeta(ts: unknown, agora: Date = new Date()): Date {
  const n = typeof ts === "string" || typeof ts === "number" ? Number(ts) : NaN;
  if (!Number.isFinite(n) || n <= 0) return agora;
  const d = new Date(n * 1000);
  return Number.isNaN(d.getTime()) ? agora : d;
}

/** Nome do arquivo seguro para guardar e mostrar (sem caminho, sem controle, até 120 caracteres) */
export function nomeSeguro(nome: unknown): string | null {
  const t = texto(nome, 300);
  if (!t) return null;
  const base = t.split(/[\\/]/).pop()!.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return base ? base.slice(0, 120) : null;
}

function lerMensagem(m: any, phoneNumberId: string, contatos: Map<string, string>, agora: Date): MensagemRecebida | null {
  const wamid = idMeta(m?.id);
  const de = soDigitos(m?.from);
  if (!wamid || !de) return null;
  const bruto = typeof m.type === "string" ? m.type : "";
  const tipo: TipoMensagem = MAPA_TIPO[bruto] ?? "outro";
  let corpo: string | null = null;
  let midia: MensagemRecebida["midia"] = null;
  switch (bruto) {
    case "text": corpo = texto(m.text?.body); break;
    case "image": case "audio": case "video": case "document": case "sticker": {
      const o = m[bruto];
      const id = idMeta(o?.id);
      if (id) midia = { id, mime: texto(o?.mime_type, 120), nome: bruto === "document" ? nomeSeguro(o?.filename) : null, sha256: texto(o?.sha256, 128) };
      corpo = texto(o?.caption);
      break;
    }
    case "location": {
      const l = m.location ?? {};
      const partes = [texto(l.name, 200), texto(l.address, 300)].filter(Boolean);
      const coords = typeof l.latitude === "number" && typeof l.longitude === "number" ? `${l.latitude}, ${l.longitude}` : null;
      corpo = [...partes, coords].filter(Boolean).join(" — ") || null;
      break;
    }
    case "contacts": {
      const nomes = Array.isArray(m.contacts) ? m.contacts.map((c: any) => texto(c?.name?.formatted_name, 120)).filter(Boolean) : [];
      corpo = nomes.length ? `Contato compartilhado: ${nomes.join(", ")}` : "Contato compartilhado";
      break;
    }
    case "reaction": corpo = texto(m.reaction?.emoji, 16); break;
    case "button": corpo = texto(m.button?.text); break;
    case "interactive": corpo = texto(m.interactive?.button_reply?.title) ?? texto(m.interactive?.list_reply?.title); break;
    default: corpo = "(mensagem que o Frivo ainda não mostra; abrir no WhatsApp do celular)";
  }
  const botaoId = m.type === "interactive" ? idMeta(m.interactive?.button_reply?.id) : null;
  return {
    phoneNumberId, wamid, de, nomePerfil: contatos.get(de) ?? null, enviadaEm: dataDaMeta(m.timestamp, agora), tipo, texto: corpo,
    respostaAWamid: idMeta(m.context?.id), midia, ...(botaoId && { botaoId }),
  };
}

function lerStatus(s: any, phoneNumberId: string, agora: Date): StatusRecebido | null {
  const wamid = idMeta(s?.id);
  const status = MAPA_STATUS[s?.status];
  if (!wamid || !status) return null;
  let erro: string | null = null;
  if (status === "FALHOU") {
    const e = Array.isArray(s.errors) ? s.errors[0] : null;
    erro = motivoDoErro(e?.code, texto(e?.error_data?.details, 300) ?? texto(e?.message ?? e?.title, 300));
  }
  return { phoneNumberId, wamid, status, em: dataDaMeta(s.timestamp, agora), erro };
}

/**
 * O motivo da falha em português, pelo código da Meta. O texto da Meta vai junto só quando não conhecemos o código.
 * (https://developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes)
 */
export function motivoDoErro(codigo: unknown, detalhe?: string | null): string {
  const c = Number(codigo);
  switch (c) {
    case 131047: return "Passaram mais de 24 h desde a última mensagem do cliente: só um modelo aprovado pode ser enviado.";
    case 131026: return "A mensagem não pôde ser entregue (o número não usa WhatsApp ou bloqueou a empresa).";
    case 131051: return "Tipo de mensagem não suportado pelo WhatsApp.";
    case 131053: return "O arquivo não pôde ser enviado (tipo ou tamanho não aceitos pelo WhatsApp).";
    case 131056: return "Muitas mensagens seguidas para este número: aguarde um pouco e tente de novo.";
    case 131030: return "Este número não está na lista de destinatários permitidos do número de teste da Meta.";
    case 132000: case 132001: case 132005: case 132007: case 132012: return "O modelo não foi aceito pela Meta (nome, idioma ou variáveis).";
    case 190: return "O token de acesso do WhatsApp é inválido ou expirou: atualize em Configurações › WhatsApp.";
    case 100: return detalhe ? `Parâmetro recusado pela Meta: ${detalhe}` : "A Meta recusou o modelo da mensagem. Confira o modelo em Configurações › WhatsApp.";
    case 368: case 131031: return "A conta do WhatsApp da empresa está bloqueada ou restrita pela Meta.";
    case 130429: case 80007: return "Limite de envios da Meta atingido: tente de novo em alguns minutos.";
    default: return detalhe ? `A Meta recusou: ${detalhe}` : "A Meta recusou a mensagem.";
  }
}

/** Lê o corpo (já com a assinatura conferida) e devolve só o que interessa. Nunca lança. */
export function lerAviso(corpo: unknown, agora: Date = new Date()): AvisoLido {
  const saida: AvisoLido = { mensagens: [], status: [] };
  const c = corpo as any;
  if (!c || c.object !== "whatsapp_business_account" || !Array.isArray(c.entry)) return saida;
  for (const entry of c.entry) {
    for (const change of Array.isArray(entry?.changes) ? entry.changes : []) {
      if (change?.field !== "messages") continue;
      const v = change.value ?? {};
      const phoneNumberId = idMeta(v.metadata?.phone_number_id);
      if (!phoneNumberId) continue;
      const contatos = new Map<string, string>();
      for (const ct of Array.isArray(v.contacts) ? v.contacts : []) {
        const id = soDigitos(ct?.wa_id);
        const nome = texto(ct?.profile?.name, 120);
        if (id && nome) contatos.set(id, nome);
      }
      for (const m of Array.isArray(v.messages) ? v.messages : []) {
        const lida = lerMensagem(m, phoneNumberId, contatos, agora);
        if (lida) saida.mensagens.push(lida);
      }
      for (const s of Array.isArray(v.statuses) ? v.statuses : []) {
        const lido = lerStatus(s, phoneNumberId, agora);
        if (lido) saida.status.push(lido);
      }
    }
  }
  return saida;
}

const ROTULO_MIDIA: Partial<Record<TipoMensagem, string>> = {
  imagem: "Foto", audio: "Áudio", video: "Vídeo", documento: "Documento", figurinha: "Figurinha",
  localizacao: "Localização", contato: "Contato", modelo: "Modelo", reacao: "Reação",
};

/** A prévia curta da mensagem (lista de conversas, caixa de Solicitações) */
export function previa(tipo: TipoMensagem, corpo: string | null, nomeArquivo?: string | null): string {
  const t = (corpo ?? "").replace(/\s+/g, " ").trim();
  const rotulo = ROTULO_MIDIA[tipo];
  const base = tipo === "texto" ? t : rotulo ? [rotulo, nomeArquivo || t].filter(Boolean).join(": ") : t;
  return (base || "(sem texto)").slice(0, 140);
}

/** A ordem dos status de saída: um aviso atrasado nunca faz a mensagem "voltar" (lida → entregue) */
const ORDEM: Record<string, number> = { ENVIANDO: 0, ENVIADA: 1, ENTREGUE: 2, LIDA: 3 };

/** O status novo vale sobre o atual? FALHOU vale sempre, menos sobre LIDA (já chegou e foi lida). */
export function statusAvanca(atual: string, novo: StatusSaida): boolean {
  if (novo === "FALHOU") return atual !== "LIDA" && atual !== "FALHOU";
  if (atual === "FALHOU") return false;
  return (ORDEM[novo] ?? -1) > (ORDEM[atual] ?? -1);
}
