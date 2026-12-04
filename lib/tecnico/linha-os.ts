/**
 * O MEU DIA em lista (piloto do padrão visual do app, docs/padrao-visual-app-tecnico.md): as regras puras do
 * cabeçalho e da linha da OS. Rótulo e número, sem frase; a cor só diz o estado.
 */
import { partesBR } from "@/lib/fuso";
import { prazoParaOTecnico } from "@/lib/os/prazo-execucao";
import type { EstadoCartao } from "@/lib/tecnico/chegada";

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** A data curta do cabeçalho, no dia de Brasília: "Sex, 4 dez". */
export function dataCurtaBR(d: Date | number = new Date()): string {
  const p = partesBR(d);
  return `${DIAS[p.diaSemana]}, ${p.dia} ${MESES[p.mes]}`;
}

/** A data curta de um dia já em chave "AAAA-MM-DD" (o dia civil de Brasília, sem conta de fuso): "Sáb, 5 dez". */
export function dataCurtaDaChave(chave: string): string {
  const [a, m, d] = chave.split("-").map(Number);
  return `${DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]}, ${d} ${MESES[m - 1]}`;
}

/** O contador do cabeçalho: "3 OS", "3 OS, 1 concluída", "3 OS, todas concluídas". Sem OS: null. */
export function contadorDoDia(total: number, concluidas: number): string | null {
  if (!total) return null;
  if (!concluidas) return `${total} OS`;
  if (concluidas >= total) return total === 1 ? "1 OS, concluída" : `${total} OS, todas concluídas`;
  return `${total} OS, ${concluidas} concluída${concluidas > 1 ? "s" : ""}`;
}

/**
 * Os estados que a barra da linha mostra: a fazer, em andamento, concluída e atrasada; "em deslocamento" fica com o
 * índigo que o painel do gestor já usa para o técnico a caminho (lib/os/estado-atividade), e a cancelada, apagada.
 */
export type TomLinha = "a-fazer" | "deslocamento" | "andamento" | "concluida" | "atrasada" | "cancelada";

/**
 * O estado da linha: o rótulo (texto simples) e o tom da barra. "Atrasada" é a regra única do sistema (o prazo
 * DEFINIDO pelo escritório já passou: lib/os/prazo-execucao), nunca um palpite pelo horário.
 */
export function estadoDaLinha(p: {
  estado: EstadoCartao; status: string; pausada: boolean; prazo?: string | null; agora: number;
}): { tom: TomLinha; rotulo: string } {
  const rotulo =
    p.estado === "concluida" ? "Concluída"
      : p.estado === "cancelada" ? "Cancelada"
        : p.estado === "a-caminho" ? "Em deslocamento"
          : p.estado === "chegou" ? "No local"
            : p.estado === "em-andamento" ? (p.pausada ? "Pausada" : "Em andamento")
              : "A fazer";
  if (p.estado === "concluida") return { tom: "concluida", rotulo };
  if (p.estado === "cancelada") return { tom: "cancelada", rotulo };
  if (prazoParaOTecnico({ statusAtividade: p.status, prazo: p.prazo }, new Date(p.agora))?.situacao === "ATRASADO") return { tom: "atrasada", rotulo };
  return { tom: p.estado === "antes" ? "a-fazer" : p.estado === "a-caminho" ? "deslocamento" : "andamento", rotulo };
}

/** O endereço numa linha sem travessão: "Av. Paulista, 1000 — São Paulo/SP" → "Av. Paulista, 1000, São Paulo/SP". */
export const semTravessao = (t: string) => t.replace(/\s*[—–]\s*/g, ", ");

/** A contagem de equipamentos em texto curto: "1 equip.", "3 equip." (sem equipamento, nada). */
export const textoEquipamentos = (n: number) => (n > 0 ? `${n} equip.` : null);
