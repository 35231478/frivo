"use client";

import { useEffect } from "react";
import { Printer } from "lucide-react";
import { carregarTodasAsFotos } from "@/components/relatorio/fotos-na-impressao";

/** Espera as imagens da página carregarem antes de abrir a impressão (as fotos do relatório vêm por rota), até este teto */
const ESPERA_MAX_IMAGENS_MS = 20_000;

export function AutoPrint() {
  useEffect(() => {
    let cancelado = false;
    // A foto preguiçosa fora da tela nunca carrega sem rolagem: todas carregam já
    carregarTodasAsFotos();
    const timer = setTimeout(async () => {
      const pendentes = [...document.images].filter((img) => !img.complete)
        .map((img) => new Promise<void>((ok) => { img.addEventListener("load", () => ok(), { once: true }); img.addEventListener("error", () => ok(), { once: true }); }));
      await Promise.race([Promise.all(pendentes), new Promise((ok) => setTimeout(ok, ESPERA_MAX_IMAGENS_MS))]);
      if (!cancelado) window.print();
    }, 600);
    return () => { cancelado = true; clearTimeout(timer); };
  }, []);

  return (
    <p className="print-hide print:hidden text-center text-xs text-ink-muted mt-4">
      Não imprimiu automaticamente?{" "}
      <button
        type="button"
        onClick={() => window.print()}
        className="inline-flex items-center gap-1 text-primary-600 hover:underline font-semibold"
      >
        <Printer className="w-3.5 h-3.5" /> Clique aqui para imprimir
      </button>
    </p>
  );
}
