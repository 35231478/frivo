"use client";

import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import type { ConexaoAsaas } from "@/lib/assinatura/conexao";

const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Abaixo do título de Assinaturas, só com a chave do Asaas: o que falta para cobrar, ou o ambiente e o último aviso. */
export function ResumoDaConexao({ conexao }: { conexao: ConexaoAsaas }) {
  if (conexao.modo !== "real") return null;
  if (conexao.problemas.length) {
    return (
      <ul role="alert" className="space-y-1 rounded-card border border-atrasado/30 bg-atrasado-claro px-4 py-2.5 text-sm text-atrasado-texto" data-conexao-problemas>
        {conexao.problemas.map((p) => (
          <li key={p} className="flex items-start gap-2"><AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />{p}</li>
        ))}
      </ul>
    );
  }
  return (
    <p className="text-xs text-ink-muted" data-conexao-asaas={conexao.ambiente}>
      {conexao.ambiente === "producao" ? "Ambiente de produção" : "Ambiente de teste: nenhum pagamento é real"} · {conexao.ultimoAviso ? `último aviso do Asaas em ${quando(conexao.ultimoAviso)}` : "nenhum aviso do Asaas recebido"}
    </p>
  );
}

export function ConexaoComAsaas() {
  const [conexao, setConexao] = useState<ConexaoAsaas | null>(null);
  useEffect(() => {
    let vivo = true;
    fetch("/api/admin/assinaturas/conexao").then((r) => (r.ok ? r.json() : null)).then((d) => { if (vivo) setConexao(d); }, () => undefined);
    return () => { vivo = false; };
  }, []);
  return conexao ? <ResumoDaConexao conexao={conexao} /> : null;
}
