"use client";

import { useEffect } from "react";

/**
 * As fotos da tela carregam quando aparecem (loading="lazy"). Na impressão não há rolagem: a foto fora da tela
 * nunca carregava e saía como caixa vazia no PDF, e o AutoPrint esperava por ela até o teto. Aqui todas passam a
 * carregar já, e de novo antes de imprimir (beforeprint), para as que surgirem depois.
 */
export function carregarTodasAsFotos(): void {
  for (const img of Array.from(document.querySelectorAll("img"))) if (img.loading === "lazy") img.loading = "eager";
}

/** Nas rotas de impressão sem o AutoPrint (o relatório interno da OS) */
export function FotosNaImpressao() {
  useEffect(() => {
    carregarTodasAsFotos();
    window.addEventListener("beforeprint", carregarTodasAsFotos);
    return () => window.removeEventListener("beforeprint", carregarTodasAsFotos);
  }, []);
  return null;
}
