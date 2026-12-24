import type { ComponentType, ReactNode } from "react";
import { Inbox, SearchX } from "lucide-react";
import { LimparDoEndereco } from "./sem-dado-cliente";
import { BOTAO, Quadro, type Marcas } from "./sem-dado-quadro";

/**
 * OS QUATRO MOMENTOS EM QUE A TELA NÃO TEM DADO, um componente por caso, para o sistema, o portal e o app:
 *  1. PrimeiraVez: nada cadastrado ainda. Uma frase curta e o botão que começa;
 *  2. SemResultado: a pesquisa ou o filtro não achou nada. Diz isso e oferece "Limpar filtros";
 *  3. SemPermissao: a pessoa não pode ver. Diz quem libera;
 *  4. ErroAoCarregar: a leitura falhou ou não há internet. Diz o que aconteceu e tem "Tentar de novo".
 * A tabela tela por tela está em docs/linguagem/telas-sem-dado.md, e tests/unit/telas-sem-dado.test.ts reprova a lista
 * nova que nasce sem eles.
 *
 * Sem "use client" aqui: a página lida no servidor passa o ícone (uma função), e passar função do servidor para um
 * componente do navegador derruba a tela. O que precisa do navegador fica em sem-dado-cliente.tsx.
 */
export { ErroAoCarregar } from "./sem-dado-cliente";
export { SemPermissao } from "./sem-dado-quadro";

/** 1. Vazia pela primeira vez: a frase ("Nenhum cliente cadastrado.") e o botão que começa (AcaoVazio), para quem pode */
export function PrimeiraVez({ frase, texto, acao, icone = Inbox, compacto, zero, ...marcas }: {
  frase: ReactNode; texto?: ReactNode; acao?: ReactNode; icone?: ComponentType<{ className?: string }>; compacto?: boolean;
  /** As abas da ficha da OS mostram o 0 num círculo no lugar do ícone, como no Field */
  zero?: boolean;
} & Marcas) {
  return <Quadro caso="primeira-vez" icone={icone} titulo={frase} texto={texto} acao={acao} compacto={compacto} zero={zero} marcas={marcas} />;
}

/** 2. A pesquisa ou o filtro não achou nada. Sem `onLimpar`, tira do endereço a pesquisa e os filtros */
export function SemResultado({ frase, busca, texto, onLimpar, rotulo = "Limpar filtros", filtros, acao, periodo, compacto, ...marcas }: {
  /** Quando dá para ser mais exato: "Nenhuma conta vencida em novembro de 2026." */
  frase?: ReactNode;
  /** O que foi pesquisado: entra na frase */
  busca?: string | null;
  texto?: ReactNode;
  onLimpar?: () => void;
  rotulo?: string;
  /** O que nesta lista é filtro, embora noutra seja aba ou período ("tipo"): lib/listagem/tem-filtro.ts */
  filtros?: readonly string[];
  /** Outra saída ao lado de "Limpar filtros": "Ver todo o período" */
  acao?: ReactNode;
  /** Relatório do período: a saída é escolher outro período; "Limpar filtros" só aparece com filtro no endereço */
  periodo?: boolean;
  compacto?: boolean;
} & Marcas) {
  const titulo = frase ?? (busca ? `Nenhum resultado para “${busca}”.` : "Nenhum resultado com estes filtros.");
  return (
    <Quadro caso="sem-resultado" icone={SearchX} titulo={titulo} texto={texto ?? (periodo ? "Escolha outro período." : undefined)} compacto={compacto} marcas={marcas}
      acao={
        <span className="flex flex-wrap items-center justify-center gap-2">
          {onLimpar ? <button type="button" onClick={onLimpar} className={BOTAO} data-limpar-sem-resultado>{rotulo}</button> : <LimparDoEndereco rotulo={rotulo} filtros={filtros} />}
          {acao}
        </span>
      } />
  );
}
