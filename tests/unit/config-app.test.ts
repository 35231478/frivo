/**
 * App do colaborador: o ConfigApp (permissões do app por empresa) — padrões, normalização da linha
 * de Configuracao e o payload de volta para o PUT. Também os utilitários da marca d'água (data/hora,
 * coordenadas) e o caminho sem carimbo. Puro, sem banco.
 */
import { describe, expect, it } from "vitest";
import {
  CONFIG_APP_PADRAO, SELECT_CONFIG_APP, configAppParaPayload, normalizarConfigApp, type ConfigApp,
} from "@/lib/tecnico/config-app";
import { dataHoraMarca } from "@/lib/fuso";
import { formatarCoord } from "@/lib/tecnico/geo";
import { aplicarMarcaDagua } from "@/lib/imagem-cliente";

describe("ConfigApp — padrões (espelham os @default do schema)", () => {
  it("os padrões combinam com o que o produto pediu", () => {
    expect(CONFIG_APP_PADRAO).toEqual({
      exibirDadosCliente: true,
      exibirContatosCliente: false, // app de campo, item 2 (19/12): sempre desligado
      esconderValores: true,
      marcaDagua: true,
      marcaDaguaOs: true,
      marcaDaguaEndereco: false,
      marcaDaguaCoordenadas: false,
      exigirLocalizacao: false,
      fotoSomenteCamera: false,
      fotosGeraisLimite: 60, // T2: fotos gerais (sem equipamento) por OS
      conclusaoObrigatoria: false,
      umDispositivo: true,
      cadastrarEquipamento: true, // cadastro de equipamento em campo: nasce LIGADO
      desvincularEquipamento: true, // T5: desvincular da OS o equipamento vinculado em campo: nasce LIGADO
      anteriorOutrasOs: true, // P-08: o "Atendimento anterior" procura também em outras OS da unidade: nasce LIGADO
      avisarCliente: true, // "A caminho" / "Cheguei": nasce LIGADO
      oQueLevar: true, // "O que levar" (materiais previstos): nasce LIGADO
      rastrearLocalizacao: false, // mapa dos técnicos: dado sensível, nasce DESLIGADO
      raioChegadaM: 150, // chegada pelo GPS (segunda rodada, item 5): pergunta a 150 m (só com o rastreamento ligado)
      alertaAndamentoHoras: 4, // atividade esquecida em andamento: avisa depois de 4 h
      lancarDespesas: true, // despesas de campo pelo app: nasce LIGADO
      perguntarPresentes: true, // A9: "Quem está com você hoje?" na atividade com duas pessoas ou mais: nasce LIGADO
      assumirVisita: false, // 24/12: assumir a visita de um colega da equipe: nasce DESLIGADO
      osSimultaneas: "MESMO_LOCAL", // OS simultâneas (leva campo, item 18): mais de uma só no mesmo local
      corrigirEquipamento: "CONFERENCIA", // A24/A30: o técnico corrige dados do equipamento e o escritório confere
      // Notificações do colaborador definidas pela gestão: o chat, a OS nova/reagendada/cancelada e a esquecida obrigatórias
      pushRegras: { OS_NOVA: "OBRIGATORIO", OS_REAGENDADA: "OBRIGATORIO", OS_CANCELADA: "OBRIGATORIO", ATIVIDADE_ESQUECIDA: "OBRIGATORIO", OS_COMENTARIO: "OBRIGATORIO", ACEITE: "OPCIONAL", DESPESA: "OPCIONAL" },
      // REEMBOLSO: a política das despesas no lançamento — o padrão é o de sempre (sem limites, foto obrigatória, sem exigir OS)
      politicaDespesas: { limites: {}, exigeOs: false, exigeFoto: true },
      // A13: o primeiro acesso guiado nasce LIGADO; os 5 itens da regra obrigatórios, os outros recomendados, sem texto LGPD próprio
      primeiroAcesso: {
        ativo: true,
        itens: {
          dados: "OBRIGATORIO", assinatura: "OBRIGATORIO", localizacao: "OBRIGATORIO", camera: "OBRIGATORIO", lgpd: "OBRIGATORIO",
          pix: "RECOMENDADO", notificacoes: "RECOMENDADO", instalar: "RECOMENDADO", foto: "RECOMENDADO",
        },
        textoLgpd: null,
      },
      // Item 9 (A22+A33): a situação do equipamento nasce obrigatória; a foto do problema opcional (um lembrete só)
      situacaoEquipamento: { situacao: "OBRIGATORIA", fotoProblema: "OPCIONAL" },
      // A31 (item 12): as opções rápidas do Local da unidade externa — o padrão de fábrica
      locaisExterna: ["Telhado", "Fachada", "Sacada", "Casa de máquinas", "Área técnica"],
      // Item 9 da 2ª rodada (métricas do app): o app mede o próprio uso, nasce LIGADO
      medirUso: true,
    });
  });

  it("SELECT_CONFIG_APP cobre exatamente as 26 colunas app* (+ a regra das notificações, a do primeiro acesso e os locais da externa)", () => {
    expect(Object.keys(SELECT_CONFIG_APP).sort()).toEqual([
      "appAlertaAndamentoHoras", "appAnteriorOutrasOs", "appAssumirVisita", "appAvisarCliente", "appCadastrarEquipamento", "appConclusaoObrigatoria", "appCorrigirEquipamento", "appDesvincularEquipamento", "appEsconderValores", "appExibirContatosCliente", "appExibirDadosCliente",
      "appExigirLocalizacao", "appFotoSomenteCamera", "appFotosGeraisLimite", "appLancarDespesas", "appLocaisExterna", "appMarcaDagua", "appMarcaDaguaCoordenadas",
      "appMarcaDaguaEndereco", "appMarcaDaguaOs", "appMedirUso", "appOQueLevar", "appOsSimultaneas", "appPerguntarPresentes", "appPrimeiroAcesso", "appPushRegras", "appRaioChegadaM", "appRastrearLocalizacao", "appSituacaoEquipamento", "appUmDispositivo",
    ]);
    expect(Object.values(SELECT_CONFIG_APP).every((v) => v === true)).toBe(true);
  });
});

describe("normalizarConfigApp", () => {
  it("empresa sem linha (null): todos os padrões", () => {
    expect(normalizarConfigApp(null)).toEqual(CONFIG_APP_PADRAO);
    expect(normalizarConfigApp(undefined)).toEqual(CONFIG_APP_PADRAO);
  });

  it("linha da empresa: cada coluna app* vira o campo amigável; faltante cai no padrão", () => {
    const n = normalizarConfigApp({
      appExibirDadosCliente: false, appEsconderValores: false, appFotoSomenteCamera: true,
      appExigirLocalizacao: true, appUmDispositivo: false, appMarcaDaguaCoordenadas: true,
    });
    expect(n.exibirDadosCliente).toBe(false);
    expect(n.esconderValores).toBe(false);
    expect(n.fotoSomenteCamera).toBe(true);
    expect(n.exigirLocalizacao).toBe(true);
    expect(n.umDispositivo).toBe(false);
    expect(n.marcaDaguaCoordenadas).toBe(true);
    // não informados: padrão
    expect(n.exibirContatosCliente).toBe(false);
    // app de campo, item 2: o que estiver gravado não vale (sempre desligado)
    expect(normalizarConfigApp({ appExibirContatosCliente: true }).exibirContatosCliente).toBe(false);
    expect(n.marcaDagua).toBe(true);
    expect(n.conclusaoObrigatoria).toBe(false);
  });
});

describe("configAppParaPayload (ida e volta)", () => {
  it("round-trip: payload normalizado volta ao mesmo ConfigApp", () => {
    const c: ConfigApp = { ...CONFIG_APP_PADRAO, esconderValores: false, fotoSomenteCamera: true, marcaDaguaEndereco: true, anteriorOutrasOs: false };
    const payload = configAppParaPayload(c);
    expect(payload.appAnteriorOutrasOs).toBe(false); // P-08: a empresa que desliga continua desligada na volta
    expect(payload.appEsconderValores).toBe(false);
    expect(payload.appFotoSomenteCamera).toBe(true);
    expect(payload.appMarcaDaguaEndereco).toBe(true);
    expect(normalizarConfigApp(payload)).toEqual(c);
  });
});

describe("marca d'água — utilitários", () => {
  it("dataHoraMarca: DD/MM/AAAA HH:mm em Brasília", () => {
    // 2026-11-10T17:32:00Z = 14:32 em São Paulo (UTC-3)
    expect(dataHoraMarca(new Date("2026-11-10T17:32:00.000Z"))).toBe("10/11/2026 14:32");
  });

  it("formatarCoord: lat, lng com 6 casas", () => {
    expect(formatarCoord({ lat: -23.5505199, lng: -46.6333094, precisao: 12 })).toBe("-23.550520, -46.633309");
  });

  it("aplicarMarcaDagua sem linhas devolve a mesma foto (sem canvas)", async () => {
    const d = "data:image/jpeg;base64,/9j/abc";
    expect(await aplicarMarcaDagua(d, [])).toBe(d);
    expect(await aplicarMarcaDagua(d, ["", "   "])).toBe(d);
  });
});
