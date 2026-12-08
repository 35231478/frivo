/**
 * ATENDIMENTO WHATSAPP (Fase 1, PR 4) — as regras puras da conversa para a OS:
 *  - o que cada um pode fazer (abrir OS, vincular, anexar, criar orçamento, desvincular, ver);
 *  - a mídia que pode virar anexo da OS (foto/documento baixados, tipo aceito, até 5 MB);
 *  - o nome do anexo; a descrição sugerida (o que o cliente escreveu neste atendimento);
 *  - as origens de Solicitação (portal/QR e WhatsApp) e o filtro de origem da lista de OS.
 */
import { describe, expect, it } from "vitest";
import { DESCRICAO_MIN, FOLGA_ABERTURA_MS, acoesDeOs, dataDaOsNaConversa, descricaoSugerida, faltaNoFormulario, midiaParaOs, nomeDoAnexo, textoEvento, type PermissoesOs } from "@/lib/whatsapp/os";
import { ehOrigemSolicitacao, ehSolicitacaoPendente, SOLICITACAO_PENDENTE, URL_SOLICITACOES, whereOrigemOs } from "@/lib/solicitacoes";
import { LABELS_ORIGEM_OS } from "@/lib/utils";

const TUDO: PermissoesOs = { verOs: true, criarOs: true, editarOs: true, verOrcamentos: true, criarOrcamentos: true };
const NADA: PermissoesOs = { verOs: false, criarOs: false, editarOs: false, verOrcamentos: false, criarOrcamentos: false };
const COM = { temCliente: true, moduloOrcamentos: true };

describe("O que cada um pode fazer com OS e orçamentos na conversa", () => {
  it("quem atende e tem tudo: tudo", () => {
    expect(acoesDeOs({ atender: true }, TUDO, COM)).toEqual({
      abrir: true, vincular: true, anexar: true, criarOrcamento: true, desvincularOs: true, desvincularOrcamento: true, verOs: true, verOrcamentos: true,
    });
  });

  it("sem cliente vinculado: não abre, não vincula, não cria orçamento (a OS não tem dono)", () => {
    const a = acoesDeOs({ atender: true }, TUDO, { ...COM, temCliente: false });
    expect(a).toMatchObject({ abrir: false, vincular: false, criarOrcamento: false, anexar: true, verOs: true });
  });

  it("quem só acompanha (não atende): vê o que está ligado, não muda nada", () => {
    const a = acoesDeOs({ atender: false }, TUDO, COM);
    expect(a).toEqual({ abrir: false, vincular: false, anexar: false, criarOrcamento: false, desvincularOs: false, desvincularOrcamento: false, verOs: true, verOrcamentos: true });
  });

  it("atende, mas sem nada das OS e dos orçamentos: nada", () => {
    expect(Object.values(acoesDeOs({ atender: true }, NADA, COM)).every((v) => v === false)).toBe(true);
  });

  it("cada permissão conta separada", () => {
    expect(acoesDeOs({ atender: true }, { ...TUDO, criarOs: false }, COM)).toMatchObject({ abrir: false, vincular: true });
    expect(acoesDeOs({ atender: true }, { ...TUDO, editarOs: false }, COM)).toMatchObject({ anexar: false, vincular: true });
    expect(acoesDeOs({ atender: true }, { ...TUDO, verOs: false }, COM)).toMatchObject({ vincular: false, anexar: false, desvincularOs: false, verOs: false, abrir: true });
    expect(acoesDeOs({ atender: true }, { ...TUDO, criarOrcamentos: false }, COM)).toMatchObject({ criarOrcamento: false, verOrcamentos: true });
  });

  it("módulo Orçamentos desligado: não cria nem mostra orçamentos", () => {
    expect(acoesDeOs({ atender: true }, TUDO, { ...COM, moduloOrcamentos: false })).toMatchObject({ criarOrcamento: false, verOrcamentos: false, abrir: true });
  });
});

describe("A mídia que vira anexo da OS", () => {
  const m = (o: Partial<Parameters<typeof midiaParaOs>[0]> = {}) => ({ tipo: "imagem", midiaSituacao: "OK", midiaMime: "image/jpeg", midiaTamanho: 200_000, ...o });
  it("foto e PDF baixados: sim", () => {
    expect(midiaParaOs(m())).toBe(true);
    expect(midiaParaOs(m({ tipo: "documento", midiaMime: "application/pdf" }))).toBe(true);
  });
  it("áudio, vídeo, figurinha: não (a OS não aceita)", () => {
    expect(midiaParaOs(m({ tipo: "audio", midiaMime: "audio/ogg" }))).toBe(false);
    expect(midiaParaOs(m({ tipo: "video", midiaMime: "video/mp4" }))).toBe(false);
    expect(midiaParaOs(m({ tipo: "figurinha", midiaMime: "image/webp" }))).toBe(false);
  });
  it("ainda não baixada, com falha ou grande demais: não", () => {
    expect(midiaParaOs(m({ midiaSituacao: "PENDENTE" }))).toBe(false);
    expect(midiaParaOs(m({ midiaSituacao: "FALHOU" }))).toBe(false);
    expect(midiaParaOs(m({ midiaTamanho: 6 * 1024 * 1024 }))).toBe(false);
  });
  it("tipo de documento que a OS não aceita: não", () => {
    expect(midiaParaOs(m({ tipo: "documento", midiaMime: "application/x-msdownload" }))).toBe(false);
  });
  it("o mime com parâmetros conta pelo tipo", () => {
    expect(midiaParaOs(m({ midiaMime: "image/jpeg; charset=binary" }))).toBe(true);
  });
});

describe("O nome do anexo e a descrição sugerida", () => {
  const quando = new Date("2027-04-08T12:05:00Z");
  it("o documento fica com o nome dele; a foto ganha um nome com a data", () => {
    expect(nomeDoAnexo({ midiaNome: " laudo.pdf ", midiaMime: "application/pdf", enviadaEm: quando }, "pdf")).toBe("laudo.pdf");
    expect(nomeDoAnexo({ midiaNome: null, midiaMime: "image/jpeg", enviadaEm: quando }, "jpg")).toBe("whatsapp-foto-2027-04-08-1205.jpg");
  });

  it("a descrição: só o que o CLIENTE escreveu neste atendimento, em ordem", () => {
    const desde = new Date("2027-04-08T10:00:00Z");
    const msgs = [
      { direcao: "ENTRADA", texto: "De ontem, não entra", enviadaEm: new Date("2027-04-07T10:00:00Z") },
      { direcao: "ENTRADA", texto: "O ar da sala parou", enviadaEm: new Date("2027-04-08T10:02:00Z") },
      { direcao: "SAIDA", texto: "Bom dia, vamos ver", enviadaEm: new Date("2027-04-08T10:03:00Z") },
      { direcao: "INTERNA", texto: "Ana assumiu", enviadaEm: new Date("2027-04-08T10:03:30Z") },
      { direcao: "ENTRADA", texto: null, enviadaEm: new Date("2027-04-08T10:04:00Z") },
      { direcao: "ENTRADA", texto: "  Pinga água também  ", enviadaEm: new Date("2027-04-08T10:05:00Z") },
    ].map((m) => ({ ...m, criadoEm: m.enviadaEm }));
    expect(descricaoSugerida(msgs, desde)).toBe("O ar da sala parou\nPinga água também");
  });

  it("QA-55: conta pela hora em que a mensagem chegou ao sistema, não pela hora do celular", () => {
    const desde = new Date("2027-04-08T10:00:00.500Z");
    const msgs = [
      // A que abriu: escrita às 07:58 num celular sem sinal, chegou às 10:00:00.200 (gravada antes da abertura)
      { direcao: "ENTRADA", texto: "O ar parou", enviadaEm: new Date("2027-04-08T07:58:00Z"), criadoEm: new Date("2027-04-08T10:00:00.200Z") },
      // Do atendimento anterior: chegou ontem
      { direcao: "ENTRADA", texto: "Obrigado", enviadaEm: new Date("2027-04-07T18:00:00Z"), criadoEm: new Date("2027-04-07T18:00:01Z") },
      { direcao: "ENTRADA", texto: "É na recepção", enviadaEm: new Date("2027-04-08T10:01:00Z"), criadoEm: new Date("2027-04-08T10:01:01Z") },
    ];
    expect(descricaoSugerida(msgs, desde)).toBe("O ar parou\nÉ na recepção");
    // A folga é curta: o que chegou mais de um minuto antes da abertura é do atendimento anterior
    expect(descricaoSugerida([{ ...msgs[0], criadoEm: new Date(desde.getTime() - FOLGA_ABERTURA_MS - 1) }], desde)).toBe("");
  });

  it("QA-55: o que falta para confirmar, ao lado do botão", () => {
    expect(faltaNoFormulario("abrir", { descricao: " Ar ", osId: "", midias: 0 })).toBe("Falta descrever o pedido (pelo menos 5 caracteres).");
    expect(faltaNoFormulario("abrir", { descricao: "Ar parou", osId: "", midias: 0 })).toBeNull();
    expect(faltaNoFormulario("reclamacao", { descricao: "", osId: "", midias: 0 })).toBe("Falta contar a reclamação (pelo menos 5 caracteres).");
    expect(faltaNoFormulario("vincular", { descricao: "", osId: "", midias: 0 })).toBe("Falta escolher a OS.");
    expect(faltaNoFormulario("vincular", { descricao: "", osId: "os1", midias: 0 })).toBeNull();
    expect(faltaNoFormulario("anexar", { descricao: "", osId: "", midias: 0 })).toBe("Falta escolher pelo menos um arquivo da conversa.");
    expect(faltaNoFormulario("anexar", { descricao: "", osId: "", midias: 2 })).toBeNull();
    expect(DESCRICAO_MIN).toBe(5);
  });

  it("texto longo demais: fica o mais recente", () => {
    const desde = new Date(0);
    const msgs = [
      { direcao: "ENTRADA", texto: "a".repeat(30), enviadaEm: new Date(1000), criadoEm: new Date(1000) },
      { direcao: "ENTRADA", texto: "b".repeat(30), enviadaEm: new Date(2000), criadoEm: new Date(2000) },
    ];
    expect(descricaoSugerida(msgs, desde, 40)).toBe("b".repeat(30));
    expect(descricaoSugerida([], desde)).toBe("");
  });

  it("QA-54: a OS na conversa mostra a data prevista (dia de Brasília), não a de criação", () => {
    expect(dataDaOsNaConversa("2027-11-15T15:00:00.000Z")).toBe("Prevista 15/11/2027");
    // 01:00 UTC ainda é o dia anterior em Brasília
    expect(dataDaOsNaConversa("2027-11-16T01:00:00.000Z")).toBe("Prevista 15/11/2027");
    expect(dataDaOsNaConversa(null)).toBe("Sem data prevista");
  });

  it("as linhas na conversa", () => {
    expect(textoEvento.abriu("Ana", "CH-0007", 2)).toBe("Ana abriu a solicitação CH-0007 com 2 arquivos da conversa");
    expect(textoEvento.vinculou("Ana", "OS-12", 0)).toBe("Ana vinculou a conversa à OS OS-12");
    expect(textoEvento.anexou("Ana", "OS-12", 1)).toBe("Ana anexou 1 arquivo da conversa à OS OS-12");
    expect(textoEvento.criouOrcamento("Ana", "ORC-0003")).toBe("Ana criou o orçamento ORC-0003");
  });
});

describe("As Solicitações dos clientes: portal, QR Code e WhatsApp", () => {
  it("as origens de Solicitação", () => {
    expect(ehOrigemSolicitacao("PORTAL_CLIENTE")).toBe(true);
    expect(ehOrigemSolicitacao("WHATSAPP")).toBe(true);
    expect(ehOrigemSolicitacao("MANUAL")).toBe(false);
    expect(ehOrigemSolicitacao("RECORRENTE")).toBe(false);
    expect(ehSolicitacaoPendente({ origem: "WHATSAPP", status: "AGUARDANDO_ATENDIMENTO" })).toBe(true);
    expect(ehSolicitacaoPendente({ origem: "WHATSAPP", status: "AGENDADA" })).toBe(false);
    expect(ehSolicitacaoPendente({ origem: "MANUAL", status: "AGUARDANDO_ATENDIMENTO" })).toBe(false);
  });

  it("o filtro do banco cobre as duas origens", () => {
    expect(SOLICITACAO_PENDENTE).toEqual({ origem: { in: ["PORTAL_CLIENTE", "WHATSAPP"] }, status: "AGUARDANDO_ATENDIMENTO" });
  });

  it("o filtro de origem da lista: uma, várias (separadas por vírgula), inválida não traz nada", () => {
    expect(whereOrigemOs("WHATSAPP")).toBe("WHATSAPP");
    expect(whereOrigemOs("PORTAL_CLIENTE,WHATSAPP")).toEqual({ in: ["PORTAL_CLIENTE", "WHATSAPP"] });
    expect(whereOrigemOs("NADA")).toBe("__nenhuma__");
  });

  it("o atalho da tela completa e o rótulo da origem", () => {
    expect(URL_SOLICITACOES).toContain("origem=PORTAL_CLIENTE,WHATSAPP");
    expect(LABELS_ORIGEM_OS.WHATSAPP).toBe("WhatsApp");
  });
});
