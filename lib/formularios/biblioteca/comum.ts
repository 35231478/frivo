/** Biblioteca: os blocos que se repetem entre os equipamentos */
import { OBR, foto, fotos, longo, medir, medirFaixa, ok, simNao, texto, uma, varias, type P } from "./tipos";

const FABRICANTE = "Compare com o valor do fabricante do equipamento.";
const PLACA = "Compare com o valor da placa.";

export const chegada: P[] = [
  simNao("Equipamento funcionando ao chegar", { k: "chegada", ...OBR }),
  texto("Falha encontrada ao chegar", { se: ["chegada", "Não"], ...OBR }),
];

export const vazamento: P[] = [
  simNao("Vazamento de fluido refrigerante", { k: "vazamento", ...OBR }),
  texto("Local do vazamento", { se: ["vazamento", "Sim"], ...OBR }),
  foto("Foto do local do vazamento", { se: ["vazamento", "Sim"], ...OBR }),
];

export const fimPreventiva: P[] = [
  simNao("Irregularidade encontrada", { k: "irregular", ...OBR }),
  longo("Descrição da irregularidade", { se: ["irregular", "Sim"], ...OBR }),
  fotos("Fotos da irregularidade", { se: ["irregular", "Sim"], ...OBR }),
  simNao("Manutenção corretiva necessária", { se: ["irregular", "Sim"], ...OBR }),
  ok("Equipamento funcionando ao sair", OBR),
  longo("Observações"),
];

export const tempsAr: P[] = [
  medir("Temperatura do ar de retorno", "°C"),
  medir("Temperatura do ar de insuflamento", "°C"),
];

const tensoes = (se?: P["se"]): P[] => ["R-S", "S-T", "R-T"].map((f) => medir(`Tensão entre as fases ${f}`, "V", { d: PLACA, se }));
const correntes = (alvo: string, se?: P["se"]): P[] => ["R", "S", "T"].map((f) => medir(`Corrente ${alvo} na fase ${f}`, "A", { d: PLACA, se }));
/** Equipamento sempre trifásico */
export const trifasico = (alvo: string): P[] => [...tensoes(), ...correntes(alvo)];
/** Tensão e corrente, conforme a alimentação */
export const eletrica = (alvo: string): P[] => [
  uma("Alimentação elétrica", ["Monofásica ou bifásica", "Trifásica"], { k: "alimentacao", ...OBR }),
  medir("Tensão de alimentação", "V", { d: PLACA, se: ["alimentacao", "Monofásica ou bifásica"] }),
  medir(`Corrente ${alvo}`, "A", { d: PLACA, se: ["alimentacao", "Monofásica ou bifásica"] }),
  ...tensoes(["alimentacao", "Trifásica"]),
  ...correntes(alvo, ["alimentacao", "Trifásica"]),
];

export const pressoes: P[] = [medir("Pressão de sucção", "psi", { d: FABRICANTE }), medir("Pressão de descarga", "psi", { d: FABRICANTE })];
export const superESub: P[] = [
  medir("Superaquecimento", "°C", { d: FABRICANTE }),
  medir("Sub-resfriamento", "°C", { d: FABRICANTE }),
];
export const isolamentoCompressor = medir("Resistência de isolamento do compressor", "MΩ", { d: "Meça com o equipamento desligado e bloqueado." });

/* ───────── Higienização ───────── */

export const inicioHigienizacao: P[] = [
  fotos("Fotos antes da limpeza", OBR),
  ok("Equipamento desligado e parte elétrica protegida", OBR),
];
export const fimHigienizacao: P[] = [
  texto("Produto utilizado", OBR),
  texto("Registro do produto no órgão de saúde", { d: "Número impresso no rótulo." }),
  simNao("Dano encontrado durante a limpeza", { k: "dano", ...OBR }),
  longo("Descrição do dano", { se: ["dano", "Sim"], ...OBR }),
  fotos("Fotos do dano", { se: ["dano", "Sim"], ...OBR }),
  fotos("Fotos depois da limpeza", OBR),
  ok("Equipamento funcionando após a limpeza", OBR),
  longo("Observações"),
];

/* ───────── Corretiva ───────── */

const VAZAMENTO = "Vazamento de fluido refrigerante";
/** Corretiva: `causas` são as do equipamento; `medicoes` as do final do reparo */
export const corretiva = (causas: readonly string[], fluidos: readonly string[], medicoes: readonly P[]): P[] => [
  longo("Defeito relatado", OBR),
  simNao("Defeito confirmado no local", { k: "confirmado", ...OBR }),
  longo("Verificações feitas", { se: ["confirmado", "Não"], ...OBR }),
  simNao("Código de falha no equipamento", { k: "codigo" }),
  texto("Código exibido", { se: ["codigo", "Sim"], ...OBR }),
  fotos("Fotos do defeito", OBR),
  uma("Causa principal", [VAZAMENTO, ...causas, "Outra"], { k: "causa", ...OBR }),
  texto("Local do vazamento", { se: ["causa", VAZAMENTO], ...OBR }),
  ok("Vazamento reparado e estanqueidade testada com nitrogênio", { se: ["causa", VAZAMENTO], ...OBR }),
  texto("Outra causa", { se: ["causa", "Outra"], ...OBR }),
  longo("Serviço realizado", OBR),
  simNao("Peça substituída", { k: "peca", ...OBR }),
  longo("Peças substituídas", { se: ["peca", "Sim"], ...OBR }),
  fotos("Fotos das peças retiradas", { se: ["peca", "Sim"] }),
  simNao("Carga de fluido refrigerante alterada", { k: "carga", ...OBR }),
  uma("Fluido refrigerante", fluidos, { se: ["carga", "Sim"], ...OBR }),
  medir("Quantidade de fluido adicionada", "kg", { se: ["carga", "Sim"], ...OBR }),
  medir("Quantidade de fluido recolhida", "kg", { se: ["carga", "Sim"] }),
  ...medicoes,
  simNao("Defeito resolvido", { k: "resolvido", ...OBR }),
  fotos("Fotos após o reparo", { se: ["resolvido", "Sim"], ...OBR }),
  uma("Motivo da pendência", ["Aguarda peça", "Aguarda aprovação do cliente", "Aguarda outra equipe", "Aguarda acesso ao local", "Outro"], { se: ["resolvido", "Não"], ...OBR }),
  longo("O que falta para concluir", { se: ["resolvido", "Não"], ...OBR }),
  longo("Observações"),
];

/* ───────── Instalação com start-up ───────── */

const TESTE = "Não ultrapasse a pressão máxima de teste informada pelo fabricante.";
export const estanqueidade: P[] = [
  ok("Teste de estanqueidade com nitrogênio aprovado", OBR),
  medir("Pressão do teste de estanqueidade", "psi", { d: TESTE }),
];
/** Split, piso-teto e cassete: os limites do manual do MMA (12.2, páginas 133 a 135) */
export const vacuoComFaixa: P[] = [
  medirFaixa("Vácuo com a bomba ligada", "µmHg", null, 500, "MMA_SPLIT", { d: "Atingir cerca de 500 µmHg, com o vacuômetro no ponto mais distante da bomba.", ...OBR }),
  medirFaixa("Vácuo após 5 minutos com a bomba desligada", "µmHg", null, 1500, "MMA_SPLIT", { d: "Acima de 1.500 µmHg, há vazamento ou umidade no sistema.", ...OBR }),
];
/** Os demais: o limite é o do fabricante */
export const vacuo: P[] = [
  medir("Vácuo com a bomba ligada", "µmHg", { d: FABRICANTE, ...OBR }),
  medir("Vácuo com a bomba desligada", "µmHg", { d: FABRICANTE, ...OBR }),
  medir("Tempo de espera com a bomba desligada", "min"),
];
/** Teste de pressão e vácuo: só as perguntas do teste que a instalação do equipamento já tem, mais as fotos dos instrumentos */
export const testeDaInstalacao = (instalacao: readonly P[]): P[] => [
  ...instalacao.filter((p) => !p.se && /estanqueidade|hidrostático|vácuo|vazamento|bomba desligada/i.test(p.l)),
  fotos("Fotos do manômetro e do vacuômetro"),
  longo("Observações"),
];
export const cargaAdicional = (fluidos: readonly string[]): P[] => [
  uma("Fluido refrigerante", fluidos, OBR),
  simNao("Carga adicional de fluido refrigerante", { k: "carga", ...OBR }),
  medir("Quantidade de fluido adicionada", "kg", { d: "Conforme o comprimento da tubulação e o manual do fabricante.", se: ["carga", "Sim"], ...OBR }),
];
export const eletricaInstalacao: P[] = [
  ok("Circuito e disjuntor exclusivos", OBR),
  medir("Seção do cabo de alimentação", "mm²"),
  ok("Aterramento ligado", OBR),
  foto("Foto das ligações elétricas", OBR),
];
export const entrega: P[] = [
  simNao("Pendência na instalação", { k: "pendencia", ...OBR }),
  longo("Descrição da pendência", { se: ["pendencia", "Sim"], ...OBR }),
  fotos("Fotos da pendência", { se: ["pendencia", "Sim"] }),
  ok("Cliente orientado sobre uso, conservação e garantia"),
  longo("Observações"),
  { t: "ASSINATURA", l: "Assinatura do cliente no recebimento" },
];

/* ───────── Vistoria técnica ───────── */

export const identificacao = (unidadeCapacidade: string, fluidos: readonly string[]): P[] => [
  foto("Foto da placa de identificação", OBR),
  texto("Marca e modelo", OBR),
  texto("Número de série"),
  medir("Capacidade", unidadeCapacidade),
  uma("Fluido refrigerante", [...fluidos, "Não identificado"]),
  texto("Ano de fabricação"),
];
/** Vistoria: identificação, `itens` do equipamento, estado e recomendação */
export const vistoria = (unidadeCapacidade: string, fluidos: readonly string[], itens: readonly P[], medicoes: readonly P[]): P[] => [
  ...identificacao(unidadeCapacidade, fluidos),
  fotos("Fotos gerais do equipamento e do local", OBR),
  uma("Acesso ao equipamento", ["Livre", "Escada", "Andaime ou plataforma", "Acesso restrito"], { k: "acesso", ...OBR }),
  texto("Restrição de acesso", { se: ["acesso", "Acesso restrito"], ...OBR }),
  ...itens,
  simNao("Equipamento em funcionamento", { k: "ligado", ...OBR }),
  texto("Motivo da parada", { se: ["ligado", "Não"] }),
  ...medicoes.map((m) => ({ ...m, se: m.se ?? (["ligado", "Sim"] as const) })),
  simNao("Risco à segurança", { k: "risco", ...OBR }),
  longo("Descrição do risco", { se: ["risco", "Sim"], ...OBR }),
  fotos("Fotos do risco", { se: ["risco", "Sim"], ...OBR }),
  uma("Estado de conservação", ["Bom", "Regular", "Ruim"], OBR),
  varias("Recomendação", ["Manter em preventiva", "Higienizar", "Fazer corretiva", "Substituir"], { k: "recomendacao", ...OBR }),
  longo("Serviço corretivo recomendado", { se: ["recomendacao", "Fazer corretiva"], ...OBR }),
  longo("Motivo da substituição", { se: ["recomendacao", "Substituir"], ...OBR }),
  longo("Observações"),
];
