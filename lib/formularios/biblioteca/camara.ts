/** Biblioteca: câmara fria (rotina: Ministério da Saúde, manual de manutenção da rede de frio, câmara frigorífica) */
import {
  chegada, cargaAdicional, corretiva, eletrica, eletricaInstalacao, entrega, estanqueidade, fimHigienizacao, fimPreventiva, inicioHigienizacao,
  isolamentoCompressor, pressoes, superESub, vacuo, vazamento, vistoria,
} from "./comum";
import { OBR, em, foto, fotos, medir, ok, simNao, texto, uma, type Etapa, type P } from "./tipos";
import type { DefinicaoEquipamento } from "./definicao";

const FLUIDOS = ["R-22", "R-134a", "R-404A", "R-507A", "R-290", "Outro"] as const;
const PRODUTO = "O limite depende do produto armazenado. Confirme com o cliente.";
const temperaturas: P[] = [
  medir("Temperatura ajustada no controlador", "°C", { d: PRODUTO, ...OBR }),
  medir("Temperatura interna da câmara", "°C", { d: PRODUTO, ...OBR }),
];
const gelo: P[] = [
  simNao("Excesso de gelo no evaporador", { k: "gelo", ...OBR }),
  foto("Foto do gelo no evaporador", { se: ["gelo", "Sim"], ...OBR }),
];
const porta = ok("Porta, gaxetas e fechos com vedação correta", OBR);
const seguranca = ok("Abertura interna e alarme de porta funcionando", { d: "Teste com a porta fechada e outra pessoa do lado de fora.", ...OBR });

const rotina: Etapa[] = [
  em("M", ...chegada, ...temperaturas, porta, seguranca, ...gelo, ok("Degelo automático funcionando", OBR), ok("Bandeja e dreno do degelo desobstruídos", OBR), ok("Unidades condensadora e evaporadora limpas", OBR),
    ok("Funcionamento sem ruído ou vibração anormal", OBR), ok("Visor de líquido sem bolhas e sem umidade"), ok("Filtro secador sem restrição"), ok("Nível de óleo do compressor correto"),
    ok("Resistência do cárter funcionando"), ok("Bulbo da válvula de expansão bem fixado"), ok("Isolamento térmico das linhas íntegro"), ...vazamento,
    ok("Botoeiras, sinalização e fusíveis em bom estado"), ok("Terminais e conexões elétricas firmes", OBR), ok("Painéis da câmara sem danos ou ferrugem")),
  em("T", ok("Serpentina do condensador limpa", OBR), ok("Hélices dos ventiladores limpas"), ok("Mancais dos motores lubrificados", { d: "Rolamentos não blindados." }), ok("Termostatos conferidos e ajustados", OBR), ok("Pressostatos conferidos e ajustados", OBR),
    ok("Relés térmicos conferidos e ajustados")),
  em("S", ok("Válvulas de expansão e solenoide operando", OBR)),
  em("A", ok("Serpentina do evaporador lavada", OBR), fotos("Fotos do evaporador após a limpeza", OBR), ok("Óleo do compressor em bom estado", { d: "Substituir se necessário." })),
  em("M", medir("Temperatura do ar externo", "°C"), ...pressoes, medir("Pressão do óleo", "psi", { d: "Quando o compressor tiver tomada de pressão de óleo." }), ...eletrica("do compressor")),
  em("S", ...superESub, isolamentoCompressor),
  em("M", ...fimPreventiva),
];

export const CAMARA_FRIA: DefinicaoEquipamento = {
  id: "camara-fria", nome: "Câmara fria", versao: 1, rotina, fontesRotina: ["MS_REDE_FRIO"],
  higienizacao: [
    ok("Produtos retirados ou protegidos pelo cliente", OBR), ...inicioHigienizacao,
    ok("Degelo concluído antes da limpeza", OBR), ok("Serpentina do evaporador lavada", OBR), ok("Hélices e grades dos ventiladores limpas"), ok("Bandeja higienizada", OBR), ok("Dreno desobstruído e testado com água", OBR),
    ok("Serpentina do condensador lavada", OBR), ok("Gaxetas da porta limpas"),
    medir("Temperatura interna após a retomada", "°C", { d: PRODUTO, ...OBR }), ...fimHigienizacao,
  ],
  fontesHigienizacao: ["MS_REDE_FRIO"],
  corretiva: corretiva(["Alimentação elétrica", "Contatora, relé ou comando", "Controlador ou sensor de temperatura", "Degelo", "Ventilador do evaporador", "Ventilador do condensador", "Compressor", "Válvula de expansão ou solenoide", "Porta ou gaxeta", "Falta de limpeza"],
    FLUIDOS, [...temperaturas, ...pressoes, ...superESub, ...eletrica("do compressor")]),
  fontesCorretiva: [],
  instalacao: [
    foto("Foto da placa da unidade condensadora", OBR), foto("Foto da placa do evaporador", OBR),
    uma("Uso da câmara", ["Resfriados", "Congelados", "Outro"], { k: "uso", ...OBR }), texto("Outro uso", { se: ["uso", "Outro"], ...OBR }), texto("Produto armazenado"),
    ok("Painéis montados, vedados e sem frestas", OBR), porta, seguranca,
    ok("Unidade condensadora firme, nivelada e ventilada", OBR), ok("Evaporador fixado e com espaço para o fluxo de ar", OBR), ok("Dreno com caimento, sifão e teste com água", OBR),
    ok("Resistência do dreno instalada", { se: ["uso", "Congelados"], ...OBR }), ok("Válvula de alívio de pressão instalada", { se: ["uso", "Congelados"], ...OBR }),
    ok("Linhas de fluido isoladas e fixas", OBR), ...eletricaInstalacao, ...estanqueidade, ...vacuo, ...cargaAdicional(FLUIDOS),
    ok("Controlador e degelo programados", OBR), ok("Pressostatos regulados", OBR),
    ...eletrica("do compressor"), ...pressoes, ...superESub, ...temperaturas, medir("Tempo até atingir a temperatura ajustada", "h"),
    fotos("Fotos da câmara e da unidade condensadora", OBR), foto("Foto do controlador em funcionamento", OBR), ...entrega,
  ],
  fontesInstalacao: ["MMA_SPLIT"],
  vistoria: vistoria("kcal/h", FLUIDOS, [
    uma("Uso da câmara", ["Resfriados", "Congelados", "Outro"], OBR), texto("Dimensões internas", { d: "Comprimento x largura x altura, em metros." }),
    porta, seguranca, ok("Painéis e piso em bom estado"), ...gelo, ok("Dreno em bom estado"), ok("Unidade condensadora limpa e ventilada"), ok("Isolamento térmico das linhas íntegro"), ok("Quadro elétrico e aterramento adequados"),
  ], [...temperaturas, ...pressoes, ...eletrica("do compressor")]),
  fontesVistoria: [],
};
