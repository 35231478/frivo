/**
 * ATENDIMENTO WHATSAPP (Fase 1, PR 1) — as regras puras:
 *  - a ASSINATURA X-Hub-Signature-256 (HMAC-SHA256 do corpo cru com o segredo do app): certa passa; errada, ausente,
 *    malformada, de outro segredo ou com o corpo mexido (um byte) não passa;
 *  - o VERIFY TOKEN: só o hash no banco, comparação em tempo constante;
 *  - a LEITURA do aviso da Meta: texto, mídias (foto, áudio, vídeo, documento com nome seguro), localização, contato,
 *    reação, botão, tipo desconhecido; status (enviada/entregue/lida/falhou com o motivo em português); corpo
 *    estranho não lança;
 *  - a ordem dos status (aviso atrasado não volta a mensagem de "lida" para "entregue");
 *  - a JANELA DE 24 H (contada da última mensagem do CLIENTE) e o texto do aviso;
 *  - a mídia que pode sair (tipo e tamanho) e o telefone no formato do WhatsApp.
 */
import { describe, expect, it } from "vitest";
import { assinar, assinaturaValida, hashVerifyToken, novaChaveWebhook, novoVerifyToken, textoConfere, verifyTokenConfere } from "@/lib/whatsapp/assinatura";
import { dataDaMeta, lerAviso, motivoDoErro, nomeSeguro, previa, statusAvanca } from "@/lib/whatsapp/aviso";
import { JANELA_MS, janela, textoJanela } from "@/lib/whatsapp/janela";
import { conferirEnvio, tipoDeEnvio } from "@/lib/whatsapp/midia";
import { formatarTelefone, telefoneParaWhatsapp } from "@/lib/whatsapp/telefone";

const SEGREDO = "abc123segredodoappdameta000000ff";
const H = 3_600_000;

/** Um aviso da Meta no formato real (entry → changes → value) */
export function avisoMeta(phoneNumberId: string, o: { messages?: unknown[]; statuses?: unknown[]; contacts?: unknown[] } = {}) {
  return {
    object: "whatsapp_business_account",
    entry: [{ id: "WABA1", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { display_phone_number: "556230000000", phone_number_id: phoneNumberId }, ...o } }] }],
  };
}

describe("Assinatura X-Hub-Signature-256", () => {
  const corpo = JSON.stringify(avisoMeta("111", { messages: [{ id: "wamid.A", from: "5562999990000", timestamp: "1764770000", type: "text", text: { body: "Olá, ação!" } }] }));

  it("a assinatura certa do corpo cru passa (texto ou bytes, hex maiúsculo ou minúsculo)", () => {
    const a = assinar(corpo, SEGREDO);
    expect(assinaturaValida(corpo, a, SEGREDO)).toBe(true);
    expect(assinaturaValida(new TextEncoder().encode(corpo), a, SEGREDO)).toBe(true);
    expect(assinaturaValida(corpo, a.toUpperCase().replace("SHA256=", "sha256="), SEGREDO)).toBe(true);
  });

  it("errada, ausente, malformada, de outro segredo ou sem segredo: não passa", () => {
    const a = assinar(corpo, SEGREDO);
    expect(assinaturaValida(corpo, null, SEGREDO)).toBe(false);
    expect(assinaturaValida(corpo, "", SEGREDO)).toBe(false);
    expect(assinaturaValida(corpo, a.replace("sha256=", "sha1="), SEGREDO)).toBe(false);
    expect(assinaturaValida(corpo, "sha256=123", SEGREDO)).toBe(false);
    expect(assinaturaValida(corpo, assinar(corpo, "outro-segredo"), SEGREDO)).toBe(false);
    expect(assinaturaValida(corpo, a, null)).toBe(false);
    expect(assinaturaValida(corpo, a, "")).toBe(false);
  });

  it("um byte mexido no corpo (até um espaço) derruba a assinatura: vale o corpo CRU", () => {
    const a = assinar(corpo, SEGREDO);
    expect(assinaturaValida(corpo.replace("Olá", "Ola"), a, SEGREDO)).toBe(false);
    expect(assinaturaValida(JSON.stringify(JSON.parse(corpo), null, 1), a, SEGREDO)).toBe(false);
  });

  it("verify token: o hash confere só com o mesmo token; texto do ambiente idem", () => {
    const t = novoVerifyToken();
    expect(t).toMatch(/^[A-Za-z0-9]{32}$/);
    expect(novoVerifyToken()).not.toBe(t);
    const h = hashVerifyToken(t);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).not.toContain(t);
    expect(verifyTokenConfere(t, h)).toBe(true);
    expect(verifyTokenConfere(`${t}x`, h)).toBe(false);
    expect(verifyTokenConfere(null, h)).toBe(false);
    expect(verifyTokenConfere(t, null)).toBe(false);
    expect(verifyTokenConfere(t, "nao-e-hash")).toBe(false);
    expect(textoConfere("tok", "tok")).toBe(true);
    expect(textoConfere("tok", "tok2")).toBe(false);
    expect(textoConfere("tok", undefined)).toBe(false);
    expect(novaChaveWebhook()).toMatch(/^[0-9a-f]{32}$/);
  });
});

describe("A leitura do aviso da Meta", () => {
  const agora = new Date("2026-12-03T12:00:00Z");

  it("texto, com o nome do perfil, a hora da Meta e a mensagem citada", () => {
    const a = lerAviso(avisoMeta("111", {
      contacts: [{ wa_id: "5562999990000", profile: { name: "Maria Teste" } }],
      messages: [{ id: "wamid.A", from: "5562999990000", timestamp: "1764763200", type: "text", text: { body: "O ar da sala 3 parou" }, context: { id: "wamid.ANTES" } }],
    }), agora);
    expect(a.mensagens).toEqual([{
      phoneNumberId: "111", wamid: "wamid.A", de: "5562999990000", nomePerfil: "Maria Teste", enviadaEm: new Date(1764763200 * 1000),
      tipo: "texto", texto: "O ar da sala 3 parou", respostaAWamid: "wamid.ANTES", midia: null,
    }]);
    expect(a.status).toEqual([]);
  });

  it("mídias: foto com legenda, áudio, vídeo, documento (nome sem caminho) e figurinha", () => {
    const a = lerAviso(avisoMeta("111", { messages: [
      { id: "w1", from: "5562999990000", timestamp: "1", type: "image", image: { id: "M1", mime_type: "image/jpeg", sha256: "x", caption: "Foto do defeito" } },
      { id: "w2", from: "5562999990000", timestamp: "1", type: "audio", audio: { id: "M2", mime_type: "audio/ogg; codecs=opus", voice: true } },
      { id: "w3", from: "5562999990000", timestamp: "1", type: "video", video: { id: "M3", mime_type: "video/mp4" } },
      { id: "w4", from: "5562999990000", timestamp: "1", type: "document", document: { id: "M4", mime_type: "application/pdf", filename: "../../etc/Nota\u0000 fiscal.pdf" } },
      { id: "w5", from: "5562999990000", timestamp: "1", type: "sticker", sticker: { id: "M5", mime_type: "image/webp" } },
    ] }), agora);
    expect(a.mensagens.map((m) => [m.tipo, m.texto, m.midia?.id, m.midia?.mime, m.midia?.nome])).toEqual([
      ["imagem", "Foto do defeito", "M1", "image/jpeg", null],
      ["audio", null, "M2", "audio/ogg; codecs=opus", null],
      ["video", null, "M3", "video/mp4", null],
      ["documento", null, "M4", "application/pdf", "Nota fiscal.pdf"],
      ["figurinha", null, "M5", "image/webp", null],
    ]);
  });

  it("localização, contato, reação, botão e tipo desconhecido viram texto legível", () => {
    const a = lerAviso(avisoMeta("111", { messages: [
      { id: "w1", from: "5562999990000", timestamp: "1", type: "location", location: { latitude: -16.68, longitude: -49.25, name: "Loja Centro", address: "Rua Fictícia, 100" } },
      { id: "w2", from: "5562999990000", timestamp: "1", type: "contacts", contacts: [{ name: { formatted_name: "João Exemplo" } }] },
      { id: "w3", from: "5562999990000", timestamp: "1", type: "reaction", reaction: { message_id: "x", emoji: "👍" } },
      { id: "w4", from: "5562999990000", timestamp: "1", type: "button", button: { text: "Sim, pode vir" } },
      { id: "w5", from: "5562999990000", timestamp: "1", type: "order", order: {} },
    ] }), agora);
    expect(a.mensagens.map((m) => [m.tipo, m.texto])).toEqual([
      ["localizacao", "Loja Centro — Rua Fictícia, 100 — -16.68, -49.25"],
      ["contato", "Contato compartilhado: João Exemplo"],
      ["reacao", "👍"],
      ["texto", "Sim, pode vir"],
      ["outro", "(mensagem de um tipo que o Frivo ainda não mostra — veja no celular)"],
    ]);
  });

  it("status: enviada, entregue, lida e falhou (com o motivo em português)", () => {
    const a = lerAviso(avisoMeta("111", { statuses: [
      { id: "wS", status: "sent", timestamp: "10", recipient_id: "5562999990000" },
      { id: "wS", status: "delivered", timestamp: "11" },
      { id: "wS", status: "read", timestamp: "12" },
      { id: "wF", status: "failed", timestamp: "13", errors: [{ code: 131047, title: "Re-engagement message" }] },
      { id: "wX", status: "deleted", timestamp: "14" },
    ] }), agora);
    expect(a.status.map((s) => [s.wamid, s.status, s.erro])).toEqual([
      ["wS", "ENVIADA", null], ["wS", "ENTREGUE", null], ["wS", "LIDA", null],
      ["wF", "FALHOU", "Passaram mais de 24 h desde a última mensagem do cliente: só um modelo aprovado pode ser enviado."],
    ]);
  });

  it("corpo estranho nunca lança: vira aviso vazio; mensagem sem id ou sem remetente válido é ignorada", () => {
    for (const c of [null, undefined, 1, "x", {}, { object: "page", entry: [] }, { object: "whatsapp_business_account", entry: "x" },
      { object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: {} }] }] },
      { object: "whatsapp_business_account", entry: [{ changes: [{ field: "account_update", value: { metadata: { phone_number_id: "1" } } }] }] }]) {
      expect(lerAviso(c)).toEqual({ mensagens: [], status: [] });
    }
    const a = lerAviso(avisoMeta("111", { messages: [
      { from: "5562999990000", type: "text", text: { body: "sem id" } },
      { id: "w1", from: "+55 62 9999", type: "text", text: { body: "remetente inválido" } },
      { id: "w2 com espaço", from: "5562999990000", type: "text", text: { body: "id inválido" } },
    ] }));
    expect(a.mensagens).toEqual([]);
  });

  it("hora da Meta inválida vira agora; nome de arquivo vazio vira nulo", () => {
    expect(dataDaMeta("abc", agora)).toBe(agora);
    expect(dataDaMeta("0", agora)).toBe(agora);
    expect(dataDaMeta("1764763200", agora)).toEqual(new Date(1764763200000));
    expect(nomeSeguro("   ")).toBeNull();
    expect(nomeSeguro("C:\\pasta\\orçamento.pdf")).toBe("orçamento.pdf");
  });

  it("os motivos de erro conhecidos e o desconhecido (com o texto da Meta)", () => {
    expect(motivoDoErro(190)).toMatch(/token de acesso do WhatsApp é inválido/);
    expect(motivoDoErro(131030)).toMatch(/lista de destinatários permitidos/);
    expect(motivoDoErro(999999, "algo")).toBe("A Meta recusou: algo");
    expect(motivoDoErro(undefined)).toBe("A Meta recusou a mensagem.");
  });

  it("prévia: texto, mídia com legenda ou nome, e o vazio", () => {
    expect(previa("texto", "  Bom   dia\n tudo bem? ")).toBe("Bom dia tudo bem?");
    expect(previa("imagem", "Defeito")).toBe("📷 Foto: Defeito");
    expect(previa("documento", null, "nota.pdf")).toBe("📄 Documento: nota.pdf");
    expect(previa("audio", null)).toBe("🎤 Áudio");
    expect(previa("texto", "")).toBe("(sem texto)");
    expect(previa("texto", "x".repeat(500))).toHaveLength(140);
  });

  it("a ordem dos status: só avança; FALHOU vale menos sobre LIDA", () => {
    expect(statusAvanca("ENVIANDO", "ENVIADA")).toBe(true);
    expect(statusAvanca("ENVIADA", "LIDA")).toBe(true);
    expect(statusAvanca("LIDA", "ENTREGUE")).toBe(false);
    expect(statusAvanca("ENTREGUE", "ENTREGUE")).toBe(false);
    expect(statusAvanca("ENVIADA", "FALHOU")).toBe(true);
    expect(statusAvanca("LIDA", "FALHOU")).toBe(false);
    expect(statusAvanca("FALHOU", "ENTREGUE")).toBe(false);
    expect(statusAvanca("FALHOU", "FALHOU")).toBe(false);
  });
});

describe("A janela de 24 h", () => {
  const agora = new Date("2026-12-03T12:00:00Z");
  it("aberta até 24 h depois da última mensagem do cliente; fechada depois; nunca aberta sem mensagem", () => {
    expect(janela(null, agora)).toEqual({ aberta: false, fechaEm: null, restanteMs: 0 });
    expect(janela("lixo", agora).aberta).toBe(false);
    const recente = janela(new Date(agora.getTime() - 20 * H - 40 * 60_000), agora);
    expect(recente.aberta).toBe(true);
    expect(recente.restanteMs).toBe(3 * H + 20 * 60_000);
    expect(textoJanela(recente)).toBe("Faltam 3 h 20 min para fechar a janela de 24 h.");
    expect(textoJanela(janela(new Date(agora.getTime() - JANELA_MS + 5 * 60_000), agora))).toBe("Faltam 5 min para fechar a janela de 24 h.");
    expect(textoJanela(janela(new Date(agora.getTime() - 22 * H), agora))).toBe("Faltam 2 h para fechar a janela de 24 h.");
    // exatamente 24 h: fechou
    const fechada = janela(new Date(agora.getTime() - JANELA_MS), agora);
    expect(fechada.aberta).toBe(false);
    expect(textoJanela(fechada)).toMatch(/fechou: só um modelo aprovado/);
    expect(textoJanela(janela(null, agora))).toMatch(/ainda não escreveu/);
  });
});

describe("Mídia que sai e telefone", () => {
  it("tipos e tamanhos aceitos pelo WhatsApp", () => {
    expect(tipoDeEnvio("image/jpeg")).toBe("imagem");
    expect(tipoDeEnvio("audio/ogg; codecs=opus")).toBe("audio");
    expect(tipoDeEnvio("video/mp4")).toBe("video");
    expect(tipoDeEnvio("application/pdf")).toBe("documento");
    expect(tipoDeEnvio("image/gif")).toBeNull();
    expect(tipoDeEnvio("application/x-msdownload")).toBeNull();
    expect(conferirEnvio("image/png", 1000)).toEqual({ ok: true, tipo: "imagem" });
    expect(conferirEnvio("image/png", 6 * 1024 * 1024)).toMatchObject({ ok: false, erro: expect.stringMatching(/limite é 5 MB/) });
    expect(conferirEnvio("image/png", 0)).toMatchObject({ ok: false });
    expect(conferirEnvio("text/html", 10)).toMatchObject({ ok: false, erro: expect.stringMatching(/não pode ser enviado/) });
  });

  it("telefone: com DDD ganha o 55; com DDI fica; inválido é nulo", () => {
    expect(telefoneParaWhatsapp("(62) 99999-0000")).toBe("5562999990000");
    expect(telefoneParaWhatsapp("62 3333-4444")).toBe("556233334444");
    expect(telefoneParaWhatsapp("+55 62 99999-0000")).toBe("5562999990000");
    expect(telefoneParaWhatsapp("0 62 99999-0000")).toBe("5562999990000");
    // de outro país, só com o "+": sem ele, 11 dígitos são um celular brasileiro com DDD
    expect(telefoneParaWhatsapp("+1 415 555 0100")).toBe("14155550100");
    expect(telefoneParaWhatsapp("+12")).toBeNull();
    expect(telefoneParaWhatsapp("123")).toBeNull();
    expect(formatarTelefone("5562999990000")).toBe("+55 62 99999-0000");
    expect(formatarTelefone("14155550100")).toBe("+14155550100");
  });
});
