# Auditoria de padrão Field, lote 7: atalhos do despachante no computador

Os seis atalhos do dia a dia do despachante, contados no Frivo em 1440, com a gestora de teste do banco local. Os
cliques contam a partir da tela onde o atalho começa: a lista de OS, a OS aberta ou a lista de Atividades. Digitar não
conta como clique.

## Cliques (Frivo)

| Atalho | Antes | Agora | O que mudou |
|---|---|---|---|
| Abrir OS com o cliente ao telefone | O número não achava o cliente e oferecia "Criar" com ele (risco de cliente repetido) | 5 + o fim do número | O telefone e o celular aparecem ao lado do nome e entram na pesquisa |
| Achar o técnico mais perto | Não havia: Mapa pelo menu (2) e comparar de olho, sem distância | 1 | "Técnicos mais perto" no endereço da OS: o Mapa lista do mais perto ao mais longe, com a distância |
| Remarcar | 2 + a data | 2 + a data | Sem mudança: Editar atividade, a data, Salvar. Na Agenda é arrastar (1) |
| Avisar o cliente | 2 + digitar o dia e a hora | 2 | Compartilhar, WhatsApp: a mensagem já diz "Visita agendada para 31/12 às 08:00" |
| Imprimir a rota | Não havia: só o link do Google Maps | 3 | "Imprimir" no Otimizador de rotas: a folha do dia, por colaborador, na ordem sugerida |
| Fechar as OS do dia | 3 + 1 por OS | 2 + 1 por OS | Da lista "OS a conferir", a OS já abre na conferência; "Aprovar e abrir a próxima" segue para a seguinte |

Com o #1373 (lote 5), o Otimizador fica no alto das Atividades e o "imprimir a rota" cai para 2 cliques.

## Como ficou cada atalho

- **Cliente ao telefone:** Nova OS, Cliente, o fim do número (como "1040"), escolher o cliente, a equipe e Abrir ordem
  de serviço. O número completo com os mesmos sinais do cadastro também acha. A lista de clientes passa a trazer o
  celular, com a mesma permissão do telefone.
- **Técnico mais perto:** a distância é em linha reta, da última posição conhecida até o local da OS. A posição antiga
  continua com o "visto há" ao lado, para não confundir. Sem posição no cadastro do local, o Mapa avisa.
  O botão só aparece para quem vê o Mapa (Equipes › Gerenciar e o módulo ligado). O Mapa lê a OS só da própria
  empresa.
- **Avisar o cliente:** a próxima visita agendada da OS entra na mensagem do WhatsApp. Visita sem horário leva só o dia.
  O e-mail continua com o modelo da empresa (Configurações › E-mails).
- **Imprimir a rota:** a folha abre numa janela e vai para a impressão. Leva a hora, a OS, o cliente e o local de cada
  parada. As visitas sem posição vão no fim.
- **Fechar as OS do dia:** "OS a conferir", a primeira OS e "Aprovar e abrir a próxima" em cada uma. Com 3 OS, são 5 cliques.

## Para decidir

| Achado | Onde | Por que não mudei |
|---|---|---|
| A pesquisa do cliente não acha o número só com dígitos quando o cadastro tem parênteses e traço | Seletor de cadastro | O seletor é componente comum (`components/ui`), fora do escopo desta auditoria |
| O pino da OS no Mapa, junto com os técnicos | Mapa | Pede um marcador novo no mapa; a lista já resolve a escolha |
| Incluir a visita no e-mail do link da OS | Modelos de e-mail | O texto do e-mail é modelo da empresa; precisa de variável nova |

## Prints (Frivo)

Ficam em `docs/os-field/prints/auditoria/`. Nenhum print do Field entra aqui.

| Print | O que mostra |
|---|---|
| `g1-nova-os-cliente-pelo-telefone-1440.png` | Nova OS: o fim do telefone acha o cliente |
| `g2-tecnicos-mais-perto-1440.png` | O botão na OS e o Mapa do mais perto ao mais longe |
| `g3-imprimir-rota-1440.png` | O Imprimir do Otimizador e a folha da rota |
| `g4-os-a-conferir-abre-conferencia-1440.png` | A OS aberta da lista "OS a conferir", já na conferência |
| `g5-tecnicos-mais-perto-390.png` | O Mapa em 390 com a distância de cada técnico |

## Testes

- `tests/unit/auditoria-field-lote7.test.ts`: a ordem por distância, a opção do cliente com telefone, a mensagem com a
  visita, a folha da rota (escapada, na ordem sugerida) e o link da lista "OS a conferir".
