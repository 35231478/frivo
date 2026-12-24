/**
 * FOTOS DO VEÍCULO PELO APP — "Pedir fotos ao responsável" (regras PURAS: a tela do veículo, o app, o servidor e os
 * testes usam as mesmas).
 *
 * - O escritório pede, na tela do veículo, fotos ao RESPONSÁVEL do veículo (o colaborador do campo "Responsável").
 *   O pedido vai para o app dele: como o último passo do checklist do veículo (quando a empresa usa o checklist e ele
 *   ainda vai ser feito hoje, e o veículo do checklist é o do pedido) ou como um cartão no Meu dia. Nunca trava nada.
 * - As fotos sobem pela fila do app (op `fotosVeiculo`, sem OS; sem sinal também) e SUBSTITUEM no cadastro só os
 *   ângulos enviados (Frente, Traseira, Laterais); o resto das fotos do veículo fica como estava.
 * - Um pedido aberto por veículo. Atendido (as fotos chegaram) ou cancelado pelo escritório, ele some do app.
 */
import { z } from "zod";
import {
  ANGULOS_VEICULO, MAX_FOTOS_VEICULO, ROTULOS_FOTO_VEICULO, organizarFotosVeiculo,
  type AnguloVeiculo, type RotuloFotoVeiculo,
} from "@/lib/veiculo-fotos";
import { partesBR } from "@/lib/fuso";

export const ROTULO_FOTOS_VEICULO = "Fotos do veículo";
export const TEXTO_BOTAO_PEDIR = "Pedir fotos ao responsável";
export const MOTIVO_SEM_RESPONSAVEL = "Sem responsável no veículo";
export const MOTIVO_INATIVO = "Veículo inativo";

/** As mensagens da recusa (curtas: aparecem no cartão do app e no Perfil, sem travar nada) */
export const MSG_PEDIDO_CANCELADO = "O escritório cancelou este pedido de fotos.";
export const MSG_OUTRO_RESPONSAVEL = "O veículo agora é de outro responsável.";
export const MSG_JA_ATENDIDO = "As fotos deste pedido já foram enviadas.";
export const MSG_PEDIDO_NAO_ENCONTRADO = "Pedido de fotos não encontrado. Atualize a página.";
export const MSG_ANGULO_NAO_PEDIDO = "Foto de um lado do veículo que não foi pedido.";

const ehAngulo = (a: unknown): a is AnguloVeiculo => typeof a === "string" && (ANGULOS_VEICULO as readonly string[]).includes(a);

/** Os ângulos de um pedido, sem confiar: só os 4 conhecidos, sem repetir, na ordem do cadastro; vazio = os 4. */
export function angulosDoPedido(lista: readonly unknown[] | null | undefined): AnguloVeiculo[] {
  const set = new Set((lista ?? []).filter(ehAngulo));
  const r = ANGULOS_VEICULO.filter((a) => set.has(a));
  return r.length ? r : [...ANGULOS_VEICULO];
}

/** Os passos da câmera: um por ângulo pedido ("Frente", "Traseira", "Lateral esquerda", "Lateral direita") */
export const passosDoPedido = (angulos: readonly AnguloVeiculo[]) => angulosDoPedido(angulos).map((a) => ({ chave: a, rotulo: ROTULOS_FOTO_VEICULO[a] }));

/** "Frente, Traseira e Lateral esquerda" (os 4 = "Frente, Traseira e laterais") */
export function textoAngulos(angulos: readonly AnguloVeiculo[]): string {
  const a = angulosDoPedido(angulos);
  if (a.length === ANGULOS_VEICULO.length) return "Frente, traseira e laterais";
  const nomes = a.map((x, i) => (i === 0 ? ROTULOS_FOTO_VEICULO[x] : ROTULOS_FOTO_VEICULO[x].toLowerCase()));
  return nomes.length === 1 ? nomes[0] : `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
}

/** "07/12" (dia e mês em Brasília) */
export function diaMesBR(d: Date | string | number): string {
  const p = partesBR(d);
  return `${String(p.dia).padStart(2, "0")}/${String(p.mes + 1).padStart(2, "0")}`;
}

/** A linha da tela do veículo com o pedido aberto: "Fotos pedidas a João em 07/12" */
export const textoPedidoAberto = (nome: string, pedidoEm: Date | string) => `Fotos pedidas a ${nome.trim() || "o responsável"} em ${diaMesBR(pedidoEm)}`;
/** A linha do último pedido atendido: "Fotos recebidas de João em 07/12" */
export const textoPedidoAtendido = (nome: string, atendidoEm: Date | string) => `Fotos recebidas de ${nome.trim() || "o responsável"} em ${diaMesBR(atendidoEm)}`;

/**
 * O botão "Pedir fotos ao responsável": apagado com o motivo (no ⓘ) quando não dá. null = pode pedir.
 * Com pedido aberto o botão nem aparece (a linha do pedido e "Cancelar pedido" ocupam o lugar).
 */
export function motivoSemPedir(v: { responsavelId: string | null | undefined; status?: string | null }): string | null {
  if (v.status === "INATIVO") return MOTIVO_INATIVO;
  if (!v.responsavelId) return MOTIVO_SEM_RESPONSAVEL;
  return null;
}

/**
 * Substitui no cadastro SÓ os ângulos enviados: a foto antiga daquele ângulo sai, a nova entra; as outras (os outros
 * ângulos e "Outros") ficam. A ordem é a do cadastro (Frente = capa) e o total respeita MAX_FOTOS_VEICULO (o que passar
 * sai do fim — só "Outros" de veículos antigos, porque cada ângulo tem uma foto).
 */
export function substituirAngulos(
  fotos: readonly string[], rotulos: readonly (string | null | undefined)[], novas: readonly { angulo: AnguloVeiculo; dataUrl: string }[],
): { fotos: string[]; fotosRotulos: RotuloFotoVeiculo[] } {
  const atual = organizarFotosVeiculo([...fotos], [...rotulos]);
  const trocados = new Set(novas.map((n) => n.angulo));
  const ficam = atual.fotos.map((f, i) => ({ f, r: atual.fotosRotulos[i] })).filter((p) => !trocados.has(p.r as AnguloVeiculo));
  const ultima = new Map(novas.map((n) => [n.angulo, n.dataUrl]));
  const junto = [...ficam, ...[...ultima].map(([r, f]) => ({ f, r: r as RotuloFotoVeiculo }))];
  const org = organizarFotosVeiculo(junto.map((p) => p.f), junto.map((p) => p.r));
  return { fotos: org.fotos.slice(0, MAX_FOTOS_VEICULO), fotosRotulos: org.fotosRotulos.slice(0, MAX_FOTOS_VEICULO) };
}

/** O tamanho máximo de cada foto no envio do aparelho (a foto já sai reduzida pela câmera do app) */
export const MAX_DATA_URL_FOTO = 3_000_000;

/** Os dados da op `fotosVeiculo` da fila do app (sempre sem OS) */
export const fotosVeiculoSchema = z.object({
  pedidoId: z.string().min(1).max(64),
  /** O envio do aparelho: o mesmo de novo (reenvio) não grava outra vez */
  clientId: z.string().min(1).max(64),
  fotos: z.array(z.object({
    angulo: z.enum(ANGULOS_VEICULO),
    dataUrl: z.string().min(30).max(MAX_DATA_URL_FOTO, "Foto grande demais."),
  }).strict()).min(1, "Nenhuma foto do veículo.").max(ANGULOS_VEICULO.length)
    .refine((f) => new Set(f.map((x) => x.angulo)).size === f.length, { message: "Foto repetida do mesmo lado do veículo." }),
}).strict();
export type DadosFotosVeiculo = z.infer<typeof fotosVeiculoSchema>;

/** O pedido aberto como o app recebe (no Meu dia e no resumo do checklist do veículo) */
export interface PedidoFotosApp {
  id: string;
  veiculoId: string;
  placa: string;
  modelo: string;
  angulos: AnguloVeiculo[];
  /** ISO */
  pedidoEm: string;
}

/** O passo "Fotos do veículo" no checklist do veículo: só o pedido do MESMO veículo do checklist */
export interface FotosPedidasPorteiro { pedidoId: string; angulos: AnguloVeiculo[] }

/** O que a fila do aparelho tem para um pedido: a op mais nova dele (null = nada) */
export function opDoPedido<T extends { tipo: string; estado: string; seq?: number; dados?: unknown }>(fila: readonly T[], pedidoId: string): T | null {
  let achada: T | null = null;
  for (const o of fila) {
    if (o.tipo !== "fotosVeiculo" || (o.dados as { pedidoId?: string } | undefined)?.pedidoId !== pedidoId) continue;
    if (!achada || (o.seq ?? 0) >= (achada.seq ?? 0)) achada = o;
  }
  return achada;
}

/**
 * O cartão do Meu dia para um pedido: "mostrar" (ninguém fez), "recusado" (a última tentativa foi recusada: mostra o
 * motivo e deixa tirar de novo) ou "some" (já está na fila para subir, ou subiu). `enviados` = os pedidos cujas fotos o
 * aparelho já viu subir (a fila tira a op confirmada; a lista do dia ainda pode trazer o pedido até a próxima leitura).
 */
export function situacaoDoCartao(fila: readonly { tipo: string; estado: string; seq?: number; dados?: unknown }[], pedidoId: string, enviados: readonly string[] = []): "mostrar" | "recusado" | "some" {
  if (enviados.includes(pedidoId)) return "some";
  const op = opDoPedido(fila, pedidoId);
  if (!op) return "mostrar";
  return op.estado === "erro" ? "recusado" : "some";
}

/** Chave no banco do aparelho: os pedidos cujas fotos já subiram (o cartão não volta antes da próxima lista do dia) */
export const CHAVE_ENVIADOS = "fotosVeiculo:enviados";
export const MAX_ENVIADOS = 20;
export const comEnviados = (antes: readonly string[] | null | undefined, novos: readonly string[]) =>
  [...new Set([...novos, ...(antes ?? [])])].slice(0, MAX_ENVIADOS);
