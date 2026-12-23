"use client";

import { useEffect, useState, useTransition, type ComponentType, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Inbox, Lock, RotateCw, SearchX, TriangleAlert, WifiOff } from "lucide-react";
import { eFiltro } from "@/lib/listagem/tem-filtro";
import { cn } from "@/lib/utils";

/**
 * OS QUATRO MOMENTOS EM QUE A TELA NÃO TEM DADO, um componente por caso, para o sistema, o portal e o app:
 *  1. PrimeiraVez: nada cadastrado ainda. Uma frase curta e o botão que começa;
 *  2. SemResultado: a pesquisa ou o filtro não achou nada. Diz isso e oferece "Limpar filtros";
 *  3. SemPermissao: a pessoa não pode ver. Diz quem libera;
 *  4. ErroAoCarregar: a leitura falhou ou não há internet. Diz o que aconteceu e tem "Tentar de novo".
 * A tabela tela por tela está em docs/linguagem/telas-sem-dado.md, e tests/unit/telas-sem-dado.test.ts reprova a lista
 * nova que nasce sem eles.
 */
type Marcas = { [marca: `data-${string}`]: string | number | boolean | undefined };
function Quadro({ caso, icone: Icone, titulo, texto, acao, compacto, alerta, zero, marcas }: {
  caso: "primeira-vez" | "sem-resultado" | "sem-permissao" | "erro"; icone: ComponentType<{ className?: string }>;
  titulo: ReactNode; texto?: ReactNode; acao?: ReactNode; compacto?: boolean; alerta?: boolean; zero?: boolean; marcas?: Marcas;
}) {
  const vazia = caso === "primeira-vez" || caso === "sem-resultado";
  return (
    <div
      className={cn("flex flex-col items-center text-center", compacto ? "gap-1 py-3 px-3" : "gap-1.5 py-10 px-6")}
      role={alerta ? "alert" : undefined} data-sem-dado={caso} data-lista-vazia={vazia || undefined} {...marcas}
    >
      {zero && <span className="w-12 h-12 mb-1 rounded-full bg-surface-page border border-surface-border flex items-center justify-center text-lg font-semibold text-ink-muted">0</span>}
      {!compacto && !zero && <Icone className={cn("w-8 h-8 mb-1", alerta ? "text-atrasado" : "text-ink-subtle")} aria-hidden />}
      <p className={cn("text-sm", compacto ? "text-ink-muted" : "font-medium text-ink")}>{titulo}</p>
      {texto && <p className="text-xs text-ink-muted max-w-sm">{texto}</p>}
      {acao && <div className="mt-2">{acao}</div>}
    </div>
  );
}

const BOTAO = "btn-secondary inline-flex items-center gap-1.5";

/** 1. Vazia pela primeira vez: a frase ("Nenhum cliente cadastrado.") e o botão que começa (AcaoVazio), para quem pode */
export function PrimeiraVez({ frase, texto, acao, icone = Inbox, compacto, zero, ...marcas }: {
  frase: ReactNode; texto?: ReactNode; acao?: ReactNode; icone?: ComponentType<{ className?: string }>; compacto?: boolean;
  /** As abas da ficha da OS mostram o 0 num círculo no lugar do ícone, como no Field */
  zero?: boolean;
} & Marcas) {
  return <Quadro caso="primeira-vez" icone={icone} titulo={frase} texto={texto} acao={acao} compacto={compacto} zero={zero} marcas={marcas} />;
}

/** 2. A pesquisa ou o filtro não achou nada. Sem `onLimpar`, tira do endereço a pesquisa e os filtros */
export function SemResultado({ frase, busca, texto, onLimpar, rotulo = "Limpar filtros", acao, periodo, compacto, ...marcas }: {
  /** Quando dá para ser mais exato: "Nenhuma conta vencida em novembro de 2026." */
  frase?: ReactNode;
  /** O que foi pesquisado: entra na frase */
  busca?: string | null;
  texto?: ReactNode;
  onLimpar?: () => void;
  rotulo?: string;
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
          {onLimpar ? <button type="button" onClick={onLimpar} className={BOTAO} data-limpar-sem-resultado>{rotulo}</button> : <LimparDoEndereco rotulo={rotulo} />}
          {acao}
        </span>
      } />
  );
}

/** Tira do endereço a pesquisa e os filtros; aba, ordem e período ficam (lib/listagem/tem-filtro.ts) */
function LimparDoEndereco({ rotulo }: { rotulo: string }) {
  const router = useRouter();
  const caminho = usePathname();
  const sp = useSearchParams();
  if (![...sp.keys()].some((k) => eFiltro(k))) return null;
  function limpar() {
    const fica = new URLSearchParams([...sp.entries()].filter(([k]) => !eFiltro(k) && k !== "pagina"));
    router.replace(fica.size ? `${caminho}?${fica}` : caminho, { scroll: false });
  }
  return <button type="button" onClick={limpar} className={BOTAO} data-limpar-sem-resultado>{rotulo}</button>;
}

/** Quem libera o acesso, em cada lugar */
const QUEM_LIBERA = {
  sistema: "O administrador da empresa libera o acesso em Configurações.",
  portal: "O responsável pelo portal na empresa libera o acesso.",
  app: "O escritório libera o acesso.",
};
/** 3. Sem permissão: o que a pessoa não pode ver ("os contratos") e quem libera. `frase`: quando a recusa é de outra ação */
export function SemPermissao({ oque, frase, onde = "sistema", compacto, ...marcas }: { oque: string; frase?: string; onde?: keyof typeof QUEM_LIBERA; compacto?: boolean } & Marcas) {
  return <Quadro caso="sem-permissao" icone={Lock} titulo={frase ?? `Sem permissão para ver ${oque}.`} texto={QUEM_LIBERA[onde]} compacto={compacto} marcas={marcas} />;
}

/** O servidor recusou por falta de permissão (403): a mensagem padrão das rotas começa assim */
const recusou = (motivo?: string | null) => !!motivo && /^(sem|voc[eê] n[aã]o tem) permiss[aã]o/i.test(motivo);

/** A recusa que diz qual permissão falta ("Sem permissão para enviar documentos ao cliente.") fica como veio; a genérica, não */
const recusaExata = (motivo?: string | null) => motivo?.match(/^Sem permissão para (?!esta (ação|área|seção)|ver |fazer isso)[^.]+\./)?.[0];

/** O motivo sem o que a tela já diz: o título ("Não foi possível carregar…") e o botão ("Tente de novo.") */
function soOMotivo(motivo?: string | null): string | undefined {
  const m = motivo?.replace(/\s*(Tente (de novo|novamente)|Toque em Tentar de novo|(Atualize|Recarregue) a página)\.?$/, "").trim();
  if (!m || /^Não foi possível (carregar|abrir|ler|listar|buscar)[^:]*\.?$/.test(m)) return undefined;
  return /^(Sem|Erro de|Falha de) conexão\.?$/.test(m) ? "Sem conexão com a internet." : m;
}

/**
 * 4. A leitura falhou ("os contratos") ou não há internet, com "Tentar de novo". A recusa por permissão que o servidor
 * devolve vira o caso 3. `mensagem`: a frase pronta, no lugar de "Não foi possível carregar…"
 */
export function ErroAoCarregar({ oque = "estes dados", mensagem, motivo, texto, onTentar, ocupado, onde, compacto, ...marcas }: {
  oque?: string; mensagem?: string | null;
  /** O motivo que o servidor devolveu, quando ajuda a resolver */
  motivo?: string | null;
  /** O que fazer, quando não é só tentar de novo ("Abra o app com internet uma vez…") */
  texto?: string;
  /** Sem ele (bloco lido no servidor), o botão lê a página de novo */
  onTentar?: () => void;
  /** A nova tentativa está em curso */ ocupado?: boolean; onde?: keyof typeof QUEM_LIBERA; compacto?: boolean;
} & Marcas) {
  const [semInternet, setSemInternet] = useState(false);
  useEffect(() => {
    const ver = () => setSemInternet(!navigator.onLine);
    ver();
    window.addEventListener("online", ver);
    window.addEventListener("offline", ver);
    return () => { window.removeEventListener("online", ver); window.removeEventListener("offline", ver); };
  }, []);
  if (recusou(motivo ?? mensagem)) return <SemPermissao oque={oque} frase={recusaExata(motivo ?? mensagem)} onde={onde} compacto={compacto} data-erro-lista {...marcas} />;
  return (
    <Quadro caso="erro" icone={semInternet ? WifiOff : TriangleAlert} alerta compacto={compacto} marcas={{ "data-erro-lista": true, ...marcas }}
      titulo={mensagem?.replace(/\s*Tente (de novo|novamente)\.?$/, "") || `Não foi possível carregar ${oque}.`} texto={texto ?? (semInternet ? (onde === "app" ? "Sem sinal." : "Sem conexão com a internet.") : soOMotivo(motivo))}
      acao={onTentar ? <TentarDeNovo onTentar={onTentar} ocupado={ocupado} app={onde === "app"} /> : <TentarPeloServidor />} />
  );
}

function TentarDeNovo({ onTentar, ocupado, app }: { onTentar: () => void; ocupado?: boolean; app?: boolean }) {
  return (
    <button type="button" onClick={onTentar} disabled={ocupado} className={cn(BOTAO, app && "touch-target")} data-tentar-de-novo>
      <RotateCw className={cn("w-4 h-4", ocupado && "animate-spin")} aria-hidden /> Tentar de novo
    </button>
  );
}

function TentarPeloServidor() {
  const router = useRouter();
  const [lendo, ler] = useTransition();
  return <TentarDeNovo onTentar={() => ler(() => router.refresh())} ocupado={lendo} />;
}
