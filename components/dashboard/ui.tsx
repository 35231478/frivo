import Link from "next/link";
import { Plus } from "lucide-react";
import { MenuPainel, type ItemMenuPainel } from "@/components/dashboard/menu-painel";
import { cn } from "@/lib/utils";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

/**
 * Peças da Visão geral (18/12, hierarquia do Conta Azul): o título da seção com a ação à direita, o cartão branco do
 * número grande e centrado, e o painel com título. Sem ícone decorativo, sem ponto colorido e sem frase de contexto:
 * a cor fica só no valor.
 */

/** Cabeçalho de uma faixa: o título à esquerda e, à direita, a ação ("+ Nova receita") */
export function TituloSecao({ id, titulo, acao }: { id: string; titulo: string; acao?: { rotulo: string; href: string } | null }) {
  return (
    <header className="flex items-center justify-between gap-3 mb-3">
      <h2 id={`secao-${id}`} className="text-base font-medium text-ink">{titulo}</h2>
      {acao && (
        <Link href={acao.href} data-acao-secao={id}
          className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md border border-surface-border bg-white text-[13px] text-ink hover:bg-surface-alt shrink-0">
          <Plus className="w-3.5 h-3.5" aria-hidden /> {acao.rotulo}
        </Link>
      )}
    </header>
  );
}

/** O cartão branco de um número: o valor grande e centrado, o rótulo embaixo e, opcional, uma linha a mais */
export function CartaoNumero({ id, valor, rotulo, href, extra, tom = "neutro", baixo = false }: {
  id: string; valor: React.ReactNode; rotulo: string; href?: string; extra?: React.ReactNode;
  tom?: "neutro" | "entrada" | "saida" | "atencao";
  /** O cartão baixo, numa linha: o número à esquerda e o texto ao lado (nada pendente não pede um cartão alto) */
  baixo?: boolean;
}) {
  const cor = tom === "entrada" ? "text-ok" : tom === "saida" ? "text-atrasado" : tom === "atencao" ? "text-atencao" : "text-ink";
  if (baixo) {
    const classe = "flex min-h-14 min-w-0 items-center gap-4 rounded-card border border-surface-border bg-white px-5 py-3";
    const dentro = (
      <>
        <span className={cn("shrink-0 font-display text-[22px] font-medium leading-none tabular-nums", cor)}>{valor}</span>
        <span className="min-w-0">
          <span className="block text-sm font-medium text-ink">{rotulo}</span>
          {extra && <span className="block text-[13px] text-ink-muted">{extra}</span>}
        </span>
      </>
    );
    return href
      ? <Link href={href} className={cn(classe, "hover:border-acento")} data-cartao={id} data-cartao-baixo data-numero-painel={id}>{dentro}</Link>
      : <div className={classe} data-cartao={id} data-cartao-baixo>{dentro}</div>;
  }
  const numero = (
    <>
      <span className={cn("block font-display font-medium tracking-tight leading-none text-[22px] sm:text-[28px]", cor)}>{valor}</span>
      <span className="block mt-3 text-[13px] font-medium text-ink">{rotulo}</span>
    </>
  );
  return (
    <div className="bg-white rounded-card border border-surface-border px-3 py-6 sm:py-7 text-center min-w-0 flex flex-col justify-center" data-cartao={id}>
      {href
        ? <Link href={href} className="block rounded-md hover:opacity-80" data-numero-painel={id}>{numero}</Link>
        : <div>{numero}</div>}
      {extra && <div className="mt-1.5 text-xs text-ink-muted">{extra}</div>}
    </div>
  );
}

/** Painel da linha de três (Contas financeiras, Fluxo de caixa diário, Gráfico de vendas) e da linha de baixo */
export function Painel({ id, titulo, children, className, link, menu = [] }: {
  id: string; titulo: string; children: React.ReactNode; className?: string;
  /** Um link à direita do título ("Ver no calendário") */
  link?: { rotulo: string; href: string } | null;
  /** O menu ⋮ do canto, com os relatórios do cartão (só os que o perfil abre) */
  menu?: ItemMenuPainel[];
}) {
  return (
    <section data-bloco={id} aria-labelledby={`secao-${id}`}
      className={cn("bg-white rounded-card border border-surface-border flex flex-col min-w-0", className)}>
      <header className="px-5 py-3.5 border-b border-surface-linha flex items-center justify-between gap-3">
        <h2 id={`secao-${id}`} className="text-[15px] font-medium text-ink">{titulo}</h2>
        <div className="flex items-center gap-2 shrink-0">
          {link && <Link href={link.href} className="text-[13px] text-acento hover:underline max-lg:inline-flex max-lg:items-center max-lg:min-h-11 max-lg:-my-2" data-link-secao={id}>{link.rotulo}</Link>}
          <MenuPainel id={id} titulo={titulo} itens={menu} />
        </div>
      </header>
      <div className="p-5 flex-1 min-w-0">{children}</div>
    </section>
  );
}

export function BlocoComErro({ id, titulo }: { id: string; titulo: string }) {
  return (
    <Painel id={id} titulo={titulo}>
      <ErroAoCarregar compacto oque="este bloco" />
    </Painel>
  );
}
