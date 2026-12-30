"use client";

import { useState } from "react";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { MSG_SEM_CONEXAO } from "@/lib/publico/ja-respondido";
import { TEXTO_GRUPO, type GrupoOpcional } from "@/lib/mensagens/parar";

/** Minha conta: os avisos opcionais por e-mail. Cada chave salva sozinha; falhou, volta como estava */
export function PerfilAvisos({ parados, grupos }: { parados: GrupoOpcional[]; /** Os assuntos que esta pessoa recebe (`gruposDaPessoa`) */ grupos: GrupoOpcional[] }) {
  const [desligados, setDesligados] = useState(new Set(parados));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const marcar = (g: GrupoOpcional, receber: boolean) => setDesligados((s) => { const n = new Set(s); if (receber) n.delete(g); else n.add(g); return n; });

  async function mudar(grupo: GrupoOpcional, receber: boolean) {
    if (salvando) return;
    marcar(grupo, receber); setSalvando(true); setErro(null);
    try {
      const r = await fetch("/api/portal/avisos", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ grupo, receber }) });
      if (r.ok) return;
      marcar(grupo, !receber);
      setErro((await r.json().catch(() => ({}))).erro ?? "Não foi possível salvar. Tente de novo.");
    } catch { marcar(grupo, !receber); setErro(MSG_SEM_CONEXAO); } finally { setSalvando(false); }
  }

  return (
    <div className="space-y-4" data-perfil-avisos>
      {grupos.map((g) => (
        <div key={g} data-aviso-grupo={g} data-recebe={desligados.has(g) ? "nao" : "sim"}>
          <ToggleSwitch checked={!desligados.has(g)} onChange={(v) => mudar(g, v)} label={TEXTO_GRUPO[g].nome} description={TEXTO_GRUPO[g].detalhe} />
        </div>
      ))}
      {erro && <p role="alert" className="text-sm text-atrasado-texto">{erro}</p>}
    </div>
  );
}
