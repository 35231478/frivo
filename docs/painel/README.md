# Painel profissional (16/12)

Anotação do Edione: "PAINEL (/dashboard): tirar a cara de IA e profissionalizar (saudação, cartões, textos), padrão
Field/Conta Azul".

## O que mudou

- **Saudação:** continua sem saudação e sem texto de boas-vindas (desde 07/12); o título é só "Painel".
- **Blocos:** título simples, sem ícone; o link à direita em texto ("Ver OS", "Agenda", "Contas a receber"), sem seta.
- **Indicadores:** rótulo em caixa de frase (antes em CAIXA ALTA espaçada), o número e uma linha de contexto. Saiu o
  quadradinho colorido com ícone no canto de cada cartão. A cor aparece só quando o número pede atenção (atenção ou
  crítico): um ponto e o texto do contexto naquela cor ("prazo vencido", "1 título a vencer").
- **Agenda:** os 14 dias numa linha só de cartões iguais, com o dia e o número de atividades escritos. Saiu o mapa de
  calor em tons fortes; hoje tem a borda de destaque e o fim de semana um fundo neutro.
- **Implantação:** cartão branco, sem o foguete; "Implantação · 6 de 7 etapas concluídas · Próxima: …", a barra de
  progresso e "Continuar implantação".
- Cada número continua abrindo a lista no mesmo recorte; nada mudou nos dados nem nas permissões (multiempresa igual).

## Onde

- `components/dashboard/ui.tsx` (Bloco, Kpi), `components/dashboard/blocos.tsx`, `components/dashboard/destaque-implantacao.tsx`.
- Teste: `tests/unit/painel-profissional-ui.test.ts`.

## Prints

- `prints/dashboard-1366.png`
- `prints/dashboard-1920.png`
