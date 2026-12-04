/**
 * ATENDIMENTO WHATSAPP (Fase 1, PR 5) — as regras puras: preferências (alarmes e resposta automática), os alarmes no
 * horário comercial da empresa, o período da resposta automática, os modelos e a mensagem do Embedded Signup.
 * Horários sempre de Brasília (-03:00). 09/04/2027 é uma sexta-feira.
 */
import { describe, expect, it } from "vitest";
import { JORNADA_PADRAO, type Jornada } from "@/lib/atendimento/prazo";
import {
  ALARME_MAX, PREFERENCIAS_PADRAO, gravarPreferencias, horaDeAbertura, lerPreferencias, minutosFalados, preferenciasSchema, textoDaResposta, textoSugerido,
} from "@/lib/whatsapp/preferencias";
import { alarmesDaConversa, deveResponderAutomatico, desdeNoMaximo, foraDoExpediente, limiteDoAlarme, textoDoAlarme, type ConversaParaAlarme } from "@/lib/whatsapp/alarmes";
import { conferirValores, envioModeloSchema, modeloSchema, preencher, variaveisDoCorpo, variaveisEmSequencia } from "@/lib/whatsapp/modelos";
import { lerSessaoDoSignup } from "@/lib/whatsapp/embedded-signup";

const br = (s: string) => new Date(`${s}-03:00`);
const iso = (d: Date) => d.toISOString();
const ALARMES = { semRespostaMin: 30, semOsMin: 120 };
const JORNADA_9H: Jornada = [null, { inicio: 540, fim: 1080 }, { inicio: 540, fim: 1080 }, { inicio: 540, fim: 1080 }, { inicio: 540, fim: 1080 }, { inicio: 570, fim: 1020 }, { inicio: 480, fim: 720 }];

describe("preferências do atendimento (config da conta)", () => {
  it("conta sem nada gravado: alarmes de 30 e 120 minutos, resposta automática DESLIGADA", () => {
    expect(lerPreferencias({})).toEqual(PREFERENCIAS_PADRAO);
    expect(lerPreferencias(null)).toEqual({ alarmes: { semRespostaMin: 30, semOsMin: 120 }, respostaAutomatica: { ativa: false, texto: null } });
  });
  it("lê campo a campo: null gravado = desligado; valor torto = o padrão (nunca desliga sem querer)", () => {
    expect(lerPreferencias({ alarmes: { semRespostaMin: null, semOsMin: 45 } }).alarmes).toEqual({ semRespostaMin: null, semOsMin: 45 });
    expect(lerPreferencias({ alarmes: { semRespostaMin: "15", semOsMin: 2 } }).alarmes).toEqual({ semRespostaMin: 30, semOsMin: 120 });
    expect(lerPreferencias({ alarmes: [], respostaAutomatica: { ativa: "sim", texto: "  " } }).respostaAutomatica).toEqual({ ativa: false, texto: null });
    expect(lerPreferencias({ respostaAutomatica: { ativa: true, texto: " Já voltamos. " } }).respostaAutomatica).toEqual({ ativa: true, texto: "Já voltamos." });
  });
  it("o formulário: vazio = desligado; fora dos limites, a mensagem diz o campo", () => {
    const ok = preferenciasSchema.parse({ alarmes: { semRespostaMin: "", semOsMin: 60 }, respostaAutomatica: { ativa: true, texto: "" } });
    expect(ok).toEqual({ alarmes: { semRespostaMin: null, semOsMin: 60 }, respostaAutomatica: { ativa: true, texto: null } });
    const r = preferenciasSchema.safeParse({ alarmes: { semRespostaMin: 2, semOsMin: null }, respostaAutomatica: { ativa: false, texto: null } });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0].path.join(".")).toBe("alarmes.semRespostaMin");
    expect(r.error!.issues[0].message).toMatch(/Sem resposta: no mínimo 5/);
    expect(preferenciasSchema.safeParse({ alarmes: { semRespostaMin: ALARME_MAX + 1, semOsMin: null }, respostaAutomatica: { ativa: false, texto: null } }).success).toBe(false);
    expect(preferenciasSchema.safeParse({ alarmes: { semRespostaMin: 30.5, semOsMin: null }, respostaAutomatica: { ativa: false, texto: null } }).success).toBe(false);
  });
  it("gravar não apaga outras chaves da config", () => {
    expect(gravarPreferencias({ outra: 1, alarmes: { velho: true } }, PREFERENCIAS_PADRAO)).toEqual({ outra: 1, ...PREFERENCIAS_PADRAO });
  });
  it("o texto sugerido usa a hora em que o expediente DA EMPRESA abre (o texto do dono na jornada padrão)", () => {
    expect(textoSugerido(JORNADA_PADRAO)).toBe("Recebemos sua mensagem. Nosso atendimento retorna a partir das 8h.");
    expect(horaDeAbertura(JORNADA_9H)).toBe(540);
    expect(textoSugerido(JORNADA_9H)).toBe("Recebemos sua mensagem. Nosso atendimento retorna a partir das 9h.");
    expect(textoSugerido([null, null, null, null, null, null, { inicio: 450, fim: 720 }])).toMatch(/a partir das 7h30\.$/);
    expect(textoSugerido([null, null, null, null, null, null, null])).toMatch(/a partir das 8h\.$/); // sem jornada: a padrão
    expect(textoDaResposta({ ...PREFERENCIAS_PADRAO, respostaAutomatica: { ativa: true, texto: "Volto já" } }, JORNADA_PADRAO)).toBe("Volto já");
    expect([minutosFalados(30), minutosFalados(120), minutosFalados(90)]).toEqual(["30 min", "2 h", "1 h 30 min"]);
  });
});

describe("alarmes: contam SÓ dentro do horário comercial", () => {
  const conversa = (o: Partial<ConversaParaAlarme> = {}): ConversaParaAlarme => ({
    situacao: "ABERTA", ultimaEntradaEm: br("2027-04-07T10:00:00"), ultimaSaidaEm: null, abertaEm: br("2027-04-07T10:00:00"), temOs: false, ...o,
  });

  it("mensagem de sexta às 20h (fora do expediente) começa a contar na abertura de segunda: alarme às 8h30", () => {
    expect(iso(limiteDoAlarme(br("2027-04-09T20:00:00"), 30, JORNADA_PADRAO))).toBe(iso(br("2027-04-12T08:30:00")));
    const c = conversa({ ultimaEntradaEm: br("2027-04-09T20:00:00"), abertaEm: br("2027-04-09T20:00:00") });
    // o fim de semana inteiro sem alarme
    expect(alarmesDaConversa(c, ALARMES, JORNADA_PADRAO, br("2027-04-11T23:00:00"))).toEqual([]);
    expect(alarmesDaConversa(c, ALARMES, JORNADA_PADRAO, br("2027-04-12T08:29:00"))).toEqual([]);
    expect(alarmesDaConversa(c, ALARMES, JORNADA_PADRAO, br("2027-04-12T08:30:00")).map((a) => a.tipo)).toEqual(["SEM_RESPOSTA"]);
    // e o "sem OS" (120 min) às 10h
    expect(alarmesDaConversa(c, ALARMES, JORNADA_PADRAO, br("2027-04-12T10:00:00")).map((a) => [a.tipo, iso(a.limite)])).toEqual([
      ["SEM_RESPOSTA", iso(br("2027-04-12T08:30:00"))], ["SEM_OS", iso(br("2027-04-12T10:00:00"))],
    ]);
  });
  it("mensagem perto do fim do expediente: o que falta conta no dia seguinte (17h50 + 30 min = 8h20)", () => {
    expect(iso(limiteDoAlarme(br("2027-04-07T17:50:00"), 30, JORNADA_PADRAO))).toBe(iso(br("2027-04-08T08:20:00")));
  });
  it("usa a jornada DA EMPRESA (sexta das 9h30 às 17h, sábado das 8h ao meio-dia)", () => {
    expect(iso(limiteDoAlarme(br("2027-04-09T16:50:00"), 30, JORNADA_9H))).toBe(iso(br("2027-04-10T08:20:00")));
    // jornada sem nenhum dia = a padrão
    expect(iso(limiteDoAlarme(br("2027-04-09T20:00:00"), 30, [null, null, null, null, null, null, null]))).toBe(iso(br("2027-04-12T08:30:00")));
  });
  it("sem resposta: só quando o cliente escreveu por último (resposta de uma pessoa depois tira o alarme)", () => {
    const agora = br("2027-04-07T12:00:00");
    expect(alarmesDaConversa(conversa(), { semRespostaMin: 30, semOsMin: null }, JORNADA_PADRAO, agora)).toHaveLength(1);
    expect(alarmesDaConversa(conversa({ ultimaSaidaEm: br("2027-04-07T10:05:00") }), { semRespostaMin: 30, semOsMin: null }, JORNADA_PADRAO, agora)).toEqual([]);
    // o cliente voltou a escrever depois da resposta: conta da mensagem nova
    const nova = conversa({ ultimaSaidaEm: br("2027-04-07T10:05:00"), ultimaEntradaEm: br("2027-04-07T11:40:00") });
    expect(alarmesDaConversa(nova, { semRespostaMin: 30, semOsMin: null }, JORNADA_PADRAO, agora)).toEqual([]);
    expect(iso(alarmesDaConversa(nova, { semRespostaMin: 30, semOsMin: null }, JORNADA_PADRAO, br("2027-04-07T12:10:00"))[0].desde)).toBe(iso(br("2027-04-07T11:40:00")));
    // conversa sem mensagem do cliente (só saída): nunca "sem resposta"
    expect(alarmesDaConversa(conversa({ ultimaEntradaEm: null }), { semRespostaMin: 30, semOsMin: null }, JORNADA_PADRAO, agora)).toEqual([]);
  });
  it("sem OS: some com OS/orçamento ligado ou com a conversa encerrada; alarme desligado não conta", () => {
    const agora = br("2027-04-07T15:00:00");
    expect(alarmesDaConversa(conversa({ ultimaSaidaEm: agora }), { semRespostaMin: 30, semOsMin: 120 }, JORNADA_PADRAO, agora).map((a) => a.tipo)).toEqual(["SEM_OS"]);
    expect(alarmesDaConversa(conversa({ ultimaSaidaEm: agora, temOs: true }), ALARMES, JORNADA_PADRAO, agora)).toEqual([]);
    expect(alarmesDaConversa(conversa({ situacao: "ENCERRADA" }), ALARMES, JORNADA_PADRAO, agora)).toEqual([]);
    expect(alarmesDaConversa(conversa(), { semRespostaMin: null, semOsMin: null }, JORNADA_PADRAO, agora)).toEqual([]);
  });
  it("o corte grosso do banco nunca deixa um alarme de fora (o horário comercial anda no máximo tão rápido quanto o relógio)", () => {
    const agora = br("2027-04-12T08:30:00");
    const desde = br("2027-04-09T20:00:00");
    expect(desde.getTime()).toBeLessThanOrEqual(desdeNoMaximo(30, agora).getTime());
    expect(iso(desdeNoMaximo(30, agora))).toBe(iso(br("2027-04-12T08:00:00")));
  });
  it("o texto da lista", () => {
    expect(textoDoAlarme({ tipo: "SEM_RESPOSTA", desde: br("2027-04-07T14:05:00") }, () => "14:05")).toBe("Sem resposta desde 14:05");
    expect(textoDoAlarme({ tipo: "SEM_OS", desde: br("2027-04-06T09:00:00") }, () => "ontem")).toBe("Sem OS desde ontem");
  });
});

describe("resposta automática: uma vez por conversa por período fora do expediente", () => {
  const base = { ativa: true, ultimaAutomaticaEm: null, ultimaRespostaEm: null, jornada: JORNADA_PADRAO };
  it("só fora do expediente e só ligada", () => {
    expect(foraDoExpediente(br("2027-04-07T10:00:00"), JORNADA_PADRAO)).toBe(false);
    expect(foraDoExpediente(br("2027-04-07T18:00:00"), JORNADA_PADRAO)).toBe(true);
    expect(foraDoExpediente(br("2027-04-07T07:59:00"), JORNADA_PADRAO)).toBe(true);
    expect(deveResponderAutomatico({ ...base, recebidaEm: br("2027-04-07T10:00:00") })).toBe(false);
    expect(deveResponderAutomatico({ ...base, recebidaEm: br("2027-04-07T20:00:00") })).toBe(true);
    expect(deveResponderAutomatico({ ...base, ativa: false, recebidaEm: br("2027-04-07T20:00:00") })).toBe(false);
  });
  it("a 2ª mensagem do mesmo período não recebe outra; o período seguinte recebe de novo", () => {
    const ja = br("2027-04-07T20:00:00");
    expect(deveResponderAutomatico({ ...base, recebidaEm: br("2027-04-07T23:30:00"), ultimaAutomaticaEm: ja })).toBe(false);
    expect(deveResponderAutomatico({ ...base, recebidaEm: br("2027-04-08T06:00:00"), ultimaAutomaticaEm: ja })).toBe(false); // madrugada = mesma noite
    expect(deveResponderAutomatico({ ...base, recebidaEm: br("2027-04-08T19:00:00"), ultimaAutomaticaEm: ja })).toBe(true); // outra noite
  });
  it("sexta 18h até segunda 8h é UM período (o fim de semana inteiro)", () => {
    const sexta = br("2027-04-09T18:30:00");
    expect(deveResponderAutomatico({ ...base, recebidaEm: br("2027-04-10T11:00:00"), ultimaAutomaticaEm: sexta })).toBe(false);
    expect(deveResponderAutomatico({ ...base, recebidaEm: br("2027-04-12T07:59:00"), ultimaAutomaticaEm: sexta })).toBe(false);
    expect(deveResponderAutomatico({ ...base, recebidaEm: br("2027-04-12T18:00:00"), ultimaAutomaticaEm: sexta })).toBe(true);
  });
  it("não sai se alguém da equipe já respondeu fora do expediente no mesmo período (a resposta de dia não conta)", () => {
    const recebida = br("2027-04-07T21:00:00");
    expect(deveResponderAutomatico({ ...base, recebidaEm: recebida, ultimaRespostaEm: br("2027-04-07T20:30:00") })).toBe(false);
    expect(deveResponderAutomatico({ ...base, recebidaEm: recebida, ultimaRespostaEm: br("2027-04-07T17:00:00") })).toBe(true);
  });
  it("na jornada da empresa (sábado de manhã é expediente)", () => {
    expect(deveResponderAutomatico({ ...base, jornada: JORNADA_9H, recebidaEm: br("2027-04-10T10:00:00") })).toBe(false);
    expect(deveResponderAutomatico({ ...base, jornada: JORNADA_9H, recebidaEm: br("2027-04-10T13:00:00") })).toBe(true);
  });
});

describe("modelos de mensagem", () => {
  it("variáveis {{1}}, {{2}}… em sequência, como a Meta exige", () => {
    expect(variaveisDoCorpo("Olá {{1}}, sua OS {{2}} ({{1}})")).toEqual([1, 2]);
    expect(variaveisDoCorpo("Sem variável")).toEqual([]);
    expect(variaveisEmSequencia("{{1}} e {{3}}")).toBe(false);
    expect(variaveisEmSequencia("{{2}}")).toBe(false);
    expect(variaveisEmSequencia("{{ 1 }} {{2}}")).toBe(true);
  });
  it("o cadastro: nome e idioma como a Meta escreve; corpo até 1024; padrões pt_BR e Utilidade", () => {
    expect(modeloSchema.parse({ nome: "retorno_atendimento", corpo: "Olá {{1}}" })).toEqual({ nome: "retorno_atendimento", idioma: "pt_BR", categoria: "UTILITY", corpo: "Olá {{1}}", ativo: true });
    for (const nome of ["Retorno", "retorno atendimento", "retorno-atendimento", ""]) expect(modeloSchema.safeParse({ nome, corpo: "x" }).success).toBe(false);
    for (const idioma of ["pt-BR", "PT_BR", "portugues"]) expect(modeloSchema.safeParse({ nome: "a", idioma, corpo: "x" }).success).toBe(false);
    expect(modeloSchema.safeParse({ nome: "a", idioma: "en", corpo: "x" }).success).toBe(true);
    expect(modeloSchema.safeParse({ nome: "a", corpo: "x".repeat(1025) }).success).toBe(false);
    expect(modeloSchema.safeParse({ nome: "a", corpo: "Oi {{2}}" }).error!.issues[0].message).toMatch(/em sequência/);
    expect(modeloSchema.safeParse({ nome: "a", corpo: "x", categoria: "OUTRA" }).success).toBe(false);
  });
  it("os valores: um por variável, sem quebra de linha (vira espaço), nenhum vazio", () => {
    expect(conferirValores("Olá {{1}}, OS {{2}}", ["Ana", " OS-12\n"])).toEqual({ ok: true, valores: ["Ana", "OS-12"] });
    expect(conferirValores("Olá {{1}}, OS {{2}}", ["Ana"]).ok).toBe(false);
    expect(conferirValores("Olá {{1}}", ["  "]).ok).toBe(false);
    expect(conferirValores("Olá {{1}}", ["a".repeat(201)]).ok).toBe(false);
    expect(conferirValores("Sem variável", ["sobra"])).toEqual({ ok: true, valores: [] });
    expect(conferirValores("Olá {{1}}", ["Ana\tLima"])).toEqual({ ok: true, valores: ["Ana Lima"] });
  });
  it("o texto que sai (e a prévia): {{n}} sem valor fica como está", () => {
    expect(preencher("Olá {{1}}, OS {{2}} — {{1}}", ["Ana", "OS-12"])).toBe("Olá Ana, OS OS-12 — Ana");
    expect(preencher("Olá {{1}}, OS {{2}}", ["Ana"])).toBe("Olá Ana, OS {{2}}");
    expect(envioModeloSchema.safeParse({ modeloId: "m1" }).data).toEqual({ modeloId: "m1", variaveis: [] });
    expect(envioModeloSchema.safeParse({ modeloId: "" }).success).toBe(false);
  });
});

describe("Embedded Signup: a mensagem do fim do fluxo da Meta", () => {
  const fim = { type: "WA_EMBEDDED_SIGNUP", event: "FINISH", data: { phone_number_id: "106540352242922", waba_id: "102290129340398" } };
  it("só vale vinda de facebook.com; texto ou objeto", () => {
    expect(lerSessaoDoSignup("https://www.facebook.com", JSON.stringify(fim))).toEqual({ fim: "ok", phoneNumberId: "106540352242922", wabaId: "102290129340398" });
    expect(lerSessaoDoSignup("https://web.facebook.com", fim)).toEqual({ fim: "ok", phoneNumberId: "106540352242922", wabaId: "102290129340398" });
    for (const o of ["https://facebook.com.mal.test", "http://www.facebook.com", "https://mal.test", "https://notfacebook.com"]) expect(lerSessaoDoSignup(o, fim)).toBeNull();
  });
  it("cancelado; ids tortos ou outra mensagem: ignora", () => {
    expect(lerSessaoDoSignup("https://www.facebook.com", { type: "WA_EMBEDDED_SIGNUP", event: "CANCEL", data: { current_step: "PHONE_NUMBER_SETUP" } })).toEqual({ fim: "cancelou" });
    expect(lerSessaoDoSignup("https://www.facebook.com", { ...fim, data: { phone_number_id: "abc", waba_id: "1" } })).toBeNull();
    expect(lerSessaoDoSignup("https://www.facebook.com", "{quebrado")).toBeNull();
    expect(lerSessaoDoSignup("https://www.facebook.com", { type: "OUTRA" })).toBeNull();
  });
});
