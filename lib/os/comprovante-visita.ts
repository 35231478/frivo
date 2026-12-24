/**
 * COMPROVANTE DA VISITA ("ninguém foi"): o que ficou registrado da visita, para o escritório responder o cliente. Regra pura.
 *
 * Só o que existe: a hora que não foi registrada não aparece como hora, e o que falta é dito na tela. A distância do endereço
 * vem da chegada que o app marcou como longe ou da última posição do aparelho dentro da visita. A chegada longe é aviso para o
 * escritório: não vai no texto do cliente.
 */
import { formatarDistancia } from "@/lib/geo";
import { formatarData } from "@/lib/utils";

export interface FotoDoComprovante { chave: string; src: string; mini: string | null; baixar: string; legenda: string; em: string; por: string | null }
export interface DadosDoComprovante {
  os: string; titulo: string; cliente: string; endereco: string | null; tecnicos: string[]; agendada: string | null; semHorario: boolean;
  caminho: string | null; chegada: string | null; inicio: string | null; fim: string | null;
  /** O e-mail da chegada que saiu para o cliente */
  avisado: { para: string; em: string } | null;
  /** Metros até o endereço: `chegada` = marcada como longe no app; `posicao` = a do aparelho durante a visita */
  lugar: { origem: "chegada" | "posicao"; metros: number; em: string | null } | null;
  assinatura: { nome: string | null; em: string } | null;
  fotos: FotoDoComprovante[];
}
export const PERTO_M = 500;
/** Quantos minutos antes da chegada e depois do fim a posição do aparelho ainda vale para a visita */
export const FOLGA_POSICAO_MIN = 10;

const dia = (iso: string) => formatarData(iso, "dd/MM/yyyy"), hora = (iso: string) => formatarData(iso, "HH:mm");
const base = (d: DadosDoComprovante) => d.inicio ?? d.chegada ?? d.fim ?? d.agendada;
/** "09:12"; em outro dia que não o da visita, com o dia */
const quando = (d: DadosDoComprovante, iso: string) => { const b = base(d); return b && dia(b) !== dia(iso) ? `${formatarData(iso, "dd/MM")} às ${hora(iso)}` : hora(iso); };

/** Alguém esteve lá? Sem chegada, início, fim nem foto, não há o que provar */
export const temProva = (d: DadosDoComprovante) => !!(d.chegada || d.inicio || d.fim || d.fotos.length);

/** Os horários registrados, na ordem em que aconteceram */
export function passosDaVisita(d: DadosDoComprovante): { id: string; rotulo: string; hora: string }[] {
  const p: [string, string, string | null][] = [
    ["caminho", "Saiu para o local", d.caminho], ["chegada", "Chegou", d.chegada], ["inicio", "Começou o serviço", d.inicio], ["fim", "Terminou", d.fim],
    ["assinatura", d.assinatura?.nome ? `Assinado por ${d.assinatura.nome}` : "Assinado no local", d.assinatura?.em ?? null],
  ];
  return p.flatMap(([id, rotulo, iso]) => (iso ? [{ id, rotulo, iso, hora: quando(d, iso) }] : []))
    .sort((a, b) => a.iso.localeCompare(b.iso)).map(({ iso: _, ...x }) => x);
}

export function textoDoLugar(d: DadosDoComprovante): { texto: string; alerta: boolean } | null {
  if (!d.lugar) return null;
  const dist = formatarDistancia(d.lugar.metros / 1000);
  if (d.lugar.origem === "chegada") return { texto: `Chegada registrada a ${dist} do endereço`, alerta: true };
  return { texto: `Celular do técnico a ${dist} do endereço${d.lugar.em ? ` às ${quando(d, d.lugar.em)}` : ""}`, alerta: d.lugar.metros > PERTO_M };
}

export function textoDasFotos(d: DadosDoComprovante): string | null {
  if (!d.fotos.length) return null;
  const n = d.fotos.length, em = d.fotos.map((f) => f.em).sort(), a = quando(d, em[0]), b = quando(d, em[em.length - 1]);
  return `${n} ${n === 1 ? "foto" : "fotos"}, ${a === b ? `às ${a}` : `das ${a} às ${b}`}`;
}

/** As linhas do e-mail e do texto do WhatsApp */
export function linhasDoComprovante(d: DadosDoComprovante): { rotulo: string; valor: string }[] {
  const b = base(d), lugar = textoDoLugar(d);
  return [
    ...(b ? [{ rotulo: "Dia", valor: dia(b) }] : []),
    ...(d.endereco ? [{ rotulo: "Endereço", valor: d.endereco }] : []),
    ...(d.tecnicos.length ? [{ rotulo: d.tecnicos.length > 1 ? "Técnicos" : "Técnico", valor: d.tecnicos.join(", ") }] : []),
    ...passosDaVisita(d).map((p) => ({ rotulo: p.rotulo, valor: p.hora })),
    ...(lugar && !lugar.alerta ? [{ rotulo: "Lugar", valor: lugar.texto }] : []),
    ...(d.fotos.length ? [{ rotulo: "Fotos", valor: textoDasFotos(d)! }] : []),
  ];
}
export function textoDoComprovante(d: DadosDoComprovante, empresa: string, link: string | null): string {
  return [`${empresa}: registro da visita da ${d.os}.`, "", ...linhasDoComprovante(d).map((l) => `${l.rotulo}: ${l.valor}`), ...(link ? ["", `Relatório e fotos: ${link}`] : [])].join("\n");
}
