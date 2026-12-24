/**
 * TELA INICIAL no servidor: lê a escolha da EMPRESA da sessão (configuracoes.tela_inicial_*) e a da PESSOA
 * (PreferenciaUsuario "inicio", só a dela) e entrega à regra pura (./tela-inicial › resolverTelaInicial).
 * Sempre presa ao empresaId/usuarioId da sessão — nunca a um id que venha de fora.
 */
import { prisma } from "@/lib/prisma";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { pode } from "@/lib/permissoes";
import { carregarImplantacao } from "@/lib/implantacao/servidor";
import { HREF_IMPLANTACAO } from "@/lib/implantacao/etapas";
import { carregarPrimeirosPassos, empresaComecouAgora } from "@/lib/implantacao/primeiros-passos-servidor";
import {
  CHAVE_PREFERENCIA_INICIO, CONTEXTOS_INICIO, PADRAO_EMPRESA, aplicarPreferenciaInicio, contextoDoUsuario, lerPreferenciaInicio,
  opcoesVisiveis, resolverTelaInicial, rotaDeSempre, rotuloTelaInicial,
  type AlteracaoPreferenciaInicio, type ContextoInicio, type PreferenciaInicio, type QuemInicia, type TelaInicialEmpresa,
  type TelaInicialResolvida,
} from "./tela-inicial";

/** Empresa criada agora: o Início, com os Primeiros passos (6 itens), e não as 11 etapas da Implantação. */
export const ROTA_PRIMEIROS_PASSOS = "/dashboard";

/** A escolha da empresa (sem a linha de configurações: o padrão, igual ao DEFAULT das colunas). */
export async function telaInicialDaEmpresa(empresaId: string): Promise<{ [C in keyof TelaInicialEmpresa]-?: string }> {
  const c = await prisma.configuracao.findUnique({
    where: { empresaId },
    select: { telaInicialEscritorio: true, telaInicialCampo: true },
  });
  return { escritorio: c?.telaInicialEscritorio ?? PADRAO_EMPRESA.escritorio, campo: c?.telaInicialCampo ?? PADRAO_EMPRESA.campo };
}

/** A escolha pessoal gravada (só a do próprio usuário). Sem linha = {} ("usar o padrão da empresa"). */
export async function preferenciaInicioDoUsuario(usuarioId: string): Promise<PreferenciaInicio> {
  const p = await prisma.preferenciaUsuario.findUnique({
    where: { usuarioId_chave: { usuarioId, chave: CHAVE_PREFERENCIA_INICIO } },
    select: { valor: true },
  });
  return p ? lerPreferenciaInicio(p.valor) : {};
}

export type UsuarioDaSessao = QuemInicia & { id: string; empresaId: string };

/** Tudo o que a decisão precisa, lido do banco (empresa, preferência e módulos — os três da sessão). */
export async function resolverTelaInicialDoUsuario(u: UsuarioDaSessao): Promise<TelaInicialResolvida> {
  const [empresa, preferencia, desligados] = await Promise.all([
    telaInicialDaEmpresa(u.empresaId),
    preferenciaInicioDoUsuario(u.id),
    modulosDesligados(u.empresaId),
  ]);
  return resolverTelaInicial({ quem: u, empresa, preferencia, desligados });
}

/**
 * O endereço para onde a pessoa vai ao entrar. Se a leitura falhar (banco instável), a tela de SEMPRE:
 * um problema aqui nunca pode impedir ninguém de entrar no sistema.
 */
export async function rotaInicialDoUsuario(u: UsuarioDaSessao): Promise<string> {
  try {
    const tela = await resolverTelaInicialDoUsuario(u);
    if (tela.origem !== "usuario" && tela.contexto === "escritorio" && pode(u.permissoes, "configuracoes", "gerenciar", u.role ?? undefined)) {
      // Empresa nova: o Início enquanto houver passo por fazer (a primeira OS não encerra os Primeiros passos). Fechou o
      // cartão, terminou ou a empresa trocou a tela inicial (a de fábrica é a Agenda): vale essa
      const deFabrica = tela.origem === "sempre" || tela.id === "calendario";
      if (await empresaComecouAgora(u.empresaId)) return deFabrica && (await carregarPrimeirosPassos(u)) ? ROTA_PRIMEIROS_PASSOS : tela.rota;
      if (await implantacaoPrimeiro(u)) return HREF_IMPLANTACAO;
    }
    return tela.rota;
  } catch {
    return rotaDeSempre(u);
  }
}

/**
 * QA-05: empresa que está começando entra na Implantação, não numa agenda vazia. Vale só para quem configura a empresa
 * (Configurações › Gerenciar), sem tela inicial própria escolhida, enquanto a implantação não terminou E a empresa
 * ainda não abriu nenhuma OS — a empresa que já trabalha no Frivo continua abrindo onde sempre abriu.
 */
export async function implantacaoPrimeiro(u: UsuarioDaSessao): Promise<boolean> {
  if (!pode(u.permissoes, "configuracoes", "gerenciar", u.role ?? undefined)) return false;
  const jaTemOs = await prisma.ordemServico.findFirst({ where: { empresaId: u.empresaId }, select: { id: true } });
  if (jaTemOs) return false;
  const { progresso } = await carregarImplantacao(u.empresaId);
  return !progresso.completa;
}

/* ───────── a preferência pessoal (GET/PUT /api/preferencias/inicio) ───────── */

/** O que o Perfil mostra: a escolha gravada, as opções que a pessoa pode ver e o que "o padrão da empresa" abre para ela. */
export interface VisaoPreferenciaInicio {
  chave: typeof CHAVE_PREFERENCIA_INICIO;
  valor: PreferenciaInicio;
  contexto: ContextoInicio;
  opcoes: { id: string; rotulo: string; descricao: string }[];
  /** A tela que abre com "Usar o padrão da empresa" (a da empresa, ou a de sempre se ela não pode ver a da empresa) */
  padraoEmpresa: { id: string; rotulo: string };
}

export async function visaoPreferenciaInicio(u: UsuarioDaSessao, gravada?: PreferenciaInicio): Promise<VisaoPreferenciaInicio> {
  const [empresa, valor, desligados] = await Promise.all([
    telaInicialDaEmpresa(u.empresaId),
    gravada ? Promise.resolve(gravada) : preferenciaInicioDoUsuario(u.id),
    modulosDesligados(u.empresaId),
  ]);
  const contexto = contextoDoUsuario(u);
  const padrao = resolverTelaInicial({ quem: u, empresa, preferencia: null, desligados, contexto });
  return {
    chave: CHAVE_PREFERENCIA_INICIO,
    valor,
    contexto,
    opcoes: opcoesVisiveis(contexto, u, desligados).map(({ id, rotulo, descricao }) => ({ id, rotulo, descricao })),
    padraoEmpresa: { id: padrao.id, rotulo: rotuloTelaInicial(contexto, padrao.id) },
  };
}

export type ResultadoPreferenciaInicio = { ok: true; valor: PreferenciaInicio } | { ok: false; erro: string };

/**
 * Grava a escolha da PRÓPRIA pessoa (a linha é sempre a do usuarioId da sessão). Só aceita tela do catálogo
 * (o schema já recusou o resto) que ela pode ver; null volta ao padrão da empresa. Sem escolha nenhuma, a linha sai.
 */
export async function gravarPreferenciaInicio(u: UsuarioDaSessao, alt: AlteracaoPreferenciaInicio): Promise<ResultadoPreferenciaInicio> {
  const desligados = await modulosDesligados(u.empresaId);
  for (const c of CONTEXTOS_INICIO) {
    const id = alt[c];
    if (!id) continue;
    if (!opcoesVisiveis(c, u, desligados).some((o) => o.id === id)) {
      return { ok: false, erro: `${rotuloTelaInicial(c, id)} não está disponível para o seu perfil de acesso.` };
    }
  }
  const valor = aplicarPreferenciaInicio(await preferenciaInicioDoUsuario(u.id), alt);
  const chave = { usuarioId_chave: { usuarioId: u.id, chave: CHAVE_PREFERENCIA_INICIO } };
  if (Object.keys(valor).length === 0) {
    await prisma.preferenciaUsuario.deleteMany({ where: { usuarioId: u.id, chave: CHAVE_PREFERENCIA_INICIO } });
  } else {
    await prisma.preferenciaUsuario.upsert({
      where: chave,
      create: { usuarioId: u.id, chave: CHAVE_PREFERENCIA_INICIO, valor: { ...valor } },
      update: { valor: { ...valor } },
    });
  }
  return { ok: true, valor };
}
