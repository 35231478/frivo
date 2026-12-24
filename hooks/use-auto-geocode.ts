import { useCallback, useEffect, useRef, useState } from "react";
import { buscarEndereco, chaveDoEndereco, type CoordsResult, type EnderecoParaMapa, type SemPosicaoNoMapa } from "@/lib/geocode";

/**
 * A posição do endereço que está sendo digitado. Abrir um cadastro que já tem posição não consulta nem troca nada (a posição
 * pode ter sido corrigida pela chegada do técnico). Endereço mudou: a posição antiga deixa de valer; sem resposta na
 * cidade digitada, fica sem posição, com o motivo, em vez de um ponto errado no mapa.
 */
export function useAutoGeocode(
  fields: EnderecoParaMapa,
  onResult: (coords: CoordsResult | null) => void,
  /** `id`: o cadastro aberto (muda ao abrir outro); `temPosicao`: se ele já abriu com posição */
  { id = "unico", temPosicao }: { id?: string | null; temPosicao: boolean },
): { problema: SemPosicaoNoMapa | null; /** O endereço escolhido na lista já traz a posição dele */ conhecer: (e: EnderecoParaMapa) => void } {
  const conhecida = useRef("");
  const aberto = useRef<string | null>(null);
  const [problema, setProblema] = useState<SemPosicaoNoMapa | null>(null);
  const { logradouro, numero, cidade, estado } = fields;
  const conhecer = useCallback((e: EnderecoParaMapa) => { conhecida.current = chaveDoEndereco(e); setProblema(null); }, []);

  useEffect(() => {
    const e = { logradouro, numero, cidade, estado }, chave = chaveDoEndereco(e);
    if (aberto.current !== id) {
      aberto.current = id;
      conhecida.current = temPosicao ? chave : "";
      setProblema(null);
    }
    if (!id || !logradouro || !cidade || !estado || chave === conhecida.current) return;
    let vale = true;
    const t = setTimeout(async () => {
      const r = await buscarEndereco(e);
      if (!vale) return; // o endereço mudou enquanto a consulta ia
      conhecida.current = chave;
      setProblema(r.status === "ACHOU" ? null : r);
      onResult(r.status === "ACHOU" ? { lat: r.lat, lng: r.lng } : null);
    }, 1000);
    return () => { vale = false; clearTimeout(t); };
    // temPosicao só interessa no momento de abrir: a posição que chega depois não pode refazer a consulta
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, logradouro, numero, cidade, estado, onResult]);

  return { problema, conhecer };
}
