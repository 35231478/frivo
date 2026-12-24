/**
 * Posição do técnico — o lado do SERVIDOR (Operações › Mapa).
 *
 * CONSENTIMENTO: tudo passa por "Rastrear localização dos técnicos" (Equipes › App do colaborador),
 * desligado por padrão. Desligado, `registrarPosicoes` não grava nada (mesmo que um app antigo ou
 * mal-intencionado envie) e `posicoesDoMapa` não devolve posição nenhuma.
 *
 * LOJA DE MÓDULOS: com o Mapa da equipe desligado (ou o App do colaborador, de que ele depende) vale o mesmo que o
 * rastreio desligado — nada é gravado e a resposta diz "rastreio desligado", para o app parar de capturar. Nunca 403:
 * quem envia é o app, no meio do trabalho. A última posição que já estava guardada fica (não se apaga nada).
 *
 * Só a ÚLTIMA leitura de cada técnico fica guardada (`tecnico_posicoes`, uma linha por técnico). O
 * lote pode trazer várias — a fila de quem ficou sem sinal, ou o app nativo no futuro: vale a mais
 * nova, e ela só entra se for mais nova que a que já está lá.
 */
import { chegadaVale } from "@/lib/tecnico/aviso-cliente";
import { fimDaVisitaNaoConcluida } from "@/lib/os/em-curso-server";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, diaCivilDeChave, inicioHojeBR } from "@/lib/fuso";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { temModulo } from "@/lib/modulos/servidor";
import { rastreiaLocalizacao } from "@/lib/tecnico/localizacao-modo";
import { horarioDoToque } from "@/lib/tecnico/aviso-cliente";
import { inicioAoVivo } from "@/lib/os/andamento-ao-vivo";
import { maisNova, type EnvioPosicoes, type OsNoMapa, type RespostaMapa, type TecnicoNoMapa } from "@/lib/tecnico/posicao";

export interface ResultadoPosicao {
  /** O rastreamento está ligado na empresa? (o app usa para parar de capturar quando desligam) */
  rastreio: boolean;
  /** A leitura virou a última posição do técnico? (false também quando já havia uma mais nova) */
  gravada: boolean;
}

/**
 * Recebe as leituras de um técnico e guarda a mais nova, se for mais nova que a guardada.
 * O horário vem do relógio do APARELHO; o atraso (leitura → envio) é medido no próprio aparelho, então
 * um relógio errado não joga a posição para o futuro nem para o passado (mesma conta do "Cheguei").
 */
export async function registrarPosicoes(
  ator: { empresaId: string; tecnicoId: string; usuarioId: string | null },
  envio: EnvioPosicoes, agora: Date = new Date(),
): Promise<ResultadoPosicao> {
  const config = await carregarConfigApp(ator.empresaId);
  // P-01: só no "Acompanhar no mapa" (rastrear ligado e o módulo Mapa)
  if (!rastreiaLocalizacao(config, config.rastrearLocalizacao && (await temModulo(ator.empresaId, "mapa")))) return { rastreio: false, gravada: false };

  const leitura = maisNova(envio.posicoes);
  if (!leitura) return { rastreio: true, gravada: false };
  const { registradoEm } = horarioDoToque(leitura.em, agora.getTime(), envio.agora);
  const dados = {
    latitude: leitura.lat, longitude: leitura.lng, precisaoM: leitura.precisao ?? null,
    bateria: leitura.bateria ?? null, carregando: leitura.carregando ?? null,
    registradoEm, recebidoEm: agora, motivo: leitura.motivo, origem: envio.origem ?? "PWA", usuarioId: ator.usuarioId,
  };

  // Atualiza só se a leitura for MAIS NOVA que a guardada (condição no próprio UPDATE: dois envios
  // juntos não se atropelam). Sem linha ainda, cria; se outro envio criou no meio, tenta de novo.
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const { count } = await prisma.tecnicoPosicao.updateMany({ where: { tecnicoId: ator.tecnicoId, registradoEm: { lt: registradoEm } }, data: dados });
    if (count) return { rastreio: true, gravada: true };
    const criada = await prisma.tecnicoPosicao.createMany({ data: [{ empresaId: ator.empresaId, tecnicoId: ator.tecnicoId, ...dados }], skipDuplicates: true });
    if (criada.count) return { rastreio: true, gravada: true };
    // Já existe uma linha e ela não é mais antiga que esta leitura: fica a que está
    const atual = await prisma.tecnicoPosicao.findUnique({ where: { tecnicoId: ator.tecnicoId }, select: { registradoEm: true } });
    if (atual && atual.registradoEm >= registradoEm) break;
  }
  return { rastreio: true, gravada: false };
}

/** Quem aparece no mapa: o colaborador de campo ativo */
const TECNICO_NO_MAPA = { ativo: true, tipoEquipe: "CAMPO" } as const;

/**
 * A OS em que cada técnico está: a atividade EM ANDAMENTO dele (responsável ou na composição) mexida
 * por último; sem nenhuma, a atividade em que ele tocou "Cheguei" hoje (está no local, ainda não começou).
 */
async function osDosTecnicos(empresaId: string, agora: Date): Promise<Map<string, OsNoMapa>> {
  const porTecnico = new Map<string, OsNoMapa>();
  const select = {
    id: true, titulo: true, tecnicoId: true, tecnicosEquipe: { select: { tecnicoId: true } },
    // A19 (escritório): o início e a pausa aberta, para o "Em andamento há 1h12" do mapa
    status: true, iniciadaEm: true, dataAgendada: true, pausas: { where: { fim: null }, select: { id: true }, take: 1 },
    ordemServico: { select: { id: true, numero: true, cliente: { select: { nome: true, nomeFantasia: true } } } },
  } as const;
  // MAP-01: os mesmos técnicos do mapa pela relação, para esta leitura não esperar a lista de técnicos
  const dosTecnicos = { OR: [{ tecnico: TECNICO_NO_MAPA }, { tecnicosEquipe: { some: { tecnico: TECNICO_NO_MAPA } } }] };
  const [emAndamento, noLocal] = await Promise.all([
    prisma.atividadeOs.findMany({ where: { empresaId, status: "EM_ANDAMENTO", ...dosTecnicos }, orderBy: { atualizadoEm: "desc" }, select }),
    prisma.atividadeOs.findMany({
      // …com a chegada de hoje, ou a de ontem à noite ainda sem início (chegadaVale)
      where: {
        AND: [{ empresaId, status: "AGENDADA", ...dosTecnicos }, { OR: [
          { avisosCliente: { some: { evento: "CHEGOU", dia: diaCivilDeChave(chaveDiaBR(agora))! } } },
          { dataAgendada: { lt: inicioHojeBR(agora) }, avisosCliente: { some: { evento: "CHEGOU" } } },
        ] }],
      },
      orderBy: { atualizadoEm: "desc" },
      select: { ...select, avisosCliente: { where: { evento: "CHEGOU" }, orderBy: { registradoEm: "desc" }, take: 1, select: { registradoEm: true } } },
    }),
  ]);
  const marcar = (lista: typeof emAndamento, situacao: OsNoMapa["situacao"]) => {
    for (const a of lista) {
      const os = a.ordemServico;
      const info: OsNoMapa = { osId: os.id, numero: os.numero, atividadeId: a.id, titulo: a.titulo, cliente: (os.cliente.nomeFantasia ?? "").trim() || os.cliente.nome, situacao,
        aoVivoDesde: inicioAoVivo([{ status: a.status, iniciadaEm: a.iniciadaEm, dataAgendada: a.dataAgendada, pausada: a.pausas.length > 0 }]) };
      for (const id of [a.tecnicoId, ...a.tecnicosEquipe.map((t) => t.tecnicoId)]) if (id && !porTecnico.has(id)) porTecnico.set(id, info);
    }
  };
  marcar(emAndamento, "EM_ANDAMENTO"); // em andamento tem prioridade
  const encerradas = await fimDaVisitaNaoConcluida(noLocal.map((a) => a.id));
  marcar(noLocal.filter((a) => a.avisosCliente[0].registradoEm > (encerradas.get(a.id) ?? 0) && chegadaVale(a.avisosCliente[0].registradoEm, a.dataAgendada && chaveDiaBR(a.dataAgendada), agora)), "NO_LOCAL");
  return porTecnico;
}

/**
 * O que o mapa mostra: os técnicos de CAMPO ativos da empresa, cada um com a última posição (ou sem —
 * vão para a lista "sem localização") e a OS em que está. Rastreamento desligado: lista vazia.
 */
export async function posicoesDoMapa(empresaId: string, agora: Date = new Date(), moduloConferido = false): Promise<RespostaMapa> {
  const geradoEm = agora.toISOString();
  // Mapa desligado: a rota e a página já barram (e avisam com `moduloConferido`); sem o aviso, aqui é a última linha
  const [config, moduloMapa] = await Promise.all([carregarConfigApp(empresaId), moduloConferido || temModulo(empresaId, "mapa")]);
  if (!rastreiaLocalizacao(config, config.rastrearLocalizacao && moduloMapa)) return { rastreio: false, tecnicos: [], geradoEm };

  // MAP-01: técnicos e OS juntos (antes, a OS esperava a lista de técnicos)
  const [tecnicos, os] = await Promise.all([
    prisma.tecnico.findMany({
      where: { empresaId, ...TECNICO_NO_MAPA },
      orderBy: { nome: "asc" },
      select: {
        id: true, nome: true,
        posicao: { select: { latitude: true, longitude: true, precisaoM: true, bateria: true, carregando: true, registradoEm: true, motivo: true, origem: true } },
      },
    }),
    osDosTecnicos(empresaId, agora),
  ]);
  const lista: TecnicoNoMapa[] = tecnicos.map((t) => ({
    id: t.id, nome: t.nome, os: os.get(t.id) ?? null,
    posicao: t.posicao && {
      lat: t.posicao.latitude, lng: t.posicao.longitude, precisaoM: t.posicao.precisaoM,
      bateria: t.posicao.bateria, carregando: t.posicao.carregando,
      registradoEm: t.posicao.registradoEm.toISOString(), motivo: t.posicao.motivo, origem: t.posicao.origem,
    },
  }));
  return { rastreio: true, tecnicos: lista, geradoEm };
}
