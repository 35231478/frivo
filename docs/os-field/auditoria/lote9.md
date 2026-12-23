# Auditoria Field Control, lote 9: o dia do despachante com imprevisto

Situações: técnico faltou, carro quebrou, cliente cancelou na hora, urgência no meio da tarde, chuva em cinco obras e
visita que passou do horário. A pergunta é quantos cliques levam a reorganizar tudo e avisar cliente e técnico.

Os prints do Field não mostram esses fluxos do começo ao fim. A coluna do Field usa só o que aparece neles: a visita é
mudada uma a uma (arrastar na Linha do tempo ou editar a atividade) e o cliente é avisado pela Comunicação externa de
cada OS. Onde a contagem depende de tela não vista, está escrito "sem print". Os prints do Field não entram no
repositório nem em PR.

## Cliques

Contados no navegador em 1440, a partir da lista de Atividades. Digitar uma data conta como um clique.

| Situação | Field Control | Frivo antes | Frivo agora | Aviso ao técnico | Aviso ao cliente |
| --- | --- | --- | --- | --- | --- |
| Técnico faltou | Uma visita por vez (sem print do total) | Uma visita por vez, na Linha do tempo | **6, com qualquer número de visitas da página**: Ver hoje; Selecionar a página; Trocar técnico; Entra (2); Confirmar | Automático, no app, para quem entra | Não há: o dia e a hora não mudam |
| Técnico faltou, filtrando antes | Sem print | O filtro Colaborador não achava nada (defeito) | 9: os seis acima e o filtro Colaborador (3) | Automático | Não há |
| Carro quebrou | Uma visita por vez (sem print do total) | Uma visita por vez | 6 para trocar o técnico; para remarcar, igual à chuva | Automático | Por e-mail, ao remarcar |
| Cliente cancelou na hora | Sem print | 4 | 4: abrir a OS; Mais opções; Cancelar a OS; Sim, cancelar | Automático: "OS cancelada" | Não há: o pedido veio do cliente |
| Urgência no meio da tarde | 12 (contagem do lote 4) | 8 | 8: os sete da Nova OS (medidos no lote 4) e Agendar para hoje | Automático: "Nova OS" | Não há |
| Chuva em cinco obras | Uma visita por vez, e um aviso escrito por cliente (sem print do total) | Uma visita por vez, sem aviso ao cliente | **9**: Passou do horário; marcar cinco; Remarcar; Novo dia; Confirmar | Automático: "OS reagendada" | **No mesmo clique**, por e-mail |
| Visita que passou do horário | Sem print | Procurar pela data | **1 para ver todas**: Passou do horário | - | - |

Na chuva, marcar a página inteira no lugar de cinco visitas reduz para 5 cliques.

## O que mudou

- **Trocar técnico e Remarcar em lote**, na lista de Atividades, para até 50 visitas. Só aparece para quem edita OS.
- Quem sai já vem preenchido: o colaborador filtrado ou o técnico com mais visitas marcadas.
- As visitas de outros técnicos ficam como estavam e são contadas à parte.
- Cada visita passa pelas mesmas regras da Linha do tempo: competência, conflito de horário, OS fechada, visita que já
  começou, empresa e histórico. As duas telas usam o mesmo código.
- Conflito de horário não é gravado sem confirmação. O botão "Mover mesmo assim" reenvia só as visitas em conflito.
- **Aviso ao cliente**: e-mail "Visita remarcada", com o novo dia e a hora. O modelo pode ser editado em Configurações.
- O resultado diz visita por visita o que foi feito e quem ficou sem aviso, com o motivo. O histórico da OS também guarda.
- **Aviso a quem saiu da visita** (decisão do Edione): um só, com todas as visitas trocadas ("5 visitas de hoje passaram
  para outro técnico"). O toque abre o Meu dia, que se atualiza ao abrir. Sem internet, o aviso fica guardado até o fim
  do dia da visita e chega quando o sinal volta. Vale também para a troca feita na atividade e na Linha do tempo.
- **Passou do horário**: visita de hoje, ainda agendada, com a hora vencida.

A Agenda não mudou. Não há SQL neste lote.

## Defeitos corrigidos

- O filtro **Colaborador** da lista de Atividades não achava nada: a lista de opções usava os usuários, e a visita guarda
  o técnico.
- O mesmo filtro agora acha também a visita em que o técnico está na equipe, e não só como responsável.

## Achados que ficaram

- "Editar atividade" não confere conflito de horário nem atualiza a previsão da OS.
- Na Agenda, arrastar muda o dia, mas não o técnico (a Agenda ficou fora deste lote).
- A urgência não sugere qual técnico está livre ou mais perto.
- Veículo em manutenção não aparece como aviso nas visitas do dia.

## Para decidir

- Sugerir o técnico livre na OS urgente?
- Aviso ao cliente por WhatsApp: hoje o Frivo só envia por e-mail.

## Prints (só do Frivo, com dados fictícios)

Em `docs/os-field/prints/auditoria/`:

| Print | O que mostra |
| --- | --- |
| `i1-tecnico-faltou-lista-1440.png` | Visitas do técnico marcadas e a barra de ações |
| `i2-trocar-tecnico-1440.png` | Quem sai e quem entra |
| `i3-trocar-tecnico-resultado-1440.png` | Resultado, com conflitos e "Mover mesmo assim" |
| `i4-remarcar-chuva-1440.png` | Remarcar cinco visitas com aviso ao cliente |
| `i5-remarcar-resultado-1440.png` | Resultado e clientes sem aviso (a base de teste não tem e-mail configurado) |
| `i6-passou-do-horario-390.png` e `i7-remarcar-390.png` | As mesmas ações no celular |

## Testes

- `tests/unit/despacho-lote-pg.test.ts` (10, com banco): aviso a quem saiu, dois gestores ao mesmo tempo, falta, chuva, conflito, sem hora, sem dia, permissão, outra empresa.
- `tests/unit/despacho-lote-ui.test.ts` (5): barra, janelas, resultado e filtro.
- `tests/unit/linha-do-tempo-pg.test.ts` (13): a Linha do tempo segue igual depois de dividir o código.
- O envio real de e-mail não foi testado: nos testes ele é simulado.
