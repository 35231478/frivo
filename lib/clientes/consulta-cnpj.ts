/**
 * O QUE MUDOU NA RECEITA FEDERAL (consulta do CNPJ). Puro: tela e testes importam daqui.
 *  - a situação cadastral que não é ativa (baixado, inapto, suspenso, nulo) vira aviso, com a data;
 *  - na edição, a razão social e o endereço diferentes do cadastro aparecem lado a lado. Nada troca em silêncio.
 */
import { CAMPOS_ENDERECO, enderecoPrincipalEmUmaLinha, mesmoEndereco, type EnderecoPrincipal } from "@/lib/clientes/endereco-principal";

export interface ConsultaCnpj extends EnderecoPrincipal {
  nome?: string | null; situacao?: string | null; dataSituacao?: string | null;
}

const SITUACOES: Record<string, string> = { BAIXADA: "baixado", INAPTA: "inapto", SUSPENSA: "suspenso", NULA: "nulo" };
const plano = (t: string | null | undefined) => (t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

/** "CNPJ baixado na Receita Federal em 12/03/2024. ..."; null = ativo, ou a consulta não trouxe a situação */
export function avisoDaSituacao(c: Pick<ConsultaCnpj, "situacao" | "dataSituacao">): string | null {
  const nome = SITUACOES[plano(c.situacao).toUpperCase()];
  if (!nome) return null;
  const dia = /^(\d{4})-(\d{2})-(\d{2})/.exec(c.dataSituacao ?? "");
  return `CNPJ ${nome} na Receita Federal${dia ? ` em ${dia[3]}/${dia[2]}/${dia[1]}` : ""}. Conferir antes de contratar ou emitir nota.`;
}

const semPontuacao = (t: string | null | undefined) => plano(t).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export interface MudancasDaConsulta {
  razaoSocial: { era: string; agora: string } | null;
  endereco: { era: string; agora: string; campos: Record<(typeof CAMPOS_ENDERECO)[number], string> } | null;
}

/** O cadastro de antes × a consulta. Acento, caixa e pontuação não contam como mudança; campo vazio também não */
export function mudancasDaConsulta(antes: { nome?: string | null } & EnderecoPrincipal, c: ConsultaCnpj): MudancasDaConsulta {
  const era = (antes.nome ?? "").trim(), agora = (c.nome ?? "").trim();
  const temRua = !!(c.endereco ?? "").trim() && !!((antes.endereco ?? "").trim() || (antes.cep ?? "").trim());
  return {
    razaoSocial: era && agora && semPontuacao(era) !== semPontuacao(agora) ? { era, agora } : null,
    endereco: temRua && !mesmoEndereco({ logradouro: c.endereco, numero: c.numero, cep: c.cep }, antes)
      ? {
        era: enderecoPrincipalEmUmaLinha(antes), agora: enderecoPrincipalEmUmaLinha(c),
        campos: Object.fromEntries(CAMPOS_ENDERECO.map((k) => [k, ((c[k] as string | null | undefined) ?? "").trim()])) as Record<(typeof CAMPOS_ENDERECO)[number], string>,
      }
      : null,
  };
}
