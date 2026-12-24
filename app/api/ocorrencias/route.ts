import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { ABAS_OCORRENCIAS, ETAPAS, novaOcorrenciaSchema, type EtapaOcorrencia } from "@/lib/ocorrencias/regras";
import { exigirOcorrencias, respostaDoErro } from "@/lib/ocorrencias/api-server";
import { listarOcorrencias } from "@/lib/ocorrencias/servidor";
import { registrarOcorrencia } from "@/lib/ocorrencias/registrar-server";

/**
 * A34 — GET: a lista do painel Ocorrências (só os tipos que a pessoa trata). Filtros: `aba` (equipamentos,
 * reclamacoes, impedimentos), `situacao` (abertas | encerradas), `etapa`, `busca` e `minhas=1` (as que estão com ela).
 * POST: o escritório registra uma ocorrência (qualquer tipo que trata; a reclamação do cliente, por exemplo).
 */
export async function GET(req: NextRequest) {
  const g = await exigirOcorrencias();
  if (g.erro) return g.resposta;
  const sp = req.nextUrl.searchParams;
  const aba = ABAS_OCORRENCIAS.find((a) => a.id === sp.get("aba"));
  const tipos = g.ator.tipos.filter((t) => !aba || (aba.tipos as readonly string[]).includes(t));
  const etapa = (ETAPAS as readonly string[]).includes(sp.get("etapa") ?? "") ? (sp.get("etapa") as EtapaOcorrencia) : null;
  const linhas = await listarOcorrencias(g.ator.empresaId, {
    tipos, situacao: sp.get("situacao") === "encerradas" ? "encerradas" : "abertas", etapa,
    busca: sp.get("busca")?.slice(0, 100) ?? null, minhas: sp.get("minhas") === "1" ? g.ator.usuarioId : null,
  });
  return NextResponse.json({ linhas, tipos: g.ator.tipos });
}

export async function POST(req: NextRequest) {
  const g = await exigirOcorrencias();
  if (g.erro) return g.resposta;
  const parsed = novaOcorrenciaSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const d = parsed.data;
  if (!g.ator.tipos.includes(d.tipo)) return NextResponse.json({ erro: "Sem permissão para tratar este tipo de pendência. Fale com o administrador." }, { status: 403 });
  try {
    const r = await registrarOcorrencia({
      empresaId: g.ator.empresaId, origem: "ESCRITORIO", tipo: d.tipo, clienteId: d.clienteId, unidadeId: d.unidadeId ?? null,
      equipamentoId: d.equipamentoId ?? null, descricao: d.descricao, gravidade: d.gravidade ?? null, usuarioId: g.ator.usuarioId,
    });
    return NextResponse.json(r, { status: 201 });
  } catch (e) {
    return respostaDoErro(e);
  }
}
