/**
 * A13 — primeiro acesso guiado: as regras puras (lib/tecnico/primeiro-acesso) e a configuração por empresa
 * (lib/tecnico/config-app). Sem banco e sem tela.
 */
import { describe, expect, it } from "vitest";
import {
  ITENS_CONFIGURAVEIS, ITENS_PRIMEIRO_ACESSO, PORQUE_PASSO, REGRAS_PRIMEIRO_ACESSO_PADRAO, ROTULO_ITEM, TITULO_PASSO,
  contadorDoGuia, guiaAbre, linhasLgpd, listaPrimeiroAcesso, lerRegrasPrimeiroAcesso, mensagemAoEscritorio, passosDoGuia, registroPrimeiroAcessoSchema,
  regrasNoPadrao, regrasPrimeiroAcessoSchema, resumoDoPerfil, situacaoDaPermissao, situacaoDasNotificacoes, textoLgpd, versaoLgpd,
  type EntradaLgpd, type ItemNaLista, type ItemPrimeiroAcesso, type RegrasPrimeiroAcesso, type SituacaoItem,
} from "@/lib/tecnico/primeiro-acesso";
import { CONFIG_APP_PADRAO, configAppParaPayload, normalizarConfigApp } from "@/lib/tecnico/config-app";

const tudo = (s: SituacaoItem) => Object.fromEntries(ITENS_PRIMEIRO_ACESSO.map((i) => [i, s])) as Record<ItemPrimeiroAcesso, SituacaoItem>;
const regras = (itens: Partial<RegrasPrimeiroAcesso["itens"]> = {}, extra: Partial<RegrasPrimeiroAcesso> = {}): RegrasPrimeiroAcesso =>
  ({ ...REGRAS_PRIMEIRO_ACESSO_PADRAO, ...extra, itens: { ...REGRAS_PRIMEIRO_ACESSO_PADRAO.itens, ...itens } });

describe("padrão de fábrica", () => {
  it("guia ligado; obrigatórios: dados, assinatura, localização, câmera, LGPD; recomendados: Pix, notificações, instalar, foto", () => {
    expect(REGRAS_PRIMEIRO_ACESSO_PADRAO.ativo).toBe(true);
    expect(REGRAS_PRIMEIRO_ACESSO_PADRAO.textoLgpd).toBeNull();
    const obrig = ITENS_CONFIGURAVEIS.filter((i) => REGRAS_PRIMEIRO_ACESSO_PADRAO.itens[i] === "OBRIGATORIO");
    const recom = ITENS_CONFIGURAVEIS.filter((i) => REGRAS_PRIMEIRO_ACESSO_PADRAO.itens[i] === "RECOMENDADO");
    expect(obrig).toEqual(["dados", "assinatura", "localizacao", "camera", "lgpd"]);
    expect(recom).toEqual(["pix", "notificacoes", "instalar", "foto"]);
  });
  it("a senha não é configurável (regra do sistema); todo item tem rótulo, título e o porquê (na ajuda)", () => {
    expect(ITENS_CONFIGURAVEIS).not.toContain("senha");
    for (const i of ITENS_PRIMEIRO_ACESSO) {
      expect(ROTULO_ITEM[i]).toBeTruthy();
      expect(TITULO_PASSO[i]).toBeTruthy();
      expect(PORQUE_PASSO[i].length).toBeGreaterThan(20);
    }
  });
});

describe("lerRegrasPrimeiroAcesso (o que vem do banco, sem confiar)", () => {
  it("nulo, lixo ou array: o padrão de fábrica", () => {
    for (const v of [null, undefined, 1, "x", [], true]) expect(lerRegrasPrimeiroAcesso(v)).toEqual(REGRAS_PRIMEIRO_ACESSO_PADRAO);
  });
  it("só itens conhecidos e só os 3 modos; o resto vale o padrão; o texto da LGPD aparado e limitado", () => {
    const r = lerRegrasPrimeiroAcesso({ ativo: false, itens: { camera: "DESLIGADO", foto: "OBRIGATORIO", senha: "DESLIGADO", pix: "TALVEZ", outro: "OBRIGATORIO" }, textoLgpd: `  ${"a".repeat(3000)}  ` });
    expect(r.ativo).toBe(false);
    expect(r.itens.camera).toBe("DESLIGADO");
    expect(r.itens.foto).toBe("OBRIGATORIO");
    expect(r.itens.pix).toBe("RECOMENDADO");
    expect(Object.keys(r.itens).sort()).toEqual([...ITENS_CONFIGURAVEIS].sort());
    expect(r.textoLgpd).toHaveLength(2000);
    expect(lerRegrasPrimeiroAcesso({ textoLgpd: "   " }).textoLgpd).toBeNull();
  });
  it("não muda o padrão de fábrica (cópia)", () => {
    const r = lerRegrasPrimeiroAcesso(null);
    r.itens.dados = "DESLIGADO";
    expect(REGRAS_PRIMEIRO_ACESSO_PADRAO.itens.dados).toBe("OBRIGATORIO");
  });
  it("regrasNoPadrao", () => {
    expect(regrasNoPadrao(lerRegrasPrimeiroAcesso(null))).toBe(true);
    expect(regrasNoPadrao(regras({ foto: "DESLIGADO" }))).toBe(false);
    expect(regrasNoPadrao(regras({}, { ativo: false }))).toBe(false);
    expect(regrasNoPadrao(regras({}, { textoLgpd: "Aviso" }))).toBe(false);
  });
});

describe("regrasPrimeiroAcessoSchema (PUT /api/configuracoes)", () => {
  it("aceita o guia completo ou parcial; recusa item desconhecido, a senha, modo inválido e campo a mais", () => {
    expect(regrasPrimeiroAcessoSchema.safeParse({ ativo: true, itens: {} }).success).toBe(true);
    expect(regrasPrimeiroAcessoSchema.safeParse({ ativo: false, itens: { camera: "DESLIGADO" }, textoLgpd: null }).success).toBe(true);
    expect(regrasPrimeiroAcessoSchema.safeParse({ ativo: true, itens: { senha: "DESLIGADO" } }).success).toBe(false);
    expect(regrasPrimeiroAcessoSchema.safeParse({ ativo: true, itens: { foto: "TALVEZ" } }).success).toBe(false);
    expect(regrasPrimeiroAcessoSchema.safeParse({ ativo: true, itens: {}, extra: 1 }).success).toBe(false);
    expect(regrasPrimeiroAcessoSchema.safeParse({ itens: {} }).success).toBe(false);
    expect(regrasPrimeiroAcessoSchema.safeParse({ ativo: true, itens: {}, textoLgpd: "a".repeat(2001) }).success).toBe(false);
  });
});

describe("ConfigApp: o primeiro acesso por empresa", () => {
  it("sem linha ou coluna nula: padrão de fábrica; com regras: normalizadas", () => {
    expect(CONFIG_APP_PADRAO.primeiroAcesso).toEqual(REGRAS_PRIMEIRO_ACESSO_PADRAO);
    expect(normalizarConfigApp(null).primeiroAcesso).toEqual(REGRAS_PRIMEIRO_ACESSO_PADRAO);
    expect(normalizarConfigApp({ appPrimeiroAcesso: null }).primeiroAcesso).toEqual(REGRAS_PRIMEIRO_ACESSO_PADRAO);
    expect(normalizarConfigApp({ appPrimeiroAcesso: { ativo: false, itens: { foto: "DESLIGADO" } } }).primeiroAcesso).toEqual(regras({ foto: "DESLIGADO" }, { ativo: false }));
  });
  it("payload: igual ao padrão grava nulo (a empresa acompanha o padrão); diferente grava as regras inteiras", () => {
    expect(configAppParaPayload(CONFIG_APP_PADRAO).appPrimeiroAcesso).toBeNull();
    const p = configAppParaPayload({ ...CONFIG_APP_PADRAO, primeiroAcesso: regras({ camera: "RECOMENDADO" }) });
    expect(p.appPrimeiroAcesso).toEqual(regras({ camera: "RECOMENDADO" }));
    // ida e volta
    expect(normalizarConfigApp({ appPrimeiroAcesso: p.appPrimeiroAcesso }).primeiroAcesso).toEqual(regras({ camera: "RECOMENDADO" }));
  });
});

describe("listaPrimeiroAcesso", () => {
  it("obrigatórios primeiro, depois recomendados; a senha sempre obrigatória; Pix só para quem tem comissão ou reembolso", () => {
    const l = listaPrimeiroAcesso(REGRAS_PRIMEIRO_ACESSO_PADRAO, {}, { pix: true });
    expect(l.map((i) => `${i.item}:${i.modo}`)).toEqual([
      "dados:OBRIGATORIO", "senha:OBRIGATORIO", "assinatura:OBRIGATORIO", "localizacao:OBRIGATORIO", "camera:OBRIGATORIO", "lgpd:OBRIGATORIO",
      "pix:RECOMENDADO", "notificacoes:RECOMENDADO", "instalar:RECOMENDADO", "foto:RECOMENDADO",
    ]);
    expect(l.every((i) => i.situacao === "falta")).toBe(true); // sem situação conhecida: falta
    expect(listaPrimeiroAcesso(REGRAS_PRIMEIRO_ACESSO_PADRAO, {}, { pix: false }).map((i) => i.item)).not.toContain("pix");
  });
  it("o item desligado pela empresa some; o recomendado que a empresa fez obrigatório sobe para o grupo de cima", () => {
    const l = listaPrimeiroAcesso(regras({ camera: "DESLIGADO", foto: "OBRIGATORIO", pix: "OBRIGATORIO" }), tudo("falta"), { pix: true });
    expect(l.map((i) => i.item)).toEqual(["dados", "senha", "assinatura", "localizacao", "lgpd", "pix", "foto", "notificacoes", "instalar"]);
  });
});

describe("passosDoGuia: só o que falta", () => {
  const lista = (s: Partial<Record<ItemPrimeiroAcesso, SituacaoItem>>) => listaPrimeiroAcesso(REGRAS_PRIMEIRO_ACESSO_PADRAO, { ...tudo("feito"), ...s }, { pix: true });
  it("tudo feito: nenhum passo", () => {
    expect(passosDoGuia(lista({}))).toEqual([]);
  });
  it("obrigatório que falta ou está bloqueado entra; indisponível não; recomendado só se falta (bloqueado fica no Perfil)", () => {
    const p = passosDoGuia(lista({ dados: "falta", camera: "bloqueado", assinatura: "indisponivel", notificacoes: "bloqueado", foto: "falta" }));
    expect(p.map((i) => i.item)).toEqual(["dados", "camera", "foto"]);
  });
  it("'Agora não' tira só o recomendado; 'Fazer depois' (adiado) tira o obrigatório nesta abertura", () => {
    const l = lista({ dados: "falta", foto: "falta", instalar: "falta" });
    expect(passosDoGuia(l, { dispensados: ["foto", "dados"] }).map((i) => i.item)).toEqual(["dados", "instalar"]);
    expect(passosDoGuia(l, { adiados: ["dados"] }).map((i) => i.item)).toEqual(["instalar", "foto"]);
  });
});

describe("QA-14: contadorDoGuia (o total guardado não muda no meio)", () => {
  it("primeira abertura: o total é o que falta; depois, o guardado; só cresce com passo novo", () => {
    expect(contadorDoGuia(undefined, 7)).toEqual({ n: 1, total: 7 });
    expect(contadorDoGuia(7, 6)).toEqual({ n: 2, total: 7 });
    expect(contadorDoGuia(7, 5)).toEqual({ n: 3, total: 7 });
    expect(contadorDoGuia(7, 1)).toEqual({ n: 7, total: 7 });
    expect(contadorDoGuia(3, 4)).toEqual({ n: 1, total: 4 });
  });
});

describe("guiaAbre: não interrompe", () => {
  const passos: ItemNaLista[] = [{ item: "lgpd", modo: "OBRIGATORIO", situacao: "falta" }];
  const base = { ativo: true, passos, emAndamento: false as boolean | null, noMeuDia: true, travado: false };
  it("abre só ligado, com passo, no Meu dia, fora das travas e sem atividade em andamento", () => {
    expect(guiaAbre(base)).toBe(true);
    expect(guiaAbre({ ...base, ativo: false })).toBe(false);
    expect(guiaAbre({ ...base, passos: [] })).toBe(false);
    expect(guiaAbre({ ...base, noMeuDia: false })).toBe(false);
    expect(guiaAbre({ ...base, travado: true })).toBe(false);
    expect(guiaAbre({ ...base, emAndamento: true })).toBe(false);
    expect(guiaAbre({ ...base, emAndamento: null })).toBe(false); // ainda lendo: espera
  });
});

describe("resumoDoPerfil", () => {
  const i = (item: ItemPrimeiroAcesso, modo: "OBRIGATORIO" | "RECOMENDADO", situacao: SituacaoItem): ItemNaLista => ({ item, modo, situacao });
  it("Completo, Falta 1, Faltam N (os obrigatórios contam primeiro); vermelho só com obrigatório bloqueado; vazio = sem linha", () => {
    expect(resumoDoPerfil([])).toBeNull();
    expect(resumoDoPerfil([i("dados", "OBRIGATORIO", "feito"), i("camera", "OBRIGATORIO", "indisponivel")])).toEqual({ texto: "Completo", alerta: false });
    expect(resumoDoPerfil([i("dados", "OBRIGATORIO", "falta"), i("foto", "RECOMENDADO", "falta")])).toEqual({ texto: "Falta 1", alerta: false });
    expect(resumoDoPerfil([i("dados", "OBRIGATORIO", "falta"), i("camera", "OBRIGATORIO", "bloqueado")])).toEqual({ texto: "Faltam 2", alerta: true });
    expect(resumoDoPerfil([i("dados", "OBRIGATORIO", "feito"), i("notificacoes", "RECOMENDADO", "bloqueado")])).toEqual({ texto: "Falta 1", alerta: false });
    expect(resumoDoPerfil([i("dados", "OBRIGATORIO", "feito"), i("foto", "RECOMENDADO", "falta"), i("instalar", "RECOMENDADO", "falta")])).toEqual({ texto: "Faltam 2", alerta: false });
  });
});

describe("permissões do aparelho", () => {
  it("localização/câmera: concedida = feito; negada = bloqueada; sem suporte = indisponível; 'perguntar' = feito só se já permitiu neste aparelho (iPhone)", () => {
    expect(situacaoDaPermissao("granted", false)).toBe("feito");
    expect(situacaoDaPermissao("denied", true)).toBe("bloqueado");
    expect(situacaoDaPermissao("sem-suporte", false)).toBe("indisponivel");
    expect(situacaoDaPermissao("prompt", false)).toBe("falta");
    expect(situacaoDaPermissao("prompt", true)).toBe("feito");
    expect(situacaoDaPermissao("indisponivel", false)).toBe("falta");
    expect(situacaoDaPermissao("indisponivel", true)).toBe("feito");
  });
  it("notificações (os mesmos estados do cartão dos primeiros dias)", () => {
    expect(situacaoDasNotificacoes("ativo")).toBe("feito");
    expect(situacaoDasNotificacoes("inativo")).toBe("falta");
    expect(situacaoDasNotificacoes("instalar-iphone")).toBe("falta");
    expect(situacaoDasNotificacoes("bloqueado")).toBe("bloqueado");
    expect(situacaoDasNotificacoes("sem-suporte")).toBe("indisponivel");
    expect(situacaoDasNotificacoes("desligado")).toBe("indisponivel");
  });
});

describe("registroPrimeiroAcessoSchema (a op da fila)", () => {
  const ok = (d: unknown) => registroPrimeiroAcessoSchema.safeParse(d).success;
  it("DADOS/PIX: CONFERIDO ou AVISOU (com o texto); LGPD: só CIENTE, com versão e texto", () => {
    expect(ok({ clientId: "c1", item: "DADOS", resultado: "CONFERIDO" })).toBe(true);
    expect(ok({ clientId: "c1", item: "PIX", resultado: "AVISOU", texto: "Chave errada" })).toBe(true);
    expect(ok({ clientId: "c1", item: "DADOS", resultado: "AVISOU" })).toBe(false);
    expect(ok({ clientId: "c1", item: "DADOS", resultado: "AVISOU", texto: " a " })).toBe(false);
    expect(ok({ clientId: "c1", item: "DADOS", resultado: "CIENTE" })).toBe(false);
    expect(ok({ clientId: "c1", item: "LGPD", resultado: "CIENTE", versao: "abc", texto: "Quem usa: X" })).toBe(true);
    expect(ok({ clientId: "c1", item: "LGPD", resultado: "CIENTE" })).toBe(false);
    expect(ok({ clientId: "c1", item: "LGPD", resultado: "CONFERIDO", versao: "abc", texto: "x" })).toBe(false);
    expect(ok({ clientId: "c1", item: "FOTO", resultado: "CONFERIDO" })).toBe(false);
    expect(ok({ clientId: "", item: "DADOS", resultado: "CONFERIDO" })).toBe(false);
    expect(ok({ clientId: "c1", item: "DADOS", resultado: "CONFERIDO", usuarioId: "outro" })).toBe(false); // nunca escolhe de quem é
  });
  it("a mensagem ao escritório diz o que foi conferido e o que o técnico escreveu", () => {
    expect(mensagemAoEscritorio("DADOS", "  Celular mudou  ")).toBe("Conferi meus dados no app e preciso de correção: Celular mudou");
    expect(mensagemAoEscritorio("PIX", "Chave errada")).toBe("Conferi meus dados de pagamento no app e preciso de correção: Chave errada");
  });
});

describe("a ciência da LGPD", () => {
  const e: EntradaLgpd = { empresa: "Refrigeração Exemplo", rastrearLocalizacao: false, exigirLocalizacao: false, marcaDaguaCoordenadas: false, lancarDespesas: false, pix: false, textoEmpresa: null };
  it("linhas montadas pelo que a empresa liga (mapa desligado: nada de mapa; sem despesas nem Pix: sem essas linhas)", () => {
    const l = linhasLgpd(e);
    expect(l.map((x) => x.rotulo)).toEqual(["Quem usa", "Cadastro", "Serviço", "Localização", "Para quê"]);
    expect(l[0].valor).toBe("Refrigeração Exemplo");
    expect(l.find((x) => x.rotulo === "Localização")!.valor).not.toMatch(/mapa/i);
    const tudoLigado = linhasLgpd({ ...e, rastrearLocalizacao: true, marcaDaguaCoordenadas: true, exigirLocalizacao: true, lancarDespesas: true, pix: true, textoEmpresa: "Dúvidas: encarregado de dados" });
    expect(tudoLigado.map((x) => x.rotulo)).toEqual(["Quem usa", "Cadastro", "Serviço", "Localização", "Despesas", "Pagamento", "Para quê", "Aviso da empresa"]);
    expect(tudoLigado.find((x) => x.rotulo === "Localização")!.valor).toMatch(/mapa da equipe.*marca d'água.*GPS ligado/);
  });
  it("o texto é o das linhas; a versão muda quando o texto muda (a ciência é pedida de novo) e é estável", () => {
    expect(textoLgpd(e).split("\n")[0]).toBe("Quem usa: Refrigeração Exemplo");
    const v = versaoLgpd(textoLgpd(e));
    expect(v).toMatch(/^[0-9a-f]{8}$/);
    expect(versaoLgpd(textoLgpd(e))).toBe(v);
    expect(versaoLgpd(textoLgpd({ ...e, rastrearLocalizacao: true }))).not.toBe(v);
    expect(versaoLgpd(textoLgpd({ ...e, textoEmpresa: "Aviso" }))).not.toBe(v);
    expect(versaoLgpd("")).toBe("811c9dc5");
  });
});
