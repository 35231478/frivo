import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { carregarEmitente } from "@/lib/nfse/emitente-server";
import { ambienteDisponivel, ErroPlugNotas } from "@/lib/nfse/plugnotas";
import { passoAPassoDaCidade, type CidadeEmissor } from "@/lib/nfse/cidade";
import { cidadeDoEmissor } from "@/lib/nfse/cidade-server";
import type { Ambiente } from "@/lib/nfse/regras";

/**
 * GET /api/fiscal/cidade?codigo=<IBGE> — o passo a passo da cidade em Dados fiscais: o que a prefeitura pede para emitir
 * a NFS-e (lido do emissor, só leitura) conferido com o que a empresa da sessão já informou. Financeiro › Fiscal.
 * Nunca devolve credenciais: só se o login, a senha e o certificado existem. Sem o emissor ligado, diz isso (503).
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const codigo = (req.nextUrl.searchParams.get("codigo") ?? "").replace(/\D/g, "");
  if (!/^\d{7}$/.test(codigo)) return NextResponse.json({ erro: "Informe o código IBGE do município (7 dígitos)." }, { status: 400 });

  const e = await carregarEmitente(guard.session.user!.empresaId);
  // Os dados da cidade são os mesmos nos dois ambientes do emissor: usa o da empresa e, sem ele ligado, o outro
  const ambiente: Ambiente | null = ambienteDisponivel(e.dados.ambiente) ? e.dados.ambiente
    : ambienteDisponivel("HOMOLOGACAO") ? "HOMOLOGACAO" : ambienteDisponivel("PRODUCAO") ? "PRODUCAO" : null;
  if (!ambiente) return NextResponse.json({ erro: "O passo a passo da cidade aparece quando o emissor de NFS-e estiver ligado. Fale com o suporte do Frivo." }, { status: 503 });

  let cidade: CidadeEmissor | null;
  try {
    cidade = await cidadeDoEmissor(ambiente, codigo);
  } catch (err) {
    if (err instanceof ErroPlugNotas) return NextResponse.json({ erro: `Não foi possível consultar a cidade no emissor: ${err.message}` }, { status: err.status >= 500 ? 502 : err.status });
    throw err;
  }

  const passoAPasso = passoAPassoDaCidade(cidade, {
    inscricaoMunicipal: !!e.dados.inscricaoMunicipal?.toString().replace(/\D/g, ""),
    certificado: !!e.certificado,
    certificadoVencido: !!e.certificado?.vencido,
    prefeituraLogin: !!e.prefeitura?.temLogin && !e.prefeitura?.ilegivel,
    prefeituraSenha: !!e.prefeitura?.temSenha && !e.prefeitura?.ilegivel,
    ambiente: e.dados.ambiente,
  }, e.dados.municipioNome);
  return NextResponse.json({ codigo, cidade: cidade ? { nome: cidade.nome ?? null, uf: cidade.uf ?? null } : null, ...passoAPasso });
}
