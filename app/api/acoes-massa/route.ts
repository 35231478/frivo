import { comLoteDePush } from "@/lib/push/eventos";
import { MSG_MODULO_DESLIGADO, moduloDaPermissao, permissaoDeModuloDesligado } from "@/lib/modulos/catalogo";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { NextRequest, NextResponse } from "next/server";
import { idsNoEscopo } from "@/lib/escopo/proprios-server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { pode, type Permissoes } from "@/lib/permissoes";
import {
  ACOES_ITEM, ENTIDADE, ENTIDADES, MAX_POR_REQUISICAO, MAX_SELECAO, podeAcao, podeExportar, podeVerLista, type Entidade,
} from "@/lib/acoes-massa/acoes";
import { EXECUTORES, gerarCsvExportacao, idsDoFiltro, linhasExportacao, rotulos } from "@/lib/acoes-massa/server";
import { voltaInteiro, type ResultadoItem } from "@/lib/acoes-massa/regras";
import { idDoAvulso, podeVerFornecedores } from "@/lib/clientes/perfis";
import { chaveHojeBR } from "@/lib/fuso";
import { camposParaAplicar } from "@/lib/nfse/aplicar-fiscal";
import { prepararDefinirCategoria } from "@/lib/acoes-massa/categoria-produtos";
import { registrarExportacao } from "@/lib/auditoria/trilha-server";
import { corpoDoTexto } from "@/lib/pdf/fluxo";

/**
 * Ações em massa — endpoint ÚNICO (a tela não faz uma chamada por registro).
 * - acao "inativar" | "reativar" | "gerar-qr" | "aplicar-fiscal" | "cancelar" (só etiqueta QR, irreversível, com motivo
 *   obrigatório): até 500 ids por requisição; a tela divide seleções
 *   maiores em partes (barra de progresso). Cada id passa pela MESMA regra e permissão da ação
 *   individual; id de outra empresa = "não encontrado". Nunca falha o lote inteiro em silêncio:
 *   devolve o resultado de cada id ("X feitas · Y não puderam, com o motivo").
 * - "aplicar-fiscal" (serviços) leva `dados` (só os campos preenchidos), validados UMA vez aqui com o
 *   schema do cadastro; cada serviço grava só o que muda, pela mesma edição da rota individual.
 * - acao "exportar": CSV dos ids escolhidos (ver a lista + "Relatórios › Exportar").
 * - acao "ids-do-filtro": ids que batem no filtro atual da lista (mesmo where da página).
 * Cada requisição é registrada no log do servidor (quem, quando, o quê, quantos).
 */

export const maxDuration = 60;
const PRAZO_MS = 50_000; // para antes do limite da Vercel: o que sobrar volta como "não processado"

const id = z.string().min(1).max(40);
const schema = z.object({
  entidade: z.enum(ENTIDADES),
  acao: z.enum([...ACOES_ITEM, "exportar", "ids-do-filtro"]),
  ids: z.array(id).max(MAX_SELECAO).optional(),
  filtro: z.string().max(4000).optional(),
  motivo: z.string().trim().max(500).optional(),
  /** Campos do formulário da ação (só "aplicar-fiscal") */
  dados: z.record(z.string(), z.unknown()).optional(),
  /** Agrupa as partes de uma mesma ação no log */
  lote: z.object({ id: z.string().max(40), parte: z.number().int().min(1), partes: z.number().int().min(1) }).strict().optional(),
}).strict();

export interface ItemResultado { id: string; rotulo: string; ok: boolean; detalhe?: string; codigo?: string; motivo?: string; qrcodeId?: string; /** Mudou agora e volta inteiro pela ação contrária */ desfaz?: boolean }

function registrar(dados: Record<string, unknown>) {
  // Auditoria das ações em massa (logs do servidor). Cada registro também ganha o rastro da ação
  // individual: histórico da OS / do contrato, anotação nas observações de veículo e colaborador.
  console.info(JSON.stringify({ evento: "acao_em_massa", quando: new Date().toISOString(), ...dados }));
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const user = session.user;
  const permissoes = user.permissoes as Permissoes;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Pedido inválido. Atualize a página e tente de novo.", detalhes: parsed.error.flatten() }, { status: 400 });
  const { entidade, acao, motivo, lote } = parsed.data;
  const empresaId = user.empresaId;
  const quem = { usuarioId: user.id, usuario: user.name ?? user.email, empresaId };

  // ── Ids do filtro atual ──
  if (acao === "ids-do-filtro") {
    if (!podeVerLista(permissoes, user.role, entidade)) return NextResponse.json({ erro: "Sem permissão para esta lista. Fale com o administrador." }, { status: 403 });
    return NextResponse.json(await idsDoFiltro(entidade, parsed.data.filtro ?? "", empresaId, user));
  }

  // COM-1: "Ver só os próprios" — id de outro vendedor some da seleção (não exporta nem altera)
  let ids = await idsNoEscopo(user, entidade, [...new Set(parsed.data.ids ?? [])]);
  // Tela única: quem não vê fornecedores não mexe nem exporta quem é só fornecedor ("f:<id>")
  if (entidade === "clientes" && !podeVerFornecedores((m, a) => pode(permissoes, m, a, user.role))) ids = ids.filter((x) => !idDoAvulso(x));
  if (ids.length === 0) return NextResponse.json({ erro: "Nenhum registro selecionado" }, { status: 400 });

  // ── Exportar ──
  if (acao === "exportar") {
    if (!podeExportar(permissoes, user.role, entidade))
      return NextResponse.json({ erro: "Sem permissão para exportar (precisa ver a lista e de “Relatórios › Exportar”). Fale com o administrador." }, { status: 403 });
    const linhas = await linhasExportacao(entidade, ids, empresaId); // só registros da empresa da sessão
    registrar({ ...quem, entidade, acao, total: ids.length, exportados: linhas.length - 1 });
    await registrarExportacao(user, `Lista selecionada (${entidade})`, { linhas: linhas.length - 1, formato: "csv" });
    return new NextResponse(corpoDoTexto(gerarCsvExportacao(linhas)), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${entidade}-${chaveHojeBR()}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  // ── Ações que alteram registros ──
  const def = ENTIDADE[entidade].acoes[acao];
  const executar = EXECUTORES[entidade][acao];
  if (!def || !executar) return NextResponse.json({ erro: "Ação não disponível para esta lista" }, { status: 400 });
  if (ids.length > MAX_POR_REQUISICAO)
    return NextResponse.json({ erro: `No máximo ${MAX_POR_REQUISICAO} registros por vez (a tela envia em partes).` }, { status: 413 });
  if (!podeAcao(permissoes, user.role, entidade, acao)) {
    registrar({ ...quem, entidade, acao, total: ids.length, recusado: "sem_permissao", lote });
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  }
  // Loja de Módulos: alterar em massa registros de um módulo desligado (cancelar orçamentos, suspender contratos…)
  // = 403 com o módulo, como na tela de cada um. Basta UMA permissão aceita QUE A PESSOA TEM fora de módulo
  // desligado para passar. Exportar (leitura) e os ids do filtro não passam por aqui.
  {
    const desligados = await modulosDesligados(empresaId);
    const minhas = def.permissao.filter(([m, a]) => pode(permissoes, m, a, user.role));
    const barra = minhas.map(([m, a]) => (permissaoDeModuloDesligado(desligados, m, a) ? moduloDaPermissao(m, a) : null));
    if (barra.length && barra.every(Boolean)) {
      registrar({ ...quem, entidade, acao, total: ids.length, recusado: "modulo_desligado", lote });
      return NextResponse.json({ erro: MSG_MODULO_DESLIGADO(barra[0]!), modulo: barra[0] }, { status: 403 });
    }
  }
  // Motivo obrigatório (ex.: inativar/cancelar etiqueta QR): sem ele, nenhum registro é tocado
  if (def.motivoObrigatorio && !motivo) return NextResponse.json({ erro: "Informe o motivo." }, { status: 400 });
  // Formulário da ação: validado uma vez (o que é inválido não chega a nenhum registro)
  let dados: Record<string, unknown> | undefined;
  if (def.formulario) {
    const prep = def.formulario === "categoria-produto" ? prepararDefinirCategoria(parsed.data.dados ?? {}) : camposParaAplicar(parsed.data.dados ?? {});
    if (!prep.ok) return NextResponse.json({ erro: prep.erro }, { status: 400 });
    dados = prep.dados;
  }

  const nomes = await rotulos(entidade, ids, empresaId); // só os da empresa da sessão aparecem aqui
  const ctx = { empresaId, usuarioId: user.id, usuarioNome: user.name ?? "usuário", origem: "massa" as const, motivo, role: user.role, permissoes, dados };
  const inicio = Date.now();
  const resultados: ItemResultado[] = [];

  // Um por vez (regras com contadores, como o número do QR, e para não esgotar o banco)
  // Os avisos aos técnicos saem juntos no fim: 50 OS canceladas de uma vez são um resumo por pessoa, e não 50 avisos
  await comLoteDePush(async () => { for (const itemId of ids) {
    const rotulo = nomes.get(itemId) ?? itemId;
    if (Date.now() - inicio > PRAZO_MS) {
      resultados.push({ id: itemId, rotulo, ok: false, codigo: "nao_processado", motivo: "Não processado: tempo esgotado. Selecione de novo e repita." });
      continue;
    }
    let r: ResultadoItem;
    if (!nomes.has(itemId)) {
      r = { ok: false, codigo: "nao_encontrado", motivo: "Registro não encontrado. Atualize a página." };
    } else if (!podeAcao(permissoes, user.role, entidade, acao)) {
      // Mesma permissão da ação individual, conferida por item
      r = { ok: false, codigo: "sem_permissao", motivo: "Sem permissão para esta ação. Fale com o administrador." };
    } else {
      try {
        r = await executar(itemId, ctx);
      } catch (e) {
        console.error("[acoes-massa]", entidade, acao, itemId, e);
        r = { ok: false, codigo: "erro", motivo: "Não foi possível processar este registro. Tente de novo." };
      }
    }
    resultados.push(r.ok
      ? { id: itemId, rotulo, ok: true, detalhe: r.detalhe, ...(r.dados?.qrcodeId ? { qrcodeId: r.dados.qrcodeId as string } : {}), ...(voltaInteiro(def, r) && { desfaz: true }) }
      : { id: itemId, rotulo, ok: false, codigo: r.codigo, motivo: r.motivo });
  } });

  const feitas = resultados.filter((r) => r.ok).length;
  registrar({
    ...quem, entidade, acao, lote, total: ids.length, feitas, naoPuderam: ids.length - feitas, duracaoMs: Date.now() - inicio,
    ...(dados && { campos: Object.keys(dados) }),
    falhas: resultados.filter((r) => !r.ok).slice(0, 50).map((r) => ({ id: r.id, codigo: r.codigo })),
  });
  return NextResponse.json({ resultados, resumo: { total: ids.length, feitas, naoPuderam: ids.length - feitas } });
}
