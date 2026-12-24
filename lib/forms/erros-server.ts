/**
 * ERRO NO CAMPO — a resposta de erro padrão das rotas: `{ erro, campos? }`.
 *  - `erro` continua sendo a frase de sempre (quem já lê só o `erro` não quebra);
 *  - `campos` diz em qual campo do formulário o erro mora, com o NOME do campo na tela (ex.: { cpfCnpj: "…" }).
 * O formulário (components/ui/formulario-erros) lê os dois com `lerErroDaApi` e marca o campo certo.
 */
import "@/lib/forms/zod-ptbr";
import { NextResponse } from "next/server";
import type { ZodError } from "zod";
import { camposDoZod, type ErrosDeCampo } from "@/lib/forms/erros";

/** Um erro que pertence a um campo: `{ erro: mensagem, campos: { [campo]: mensagem } }` */
export function erroNoCampo(campo: string, mensagem: string, status = 400) {
  return NextResponse.json({ erro: mensagem, campos: { [campo]: mensagem } }, { status });
}

/** Vários campos de uma vez; `erro` é a frase geral (sem ela, a do primeiro campo) */
export function errosNosCampos(campos: ErrosDeCampo, erro?: string, status = 400) {
  const primeira = Object.values(campos)[0];
  return NextResponse.json({ erro: erro ?? primeira ?? "Dados inválidos. Confira os campos e tente de novo.", campos }, { status });
}

/**
 * A validação do zod que falhou: o mesmo `{ erro: "Dados inválidos", detalhes: flatten() }` de antes (não quebra
 * ninguém) + `campos` com o caminho de cada erro ("itens.2.quantidade" numa tabela).
 */
export function erroDeValidacao(error: ZodError, erro = "Dados inválidos. Confira os campos e tente de novo.", status = 400, extras: Record<string, string | null | undefined> = {}) {
  // `extras`: o que a rota confere fora do zod (ex.: o documento do cliente), para a tela mostrar tudo de uma vez
  const campos = camposDoZod(error.issues);
  for (const [k, v] of Object.entries(extras)) if (v && !campos[k]) campos[k] = v;
  return NextResponse.json({ erro, detalhes: error.flatten(), campos }, { status });
}
