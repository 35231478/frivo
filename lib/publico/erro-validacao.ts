/**
 * QA-19 (QA 07/12): a rota PÚBLICA (o link que o cliente abre, sem login) responde só a frase em português. O
 * detalhe interno da validação (formErrors, fieldErrors do zod) não sai: a tela não usa e expõe o formato do pedido.
 */
import { NextResponse } from "next/server";
import type { ZodError } from "zod";

/** A frase do primeiro erro que o schema escreveu (ex.: "CPF inválido"); campo faltando ou de tipo errado: a frase padrão */
export function fraseDaValidacao(error: ZodError, padrao: string): string {
  const doSchema = error.issues.find((i) => i.code !== "invalid_type" && i.code !== "unrecognized_keys" && i.message);
  return doSchema?.message ?? padrao;
}

export function erroValidacaoPublica(error: ZodError, padrao: string, status = 400) {
  return NextResponse.json({ erro: fraseDaValidacao(error, padrao) }, { status });
}
