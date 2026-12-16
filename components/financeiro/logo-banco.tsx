import { Landmark, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { bancoDoCodigo } from "@/lib/financeiro/bancos";
import { iniciaisDoBanco, marcaDoBanco, nomeCurtoBanco } from "@/lib/financeiro/bancos-marcas";

const TAMANHO = {
  sm: { caixa: "w-9 h-6 rounded-md", icone: "w-3.5 h-3.5", fonte: 1 },
  md: { caixa: "w-11 h-8 rounded-lg", icone: "w-4 h-4", fonte: 1.25 },
  lg: { caixa: "w-14 h-10 rounded-lg", icone: "w-5 h-5", fonte: 1.6 },
} as const;

/**
 * A sigla vai no CSS (content: attr(data-sigla)), fora do texto da página: o nome do banco ao lado não vira "BBBanco
 * do Brasil" para quem copia a linha, busca na lista ou lê o texto da opção; o nome acessível é o aria-label do selo.
 */
const SIGLA = "before:content-[attr(data-sigla)]";

/** A fonte da sigla pelo tamanho dela: "BB" grande, "sicredi" pequeno, sempre dentro do selo */
const fonteDaSigla = (sigla: string) => (sigla.length <= 2 ? 11 : sigla.length === 3 ? 10 : sigla.length <= 5 ? 9 : 7.5);

/**
 * O selo do banco de uma conta (lib/financeiro/bancos-marcas): a sigla na cor da marca para os bancos mais comuns, as
 * iniciais num selo neutro para os outros e a carteira para a conta sem banco (Caixinha, dinheiro). Tem o nome do
 * banco no title e no aria-label.
 */
export function LogoBanco({ codigoBanco, banco, semBanco = "Sem banco", tamanho = "sm", className }: {
  /** O código COMPE da conta (ContaBancaria.codigoBanco) */
  codigoBanco?: string | null;
  /** O nome do banco (da lista, ou o digitado na conta antiga, sem código) */
  banco?: string | null;
  /** O nome acessível da conta sem banco */
  semBanco?: string;
  tamanho?: keyof typeof TAMANHO;
  className?: string;
}) {
  const t = TAMANHO[tamanho];
  const nome = (bancoDoCodigo(codigoBanco)?.nome ?? banco ?? "").trim();
  const base = cn("inline-flex items-center justify-center shrink-0 select-none font-bold leading-none", t.caixa, className);

  if (!codigoBanco && !nome) {
    return (
      <span role="img" aria-label={semBanco} title={semBanco} className={cn(base, "bg-surface-alt text-ink-muted border border-surface-border")} data-logo-banco="sem-banco">
        <Wallet className={t.icone} aria-hidden />
      </span>
    );
  }
  const marca = marcaDoBanco(codigoBanco, nome);
  if (marca) {
    const rotulo = nomeCurtoBanco(codigoBanco, nome) || nome;
    return (
      <span role="img" aria-label={rotulo} title={rotulo} className={cn(base, "tracking-tight")} data-logo-banco={codigoBanco || "nome"}
        style={{ backgroundColor: marca.fundo, color: marca.texto, fontSize: `${fonteDaSigla(marca.sigla) * t.fonte}px` }}>
        <span aria-hidden data-sigla={marca.sigla} className={SIGLA} />
      </span>
    );
  }
  const iniciais = iniciaisDoBanco(nome);
  return (
    <span role="img" aria-label={nome} title={nome} className={cn(base, "bg-surface-alt text-ink-muted border border-surface-border")} data-logo-banco="neutro"
      style={{ fontSize: `${fonteDaSigla(iniciais) * t.fonte}px` }}>
      {iniciais ? <span aria-hidden data-sigla={iniciais} className={SIGLA} /> : <Landmark className={t.icone} aria-hidden />}
    </span>
  );
}
