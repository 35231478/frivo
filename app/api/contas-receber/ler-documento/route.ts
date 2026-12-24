import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { empresaTemModulo, MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { MODULO_IA } from "@/lib/ia/ferramentas";
import { LIMITE_POR_HORA, custoUsd, perguntasNaUltimaHora, registrarUso } from "@/lib/ia/assistente";
import { conferirLimiteIa } from "@/lib/ia/limite-server";
import type { Permissoes } from "@/lib/permissoes";
import { ErroOcr } from "@/lib/ocr-ia";
import { TAMANHO_MAX_XML } from "@/lib/compras/nfe";
import { ErroDocumento } from "@/lib/financeiro/documento-despesa";
import { TAMANHO_MAX_FOTO } from "@/lib/financeiro/documento-despesa-ia";
import { lerDocumentoReceitaSemIa } from "@/lib/financeiro/documento-receita";
import { lerDocumentoReceitaComIa } from "@/lib/financeiro/documento-receita-ia";
import { completarLeituraReceita } from "@/lib/financeiro/documento-receita-server";

// A leitura com IA: até 2 tentativas de 25 s
export const maxDuration = 60;

/** O que a tela mostra para cada falha do leitor de arquivo (sem falar de IA nem de chave: regra do Edione) */
const MSG_TELA: Record<number, string> = {
  400: "Não consegui abrir este arquivo.",
  413: "Arquivo grande demais para ler. Envie um menor ou preencha à mão.",
  422: "Não consegui ler este documento. Tente outra foto ou preencha à mão.",
  429: "Muitas leituras ao mesmo tempo. Tente de novo em instantes.",
  503: "Leitura de foto e PDF indisponível.",
  504: "A leitura demorou demais.",
};

const TAMANHO_MAX = 10 * 1024 * 1024;

/**
 * NOVA RECEITA › PREENCHER COM A AJUDA DA IA (prova de 22/12, linha 60). Lê e devolve; NÃO grava nada (a conta nasce no
 * Salvar da Nova receita).
 *
 * Entrada (multipart): `arquivo`.
 *  - XML da NF-e ou da NFS-e (padrão nacional) emitida pela empresa: lido sem IA (exato e sem custo).
 *  - Foto (JPG/PNG/WEBP) e PDF (nota, contrato, pedido, recibo): lidos pela IA, com os dígitos conferidos. Cada leitura
 *    grava uma linha em `ia_uso`, conta no mesmo limite por hora do assistente e, com a IA fora, volta erro claro.
 * Quem pode: Financeiro › contas a receber (a mesma permissão de criar a receita), com o módulo Frivo IA ligado. O
 * cliente, os avisos e as contas já lançadas saem só da empresa da sessão.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const usuarioId = guard.session.user!.id;
  if (!empresaTemModulo(await modulosDesligados(empresaId), MODULO_IA))
    return NextResponse.json({ erro: MSG_MODULO_DESLIGADO(MODULO_IA), modulo: MODULO_IA }, { status: 403 });

  const form = await req.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  if (!(arquivo instanceof File) || arquivo.size === 0) return NextResponse.json({ erro: "Envie o XML da nota, a foto ou o PDF do documento." }, { status: 400 });
  if (arquivo.size > TAMANHO_MAX) return NextResponse.json({ erro: "Arquivo maior que 10 MB. Envie um arquivo menor." }, { status: 413 });
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  if (bytes[0] === 0x3c && bytes.length > TAMANHO_MAX_XML) return NextResponse.json({ erro: "XML maior que 2 MB: confira se é o arquivo da nota." }, { status: 413 });

  const r = lerDocumentoReceitaSemIa(bytes);
  if (r.ok) return NextResponse.json(await completarLeituraReceita(empresaId, r.leitura));
  if (!r.precisaIa) return NextResponse.json({ erro: r.erro }, { status: 400 });

  if (r.tipo === "imagem" && bytes.length > TAMANHO_MAX_FOTO) return NextResponse.json({ erro: "Foto maior que 5 MB. Envie um arquivo menor." }, { status: 413 });
  if ((await perguntasNaUltimaHora(usuarioId)) >= LIMITE_POR_HORA)
    return NextResponse.json({ erro: "Limite de leituras por hora atingido. Tente mais tarde ou preencha à mão." }, { status: 429 });
  const limite = await conferirLimiteIa(empresaId);
  if (limite) return NextResponse.json({ erro: limite, fallback: true }, { status: 429 });
  const ctx = { empresaId, usuarioId, permissoes: {} as Permissoes };
  const pergunta = `[contas a receber] ler documento — ${r.tipo === "pdf" ? "PDF" : "foto"}`;
  const inicio = Date.now();
  try {
    const lida = await lerDocumentoReceitaComIa({ bytes, tipo: r.tipo });
    await registrarUso({
      ctx, pergunta, duracaoMs: Date.now() - inicio,
      resultado: { resposta: "", ferramentas: ["ler_documento"], uso: lida.uso, modelo: lida.modelo, custoUsd: custoUsd(lida.uso, lida.modelo) },
    });
    return NextResponse.json(await completarLeituraReceita(empresaId, lida.leitura));
  } catch (e) {
    const conhecido = e instanceof ErroOcr || e instanceof ErroDocumento;
    if (!conhecido) console.error("[ler-documento-receita] leitura com IA falhou:", e);
    const mensagem = conhecido ? e.message : "Não foi possível ler o documento agora. Tente de novo.";
    const status = conhecido ? e.status : 502;
    await registrarUso({ ctx, pergunta, erro: mensagem, gasto: e instanceof ErroOcr || e instanceof ErroDocumento ? e.gasto : undefined, duracaoMs: Date.now() - inicio });
    const naTela = e instanceof ErroDocumento ? mensagem : MSG_TELA[status] ?? `Não foi possível ler o documento agora.${status >= 500 ? "" : " Tente de novo."}`;
    return NextResponse.json({ erro: `${naTela}${status >= 500 ? " Preencha à mão ou tente de novo." : ""}`, fallback: true }, { status });
  }
}
