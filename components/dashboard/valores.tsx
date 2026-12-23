"use client";

import { createContext, useContext, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn, formatarMoeda } from "@/lib/utils";
import { ValorQueCabe } from "@/components/ui/valor-que-cabe";
import { guardarPreferenciaPainel } from "@/lib/dashboard/preferencia-painel";
import { alternarOcultos, COOKIE_OCULTAR_VALORES, VALOR_OCULTO } from "@/lib/dashboard/visao-geral";

/**
 * "Ocultar valores" do Painel (o olho do Conta Azul): um contexto que todo R$ da página lê. O servidor manda o estado
 * guardado na conta da pessoa (vale em qualquer computador), então a página já nasce escondida, sem piscar o número. O
 * cookie deste navegador continua gravado: é a reserva de quem escolheu antes e de quando a rede falha.
 */
const Ctx = createContext<{ ocultos: boolean; alternar: () => void }>({ ocultos: false, alternar: () => {} });

export const useValoresOcultos = () => useContext(Ctx).ocultos;

function lerCookie() {
  const par = document.cookie.split("; ").find((c) => c.startsWith(`${COOKIE_OCULTAR_VALORES}=`));
  return par ? par.slice(COOKIE_OCULTAR_VALORES.length + 1) : null;
}

export function ValoresDoPainel({ usuarioId, iniciais, children }: { usuarioId: string; iniciais: boolean; children: React.ReactNode }) {
  const [ocultos, setOcultos] = useState(iniciais);
  function alternar() {
    const novo = !ocultos;
    setOcultos(novo);
    const umAno = 60 * 60 * 24 * 365;
    document.cookie = `${COOKIE_OCULTAR_VALORES}=${alternarOcultos(lerCookie(), usuarioId, novo)}; path=/; max-age=${umAno}; samesite=lax`;
    void guardarPreferenciaPainel({ ocultarValores: novo });
  }
  return (
    <Ctx.Provider value={{ ocultos, alternar }}>
      <div data-valores-ocultos={ocultos ? "" : undefined}>{children}</div>
    </Ctx.Provider>
  );
}

export function BotaoOcultarValores() {
  const { ocultos, alternar } = useContext(Ctx);
  return (
    <button type="button" onClick={alternar} aria-pressed={ocultos} data-acao="ocultar-valores"
      title={ocultos ? "Mostrar valores" : "Ocultar valores"}
      className="inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-lg border border-surface-border bg-white text-sm text-ink hover:bg-surface-alt">
      {ocultos ? <Eye className="w-4 h-4" aria-hidden /> : <EyeOff className="w-4 h-4" aria-hidden />}
      <span className="max-sm:sr-only">{ocultos ? "Mostrar valores" : "Ocultar valores"}</span>
    </button>
  );
}

/** Um valor em R$; com os valores ocultos, "R$ •••••". `prefixoMenor`: o "R$" pequeno ao lado do número grande */
export function Rs({ valor, className, prefixoMenor }: { valor: number; className?: string; prefixoMenor?: boolean }) {
  const ocultos = useValoresOcultos();
  const texto = ocultos ? VALOR_OCULTO : formatarMoeda(valor);
  if (!prefixoMenor) return <span className={cn("tabular-nums whitespace-nowrap", className)} data-rs>{texto}</span>;
  const [rs, ...resto] = texto.split(/\s/);
  return (
    <span className={cn("tabular-nums block", className)} data-rs>
      {/* O "R$" pequeno vale mais ou menos dois traços na medida: valor de nove dígitos não passa do cartão no celular */}
      <ValorQueCabe texto={`--${resto.join(" ")}`}>
        <span className="text-[0.55em] font-medium mr-1 align-[0.15em]">{rs}</span>{resto.join(" ")}
      </ValorQueCabe>
    </span>
  );
}
