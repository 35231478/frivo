"use client";

import { useEffect, useState } from "react";
import { cn, iniciais, corAvatar } from "@/lib/utils";

interface AvatarTecnicoProps {
  nome: string | null | undefined;
  fotoUrl?: string | null;
  /** Diâmetro em pixels (padrão 24) */
  size?: number;
  className?: string;
  /** Dica ao passar o mouse; padrão o nome. "" tira a dica (quando o nome já está escrito ao lado) */
  title?: string;
}

/**
 * O AVATAR DE UMA PESSOA (colaborador, usuário do sistema), o mesmo em todo o sistema: a foto quando houver, senão
 * as iniciais sobre uma cor derivada do nome (sempre a mesma cor para a mesma pessoa). A foto que não carrega (link
 * antigo, foto apagada, sem permissão) cai nas iniciais, nunca no ícone de imagem quebrada.
 * A foto do colaborador vem de lib/colaborador/foto-server; a do usuário logado, de lib/usuario/foto-server.
 */
export function AvatarTecnico({ nome, fotoUrl, size = 24, className, title }: AvatarTecnicoProps) {
  const dim = { width: size, height: size };
  const fonte = Math.max(9, Math.round(size * 0.42));
  const [falhou, setFalhou] = useState(false);
  useEffect(() => { setFalhou(false); }, [fotoUrl]);
  const dica = title === "" ? undefined : title ?? nome ?? undefined;

  if (fotoUrl && !falhou) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={fotoUrl}
        alt={nome ?? "Foto"}
        loading="lazy" decoding="async"
        title={dica}
        style={dim}
        onError={() => setFalhou(true)}
        data-avatar-foto
        className={cn("rounded-full object-cover border border-white shadow-sm shrink-0", className)}
      />
    );
  }

  return (
    <span
      title={dica}
      style={{ ...dim, fontSize: fonte }}
      data-avatar-iniciais
      className={cn(
        "rounded-full flex items-center justify-center font-semibold border border-white shrink-0 select-none",
        corAvatar(nome),
        className,
      )}
    >
      {iniciais(nome)}
    </span>
  );
}
