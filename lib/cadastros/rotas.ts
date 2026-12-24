import { conferirEdicaoDoCadastro } from "@/lib/cadastros/ao-mesmo-tempo";
import { NextRequest, NextResponse } from "next/server";
import { urlBasePublica } from "@/lib/acesso/recuperacao";
import { auth } from "@/lib/auth";
import { pode, type Permissoes } from "@/lib/permissoes";
import { definirAtivoCadastro, statusHttp, verificarAtivoCadastro, type ContextoItem } from "@/lib/acoes-massa/regras";
import type { Ator, Registro } from "@/lib/cadastros/especificos";
import {
  CADASTROS, ehEntidadeCadastro, lerFiltroAtivo, type AcaoCadastro, type DefCadastro, type EntidadeCadastro, type FiltroAtivo,
} from "@/lib/cadastros/registro";
import { criarCadastro, editarCadastro, excluirCadastro, impactoCadastro, listarCadastro, listarCadastroPaginado, obterBruto, obterCadastro, sugestoesCadastro } from "@/lib/cadastros/servidor";
import { paramsDe, pediuPaginacao } from "@/lib/listagem";
import { MSG_MODULO_DESLIGADO, moduloDaPermissao, permissaoDeModuloDesligado } from "@/lib/modulos/catalogo";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { semPrecoDeVenda, usuarioVeCustoDeCompra, usuarioVePrecoDeVenda } from "@/lib/estoque/custo-acesso";
import { EXCLUIR_SEM_USO, excluirSemUso, previaExcluir } from "@/lib/cadastros/excluir-sem-uso";

/**
 * Handlers HTTP dos cadastros padronizados. Os mesmos atendem:
 *  - a rota genérica /api/cadastros/[entidade] (+ /[id], /[id]/impacto);
 *  - as rotas antigas (/api/produtos, /api/servicos, /api/cargos, /api/categorias-financeiras), que só
 *    fixam a entidade — uma regra só, sem duplicar validação.
 *
 *   GET    coleção   ?ativo=sim|nao|todos &q=busca        (listar: a lista inteira, como sempre)
 *                     + &pagina=&por=&ordem=&dir=          (paginado: { itens, total, pagina, porPagina, contagens })
 *                     + &sugestoes=1                       (as ~5 que mais combinam com ?q=)
 *   POST   coleção   { campos }                             (criar — campo desconhecido = 400)
 *   GET    item                                             (obter)
 *   PATCH  item      { campos } e/ou { ativo }              (editar parcial / inativar / reativar)
 *   PUT    item      = PATCH (compatibilidade)
 *   DELETE item      { motivo? }                            (inativar — nunca apaga)
 *   GET    item/impacto                                     (quantos registros usam)
 *   GET    item/excluir · POST item/excluir                 (D-09: prévia e excluir de vez, só sem uso)
 * empresaId vem SEMPRE da sessão; permissão conferida por ação.
 */

type Ctx = { params: Promise<Record<string, string>> };
type Sessao = { user: { id: string; name?: string | null; email?: string | null; empresaId: string; role?: string; permissoes: unknown } };

const json = (corpo: unknown, status = 200) => NextResponse.json(corpo, { status });

/** Sessão + permissão da ação (requisito null = basta estar logado). */
export async function exigirCadastro(def: DefCadastro, acao: AcaoCadastro): Promise<{ sessao: Sessao } | { resposta: NextResponse }> {
  const session = (await auth()) as Sessao | null;
  if (!session?.user) return { resposta: json({ erro: "Sessão encerrada. Entre de novo." }, 401) };
  const req = def.permissoes[acao];
  const u = session.user;
  if (req && !req.some(([m, a]) => pode(u.permissoes as Permissoes, m, a, u.role)))
    return { resposta: json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, 403) };
  // Loja de Módulos: GRAVAR um cadastro que só existe para um módulo desligado (ex.: modelos de documento
  // com Documentos do colaborador desligado) é criar coisa nova nele → 403 com o módulo. Ler continua
  // (o histórico aparece), e cadastro que também serve ao núcleo (fornecedor: "Configurações › Gerenciar")
  // nunca é barrado para quem tem essa outra porta — basta UM requisito QUE A PESSOA TEM fora de módulo desligado.
  if (req?.length && acao !== "listar" && u.empresaId) {
    const desligados = await modulosDesligados(u.empresaId);
    const minhas = req.filter(([m, a]) => pode(u.permissoes as Permissoes, m, a, u.role));
    const barra = minhas.map(([m, a]) => (permissaoDeModuloDesligado(desligados, m, a) ? moduloDaPermissao(m, a) : null));
    if (barra.every(Boolean)) return { resposta: json({ erro: MSG_MODULO_DESLIGADO(barra[0]!), modulo: barra[0] }, 403) };
  }
  return { sessao: session };
}

async function resolver(ctx: Ctx | undefined, fixa?: EntidadeCadastro) {
  const p: Record<string, string> = (await ctx?.params) ?? {};
  const entidade = fixa ?? p.entidade;
  return { def: entidade && ehEntidadeCadastro(entidade) ? CADASTROS[entidade] : null, id: p.id };
}
const naoExiste = () => json({ erro: "Cadastro inexistente" }, 404);
/** A gravação recusada: `{ erro }` de sempre + `campos` (ERRO NO CAMPO) quando o erro pertence a um campo do formulário */
const recusa = (r: { erro: string; campos?: Record<string, string>; status: number }) =>
  json(r.campos && Object.keys(r.campos).length ? { erro: r.erro, campos: r.campos } : { erro: r.erro }, r.status);

const COM_PRECO: readonly EntidadeCadastro[] = ["produtos", "servicos", "kits-material", "tabelas-preco"];
/**
 * SEG-10: as colunas `soComCusto` do cadastro só saem para quem vê o custo de compra (a regra única de
 * lib/estoque/custo-acesso, a mesma do catálogo da OS). Vale para a lista, a página, o registro e a resposta da gravação.
 * O preço de venda do catálogo segue o mesmo caminho: só vai para quem abre alguma tela que o mostra.
 */
function conformeQuemVe<T>(def: DefCadastro, user: Sessao["user"], original: T): T {
  // Pelo JSON: o decimal do banco e a data viram o texto que a resposta já mandaria
  const dado = COM_PRECO.includes(def.entidade) && !usuarioVePrecoDeVenda(user) ? semPrecoDeVenda(JSON.parse(JSON.stringify(original ?? null))) as T : original;
  const campos = def.soComCusto;
  if (!campos?.length || usuarioVeCustoDeCompra(user)) return dado;
  const tirar = (r: unknown) => {
    if (!r || typeof r !== "object") return r;
    const c = { ...(r as Record<string, unknown>) };
    for (const k of campos) delete c[k];
    return c;
  };
  if (Array.isArray(dado)) return dado.map(tirar) as T;
  const d = dado as Record<string, unknown> | null;
  if (d && Array.isArray(d.itens) && "total" in d) return { ...d, itens: d.itens.map(tirar) } as T; // a página
  return tirar(dado) as T;
}

/** Quem age, a partir da sessão (acessos atuais conferidos pelo Auth a cada requisição). */
function atorDe(s: Sessao, req?: NextRequest): Ator {
  const u = s.user;
  return { id: u.id, nome: u.name ?? "usuário", empresaId: u.empresaId, role: u.role, permissoes: (u.permissoes ?? {}) as Permissoes, baseUrl: req ? urlBasePublica(req.nextUrl.origin) : undefined };
}
const ctxDe = (a: Ator): ContextoItem => ({ empresaId: a.empresaId, usuarioId: a.id, usuarioNome: a.nome, origem: "individual", role: a.role, permissoes: a.permissoes });

async function lerCorpo(req: NextRequest): Promise<Record<string, unknown> | null> {
  const c = await req.json().catch(() => null);
  return c && typeof c === "object" && !Array.isArray(c) ? (c as Record<string, unknown>) : null;
}

/** Coleção: listar e criar. `ativoPadrao`: as rotas antigas devolvem todos (como sempre fizeram). */
export function rotasColecao(fixa?: EntidadeCadastro, opts: { ativoPadrao?: FiltroAtivo } = {}) {
  return {
    async GET(req: NextRequest, ctx: Ctx) {
      const { def } = await resolver(ctx, fixa);
      if (!def) return naoExiste();
      const g = await exigirCadastro(def, "listar");
      if ("resposta" in g) return g.resposta;
      const sp = req.nextUrl.searchParams;
      const f = {
        ativo: lerFiltroAtivo(sp.get("ativo"), opts.ativoPadrao ?? "sim"), q: sp.get("q"),
        // Filtros por vínculo declarados no registro (?categoria=id | sem)
        filtros: Object.fromEntries((def.filtros ?? []).map((fl) => [fl.param, sp.get(fl.param)])),
      };
      const empresaId = g.sessao.user.empresaId;
      if (sp.get("sugestoes") === "1") return json({ sugestoes: await sugestoesCadastro(def, empresaId, f) });
      // Paginado só quando pedido (?pagina/?por): os seletores das outras telas continuam recebendo a lista
      const u = g.sessao.user;
      if (pediuPaginacao(paramsDe(sp))) return json(conformeQuemVe(def, u, await listarCadastroPaginado(def, empresaId, f, paramsDe(sp))));
      return json(conformeQuemVe(def, u, await listarCadastro(def, empresaId, f, sp.get("custo") === "1")));
    },
    async POST(req: NextRequest, ctx: Ctx) {
      const { def } = await resolver(ctx, fixa);
      if (!def) return naoExiste();
      const g = await exigirCadastro(def, "criar");
      if ("resposta" in g) return g.resposta;
      const corpo = await lerCorpo(req);
      if (!corpo) return json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, 400);
      const ator = atorDe(g.sessao, req);
      const r = await criarCadastro(def, ator, corpo);
      return r.ok ? json(conformeQuemVe(def, g.sessao.user, r.item), 201) : recusa(r);
    },
  };
}

/** Item: obter, editar parcial (PATCH/PUT), inativar (DELETE). */
export function rotasItem(fixa?: EntidadeCadastro) {
  async function editar(req: NextRequest, ctx: Ctx) {
    const { def, id } = await resolver(ctx, fixa);
    if (!def || !id) return naoExiste();
    const corpo = await lerCorpo(req);
    if (!corpo) return json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, 400);
    const { ativo, ...enviados } = corpo;
    if (ativo !== undefined && typeof ativo !== "boolean") return json({ erro: "ativo deve ser true ou false." }, 400);
    const temCampos = Object.keys(enviados).some((k) => k !== "antes" && k !== "gravarPorCima");

    // Todas as permissões ANTES de gravar (ou de responder qualquer coisa): editar campos; inativar/reativar
    let sessao: Sessao | null = null;
    const acoes = [(temCampos || ativo === undefined) && "editar", typeof ativo === "boolean" && (ativo ? "reativar" : "inativar")];
    for (const acao of acoes.filter(Boolean) as AcaoCadastro[]) {
      const g = await exigirCadastro(def, acao);
      if ("resposta" in g) return g.resposta;
      sessao = g.sessao;
    }
    const ator = atorDe(sessao!, req);
    if (!temCampos && ativo === undefined) return json({ erro: "Nada para alterar." }, 400);
    const gravado = "antes" in enviados ? await obterCadastro(def, ator.empresaId, id) : null;
    const { campos, mudou } = conferirEdicaoDoCadastro(def, enviados, gravado ?? {});
    if (mudou) return json(mudou, 409);

    // Inativar/reativar junto com edição: a trava é conferida ANTES de gravar qualquer campo
    if (typeof ativo === "boolean" && temCampos) {
      const bruto = await obterBruto(def, ator.empresaId, id);
      if (!bruto) return json({ erro: "Registro não encontrado. Atualize a página." }, 404);
      if (bruto.ativo !== ativo) {
        const bloqueio = await verificarAtivoCadastro(def.entidade, bruto as Registro, ativo, ctxDe(ator));
        if (bloqueio) return json({ erro: bloqueio }, 409);
      }
    }
    if (temCampos) {
      const r = await editarCadastro(def, ator, id, campos);
      if (!r.ok) return recusa(r);
    }
    // Ativo: a MESMA regra das ações em massa (com as travas do cadastro)
    if (typeof ativo === "boolean") {
      const r = await definirAtivoCadastro(def.entidade, id, ativo, ctxDe(ator));
      if (!r.ok) return json({ erro: r.motivo }, statusHttp(r));
    }
    return json(conformeQuemVe(def, sessao!.user, await obterCadastro(def, ator.empresaId, id)));
  }

  return {
    async GET(_req: NextRequest, ctx: Ctx) {
      const { def, id } = await resolver(ctx, fixa);
      if (!def || !id) return naoExiste();
      const g = await exigirCadastro(def, "listar");
      if ("resposta" in g) return g.resposta;
      const item = await obterCadastro(def, g.sessao.user.empresaId, id);
      return item ? json(conformeQuemVe(def, g.sessao.user, item)) : json({ erro: "Registro não encontrado. Atualize a página." }, 404);
    },
    PATCH: editar,
    PUT: editar,
    async DELETE(_req: NextRequest, ctx: Ctx) {
      const { def, id } = await resolver(ctx, fixa);
      if (!def || !id) return naoExiste();
      const g = await exigirCadastro(def, "inativar");
      if ("resposta" in g) return g.resposta;
      const r = await definirAtivoCadastro(def.entidade, id, false, ctxDe(atorDe(g.sessao)));
      return r.ok ? json({ ok: true, detalhe: r.detalhe }) : json({ erro: r.motivo }, statusHttp(r));
    },
  };
}

/**
 * Excluir de vez (cadastros `excluivel` e os da D-09: fornecedor, centro de custo e modelo de encargos), só sem uso:
 * exige a mesma permissão de inativar. GET = a prévia da D-09 (pode excluir? se não, onde está em uso).
 */
export function rotaExcluir(fixa?: EntidadeCadastro) {
  return {
    async GET(_req: NextRequest, ctx: Ctx) {
      const { def, id } = await resolver(ctx, fixa);
      if (!def || !id || !EXCLUIR_SEM_USO.has(def.entidade)) return naoExiste();
      const g = await exigirCadastro(def, "inativar");
      if ("resposta" in g) return g.resposta;
      const p = await previaExcluir(def.entidade, id, g.sessao.user.empresaId);
      return p ? json(p) : json({ erro: "Registro não encontrado. Atualize a página." }, 404);
    },
    async POST(_req: NextRequest, ctx: Ctx) {
      const { def, id } = await resolver(ctx, fixa);
      if (!def || !id) return naoExiste();
      const g = await exigirCadastro(def, "inativar");
      if ("resposta" in g) return g.resposta;
      // D-09: fornecedor, centro de custo e modelo de encargos (o modelo padrão já é recusado na prévia); os outros com a
      // trava do inativar (perfil padrão, modelo padrão), pelo ator
      const r = EXCLUIR_SEM_USO.has(def.entidade)
        ? await excluirSemUso(def.entidade, id, g.sessao.user.empresaId, g.sessao.user.id)
        : await excluirCadastro(def.entidade, id, g.sessao.user.empresaId, atorDe(g.sessao));
      return r.ok ? json({ ok: true }) : json({ erro: r.erro }, r.status);
    },
  };
}

/** Impacto (antes de inativar): exige a mesma permissão de inativar. */
export function rotaImpacto(fixa?: EntidadeCadastro) {
  return {
    async GET(_req: NextRequest, ctx: Ctx) {
      const { def, id } = await resolver(ctx, fixa);
      if (!def || !id) return naoExiste();
      const g = await exigirCadastro(def, "inativar");
      if ("resposta" in g) return g.resposta;
      const impacto = await impactoCadastro(def.entidade, id, g.sessao.user.empresaId, atorDe(g.sessao));
      return impacto ? json(impacto) : json({ erro: "Registro não encontrado. Atualize a página." }, 404);
    },
  };
}
