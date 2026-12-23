/** Biblioteca: split hi-wall, piso-teto e cassete (rotina: INSS 2026 e PMOC do INSS) */
import {
  chegada, corretiva, cargaAdicional, eletrica, eletricaInstalacao, entrega, estanqueidade, fimHigienizacao, fimPreventiva, inicioHigienizacao,
  isolamentoCompressor, pressoes, superESub, tempsAr, vacuoComFaixa, vazamento, vistoria,
} from "./comum";
import { OBR, em, emAte, foto, fotos, medir, ok, simNao, texto, uma, type Etapa, type P } from "./tipos";
import type { DefinicaoEquipamento } from "./definicao";

export const FLUIDOS_SPLIT = ["R-22", "R-32", "R-407C", "R-410A", "Outro"] as const;

type Tipo = "split" | "piso-teto" | "cassete";
const CASSETE_BOMBA = [ok("Bomba de dreno funcionando", OBR)];
const BOMBA_SE_HOUVER = [simNao("Equipamento com bomba de dreno", { k: "bomba" }), ok("Bomba de dreno funcionando", { se: ["bomba", "Sim"], ...OBR })];
const bomba = (t: Tipo): P[] => (t === "cassete" ? CASSETE_BOMBA : BOMBA_SE_HOUVER);
const gabinete: Record<Tipo, string> = {
  split: "Gabinete da evaporadora limpo e bem encaixado",
  "piso-teto": "Gabinete, grelha e aletas limpos e bem encaixados",
  cassete: "Painel, grelha e aletas limpos e alinhados ao forro",
};
const ventilador: Record<Tipo, string> = {
  split: "Turbina da evaporadora limpa", "piso-teto": "Turbinas da evaporadora limpas", cassete: "Turbina da evaporadora limpa",
};

const rotina = (t: Tipo): Etapa[] => [
  em("M", ...chegada, ok("Controle remoto e comandos funcionando"), ok("Filtros de ar limpos e sem danos", { d: "Limpar a cada visita. Substituir o filtro danificado.", ...OBR })),
  emAte("M", "M", ok("Serpentina da evaporadora sem sujeira aparente")),
  em("T", ok("Serpentina da evaporadora lavada e sem biofilme", { d: "Usar produto biodegradável registrado.", ...OBR }), ok("Aletas da evaporadora sem danos ou corrosão")),
  em("M", ok("Bandeja e dreno desobstruídos", { d: "Testar o escoamento com água.", ...OBR }), ...bomba(t)),
  em("T", ok("Bandeja lavada e sem corrosão")),
  em("M", ok(ventilador[t]), ok(gabinete[t]), ok("Funcionamento sem ruído ou vibração anormal", OBR), ok("Condensadora com fluxo de ar livre")),
  emAte("M", "T", ok("Serpentina da condensadora sem sujeira aparente")),
  em("S", ok("Serpentina da condensadora lavada e sem incrustação", OBR), ok("Hélice da condensadora limpa e bem fixada")),
  em("M", ...vazamento, ok("Disjuntor, tomada e cabos em bom estado", OBR)),
  em("T", ok("Contatos elétricos apertados e sem sinal de aquecimento", OBR), ok("Aterramento ligado", OBR), ok("Isolamento térmico das tubulações íntegro"), ok("Calços e amortecedores em bom estado")),
  em("S", ok("Tubulações fixas e sem corrosão")),
  em("A",
    fotos("Fotos da evaporadora antes da limpeza completa", OBR),
    ok("Evaporadora desmontada e lavada", { d: "Bandeja, turbina, voluta e serpentina.", ...OBR }),
    fotos("Fotos da evaporadora depois da limpeza completa", OBR),
    ok("Capacitores, contator e placa em bom estado"),
    ok("Rolamentos e motores dos ventiladores em bom estado"),
    ok("Suportes das unidades firmes e sem oxidação", OBR),
    uma("Ciclo do equipamento", ["Só frio", "Quente e frio"], { k: "ciclo" }),
    ok("Modo aquecimento funcionando", { se: ["ciclo", "Quente e frio"], ...OBR }),
    isolamentoCompressor),
  em("M", ...tempsAr, ...eletrica("do equipamento")),
  em("T", ...pressoes),
  em("S", ...superESub),
  em("M", ...fimPreventiva),
];

const higienizacao = (t: Tipo): P[] => [
  ...inicioHigienizacao,
  ok("Filtros de ar lavados", OBR),
  ok("Serpentina da evaporadora higienizada", OBR),
  ok(t === "piso-teto" ? "Turbinas e voluta limpas" : "Turbina e voluta limpas", OBR),
  ok("Bandeja de condensado higienizada", OBR),
  ok("Dreno desobstruído e testado com água", OBR),
  ...bomba(t),
  ok(gabinete[t]),
  simNao("Limpeza da condensadora incluída", { k: "condensadora", ...OBR }),
  ok("Serpentina da condensadora lavada", { se: ["condensadora", "Sim"], ...OBR }),
  fotos("Fotos da condensadora após a limpeza", { se: ["condensadora", "Sim"], ...OBR }),
  ...tempsAr,
  ...fimHigienizacao,
];

const CAUSAS = ["Alimentação elétrica", "Placa eletrônica", "Capacitor ou contator", "Sensor de temperatura", "Motor do ventilador", "Compressor", "Dreno obstruído", "Falta de limpeza", "Falha de instalação"];

const instalacao = (t: Tipo): P[] => [
  foto("Foto da placa da evaporadora", OBR),
  foto("Foto da placa da condensadora", OBR),
  texto("Local de instalação", OBR),
  ok("Suporte da condensadora firme e nivelado", OBR),
  ...(t === "cassete" ? [ok("Evaporadora fixada em tirantes e nivelada", OBR), ok("Acesso para manutenção no forro")] : [ok("Evaporadora firme e nivelada", OBR)]),
  ok("Afastamentos do manual respeitados", OBR),
  medir("Comprimento da tubulação", "m", { d: "Compare com o limite do manual do equipamento.", ...OBR }),
  medir("Desnível entre as unidades", "m", { d: "Compare com o limite do manual do equipamento." }),
  texto("Diâmetros das tubulações de líquido e sucção"),
  ok("Tubulações isoladas separadamente", OBR),
  ok("Dreno com caimento e testado com água", OBR),
  ...bomba(t),
  ...eletricaInstalacao,
  ...estanqueidade,
  ...vacuoComFaixa,
  ...cargaAdicional(FLUIDOS_SPLIT),
  ...eletrica("do equipamento"),
  ...pressoes,
  ...superESub,
  ...tempsAr,
  ok("Modos, velocidades e controle remoto testados", OBR),
  ok("Funcionamento sem ruído ou vibração anormal", OBR),
  foto("Foto da evaporadora instalada", OBR),
  foto("Foto da condensadora instalada", OBR),
  ...entrega,
];

const itensVistoria = (t: Tipo): P[] => [
  ok("Filtros e serpentina da evaporadora limpos"),
  ok("Bandeja e dreno em bom estado"),
  ...(t === "cassete" ? CASSETE_BOMBA.map((p) => ({ ...p, obr: false })) : []),
  ok("Condensadora limpa e com fluxo de ar livre"),
  ok("Suportes firmes e sem oxidação"),
  ok("Isolamento térmico das tubulações íntegro"),
  ok("Circuito exclusivo, disjuntor e aterramento adequados"),
  simNao("Vazamento ou mancha de óleo nas conexões", { k: "oleo" }),
  fotos("Fotos do vazamento ou da mancha de óleo", { se: ["oleo", "Sim"], ...OBR }),
];

const splitDe = (id: Tipo, nome: string): DefinicaoEquipamento => ({
  id, nome, versao: 1, rotina: rotina(id), fontesRotina: ["INSS_2026", "INSS_PMOC"],
  higienizacao: higienizacao(id), fontesHigienizacao: ["INSS_2026"],
  corretiva: corretiva([...CAUSAS.slice(0, 7), ...(id === "cassete" ? ["Bomba de dreno"] : []), ...CAUSAS.slice(7)], FLUIDOS_SPLIT, [...eletrica("do equipamento"), ...pressoes, ...superESub, ...tempsAr]),
  fontesCorretiva: [],
  instalacao: instalacao(id), fontesInstalacao: ["MMA_SPLIT"],
  vistoria: vistoria("BTU/h", FLUIDOS_SPLIT, itensVistoria(id), [...tempsAr, ...eletrica("do equipamento")]), fontesVistoria: [],
});

export const SPLIT = splitDe("split", "Split hi-wall");
export const PISO_TETO = splitDe("piso-teto", "Piso-teto");
export const CASSETE = splitDe("cassete", "Cassete");
