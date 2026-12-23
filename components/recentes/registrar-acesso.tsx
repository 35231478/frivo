"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { acessoDaRota } from "@/lib/recentes/regras";

/**
 * Anota a ficha aberta em "Acessados recentemente" (lib/recentes). Montado uma vez no layout do painel: vale também
 * para a ficha que abre num painel por cima da lista. Falhar não atrapalha a tela.
 */
export function RegistrarAcesso() {
  const pathname = usePathname();
  const a = acessoDaRota(pathname ?? "");
  const tipo = a?.tipo, id = a?.id;
  useEffect(() => {
    if (!tipo || !id) return;
    // Espera a ficha ficar aberta: passar por um registro sem parar nele não conta
    const t = setTimeout(() => {
      try { void Promise.resolve(fetch("/api/recentes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tipo, id }), keepalive: true })).catch(() => {}); } catch { /* sem conexão */ }
    }, 1500);
    return () => clearTimeout(t);
  }, [tipo, id]);
  return null;
}
