/**
 * ITEM 9 (2ª rodada): o PAINEL INTERNO DE MÉTRICAS DO APP (Equipes › App do colaborador › Métricas do app). Puro: as
 * contas, a partir das linhas que o servidor lê (lib/metricas-app/painel-server.ts). Uma regra só para o total e para
 * cada técnico.
 *
 * A BASE de todas as métricas é a mesma: as atividades CONCLUÍDAS no período (pela data de conclusão). As métricas por OS
 * contam cada OS uma vez, mesmo com mais de uma atividade no período. Por técnico, vale o técnico responsável da
 * atividade.
 *
 *  1. Toques por equipamento: a soma dos toques nas telas de equipamento ÷ os equipamentos com medição.
 *  2. Minutos de celular por OS: a soma do tempo de tela com a OS aberta ÷ as OS com medição.
 *  3. OS com materiais: as OS com algum material lançado no app (e não retirado) ÷ as OS do período.
 *  4. Com acompanhante e aceite: as OS com "Acompanhado por" preenchido E o aceite do cliente confirmado ÷ as OS do
 *     período. As duas partes também saem separadas.
 *  5. Fotos classificadas sem correção: as fotos da câmera rápida que ficaram com o equipamento sugerido pelo QR ÷ as
 *     fotos com sugestão.
 *  6. Do fim do serviço à conclusão: a MEDIANA do tempo entre o último registro do serviço e o toque em Concluir, no
 *     aparelho (a mediana não deixa um esquecimento de horas puxar o número).
 *
 * 1, 2, 5 e 6 dependem do que o app mede (lib/metricas-app/uso.ts); 3 e 4 vêm do que o app já grava. Sem nada na base,
 * a métrica fica sem número ("Sem medição"), nunca zero.
 */
import { duracaoCurta } from "@/lib/tecnico/conclusao-os";

export const PERIODOS_DIAS = [7, 30, 90] as const;
export type PeriodoDias = (typeof PERIODOS_DIAS)[number];
export const PERIODO_PADRAO: PeriodoDias = 30;
export const periodoDias = (v: unknown): PeriodoDias => {
  const n = Number(v);
  return (PERIODOS_DIAS as readonly number[]).includes(n) ? (n as PeriodoDias) : PERIODO_PADRAO;
};

/** Uma atividade concluída no período */
export interface AtividadeBase {
  id: string;
  ordemServicoId: string;
  tecnicoId: string | null;
  acompanhante: boolean;
  materiais: boolean;
}
/** Uma medição do app (só as das atividades da base) */
export interface MedicaoBase {
  atividadeId: string;
  tipo: string;
  equipamentoId: string | null;
  toques: number | null;
  segundos: number | null;
  fotos: number | null;
  fotosCorrigidas: number | null;
  fimServicoEm: Date | null;
  concluidoEm: Date | null;
  registradoEm: Date;
}

/** Um número com a base de que saiu. `valor` null = sem base (sem medição) */
export interface Indicador { valor: number | null; base: number }
export interface MetricasApp {
  toquesPorEquipamento: Indicador;
  minutosPorOs: Indicador;
  osComMateriais: Indicador;
  acompanhanteEAceite: Indicador & { acompanhante: number | null; aceite: number | null };
  fotosSemCorrecao: Indicador;
  fimAteConclusaoMin: Indicador;
}

const razao = (a: number, b: number) => (b > 0 ? a / b : null);

export function mediana(valores: number[]): number | null {
  if (!valores.length) return null;
  const v = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(v.length / 2);
  return v.length % 2 ? v[meio] : (v[meio - 1] + v[meio]) / 2;
}

/** As métricas de um conjunto de atividades (o total ou as de um técnico), com os aceites confirmados por OS */
export function calcularMetricas(atividades: AtividadeBase[], medicoes: MedicaoBase[], osComAceite: ReadonlySet<string>): MetricasApp {
  const daBase = new Map(atividades.map((a) => [a.id, a]));
  const meds = medicoes.filter((m) => daBase.has(m.atividadeId));

  // 1. toques por equipamento
  let toques = 0;
  const equipamentos = new Set<string>();
  // 2. minutos por OS
  let segundos = 0;
  const osComTela = new Set<string>();
  // 5. fotos
  let fotos = 0, corrigidas = 0;
  // 6. a última medição de conclusão de cada atividade (a conclusão desfeita e refeita vale a última)
  const conclusao = new Map<string, MedicaoBase>();
  for (const m of meds) {
    if (m.tipo === "TOQUES" && m.equipamentoId && m.toques) { toques += m.toques; equipamentos.add(`${m.atividadeId}:${m.equipamentoId}`); }
    else if (m.tipo === "TELA" && m.segundos) { segundos += m.segundos; osComTela.add(daBase.get(m.atividadeId)!.ordemServicoId); }
    else if (m.tipo === "FOTOS" && m.fotos) { fotos += m.fotos; corrigidas += Math.min(m.fotosCorrigidas ?? 0, m.fotos); }
    else if (m.tipo === "CONCLUSAO" && m.fimServicoEm && m.concluidoEm) {
      const ja = conclusao.get(m.atividadeId);
      if (!ja || ja.registradoEm < m.registradoEm) conclusao.set(m.atividadeId, m);
    }
  }
  const esperas = [...conclusao.values()].map((m) => Math.max(0, m.concluidoEm!.getTime() - m.fimServicoEm!.getTime()) / 60_000);

  // 3 e 4: por OS (uma vez cada)
  const os = new Map<string, { materiais: boolean; acompanhante: boolean }>();
  for (const a of atividades) {
    const o = os.get(a.ordemServicoId) ?? { materiais: false, acompanhante: false };
    os.set(a.ordemServicoId, { materiais: o.materiais || a.materiais, acompanhante: o.acompanhante || a.acompanhante });
  }
  const totalOs = os.size;
  let comMateriais = 0, comAcompanhante = 0, comAceite = 0, comOsDois = 0;
  for (const [id, o] of os) {
    const aceite = osComAceite.has(id);
    if (o.materiais) comMateriais++;
    if (o.acompanhante) comAcompanhante++;
    if (aceite) comAceite++;
    if (o.acompanhante && aceite) comOsDois++;
  }

  return {
    toquesPorEquipamento: { valor: razao(toques, equipamentos.size), base: equipamentos.size },
    minutosPorOs: { valor: razao(segundos / 60, osComTela.size), base: osComTela.size },
    osComMateriais: { valor: razao(comMateriais, totalOs), base: totalOs },
    acompanhanteEAceite: { valor: razao(comOsDois, totalOs), base: totalOs, acompanhante: razao(comAcompanhante, totalOs), aceite: razao(comAceite, totalOs) },
    fotosSemCorrecao: { valor: razao(fotos - corrigidas, fotos), base: fotos },
    fimAteConclusaoMin: { valor: mediana(esperas), base: esperas.length },
  };
}

/** As métricas de cada técnico responsável (sem técnico fica fora), na ordem do nome */
export function metricasPorTecnico(atividades: AtividadeBase[], medicoes: MedicaoBase[], osComAceite: ReadonlySet<string>, nomes: ReadonlyMap<string, string>) {
  const grupos = new Map<string, AtividadeBase[]>();
  for (const a of atividades) if (a.tecnicoId) grupos.set(a.tecnicoId, [...(grupos.get(a.tecnicoId) ?? []), a]);
  return [...grupos].map(([tecnicoId, ats]) => ({
    tecnicoId, nome: nomes.get(tecnicoId) ?? "Técnico", os: new Set(ats.map((a) => a.ordemServicoId)).size,
    metricas: calcularMetricas(ats, medicoes, osComAceite),
  })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

/* ───────── textos (um jeito só para os cartões, a tabela e a configuração) ───────── */

export const DICA_MEDIR_USO =
  "Ligado: o app mede o próprio uso (toques por equipamento, minutos de tela por OS, fotos corrigidas e o tempo do fim do serviço até a conclusão) e o painel Métricas do app mostra os números. Desligado: o app não mede, nada é enviado e o painel some. O técnico não vê as métricas.";
export const DICA_PAINEL =
  "Como o app está sendo usado em campo. A base são as atividades concluídas no período; cada OS conta uma vez. Por técnico, vale o responsável da atividade.";

/** O nome e a explicação de cada métrica (o mesmo texto no cartão e no cabeçalho da tabela) */
export const METRICAS = {
  toquesPorEquipamento: { rotulo: "Toques por equipamento", curto: "Toques/equip.", dica: "A média de toques na tela de cada equipamento atendido, do abrir ao concluir. Menos é melhor." },
  minutosPorOs: { rotulo: "Minutos de celular por OS", curto: "Celular/OS", dica: "A média do tempo com a OS aberta e o app na frente. Tela apagada ou outro app em cima não contam." },
  osComMateriais: { rotulo: "OS com materiais", curto: "Materiais", dica: "As OS com algum material lançado no app (e não retirado), sobre as OS do período." },
  acompanhanteEAceite: { rotulo: "Com acompanhante e aceite", curto: "Acomp. e aceite", dica: "As OS com \"Acompanhado por\" preenchido e o aceite do cliente confirmado, sobre as OS do período." },
  fotosSemCorrecao: { rotulo: "Fotos classificadas sem correção", curto: "Fotos sem correção", dica: "As fotos da câmera rápida que ficaram no equipamento sugerido pelo QR, sem o técnico trocar." },
  fimAteConclusaoMin: { rotulo: "Do fim do serviço à conclusão", curto: "Fim à conclusão", dica: "A mediana do tempo entre o último registro do serviço no celular e o toque em Concluir." },
} as const satisfies Record<keyof MetricasApp, { rotulo: string; curto: string; dica: string }>;

export const SEM_MEDICAO = "Sem medição";
const umaCasa = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
export const textoNumero = (v: number | null) => (v === null ? SEM_MEDICAO : umaCasa(v));
export const textoPct = (v: number | null) => (v === null ? SEM_MEDICAO : `${Math.round(v * 100)}%`);
export const textoMinutos = (v: number | null) => (v === null ? SEM_MEDICAO : v < 1 ? "menos de 1 min" : duracaoCurta(v * 60_000));
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;
export const baseEquipamentos = (n: number) => `em ${plural(n, "equipamento", "equipamentos")}`;
export const baseOs = (n: number) => `em ${plural(n, "OS", "OS")}`;
export const baseFotos = (n: number) => `em ${plural(n, "foto", "fotos")}`;
export const baseAtividades = (n: number) => `em ${plural(n, "atividade", "atividades")}`;
