/**
 * TELA INICIAL (anotações 02/12) — o ÚNICO lugar que decide o que abre primeiro quando alguém entra no Frivo.
 * Arquivo puro (sem banco, sem React): o servidor (lib/inicio/servidor), as rotas, as telas e os testes usam o mesmo.
 *
 * Dois contextos, decididos pelo papel/permissões da pessoa (não pelo aparelho):
 *  - "campo": quem está no modo técnico (lib/tecnico/modo › emModoTecnico) — o app de campo;
 *  - "escritorio": todo o resto (inclusive quem abre o sistema pelo celular).
 *
 * A ordem da decisão: a escolha PESSOAL (Meu perfil › Preferências) → o padrão da EMPRESA (Configurações › Tela
 * inicial) → a tela de sempre (/dashboard no escritório, Meu dia no app). Cada passo só vale se a pessoa pode ver a
 * tela (permissão do perfil e módulo ligado na empresa); senão passa para o seguinte. Nada aqui é fixo por empresa.
 */
import { z } from "zod";
import { PRESETS, permissoesExcedentes, pode, type Acao, type Permissoes } from "@/lib/permissoes";
import { empresaTemModulo, type ModulosDesligados } from "@/lib/modulos/catalogo";
import { ROTA_TECNICO, ehTecnicoPuro, emModoTecnico, type UsuarioModo } from "@/lib/tecnico/modo";

export { ROTA_INICIO } from "./rota";

export type ContextoInicio = "escritorio" | "campo";
export const CONTEXTOS_INICIO: readonly ContextoInicio[] = ["escritorio", "campo"];

export interface OpcaoTelaInicial {
  /** Identificador gravado no banco (configuracoes.tela_inicial_* e a preferência pessoal). NUNCA muda. */
  id: string;
  rotulo: string;
  /** Uma linha do que a pessoa vê ao entrar */
  descricao: string;
  rota: string;
  /** A permissão que a tela pede (sem ela, qualquer pessoa logada vê). É a mesma que o portão/página confere. */
  permissao?: [modulo: string, acao: Acao];
  /** Pede TAMBÉM esta permissão (a Agenda mostra as OS: OS › Visualizar) */
  juntoCom?: [modulo: string, acao: Acao];
  /** Basta UMA destas permissões: a tela serve vários assuntos (o Frivo IA responde de OS, clientes, financeiro…) */
  algumaPermissao?: [modulo: string, acao: Acao][];
  /** O módulo do catálogo (lib/modulos) dono da tela: desligado na empresa, a opção some e ninguém cai nela */
  modulo?: string;
}

/** O CATÁLOGO das telas que podem abrir primeiro — um lugar só (tela da empresa, Perfil, rota e testes leem daqui). */
export const OPCOES_TELA_INICIAL: Record<ContextoInicio, readonly OpcaoTelaInicial[]> = {
  escritorio: [
    { id: "calendario", rotulo: "Agenda", descricao: "As OS e visitas no tempo", rota: "/calendario", permissao: ["calendario", "visualizar"], juntoCom: ["ordens", "visualizar"], modulo: "calendario" },
    { id: "dashboard", rotulo: "Painel", descricao: "Os números e os blocos do dia", rota: "/dashboard", modulo: "dashboard" },
    { id: "pendencias", rotulo: "Pendências", descricao: "O que precisa de ação hoje", rota: "/pendencias" },
    { id: "ordens", rotulo: "Ordens de serviço", descricao: "A lista de OS", rota: "/ordens", permissao: ["ordens", "visualizar"], modulo: "ordens" },
    { id: "estoque", rotulo: "Situação de estoque", descricao: "Saldo e custo de cada produto", rota: "/estoque", permissao: ["estoque", "visualizar"], modulo: "estoque" },
    { id: "financeiro", rotulo: "Financeiro", descricao: "A visão geral do financeiro", rota: "/financeiro", permissao: ["financeiro", "visualizar"], modulo: "financeiro" },
    // Fase 1 do Frivo IA: só com o módulo ligado na empresa e algum assunto que a IA consulta para o perfil (os mesmos
    // módulos que as ferramentas pedem, lib/ia/ferramentas › exige; o teste frivo-ia confere que batem)
    {
      id: "frivo-ia", rotulo: "Frivo IA", descricao: "As perguntas do dia, respondidas com os dados do sistema", rota: "/frivo-ia", modulo: "frivoIa",
      algumaPermissao: [["ordens", "visualizar"], ["clientes", "visualizar"], ["equipamentos", "visualizar"], ["contratos", "visualizar"], ["financeiro", "visualizar"], ["pmoc", "visualizar"]],
    },
  ],
  campo: [
    { id: "meu-dia", rotulo: "Meu dia", descricao: "As OS de hoje, na ordem do dia", rota: ROTA_TECNICO, permissao: ["ordens", "visualizar"] },
    { id: "agenda", rotulo: "Agenda", descricao: "As visitas dos próximos dias", rota: `${ROTA_TECNICO}?ver=agenda`, permissao: ["ordens", "visualizar"] },
  ],
};

/** O padrão de quem nunca mexeu (é o DEFAULT das colunas em `configuracoes`): Calendário no escritório, Meu dia no app. */
export const PADRAO_EMPRESA: Record<ContextoInicio, string> = { escritorio: "calendario", campo: "meu-dia" };

/** A tela de SEMPRE (a de antes desta leva): onde cai quem não pode ver nem a sua escolha nem a da empresa. */
export const TELA_DE_SEMPRE: Record<ContextoInicio, string> = { escritorio: "dashboard", campo: "meu-dia" };

const ids = (c: ContextoInicio) => OPCOES_TELA_INICIAL[c].map((o) => o.id) as [string, ...string[]];

export const opcaoTelaInicial = (contexto: ContextoInicio, id: string | null | undefined): OpcaoTelaInicial | null =>
  (id && OPCOES_TELA_INICIAL[contexto].find((o) => o.id === id)) || null;

export const rotuloTelaInicial = (contexto: ContextoInicio, id: string | null | undefined): string =>
  opcaoTelaInicial(contexto, id)?.rotulo ?? "";

/** Quem entra: o que importa para decidir (papel, permissões e, no app, o vínculo com um técnico). */
export type QuemInicia = UsuarioModo & { role?: string | null; permissoes?: Permissoes | null };

/**
 * O perfil padrão de Técnico (as permissões dele, nem mais nem menos) sem ficha de técnico ligada ao login: entra no
 * app, que mostra o aviso "não está ligado a um colaborador ativo" com o porquê. Antes caía na Agenda do escritório, sem
 * explicação. Um perfil só de consulta (menos que o de Técnico) segue no escritório.
 */
export const tecnicoSemFicha = (u: QuemInicia | null | undefined): boolean =>
  !!u && !u.tecnicoId && u.role !== "TECNICO" && ehTecnicoPuro(u.role, u.permissoes)
  && permissoesExcedentes(u.permissoes, PRESETS.TECNICO).length === 0;

/** Escritório ou app de campo? É o modo técnico (o mesmo que trava o técnico no app), não o aparelho. */
export const contextoDoUsuario = (u: QuemInicia | null | undefined): ContextoInicio => (emModoTecnico(u) || tecnicoSemFicha(u) ? "campo" : "escritorio");

/** A pessoa pode abrir esta tela? (permissão do perfil e módulo ligado na empresa) */
export function podeVerOpcao(o: OpcaoTelaInicial, quem: QuemInicia | null | undefined, desligados?: ModulosDesligados | null): boolean {
  if (o.modulo && !empresaTemModulo(desligados, o.modulo)) return false;
  if (o.algumaPermissao && !o.algumaPermissao.some(([m, a]) => pode(quem?.permissoes, m, a, quem?.role ?? undefined))) return false;
  if (o.juntoCom && !pode(quem?.permissoes, o.juntoCom[0], o.juntoCom[1], quem?.role ?? undefined)) return false;
  if (!o.permissao) return true;
  return pode(quem?.permissoes, o.permissao[0], o.permissao[1], quem?.role ?? undefined);
}

/** As opções que esta pessoa pode escolher (o Perfil só mostra estas; o servidor só aceita estas). */
export function opcoesVisiveis(contexto: ContextoInicio, quem: QuemInicia | null | undefined, desligados?: ModulosDesligados | null): OpcaoTelaInicial[] {
  return OPCOES_TELA_INICIAL[contexto].filter((o) => podeVerOpcao(o, quem, desligados));
}

/* ───────── o que fica gravado ───────── */

/** A escolha da empresa (as duas colunas de `configuracoes`). Ausente/torta = o padrão. */
export interface TelaInicialEmpresa { escritorio?: string | null; campo?: string | null }

/** A escolha pessoal (PreferenciaUsuario, chave "inicio"): ausente = "usar o padrão da empresa". */
export interface PreferenciaInicio { escritorio?: string; campo?: string }

export const CHAVE_PREFERENCIA_INICIO = "inicio";

/** O PUT da empresa: as duas telas, só do catálogo. */
export const configTelaInicialSchema = z.object({
  escritorio: z.enum(ids("escritorio"), { errorMap: () => ({ message: "Escolha uma tela do escritório da lista." }) }),
  campo: z.enum(ids("campo"), { errorMap: () => ({ message: "Escolha uma tela do app do colaborador da lista." }) }),
}).strict();

/** O PUT da preferência pessoal: só o que muda; null = voltar ao padrão da empresa. */
export const alteracaoPreferenciaInicioSchema = z.object({
  escritorio: z.enum(ids("escritorio"), { errorMap: () => ({ message: "Escolha uma tela da lista." }) }).nullable().optional(),
  campo: z.enum(ids("campo"), { errorMap: () => ({ message: "Escolha uma tela da lista." }) }).nullable().optional(),
}).strict().refine((v) => v.escritorio !== undefined || v.campo !== undefined, { message: "Escolha uma tela da lista." });

export type AlteracaoPreferenciaInicio = z.infer<typeof alteracaoPreferenciaInicioSchema>;

/** Lê o que veio do banco sem confiar: id que não está no catálogo some (vira "usar o padrão da empresa"). */
export function lerPreferenciaInicio(valor: unknown): PreferenciaInicio {
  const v = valor && typeof valor === "object" && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {};
  const p: PreferenciaInicio = {};
  for (const c of CONTEXTOS_INICIO) {
    const id = v[c];
    if (typeof id === "string" && opcaoTelaInicial(c, id)) p[c] = id;
  }
  return p;
}

/** Aplica a alteração do PUT sobre o que estava gravado (null apaga a escolha daquele contexto). */
export function aplicarPreferenciaInicio(atual: PreferenciaInicio, alt: AlteracaoPreferenciaInicio): PreferenciaInicio {
  const novo: PreferenciaInicio = { ...atual };
  for (const c of CONTEXTOS_INICIO) {
    if (alt[c] === null) delete novo[c];
    else if (alt[c] !== undefined) novo[c] = alt[c]!;
  }
  return novo;
}

/* ───────── a decisão ───────── */

export interface EntradaTelaInicial {
  quem: QuemInicia | null | undefined;
  /** A escolha da empresa; null = a empresa nunca gravou (vale o padrão) */
  empresa: TelaInicialEmpresa | null | undefined;
  /** A escolha pessoal; null = usa o padrão da empresa */
  preferencia: PreferenciaInicio | null | undefined;
  /** Os módulos que a empresa desligou (lib/modulos/servidor › modulosDesligados) */
  desligados?: ModulosDesligados | null;
  /** Força o contexto (padrão: o modo técnico da pessoa decide) */
  contexto?: ContextoInicio;
}

export interface TelaInicialResolvida {
  contexto: ContextoInicio;
  id: string;
  rota: string;
  /** De onde veio: a escolha da pessoa, a da empresa, ou a tela de sempre (nenhuma das duas pôde valer) */
  origem: "usuario" | "empresa" | "sempre";
}

/** A tela inicial de uma pessoa. Sempre devolve uma tela que ela pode abrir (ou a de sempre). */
export function resolverTelaInicial(e: EntradaTelaInicial): TelaInicialResolvida {
  const contexto = e.contexto ?? contextoDoUsuario(e.quem);
  const vale = (id: string | null | undefined) => {
    const o = opcaoTelaInicial(contexto, id);
    return o && podeVerOpcao(o, e.quem, e.desligados) ? o : null;
  };
  const daPessoa = vale(e.preferencia?.[contexto]);
  if (daPessoa) return { contexto, id: daPessoa.id, rota: daPessoa.rota, origem: "usuario" };
  // Empresa sem a linha (ou com um id que saiu do catálogo): o padrão, como o DEFAULT da coluna
  const escolhaEmpresa = e.empresa?.[contexto] ?? PADRAO_EMPRESA[contexto];
  const daEmpresa = vale(escolhaEmpresa);
  if (daEmpresa) return { contexto, id: daEmpresa.id, rota: daEmpresa.rota, origem: "empresa" };
  const sempre = opcaoTelaInicial(contexto, TELA_DE_SEMPRE[contexto])!;
  return { contexto, id: sempre.id, rota: sempre.rota, origem: "sempre" };
}

/** A tela de antes desta leva (sem ler banco): é o que vale se a leitura da empresa ou da preferência falhar. */
export const rotaDeSempre = (quem: QuemInicia | null | undefined): string =>
  opcaoTelaInicial(contextoDoUsuario(quem), TELA_DE_SEMPRE[contextoDoUsuario(quem)])!.rota;
