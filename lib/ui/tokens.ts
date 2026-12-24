/**
 * Sistema de design do Frivo — os TOKENS, definidos uma vez só. O tailwind.config.ts lê daqui (e o
 * globals.css usa via theme()), e o teste de contraste confere os pares daqui. Para mudar a
 * identidade visual, muda-se este arquivo.
 *
 * Regras da identidade: base neutra, um acento (petróleo), status com função (OK, atenção,
 * atrasado, previsto), sem degradê, sem borda colorida à esquerda, sem emoji, com respiro.
 */

/** Base neutra */
export const neutro = {
  fundo: "#F7F8FA",      // fundo da página
  superficie: "#FFFFFF", // cards, barras, campos
  borda: "#E4E7EC",      // contorno de card (sutil)
  bordaCampo: "#CFD5DE", // contorno de campo de digitação (input/select/textarea/date/busca) — um tom acima da borda do card
  linha: "#EEF1F5",      // divisória entre linhas de lista/tabela
  texto: "#1A2230",      // texto principal
  secundario: "#5B6472", // texto de apoio (rótulos, metadados) — passa 4.5:1 sobre branco e fundo
  suave: "#8A94A6",      // ícones, placeholder e decoração — NÃO usar em texto que precisa ser lido
} as const;

/** Acento (petróleo): ação principal, item ativo, foco, links */
export const acento = {
  DEFAULT: "#0E7490",
  hover: "#0B5566",
  claro: "#E6F2F5",
} as const;

/**
 * Status com função: cor = significado. DEFAULT = a cor do status (ícone, barra, preenchimento
 * sólido com texto branco); claro = fundo da pílula; texto = a letra sobre o claro. Em OK e
 * atenção o texto é um tom um pouco mais escuro do mesmo matiz: #15803D e #B45309 sobre o
 * próprio claro dão 4.46:1, abaixo do mínimo de 4.5:1.
 *
 * `deslocamento` (índigo): o técnico está a caminho — um estado VIVO, entre "agendada" (acento) e
 * "em andamento" (atenção). Matiz próprio para não se confundir com nenhum dos dois.
 */
export const status = {
  ok: { DEFAULT: "#15803D", claro: "#E7F5EC", texto: "#137A3A" },
  atencao: { DEFAULT: "#B45309", claro: "#FBF0E0", texto: "#A14A07" },
  atrasado: { DEFAULT: "#B42318", claro: "#FBEAE8", texto: "#B42318" },
  previsto: { DEFAULT: "#475569", claro: "#EEF1F5", texto: "#475569" },
  deslocamento: { DEFAULT: "#4338CA", claro: "#EEF0FB", texto: "#3730A3" },
} as const;

/**
 * Escalas usadas pelas classes que o sistema já tinha (primary-*, success-*): REMAPEADAS para a
 * identidade nova, para que o app inteiro herde o acento e o verde de "OK" sem trocar classe por
 * classe. 500 = cor base, 600 = hover, 50 = claro.
 */
export const escalaAcento = {
  50: acento.claro, 100: "#CCE6EC", 200: "#99CCD9", 300: "#5FAABF", 400: "#2B8BA6",
  500: acento.DEFAULT, 600: acento.hover, 700: "#0A4B5A", 800: "#083D4A", 900: "#062F39",
} as const;

export const escalaOk = {
  50: status.ok.claro, 100: "#CDEBD7", 200: "#9FD8B3", 300: "#6CC18C", 400: "#3BA466",
  500: status.ok.DEFAULT, 600: "#116A33", 700: "#0E5A2B",
} as const;

/**
 * Cores de DADO: as que o usuário escolhe e ficam gravadas no cadastro (cor da equipe, do perfil de
 * acesso, do tipo de OS, do modelo de prazo) e os padrões que um registro novo recebe. Não pintam a
 * interface — são um valor do registro, mostrado como ponto/legenda. Ficam aqui para a paleta ser uma só
 * e nenhum componente carregar hex solto. Matizes harmonizados com a identidade (acento e status); o que já
 * está gravado nos cadastros não muda — só a origem da constante e o que um registro novo recebe.
 */
export const corDado = {
  azul: acento.DEFAULT, azulForte: "#1D4ED8", verde: status.ok.DEFAULT, roxo: "#6D28D9", ambar: status.atencao.DEFAULT, amarelo: "#A16207",
  vermelho: status.atrasado.DEFAULT, rosa: "#BE185D", ciano: "#0F766E", indigo: "#4338CA", cinza: status.previsto.DEFAULT,
  // P-14: dois tons a mais para a paleta do tipo de OS (lib/os/cor-tipo-os.ts), que não usa verde, vermelho nem âmbar
  marinho: "#1E3A8A", fucsia: "#A21CAF",
} as const;

/**
 * Séries de GRÁFICO (categorias, não status): o verde e o vermelho de status ficam para "ok"/"atrasado".
 * Par validado (skill de visualização: banda de luminosidade, croma, separação para daltonismo e contraste
 * ≥ 3:1 sobre o branco): serie1 é o petróleo da marca um tom mais saturado; serie2, um laranja-queimado.
 */
export const serieGrafico = { serie1: "#0E7FA0", serie2: "#C2410C" } as const;

/**
 * Séries de gráfico com mais de duas categorias (os gráficos mês a mês dos relatórios): no máximo seis, na ordem fixa
 * (a cor segue a série, não a posição); o resto vai para "Outros", no cinza neutro. Validado com a skill de
 * visualização (banda, croma, separação para daltonismo; três abaixo de 3:1 sobre o branco, por isso a tabela ao lado).
 */
export const seriesCategorias: readonly string[] = [serieGrafico.serie1, serieGrafico.serie2, "#6A4CE2", "#F2A600", "#EE7FAC", "#257DE0"];
export const serieOutros = neutro.suave;

/** O mapa de calor, de poucas a muitas atividades: azul, verde, amarelo e vermelho, como no Field. É intensidade, não status. */
export const escalaCalor = ["#2563EB", "#16A34A", "#FACC15", "#DC2626"] as const;

/** As cores oferecidas no seletor (equipe, perfil…): a mesma lista em toda tela, na ordem de uso. */
export const paletaSelecao: readonly string[] = [corDado.azul, corDado.verde, corDado.roxo, corDado.ambar, corDado.vermelho, corDado.rosa, corDado.ciano, corDado.indigo];

/**
 * Cena da calculadora pública (superfície de marketing, painel ESCURO premium). Só esta tela usa —
 * o app interno segue claro. Tons de petróleo profundo com o acento da marca; o "frio" é um ciano
 * suave. Contraste do texto sobre o fundo escuro conferido (texto/apoio passam 4.5:1).
 */
export const cena = {
  fundo: "#0B1220",   // fundo do painel da cena (petróleo quase preto)
  painel: "#131C2E",  // cartões/superfícies sobre o fundo
  borda: "#24314A",   // contorno sutil
  texto: "#EAF0F8",   // texto principal sobre o escuro
  apoio: "#9FB0C9",   // texto de apoio sobre o escuro (passa 4.5:1 sobre fundo e painel)
  frio: "#38BDF8",    // ciano do "frio": brilho, ar, destaque
  frio2: "#0EA5E9",   // ciano mais forte
  parede: "#1C2740",  // parede do cômodo (face direita, mais iluminada)
  parede2: "#141D30", // parede do cômodo (face esquerda, mais escura — profundidade)
  piso: "#161F33",    // piso
  piso2: "#101829",   // piso ao fundo (gradiente de profundidade)
  luz: "#223150",     // face iluminada (topo/rodapé)
  vidro: "#9DC9E8",   // luz do dia entrando pela janela
  movel: "#334260",   // móveis (silhueta)
  movel2: "#44587E",  // móveis (face superior, luz)
  equip: "#E6EDF8",   // corpo do equipamento (claro, metálico premium)
  equip2: "#8A9BBB",  // sombra/aletas do equipamento
  led: "#4ADE80",     // LED/display do aparelho (verde "ligado")
  neve: "#DCF1FB",    // floco de neve / ar frio
} as const;

/** Forma */
export const forma = {
  raioCard: "14px",
  raioControle: "10px", // botões, campos, pílulas grandes
  sombraCard: "0 1px 2px rgba(16, 24, 40, 0.04)",
  sombraCardHover: "0 2px 8px rgba(16, 24, 40, 0.06)",
  sombraFlutuante: "0 12px 32px rgba(16, 24, 40, 0.12)", // menus, modais, gavetas
} as const;

/** Contraste WCAG (razão de luminância) entre duas cores #RRGGBB. */
export function contraste(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
