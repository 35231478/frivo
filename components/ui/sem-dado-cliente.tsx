"use client";

import { useEffect, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { RotateCw, TriangleAlert, WifiOff } from "lucide-react";
import { eFiltro } from "@/lib/listagem/tem-filtro";
import { cn } from "@/lib/utils";
import { BOTAO, Quadro, SemPermissao, type Marcas, type QUEM_LIBERA } from "./sem-dado-quadro";

/** Tira do endereço a pesquisa e os filtros; aba, ordem e período ficam (lib/listagem/tem-filtro.ts) */
export function LimparDoEndereco({ rotulo, filtros }: { rotulo: string; /** eFiltro › daTela */ filtros?: readonly string[] }) {
  const router = useRouter();
  const caminho = usePathname();
  const sp = useSearchParams();
  if (![...sp.keys()].some((k) => eFiltro(k, filtros))) return null;
  function limpar() {
    const fica = new URLSearchParams([...sp.entries()].filter(([k]) => !eFiltro(k, filtros) && k !== "pagina"));
    router.replace(fica.size ? `${caminho}?${fica}` : caminho, { scroll: false });
  }
  return <button type="button" onClick={limpar} className={BOTAO} data-limpar-sem-resultado>{rotulo}</button>;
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
