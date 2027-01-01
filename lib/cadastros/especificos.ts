import { mesmoNome } from "@/lib/busca-sem-acento";
import { garantirLocalPrincipal, saldosPorLocal } from "@/lib/estoque/locais-server";
import { chaveSigla, UNIDADES_PADRAO } from "@/lib/estoque/unidades-medida";
import { garantirUnidades, produtosComUnidade } from "@/lib/estoque/unidades-medida-server";
import type { Prisma } from "@prisma/client";
import { NOME_CAIXA } from "@/lib/empresa/padroes-financeiros";
import { PRIMEIROS_PASSOS_DESDE } from "@/lib/implantacao/primeiros-passos";
import { erroVigencia } from "@/lib/precos/tabela-vigente";
import { erroDasConversoes, type ConversaoCompra } from "@/lib/produtos/conversao-compra";
import { prisma } from "@/lib/prisma";
import { conferirVaga } from "@/lib/assinatura/plano-da-empresa";
import { espelharChecklistDaEmpresa, espelharChecklistDoTipo } from "@/lib/formularios/checklist-novo";
import { erroDosMetrosDoKit } from "@/lib/orcamentos/metros-linha";
import { erroUnidadeUso, type ProdutoComUso } from "@/lib/estoque/unidade-uso";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { ErroEstoque, movimentar } from "@/lib/estoque/servidor";
import { limparSku, OBS_QUANTIDADE_INICIAL } from "@/lib/produtos/codigo";
import { colisaoDeSku, erroSkuRepetido } from "@/lib/produtos/codigo-server";
import type { FormatoProduto } from "@/lib/produtos/formato";
import { FIXOS_DO_KIT, garantirProdutosDosKits, sincronizarProdutoDoKit } from "@/lib/produtos/kit-server";
import type { EntradaVariacoes } from "@/lib/produtos/variacao";
import { ErroVariacao, salvarVariacoes } from "@/lib/produtos/variacao-server";
import { pode, permissoesDoUsuario, permissoesExcedentes, soModulosConhecidos, type Permissoes } from "@/lib/permissoes";
import { REGIME_LABEL, type Regime } from "@/lib/folha/calculo";
import { garantirModelosPadrao } from "@/lib/folha/server";
import { ErroRefEmpresa, validarRefEmpresa, validarRefsEmpresa } from "@/lib/ref-empresa";
import { hojeBR } from "@/lib/periodo";
import { errosDaConta, ehTipoConta, limparParaTipo, type DadosConta } from "@/lib/financeiro/contas-financeiras";
import { calcularValorFinalTabela } from "@/lib/tabela-preco-helpers";
import { formatarMoeda } from "@/lib/utils";
import { juntarItens } from "@/lib/precos/juntar-itens";
import { travarTabela } from "@/lib/precos/reajuste-tabela-server";
import { senhaInicialAleatoria } from "@/lib/usuarios/convite";
import { criarConvite, estadoDoConvite } from "@/lib/acesso/convite-acesso";
import { trocasPendentes } from "@/lib/acesso/troca-email";
import { situacaoDoAcesso } from "@/lib/acesso/convite-estado";
import { emailDeLoginEmUso, MSG_EMAIL_LOGIN_EM_USO } from "@/lib/acesso/email-unico";
import { LIMITE_CONTADORES, MSG_LIMITE_CONTADORES } from "@/lib/contador/acessos";
import { contadoresComVaga, haVagaDeContador, travarVagasDeContador } from "@/lib/contador/acessos-server";

/** Trocar o tipo do perfil para Contador quando os usuários dele passariam do limite */
export const msgPerfilPassaDoLimite = (usam: number) =>
  `${usam === 1 ? "1 usuário ativo usa" : `${usam} usuários ativos usam`} este perfil. Como Contador, a empresa passaria do limite de ${LIMITE_CONTADORES} contadores com acesso. Troque o perfil desses usuários antes.`;
import { CADASTROS, type EntidadeCadastro } from "@/lib/cadastros/registro";
import { criarUmPorVez, erroNomeRepetido } from "@/lib/cadastros/nome-repetido";
import { AVISO_CENTRO_DO_REEMBOLSO, admissoesComCargo, centroSemChave, comissoesComCargo, modeloNaAdmissao } from "@/lib/cadastros/uso-sem-chave";
import { MSG_MODELO_NA_FILA, motivoForaDaFila, type ModeloParaFila } from "@/lib/admissao/fila";
import { vinculosDoRegistro } from "@/lib/cadastros/vinculos";
import { normalizarCodigoServico } from "@/lib/cadastros/codigos";
import { colisaoDeCodigo, criarProdutoComCodigo, criarServicoComCodigo, servicoComCodigo } from "@/lib/cadastros/codigos-server";
import { motivoRetencaoServicoInvalida, type RetencoesDoServico } from "@/lib/financeiro/retencoes";
import { categoriaProdutoComNome, garantirCategoriasProdutoPadrao } from "@/lib/estoque/categoria-server";
import { custoDoKit } from "@/lib/estoque/composicao";
import { kitMaterialComNome, montarItensKit, montarMateriaisServico } from "@/lib/estoque/composicao-server";
import { montarMaterialEquipamento } from "@/lib/execucao/material-padrao";
import { materiaisAoConcluirPadrao } from "@/lib/tecnico/materiais-concluir";
import { feriadosNacionais } from "@/lib/dias-uteis";
import { custosMedios } from "@/lib/estoque/custo";
import { custosDeReferencia } from "@/lib/estoque/custo-referencia";
import { bancoDoCodigo } from "@/lib/financeiro/bancos";
import { ERRO_FORA_DA_TABELA } from "@/lib/nfse/nbs";
import { nbsNaTabela } from "@/lib/nfse/nbs-server";
import { dadosDasContas } from "@/lib/financeiro/contas-bancarias-server";

/** NBS que não está na tabela oficial (o registro já conferiu o formato; a tabela é grande e fica só no servidor) */
const nbsInvalida = (v: unknown) => typeof v === "string" && !nbsNaTabela(v);

/**
 * Regras ESPECÍFICAS de alguns cadastros padronizados (perfis de acesso, modelos de encargos,
 * usuários). A rota genérica continua fazendo o comum (sessão, permissão por ação, schema estrito,
 * empresa da sessão); aqui ficam as travas de negócio e de segurança:
 *  - `criar`/`editar`: gravação própria (anti-autopromoção, nome único, padrão único…);
 *  - `bloqueioAtivo`: o que IMPEDE inativar/reativar — usado pela rota, pelo modal de impacto e
 *    pelas ações em massa (a trava nunca é pulada);
 *  - `impacto`: o que avisar antes de inativar.
 */

/** Quem está agindo (vem da sessão). */
export interface Ator {
  id: string;
  nome: string;
  empresaId: string;
  role?: string;
  permissoes: Permissoes;
  /** Origem do site (para links de convite) */
  baseUrl?: string;
}

export type Registro = Record<string, unknown> & { id: string };
/** `campos` (ERRO NO CAMPO): em qual campo do formulário o erro mora — a tela marca o campo certo */
export type Gravacao = { ok: true; item: Record<string, unknown> } | { ok: false; status: number; erro: string; campos?: Record<string, string> };
/** `doProprio`: parte do cadastro (o checklist do tipo): aparece ao inativar, mas não impede excluir */
export interface ImpactoEspecifico { usos: { rotulo: string; total: number; doProprio?: boolean }[]; avisos: string[] }

export interface RegrasCadastro {
  antesDeListar?: (empresaId: string) => Promise<void>;
  /** Depois de listar (lista paginada): acrescenta dados calculados às linhas (ex.: custo de referência do kit) */
  enriquecer?: (itens: Registro[], empresaId: string) => Promise<Registro[]>;
  criar?: (dados: Record<string, unknown>, ator: Ator) => Promise<Gravacao>;
  editar?: (existente: Registro, dados: Record<string, unknown>, ator: Ator) => Promise<Gravacao>;
  /** Motivo que impede ESTA alteração no cadastro sem gravação própria; null = pode */
  bloqueioEditar?: (existente: Registro, dados: Record<string, unknown>) => Promise<string | null>;
  /** Motivo que impede inativar (ativo=false) ou reativar (ativo=true); null = pode. */
  bloqueioAtivo?: (registro: Registro, ativo: boolean, ator: Pick<Ator, "id" | "empresaId" | "role" | "permissoes">) => Promise<string | null>;
  /** Motivo que impede EXCLUIR de vez, além do que impede inativar e de estar em uso; null = pode */
  bloqueioExcluir?: (registro: Registro) => string | null;
  impacto?: (registro: Registro, empresaId: string) => Promise<ImpactoEspecifico>;
  /** Depois de inativar ou reativar (na tela, na rota ou em lote): o que acompanha o registro */
  depoisDoAtivo?: (registro: Registro, ativo: boolean) => Promise<void>;
  /** Exclui o registro com o que é dele, na mesma transação (vazio = só a linha) */
  excluir?: (registro: Registro) => Promise<void>;
  /** Mais usos que impedem excluir, além das chaves que apontam para o registro */
  usosDoPar?: (registro: Registro) => Promise<{ rotulo: string; total: number }[]>;
}

/** `campo`: o campo do formulário a que o erro pertence (nome repetido → "nome", código → "codigo") */
const falha = (status: number, erro: string, campo?: string): Gravacao => ({ ok: false, status, erro, ...(campo ? { campos: { [campo]: erro } } : {}) });
const pl = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
/** Cria com o nome conferido de novo na vez deste envio (os cadastros de lib/cadastros/nome-repetido) */
const umPorVez = <T>(entidade: EntidadeCadastro, dados: Record<string, unknown>, ator: Pick<Ator, "empresaId">, criar: (tx: Prisma.TransactionClient) => Promise<T>) =>
  criarUmPorVez(entidade, ator.empresaId, (tx) => erroNomeRepetido(CADASTROS[entidade], ator.empresaId, dados, undefined, tx), criar);
const nomes = (xs: { nome: string }[], max = 5) =>
  xs.slice(0, max).map((x) => x.nome).join(", ") + (xs.length > max ? ` e mais ${xs.length - max}` : "");
const admin = (a: { role?: string }) => a.role === "ADMIN";
const excede = (ator: { permissoes: Permissoes; role?: string }, alvo: unknown) =>
  permissoesExcedentes(ator.permissoes, (alvo ?? {}) as Permissoes, ator.role).length > 0;

/* ───────────────────────── Perfis de acesso ───────────────────────── */
/** Ao gravar, a chave de módulo que não existe mais (ex.: "licitacoes") não é regravada — o banco não é varrido. */
const semModuloFantasma = (dados: Record<string, unknown>) =>
  dados.permissoes && typeof dados.permissoes === "object"
    ? { ...dados, permissoes: soModulosConhecidos(dados.permissoes as Permissoes) }
    : dados;
const perfis: RegrasCadastro = {
  async criar(dados, ator) {
    // Ninguém cria perfil com acessos que ele mesmo não tem (autopromoção)
    if (excede(ator, dados.permissoes)) return falha(403, "O perfil não pode ter mais acessos que o próprio usuário. Fale com o administrador.");
    const item = await umPorVez("perfis-acesso", dados, ator, (tx) => tx.perfilAcesso.create({ data: { ...(semModuloFantasma(dados) as any), empresaId: ator.empresaId, ativo: true, padraoSistema: false } }));
    return { ok: true, item };
  },
  async editar(existente, dados, ator) {
    if (!admin(ator)) {
      const meu = await prisma.usuario.findUnique({ where: { id: ator.id }, select: { perfilAcessoId: true } });
      if (meu?.perfilAcessoId === existente.id) return falha(403, "O próprio perfil de acesso não pode ser alterado. Fale com outro administrador.");
      if (excede(ator, existente.permissoes)) return falha(403, "Este perfil tem acessos além dos do usuário atual; só um administrador pode alterá-lo.");
      if (dados.permissoes !== undefined && excede(ator, dados.permissoes)) return falha(403, "O perfil não pode ter mais acessos que o próprio usuário. Fale com o administrador.");
    }
    // Acesso e contador: virar Contador transforma em contador quem já usa o perfil. O limite (2 com acesso) vale
    // também por aqui, com a mesma trava do convite (dois pedidos ao mesmo tempo não passam juntos do limite)
    const viraContador = dados.tipo === "CONTADOR" && existente.tipo !== "CONTADOR";
    const r = await prisma.$transaction(async (tx) => {
      if (viraContador) {
        await travarVagasDeContador(tx, ator.empresaId);
        const usam = await tx.usuario.count({ where: { empresaId: ator.empresaId, perfilAcessoId: String(existente.id), ativo: true } });
        if (usam && (await contadoresComVaga(ator.empresaId, tx)) + usam > LIMITE_CONTADORES) return { usam };
      }
      return { item: await tx.perfilAcesso.update({ where: { id: existente.id }, data: semModuloFantasma(dados) as any }) };
    });
    if (!r.item) return falha(409, msgPerfilPassaDoLimite(r.usam ?? 0), "tipo");
    return { ok: true, item: r.item };
  },
  async bloqueioAtivo(p, ativo, ator) {
    if (!ativo && p.padraoSistema) return "É um perfil padrão do sistema: não pode ser inativado.";
    if (!ativo) {
      const meu = await prisma.usuario.findUnique({ where: { id: ator.id }, select: { perfilAcessoId: true } });
      if (meu?.perfilAcessoId === p.id) return "É o seu próprio perfil de acesso: inativá-lo tiraria o seu acesso. Peça a outro administrador.";
    }
    if (!admin(ator) && excede(ator, p.permissoes))
      return `Este perfil tem acessos além dos do usuário atual; só um administrador pode ${ativo ? "reativá-lo" : "inativá-lo"}.`;
    return null;
  },
  async impacto(p, empresaId) {
    const [usuarios, colaboradores] = await Promise.all([
      prisma.usuario.findMany({ where: { empresaId, perfilAcessoId: p.id, ativo: true }, select: { nome: true, role: true }, orderBy: { nome: "asc" } }),
      prisma.tecnico.count({ where: { empresaId, perfilAcessoId: p.id, ativo: true } }),
    ]);
    // ADMIN tem acesso total sem depender do perfil: só os demais perdem o acesso
    const perdem = usuarios.filter((u) => u.role !== "ADMIN");
    const avisos: string[] = [];
    if (perdem.length) {
      const quem = `${pl(perdem.length, "usuário ativo usa", "usuários ativos usam")} este perfil (${nomes(perdem)})`;
      avisos.push(`${quem}. Ao inativar, perde${perdem.length === 1 ? "" : "m"} o acesso na próxima tela, até receber outro perfil.`);
    }
    if (colaboradores) avisos.push(`${pl(colaboradores, "colaborador está ligado", "colaboradores estão ligados")} a este perfil no cadastro.`);
    return {
      usos: [{ rotulo: pl(usuarios.length, "usuário ativo", "usuários ativos"), total: usuarios.length }, { rotulo: pl(colaboradores, "colaborador", "colaboradores"), total: colaboradores }],
      avisos,
    };
  },
};

/* ───────────────────────── Modelos de encargos ───────────────────────── */
const modelos: RegrasCadastro = {
  antesDeListar: async (empresaId) => { await garantirModelosPadrao(empresaId); },
  async criar(dados, ator) {
    const d = dados as { nome: string; regime: Regime; padrao: boolean; itens: unknown };
    if (await prisma.modeloEncargos.findFirst({ where: { empresaId: ator.empresaId, nome: d.nome }, select: { id: true } }))
      return falha(409, "Já existe um modelo com esse nome. Use outro nome.", "nome");
    const item = await prisma.$transaction(async (tx) => {
      // Um padrão por regime
      if (d.padrao) await tx.modeloEncargos.updateMany({ where: { empresaId: ator.empresaId, regime: d.regime }, data: { padrao: false } });
      return tx.modeloEncargos.create({ data: { empresaId: ator.empresaId, nome: d.nome, regime: d.regime, padrao: d.padrao, itens: d.itens as any, ativo: true } });
    });
    return { ok: true, item };
  },
  async editar(existente, dados, ator) {
    const empresaId = ator.empresaId;
    const d = dados as { nome?: string; regime?: Regime; padrao?: boolean; itens?: unknown };
    if (d.nome !== undefined && d.nome !== existente.nome
      && await prisma.modeloEncargos.findFirst({ where: { empresaId, nome: d.nome, id: { not: existente.id } }, select: { id: true } }))
      return falha(409, "Já existe um modelo com esse nome. Use outro nome.", "nome");
    if (d.regime !== undefined && d.regime !== existente.regime && await prisma.colaboradorFolha.count({ where: { empresaId, modeloEncargosId: existente.id } }))
      return falha(409, "Modelo em uso por colaboradores: o tipo de contrato não pode mudar.");
    // Caçada PC5-2: quem não escolheu modelo usa o padrão do tipo dele e ficaria sem encargos (a mesma trava de inativar)
    if (d.regime !== undefined && d.regime !== existente.regime && existente.padrao) {
      const atual = REGIME_LABEL[existente.regime as Regime] ?? existente.regime;
      return falha(409, `Modelo padrão de ${atual}: defina outro padrão antes de mudar o tipo de contrato.`, "regime");
    }
    if (d.padrao && !existente.ativo) return falha(400, "Reative o modelo antes de torná-lo o padrão.");
    const regime = (d.regime ?? existente.regime) as Regime;
    const item = await prisma.$transaction(async (tx) => {
      if (d.padrao) await tx.modeloEncargos.updateMany({ where: { empresaId, regime, id: { not: existente.id } }, data: { padrao: false } });
      return tx.modeloEncargos.update({ where: { id: existente.id }, data: d as any });
    });
    return { ok: true, item };
  },
  async bloqueioAtivo(m, ativo) {
    // Sem padrão ativo, quem não escolheu modelo ficaria sem encargos: troque o padrão antes
    if (!ativo && m.padrao)
      return `Modelo padrão de ${REGIME_LABEL[m.regime as Regime] ?? m.regime}: defina outro padrão antes de inativar.`;
    return null;
  },
  async impacto(m, empresaId) {
    const [usando, padrao] = await Promise.all([
      prisma.colaboradorFolha.findMany({
        where: { empresaId, modeloEncargosId: m.id, colaborador: { ativo: true } },
        select: { colaborador: { select: { nome: true } } },
      }),
      prisma.modeloEncargos.findFirst({ where: { empresaId, regime: m.regime as Regime, padrao: true, ativo: true, id: { not: m.id } }, select: { nome: true } }),
    ]);
    const avisos = usando.length
      ? [`${pl(usando.length, "colaborador ativo usa", "colaboradores ativos usam")} este modelo (${nomes(usando.map((u) => u.colaborador))}). Ao inativar, o custo ${usando.length === 1 ? "dele" : "deles"} passa a ser calculado pelo padrão do tipo de contrato${padrao ? ` (“${padrao.nome}”)` : ""}. Os meses já fechados não mudam.`]
      : [];
    return { usos: [{ rotulo: pl(usando.length, "colaborador ativo", "colaboradores ativos"), total: usando.length }], avisos };
  },
};

/* ───────────────────────── Usuários ───────────────────────── */
/** Acessos efetivos do usuário (perfil ativo; ADMIN = tudo). */
async function acessosDe(usuarioId: string) {
  const u = await prisma.usuario.findUnique({ where: { id: usuarioId }, select: { role: true, perfilAcesso: { select: { ativo: true, permissoes: true } } } });
  return u ? permissoesDoUsuario(u) : {};
}

/** O login tem um perfil do tipo Contador (Acesso e contador, PR 4)? */
async function ehContador(usuarioId: string) {
  return !!(await prisma.usuario.findFirst({ where: { id: usuarioId, perfilAcesso: { tipo: "CONTADOR" } }, select: { id: true } }));
}

/** Perfil escolhido: da empresa; novo precisa estar ativo; e o ator precisa ter os acessos dele. */
async function conferirPerfil(perfilAcessoId: string | null | undefined, ator: Ator, atual?: string | null, usuarioId?: string, ocupaVaga = true): Promise<Gravacao | null> {
  if (!perfilAcessoId) return null;
  try { await validarRefEmpresa("perfilAcesso", perfilAcessoId, ator.empresaId, "Perfil de acesso", { novoAtivo: true, manter: [atual] }); }
  catch (e) { if (e instanceof ErroRefEmpresa) return falha(400, e.message); throw e; }
  if (perfilAcessoId === atual) return null;
  const perfil = await prisma.perfilAcesso.findUnique({ where: { id: perfilAcessoId }, select: { permissoes: true, tipo: true } });
  if (excede(ator, perfil?.permissoes)) return falha(403, "O perfil escolhido tem mais acessos que o próprio usuário. Escolha outro ou fale com o administrador.");
  // Acesso e contador, PR 4: no máximo 2 contadores com acesso por empresa (lib/contador/acessos), também por aqui.
  // O login inativo não ocupa vaga: ganha o perfil e só a reativação (bloqueioAtivo) confere
  if (perfil?.tipo === "CONTADOR" && ocupaVaga && !(await haVagaDeContador(ator.empresaId, prisma, usuarioId ?? undefined)))
    return falha(409, MSG_LIMITE_CONTADORES, "perfilAcessoId");
  return null;
}

const usuarios: RegrasCadastro = {
  // A situação do acesso (convite enviado / expirado / ativo…) e o novo e-mail a confirmar: uma consulta de cada para a página
  async enriquecer(itens, empresaId) {
    const [convites, trocas] = await Promise.all([
      prisma.conviteAcesso.findMany({
        where: { usuarioId: { in: itens.map((i) => i.id) } },
        select: { usuarioId: true, criadoEm: true, expiraEm: true, encerradoEm: true, encerradoMotivo: true, emailEnviado: true },
      }),
      trocasPendentes(empresaId, itens.map((i) => ({ id: i.id, email: String(i.email) }))),
    ]);
    return itens.map((u) => {
      const login = { ativo: u.ativo === true, ultimoAcesso: (u.ultimoAcesso as Date | null) ?? null };
      return { ...u, acesso: situacaoDoAcesso(login, convites.filter((c) => c.usuarioId === u.id)), trocaEmail: trocas.get(u.id) ?? null };
    });
  },
  async criar(dados, ator) {
    const d = dados as { nome: string; email: string; perfilAcessoId: string | null };
    // O login procura o e-mail em TODAS as empresas: único no Frivo inteiro (lib/acesso/email-unico)
    if (await emailDeLoginEmUso(d.email)) return falha(409, MSG_EMAIL_LOGIN_EM_USO, "email");
    const erroPerfil = await conferirPerfil(d.perfilAcessoId, ator);
    if (erroPerfil) return erroPerfil;
    // Assinatura do Frivo: o usuário de escritório novo precisa de vaga no plano (o contador tem as vagas próprias)
    const tipoPerfil = d.perfilAcessoId ? (await prisma.perfilAcesso.findUnique({ where: { id: d.perfilAcessoId }, select: { tipo: true } }))?.tipo : null;
    if (tipoPerfil !== "CONTADOR") {
      const semVaga = await conferirVaga(ator.empresaId, "usuarios");
      if (semVaga) return falha(409, semVaga);
    }
    // Nunca ADMIN por aqui: o acesso vem do perfil. Senha aleatória até o convidado definir a dele.
    const criado = await prisma.usuario.create({
      data: { empresaId: ator.empresaId, nome: d.nome, email: d.email, perfilAcessoId: d.perfilAcessoId, role: "OPERADOR", ativo: true, senha: await senhaInicialAleatoria() },
    });
    // O convite de acesso (lib/acesso/convite-acesso): e-mail com o link de uso único. A tela abre o painel de
    // acesso já com o link na memória (Copiar / WhatsApp); a senha nunca aparece.
    const r = await criarConvite({ usuario: criado, enviadoPorId: ator.id, baseUrl: ator.baseUrl ?? "", porEmail: true });
    const { senha: _senha, ...semSenha } = criado;
    const convite = r.ok ? { link: r.link, expiraEm: r.expiraEm, emailEnviado: r.emailEnviado, ...(r.erroEmail && { erroEmail: r.erroEmail }) } : null;
    return { ok: true, item: { ...semSenha, convite, acesso: await estadoDoConvite(criado) } };
  },
  async editar(existente, dados, ator) {
    const d = dados as { nome?: string; perfilAcessoId?: string | null };
    const proprio = existente.id === ator.id;
    if (!proprio && !admin(ator) && excede(ator, await acessosDe(existente.id)))
      return falha(403, "Este usuário tem acessos além dos do usuário atual; só um administrador pode alterá-lo.");
    if (d.perfilAcessoId !== undefined && (d.perfilAcessoId ?? null) !== (existente.perfilAcessoId ?? null)) {
      if (proprio) return falha(403, "Não é possível alterar o próprio perfil de acesso. Peça a outro administrador.");
      const erroPerfil = await conferirPerfil(d.perfilAcessoId, ator, existente.perfilAcessoId as string | null, existente.id as string, existente.ativo === true);
      if (erroPerfil) return erroPerfil;
    }
    const item = await prisma.usuario.update({ where: { id: existente.id }, data: d });
    return { ok: true, item };
  },
  async bloqueioAtivo(u, ativo, ator) {
    if (!ativo && u.id === ator.id) return "O próprio usuário não pode ser inativado. Fale com outro administrador.";
    if (!ativo && u.ativo && u.role === "ADMIN") {
      const admins = await prisma.usuario.count({ where: { empresaId: ator.empresaId, role: "ADMIN", ativo: true } });
      if (admins <= 1) return "É o último administrador ativo da empresa: inativá-lo deixaria a empresa sem administrador.";
    }
    if (!admin(ator) && excede(ator, await acessosDe(u.id)))
      return `Este usuário tem acessos além dos do usuário atual; só um administrador pode ${ativo ? "reativá-lo" : "inativá-lo"}.`;
    // Acesso e contador, PR 4: reativar um contador só com vaga (no máximo 2 com acesso)
    if (ativo && !u.ativo && await ehContador(String(u.id)) && !(await haVagaDeContador(ator.empresaId, prisma, String(u.id))))
      return MSG_LIMITE_CONTADORES;
    // Assinatura do Frivo: reativar um usuário de escritório ocupa vaga do plano
    if (ativo && !u.ativo && !["TECNICO", "SUPER_ADMIN"].includes(String(u.role)) && !(await ehContador(String(u.id)))) {
      const semVaga = await conferirVaga(ator.empresaId, "usuarios", 1, prisma, String(u.id));
      if (semVaga) return semVaga;
    }
    return null;
  },
  // Quem já entrou deixou registro (acessos, assinaturas, avisos): sai com Inativar, e o histórico continua com o nome
  bloqueioExcluir: (u) => (u.ultimoAcesso ? "Este usuário já acessou o sistema. Para tirar o acesso, inative." : null),
  async impacto(u, empresaId) {
    const [os, pedidos] = await Promise.all([
      prisma.ordemServico.count({ where: { empresaId, responsavelId: u.id, status: { notIn: ["CONCLUIDA", "CANCELADA"] } } }),
      prisma.pedidoCompraInterno.count({ where: { empresaId, compradorId: u.id, status: { notIn: ["ENTREGUE", "CONCLUIDO", "CANCELADO"] } } }),
    ]);
    const avisos = ["Perde o acesso na próxima tela que abrir. Nada é apagado; pode ser reativado depois."];
    if (os) avisos.push(`É responsável por ${pl(os, "OS em aberto", "OS em aberto")}: reatribua se for o caso.`);
    if (pedidos) avisos.push(`É comprador de ${pl(pedidos, "pedido de compra em aberto", "pedidos de compra em aberto")}.`);
    return { usos: [{ rotulo: pl(os, "OS em aberto", "OS em aberto"), total: os }, { rotulo: pl(pedidos, "pedido de compra", "pedidos de compra"), total: pedidos }], avisos };
  },
};

/* ───────────────────────── Tipos de equipamento ───────────────────────── */
/** Nome único entre os tipos ATIVOS (um inativo com o mesmo nome não impede: reative-o ou use outro). */
async function nomeTipoEmUso(empresaId: string, nome: string, exceto?: string, db: Pick<typeof prisma, "tipoEquipamentoCustom" | "$queryRaw"> = prisma) {
  return !!(await db.tipoEquipamentoCustom.findFirst({
    where: { empresaId, ativo: true, ...(await mesmoNome("tipoEquipamentoCustom", empresaId, nome, db)), ...(exceto && { id: { not: exceto } }) }, select: { id: true },
  }));
}

const tiposEquipamento: RegrasCadastro = {
  async criar(dados, ator) {
    const d = dados as { nome: string; descricao: string | null; icone: string | null };
    const item = await criarUmPorVez("tipos-equipamento", ator.empresaId,
      async (tx) => (await nomeTipoEmUso(ator.empresaId, d.nome, undefined, tx) ? "Já existe um tipo de equipamento com esse nome. Use outro nome." : null),
      (tx) => tx.tipoEquipamentoCustom.create({ data: { empresaId: ator.empresaId, nome: d.nome, descricao: d.descricao, icone: d.icone, ativo: true } }));
    return { ok: true, item };
  },
  async editar(existente, dados, ator) {
    const d = dados as { nome?: string; descricao?: string | null };
    if (d.nome !== undefined && d.nome.toLowerCase() !== String(existente.nome).toLowerCase() && await nomeTipoEmUso(ator.empresaId, d.nome, existente.id))
      return falha(409, "Já existe um tipo de equipamento com esse nome. Use outro nome.", "nome");
    const item = await prisma.tipoEquipamentoCustom.update({ where: { id: existente.id }, data: d });
    // Formulários, modelo único: o nome do tipo vai no nome do checklist copiado
    if (d.nome !== undefined) await espelharChecklistDoTipo(prisma, ator.empresaId, existente.id);
    return { ok: true, item };
  },
  async bloqueioAtivo(t, ativo, ator) {
    // Reativar com o nome de outro tipo ativo duplicaria a lista
    if (ativo && await nomeTipoEmUso(ator.empresaId, String(t.nome), t.id))
      return `Já existe outro tipo ativo chamado “${t.nome}”: renomeie um dos dois antes de reativar.`;
    return null;
  },
  async impacto(t, empresaId) {
    const [equip, forms, itens] = await Promise.all([
      prisma.equipamento.count({ where: { empresaId, tipoEquipamentoId: t.id, ativo: true } }),
      prisma.formTypeMapping.count({ where: { tipoEquipamentoId: t.id } }),
      prisma.checklistTipoItem.count({ where: { tipoEquipamentoId: t.id, ativo: true } }),
    ]);
    const avisos: string[] = [];
    const eq = pl(equip, "equipamento ativo é", "equipamentos ativos são"), fm = pl(forms, "formulário está vinculado", "formulários estão vinculados"), it = pl(itens, "item", "itens");
    if (equip) avisos.push(`${eq} deste tipo: continua${equip === 1 ? "" : "m"} com ele (como “inativo”); só sai das novas escolhas.`);
    if (forms) avisos.push(`${fm} a este tipo: os vínculos ficam guardados e voltam a valer na reativação.`);
    if (itens) avisos.push(`O checklist (${it}) fica guardado: segue nas OS deste tipo e as respostas antigas não mudam.`);
    return {
      usos: [
        { rotulo: pl(equip, "equipamento ativo", "equipamentos ativos"), total: equip },
        { rotulo: pl(forms, "formulário vinculado", "formulários vinculados"), total: forms },
        { rotulo: pl(itens, "item de checklist", "itens de checklist"), total: itens, doProprio: true },
      ],
      avisos,
    };
  },
  // As marcas das visitas primeiro: elas seguram o modelo de checklist
  async excluir(t) {
    const empresaId = String(t.empresaId);
    await prisma.$transaction([
      prisma.atividadeChecklistModelo.deleteMany({ where: { empresaId, tipoEquipamentoId: t.id } }), prisma.tipoEquipamentoCustom.delete({ where: { id: t.id, empresaId } }),
    ]);
  },
  async usosDoPar(t) {
    const empresaId = String(t.empresaId), item = { tipoEquipamentoId: t.id };
    const [respostas, fotos] = await Promise.all([prisma.checklistResposta.count({ where: { empresaId, item } }), prisma.fotoAtendimento.count({ where: { empresaId, item } })]);
    return [
      { rotulo: pl(respostas, "resposta de checklist", "respostas de checklist"), total: respostas }, { rotulo: pl(fotos, "foto de checklist", "fotos de checklist"), total: fotos },
    ].filter((u) => u.total > 0);
  },
};

/* ───────────────────────── Tabelas de preço ───────────────────────── */
type ItemTabela = { servicoId?: string | null; produtoId?: string | null; tipoPreco: "VALOR_FIXO" | "DESCONTO_PERCENTUAL"; valorFixo?: number | null; descontoPercent?: number | null; bloqueado: boolean };

/**
 * Itens da tabela: serviço/produto da empresa; item NOVO precisa estar ativo no catálogo (o que a
 * tabela já tinha continua aceito, mesmo inativo). O valor final é calculado aqui, nunca vem do corpo.
 */
async function montarItensTabela(itens: ItemTabela[], empresaId: string, jaTinha: { servicoId?: unknown; produtoId?: unknown }[] = []) {
  const servicoIds = itens.map((i) => i.servicoId).filter((x): x is string => !!x);
  const produtoIds = itens.map((i) => i.produtoId).filter((x): x is string => !!x);
  if (new Set(servicoIds).size !== servicoIds.length || new Set(produtoIds).size !== produtoIds.length)
    throw new ErroRefEmpresa("O mesmo serviço/produto aparece duas vezes na tabela.");
  await Promise.all([
    validarRefsEmpresa("servico", servicoIds, empresaId, "Serviço", { novoAtivo: true, manter: jaTinha.map((i) => i.servicoId as string) }),
    validarRefsEmpresa("produto", produtoIds, empresaId, "Produto", { novoAtivo: true, manter: jaTinha.map((i) => i.produtoId as string) }),
  ]);
  const [servicos, produtos] = await Promise.all([
    servicoIds.length ? prisma.servico.findMany({ where: { id: { in: servicoIds }, empresaId }, select: { id: true, nome: true, valorPadrao: true } }) : [],
    produtoIds.length ? prisma.produto.findMany({ where: { id: { in: produtoIds }, empresaId }, select: { id: true, nome: true, valorPadrao: true } }) : [],
  ]);
  // Caçada PC5-5: valor fixo em branco virava R$ 0,00 no orçamento, travado para o vendedor (o zero digitado vale)
  const semValor = itens.filter((i) => i.tipoPreco === "VALOR_FIXO" && i.valorFixo == null).map((i) => i.servicoId || i.produtoId);
  if (semValor.length) {
    const quais = [...servicos, ...produtos].filter((x) => semValor.includes(x.id)).map((x) => x.nome);
    throw new ErroRefEmpresa(`Informe o valor de ${quais.slice(0, 3).join(", ")}${quais.length > 3 ? ` e mais ${quais.length - 3}` : ""} na tabela, ou tire da lista.`);
  }
  const base = new Map([...servicos, ...produtos].map((x) => [x.id, x.valorPadrao ? Number(x.valorPadrao) : 0]));
  return itens.map((it) => ({
    servicoId: it.servicoId || null,
    produtoId: it.produtoId || null,
    tipoPreco: it.tipoPreco,
    valorFixo: it.tipoPreco === "VALOR_FIXO" ? (it.valorFixo ?? null) : null,
    descontoPercent: it.tipoPreco === "DESCONTO_PERCENTUAL" ? (it.descontoPercent ?? null) : null,
    valorFinal: calcularValorFinalTabela(it.tipoPreco, it.valorFixo, it.descontoPercent, base.get((it.servicoId || it.produtoId) as string)),
    bloqueado: it.bloqueado,
  }));
}

/** Os itens a gravar, juntados com o que outra pessoa mudou enquanto o editor estava aberto (lib/precos/juntar-itens) */
async function itensParaGravar(tx: Prisma.TransactionClient, tabelaId: string, itens: ItemTabela[], antes?: ItemTabela[]) {
  const linhas = await tx.tabelaPrecoItem.findMany({
    where: { tabelaId }, select: { servicoId: true, produtoId: true, tipoPreco: true, valorFixo: true, descontoPercent: true, bloqueado: true, servico: { select: { nome: true } }, produto: { select: { nome: true } } },
  });
  const numero = (v: unknown) => (v == null ? null : Number(v));
  const atuais = linhas.map(({ servico: _s, produto: _p, ...l }): ItemTabela => ({ ...l, valorFixo: numero(l.valorFixo), descontoPercent: numero(l.descontoPercent) }));
  if (!antes) return { itens, atuais };
  const r = juntarItens(antes, itens, atuais);
  if (!r.conflitos.length) return { itens: r.itens, atuais };
  const mudados = r.conflitos.map((k) => {
    const l = linhas.find((x) => k === (x.servicoId ? `s:${x.servicoId}` : `p:${x.produtoId}`));
    if (!l) return "um item que saiu da tabela";
    return `${(l.servico ?? l.produto)?.nome} (${l.tipoPreco === "DESCONTO_PERCENTUAL" ? `${numero(l.descontoPercent) ?? 0}% de desconto` : formatarMoeda(numero(l.valorFixo) ?? 0)})`;
  });
  return { conflitos: `Outra pessoa mudou nesta tabela: ${mudados.slice(0, 3).join(", ")}${mudados.length > 3 ? ` e mais ${mudados.length - 3}` : ""}. Nada foi salvo: abra a tabela de novo para ver os preços de agora.` };
}

const comRef = async (fn: () => Promise<Gravacao>): Promise<Gravacao> => {
  try { return await fn(); } catch (e) { if (e instanceof ErroRefEmpresa) return falha(400, e.message); throw e; }
};

/**
 * Frente F (item 1): a regra, a vigência e o rascunho da tabela antes de gravar. Datas AAAA-MM-DD viram dia (meia-noite
 * UTC, coluna DATE); o fim não pode vir antes do início (olhando também o que já está gravado, na edição parcial);
 * sem percentual, o "vale para" fica vazio.
 */
function camposDaRegraEVigencia(d: Record<string, unknown>, existente?: Record<string, unknown>): string | null {
  const dia = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === "string" ? v.slice(0, 10) : null);
  const aplicaPedido = d.regraAplicaEm;
  const ini = "vigenciaInicio" in d ? dia(d.vigenciaInicio) : dia(existente?.vigenciaInicio);
  const fim = "vigenciaFim" in d ? dia(d.vigenciaFim) : dia(existente?.vigenciaFim);
  const erro = erroVigencia(ini, fim);
  if (erro) return erro;
  for (const k of ["vigenciaInicio", "vigenciaFim"] as const)
    if (typeof d[k] === "string") d[k] = new Date(`${d[k]}T00:00:00.000Z`);
  if ("regraPercentual" in d && (d.regraPercentual == null || d.regraPercentual === 0)) { d.regraPercentual = null; d.regraAplicaEm = null; }
  else if ("regraPercentual" in d && !d.regraAplicaEm) d.regraAplicaEm = "TODOS";
  // A regra é uma só: em reais ou em percentual
  if (d.regraValor === 0) d.regraValor = null;
  if (d.regraValor != null) { d.regraPercentual = null; d.regraAplicaEm = aplicaPedido || "TODOS"; }
  else if (d.regraPercentual != null) d.regraValor = null;
  // Sem regra não há o que arredondar
  const regra = (k: "regraPercentual" | "regraValor") => (k in d ? d[k] : existente?.[k]);
  if (regra("regraPercentual") == null && regra("regraValor") == null) d.regraArredondamento = null;
  return null;
}

const tabelasPreco: RegrasCadastro = {
  criar: (dados, ator) => comRef(async () => {
    const { itens, itensAntes: _semAntes, ...d } = dados as { itens: ItemTabela[] } & Record<string, unknown>;
    const erroRegra = camposDaRegraEVigencia(d);
    if (erroRegra) return { ok: false, status: 400, erro: erroRegra };
    const linhas = await montarItensTabela(itens, ator.empresaId);
    const item = await umPorVez("tabelas-preco", d, ator, (tx) => tx.tabelaPreco.create({ data: { ...(d as any), empresaId: ator.empresaId, ativo: true, itens: { create: linhas } } }));
    return { ok: true, item };
  }),
  // Parcial: sem `itens` no corpo, os itens não mudam (renomear nunca apaga preço)
  editar: (existente, dados, ator) => comRef(async () => {
    const { itens, itensAntes, ...d } = dados as { itens?: ItemTabela[]; itensAntes?: ItemTabela[] } & Record<string, unknown>;
    const erroRegra = camposDaRegraEVigencia(d, existente as Record<string, unknown>);
    if (erroRegra) return { ok: false, status: 400, erro: erroRegra };
    return prisma.$transaction(async (tx): Promise<Gravacao> => {
      // A trava é a mesma do reajuste: quem chega depois junta o que mudou com o que já foi gravado
      await travarTabela(tx, ator.empresaId, existente.id);
      const lista = itens && await itensParaGravar(tx, existente.id, itens, itensAntes);
      if (lista && lista.conflitos !== undefined) return falha(409, lista.conflitos);
      const linhas = lista && await montarItensTabela(lista.itens, ator.empresaId, lista.atuais);
      const item = await tx.tabelaPreco.update({
        where: { id: existente.id }, data: { ...(d as any), ...(linhas && { itens: { deleteMany: {}, create: linhas } }) },
      });
      return { ok: true, item };
    }, { timeout: 20_000 });
  }),
  async impacto(t, empresaId) {
    const [clientes, contratos] = await Promise.all([
      prisma.cliente.count({ where: { empresaId, tabelaPrecoId: t.id, ativo: true } }),
      prisma.contrato.count({ where: { empresaId, tabelaPrecoId: t.id, status: "ATIVO" } }),
    ]);
    const avisos: string[] = [];
    // Uma tabela só vale para os clientes ligados a ela: inativar não empurra ninguém para outra tabela
    const cl = pl(clientes, "cliente ativo usa", "clientes ativos usam");
    if (clientes) avisos.push(`${cl} esta tabela: segue${clientes === 1 ? "" : "m"} ligado${clientes === 1 ? "" : "s"} a ela (como “inativa”), com os preços padrão do catálogo até a troca ou reativação.`);
    const ct = pl(contratos, "contrato ativo usa", "contratos ativos usam");
    if (contratos) avisos.push(`${ct} esta tabela: as OS e faturas voltam ao catálogo até a troca ou reativação.`);
    return { usos: [{ rotulo: pl(clientes, "cliente ativo", "clientes ativos"), total: clientes }, { rotulo: pl(contratos, "contrato ativo", "contratos ativos"), total: contratos }], avisos };
  },
};

/* ───────────────────────── Termos de referência ───────────────────────── */
const termos: RegrasCadastro = {
  async impacto() {
    // A proposta COPIA o texto do termo: nada que já foi feito depende do cadastro
    return { usos: [], avisos: ["As propostas já emitidas guardam uma cópia do texto: nada muda nelas. O termo só sai de “Carregar de um template”."] };
  },
};

/* ───────────────────────── Modelos de prazo ───────────────────────── */
type EtapaPrazo = { nome: string; prazoHoras: number; responsavel: string; canal: string; mensagem?: string | null };
const linhasEtapas = (etapas: EtapaPrazo[]) => etapas.map((e, ordem) => ({
  nome: e.nome, prazoHoras: e.prazoHoras, responsavel: e.responsavel as any, canal: e.canal as any, mensagem: e.mensagem ?? null, ordem,
}));

const modelosPrazo: RegrasCadastro = {
  async criar(dados, ator) {
    const { etapas, ...d } = dados as { etapas: EtapaPrazo[] } & Record<string, unknown>;
    const item = await umPorVez("modelos-prazo", d, ator, (tx) => tx.prazoTemplate.create({ data: { ...(d as any), empresaId: ator.empresaId, ativo: true, etapas: { create: linhasEtapas(etapas) } } }));
    return { ok: true, item };
  },
  // Parcial: sem `etapas`, as etapas não mudam. Prazos já abertos nas OS têm cópia das etapas: não mudam.
  async editar(existente, dados) {
    const { etapas, ...d } = dados as { etapas?: EtapaPrazo[] } & Record<string, unknown>;
    const item = await prisma.prazoTemplate.update({
      where: { id: existente.id }, data: { ...(d as any), ...(etapas && { etapas: { deleteMany: {}, create: linhasEtapas(etapas) } }) },
    });
    return { ok: true, item };
  },
  async impacto(m, empresaId) {
    const abertos = await prisma.osPrazo.count({ where: { templateId: m.id, status: { in: ["ATIVO", "ATRASADO"] }, ordemServico: { empresaId } } });
    const avisos = abertos
      ? [`${pl(abertos, "prazo em andamento usa", "prazos em andamento usam")} este modelo: segue${abertos === 1 ? "" : "m"} correndo. O modelo só sai de “Adicionar etapas”.`]
      : [];
    return { usos: [{ rotulo: pl(abertos, "prazo em andamento", "prazos em andamento"), total: abertos }], avisos };
  },
};

/* ───────────────────────── Fornecedores ───────────────────────── */
/** CNPJ/CPF único por empresa (o banco também garante: índice único empresa + documento). */
async function documentoEmUso(empresaId: string, documento: string | null | undefined, exceto?: string) {
  if (!documento) return null;
  return prisma.fornecedor.findFirst({ where: { empresaId, documento, ...(exceto && { id: { not: exceto } }) }, select: { nome: true, ativo: true } });
}
const msgDocumento = (f: { nome: string; ativo: boolean }) =>
  `Já existe um fornecedor com este CNPJ/CPF: “${f.nome}”${f.ativo ? "" : " (inativo: reative-o)"}.`;

const fornecedores: RegrasCadastro = {
  async criar(dados, ator) {
    const d = dados as { nome: string; documento: string | null };
    const dup = await documentoEmUso(ator.empresaId, d.documento);
    if (dup) return falha(409, msgDocumento(dup), "documento");
    const item = await prisma.fornecedor.create({ data: { ...(dados as any), empresaId: ator.empresaId, ativo: true } });
    return { ok: true, item };
  },
  async editar(existente, dados, ator) {
    const d = dados as { documento?: string | null };
    if (d.documento !== undefined && d.documento !== existente.documento) {
      const dup = await documentoEmUso(ator.empresaId, d.documento, existente.id);
      if (dup) return falha(409, msgDocumento(dup), "documento");
    }
    const item = await prisma.fornecedor.update({ where: { id: existente.id }, data: dados as any });
    return { ok: true, item };
  },
  async impacto(f, empresaId) {
    const [total, abertas] = await Promise.all([
      prisma.contaPagar.count({ where: { empresaId, fornecedorId: f.id } }),
      prisma.contaPagar.count({ where: { empresaId, fornecedorId: f.id, status: { notIn: ["PAGO_TOTAL", "CANCELADO"] } } }),
    ]);
    const avisos = total
      ? [`Usado em ${pl(total, "conta a pagar", "contas a pagar")}${abertas ? ` (${pl(abertas, "em aberto", "em aberto")})` : ""}. Elas continuam ligadas a ele (aparece como “inativo”); ele só deixa de ser oferecido em contas novas.`]
      : [];
    return { usos: [{ rotulo: pl(total, "conta a pagar", "contas a pagar"), total }], avisos };
  },
};

/* ───────────────────────── Produtos e serviços: código ───────────────────────── */
/** Produto: código numérico sequencial da empresa, gerado aqui (não vem do formulário). */
/** Categoria do produto (E3.1): da empresa; escolha NOVA precisa estar ativa (manter a atual, mesmo inativa, é aceito). */
async function validarCategoriaProduto(categoriaId: unknown, empresaId: string, atual?: string | null) {
  if (typeof categoriaId !== "string" || !categoriaId) return null;
  try { await validarRefEmpresa("categoriaProduto", categoriaId, empresaId, "Categoria de produto", { novoAtivo: true, manter: [atual] }); return null; }
  catch (e) { if (e instanceof ErroRefEmpresa) return e.message; throw e; }
}
const INCLUIR_PRODUTO = { categoriaProduto: { select: { id: true, nome: true, comportamento: true, ativo: true } }, tabelaExclusiva: { select: { id: true, nome: true, ativo: true } } };

/**
 * Anotações 03/12 — "Disponível para" (serviço e produto): a tabela de preço precisa ser da empresa; escolha NOVA precisa
 * estar ativa (manter a atual, mesmo inativa, é aceito). Vazio = todos os clientes.
 */
async function validarTabelaExclusiva(tabelaId: unknown, empresaId: string, atual?: string | null) {
  if (typeof tabelaId !== "string" || !tabelaId) return null;
  try { await validarRefEmpresa("tabelaPreco", tabelaId, empresaId, "Tabela de preço (Disponível para)", { novoAtivo: true, manter: [atual] }); return null; }
  catch (e) { if (e instanceof ErroRefEmpresa) return e.message; throw e; }
}

/** Marca do produto: da empresa e ativa (a que já estava pode ficar) */
async function validarMarca(marcaId: unknown, empresaId: string, atual?: string | null) {
  if (typeof marcaId !== "string" || !marcaId) return null;
  try { await validarRefEmpresa("marca", marcaId, empresaId, "Marca", { novoAtivo: true, manter: [atual] }); return null; }
  catch (e) { if (e instanceof ErroRefEmpresa) return e.message; throw e; }
}

/** Centro de custo do produto ou do serviço: da empresa e ativo (o que já estava pode ficar) */
async function validarCentroCusto(centroId: unknown, empresaId: string, atual?: string | null) {
  if (typeof centroId !== "string" || !centroId) return null;
  try { await validarRefEmpresa("centroCusto", centroId, empresaId, "Centro de custo", { novoAtivo: true, manter: [atual] }); return null; }
  catch (e) { if (e instanceof ErroRefEmpresa) return e.message; throw e; }
}

/** O máximo não fica abaixo do mínimo (cada um é opcional) */
export function erroLimitesDeEstoque(p: { estoqueMinimo?: unknown; estoqueMaximo?: unknown }): string | null {
  if (p.estoqueMinimo == null || p.estoqueMaximo == null) return null;
  return Number(p.estoqueMaximo) < Number(p.estoqueMinimo) ? "O estoque máximo precisa ser igual ou maior que o mínimo." : null;
}

/** Unidade nova no produto precisa estar no cadastro da empresa. A que já estava no produto (a da NF, por exemplo) continua */
async function erroDaUnidade(dados: Record<string, unknown>, empresaId: string, antes?: Registro) {
  for (const campo of ["unidade", "unidadeUso"] as const) {
    const sigla = dados[campo];
    if (typeof sigla !== "string" || !sigla || sigla === antes?.[campo]) continue;
    // "UN" e "un" são a mesma unidade: grava como está no cadastro
    const unidade = UNIDADES_PADRAO.find((u) => chaveSigla(u.sigla) === chaveSigla(sigla))
      ?? await prisma.unidadeMedida.findFirst({ where: { empresaId, sigla: { equals: sigla.trim(), mode: "insensitive" } }, select: { sigla: true } });
    if (unidade) dados[campo] = unidade.sigla;
    else return falha(400, `A unidade “${sigla}” não está cadastrada. Escolha da lista.`, campo);
  }
  return null;
}
/** O que o cadastro do produto manda além das colunas dele: formato, estoque do primeiro dia, variações e itens do kit */
interface ExtrasProduto {
  formato?: FormatoProduto; quantidadeInicial?: number | null; custoInicial?: number | null; variacoes?: EntradaVariacoes;
  itensKit?: ItemKitEntrada[]; comprimentoPadrao?: number | null; valorMetroAdicional?: number | null;
  conversoesCompra?: ConversaoCompra[];
}
const separarExtras = (dados: Record<string, unknown>) => {
  const { formato, quantidadeInicial, custoInicial, variacoes, itensKit, comprimentoPadrao, valorMetroAdicional, conversoesCompra, fotos: _fotos, ...d } = dados as ExtrasProduto & Record<string, unknown>;
  return { x: { formato, quantidadeInicial, custoInicial, variacoes, itensKit, comprimentoPadrao, valorMetroAdicional, conversoesCompra }, d: d as Record<string, unknown> };
};
const podeLancarEstoque = (a: Ator) => admin(a) || pode(a.permissoes, "estoque", "gerenciar", a.role);
const veCustoDoAtor = (a: Ator) => usuarioVeCustoDeCompra({ role: a.role, permissoes: a.permissoes });

/** As linhas da conversão na compra, prontas para gravar: sem repetida, com fornecedor da empresa */
async function linhasDeConversao(cs: ConversaoCompra[], unidade: string, empresaId: string): Promise<{ erro: string } | { linhas: Prisma.ProdutoConversaoCompraUncheckedCreateWithoutProdutoInput[] }> {
  const erro = erroDasConversoes(cs, unidade);
  if (erro) return { erro };
  const ids = [...new Set(cs.flatMap((c) => (c.fornecedorId ? [c.fornecedorId] : [])))];
  if (ids.length && await prisma.fornecedor.count({ where: { empresaId, id: { in: ids } } }) !== ids.length) return { erro: "Fornecedor não encontrado. Atualize a página." };
  return { linhas: cs.map((c) => ({ empresaId, fornecedorId: c.fornecedorId ?? null, unidade: c.unidade, fator: c.fator })) };
}

/** O que não combina com o formato escolhido, no campo certo; null = tudo certo */
function erroDoFormato(x: ExtrasProduto, d: Record<string, unknown>, ator: Ator): Gravacao | null {
  if (x.formato !== "KIT" && x.itensKit?.length) return falha(400, "Itens de kit exigem o formato Kit de produtos.", "formato");
  if (x.formato !== "COM_VARIACAO" && x.variacoes?.atributos.length) return falha(400, "Variações exigem o formato Com variação.", "formato");
  if (x.formato === "KIT" && !x.itensKit?.length) return falha(400, "Informar ao menos um produto no kit.", "itensKit");
  if (x.formato === "COM_VARIACAO" && !x.variacoes?.atributos.length) return falha(400, "Informar ao menos um atributo com um valor (ex.: Cor: Branco).", "variacaoAtributos");
  if (!((x.quantidadeInicial ?? 0) > 0)) return null;
  if (x.formato === "KIT") return falha(400, "O estoque de um kit é o dos produtos dele.", "quantidadeInicial");
  if (x.formato === "COM_VARIACAO") return falha(400, "Com variação, a quantidade é informada em cada variação.", "quantidadeInicial");
  if (d.controlaEstoque === false) return falha(400, "Produto que não controla estoque não recebe quantidade.", "quantidadeInicial");
  if (!podeLancarEstoque(ator)) return falha(403, "Sem permissão para lançar a quantidade em estoque. Fale com o administrador.", "quantidadeInicial");
  return null;
}

/** As regras de variação e de estoque chegam como erro próprio: viram a resposta da gravação */
async function comErrosDoProduto(fazer: () => Promise<Gravacao>): Promise<Gravacao> {
  try { return await comRef(fazer); }
  catch (e) {
    if (e instanceof ErroVariacao) return falha(e.status, e.message, "variacaoAtributos");
    if (e instanceof ErroEstoque) return falha(400, e.message, "quantidadeInicial");
    if (colisaoDeSku(e)) return falha(409, "Este código acabou de ser usado em outro produto. Informe outro.", "sku");
    throw e;
  }
}

const produtos: RegrasCadastro = {
  // Os kits criados antes de o kit morar nesta lista ganham o produto deles
  antesDeListar: garantirProdutosDosKits,
  async depoisDoAtivo(p, ativo) { await prisma.kitMaterial.updateMany({ where: { produtoId: p.id }, data: { ativo } }); },
  // O kit sai junto com o produto dele, se nenhum serviço usa o kit
  async usosDoPar(p) {
    const k = await prisma.kitMaterial.findUnique({ where: { produtoId: p.id }, select: { id: true } });
    return k ? vinculosDoRegistro("kitMaterial", k.id) : [];
  },
  async excluir(p) { await prisma.$transaction([prisma.kitMaterial.deleteMany({ where: { produtoId: p.id } }), prisma.produto.delete({ where: { id: p.id } })]); },
  async enriquecer(itens, empresaId) {
    const medios = await custosMedios(empresaId, itens.map((p) => p.id));
    return itens.map((p) => ({ ...p, custoMedio: medios.get(p.id) ?? null }));
  },
  criar: (dados, ator) => comErrosDoProduto(async () => {
    const { x, d } = separarExtras(dados);
    if (!veCustoDoAtor(ator)) delete d.custoInformado;
    const semUnidade = await erroDaUnidade(d, ator.empresaId);
    if (semUnidade) return semUnidade;
    const doFormato = erroDoFormato(x, d, ator);
    if (doFormato) return doFormato;
    const kit = x.formato === "KIT";
    if (kit) Object.assign(d, FIXOS_DO_KIT, { estoqueMinimo: null, estoqueMaximo: null, unidadeUso: null, fatorUso: null });
    const erroLimite = erroLimitesDeEstoque(d);
    if (erroLimite) return falha(400, erroLimite, "estoqueMaximo");
    const erroUso = erroUnidadeUso(d as ProdutoComUso);
    if (erroUso) return falha(400, erroUso, d.unidadeUso ? "fatorUso" : "unidadeUso");
    const erroCentro = await validarCentroCusto(d.centroCustoId, ator.empresaId);
    if (erroCentro) return falha(400, erroCentro, "centroCustoId");
    const erroMarca = await validarMarca(d.marcaId, ator.empresaId);
    if (erroMarca) return falha(400, erroMarca, "marcaId");
    const erro = await validarCategoriaProduto(d.categoriaProdutoId, ator.empresaId) ?? await validarTabelaExclusiva(d.tabelaExclusivaId, ator.empresaId);
    if (erro) return falha(400, erro, erro.startsWith("Tabela") ? "tabelaExclusivaId" : undefined);
    d.sku = limparSku(d.sku);
    const repetido = await erroSkuRepetido(ator.empresaId, d.sku);
    if (repetido) return falha(409, repetido, "sku");
    const metros = { comprimentoPadrao: x.comprimentoPadrao ?? null, valorMetroAdicional: x.valorMetroAdicional ?? null };
    if (kit) {
      const dup = await kitMaterialComNome(ator.empresaId, String(d.nome));
      if (dup) return falha(409, msgKit(dup), "nome");
      const erroMetros = erroDosMetrosDoKit(metros, x.itensKit!);
      if (erroMetros) return falha(400, erroMetros, campoDoErroDeMetros(erroMetros) ?? "itensKit");
    }
    const linhas = kit ? await montarItensKit(x.itensKit!, ator.empresaId) : [];
    // Kit não se compra: a conversão é dos produtos dele
    const conv = !kit && x.conversoesCompra?.length ? await linhasDeConversao(x.conversoesCompra, String(d.unidade ?? "un"), ator.empresaId) : null;
    if (conv && "erro" in conv) return falha(400, conv.erro, "conversoesCompra");
    // D3 (05/12): a categoria só agrupa. Sem Uso escolhido, vale o padrão (Material: schema e coluna), qualquer que seja a categoria
    // Tudo ou nada: o produto, os itens do kit, as variações e a quantidade que já existe
    const item = await prisma.$transaction((t) => criarProdutoComCodigo(ator.empresaId, async (codigo, tx) => {
      const p = await tx.produto.create({ data: { ...(d as any), codigo, empresaId: ator.empresaId, ativo: true, ...(conv && { conversoesCompra: { create: conv.linhas } }) }, include: INCLUIR_PRODUTO });
      if (kit) await tx.kitMaterial.create({ data: { ...metros, nome: p.nome, descricao: p.descricao, empresaId: ator.empresaId, ativo: true, produtoId: p.id, itens: { create: linhas } } });
      if (x.formato === "COM_VARIACAO") await salvarVariacoes(ator.empresaId, p.id, x.variacoes!, { tx, usuarioId: ator.id, podeLancar: podeLancarEstoque(ator), veCusto: veCustoDoAtor(ator) });
      if ((x.quantidadeInicial ?? 0) > 0) await movimentar({
        empresaId: ator.empresaId, produtoId: p.id, operacao: "ENTRADA", origem: "INVENTARIO", valor: x.quantidadeInicial!,
        custoUnitario: veCustoDoAtor(ator) ? x.custoInicial ?? null : null, usuarioId: ator.id, observacao: OBS_QUANTIDADE_INICIAL,
      }, tx);
      return p;
    }, t), { timeout: 60_000 });
    return { ok: true, item };
  }),
  editar: (existente, dados, ator) => comErrosDoProduto(async () => {
    const { x, d } = separarExtras(dados);
    // Quem não vê o custo também não grava: o campo não vem na tela dele
    if (!veCustoDoAtor(ator)) delete d.custoInformado;
    const semUnidade = await erroDaUnidade(d, ator.empresaId, existente);
    if (semUnidade) return semUnidade;
    const kit = existente.kit as { id: string; comprimentoPadrao: unknown; valorMetroAdicional: unknown; itens: ItemKitEntrada[] } | null;
    if (!kit && (x.itensKit?.length || x.comprimentoPadrao != null || x.valorMetroAdicional != null)) return falha(400, "Itens de kit exigem o formato Kit de produtos.", "itensKit");
    // O kit nunca controla estoque: o que tem saldo são os itens dele
    if (kit) for (const k of ["controlaEstoque", "uso", "estoqueMinimo", "estoqueMaximo", "unidadeUso", "fatorUso"]) delete d[k];
    if ("estoqueMinimo" in d || "estoqueMaximo" in d) {
      const erroLimite = erroLimitesDeEstoque({ estoqueMinimo: "estoqueMinimo" in d ? d.estoqueMinimo : existente.estoqueMinimo, estoqueMaximo: "estoqueMaximo" in d ? d.estoqueMaximo : existente.estoqueMaximo });
      if (erroLimite) return falha(400, erroLimite, "estoqueMaximo");
    }
    // A unidade de uso confere com o que vale DEPOIS de gravar (o que veio por cima do que já estava)
    const depois = { unidade: d.unidade ?? existente.unidade, unidadeUso: "unidadeUso" in d ? d.unidadeUso : existente.unidadeUso, fatorUso: "fatorUso" in d ? d.fatorUso : existente.fatorUso } as ProdutoComUso;
    const erroUso = erroUnidadeUso(depois);
    if (erroUso) return falha(400, erroUso, depois.unidadeUso ? "fatorUso" : "unidadeUso");
    const erro = await validarCategoriaProduto(d.categoriaProdutoId, ator.empresaId, existente.categoriaProdutoId as string | null)
      ?? await validarTabelaExclusiva(d.tabelaExclusivaId, ator.empresaId, existente.tabelaExclusivaId as string | null);
    if (erro) return falha(400, erro, erro.startsWith("Tabela") ? "tabelaExclusivaId" : undefined);
    const erroMarca = await validarMarca(d.marcaId, ator.empresaId, existente.marcaId as string | null);
    if (erroMarca) return falha(400, erroMarca, "marcaId");
    const erroCentro = await validarCentroCusto(d.centroCustoId, ator.empresaId, existente.centroCustoId as string | null);
    if (erroCentro) return falha(400, erroCentro, "centroCustoId");
    if ("sku" in d) {
      d.sku = limparSku(d.sku);
      const repetido = await erroSkuRepetido(ator.empresaId, d.sku, existente.id);
      if (repetido) return falha(409, repetido, "sku");
    }
    // (a rota do item relê o produto com a categoria depois de gravar)
    if (!kit) {
      const unidade = String(d.unidade ?? existente.unidade);
      const conv = x.conversoesCompra ? await linhasDeConversao(x.conversoesCompra, unidade, ator.empresaId) : null;
      if (conv && "erro" in conv) return falha(400, conv.erro, "conversoesCompra");
      return { ok: true, item: await prisma.produto.update({ where: { id: existente.id }, data: { ...(d as any), ...(conv && { conversoesCompra: { deleteMany: {}, create: conv.linhas } }) } }) };
    }
    if (typeof d.nome === "string") {
      const dup = await kitMaterialComNome(ator.empresaId, d.nome, kit.id);
      if (dup) return falha(409, msgKit(dup), "nome");
    }
    if (x.itensKit && !x.itensKit.length) return falha(400, "Informar ao menos um produto no kit.", "itensKit");
    const metros = { ...(x.comprimentoPadrao !== undefined && { comprimentoPadrao: x.comprimentoPadrao }), ...(x.valorMetroAdicional !== undefined && { valorMetroAdicional: x.valorMetroAdicional }) };
    const erroMetros = erroDosMetrosDoKit({ comprimentoPadrao: kit.comprimentoPadrao, valorMetroAdicional: kit.valorMetroAdicional, ...metros }, x.itensKit ?? kit.itens);
    if (erroMetros) return falha(400, erroMetros, campoDoErroDeMetros(erroMetros) ?? "itensKit");
    const linhas = x.itensKit && await montarItensKit(x.itensKit, ator.empresaId, kit.itens);
    const item = await prisma.$transaction(async (tx) => {
      const p = await tx.produto.update({ where: { id: existente.id }, data: d as any });
      await tx.kitMaterial.update({ where: { id: kit.id }, data: { nome: p.nome, descricao: p.descricao, ...metros, ...(linhas && { itens: { deleteMany: {}, create: linhas } }) } });
      return p;
    });
    return { ok: true, item };
  }),
};

const msgCodigoServico = (codigo: string, s: { nome: string }) => `O código ${codigo} já é do serviço “${s.nome}”. Escolha outro.`;

/** Serviço: código digitado (normalizado, único na empresa) ou gerado pelo nome; vazio ao editar mantém o atual. */
const servicos: RegrasCadastro = {
  criar: (dados, ator) => comRef(async () => {
    // E3.2: a composição (materiais padrão) vai junto; vazia = serviço como sempre
    // Leva campo (item 16): o material padrão por equipamento (o app sugere ao concluir) também
    const { materiais, materiaisEquipamento, ...d } = dados as { materiais: LinhaMaterial[]; materiaisEquipamento?: LinhaMaterialEquip[] } & Record<string, unknown>;
    const ret = motivoRetencaoServicoInvalida(d as RetencoesDoServico);
    if (ret) return falha(400, ret);
    const erroTabela = await validarTabelaExclusiva(d.tabelaExclusivaId, ator.empresaId);
    if (erroTabela) return falha(400, erroTabela, "tabelaExclusivaId");
    const erroCentro = await validarCentroCusto(d.centroCustoId, ator.empresaId);
    if (erroCentro) return falha(400, erroCentro, "centroCustoId");
    if (nbsInvalida(d.codigoNbs)) return falha(400, ERRO_FORA_DA_TABELA, "codigoNbs");
    const n = normalizarCodigoServico(d.codigo);
    if (n.erro) return falha(400, n.erro, "codigo");
    if (n.codigo) { const dup = await servicoComCodigo(ator.empresaId, n.codigo); if (dup) return falha(409, msgCodigoServico(n.codigo, dup), "codigo"); }
    const linhas = await montarMateriaisServico(materiais ?? [], ator.empresaId);
    const linhasEquip = await montarMaterialEquipamento(materiaisEquipamento ?? [], ator.empresaId);
    try {
      const item = await criarServicoComCodigo(ator.empresaId, String(d.nome), n.codigo, (codigo, tx) =>
        tx.servico.create({ data: { ...(d as any), codigo, empresaId: ator.empresaId, ativo: true, materiais: { create: linhas }, materiaisEquipamento: { create: linhasEquip } }, include: CADASTROS.servicos.incluir as any }));
      return { ok: true, item };
    } catch (e) {
      if (n.codigo && colisaoDeCodigo(e)) return falha(409, `O código ${n.codigo} acabou de ser usado em outro serviço. Escolha outro.`, "codigo");
      throw e;
    }
  }),
  editar: (existente, dados, ator) => comRef(async () => {
    // Parcial: sem `materiais` no corpo, a composição não muda (renomear nunca apaga a composição)
    const { materiais, materiaisEquipamento, ...data } = dados as { materiais?: LinhaMaterial[]; materiaisEquipamento?: LinhaMaterialEquip[] } & Record<string, unknown>;
    const linhas = materiais && await montarMateriaisServico(materiais, ator.empresaId, (existente.materiais ?? []) as { produtoId?: unknown; kitId?: unknown }[]);
    if (linhas) (data as Record<string, unknown>).materiais = { deleteMany: {}, create: linhas };
    // Item 16: idem o material padrão por equipamento (sem o campo no corpo, não muda)
    const linhasEquip = materiaisEquipamento && await montarMaterialEquipamento(materiaisEquipamento, ator.empresaId, (existente.materiaisEquipamento ?? []) as { produtoId?: unknown }[]);
    if (linhasEquip) (data as Record<string, unknown>).materiaisEquipamento = { deleteMany: {}, create: linhasEquip };
    // "Reter" exige alíquota, olhando o que fica gravado (o que veio + o que já estava)
    const ret = motivoRetencaoServicoInvalida({ ...existente, ...data } as RetencoesDoServico);
    if (ret) return falha(400, ret);
    const erroTabela = await validarTabelaExclusiva(data.tabelaExclusivaId, ator.empresaId, existente.tabelaExclusivaId as string | null);
    if (erroTabela) return falha(400, erroTabela, "tabelaExclusivaId");
    const erroCentro = await validarCentroCusto(data.centroCustoId, ator.empresaId, existente.centroCustoId as string | null);
    if (erroCentro) return falha(400, erroCentro, "centroCustoId");
    if (nbsInvalida(data.codigoNbs)) return falha(400, ERRO_FORA_DA_TABELA, "codigoNbs");
    if ("codigo" in data) {
      const n = normalizarCodigoServico(data.codigo);
      if (n.erro) return falha(400, n.erro, "codigo");
      if (!n.codigo || n.codigo === existente.codigo) delete data.codigo;
      else {
        const dup = await servicoComCodigo(ator.empresaId, n.codigo);
        if (dup) return falha(409, msgCodigoServico(n.codigo, dup), "codigo");
        data.codigo = n.codigo;
      }
    }
    if (!Object.keys(data).length) return { ok: true, item: existente };
    try {
      return { ok: true, item: await prisma.servico.update({ where: { id: existente.id }, data: data as any }) };
    } catch (e) {
      if (colisaoDeCodigo(e)) return falha(409, `O código ${String(data.codigo)} acabou de ser usado em outro serviço. Escolha outro.`, "codigo");
      throw e;
    }
  }),
};
type LinhaMaterial = Parameters<typeof montarMateriaisServico>[0][number];
type LinhaMaterialEquip = Parameters<typeof montarMaterialEquipamento>[0][number];

/* ───────────────────────── Kits de produtos (E3.2) ───────────────────────── */
const msgKit = (k: { nome: string; ativo: boolean }) =>
  `Já existe o kit “${k.nome}”${k.ativo ? "" : " (inativo: reative em vez de cadastrar de novo)"}.`;

/**
 * Kit: nome único na empresa; itens = produtos da empresa (novo precisa estar ativo; o que o kit já tinha fica).
 * A lista traz o custo de referência (custo médio × quantidade) — informativo, nunca vira preço.
 */
type ItemKitEntrada = { produtoId: string; quantidade: unknown; valorUnitario?: unknown; escalaComprimento?: boolean | null; arredondaCima?: boolean | null };
/** O erro dos metros do kit no campo certo (comprimento, valor do metro ou os itens) */
const campoDoErroDeMetros = (erro: string) => (/valor do metro adicional não pode/.test(erro) ? "valorMetroAdicional" : /comprimento padrão/i.test(erro) ? "comprimentoPadrao" : undefined);

const kitsMaterial: RegrasCadastro = {
  async depoisDoAtivo(k, ativo) { if (k.produtoId) await prisma.produto.update({ where: { id: String(k.produtoId) }, data: { ativo } }); },
  usosDoPar: async (k) => (k.produtoId ? vinculosDoRegistro("produto", String(k.produtoId)) : []),
  async excluir(k) {
    await prisma.$transaction([prisma.kitMaterial.delete({ where: { id: k.id } }), ...(k.produtoId ? [prisma.produto.delete({ where: { id: String(k.produtoId) } })] : [])]);
  },
  criar: (dados, ator) => comRef(async () => {
    const { itens, ...d } = dados as { itens: ItemKitEntrada[]; nome: string; descricao?: string | null; comprimentoPadrao?: number | null; valorMetroAdicional?: number | null };
    const dup = await kitMaterialComNome(ator.empresaId, d.nome);
    if (dup) return falha(409, msgKit(dup), "nome");
    const erroMetros = erroDosMetrosDoKit(d, itens ?? []);
    if (erroMetros) return falha(400, erroMetros, campoDoErroDeMetros(erroMetros));
    const linhas = await montarItensKit(itens ?? [], ator.empresaId);
    // A resposta já traz os itens com o produto (o que a lista mostra), como a listagem
    const item = await criarUmPorVez("kits-material", ator.empresaId, async (tx) => { const igual = await kitMaterialComNome(ator.empresaId, d.nome, undefined, tx); return igual && msgKit(igual); }, async (tx) => {
      const k = await tx.kitMaterial.create({ data: { ...d, empresaId: ator.empresaId, ativo: true, itens: { create: linhas } }, include: CADASTROS["kits-material"].incluir as any });
      await sincronizarProdutoDoKit(ator.empresaId, k.id, tx);
      return k;
    });
    return { ok: true, item };
  }),
  // Parcial: sem `itens` no corpo, os itens não mudam
  editar: (existente, dados, ator) => comRef(async () => {
    const { itens, ...d } = dados as { itens?: ItemKitEntrada[]; nome?: string; descricao?: string | null; comprimentoPadrao?: number | null; valorMetroAdicional?: number | null };
    if (typeof d.nome === "string") {
      const dup = await kitMaterialComNome(ator.empresaId, d.nome, existente.id);
      if (dup) return falha(409, msgKit(dup), "nome");
    }
    // Parte 3: os metros conferem com o que vale DEPOIS de gravar (o que veio por cima do que já estava)
    const kitDepois = { comprimentoPadrao: "comprimentoPadrao" in d ? d.comprimentoPadrao : existente.comprimentoPadrao, valorMetroAdicional: "valorMetroAdicional" in d ? d.valorMetroAdicional : existente.valorMetroAdicional };
    const erroMetros = erroDosMetrosDoKit(kitDepois, itens ?? ((existente.itens ?? []) as ItemKitEntrada[]));
    if (erroMetros) return falha(400, erroMetros, campoDoErroDeMetros(erroMetros));
    const linhas = itens && await montarItensKit(itens, ator.empresaId, (existente.itens ?? []) as { produtoId?: unknown }[]);
    const item = await prisma.$transaction(async (tx) => {
      const k = await tx.kitMaterial.update({ where: { id: existente.id }, data: { ...d, ...(linhas && { itens: { deleteMany: {}, create: linhas } }) } });
      await sincronizarProdutoDoKit(ator.empresaId, k.id, tx);
      return k;
    });
    return { ok: true, item };
  }),
  async enriquecer(itens, empresaId) {
    const produtoIds = itens.flatMap((k) => ((k.itens ?? []) as { produtoId: string }[]).map((i) => i.produtoId));
    const custos = await custosDeReferencia(empresaId, produtoIds);
    return itens.map((k) => ({ ...k, custoReferencia: custoDoKit({ itens: (k.itens ?? []) as ItemKitEntrada[], comprimentoPadrao: k.comprimentoPadrao }, custos) }));
  },
  async impacto(k, empresaId) {
    const servicos = await prisma.servico.count({ where: { empresaId, materiais: { some: { kitId: k.id } } } });
    const avisos: string[] = [];
    if (servicos) avisos.push(`Usado nos materiais padrão de ${pl(servicos, "serviço", "serviços")}: segue${servicos === 1 ? "" : "m"} com o kit (como “inativo”); só sai das composições novas.`);
    return { usos: [{ rotulo: pl(servicos, "serviço", "serviços"), total: servicos }], avisos };
  },
};

/* ───────────────────────── Contas bancárias ───────────────────────── */
/** Nome único na empresa, sem diferença de maiúsculas/minúsculas (ativa ou inativa). */
async function contaBancariaComNome(empresaId: string, nome: string, exceto?: string) {
  return prisma.contaBancaria.findFirst({
    where: { empresaId, ...(await mesmoNome("contaBancaria", empresaId, nome)), ...(exceto && { id: { not: exceto } }) },
    select: { nome: true, ativo: true },
  });
}
const msgContaBancaria = (c: { nome: string; ativo: boolean }) =>
  `Já existe a conta “${c.nome}”${c.ativo ? "" : " (inativa: reative em vez de cadastrar de novo)"}.`;

/**
 * O que vai para o banco: o nome do banco sai da lista pelo código (sem código, fica o texto que veio); a data do
 * saldo inicial vira data. Só o que veio nos dados (edição parcial).
 */
function dadosContaBancaria(dados: Record<string, unknown>): Record<string, unknown> {
  const d = { ...dados };
  if (d.codigoBanco !== undefined) {
    const b = bancoDoCodigo(d.codigoBanco as string | null);
    d.banco = b ? b.nome : d.banco === undefined ? null : d.banco;
  }
  if (typeof d.saldoInicialEm === "string") d.saldoInicialEm = new Date(`${d.saldoInicialEm}T00:00:00.000Z`);
  return d;
}

/**
 * Uma conta padrão por empresa: marcar esta desmarca as outras (na mesma transação). A empresa nova nasce com a caixinha
 * "Caixa" como padrão (lib/empresa/padroes-financeiros); a primeira conta corrente toma o lugar dela.
 */
async function gravarContaBancaria(empresaId: string, id: string | null, data: Record<string, unknown>) {
  return prisma.$transaction(async (tx) => {
    if (!id && data.tipo === "CORRENTE" && !data.padrao
      && await tx.contaBancaria.findFirst({
        // Só a "Caixa" que nasceu com a empresa: quem já usava o Frivo e escolheu uma caixinha como padrão continua com ela
        where: { empresaId, padrao: true, ativo: true, tipo: "CAIXINHA", nome: NOME_CAIXA, empresa: { criadoEm: { gte: PRIMEIROS_PASSOS_DESDE } } }, select: { id: true },
      })) data = { ...data, padrao: true };
    const item = id
      ? await tx.contaBancaria.update({ where: { id }, data })
      : await tx.contaBancaria.create({ data: { ...(data as { nome: string }), empresaId, ativo: true } });
    if (data.padrao === true) await tx.contaBancaria.updateMany({ where: { empresaId, padrao: true, id: { not: item.id } }, data: { padrao: false } });
    return item;
  });
}

/**
 * Contas financeiras (docs/fluxo-extrato, Parte 6): gravando com o tipo (o cadastro em passos), confere os três passos
 * com as mensagens da tela e grava vazio o que não vale para o tipo. Sem o tipo (conta antiga, gravação parcial pela
 * API), passa como antes. No cartão, a conta que paga a fatura é outra conta da empresa, não um cartão; escolha nova
 * precisa estar ativa.
 */
async function conferirContaFinanceira(dados: Record<string, unknown>, empresaId: string, existente?: { id: string; tipo?: unknown; contaPagamentoId?: unknown }):
  Promise<{ dados: Record<string, unknown> } | Gravacao> {
  if (!ehTipoConta(dados.tipo)) {
    // Caçada FI2-2: sem o tipo, a conta que paga a fatura passava sem conferência (até a conta de OUTRA empresa, que
    // depois trava a exclusão dela com erro 500). Agora: só no cartão, e com a mesma conferência do cadastro em passos.
    if (dados.contaPagamentoId === undefined || dados.contaPagamentoId === null || dados.contaPagamentoId === "") return { dados };
    if (existente?.tipo !== "CARTAO_CREDITO") return falha(400, "Só o cartão de crédito tem a conta que paga a fatura.", "contaPagamentoId");
    const erro = await conferirContaPagamento(String(dados.contaPagamentoId), empresaId, existente);
    return erro ?? { dados };
  }
  const d = limparParaTipo(dados.tipo, dados);
  const erros = errosDaConta(d as DadosConta, hojeBR());
  if (Object.keys(erros).length) return { ok: false, status: 400, erro: Object.values(erros)[0], campos: erros };
  if (d.tipo === "CARTAO_CREDITO") {
    const erro = await conferirContaPagamento(String(d.contaPagamentoId), empresaId, existente);
    if (erro) return erro;
  }
  return { dados: d };
}

/** A conta que paga a fatura do cartão: outra conta da empresa, que não é cartão; escolha nova precisa estar ativa. */
async function conferirContaPagamento(id: string, empresaId: string, existente?: { id: string; contaPagamentoId?: unknown }): Promise<Gravacao | null> {
  const msg = (erro: string): Gravacao => falha(400, erro, "contaPagamentoId");
  if (existente && id === existente.id) return msg("A fatura é paga por outra conta, não pelo próprio cartão.");
  const c = await prisma.contaBancaria.findFirst({ where: { id, empresaId }, select: { tipo: true, ativo: true } });
  if (!c) return msg("Conta não encontrada. Atualize a página.");
  if (c.tipo === "CARTAO_CREDITO") return msg("A fatura é paga por uma conta, não por outro cartão.");
  if (!c.ativo && id !== existente?.contaPagamentoId) return msg("Conta inativa: escolha uma conta ativa.");
  return null;
}

const contasBancarias: RegrasCadastro = {
  async criar(dados, ator) {
    const dup = await contaBancariaComNome(ator.empresaId, String(dados.nome));
    if (dup) return falha(409, msgContaBancaria(dup), "nome");
    const conf = await conferirContaFinanceira(dados, ator.empresaId);
    if (!("dados" in conf)) return conf;
    const item = await gravarContaBancaria(ator.empresaId, null, dadosContaBancaria(conf.dados));
    return { ok: true, item };
  },
  async editar(existente, dados, ator) {
    if (typeof dados.nome === "string") {
      const dup = await contaBancariaComNome(ator.empresaId, dados.nome, existente.id);
      if (dup) return falha(409, msgContaBancaria(dup), "nome");
    }
    if (dados.padrao === true && existente.ativo === false) return falha(400, "Conta inativa não pode ser a padrão: reative antes.", "padrao");
    // Caçada FI4-3: sem o tipo no pedido (PATCH pela API), o padrão só vale na conta corrente; com o tipo, limparParaTipo grava "não"
    if (dados.padrao === true && dados.tipo === undefined && ehTipoConta(existente.tipo) && existente.tipo !== "CORRENTE")
      return falha(400, "Só a conta corrente pode ser a padrão.", "padrao");
    const conf = await conferirContaFinanceira(dados, ator.empresaId, existente as { id: string; tipo?: unknown; contaPagamentoId?: unknown });
    if (!("dados" in conf)) return conf;
    const item = await gravarContaBancaria(ator.empresaId, existente.id, dadosContaBancaria(conf.dados));
    return { ok: true, item };
  },
  // Saldo, movimento e situação do boleto de cada linha (lib/financeiro/contas-bancarias-server.ts)
  async enriquecer(itens, empresaId) {
    const dados = await dadosDasContas(empresaId, itens as unknown as { id: string; saldoInicial: unknown; saldoInicialEm: Date | null }[]);
    return itens.map((i) => ({ ...i, ...dados.get(i.id as string) }));
  },
  // O boleto ligado cai nesta conta: inativar só depois de desligar "Emite boleto"
  async bloqueioAtivo(c, ativo, ator) {
    if (ativo) return null;
    const integ = await prisma.integracaoInter.count({ where: { empresaId: ator.empresaId, contaBancariaId: c.id } });
    if (integ) return "O boleto cai nesta conta: desligue “Emite boleto” antes de inativar.";
    const itau = await prisma.integracaoBancaria.count({ where: { empresaId: ator.empresaId, contaBancariaId: c.id, ativo: true } });
    return itau ? "O boleto do Itaú cai nesta conta: desligue o Itaú ou troque a conta de recebimento antes de inativar." : null;
  },
  async impacto(c, empresaId) {
    const [abertas, despesas, contratos] = await Promise.all([
      prisma.contaReceber.count({ where: { empresaId, contaBancariaId: c.id, excluidaEm: null, status: { notIn: ["RECEBIDO", "CANCELADO", "PARCELADO", "PERDA", "RENEGOCIADO"] } } }),
      prisma.contaPagar.count({ where: { empresaId, contaBancariaId: c.id, status: { in: ["PENDENTE", "PAGO_PARCIAL", "VENCIDO"] } } }),
      prisma.contrato.count({ where: { empresaId, contaBancariaId: c.id, status: { notIn: ["ENCERRADO", "CANCELADO"] } } }),
    ]);
    const avisos: string[] = [];
    if (abertas) avisos.push(`Está em ${pl(abertas, "conta a receber em aberto", "contas a receber em aberto")}: seguem com esta conta (como “inativa”); só sai das próximas.`);
    if (despesas) avisos.push(`É a conta de pagamento de ${pl(despesas, "despesa em aberto", "despesas em aberto")}: seguem com ela.`);
    if (contratos) {
      const segue = contratos === 1 ? "segue" : "seguem";
      avisos.push(`É a conta de recebimento de ${pl(contratos, "contrato", "contratos")}: ${segue} com ela até a troca.`);
    }
    if (c.padrao) avisos.push("É a conta padrão: as cobranças e as despesas novas passam a vir sem conta marcada até outra virar padrão.");
    return {
      usos: [
        { rotulo: pl(abertas, "conta a receber em aberto", "contas a receber em aberto"), total: abertas },
        ...(despesas ? [{ rotulo: pl(despesas, "conta a pagar em aberto", "contas a pagar em aberto"), total: despesas }] : []),
        ...(contratos ? [{ rotulo: pl(contratos, "contrato", "contratos"), total: contratos }] : []),
      ],
      avisos,
    };
  },
};

/* ───────────────────────── Centros de custo ───────────────────────── */
/** Nome único na empresa, sem diferença de maiúsculas/minúsculas (ativo ou inativo). */
async function centroComNome(empresaId: string, nome: string, exceto?: string) {
  return prisma.centroCusto.findFirst({
    where: { empresaId, ...(await mesmoNome("centroCusto", empresaId, nome)), ...(exceto && { id: { not: exceto } }) },
    select: { nome: true, ativo: true },
  });
}
/** Código repetido (ativo ou inativo): o código identifica um centro só */
async function centroComCodigo(empresaId: string, codigo: unknown, exceto?: string) {
  if (typeof codigo !== "string" || !codigo.trim()) return null;
  return prisma.centroCusto.findFirst({
    where: { empresaId, codigo: { equals: codigo.trim(), mode: "insensitive" }, ...(exceto && { id: { not: exceto } }) }, select: { nome: true },
  });
}
const msgCodigoCentro = (c: { nome: string }) => `O código já é do centro “${c.nome}”.`;
const msgCentro = (c: { nome: string; ativo: boolean }) =>
  `Já existe o centro de custo “${c.nome}”${c.ativo ? "" : " (inativo: reative-o)"}.`;

const msgCategoriaProduto = (c: { nome: string; ativo: boolean }) =>
  `Já existe a categoria “${c.nome}”${c.ativo ? "" : " (inativa: reative-a)"}.`;

/** Categorias de produto (E3.1): as duas do Zé vêm pré-cadastradas (seed por empresa, uma vez); nome único na empresa. */
const categoriasProduto: RegrasCadastro = {
  antesDeListar: async (empresaId) => { await garantirCategoriasProdutoPadrao(empresaId); },
  async criar(dados, ator) {
    const item = await criarUmPorVez("categorias-produto", ator.empresaId, async (tx) => { const dup = await categoriaProdutoComNome(ator.empresaId, String(dados.nome), undefined, tx); return dup && msgCategoriaProduto(dup); },
      (tx) => tx.categoriaProduto.create({ data: { ...(dados as { nome: string; comportamento: "VENDA_A_PARTE" | "INCLUSO_NO_SERVICO" }), empresaId: ator.empresaId, ativo: true } }));
    return { ok: true, item };
  },
  async editar(existente, dados, ator) {
    if (typeof dados.nome === "string") {
      const dup = await categoriaProdutoComNome(ator.empresaId, dados.nome, existente.id);
      if (dup) return falha(409, msgCategoriaProduto(dup), "nome");
    }
    const item = await prisma.categoriaProduto.update({ where: { id: existente.id }, data: dados as { nome?: string; comportamento?: "VENDA_A_PARTE" | "INCLUSO_NO_SERVICO" } });
    return { ok: true, item };
  },
  async impacto(c, empresaId) {
    const produtos = await prisma.produto.count({ where: { empresaId, categoriaProdutoId: c.id } });
    const ativos = produtos ? await prisma.produto.count({ where: { empresaId, categoriaProdutoId: c.id, ativo: true } }) : 0;
    const avisos: string[] = [];
    if (produtos) avisos.push(`Usada em ${pl(produtos, "produto", "produtos")}${ativos !== produtos ? ` (${pl(ativos, "ativo", "ativos")})` : ""}. Eles continuam com esta categoria (aparece como “inativa”); ela só deixa de ser oferecida nos produtos novos.`);
    return { usos: [{ rotulo: pl(produtos, "produto", "produtos"), total: produtos }], avisos };
  },
};

/* ───────── Feriados ───────── */
const diaDe = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);
/** O dia já é feriado: nacional (já conta) ou outro do cadastro, na mesma data ou que repete no mesmo dia e mês */
async function feriadoRepetido(empresaId: string, data: unknown, todoAno: boolean, exceto?: string): Promise<string | null> {
  const dia = diaDe(data), diaMes = dia.slice(5);
  const nacional = todoAno ? [2027, 2028].every((ano) => feriadosNacionais(ano).has(`${ano}-${diaMes}`)) : feriadosNacionais(Number(dia.slice(0, 4))).has(dia);
  if (nacional) return "Esta data é feriado nacional e já conta sem cadastro.";
  const outros = await prisma.feriado.findMany({ where: { empresaId, ...(exceto && { id: { not: exceto } }) }, select: { nome: true, data: true, todoAno: true, ativo: true } });
  const o = outros.find((f) => diaDe(f.data) === dia || ((f.todoAno && (todoAno || dia >= diaDe(f.data))) && diaDe(f.data).slice(5) === diaMes));
  return o ? `Esta data já é do feriado “${o.nome}”${o.ativo ? "" : " (inativo: reative-o)"}.` : null;
}
const feriados: RegrasCadastro = {
  async criar(dados, ator) {
    const rep = await feriadoRepetido(ator.empresaId, dados.data, dados.todoAno === true);
    if (rep) return falha(409, rep, "data");
    return { ok: true, item: await prisma.feriado.create({ data: { nome: String(dados.nome), data: dados.data as Date, todoAno: dados.todoAno === true, empresaId: ator.empresaId } }) };
  },
  async editar(existente, dados, ator) {
    const data = dados.data ?? existente.data, todoAno = (dados.todoAno ?? existente.todoAno) === true;
    if (diaDe(data) !== diaDe(existente.data) || todoAno !== existente.todoAno) {
      const rep = await feriadoRepetido(ator.empresaId, data, todoAno, existente.id);
      if (rep) return falha(409, rep, "data");
    }
    return { ok: true, item: await prisma.feriado.update({ where: { id: existente.id }, data: dados as { nome?: string; data?: Date; todoAno?: boolean } }) };
  },
};

/* ───────── Estoque: unidades de medida e locais de estoque ───────── */
async function unidadeRepetida(empresaId: string, sigla: string, exceto?: string): Promise<string | null> {
  const todas = await prisma.unidadeMedida.findMany({ where: { empresaId, ...(exceto && { id: { not: exceto } }) }, select: { sigla: true, nome: true, ativo: true } });
  const u = todas.find((x) => chaveSigla(x.sigla) === chaveSigla(sigla));
  return u ? `A sigla ${u.sigla} já é da unidade “${u.nome}”${u.ativo ? "" : " (inativa: reative-a)"}.` : null;
}
const unidadesMedida: RegrasCadastro = {
  antesDeListar: async (empresaId) => { await garantirUnidades(empresaId); },
  async criar(dados, ator) {
    await garantirUnidades(ator.empresaId);
    const rep = await unidadeRepetida(ator.empresaId, String(dados.sigla));
    if (rep) return falha(409, rep, "sigla");
    return { ok: true, item: await prisma.unidadeMedida.create({ data: { nome: String(dados.nome), sigla: String(dados.sigla), empresaId: ator.empresaId } }) };
  },
  async editar(existente, dados, ator) {
    if (typeof dados.sigla === "string" && dados.sigla !== existente.sigla) {
      const rep = await unidadeRepetida(ator.empresaId, dados.sigla, existente.id);
      if (rep) return falha(409, rep, "sigla");
      // O produto e os documentos guardam a sigla: mudar aqui deixaria os produtos com uma unidade que não existe
      const n = await produtosComUnidade(ator.empresaId, String(existente.sigla));
      if (n) return falha(409, `A sigla ${existente.sigla} está em ${pl(n, "produto", "produtos")}. Cadastre outra.`, "sigla");
    }
    return { ok: true, item: await prisma.unidadeMedida.update({ where: { id: existente.id }, data: dados as { nome?: string; sigla?: string } }) };
  },
  async impacto(u, empresaId) {
    const n = await produtosComUnidade(empresaId, String(u.sigla));
    return { usos: [{ rotulo: pl(n, "produto", "produtos"), total: n }], avisos: n ? [`Usada em ${pl(n, "produto", "produtos")}. Eles continuam com esta unidade; ela só sai das novas escolhas.`] : [] };
  },
};

const localComNome = async (empresaId: string, nome: string, exceto?: string) => prisma.localEstoque.findFirst({
  where: { empresaId, ...(await mesmoNome("localEstoque", empresaId, nome)), ...(exceto && { id: { not: exceto } }) }, select: { nome: true, ativo: true },
});
const msgLocal = (l: { nome: string; ativo: boolean }) => `Já existe o local de estoque “${l.nome}”${l.ativo ? "" : " (inativo: reative-o)"}.`;
const locaisEstoque: RegrasCadastro = {
  antesDeListar: async (empresaId) => { await garantirLocalPrincipal(empresaId); },
  async criar(dados, ator) {
    await garantirLocalPrincipal(ator.empresaId);
    const dup = await localComNome(ator.empresaId, String(dados.nome));
    if (dup) return falha(409, msgLocal(dup), "nome");
    const item = await prisma.$transaction(async (tx) => {
      if (dados.padrao) await tx.localEstoque.updateMany({ where: { empresaId: ator.empresaId, padrao: true }, data: { padrao: false } });
      return tx.localEstoque.create({ data: { nome: String(dados.nome).trim(), descricao: (dados.descricao as string | null) ?? null, padrao: !!dados.padrao, empresaId: ator.empresaId } });
    });
    return { ok: true, item };
  },
  async editar(existente, dados, ator) {
    if (typeof dados.nome === "string") {
      const dup = await localComNome(ator.empresaId, dados.nome, existente.id);
      if (dup) return falha(409, msgLocal(dup), "nome");
    }
    if (dados.padrao === false && existente.padrao) return falha(409, "Para trocar o local padrão, marque outro local como padrão.", "padrao");
    if (dados.padrao === true && !existente.ativo) return falha(409, "Reative o local antes de marcá-lo como padrão.", "padrao");
    const item = await prisma.$transaction(async (tx) => {
      if (dados.padrao) await tx.localEstoque.updateMany({ where: { empresaId: ator.empresaId, padrao: true, id: { not: existente.id } }, data: { padrao: false } });
      return tx.localEstoque.update({ where: { id: existente.id }, data: dados as { nome?: string; descricao?: string | null; padrao?: boolean } });
    });
    return { ok: true, item };
  },
  async bloqueioAtivo(l, ativo, ator) {
    if (ativo) return null;
    if (l.principal) return `“${l.nome}” guarda o estoque sem local informado e não pode ser inativado.`;
    if (l.padrao) return "O local padrão não pode ser inativado. Marque outro local como padrão.";
    const saldos = await saldosPorLocal(ator.empresaId, null);
    const n = [...saldos.values()].filter((s) => s.some((x) => x.localId === l.id && x.quantidade !== 0)).length;
    return n ? `Há saldo de ${pl(n, "produto", "produtos")} neste local. Transfira o saldo antes de inativar.` : null;
  },
};

const centrosCusto: RegrasCadastro = {
  // A lista conta receitas, despesas e contratos com o centro (na conta ou numa linha do rateio), cada um uma vez
  async enriquecer(itens, empresaId) {
    const ids = itens.map((i) => i.id);
    if (!ids.length) return [];
    // Contado no banco: com 5 anos de contas rateadas, trazer as linhas do rateio levava mais de 3 s
    const usos = await prisma.$queryRaw<{ id: string; receitas: number; despesas: number; contratos: number }[]>`
      WITH receitas AS (
        SELECT centro_custo_id AS centro, id AS conta FROM contas_receber WHERE empresa_id = ${empresaId} AND excluida_em IS NULL AND centro_custo_id = ANY(${ids}::text[])
        UNION
        SELECT x.centro_custo_id, c.id FROM conta_receber_rateio_centros x JOIN conta_receber_rateios r ON r.id = x.rateio_id JOIN contas_receber c ON c.id = r.conta_receber_id
         WHERE x.empresa_id = ${empresaId} AND c.excluida_em IS NULL AND x.centro_custo_id = ANY(${ids}::text[])
      ), despesas AS (
        SELECT centro_custo_id AS centro, id AS conta FROM contas_pagar WHERE empresa_id = ${empresaId} AND centro_custo_id = ANY(${ids}::text[])
        UNION
        SELECT x.centro_custo_id, r.conta_pagar_id FROM conta_pagar_rateio_centros x JOIN conta_pagar_rateios r ON r.id = x.rateio_id
         WHERE x.empresa_id = ${empresaId} AND x.centro_custo_id = ANY(${ids}::text[])
      )
      SELECT i.id, coalesce(r.n, 0)::int AS receitas, coalesce(d.n, 0)::int AS despesas, coalesce(k.n, 0)::int AS contratos
        FROM unnest(${ids}::text[]) AS i(id)
        LEFT JOIN (SELECT centro, count(*) AS n FROM receitas GROUP BY 1) r ON r.centro = i.id
        LEFT JOIN (SELECT centro, count(*) AS n FROM despesas GROUP BY 1) d ON d.centro = i.id
        LEFT JOIN (SELECT centro_custo_id AS centro, count(*) AS n FROM contratos WHERE empresa_id = ${empresaId} AND centro_custo_id = ANY(${ids}::text[]) GROUP BY 1) k ON k.centro = i.id`;
    const porId = new Map(usos.map(({ id, ...uso }) => [id, uso]));
    return itens.map((i) => ({ ...i, uso: porId.get(i.id)! }));
  },
  async criar(dados, ator) {
    const dup = await centroComNome(ator.empresaId, String(dados.nome));
    if (dup) return falha(409, msgCentro(dup), "nome");
    const cod = await centroComCodigo(ator.empresaId, dados.codigo);
    if (cod) return falha(409, msgCodigoCentro(cod), "codigo");
    const item = await prisma.centroCusto.create({ data: { nome: String(dados.nome), codigo: (dados.codigo as string | null | undefined) ?? null, empresaId: ator.empresaId, ativo: true } });
    return { ok: true, item };
  },
  async editar(existente, dados, ator) {
    if (typeof dados.nome === "string") {
      const dup = await centroComNome(ator.empresaId, dados.nome, existente.id);
      if (dup) return falha(409, msgCentro(dup), "nome");
    }
    const cod = await centroComCodigo(ator.empresaId, dados.codigo, existente.id);
    if (cod) return falha(409, msgCodigoCentro(cod), "codigo");
    const item = await prisma.centroCusto.update({ where: { id: existente.id }, data: dados as { nome?: string; codigo?: string | null } });
    return { ok: true, item };
  },
  // VF-10: o aviso contava só as contas a pagar; um centro usado no receber, num rateio ou num contrato dizia "Não está em uso"
  async impacto(c, empresaId) {
    const noPagar = { empresaId, OR: [{ centroCustoId: c.id }, { rateios: { some: { centros: { some: { centroCustoId: c.id } } } } }] };
    const noReceber = { empresaId, OR: [{ centroCustoId: c.id }, { rateios: { some: { centros: { some: { centroCustoId: c.id } } } } }] };
    const [semChave, contas, abertas, receber, receberAbertas, contratos, recorrencias, automacoes, fornecedores, notas, orcamentos, pedidos, produtos, servicos] = await Promise.all([
      centroSemChave(empresaId, c.id, { soAtivas: true }),
      prisma.contaPagar.count({ where: noPagar }),
      prisma.contaPagar.count({ where: { ...noPagar, status: { notIn: ["PAGO_TOTAL", "CANCELADO"] } } }),
      prisma.contaReceber.count({ where: noReceber }),
      prisma.contaReceber.count({ where: { ...noReceber, excluidaEm: null, status: { notIn: ["RECEBIDO", "CANCELADO", "PARCELADO", "PERDA", "RENEGOCIADO"] } } }),
      prisma.contrato.count({ where: { empresaId, centroCustoId: c.id, status: { notIn: ["ENCERRADO", "CANCELADO"] } } }),
      Promise.all([
        prisma.contaPagarRecorrencia.count({ where: { empresaId, centroCustoId: c.id, encerradaEm: null } }),
        prisma.contaReceberRecorrencia.count({ where: { empresaId, centroCustoId: c.id } }),
      ]).then(([p, r]) => p + r),
      prisma.conciliacaoAutomacao.count({ where: { empresaId, centroCustoId: c.id, ativo: true } }),
      prisma.fornecedor.count({ where: { empresaId, centroCustoPadraoId: c.id } }),
      prisma.notaCompra.count({ where: { empresaId, centroCustoId: c.id, status: { not: "LANCADA" } } }),
      // 34ª volta: o centro só num orçamento, num pedido, num produto ou num serviço dizia "Não está em uso"
      prisma.orcamento.count({ where: { empresaId, centroCustoId: c.id, status: { notIn: ["REPROVADO", "CANCELADO"] } } }),
      prisma.pedidoCompraInterno.count({ where: { empresaId, centroCustoId: c.id, status: { in: ["SOLICITADO", "COTANDO", "COMPRADO", "PARCIAL"] } } }),
      prisma.produto.count({ where: { empresaId, centroCustoId: c.id, ativo: true } }),
      prisma.servico.count({ where: { empresaId, centroCustoId: c.id, ativo: true } }),
    ]);
    const avisos: string[] = [];
    const emAberto = (n: number) => (n ? ` (${n} em aberto)` : "");
    const ct = `${pl(contas, "conta a pagar", "contas a pagar")}${emAberto(abertas)}`;
    if (contas) avisos.push(`Usado em ${ct}: seguem com este centro (como “inativo”); só sai das contas novas.`);
    const cr = `${pl(receber, "conta a receber", "contas a receber")}${emAberto(receberAbertas)}`;
    if (receber) avisos.push(`Usado em ${cr}: seguem com este centro (como “inativo”); só sai das contas novas.`);
    if (contratos) avisos.push(`É o centro de ${pl(contratos, "contrato ativo", "contratos ativos")}: as próximas faturas seguem com ele.`);
    const repetem = recorrencias + semChave.repeticoes;
    const rep = pl(repetem, "lançamento que se repete", "lançamentos que se repetem");
    if (repetem) avisos.push(`Está em ${rep}: as próximas contas seguem com ele.`);
    if (semChave.reembolso) avisos.push(`${AVISO_CENTRO_DO_REEMBOLSO}: os próximos reembolsos seguem com ele até a troca.`);
    if (automacoes) avisos.push(`Está em ${pl(automacoes, "regra da conciliação", "regras da conciliação")}.`);
    if (fornecedores) avisos.push(`É o padrão de ${pl(fornecedores, "fornecedor", "fornecedores")}: as próximas notas deles vêm sem centro.`);
    const nt = pl(notas, "nota de compra ainda não lançada", "notas de compra ainda não lançadas");
    if (notas) avisos.push(`Está em ${nt}: o lançamento pode seguir assim ou o centro pode ser trocado antes.`);
    if (orcamentos) avisos.push(`É o centro de ${pl(orcamentos, "orçamento", "orçamentos")}: a fatura segue com ele.`);
    const pd = pl(pedidos, "pedido de compra em andamento", "pedidos de compra em andamento");
    if (pedidos) avisos.push(`É o centro de ${pd}: a conta a pagar segue com ele.`);
    const catalogo = [produtos ? pl(produtos, "produto", "produtos") : "", servicos ? pl(servicos, "serviço", "serviços") : ""].filter(Boolean).join(" e ");
    if (catalogo) avisos.push(`Está no cadastro de ${catalogo}.`);
    return {
      usos: [
        { rotulo: pl(contas, "conta a pagar", "contas a pagar"), total: contas },
        { rotulo: pl(receber, "conta a receber", "contas a receber"), total: receber },
        { rotulo: pl(contratos, "contrato ativo", "contratos ativos"), total: contratos },
        { rotulo: pl(repetem, "repetição", "repetições"), total: repetem },
        { rotulo: "centro dos reembolsos", total: semChave.reembolso ? 1 : 0 },
        { rotulo: pl(automacoes, "regra da conciliação", "regras da conciliação"), total: automacoes },
        { rotulo: pl(fornecedores, "fornecedor (padrão)", "fornecedores (padrão)"), total: fornecedores },
        { rotulo: pl(notas, "nota não lançada", "notas não lançadas"), total: notas },
        { rotulo: pl(orcamentos, "orçamento", "orçamentos"), total: orcamentos },
        { rotulo: pd, total: pedidos },
        { rotulo: pl(produtos, "produto", "produtos"), total: produtos },
        { rotulo: pl(servicos, "serviço", "serviços"), total: servicos },
      ],
      avisos,
    };
  },
};

/** D1: os motivos de pausa padrão nascem antes da 1ª lista (o escritório vê e edita antes de o técnico pausar) */
const motivosPausa: RegrasCadastro = {
  antesDeListar: async (empresaId) => { const { motivosDaEmpresa } = await import("@/lib/pausas/servidor"); await motivosDaEmpresa(empresaId); },
};

/* ───────── NF-e de produto (PR1): naturezas de operação e regras fiscais ───────── */
const msgNatureza = (n: { nome: string; ativo: boolean }) =>
  `Já existe a natureza “${n.nome}”${n.ativo ? "" : " (inativa: reative em vez de cadastrar de novo)"}.`;
async function naturezaComNome(empresaId: string, nome: unknown, exceto?: string) {
  if (typeof nome !== "string") return null;
  return prisma.naturezaOperacao.findFirst({
    where: { empresaId, ...(await mesmoNome("naturezaOperacao", empresaId, nome)), ...(exceto ? { NOT: { id: exceto } } : {}) },
    select: { nome: true, ativo: true },
  });
}
const naturezasOperacao: RegrasCadastro = {
  antesDeListar: async (empresaId) => { const { garantirNaturezas } = await import("@/lib/nfe/fiscal-produto-server"); await garantirNaturezas(empresaId); },
  async criar(dados, ator) {
    const dup = await naturezaComNome(ator.empresaId, dados.nome);
    if (dup) return falha(409, msgNatureza(dup), "nome");
    const item = await prisma.naturezaOperacao.create({ data: { ...(dados as any), empresaId: ator.empresaId, ativo: true } });
    return { ok: true, item };
  },
  async editar(existente, dados, ator) {
    if ("nome" in dados) { const dup = await naturezaComNome(ator.empresaId, dados.nome, existente.id as string); if (dup) return falha(409, msgNatureza(dup), "nome"); }
    return { ok: true, item: await prisma.naturezaOperacao.update({ where: { id: existente.id as string }, data: dados as any }) };
  },
};

/**
 * Regra fiscal: natureza e produto da empresa (escolha nova, ativa); produto OU NCM (os dois juntos não: o produto já
 * tem NCM); CSOSN 101 pede a alíquota do crédito, e fora do 101 a alíquota não fica gravada.
 */
async function conferirRegraFiscal(d: Record<string, unknown>, empresaId: string, existente?: Record<string, unknown>): Promise<{ erro: string; campo: string } | null> {
  const depois = { ...(existente ?? {}), ...d };
  if (depois.produtoId && depois.ncm) return { erro: "Escolha um produto ou um NCM, não os dois: o produto já tem NCM.", campo: d.ncm ? "ncm" : "produtoId" };
  if (depois.csosn === "101" && (depois.aliquotaCreditoSn == null || Number(depois.aliquotaCreditoSn) <= 0))
    return { erro: "No CSOSN 101, informe a alíquota do crédito de ICMS.", campo: "aliquotaCreditoSn" };
  try {
    if ("naturezaId" in d) await validarRefEmpresa("naturezaOperacao", d.naturezaId as string | null, empresaId, "Natureza de operação", { novoAtivo: true, manter: [existente?.naturezaId as string | null] });
  } catch (e) { if (e instanceof ErroRefEmpresa) return { erro: e.message, campo: "naturezaId" }; throw e; }
  try {
    if ("produtoId" in d) await validarRefEmpresa("produto", d.produtoId as string | null, empresaId, "Produto", { novoAtivo: true, manter: [existente?.produtoId as string | null] });
  } catch (e) { if (e instanceof ErroRefEmpresa) return { erro: e.message, campo: "produtoId" }; throw e; }
  return null;
}
const INCLUIR_REGRA = CADASTROS["regras-fiscais"].incluir as any;
const regrasFiscais: RegrasCadastro = {
  async criar(dados, ator) {
    const erro = await conferirRegraFiscal(dados, ator.empresaId);
    if (erro) return falha(400, erro.erro, erro.campo);
    const data = { ...dados, aliquotaCreditoSn: dados.csosn === "101" ? dados.aliquotaCreditoSn : null };
    const item = await prisma.regraFiscalProduto.create({ data: { ...(data as any), empresaId: ator.empresaId, ativo: true }, include: INCLUIR_REGRA });
    return { ok: true, item };
  },
  async editar(existente, dados, ator) {
    const erro = await conferirRegraFiscal(dados, ator.empresaId, existente);
    if (erro) return falha(400, erro.erro, erro.campo);
    const csosn = (dados.csosn ?? existente.csosn) as string;
    const data = csosn === "101" ? dados : { ...dados, aliquotaCreditoSn: null };
    const item = await prisma.regraFiscalProduto.update({ where: { id: existente.id as string }, data: data as any, include: INCLUIR_REGRA });
    return { ok: true, item };
  },
};

/**
 * NF-e de produto (PR2): série da NF-e. O ambiente não vem da tela: o servidor grava o liberado (só homologação por
 * enquanto). Uma série por número no ambiente; uma padrão por empresa e ambiente (marcar outra tira a anterior); a
 * padrão não deixa de ser padrão sozinha nem fica inativa (a emissão precisa de uma).
 */
const msgSerieDup = (n: unknown) => `Já existe a série ${n}. Edite a que existe ou use outro número.`;
/** O nome que a lista, o menu e a busca mostram (a série não tem nome próprio) */
const nomeDaSerie = (n: number) => `Série ${n}`;
const PADRAO_SAI_SOZINHA = "Para trocar a série padrão, marque outra como padrão: esta deixa de ser na hora.";
/**
 * Caçada FC3-3: o próximo número não volta para um número já usado na série. Antes, baixar de 3 para 2 travava toda
 * emissão: o número 2 batia no índice único (série + número), a reserva desfazia e cada Emitir dava erro 500.
 */
async function proximoNumeroUsado(empresaId: string, ambiente: string, serie: number, proximo: number) {
  const ultima = await prisma.notaFiscalProduto.aggregate({ where: { empresaId, ambiente, serie }, _max: { numero: true } });
  const maior = ultima._max.numero ?? 0;
  return proximo <= maior ? falha(422, `A série ${serie} já usou até o número ${maior}: o próximo precisa ser ${maior + 1} ou mais.`, "proximoNumero") : null;
}
const seriesNfe: RegrasCadastro = {
  antesDeListar: async (empresaId) => { const { garantirSerieNfe } = await import("@/lib/nfe/numeracao-nfe-server"); await garantirSerieNfe(empresaId); },
  async criar(dados, ator) {
    const { AMBIENTE_NFE_LIBERADO } = await import("@/lib/nfe/serie-nfe");
    const ambiente = AMBIENTE_NFE_LIBERADO;
    if (await prisma.nfeSerie.findFirst({ where: { empresaId: ator.empresaId, ambiente, serie: dados.serie as number }, select: { id: true } }))
      return falha(409, msgSerieDup(dados.serie), "serie");
    const usado = await proximoNumeroUsado(ator.empresaId, ambiente, dados.serie as number, Number(dados.proximoNumero ?? 1));
    if (usado) return usado;
    const item = await prisma.$transaction(async (tx) => {
      // A primeira série do ambiente é a padrão, marcada ou não
      const temOutra = await tx.nfeSerie.count({ where: { empresaId: ator.empresaId, ambiente } });
      const padrao = !temOutra || dados.padrao === true;
      if (padrao) await tx.nfeSerie.updateMany({ where: { empresaId: ator.empresaId, ambiente, padrao: true }, data: { padrao: false } });
      return tx.nfeSerie.create({ data: { ...(dados as any), nome: nomeDaSerie(dados.serie as number), padrao, ambiente, empresaId: ator.empresaId, ativo: true } });
    });
    return { ok: true, item };
  },
  async editar(existente, dados, ator) {
    const ambiente = existente.ambiente as string;
    if ("serie" in dados && dados.serie !== existente.serie
      && await prisma.nfeSerie.findFirst({ where: { empresaId: ator.empresaId, ambiente, serie: dados.serie as number, NOT: { id: existente.id } }, select: { id: true } }))
      return falha(409, msgSerieDup(dados.serie), "serie");
    if (existente.padrao && dados.padrao === false) return falha(422, PADRAO_SAI_SOZINHA, "padrao");
    if ("proximoNumero" in dados || "serie" in dados) {
      const usado = await proximoNumeroUsado(ator.empresaId, ambiente, Number(dados.serie ?? existente.serie), Number(dados.proximoNumero ?? existente.proximoNumero));
      if (usado) return usado;
    }
    if (dados.padrao === true && existente.ativo === false) return falha(422, "Ative a série antes de marcá-la como padrão.", "padrao");
    const item = await prisma.$transaction(async (tx) => {
      if (dados.padrao === true && !existente.padrao)
        await tx.nfeSerie.updateMany({ where: { empresaId: ator.empresaId, ambiente, padrao: true }, data: { padrao: false } });
      return tx.nfeSerie.update({ where: { id: existente.id }, data: { ...(dados as any), ...("serie" in dados && { nome: nomeDaSerie(dados.serie as number) }) } });
    });
    return { ok: true, item };
  },
  async bloqueioAtivo(s, ativo) {
    return !ativo && s.padrao ? "Esta é a série padrão. Marque outra como padrão antes de inativar." : null;
  },
};

/* ───────── Portal rodada 2 (B+C): tipos de problema e motivos de urgência ───────── */
/** O tipo de OS sugerido é da empresa; escolha NOVA precisa estar ativa (manter o atual, mesmo inativo, é aceito) */
const tiposProblema: RegrasCadastro = {
  antesDeListar: async (empresaId) => { const { garantirTiposProblema } = await import("@/lib/portal/chamado-urgencia-server"); await garantirTiposProblema(empresaId); },
  criar: (dados, ator) => comRef(async () => {
    await validarRefEmpresa("tipoOs", dados.tipoOsId as string | null, ator.empresaId, "Tipo de OS", { novoAtivo: true });
    const item = await umPorVez("tipos-problema", dados, ator, (tx) => tx.tipoProblema.create({ data: { ...(dados as any), empresaId: ator.empresaId, ativo: true }, include: { tipoOs: { select: { id: true, nome: true, cor: true } } } }));
    return { ok: true, item };
  }),
  editar: (existente, dados, ator) => comRef(async () => {
    if ("tipoOsId" in dados) await validarRefEmpresa("tipoOs", dados.tipoOsId as string | null, ator.empresaId, "Tipo de OS", { novoAtivo: true, manter: [existente.tipoOsId as string | null] });
    const item = await prisma.tipoProblema.update({ where: { id: existente.id }, data: dados as any, include: { tipoOs: { select: { id: true, nome: true, cor: true } } } });
    return { ok: true, item };
  }),
};
/**
 * A17: tipos de OS — "Materiais ao concluir" vazio vira o padrão pela aba Materiais (com a aba, OBRIGATORIO; sem ela,
 * NAO_USA), gravado no tipo: a regra do app nunca adivinha (lib/tecnico/materiais-concluir › materiaisAoConcluirPadrao).
 */
const tiposOs: RegrasCadastro = {
  criar: async (dados, ator) => {
    const abaMateriais = dados.abaMateriais !== false;
    const item = await umPorVez("tipos-os", dados, ator, (tx) => tx.tipoOs.create({ data: {
      ...(dados as any), empresaId: ator.empresaId, ativo: true,
      materiaisAoConcluir: (dados.materiaisAoConcluir as string | null | undefined) ?? materiaisAoConcluirPadrao(abaMateriais),
    } }));
    // Formulários, modelo único: o tipo de OS novo que usa o checklist geral ganha os vínculos dele
    if (item.checklistGeral) await espelharChecklistDaEmpresa(prisma, ator.empresaId);
    return { ok: true, item };
  },
  editar: async (existente, dados, ator) => {
    const data = { ...dados };
    if ("materiaisAoConcluir" in data && data.materiaisAoConcluir == null) {
      data.materiaisAoConcluir = materiaisAoConcluirPadrao((data.abaMateriais ?? existente.abaMateriais) !== false);
    }
    const item = await prisma.tipoOs.update({ where: { id: existente.id as string }, data: data as any });
    if ("checklistGeral" in data) await espelharChecklistDaEmpresa(prisma, ator.empresaId);
    return { ok: true, item };
  },
};
const motivosUrgencia: RegrasCadastro = {
  antesDeListar: async (empresaId) => { const { motivosUrgenciaDaEmpresa } = await import("@/lib/portal/chamado-urgencia-server"); await motivosUrgenciaDaEmpresa(empresaId); },
};

/**
 * OS igual ao Field (parte 12): marcador e classificação têm o NOME ÚNICO na empresa (sem caixa). Repetido: 409 no
 * campo nome. Um inativo com o mesmo nome volta (reativado, com a cor nova), como no "+ Adicionar" da OS.
 */
function nomeUnico(modelo: "osMarcador" | "classificacaoAtividade", rotulo: string): RegrasCadastro {
  const t = () => (modelo === "osMarcador" ? prisma.osMarcador : prisma.classificacaoAtividade) as any;
  const igual = async (empresaId: string, nome: string, fora?: string) =>
    t().findFirst({ where: { empresaId, ...(await mesmoNome(modelo, empresaId, nome)), ...(fora ? { id: { not: fora } } : {}) } });
  return {
    criar: async (dados, ator) => {
      const nome = String(dados.nome ?? "").trim();
      const existe = await igual(ator.empresaId, nome);
      if (existe?.ativo) return falha(409, `Já existe ${rotulo} com esse nome.`, "nome");
      const item = existe
        ? await t().update({ where: { id: existe.id }, data: { ...dados, nome, ativo: true } })
        : await t().create({ data: { ...dados, nome, empresaId: ator.empresaId, ativo: true } });
      return { ok: true, item };
    },
    editar: async (existente, dados, ator) => {
      if (typeof dados.nome === "string") {
        const nome = dados.nome.trim();
        if (await igual(ator.empresaId, nome, String(existente.id))) return falha(409, `Já existe ${rotulo} com esse nome.`, "nome");
        dados = { ...dados, nome };
      }
      return { ok: true, item: await t().update({ where: { id: existente.id }, data: dados }) };
    },
  };
}

export const REGRAS: Partial<Record<EntidadeCadastro, RegrasCadastro>> = {
  "os-marcadores": nomeUnico("osMarcador", "um marcador"),
  "classificacoes-atividade": nomeUnico("classificacaoAtividade", "uma classificação"),
  "motivos-pausa": motivosPausa,
  feriados,
  "naturezas-operacao": naturezasOperacao,
  "regras-fiscais": regrasFiscais,
  "series-nfe": seriesNfe,
  "tipos-problema": tiposProblema,
  "tipos-os": tiposOs,
  "motivos-urgencia": motivosUrgencia,
  produtos,
  servicos,
  "perfis-acesso": perfis,
  "modelos-encargos": modelos,
  usuarios,
  "tipos-equipamento": tiposEquipamento,
  "tabelas-preco": tabelasPreco,
  "termos-referencia": termos,
  "modelos-prazo": modelosPrazo,
  fornecedores,
  "centros-custo": centrosCusto,
  "contas-bancarias": contasBancarias,
  "categorias-produto": categoriasProduto,
  "unidades-medida": unidadesMedida,
  "locais-estoque": locaisEstoque,
  "kits-material": kitsMaterial,
  // A divisão da comissão por cargo guarda o cargo sem chave no banco: excluído, a parte dele sumia da divisão
  cargos: {
    usosDoPar: async (c) => {
      const [comissoes, admissao] = await Promise.all([comissoesComCargo(String(c.empresaId), c.id), admissoesComCargo(String(c.empresaId), c.id)]);
      return [...(comissoes ? [{ rotulo: pl(comissoes, "regra de comissão", "regras de comissão"), total: comissoes }] : []), ...(admissao ? [{ rotulo: pl(admissao, "documento da admissão", "documentos da admissão"), total: admissao }] : [])];
    },
  },
  // O modelo que vai junto com o contrato da admissão: inativo, ou com campo que só o RH preenche, a pessoa ficaria sem ele
  "modelos-documento": {
    bloqueioAtivo: async (m, ativo, ator) => (!ativo && (await modeloNaAdmissao(ator.empresaId, m.id)) ? MSG_MODELO_NA_FILA : null),
    bloqueioEditar: async (m, dados) => {
      const motivo = motivoForaDaFila({ ...m, ...dados } as unknown as ModeloParaFila);
      return motivo && (await modeloNaAdmissao(String(m.empresaId), m.id)) ? `${motivo}. ${MSG_MODELO_NA_FILA}` : null;
    },
  },
};
