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
import { ErroDocumento, lerDocumentoSemIa } from "@/lib/financeiro/documento-despesa";
import { TAMANHO_MAX_FOTO, lerDocumentoComIa } from "@/lib/financeiro/documento-despesa-ia";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { completarLeitura } from "@/lib/financeiro/documento-despesa-server";

// A leitura com IA: até 2 tentativas de 25 s
export const maxDuration = 60;

/**
 * O que a tela mostra para cada falha do leitor de imagem (lib/ocr-ia.ts, o mesmo do equipamento e do CRLV): as mensagens
 * de lá falam de IA e da chave da Anthropic; aqui a pessoa só precisa saber o que fazer (regra: sem cara de IA na tela).
 */
const MSG_TELA: Record<number, string> = {
  400: "Não foi possível abrir este arquivo. Tente de novo.",
  413: "Arquivo grande demais para ler. Envie um menor ou preencha à mão.",
  422: "Não foi possível ler este documento. Tente outra foto ou preencha à mão.",
  429: "Muitas leituras ao mesmo tempo. Tente de novo em instantes.",
  503: "Leitura de foto e PDF indisponível.",
  504: "A leitura demorou demais.",
};

/** O maior arquivo aceito aqui (a foto tem 5 MB; ela chega reduzida pela tela) */
const TAMANHO_MAX = 10 * 1024 * 1024;

/**
 * FRIVO IA, FASE 2 — "Ler documento" da Nova despesa. Lê e devolve; NÃO grava nada (a conta nasce no Salvar da tela).
 *
 * Entrada (multipart): `arquivo` ou `texto` (a linha digitável ou o código de barras colado).
 *  - XML da NF-e e linha do boleto: lidos sem IA (exatos e sem custo).
 *  - Foto (JPG/PNG/WEBP) e PDF: lidos pela IA (lib/financeiro/documento-despesa-ia.ts), com os dígitos conferidos. Cada
 *    leitura grava uma linha em `ia_uso` (tokens e custo), conta no mesmo limite por hora do assistente e, sem a chave
 *    da Anthropic ou com a IA fora, volta um erro claro para a pessoa preencher à mão.
 * Quem pode: Financeiro › fluxo de caixa (a mesma permissão de criar a conta a pagar), com o módulo Frivo IA ligado na
 * empresa. O fornecedor e os avisos saem só da empresa da sessão.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const usuarioId = guard.session.user!.id;
  const semFolha = semFolhaPara(guard.session.user!);
  if (!empresaTemModulo(await modulosDesligados(empresaId), MODULO_IA))
    return NextResponse.json({ erro: MSG_MODULO_DESLIGADO(MODULO_IA), modulo: MODULO_IA }, { status: 403 });

  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ erro: "Envie o arquivo ou cole a linha digitável do boleto." }, { status: 400 });
  const arquivo = form.get("arquivo");
  const texto = form.get("texto");
  let bytes: Uint8Array | null = null;
  if (arquivo instanceof File && arquivo.size > 0) {
    if (arquivo.size > TAMANHO_MAX) return NextResponse.json({ erro: "Arquivo maior que 10 MB. Envie um arquivo menor." }, { status: 413 });
    bytes = new Uint8Array(await arquivo.arrayBuffer());
    if (bytes[0] === 0x3c && bytes.length > TAMANHO_MAX_XML) return NextResponse.json({ erro: "XML maior que 2 MB: confira se é o arquivo da nota." }, { status: 413 });
  }

  const r = lerDocumentoSemIa({ bytes, texto: typeof texto === "string" ? texto.slice(0, 200) : null });
  if (r.ok) return NextResponse.json(await completarLeitura(empresaId, r.leitura, semFolha));
  if (!r.precisaIa) return NextResponse.json({ erro: r.erro }, { status: 400 });

  // Foto ou PDF: a leitura com IA (o tamanho antes, para não contar como pedido)
  if (r.tipo === "imagem" && bytes!.length > TAMANHO_MAX_FOTO) return NextResponse.json({ erro: "Foto maior que 5 MB. Envie um arquivo menor." }, { status: 413 });
  if ((await perguntasNaUltimaHora(usuarioId)) >= LIMITE_POR_HORA)
    return NextResponse.json({ erro: "Limite de leituras por hora atingido. Tente mais tarde ou preencha à mão." }, { status: 429 });
  const limite = await conferirLimiteIa(empresaId);
  if (limite) return NextResponse.json({ erro: limite, fallback: true }, { status: 429 });
  const ctx = { empresaId, usuarioId, permissoes: {} as Permissoes };
  const pergunta = `[contas a pagar] ler documento — ${r.tipo === "pdf" ? "PDF" : "foto"}`;
  const inicio = Date.now();
  try {
    const lida = await lerDocumentoComIa({ bytes: bytes!, tipo: r.tipo });
    await registrarUso({
      ctx, pergunta, duracaoMs: Date.now() - inicio,
      resultado: { resposta: "", ferramentas: ["ler_documento"], uso: lida.uso, modelo: lida.modelo, custoUsd: custoUsd(lida.uso, lida.modelo) },
    });
    return NextResponse.json(await completarLeitura(empresaId, lida.leitura, semFolha));
  } catch (e) {
    const conhecido = e instanceof ErroOcr || e instanceof ErroDocumento;
    if (!conhecido) console.error("[ler-documento] leitura com IA falhou:", e);
    const mensagem = conhecido ? e.message : "Não foi possível ler o documento agora. Tente de novo.";
    const status = conhecido ? e.status : 502;
    // Em ia_uso fica o motivo técnico; na tela, o texto da leitura (sem falar de IA nem de chave)
    await registrarUso({ ctx, pergunta, erro: mensagem, gasto: e instanceof ErroOcr || e instanceof ErroDocumento ? e.gasto : undefined, duracaoMs: Date.now() - inicio });
    const naTela = e instanceof ErroDocumento ? mensagem : MSG_TELA[status] ?? `Não foi possível ler o documento agora.${status >= 500 ? "" : " Tente de novo."}`;
    return NextResponse.json({ erro: `${naTela}${status >= 500 ? " Preencha à mão ou tente de novo." : ""}`, fallback: true }, { status });
  }
}
