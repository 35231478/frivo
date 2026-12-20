import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { empresaTemModulo, MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { MODULO_IA } from "@/lib/ia/ferramentas";
import { TAMANHO_MAX_XML } from "@/lib/compras/nfe";
import { lerDocumentoSemIa } from "@/lib/financeiro/documento-despesa";
import { completarLeitura } from "@/lib/financeiro/documento-despesa-server";

/** O maior arquivo aceito aqui (a foto e o PDF, na leitura com IA, têm o limite deles) */
const TAMANHO_MAX = 10 * 1024 * 1024;

/**
 * FRIVO IA, FASE 2 — "Ler documento" da Nova despesa. Lê e devolve; NÃO grava nada (a conta nasce no Salvar da tela).
 *
 * Entrada (multipart): `arquivo` (o XML da NF-e; foto e PDF voltam com `precisaIa`) ou `texto` (a linha digitável ou o
 * código de barras colado). Quem pode: Financeiro › fluxo de caixa (a mesma permissão de criar a conta a pagar), com o
 * módulo Frivo IA ligado na empresa. O fornecedor e os avisos saem só da empresa da sessão.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  if (!empresaTemModulo(await modulosDesligados(empresaId), MODULO_IA))
    return NextResponse.json({ erro: MSG_MODULO_DESLIGADO(MODULO_IA), modulo: MODULO_IA }, { status: 403 });

  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ erro: "Envie o arquivo ou cole a linha digitável do boleto." }, { status: 400 });
  const arquivo = form.get("arquivo");
  const texto = form.get("texto");
  let bytes: Uint8Array | null = null;
  if (arquivo instanceof File && arquivo.size > 0) {
    if (arquivo.size > TAMANHO_MAX) return NextResponse.json({ erro: "Arquivo maior que 10 MB." }, { status: 413 });
    bytes = new Uint8Array(await arquivo.arrayBuffer());
    if (bytes[0] === 0x3c && bytes.length > TAMANHO_MAX_XML) return NextResponse.json({ erro: "XML maior que 2 MB: confira se é o arquivo da nota." }, { status: 413 });
  }

  const r = lerDocumentoSemIa({ bytes, texto: typeof texto === "string" ? texto.slice(0, 200) : null });
  if (!r.ok && r.precisaIa) {
    return NextResponse.json({ precisaIa: true, tipo: r.tipo, erro: "A leitura de foto e PDF ainda não está disponível. Envie o XML da NF-e ou cole a linha digitável do boleto." }, { status: 422 });
  }
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: 400 });
  return NextResponse.json(await completarLeitura(empresaId, r.leitura));
}
