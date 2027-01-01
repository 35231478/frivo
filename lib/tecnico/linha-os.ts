/**
 * O MEU DIA em lista (piloto do padrão visual do app, docs/padrao-visual-app-tecnico.md): as regras puras do
 * cabeçalho e da linha da OS. Rótulo e número, sem frase; a cor só diz o estado.
 */
import { agoraMs } from "@/lib/tecnico/relogio";
import { partesBR } from "@/lib/fuso";
import { corPermitidaTipoOs } from "@/lib/os/cor-tipo-os";
import type { EstadoCartao } from "@/lib/tecnico/chegada";
import { unidadeGenerica } from "@/lib/tecnico/inicio-dia";

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** A data curta do cabeçalho, no dia de Brasília: "Sex, 4 dez". */
export function dataCurtaBR(d: Date | number = agoraMs()): string {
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
export type TomLinha = "a-fazer" | "deslocamento" | "andamento" | "concluida" | "atrasada" | "cancelada"
  /** A18: em andamento com o cronômetro correndo (verde, o ponto pulsa) */
  | "em-curso"
  /** A18: parada sem ser erro — pausada (com o motivo), no local antes de começar (cinza) */
  | "neutra"
  /** A18: o equipamento começado com falta ("Faltam 3"): texto escuro e barra cinza-escura, sem cor de alerta */
  | "pendente";

/** O serviço já foi feito e a OS foi registrada depois (Serviço já feito): falta o que o checklist ou as fotos pedem */
export const ROTULO_FALTA_COMPLETAR = "Falta completar";

/**
 * O estado da OS na linha e no topo: o rótulo (texto simples) e o tom do ponto. A18 (pedido do Edione), uma cor para
 * cada sentido: "Em andamento" é verde e o ponto pulsa — só com o cronômetro correndo (em andamento e não pausada);
 * "Pausada" e "No local" são cinza; o âmbar fica só para o prazo ("Vence hoje") e o vermelho para o atrasado, os dois
 * no texto do prazo ao lado (SeloPrazo), não no estado. `prazo` e `agora` ficam na assinatura (quem chama já passa).
 */
export function estadoDaLinha(p: {
  estado: EstadoCartao; status: string; pausada: boolean; prazo?: string | null; agora: number;
  /** Registrada depois de feita, ainda sem concluir: o relógio não corre */ faltaCompletar?: boolean;
}): { tom: TomLinha; rotulo: string; pulsa: boolean } {
  if (p.faltaCompletar && !p.pausada && p.estado !== "concluida" && p.estado !== "cancelada") return { tom: "neutra", rotulo: ROTULO_FALTA_COMPLETAR, pulsa: false };
  const rotulo =
    p.estado === "concluida" ? "Concluída"
      : p.estado === "cancelada" ? "Cancelada"
        // Varredura g1-21: o nome do toque ("A caminho", no botão e no registro); o escritório continua com "Em deslocamento"
        : p.estado === "a-caminho" ? "A caminho"
          : p.estado === "chegou" ? "No local"
            : p.estado === "em-andamento" ? (p.pausada ? "Pausada" : "Em andamento")
              : "A fazer";
  const tom: TomLinha = p.estado === "concluida" ? "concluida"
    : p.estado === "cancelada" ? "cancelada"
      : p.estado === "a-caminho" ? "deslocamento"
        : p.estado === "em-andamento" && !p.pausada ? "em-curso"
          : p.estado === "antes" ? "a-fazer" : "neutra";
  return { tom, rotulo, pulsa: tom === "em-curso" };
}

/**
 * T1 (4) — quanto uma OS já andou, de 0 a 1, para a barra do dia. Antes a barra contava só as CONCLUÍDAS: com 2 OS
 * em andamento ela ficava vazia o dia inteiro. Decisão: a OS é uma sequência de passos — chegar (ou começar), cada
 * equipamento resolvido (atendido e completo, ou marcado como não atendido) e concluir. Assim a OS em andamento
 * conta parcial pelo progresso dos equipamentos, nunca chega a 100% antes do "Concluir" (o contador diz "concluída"
 * só então) e a OS sem equipamento em andamento vale meia. Antes de chegar (a fazer, a caminho), nada; cancelada
 * sai da conta (null).
 */
export function progressoDaOs(p: { estado: EstadoCartao; equipamentos: number; resolvidos: number }): number | null {
  if (p.estado === "cancelada") return null;
  if (p.estado === "concluida") return 1;
  if (p.estado === "antes" || p.estado === "a-caminho") return 0;
  const n = Math.max(0, p.equipamentos);
  return (1 + Math.min(Math.max(0, p.resolvidos), n)) / (n + 2);
}

/**
 * A barra do dia: a média do andamento das OS (a cancelada fica de fora). `mostrar` = há o que contar — sem nada
 * começado, a barra vazia não aparece (pedido do Edione, 05/12).
 */
export function progressoDoDia(oss: readonly Parameters<typeof progressoDaOs>[0][]): { fracao: number; mostrar: boolean } {
  const partes = oss.map(progressoDaOs).filter((v): v is number => v !== null);
  if (!partes.length) return { fracao: 0, mostrar: false };
  const fracao = partes.reduce((s, v) => s + v, 0) / partes.length;
  return { fracao, mostrar: fracao > 0 };
}

/** O endereço numa linha sem travessão: "Av. Paulista, 1000 — São Paulo/SP" → "Av. Paulista, 1000, São Paulo/SP". */
export const semTravessao = (t: string) => t.replace(/\s*[—–]\s*/g, ", ");

/** T1: o código do QR com o rótulo uma vez só ("QR-0012" fica como está; "0012" vira "QR 0012" — nada de "QR QR-0012") */
export const textoQr = (codigo: string) => (/^qr\b/i.test(codigo.trim()) ? codigo.trim() : `QR ${codigo.trim()}`);

/** A contagem de equipamentos em texto curto: "1 equip.", "3 equip." (sem equipamento, nada). */
export const textoEquipamentos = (n: number) => (n > 0 ? `${n} equip.` : null);

/**
 * Defeito (05/12): o prazo saía de 3 jeitos ("Vence hoje", "Prazo 07/12", "Vence hoje 05/12"). Um formato só, desta
 * função: com folga, "Prazo 07/12" (a data é o que importa); no dia e depois, só o rótulo ("Vence hoje",
 * "Atrasada 2 dias"). Usado pela linha do Meu dia e da Agenda e pelo topo da OS.
 */
export function textoPrazoApp(p: { dia: string; situacao: "NO_PRAZO" | "VENCE_HOJE" | "ATRASADO"; texto: string }): string {
  if (p.situacao !== "NO_PRAZO") return p.texto;
  const [, mes, dia] = p.dia.split("-");
  return `Prazo ${dia}/${mes}`;
}

/**
 * A cor do tipo de OS vem do cadastro (texto livre no banco): só hexadecimal vira cor na tela. P-14: verde, vermelho e
 * âmbar são do estado; o tipo antigo numa dessas cores aparece na cor da paleta que o UPDATE vai gravar
 * (lib/os/cor-tipo-os › corPermitidaTipoOs).
 */
export const corDoTipo = (cor: string | null | undefined) => corPermitidaTipoOs(cor);

/**
 * T1 (14) — a identidade da OS, igual na linha do Meu dia/Agenda e no topo da OS:
 *  1ª linha: o TIPO de OS (com o ponto na cor do tipo, a do cadastro Tipos de OS); sem tipo cadastrado, o título;
 *  2ª: o nome da LOCALIZAÇÃO inteiro (a unidade; sem unidade, o endereço) — antes saía cortado ("Colegio Estad...");
 *  3ª, menor: o cliente (inteiro, sempre o mesmo tratamento) e a quantidade de equipamentos.
 * "Exibir dados do cliente" desligado: sem local nem cliente (privacidade; lib/tecnico/cartao).
 */
export function identidadeDaOs(
  c: { tipoOs?: { nome: string; cor?: string | null } | null; titulo: string; cliente: string; unidade: string | null; variasUnidades?: boolean; endereco: string; equipamentos: number },
  op: { verDados: boolean },
): { tipo: string; cor: string | null; local: string | null; cliente: string | null; equip: string | null } {
  const tipo = (c.tipoOs?.nome ?? "").trim() || c.titulo.trim();
  const cliente = op.verDados ? semTravessao(c.cliente ?? "").trim() || null : null;
  // Primeira vez no app (23/12): a "Próxima parada" mostrava "Principal" em destaque; nome que não diz o lugar dá a vez
  // ao cliente (com mais de uma unidade, ele fica: é o que as separa)
  const unidade = (c.unidade ?? "").trim();
  const vago = !!unidade && !!cliente && !c.variasUnidades && unidadeGenerica(unidade);
  const local = op.verDados ? ((vago ? cliente : unidade) || semTravessao(c.endereco ?? "").trim() || null) : null;
  return { tipo, cor: corDoTipo(c.tipoOs?.cor), local, cliente: cliente && cliente !== local ? cliente : null, equip: textoEquipamentos(c.equipamentos) };
}
