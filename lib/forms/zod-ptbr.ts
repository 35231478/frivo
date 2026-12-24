import { z } from "zod";

/**
 * As mensagens que o zod escreve sozinho, em português. Sem isto, o campo sem mensagem própria respondia em inglês
 * ("String must contain at most 200 character(s)"). A mensagem escrita no schema continua valendo por cima desta.
 */
const TIPOS: Record<string, string> = {
  string: "Informe um texto.", number: "Informe um número.", integer: "Use um número inteiro.", boolean: "Escolha Sim ou Não.", date: "Data inválida.",
};
const n = (v: number | bigint) => Number(v).toLocaleString("pt-BR");
const plural = (v: number | bigint, um: string, varios: string) => `${n(v)} ${Number(v) === 1 ? um : varios}`;

export const mapaDeErrosPtBr: z.ZodErrorMap = (issue, ctx) => {
  const C = z.ZodIssueCode;
  switch (issue.code) {
    case C.invalid_type:
      if (issue.received === "undefined" || issue.received === "null") return { message: "Campo obrigatório." };
      return { message: TIPOS[issue.expected] ?? "Valor inválido. Confira o campo." };
    case C.invalid_enum_value: case C.invalid_literal: case C.invalid_union_discriminator: return { message: "Opção inválida." };
    case C.unrecognized_keys: return { message: `Campo não permitido: ${issue.keys.join(", ")}.` };
    case C.invalid_date: return { message: "Data inválida." };
    case C.invalid_string:
      if (issue.validation === "email") return { message: "E-mail inválido." };
      if (issue.validation === "url") return { message: "Endereço (link) inválido." };
      if (issue.validation === "date" || issue.validation === "datetime") return { message: "Data inválida." };
      return { message: "Formato inválido." };
    case C.too_small:
      if (issue.type === "string") return { message: Number(issue.minimum) <= 1 ? "Campo obrigatório." : `Use ao menos ${plural(issue.minimum, "caractere", "caracteres")}.` };
      if (issue.type === "array" || issue.type === "set") return { message: Number(issue.minimum) <= 1 ? "Escolha ao menos um item." : `Escolha ao menos ${plural(issue.minimum, "item", "itens")}.` };
      if (issue.type === "date") return { message: "Data fora do período aceito." };
      if (Number(issue.minimum) === 0) return { message: issue.inclusive ? "Não pode ser negativo." : "Precisa ser maior que zero." };
      return { message: issue.inclusive ? `O mínimo é ${n(issue.minimum)}.` : `Precisa ser maior que ${n(issue.minimum)}.` };
    case C.too_big:
      if (issue.type === "string") return { message: `Texto longo demais: até ${plural(issue.maximum, "caractere", "caracteres")}.` };
      if (issue.type === "array" || issue.type === "set") return { message: `São no máximo ${plural(issue.maximum, "item", "itens")}.` };
      if (issue.type === "date") return { message: "Data fora do período aceito." };
      return { message: issue.inclusive ? `O máximo é ${n(issue.maximum)}.` : `Precisa ser menor que ${n(issue.maximum)}.` };
    case C.not_multiple_of: return { message: "Valor com casas decimais demais." };
    case C.not_finite: return { message: "Informe um número." };
    case C.invalid_union: return { message: "Valor inválido." };
    default: return { message: ctx.defaultError === "Invalid input" ? "Valor inválido." : ctx.defaultError };
  }
};
z.setErrorMap(mapaDeErrosPtBr);
