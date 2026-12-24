"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ajustarFolhas } from "@/lib/documentos/folhas-impressao";

/**
 * As fotos da tela carregam quando aparecem (loading="lazy"). Na impressão não há rolagem: a foto fora da tela
 * nunca carregava e saía como caixa vazia no PDF, e o AutoPrint esperava por ela até o teto. Aqui todas passam a
 * carregar já, e de novo antes de imprimir (beforeprint), para as que surgirem depois.
 */
export function carregarTodasAsFotos(): void {
  for (const img of Array.from(document.querySelectorAll("img"))) if (img.loading === "lazy") img.loading = "eager";
}

/** Sem nenhuma foto nova por este tempo, a impressão segue (a rede parou): o que veio, sai */
export const ESPERA_SEM_FOTO_MS = 20_000;

/**
 * Espera TODAS as fotos da página. O limite conta desde a última foto que chegou, e não do começo: o relatório de 200
 * equipamentos tem 400 fotos, e um teto fixo cortava no meio e deixava as outras em branco no PDF.
 */
export function esperarFotos(aoAndar?: (prontas: number, total: number) => void, semFotoMs = ESPERA_SEM_FOTO_MS): Promise<void> {
  carregarTodasAsFotos();
  const fotos = Array.from(document.querySelectorAll("img"));
  const pendentes = fotos.filter((img) => !img.complete);
  let prontas = fotos.length - pendentes.length;
  aoAndar?.(prontas, fotos.length);
  if (!pendentes.length) return Promise.resolve();
  return new Promise((ok) => {
    let limite = setTimeout(ok, semFotoMs);
    const chegou = () => {
      prontas++;
      aoAndar?.(prontas, fotos.length);
      clearTimeout(limite);
      if (prontas >= fotos.length) ok(); else limite = setTimeout(ok, semFotoMs);
    };
    for (const img of pendentes) { img.addEventListener("load", chegou, { once: true }); img.addEventListener("error", chegou, { once: true }); }
  });
}

/** Imprimir com as fotos: `fotos` é o andamento enquanto carregam (null = pronto) */
export function useImprimirComFotos() {
  const [fotos, setFotos] = useState<{ prontas: number; total: number } | null>(null);
  const vivo = useRef(true), imprimindo = useRef(false);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);
  const imprimir = useCallback(async () => {
    if (imprimindo.current) return;
    imprimindo.current = true;
    await esperarFotos((prontas, total) => { if (vivo.current) setFotos(prontas < total ? { prontas, total } : null); });
    // A última folha quase vazia: os espaços já ajustados antes de abrir a impressão
    await ajustarFolhas();
    imprimindo.current = false;
    if (!vivo.current) return;
    setFotos(null);
    window.print();
  }, []);
  return { fotos, imprimir };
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
