"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Camera, ChevronDown, Loader2, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/components/ui/avisos";
import { confirmarFecharSemSalvar } from "@/components/ui/proteger-saida";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { ATALHOS_NOVO, itensNovoPermitidos } from "@/lib/atalhos/novo";
import { HREF_NOVO } from "@/lib/dashboard/visao-geral";

/** Criar de qualquer tela no celular (o ⊕ do aplicativo do Conta Azul): a mesma lista e as mesmas permissões do Alt + letra */
export function NovoCelular() {
  const { pode } = usePermissoes();
  const { tem } = useModulos();
  const [aberto, setAberto] = useState(false);
  const itens = useMemo(() => {
    const ok = itensNovoPermitidos(pode, tem);
    return ATALHOS_NOVO.filter((a) => ok.includes(a.item));
  }, [pode, tem]);
  // Conta por foto: a câmera ou a galeria abre daqui, e a Nova despesa já abre preenchida
  const router = useRouter();
  const comLeitura = tem("frivoIa");
  const porFoto = comLeitura && itens.some((i) => i.item === "pagar");
  const [lendo, setLendo] = useState(false);
  async function lerFoto(f: File | undefined) {
    if (!f || lendo) return;
    const pergunta = confirmarFecharSemSalvar(null);
    if (pergunta && !(await pergunta)) return;
    setLendo(true);
    try {
      const { lerEGuardar } = await import("@/components/financeiro/lancamento/ler-e-guardar");
      const destino = await lerEGuardar(f, comLeitura);
      setAberto(false);
      window.dispatchEvent(new Event("frivo:close-menu"));
      router.push(destino);
    } catch { toast("Sem conexão. A foto não foi enviada.", "erro"); } finally { setLendo(false); }
  }
  if (!itens.length) return null;
  return (
    <div className="mb-4" data-novo-celular>
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto}
        className="flex w-full items-center gap-2 min-h-11 px-3 rounded-lg bg-acento text-white text-sm font-semibold">
        <Plus className="w-4 h-4" aria-hidden /> Novo
        <ChevronDown className={cn("ml-auto w-4 h-4 transition-transform", aberto && "rotate-180")} aria-hidden />
      </button>
      {aberto && (
        <div className="mt-1 grid grid-cols-2 gap-1">
          {porFoto && (
            <label className="col-span-2 flex items-center gap-2 min-h-11 px-3 rounded-lg border border-surface-border text-sm text-ink hover:bg-surface-page focus-within:ring-2 focus-within:ring-acento" data-conta-por-foto aria-busy={lendo}>
              {lendo ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Camera className="w-4 h-4 text-acento" aria-hidden />}
              {lendo ? "Lendo a foto…" : "Conta por foto"}
              <input type="file" accept="image/*,application/pdf" className="sr-only" disabled={lendo}
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void lerFoto(f); }} />
            </label>
          )}
          {itens.map((i) => (
            <Link key={i.item} href={HREF_NOVO[i.item]} onClick={() => setAberto(false)} data-novo={i.item}
              className="flex items-center min-h-11 px-3 rounded-lg border border-surface-border text-sm text-ink hover:bg-surface-page">{i.rotulo}</Link>
          ))}
        </div>
      )}
    </div>
  );
}
