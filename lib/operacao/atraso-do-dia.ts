/** O atraso no Mapa: os nomes e a leitura (o cálculo é o da lista de Atividades: lib/operacao/atraso-do-dia-server) */
export type Atraso = "ATRASADA" | "PASSOU_HORARIO";
export const ROTULO_ATRASO: Record<Atraso, string> = { ATRASADA: "Atrasada", PASSOU_HORARIO: "Passou do horário" };

export interface AtrasoDoDia {
  /** Só as do dia mostrado: id da atividade → o atraso */
  doDia: Record<string, Atraso>;
  /** As atrasadas de outros dias, que o mapa deste dia não mostra (só no dia de hoje) */
  outrosDias: number;
}
export const SEM_ATRASO: AtrasoDoDia = { doDia: {}, outrosDias: 0 };

/** A lista de Atividades com o mesmo recorte: as que passaram do horário hoje, ou as atrasadas */
export const hrefDoAtraso = (a: Atraso, dia?: string) =>
  a === "PASSOU_HORARIO" ? "/atividades?passouHorario=1" : `/atividades?atrasadas=1${dia ? `&de=${dia}&ate=${dia}` : ""}&sort=agendamento&dir=asc`;
