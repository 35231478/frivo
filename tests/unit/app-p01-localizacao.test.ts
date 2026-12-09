/**
 * P-01 (varredura do app): "Localização do técnico", uma escolha só (Não usar / Só na chegada / Acompanhar no mapa),
 * montada das chaves que já existem (rastrear, exigir, raio de chegada e o módulo Mapa), sem SQL.
 *
 * O que se prova aqui:
 *  - a escolha de cada combinação de chaves;
 *  - a combinação da demo (rastrear ligado, exigir desligado, raio 150, Mapa ligado) faz tudo igual a antes;
 *  - todas as 16 combinações dão o mesmo comportamento de antes, a não ser nos casos que a proposta muda de propósito:
 *    o "exigir" sem uso deixa de travar; o "Chegou?" passa a valer sem o mapa ("Só na chegada"); o primeiro acesso só
 *    pede a localização quando ela é usada, e obrigatória só no "Acompanhar";
 *  - o que a tela de Configurações deve gravar para cada escolha (pedido R5) volta como a mesma escolha.
 */
import { describe, expect, it } from "vitest";
import { CONFIG_APP_PADRAO, normalizarConfigApp } from "@/lib/tecnico/config-app";
import {
  MODOS_LOCALIZACAO, MODO_LOCALIZACAO_PADRAO, ROTULO_MODO_LOCALIZACAO, TITULO_MODO_LOCALIZACAO, chavesDoModo, configDaLocalizacao, exigeLocalizacao,
  exigeNoAparelho, modoLocalizacao, modoNoAparelho, raioDaChegada, raioNoAparelho, rastreiaLocalizacao, usaLocalizacao, type ChavesLocalizacao,
  type ModoLocalizacao,
} from "@/lib/tecnico/localizacao-modo";
import {
  REGRAS_PRIMEIRO_ACESSO_PADRAO, linhasLgpd, listaPrimeiroAcesso, modoItemLocalizacao, textoLgpd, type ModoItem, type RegrasPrimeiroAcesso,
} from "@/lib/tecnico/primeiro-acesso";

/** O comportamento de ANTES (o master até a P-01), escrito como o código fazia */
const antes = (c: ChavesLocalizacao, mapa: boolean) => {
  // a página desligava o rastrear sem o Mapa; o resto ia como estava
  const rastrearNoApp = c.rastrearLocalizacao && mapa;
  return {
    rastreio: rastrearNoApp,
    trava: c.exigirLocalizacao,
    raioPergunta: rastrearNoApp && c.raioChegadaM > 0 ? c.raioChegadaM : 0,
    posicaoDoLocal: rastrearNoApp,
    itemLocalizacao: REGRAS_PRIMEIRO_ACESSO_PADRAO.itens.localizacao as ModoItem,
    lgpd: { rastrear: rastrearNoApp, exigir: c.exigirLocalizacao },
  };
};

/** O comportamento de AGORA, pelo mesmo caminho do app: a página ajusta, o aparelho decide */
const agora = (c: ChavesLocalizacao, mapa: boolean) => {
  const noApp = configDaLocalizacao({ ...CONFIG_APP_PADRAO, ...c }, mapa);
  const modo = modoNoAparelho(noApp);
  return {
    rastreio: noApp.rastrearLocalizacao && modo === "ACOMPANHAR",
    trava: exigeNoAparelho(noApp),
    raioPergunta: raioNoAparelho(noApp),
    posicaoDoLocal: modo === "ACOMPANHAR",
    itemLocalizacao: modoItemLocalizacao(REGRAS_PRIMEIRO_ACESSO_PADRAO.itens.localizacao, modo),
    lgpd: { rastrear: modo === "ACOMPANHAR", exigir: exigeNoAparelho(noApp) },
  };
};

const COMBINACOES: { c: ChavesLocalizacao; mapa: boolean }[] = [];
for (const rastrearLocalizacao of [false, true])
  for (const exigirLocalizacao of [false, true])
    for (const raioChegadaM of [0, 150])
      for (const mapa of [false, true]) COMBINACOES.push({ c: { rastrearLocalizacao, exigirLocalizacao, raioChegadaM }, mapa });

const nome = ({ c, mapa }: { c: ChavesLocalizacao; mapa: boolean }) =>
  `rastrear ${c.rastrearLocalizacao ? "on" : "off"}, exigir ${c.exigirLocalizacao ? "on" : "off"}, raio ${c.raioChegadaM}, Mapa ${mapa ? "on" : "off"}`;

describe("P-01 — a escolha montada das chaves de hoje", () => {
  it("rastrear + Mapa = Acompanhar; senão raio > 0 = Só na chegada; senão Não usar", () => {
    expect(modoLocalizacao({ rastrearLocalizacao: true, raioChegadaM: 150 }, true)).toBe("ACOMPANHAR");
    expect(modoLocalizacao({ rastrearLocalizacao: true, raioChegadaM: 0 }, true)).toBe("ACOMPANHAR");
    expect(modoLocalizacao({ rastrearLocalizacao: true, raioChegadaM: 150 }, false)).toBe("SO_CHEGADA");
    expect(modoLocalizacao({ rastrearLocalizacao: false, raioChegadaM: 150 }, true)).toBe("SO_CHEGADA");
    expect(modoLocalizacao({ rastrearLocalizacao: true, raioChegadaM: 0 }, false)).toBe("NAO_USAR");
    expect(modoLocalizacao({ rastrearLocalizacao: false, raioChegadaM: 0 }, true)).toBe("NAO_USAR");
  });

  it("os rótulos e o padrão de fábrica: empresa nova (linha sem nada) cai em Só na chegada, raio 150", () => {
    expect(TITULO_MODO_LOCALIZACAO).toBe("Localização do técnico");
    expect(MODOS_LOCALIZACAO.map((m) => ROTULO_MODO_LOCALIZACAO[m])).toEqual(["Não usar", "Só na chegada", "Acompanhar no mapa"]);
    expect(MODO_LOCALIZACAO_PADRAO).toBe("SO_CHEGADA");
    expect(modoLocalizacao(normalizarConfigApp(null), true)).toBe(MODO_LOCALIZACAO_PADRAO);
    expect(raioDaChegada(normalizarConfigApp(null), true)).toBe(150);
    expect(usaLocalizacao("NAO_USAR")).toBe(false);
    expect(usaLocalizacao("SO_CHEGADA")).toBe(true);
    expect(usaLocalizacao("ACOMPANHAR")).toBe(true);
  });

  it("exigir só vale no Acompanhar; o rastreio só no Acompanhar; a pergunta em Só na chegada e Acompanhar", () => {
    const exigir = { rastrearLocalizacao: false, exigirLocalizacao: true, raioChegadaM: 0 };
    expect(exigeLocalizacao(exigir, true)).toBe(false);
    expect(exigeLocalizacao({ ...exigir, raioChegadaM: 150 }, true)).toBe(false);
    expect(exigeLocalizacao({ ...exigir, rastrearLocalizacao: true }, false)).toBe(false); // sem o Mapa
    expect(exigeLocalizacao({ ...exigir, rastrearLocalizacao: true }, true)).toBe(true);
    expect(rastreiaLocalizacao({ rastrearLocalizacao: true, raioChegadaM: 0 }, true)).toBe(true);
    expect(rastreiaLocalizacao({ rastrearLocalizacao: true, raioChegadaM: 150 }, false)).toBe(false);
    expect(raioDaChegada({ rastrearLocalizacao: false, raioChegadaM: 300 }, false)).toBe(300);
    expect(raioDaChegada({ rastrearLocalizacao: true, raioChegadaM: 0 }, true)).toBe(0);
  });

  it("a página entrega ao aparelho as chaves do jeito da escolha, sem tocar no resto da configuração", () => {
    const cfg = { ...CONFIG_APP_PADRAO, rastrearLocalizacao: true, exigirLocalizacao: true, raioChegadaM: 200, avisarCliente: false };
    expect(configDaLocalizacao(cfg, true)).toEqual(cfg);
    expect(configDaLocalizacao(cfg, false)).toEqual({ ...cfg, rastrearLocalizacao: false, exigirLocalizacao: false });
    // a configuração guardada não muda (religando o Mapa, volta como estava)
    expect(cfg.rastrearLocalizacao).toBe(true);
  });
});

describe("P-01 — o mesmo comportamento de antes", () => {
  it("a combinação da demo (rastrear on, exigir off, raio 150, Mapa on): tudo igual", () => {
    const demo = { rastrearLocalizacao: true, exigirLocalizacao: false, raioChegadaM: 150 };
    expect(modoLocalizacao(demo, true)).toBe("ACOMPANHAR");
    expect(agora(demo, true)).toEqual(antes(demo, true));
  });

  it("as 16 combinações: só mudam os casos que a proposta corrige", () => {
    const tabela: string[] = [];
    for (const k of COMBINACOES) {
      const a = antes(k.c, k.mapa), d = agora(k.c, k.mapa);
      const modo = modoLocalizacao(k.c, k.mapa);
      // o rastreio para o mapa e a posição do local: sempre iguais
      expect(d.rastreio, nome(k)).toBe(a.rastreio);
      expect(d.posicaoDoLocal, nome(k)).toBe(a.posicaoDoLocal);
      expect(d.lgpd.rastrear, nome(k)).toBe(a.lgpd.rastrear);
      // a trava: igual, menos o "exigir" sem uso (Não usar e Só na chegada), que deixa de travar
      if (a.trava && modo !== "ACOMPANHAR") expect(d.trava, nome(k)).toBe(false);
      else expect(d.trava, nome(k)).toBe(a.trava);
      expect(d.lgpd.exigir, nome(k)).toBe(d.trava);
      // a pergunta "Chegou?": igual no Acompanhar e no Não usar; no Só na chegada passa a perguntar
      if (modo === "SO_CHEGADA") expect([a.raioPergunta, d.raioPergunta], nome(k)).toEqual([0, k.c.raioChegadaM]);
      else expect(d.raioPergunta, nome(k)).toBe(a.raioPergunta);
      // o primeiro acesso: obrigatório só no Acompanhar (como antes), recomendado no Só na chegada, fora no Não usar
      expect(d.itemLocalizacao, nome(k)).toBe(({ ACOMPANHAR: a.itemLocalizacao, SO_CHEGADA: "RECOMENDADO", NAO_USAR: "DESLIGADO" } as const)[modo]);
      if (JSON.stringify(a) !== JSON.stringify(d)) tabela.push(`${nome(k)} → ${modo}`);
    }
    // as mudanças são exatamente as das combinações fora do Acompanhar
    expect(tabela).toEqual(COMBINACOES.filter((k) => modoLocalizacao(k.c, k.mapa) !== "ACOMPANHAR").map((k) => `${nome(k)} → ${modoLocalizacao(k.c, k.mapa)}`));
    expect(tabela).toHaveLength(12);
  });

  it("os casos travados de antes (exigir sem uso) não travam mais", () => {
    const travadas = COMBINACOES.filter((k) => antes(k.c, k.mapa).trava && !antes(k.c, k.mapa).rastreio);
    expect(travadas.map(nome)).toEqual([
      "rastrear off, exigir on, raio 0, Mapa off", "rastrear off, exigir on, raio 0, Mapa on",
      "rastrear off, exigir on, raio 150, Mapa off", "rastrear off, exigir on, raio 150, Mapa on",
      "rastrear on, exigir on, raio 0, Mapa off", "rastrear on, exigir on, raio 150, Mapa off",
    ]);
    for (const k of travadas) expect(agora(k.c, k.mapa).trava, nome(k)).toBe(false);
  });

  it("o texto da LGPD só muda onde o 'exigir' deixou de valer (a linha 'GPS ligado exigido' sai)", () => {
    const base = { empresa: "Clima Exemplo", marcaDaguaCoordenadas: false, lancarDespesas: true, pix: false, textoEmpresa: null };
    for (const k of COMBINACOES) {
      const a = antes(k.c, k.mapa).lgpd, d = agora(k.c, k.mapa).lgpd;
      const tA = textoLgpd({ ...base, rastrearLocalizacao: a.rastrear, exigirLocalizacao: a.exigir });
      const tD = textoLgpd({ ...base, rastrearLocalizacao: d.rastrear, exigirLocalizacao: d.exigir });
      if (a.exigir && !d.exigir) expect(tD, nome(k)).not.toContain("GPS ligado exigido");
      else expect(tD, nome(k)).toBe(tA);
    }
    expect(linhasLgpd({ ...base, rastrearLocalizacao: true, exigirLocalizacao: true }).find((l) => l.rotulo === "Localização")!.valor).toContain("GPS ligado exigido para usar o app");
  });
});

describe("P-01 — o item Localização do primeiro acesso", () => {
  const regras = (localizacao: ModoItem): RegrasPrimeiroAcesso => ({ ...REGRAS_PRIMEIRO_ACESSO_PADRAO, itens: { ...REGRAS_PRIMEIRO_ACESSO_PADRAO.itens, localizacao } });
  const doItem = (r: RegrasPrimeiroAcesso, m?: ModoLocalizacao) => listaPrimeiroAcesso(r, {}, { pix: false, ...(m && { localizacao: m }) }).find((i) => i.item === "localizacao")?.modo ?? null;

  it("Não usar: fora; Só na chegada: recomendado; Acompanhar: o que a empresa escolheu", () => {
    expect(doItem(REGRAS_PRIMEIRO_ACESSO_PADRAO, "NAO_USAR")).toBeNull();
    expect(doItem(REGRAS_PRIMEIRO_ACESSO_PADRAO, "SO_CHEGADA")).toBe("RECOMENDADO");
    expect(doItem(REGRAS_PRIMEIRO_ACESSO_PADRAO, "ACOMPANHAR")).toBe("OBRIGATORIO");
    expect(doItem(regras("RECOMENDADO"), "ACOMPANHAR")).toBe("RECOMENDADO");
    expect(doItem(regras("RECOMENDADO"), "SO_CHEGADA")).toBe("RECOMENDADO");
    expect(doItem(regras("DESLIGADO"), "SO_CHEGADA")).toBeNull();
    expect(doItem(regras("DESLIGADO"), "ACOMPANHAR")).toBeNull();
    // sem a escolha (quem chama sem ela): o modo do item, como antes
    expect(doItem(REGRAS_PRIMEIRO_ACESSO_PADRAO)).toBe("OBRIGATORIO");
  });

  it("Só na chegada: a localização vai para os recomendados (com 'Agora não'), depois dos obrigatórios", () => {
    const l = listaPrimeiroAcesso(REGRAS_PRIMEIRO_ACESSO_PADRAO, {}, { pix: false, localizacao: "SO_CHEGADA" });
    expect(l.map((i) => `${i.item}:${i.modo}`)).toEqual([
      "dados:OBRIGATORIO", "senha:OBRIGATORIO", "assinatura:OBRIGATORIO", "camera:OBRIGATORIO", "lgpd:OBRIGATORIO",
      "localizacao:RECOMENDADO", "notificacoes:RECOMENDADO", "instalar:RECOMENDADO", "foto:RECOMENDADO",
    ]);
  });
});

describe("P-01 — o que a tela de Configurações grava (pedido R5)", () => {
  it("cada escolha vira as chaves de hoje e volta como a mesma escolha (Acompanhar com o Mapa)", () => {
    expect(chavesDoModo("NAO_USAR", 150)).toEqual({ rastrearLocalizacao: false, exigirLocalizacao: false, raioChegadaM: 0 });
    expect(chavesDoModo("SO_CHEGADA", 200)).toEqual({ rastrearLocalizacao: false, exigirLocalizacao: false, raioChegadaM: 200 });
    expect(chavesDoModo("ACOMPANHAR", 200)).toEqual({ rastrearLocalizacao: true, exigirLocalizacao: true, raioChegadaM: 200 });
    // sem raio (vinha do Não usar): o padrão de 150 m; raio fora da faixa: dentro dela
    expect(chavesDoModo("SO_CHEGADA", 0).raioChegadaM).toBe(150);
    expect(chavesDoModo("SO_CHEGADA").raioChegadaM).toBe(150);
    expect(chavesDoModo("ACOMPANHAR", 5000).raioChegadaM).toBe(1000);
    for (const m of MODOS_LOCALIZACAO) expect(modoLocalizacao(chavesDoModo(m, 150), true)).toBe(m);
    // Acompanhar gravado com o Mapa desligado: vale Só na chegada (e o exigir não trava)
    expect(modoLocalizacao(chavesDoModo("ACOMPANHAR", 150), false)).toBe("SO_CHEGADA");
    expect(exigeLocalizacao(chavesDoModo("ACOMPANHAR", 150), false)).toBe(false);
  });
});
