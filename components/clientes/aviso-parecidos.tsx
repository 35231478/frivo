"use client";

import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { plural } from "@/lib/texto/plural";
import { textoDosMotivos, type DadosParaComparar, type Parecido } from "@/lib/clientes/parecidos";

const MOSTRA = 3;

/**
 * Aviso (não bloqueia) de cadastro parecido enquanto se digita: mesmo CPF/CNPJ, telefone, e-mail, nome igual ou quase
 * igual, matriz e filial. Diz por quê e abre o cadastro noutra aba; `aoUsar`: no cadastro rápido, escolhe o que já existe.
 */
export function AvisoParecidos({ dados, exceto, semDocumento, aoUsar, podeUsar }: {
  dados: DadosParaComparar; exceto?: string | null;
  /** O CPF/CNPJ repetido já tem o aviso dele nesta tela */
  semDocumento?: boolean;
  aoUsar?: (p: Parecido) => void; podeUsar?: (p: Parecido) => boolean;
}) {
  const [r, setR] = useState<{ total: number; parecidos: Parecido[] }>({ total: 0, parecidos: [] });
  const corpo = JSON.stringify({ ...dados, exceto });
  const temO = !![dados.nome, dados.nomeFantasia, dados.documento, dados.telefone, dados.celular, dados.email].some((v) => (v ?? "").trim().length >= 3);
  useEffect(() => {
    if (!temO) { setR({ total: 0, parecidos: [] }); return; }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch("/api/cadastros-perfis/parecidos", { method: "POST", headers: { "Content-Type": "application/json" }, body: corpo, signal: ctrl.signal })
        .then((x) => (x.ok ? x.json() : null))
        .then((j) => { if (Array.isArray(j?.parecidos)) setR(j); })
        .catch(() => { /* sem rede: é só um aviso */ });
    }, 500);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [corpo, temO]);

  const lista = r.parecidos.filter((p) => !(semDocumento && p.motivos[0] === "documento"));
  if (!lista.length) return null;
  const resto = r.total - (r.parecidos.length - lista.length) - Math.min(lista.length, MOSTRA);
  return (
    <div role="status" data-aviso-parecidos className="rounded-lg border border-atencao/30 bg-atencao-claro px-3 py-2 text-sm text-atencao-texto">
      <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle className="w-4 h-4 shrink-0" aria-hidden /> Cadastro parecido na empresa</p>
      <ul className="mt-1 divide-y divide-atencao/20">
        {lista.slice(0, MOSTRA).map((p) => (
          <li key={p.chave} className="flex flex-wrap items-center gap-x-3 min-h-[44px] sm:min-h-0 sm:py-1.5" data-parecido={p.chave}>
            <span className="flex-1 min-w-0 basis-48 break-words"><strong>{p.nome}</strong>{p.ativo ? "" : " (inativo)"} <span className="text-xs">{textoDosMotivos(p.motivos)}</span></span>
            {aoUsar && podeUsar?.(p) && <button type="button" onClick={() => aoUsar(p)} className="alvo-44 font-semibold underline underline-offset-2" data-usar-parecido>Usar este</button>}
            <a href={p.href} target="_blank" rel="noreferrer" className="alvo-44 font-semibold underline underline-offset-2" data-abrir-parecido>Abrir</a>
          </li>
        ))}
      </ul>
      {resto > 0 && <p className="text-xs mt-1">Mais {plural(resto, "cadastro parecido", "cadastros parecidos")}.</p>}
    </div>
  );
}
