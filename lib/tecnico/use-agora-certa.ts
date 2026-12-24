"use client";

import { useEffect, useState } from "react";
import { agoraMs } from "@/lib/tecnico/relogio";

/** O relógio das telas do app (prazo, "vence hoje", tempo da pausa): a hora acertada pela do servidor, a cada meio minuto. */
export function useAgora(): number {
  const [agora, setAgora] = useState(agoraMs);
  useEffect(() => { const t = setInterval(() => setAgora(agoraMs()), 30_000); return () => clearInterval(t); }, []);
  return agora;
}
