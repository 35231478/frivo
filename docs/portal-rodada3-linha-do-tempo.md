# Portal do cliente, rodada 3, PR 2: linha do tempo do chamado

Item 4 da rodada (aprovada pelo Edione em 04/12/2026), com o padrão visual (item 7) na página do chamado.

## As etapas e de onde cada uma sai

Só leitura. Cada marco vem de um registro que já existe no sistema. Nada é estimado.

| Etapa | Registro | Quem aparece |
|---|---|---|
| Chamado aberto (ou Visita programada) | criação da OS | |
| Chamado aceito | histórico "Solicitação aceita" (gravado ao aceitar na gaveta) | |
| Agendado (ou Reagendado) | data agendada da atividade; sem atividade, a visita prevista da OS. Vira "Reagendado" com o histórico "OS reagendada" | técnico da atividade |
| Técnico a caminho | toque "A caminho" no app do técnico (o mais recente) | técnico da atividade |
| Em execução | início da atividade; sem ele, o início da OS | técnicos da OS |
| Concluído | conclusão da OS | técnicos da OS |
| Confirmado pelo cliente | aceite confirmado | quem confirmou |

A regra está em `lib/portal/linha-do-tempo.ts`.

## Decisões

- **Passo atual.** O que aconteceu fica com o ponto escuro, a data e quem fez. O passo atual leva a cor do estado:
  - "Técnico a caminho" em azul de deslocamento;
  - "Em execução" em âmbar;
  - "Concluído" e "Confirmado pelo cliente" em verde.
- **Próximos passos.** Aparecem apagados e sem data, para o cliente saber o que vem.
- **Etapa sem registro antes da atual some.** Se o técnico não tocou "A caminho", o chamado vai de "Agendado" direto para "Em execução", sem deixar buraco na linha.
- **Aceite do escritório.** A etapa "Chamado aceito" só existe no chamado aberto pelo cliente, pelo portal ou pelo WhatsApp. A visita programada e a OS lançada pelo escritório não passam por ela.
- **Chamado aceito antes do histórico existir.** O status já passou do aceite, então a etapa aparece como feita, sem data.
- **Confirmação do cliente.** Só aparece quando a OS tem aceite. Concluído e à espera do aceite, o passo atual é "Aguardando confirmação", em âmbar, porque pede ação do cliente.
- **Visita que passou sem início.** Aparece como "A reagendar", em âmbar, com a data. É a mesma regra das listas do PR 1. Nunca usa o vermelho de atrasada.
- **Topo da página.** O estado no topo acompanha a linha do tempo quando o técnico está a caminho, porque a OS continua "Agendada" no sistema.
- **Cancelado.** Aparece o que aconteceu até ali e o cancelamento, com a data do histórico de cancelamento.
- **Datas.** Formato "05/12/2026 13:35", sem "às", em toda a página do chamado.
- **Confirmação do serviço.** O bloco de cima ficou no padrão visual:
  - à espera: rótulo, ponto de estado e o botão "Confirmar";
  - confirmado: quem confirmou, a ressalva e a avaliação.
  - Saíram os ícones e as frases "Serviço concluído, aguardando sua confirmação" e "Veja o relatório do que foi feito e confirme o recebimento".
- **Link do relatório em Detalhes.** Ficou "Ver", sem ícone.

## Pontas soltas (fora deste PR)

- Em Detalhes, o técnico ainda aparece como "Nome — especialista em …". O texto é o mesmo do relatório em PDF (Leva J), e um teste fixa o uso dele nesta página. Mudar o formato é uma decisão à parte.
- A descrição das OS do PMOC é gerada com travessões ("Manutenção preventiva — PMOC 2026/2027 — …"). É dado gravado, não texto da tela. Mudar o gerador afeta OS novas, não as antigas.
- O toque "Cheguei" do técnico também é registrado, mas ficou fora: a lista pedida não tem essa etapa.
- As pausas da atividade ficam fora da linha do tempo. O estado "Pausada" já aparece no topo.
- Se o técnico tocou "A caminho" num dia e não iniciou, o passo atual continua "Técnico a caminho". O registro não diz se o deslocamento foi desfeito.

## SQL

Nenhum. O PR só lê o que já existe.

## Prints

Antes (a página do PR 1) e depois, no celular (390) e no desktop (1366), em `docs/prints/portal-rodada3-linha-do-tempo/`:

- `20-chamado-aguardando`: chamado recém-aberto;
- `21-chamado-a-caminho`: chamado aceito, agendado e com o técnico a caminho;
- `22-visita-agendada`: visita do PMOC que passou da data;
- `23-concluida-confirmada`: visita concluída e confirmada, com avaliação.

Os dados são fictícios, da demo local. O chamado 21 ganhou os registros de aceite, agenda e "A caminho" só no banco local da demo. No celular, a barra de navegação fixa aparece no meio do print de página inteira; isso é efeito do print, não da tela.
