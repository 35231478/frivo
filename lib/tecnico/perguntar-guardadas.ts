/**
 * Frivo IA no app do técnico, a parte do APARELHO: as listas guardadas que a regra lê (lib/ia/campo) e as perguntas que
 * esperam sinal. A pergunta é guardada ANTES de sair do celular: sinal que cai no meio, app fechado ou bateria no fim
 * não a perdem. Quando o sinal volta, ela sai sozinha e a resposta espera no Meu dia.
 */
import { chaveDiaBR } from "@/lib/fuso";
import {
  CHAVE_PERGUNTAS, estadoDaPergunta, guardarPergunta, juntarListas, type GuardadoNoCelular, type PerguntaGuardada, type RespostaCampo, type VisitaGuardada,
} from "@/lib/ia/campo";
import { buscarComPrazo } from "@/lib/tecnico/buscar-com-prazo";
import { guardadoDoRetrato, situacaoDoCartao, visitaEncerradaAqui } from "@/lib/tecnico/chegada";
import { agoraMs } from "@/lib/tecnico/relogio";
import type { MotorSync } from "@/lib/tecnico/offline/motor";
import type { CartaoTela } from "@/lib/tecnico/offline/tipos";

/** O que o app espera pela resposta antes de guardar a pergunta (o servidor desiste aos 45 s) */
export const PRAZO_PERGUNTA_MS = 50_000;
/** Quantas vezes a guardada tenta sozinha com o celular dizendo que há sinal */
export const MAX_TENTATIVAS = 3;
export const URL_PERGUNTAR = "/api/tecnico/perguntar";

export const TXT = {
  semResposta: "Sem resposta do servidor. Toque em Tentar de novo.",
  falha: "Pergunta não respondida. Toque em Tentar de novo.",
};

type Banco = MotorSync["banco"];
type Baixada<T> = { dados: T | null; baixadoEm: number } | null;

/** As listas do Meu dia e da Agenda como a tela as mostra: com o que ele já concluiu ou iniciou neste celular */
export async function listasDoCelular(motor: Pick<MotorSync, "banco">, oQueLevar: boolean): Promise<GuardadoNoCelular | null> {
  const [meuDia, agenda, fila] = await Promise.all([
    motor.banco.ler<Exclude<Baixada<{ dia: string | null; atividades: CartaoTela[]; anteriores: CartaoTela[] }>, null>>("meuDia"),
    motor.banco.ler<Exclude<Baixada<{ dias: { dia: string; atividades: CartaoTela[] }[]; anteriores?: CartaoTela[]; periodo?: { ate: string } }>, null>>("agenda"),
    motor.banco.fila(),
  ]);
  const ver = async (lista: CartaoTela[], listaEm: number | null) => (await Promise.all(lista.map(async (c): Promise<VisitaGuardada | null> => {
    if (visitaEncerradaAqui(c.atividadeId, fila, listaEm)) return null;
    const g = await motor.banco.retrato(c.atividadeId).catch(() => null);
    const guardado = g ? guardadoDoRetrato(g.retrato, g.salvoEm, fila.filter((o) => o.atividadeId === c.atividadeId)) : null;
    return { ...c, status: situacaoDoCartao(c, fila, { guardado, listaEm }).status };
  }))).filter((v): v is VisitaGuardada => !!v);
  const d = meuDia?.dados, a = agenda?.dados;
  return juntarListas({
    hoje: chaveDiaBR(agoraMs()), oQueLevar,
    meuDia: d && { dia: d.dia, atividades: await ver(d.atividades ?? [], meuDia.baixadoEm), anteriores: await ver(d.anteriores ?? [], meuDia.baixadoEm), em: meuDia.baixadoEm },
    // Agenda sem o período (lista antiga): não dá para saber até que dia ela vale
    agenda: agenda && a?.periodo && {
      ate: a.periodo.ate, em: agenda.baixadoEm, anteriores: await ver(a.anteriores ?? [], agenda.baixadoEm),
      dias: await Promise.all(a.dias.map(async (g) => ({ dia: g.dia, atividades: await ver(g.atividades, agenda.baixadoEm) }))),
    },
  });
}

/* ───────── as guardadas ───────── */

const ouvintes = new Set<() => void>();
export const aoMudarPerguntas = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
export const lerPerguntas = async (banco: Pick<Banco, "ler">): Promise<PerguntaGuardada[]> => (await banco.ler<PerguntaGuardada[]>(CHAVE_PERGUNTAS).catch(() => null)) ?? [];

/** Uma gravação por vez: duas respostas chegando juntas não se apagam */
let vez: Promise<unknown> = Promise.resolve();
function mudar(banco: Pick<Banco, "ler" | "gravar">, f: (l: PerguntaGuardada[]) => PerguntaGuardada[]): Promise<void> {
  const feito = vez.then(async () => {
    await banco.gravar(CHAVE_PERGUNTAS, f(await lerPerguntas(banco)));
    ouvintes.forEach((o) => o());
  });
  vez = feito.catch(() => undefined);
  return feito.catch(() => { /* banco fechado (saindo do app) */ });
}
export const guardar = (banco: Pick<Banco, "ler" | "gravar">, p: PerguntaGuardada) => mudar(banco, (l) => guardarPergunta(l, p));
export const atualizar = (banco: Pick<Banco, "ler" | "gravar">, id: string, novo: Partial<PerguntaGuardada>) => mudar(banco, (l) => l.map((p) => (p.id === id ? { ...p, ...novo } : p)));
/** A folha fechou: as respostas que estavam nela já foram vistas */
export const marcarLidas = async (banco: Pick<Banco, "ler" | "gravar">) => {
  if ((await lerPerguntas(banco)).some((p) => p.resposta && !p.lida)) await mudar(banco, (l) => l.map((p) => (p.resposta ? { ...p, lida: true } : p)));
};
export const apagar = (banco: Pick<Banco, "ler" | "gravar">, id: string) => mudar(banco, (l) => l.filter((p) => p.id !== id));

/* ───────── enviar ───────── */

export type Envio = { tipo: "resposta"; resposta: RespostaCampo } | { tipo: "erro"; erro: string } | { tipo: "sem-sinal" };

/** `historico`: a pergunta e a resposta de antes, para "e amanhã?" */
export async function enviarPergunta(p: PerguntaGuardada, o: { historico?: { papel: "usuario" | "assistente"; texto: string }[]; prazoMs?: number; fazer?: typeof fetch } = {}): Promise<Envio> {
  let res: Response;
  try {
    res = await buscarComPrazo(URL_PERGUNTAR, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pergunta: p.pergunta, atividadeId: p.atividadeId, em: p.em, ...(o.historico?.length && { historico: o.historico }) }),
    }, o.prazoMs ?? PRAZO_PERGUNTA_MS, o.fazer);
  } catch { return { tipo: "sem-sinal" }; }
  const corpo = await res.json().catch(() => null);
  if (res.ok && typeof corpo?.resposta === "string" && Array.isArray(corpo.linhas)) return { tipo: "resposta", resposta: corpo as RespostaCampo };
  return { tipo: "erro", erro: typeof corpo?.erro === "string" ? corpo.erro : TXT.falha };
}

/** As que estão saindo agora: a volta do sinal não manda de novo a que a folha já mandou */
export const saindo = new Set<string>();

/** O sinal voltou: manda as guardadas, da mais velha para a mais nova. A que não chega conta uma tentativa e espera a próxima */
export async function mandarGuardadas(banco: Pick<Banco, "ler" | "gravar">, fazer?: typeof fetch): Promise<void> {
  for (const p of (await lerPerguntas(banco)).reverse()) {
    if (saindo.has(p.id) || estadoDaPergunta(p, agoraMs()) !== "aguardando") continue;
    saindo.add(p.id);
    try {
      const r = await enviarPergunta(p, { fazer });
      if (r.tipo === "resposta") await atualizar(banco, p.id, { resposta: r.resposta });
      else if (r.tipo === "erro") await atualizar(banco, p.id, { erro: r.erro });
      else {
        const tentativas = (p.tentativas ?? 0) + 1;
        saindo.delete(p.id);
        await atualizar(banco, p.id, tentativas >= MAX_TENTATIVAS ? { erro: TXT.semResposta, tentativas } : { tentativas });
      }
    } finally { saindo.delete(p.id); }
  }
}
