/**
 * MÓDULOS DA EMPRESA — a leitura e a escrita do entitlement. As regras são todas puras
 * (./catalogo); aqui só se busca o estado no banco, sempre da empresa certa.
 *
 * O desenho: a VERDADE É O BANCO, não o JWT. As permissões do usuário são congeladas no token
 * no login (auth.config.ts), e isso é bom para elas — mas um módulo desligado tem de valer na
 * hora, para todo mundo, sem esperar ninguém sair e entrar de novo. Como o layout do painel é
 * Server Component e já consulta o banco, ler os módulos ali não custa nada.
 *
 * O CACHE É POR EMPRESA, e isso não é detalhe: um cache global vazaria o módulo de uma empresa
 * para outra — o pior defeito possível num sistema multiempresa. A chave é sempre o empresaId.
 */
import { prisma } from "@/lib/prisma";
import { MODULOS_DO_PLANO, modulosDoPlano, modulosForaDoPlano, msgModuloForaDoPlano, planoDaEmpresa } from "@/lib/assinatura/plano-da-empresa";
import {
  ESTADO_PADRAO, MODULOS_PADRAO_DESLIGADO, cadeiaDoModulo, comDependencias, dependentesLigados, desligadosDasLinhas,
  ehModuloNucleo, empresaTemModulo, ligadoSemLinha, moduloCatalogo, type ModulosDesligados,
} from "./catalogo";

/** Vida do cache: curta de propósito — desligar um módulo tem de aparecer em segundos. */
const VIDA_MS = 10_000;

const cache = new Map<string, { em: number; desligados: Set<string> }>();

/** A leitura que está correndo agora: quem perguntar no meio espera por ela, em vez de ler de novo (a ficha pergunta por vários ao mesmo tempo). */
const lendo = new Map<string, Promise<ModulosDesligados>>();

/** Esquece o que foi lido de uma empresa (ou de todas) — chamado ao ligar/desligar. */
export function esquecerModulos(empresaId?: string) {
  if (empresaId) { cache.delete(empresaId); lendo.delete(empresaId); }
  else { cache.clear(); lendo.clear(); }
}

/**
 * Os módulos DESLIGADOS da empresa. Para quem nunca mexeu em nada (a tabela nasce vazia) são só os de PADRÃO
 * DESLIGADO (o Atendimento WhatsApp); o resto está ligado. Se a leitura falhar, responde esse mesmo estado padrão: um
 * banco instável nunca pode esconder o sistema de quem o contratou — nem ligar o que a empresa não contratou.
 */
export async function modulosDesligados(empresaId: string): Promise<ModulosDesligados> {
  const agora = Date.now();
  const guardado = cache.get(empresaId);
  if (guardado && agora - guardado.em < VIDA_MS) return guardado.desligados;
  const correndo = lendo.get(empresaId);
  if (correndo) return correndo;
  const leitura = lerDesligados(empresaId, agora);
  lendo.set(empresaId, leitura);
  try { return await leitura; } finally { if (lendo.get(empresaId) === leitura) lendo.delete(empresaId); }
}

async function lerDesligados(empresaId: string, agora: number): Promise<ModulosDesligados> {
  try {
    // As desligadas e, dos de padrão desligado, as linhas que os ligaram
    const [linhas, plano] = await Promise.all([
      prisma.empresaModulo.findMany({
        where: { empresaId, OR: [{ ativo: false }, { modulo: { in: MODULOS_PADRAO_DESLIGADO } }] },
        select: { modulo: true, ativo: true },
      }),
      planoDaEmpresa(empresaId),
    ]);
    // Núcleo nunca entra: nem uma linha no banco desliga o que o Frivo precisa para existir
    // + quem depende de um desligado (a empresa que desligou a base antes de o dependente ter gate)
    // + o que o plano da assinatura do Frivo não inclui (Frivo IA, Licitações): fora para páginas, menu e APIs
    // O recurso que o plano inclui (Frivo IA, Licitações) nasce LIGADO para a empresa assinante ou em teste, mesmo
    // sendo de padrão desligado; uma linha desligando (a empresa que não quer) continua valendo
    const dasLinhas = desligadosDasLinhas(linhas);
    const comLinha = new Set(linhas.map((l) => l.modulo));
    for (const m of modulosDoPlano(plano)) if (!comLinha.has(m)) dasLinhas.delete(m);
    const desligados = comDependencias([...dasLinhas, ...modulosForaDoPlano(plano)]);
    cache.set(empresaId, { em: agora, desligados });
    return desligados;
  } catch {
    return ESTADO_PADRAO;
  }
}

/** A empresa tem este módulo? (núcleo: sempre). */
export async function temModulo(empresaId: string, modulo: string): Promise<boolean> {
  return empresaTemModulo(await modulosDesligados(empresaId), modulo);
}

/** Lê os dois de uma vez quando a tela precisa de vários (uma consulta só). */
export async function mapaDeModulos(empresaId: string, ids: string[]): Promise<Record<string, boolean>> {
  const desligados = await modulosDesligados(empresaId);
  return Object.fromEntries(ids.map((id) => [id, empresaTemModulo(desligados, id)]));
}

/* ───────── ligar e desligar ───────── */

export interface ResultadoModulo {
  ok: boolean;
  erro?: string;
  /** Módulos que foram desligados junto por dependerem deste */
  arrastados?: string[];
}

/**
 * Liga ou desliga um módulo da empresa, com a auditoria de quem mexeu.
 *
 * O que esta função garante:
 *   • núcleo não desliga — nem por chamada direta;
 *   • desligar arrasta quem depende (Compras cai com o Estoque), porque um pedido de compra sem
 *     estoque não tem onde dar entrada;
 *   • ligar exige as dependências ligadas — e avisa qual falta, em vez de ligar pela metade;
 *   • nada é apagado: a linha só diz "ligado/desligado"; os veículos e os pedidos ficam onde estão.
 */
export async function definirModulo(
  empresaId: string, modulo: string, ativo: boolean, usuarioId?: string | null,
): Promise<ResultadoModulo> {
  const def = moduloCatalogo(modulo);
  if (!def) return { ok: false, erro: "Módulo desconhecido." };
  if (def.nucleo) return { ok: false, erro: `${def.nome} faz parte do núcleo do Frivo e não pode ser desligado.` };

  const desligados = await modulosDesligados(empresaId);

  if (ativo) {
    const plano = await planoDaEmpresa(empresaId);
    if (modulosForaDoPlano(plano).includes(modulo)) return { ok: false, erro: msgModuloForaDoPlano(def.nome, plano!.plano.nome) };
    const faltando = (def.dependeDe ?? []).filter((d) => !empresaTemModulo(desligados, d));
    if (faltando.length) {
      const nomes = faltando.map((d) => moduloCatalogo(d)?.nome ?? d).join(", ");
      return { ok: false, erro: `Para ligar ${def.nome}, ligue antes: ${nomes}.` };
    }
  }

  // Desligar leva junto quem depende dele (em cascata). A conta usa as LINHAS gravadas, não o efetivo:
  // o dependente que só estava desligado por tabela (sem linha) também ganha a dele — e fica desligado
  // até alguém religá-lo, como todo arrastado.
  const arrastados = ativo ? [] : dependentesLigados(await linhasDesligadas(empresaId), modulo);
  const alvos = [modulo, ...arrastados];
  const quando = new Date();

  await prisma.$transaction(
    alvos.map((id) =>
      prisma.empresaModulo.upsert({
        where: { empresaId_modulo: { empresaId, modulo: id } },
        create: { empresaId, modulo: id, ativo, alteradoPorId: usuarioId ?? null, alteradoEm: quando },
        update: { ativo, alteradoPorId: usuarioId ?? null, alteradoEm: quando },
      }),
    ),
  );
  esquecerModulos(empresaId);
  return { ok: true, arrastados };
}

/** Só as linhas gravadas como desligadas (sem a cascata do efetivo e sem o cache). */
async function linhasDesligadas(empresaId: string): Promise<Set<string>> {
  const linhas = await prisma.empresaModulo.findMany({ where: { empresaId, ativo: false }, select: { modulo: true } });
  return new Set(linhas.map((l) => l.modulo).filter((m) => !ehModuloNucleo(m)));
}

/** O estado atual de todos os módulos pedidos, com a auditoria — para a tela de Configurações. */
export async function estadoDosModulos(empresaId: string, ids: string[]) {
  const [efetivo, linhas, plano] = await Promise.all([
    modulosDesligados(empresaId),
    prisma.empresaModulo.findMany({
      where: { empresaId, modulo: { in: ids } },
      select: { modulo: true, ativo: true, alteradoEm: true, alteradoPor: { select: { nome: true } } },
    }),
    planoDaEmpresa(empresaId),
  ]);
  const doPlano = new Set(modulosDoPlano(plano));
  const por = new Map(linhas.map((l) => [l.modulo, l]));
  return ids.map((id) => {
    const def = moduloCatalogo(id);
    const linha = por.get(id);
    return {
      id,
      nome: def?.nome ?? id,
      descricao: def?.descricao ?? "",
      icone: def?.icone ?? "Package",
      dependeDe: def?.dependeDe ?? [],
      // sem linha = ligado (a regra que faz este recurso não mudar nada para quem não mexeu) — menos o de padrão
      // desligado, que só liga com a linha; e o dependente de um desligado vale desligado (o efetivo)
      // (o recurso que o plano da assinatura inclui também nasce ligado)
      ativo: (linha ? linha.ativo : ligadoSemLinha(id) || doPlano.has(id)) && empresaTemModulo(efetivo, id),
      alteradoEm: linha?.alteradoEm ?? null,
      alteradoPor: linha?.alteradoPor?.nome ?? null,
    };
  });
}

/* ───────── para as rotinas automáticas ───────── */

/**
 * Das empresas pedidas, as que TÊM o módulo. É o filtro dos crons: a rotina que fatura contrato,
 * cobra boleto ou manda lembrete não roda para quem desligou o módulo — e, quando religar, volta
 * a rodar do ponto em que está, sem gerar retroativo do que não aconteceu enquanto estava fora.
 * Empresa INATIVA (inclusive a conta em encerramento) também fica de fora, em qualquer módulo: a rotina para.
 */
export async function empresasComModulo(empresaIds: string[], modulo: string): Promise<string[]> {
  if (!empresaIds.length) return empresaIds;
  const ativas = new Set((await prisma.empresa.findMany({ where: { id: { in: empresaIds }, ativo: true }, select: { id: true } })).map((e) => e.id));
  let candidatas = empresaIds.filter((id) => ativas.has(id));
  if (ehModuloNucleo(modulo) || !candidatas.length) return candidatas;
  if (!ligadoSemLinha(modulo)) {
    // Padrão desligado: só quem ligou de propósito (ou, para o recurso do plano, quem o tem no plano e não desligou)
    const [ligadas, peloPlano] = await Promise.all([
      prisma.empresaModulo.findMany({ where: { empresaId: { in: candidatas }, modulo, ativo: true }, select: { empresaId: true } }),
      modulo in MODULOS_DO_PLANO
        ? prisma.assinaturaFrivo.findMany({
            where: { empresaId: { in: candidatas }, situacao: { not: "ISENTA" }, plano: { [MODULOS_DO_PLANO[modulo as keyof typeof MODULOS_DO_PLANO]]: true }, empresa: { modulos: { none: { modulo } } } },
            select: { empresaId: true },
          })
        : Promise.resolve([] as { empresaId: string }[]),
    ]);
    const dentro = new Set([...ligadas, ...peloPlano].map((l) => l.empresaId));
    candidatas = candidatas.filter((id) => dentro.has(id));
    if (!candidatas.length) return [];
  }
  // o módulo OU uma dependência dele desligada (a base desligada antes de o dependente ter gate)
  const linhas = await prisma.empresaModulo.findMany({
    where: { empresaId: { in: candidatas }, modulo: { in: cadeiaDoModulo(modulo) }, ativo: false },
    select: { empresaId: true },
  });
  const fora = new Set(linhas.map((l) => l.empresaId));
  // e o que o plano da assinatura do Frivo não inclui (a mesma regra de modulosDesligados)
  const doPlano = cadeiaDoModulo(modulo).filter((m): m is keyof typeof MODULOS_DO_PLANO => m in MODULOS_DO_PLANO);
  if (doPlano.length) {
    const semORecurso = await prisma.assinaturaFrivo.findMany({
      where: { empresaId: { in: candidatas }, situacao: { not: "ISENTA" }, OR: doPlano.map((m) => ({ plano: { [MODULOS_DO_PLANO[m]]: false } })) },
      select: { empresaId: true },
    });
    for (const a of semORecurso) fora.add(a.empresaId);
  }
  return candidatas.filter((id) => !fora.has(id));
}
