/** Um local do cliente no "Mapa" da lista de clientes */
export interface PontoCliente {
  clienteId: string;
  cliente: string;
  local: string;
  principal: boolean;
  endereco: string;
  lat: number;
  lng: number;
}

export interface MapaDeClientes {
  pontos: PontoCliente[];
  /** Clientes da lista sem nenhum local com coordenada (ficam fora do mapa; a janela diz quantos) */
  semCoordenada: number;
}

interface UnidadeDoMapa {
  id: string; nome: string; principal: boolean;
  logradouro: string | null; numero: string | null; bairro: string | null; cidade: string | null; estado: string | null;
  latitude: number | null; longitude: number | null;
}

const coordenadaValida = (lat: number | null, lng: number | null): boolean =>
  lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);

/** Os pontos do mapa: um por local com coordenada; o cliente sem nenhum entra na conta "sem coordenada". */
export function pontosDoMapaDeClientes(clientes: readonly { id: string; nome: string; nomeFantasia: string | null; unidades: readonly UnidadeDoMapa[] }[]): MapaDeClientes {
  const pontos: PontoCliente[] = [];
  let semCoordenada = 0;
  for (const c of clientes) {
    const comCoordenada = c.unidades.filter((u) => coordenadaValida(u.latitude, u.longitude));
    if (!comCoordenada.length) { semCoordenada += 1; continue; }
    for (const u of comCoordenada) {
      const rua = [u.logradouro, u.numero].filter(Boolean).join(", ");
      const cidade = [u.cidade, u.estado].filter(Boolean).join("/");
      pontos.push({
        clienteId: c.id, cliente: c.nomeFantasia || c.nome, local: u.nome, principal: u.principal,
        endereco: [rua, u.bairro, cidade].filter(Boolean).join(" · "), lat: u.latitude!, lng: u.longitude!,
      });
    }
  }
  return { pontos, semCoordenada };
}
