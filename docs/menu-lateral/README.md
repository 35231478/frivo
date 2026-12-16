# Menu lateral: recolher e fixar (16/12)

Anotação do Edione: "o ícone de recolher está amador; a lateral abre e fecha sozinha ao passar o mouse e fica fixa
aberta quando clica no ícone (como Conta Azul/Field). Não mude itens nem ordem do menu."

## O que mudou

- O botão redondo com seta, pendurado na borda do menu, saiu.
- No lugar, um ícone discreto de painel (`PanelLeftClose` / `PanelLeftOpen`) dentro do menu, à direita do perfil. Ele
  só aparece com o menu aberto. Recolhido, o menu mostra só os ícones dos itens, sem nenhum botão a mais.
- **Fixo (aberto):** o ícone diz "Recolher menu". O clique recolhe na hora, sem esperar o mouse sair.
- **Recolhido:** passar o mouse abre o menu por cima da página e tirar o mouse fecha de novo (já era assim). Aberto
  pelo mouse, o ícone diz "Manter menu aberto" e o clique fixa o menu aberto.
- A escolha continua guardada por usuário (localStorage e cookie, `lib/layout/menu-lateral.ts`).
- Os itens do menu e a ordem deles não mudaram.

## Onde

- `components/layout/sidebar.tsx`: o ícone (`data-alternar-menu`) e `alternarFixacao`.
- Testes: `tests/unit/menu-lateral-recolher-ui.test.ts` (o menu de verdade num DOM) e `tests/unit/leva-i.test.ts`.

## Prints (Ordens de serviço)

| Estado | 1366 | 1920 |
|---|---|---|
| Recolhido | `prints/menu-1-recolhido-1366.png` | `prints/menu-1-recolhido-1920.png` |
| Aberto pelo mouse | `prints/menu-2-aberto-pelo-mouse-1366.png` | `prints/menu-2-aberto-pelo-mouse-1920.png` |
| Fixo | `prints/menu-3-fixo-1366.png` | `prints/menu-3-fixo-1920.png` |
