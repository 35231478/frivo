import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { ocultaDadosPessoais, pode, type Acao, type Permissoes } from "@/lib/permissoes";
import { ehEntidadeImportacao, IMPORTACOES, MODULO_DA_IMPORTACAO, PERMISSOES_EXPORTACAO, PERMISSOES_IMPORTACAO, type EntidadeImportacao } from "@/lib/importacao/entidades";
import { temRequisito } from "@/lib/importacao/servidor";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { temModulo } from "@/lib/modulos/servidor";
import { exigirPermissao } from "@/lib/permissoes-server";
import { corpoDoArquivo, corpoDoTexto } from "@/lib/pdf/fluxo";

/** Planilha de um módulo que a empresa desligou: 403 com o motivo (permissão é do usuário, módulo é da empresa). */
async function moduloDesligado(entidade: EntidadeImportacao, empresaId: string) {
  const m = MODULO_DA_IMPORTACAO[entidade];
  if (!m || (await temModulo(empresaId, m))) return null;
  return NextResponse.json({ erro: MSG_MODULO_DESLIGADO(m), modulo: m }, { status: 403 });
}

export type Ctx = { params: Promise<{ entidade: string }> };

/**
 * Sessão + cadastro + permissão de CRIAR (importar). `podeAtualizar` = permissão de editar.
 * A empresa vem SEMPRE da sessão — nada da planilha decide empresa.
 */
export async function exigirImportacao(ctx: Ctx): Promise<
  | { ok: true; entidade: EntidadeImportacao; empresaId: string; usuarioId: string | null; usuarioNome: string; papel?: string; podeAtualizar: boolean; permitido: (m: string, a: Acao) => boolean; ator: { role?: string; permissoes: Permissoes } }
  | { ok: false; resposta: NextResponse }
> {
  const { entidade } = await ctx.params;
  if (!ehEntidadeImportacao(entidade)) return { ok: false, resposta: NextResponse.json({ erro: "Importação não disponível para este cadastro." }, { status: 404 }) };
  const session = await auth();
  const u = session?.user;
  if (!u) return { ok: false, resposta: NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 }) };
  const doApp = bloqueioPainelTecnico(session);
  if (doApp) return { ok: false, resposta: doApp };
  const permissoes = (u.permissoes ?? {}) as Permissoes;
  const req = PERMISSOES_IMPORTACAO[entidade];
  if (!temRequisito(req.criar, permissoes, u.role))
    return { ok: false, resposta: NextResponse.json({ erro: `Sem permissão para importar ${IMPORTACOES[entidade].plural}. Fale com o administrador.` }, { status: 403 }) };
  const desligado = await moduloDesligado(entidade, u.empresaId);
  if (desligado) return { ok: false, resposta: desligado };
  return {
    ok: true, entidade, empresaId: u.empresaId, usuarioId: u.id ?? null, usuarioNome: u.name || "Usuário", papel: u.role ?? undefined, podeAtualizar: temRequisito(req.editar, permissoes, u.role),
    permitido: (m, a) => pode(permissoes, m, a, u.role),
    // SEG-02: quem importa, para a trava da troca do e-mail de um login do app
    ator: { role: u.role ?? undefined, permissoes },
  };
}

/** Baixar a planilha: sessão + cadastro + permissão de VER o módulo da lista. Empresa sempre da sessão. */
export async function exigirExportacao(ctx: Ctx): Promise<
  | { ok: true; entidade: EntidadeImportacao; empresaId: string; usuarioId: string; papel?: string; semCpf: boolean; permitido: (m: string, a: Acao) => boolean }
  | { ok: false; resposta: NextResponse }
> {
  const { entidade } = await ctx.params;
  if (!ehEntidadeImportacao(entidade)) return { ok: false, resposta: NextResponse.json({ erro: "Exportação não disponível para este cadastro." }, { status: 404 }) };
  const session = await auth();
  const u = session?.user;
  if (!u) return { ok: false, resposta: NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 }) };
  const doApp = bloqueioPainelTecnico(session);
  if (doApp) return { ok: false, resposta: doApp };
  if (!temRequisito(PERMISSOES_EXPORTACAO[entidade], (u.permissoes ?? {}) as Permissoes, u.role))
    return { ok: false, resposta: NextResponse.json({ erro: `Sem permissão para baixar a planilha de ${IMPORTACOES[entidade].plural}. Fale com o administrador.` }, { status: 403 }) };
  const desligado = await moduloDesligado(entidade, u.empresaId);
  if (desligado) return { ok: false, resposta: desligado };
  const permissoes = (u.permissoes ?? {}) as Permissoes;
  // Perfil com "Ocultar CPF, RG e documentos": a planilha de colaboradores é por CPF (não sai) e a de veículos vai sem o
  // CPF do responsável
  const semCpf = ocultaDadosPessoais(permissoes, u.role);
  if (semCpf && entidade === "colaboradores")
    return { ok: false, resposta: NextResponse.json({ erro: "Sem permissão para ver CPF, RG e documentos do colaborador. Fale com o administrador." }, { status: 403 }) };
  return { ok: true, entidade, empresaId: u.empresaId, usuarioId: u.id, papel: u.role ?? undefined, semCpf, permitido: (m, a) => pode(permissoes, m, a, u.role) };
}

export const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const anexo = (corpo: Uint8Array | string, tipo: string, nome: string) =>
  new NextResponse(typeof corpo === "string" ? corpoDoTexto(corpo) : corpoDoArquivo(corpo), { headers: { "Content-Type": tipo, "Content-Disposition": `attachment; filename="${nome}"`, "Cache-Control": "no-store" } });

/**
 * "Fotos dos equipamentos": quem pode importar é quem EDITA equipamentos (prender uma foto é editar o equipamento),
 * com o módulo de equipamentos ligado. A empresa vem SEMPRE da sessão — nada da planilha decide empresa.
 */
export async function exigirImportarFotos() {
  const guard = await exigirPermissao("equipamentos", "editar");
  if (guard.erro) return { ok: false as const, resposta: guard.resposta };
  // Importar planilha é do painel: o app do colaborador não chega aqui, mesmo com "Editar equipamentos" no perfil
  const doApp = bloqueioPainelTecnico(guard.session);
  if (doApp) return { ok: false as const, resposta: doApp };
  const u = guard.session.user!;
  if (!(await temModulo(u.empresaId, "equipamentos")))
    return { ok: false as const, resposta: NextResponse.json({ erro: MSG_MODULO_DESLIGADO("equipamentos"), modulo: "equipamentos" }, { status: 403 }) };
  return { ok: true as const, empresaId: u.empresaId as string, usuarioId: (u.id as string | undefined) ?? null };
}

/** "Etiquetas QR dos equipamentos": a mesma permissão das fotos, mais o módulo QR Codes ligado (cria etiqueta nova). */
export async function exigirImportarEtiquetas() {
  const g = await exigirImportarFotos();
  if (!g.ok || (await temModulo(g.empresaId, "qrcodes"))) return g;
  return { ok: false as const, resposta: NextResponse.json({ erro: MSG_MODULO_DESLIGADO("qrcodes"), modulo: "qrcodes" }, { status: 403 }) };
}
