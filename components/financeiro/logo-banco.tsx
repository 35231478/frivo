import { Landmark, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { bancoDoCodigo } from "@/lib/financeiro/bancos";
import { iniciaisDoBanco, logoDaMarca, marcaDoBanco, nomeCurtoBanco } from "@/lib/financeiro/bancos-marcas";

const TAMANHO = {
  sm: { caixa: "w-6 h-6", icone: "w-3.5 h-3.5", fonte: "text-[10px]" },
  md: { caixa: "w-8 h-8", icone: "w-4 h-4", fonte: "text-xs" },
  lg: { caixa: "w-10 h-10", icone: "w-5 h-5", fonte: "text-sm" },
} as const;

/**
 * As iniciais vão no CSS (content: attr(data-sigla)), fora do texto da página: o nome do banco ao lado não vira "DBanco
 * Daycoval" para quem copia a linha, busca na lista ou lê o texto da opção; o nome acessível é o aria-label do logo.
 */
const SIGLA = "before:content-[attr(data-sigla)]";

/**
 * O logo do banco de uma conta, sempre num círculo: o SVG oficial do banco (lib/financeiro/bancos-marcas, arquivos em
 * public/bancos), as iniciais num círculo neutro para o banco sem logo e a carteira para a conta sem banco (Caixinha,
 * dinheiro). O nome do banco fica no title e no aria-label.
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
  const base = cn("inline-flex items-center justify-center shrink-0 select-none rounded-full overflow-hidden", t.caixa, className);
  const neutro = "bg-surface-alt text-ink-muted border border-surface-border";

  if (!codigoBanco && !nome) {
    return (
      <span role="img" aria-label={semBanco} title={semBanco} className={cn(base, neutro)} data-logo-banco="sem-banco">
        <Wallet className={t.icone} aria-hidden />
      </span>
    );
  }
  const marca = marcaDoBanco(codigoBanco, nome);
  if (marca) {
    const rotulo = nomeCurtoBanco(marca.codigo, nome) || nome;
    return (
      <span role="img" aria-label={rotulo} title={rotulo} className={cn(base, "bg-white border border-surface-border")} data-logo-banco={marca.codigo}>
        {/* eslint-disable-next-line @next/next/no-img-element -- SVG estático pequeno; o next/image não otimiza SVG */}
        <img src={logoDaMarca(marca)} alt="" aria-hidden className="w-full h-full object-cover" draggable={false} />
      </span>
    );
  }
  const iniciais = iniciaisDoBanco(nome);
  return (
    <span role="img" aria-label={nome} title={nome} className={cn(base, neutro, "font-semibold leading-none", t.fonte)} data-logo-banco="neutro">
      {iniciais ? <span aria-hidden data-sigla={iniciais} className={SIGLA} /> : <Landmark className={t.icone} aria-hidden />}
    </span>
  );
}
