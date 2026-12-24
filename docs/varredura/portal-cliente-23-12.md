# Varredura do que o cliente vê, 23/12

Área: tudo o que o cliente da empresa recebe e abre, no papel de um síndico que nunca usou o sistema. Entram o portal
(`app/(portal)`), os links públicos (orçamento, relatório da OS, confirmação do serviço, fatura, boleto e QR Code) e os
e-mails. A varredura anterior está em `docs/varredura/portal-cliente-17-12.md`. Os achados daqui começam em PC3-01.

## Como foi feita

- **Base:** a master de 23/12/2026, com a empresa de demonstração (dados fictícios) no banco local.
- **Tamanhos:** 390 (celular) e 1440 (computador), com o portal compilado.
- **Telas:** 29, em cada tamanho. Em cada uma: status, erro no console, rolagem para o lado, marca Frivo e alvo de toque.
- **Percursos:** convite, senha esquecida, chamado com fotos, técnico a caminho, recusar, pedir ajuste e aprovar orçamento,
  convidar pessoa, trocar os locais dela, baixar documentos e sair.
- **Field:** entre os prints recebidos não há nenhum do portal do Field. A comparação usou `docs/os-field/`, que traz o
  relatório da OS e o envio ao cliente.

## Corrigidos

| Código | Onde | O que acontecia | Agora | Assunto |
|---|---|---|---|---|
| PC3-01 | Faturas | A cobrança em aberto não tinha caminho direto para o QR Code do Pix, e a cópia do código podia falhar sem aviso | "Pagar com Pix ou boleto" abre a página com o QR Code. Se a cópia falha, o código aparece na tela | Faturas |
| PC3-02 | Página do boleto | Sem o logo da empresa | Logo da empresa no topo | Faturas |
| PC3-03 | Chamado | O acompanhamento ficava no fim, depois dos comentários | Fica no topo | Chamado |
| PC3-04 | Início e chamado | Com o técnico a caminho, o Início dizia "A reagendar" | "Técnico a caminho", e a tela se atualiza sozinha | Chamado |
| PC3-05 | Abrir chamado | Da sétima foto em diante, sumia sem aviso | Aviso com quantas não entraram | Chamado |
| PC3-06 | Abrir chamado | Cliente com vários locais abria sem dizer o local | Local obrigatório com mais de um | Chamado |
| PC3-07 | E-mails da visita | "A caminho" e "chegou" sem o local, sem o técnico e sem botão | Local, técnico e botão para o portal | E-mails |
| PC3-08 | Entrar, senha esquecida, convite | Marca do Frivo | Marca da empresa. Sem empresa conhecida, só "Portal do cliente" | Entrada |
| PC3-09 | Convite | Depois de criar a senha, o e-mail tinha de ser digitado de cabeça | O e-mail aparece e já vem preenchido na entrada | Entrada |
| PC3-10 | Campos de senha | Sem como conferir o que foi digitado | Botão para mostrar a senha | Entrada |
| PC3-11 | Orçamento público | A resposta ficava no fim do documento, sem nada no topo | "Aguardando resposta" no topo, com o botão Responder | Orçamento |
| PC3-12 | Orçamento público | A confirmação do ajuste pedido ficava no fim da página | No topo, como na aprovação e na recusa | Orçamento |
| PC3-13 | Recusar orçamento | Motivos rápidos pequenos para o dedo | 44 px no celular | Orçamento |
| PC3-14 | E-mail e WhatsApp do orçamento | Só citavam aprovar e recusar | Citam também o pedido de ajuste | Orçamento |
| PC3-15 | Relatório da OS e confirmação | "Documento eletrônico · Frivo" no rodapé | "Documento eletrônico" | Orçamento |
| PC3-16 | Portal e links no celular | Botões menores que 44 px (Sair, abas, filtro de local, links dos quadros e de pessoas, PDF e XML, Imprimir, idioma, Ver mais) | 44 px | Todos |
| PC3-17 | Topo dos e-mails | O logo escuro sumia sobre a cor da empresa | Fundo branco atrás do logo | E-mails |

## O que confere

- Nenhum custo, margem, comissão ou nota interna no conteúdo enviado ao navegador, nos links públicos e no portal.
- O usuário de um local não vê os outros: chamado, nota e boleto de fora respondem 404. O mesmo para outra empresa.
- Sair encerra o acesso: a seta de voltar cai na entrada.
- Nenhuma tela rola para o lado e nenhuma dá erro no console, em 390 e 1440.

## Para decidir

1. **Primeiro acesso sem link.** Quem digita o endereço do portal direto, sem nunca ter entrado naquele aparelho, vê só
   "Portal do cliente". Um endereço por empresa resolveria.
2. **Documento do contrato.** O portal está pronto para mostrar o contrato, mas nenhuma tela do escritório grava o arquivo.
3. **Fatura ou medição.** O portal diz "Fatura"; o contrato de alguns clientes diz "Medição". Hoje vale "Fatura".
4. **Relatório com muitos equipamentos.** Uma OS com 18 aparelhos e fotos passa de 40 telas de celular. Os equipamentos
   poderiam vir fechados, com as fotos ao abrir.
