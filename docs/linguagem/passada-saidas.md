# Passada de linguagem (5): textos que saem do sistema

Data: 22/12/2026. Base: master. Foi uma leitura com as telas e os documentos abertos de verdade, na base de QA local com os dados de demonstração (Polar Climatização), em 1440 e 390 px.

## Por onde passou

| Saída | Como foi lida | Resultado |
|---|---|---|
| E-mails (modelos de fábrica) | código e varredura-emails | "nosso técnico" e "se você…" saíram; nova senha ficou impessoal |
| WhatsApp (aviso a caminho e chegada, resposta automática) | código e testes | "o técnico está a caminho do atendimento", "Mensagem recebida. O atendimento retorna…" |
| Push do app do colaborador | código e testes | "Nova OS atribuída" / "Nova OS: OS-123" |
| Erros da API que chegam à tela | varredura de `erro:` em app/api e lib | "Não consegui…" e "Não dá/deu para…" viraram "Não foi possível…" ou a regra dita direto |
| Relatório da OS, recibo, orçamento (tela e impressão), PDF do PMOC | abertos no navegador e `pdftotext` | já no tom; o recibo mantém a fórmula legal "Recebemos de…" |
| Página de imprimir o orçamento | aberta | "A impressão não abriu? Imprimir" |
| Portal do cliente (14 telas) | aberto com um contato de demonstração | vazios de Obras e Orçamentos sem a frase que explicava a tela; "login" saiu do perfil |
| App do colaborador (início, boas-vindas, agenda, OS, chat, perfil) | aberto em 390 | no tom do Field; nada a trocar |
| E-mail do pedido de compra ao fornecedor | código | saudação única e sem "Por favor" |

## Trocas

| Onde | Antes | Depois |
|---|---|---|
| Aviso ao cliente (WhatsApp e e-mail) | Nosso técnico está a caminho do seu atendimento. | O técnico está a caminho do atendimento. |
| Aviso ao cliente | Nosso técnico chegou ao local. | O técnico chegou ao local. |
| Resposta automática do WhatsApp | Recebemos sua mensagem. Nosso atendimento retorna a partir das 8h. | Mensagem recebida. O atendimento retorna a partir das 8h. |
| E-mail de nova senha | Recebemos um pedido… / Se não foi você quem pediu, ignore… a sua senha… | Houve um pedido… / Quem não fez o pedido pode ignorar este e-mail: a senha atual continua valendo. |
| E-mail de OS concluída | …se você ainda não confirmou… | (trecho cortado) |
| Push | Nova OS para você | Nova OS atribuída |
| Ler documento (contas a pagar) | Não consegui ler este documento… | Não foi possível ler este documento. Tente outra foto ou preencha à mão. |
| Folha | Não dá para fechar um mês futuro | Mês futuro não pode ser fechado |
| Documentos | Não dá para desfazer. | Esta ação não pode ser desfeita. |
| App do colaborador | Ainda não dá para concluir | Falta para concluir |
| Portal, notas fiscais | Não deu para buscar o arquivo da nota agora. | Não foi possível carregar o arquivo da nota agora. |
| Portal, Obras vazio | Nenhuma obra + "As obras em andamento e as entregues aparecem aqui." | Nenhuma obra |
| Portal, Orçamentos vazio | Nenhum orçamento + "Os orçamentos enviados pela empresa… aparecem aqui." | Nenhum orçamento |
| Portal, Minha conta | O e-mail é o seu login. Para trocar, fale com a empresa. | O e-mail é o acesso ao portal. Para trocar, fale com a empresa. |
| Imprimir orçamento | Não imprimiu automaticamente? Clique aqui para imprimir | A impressão não abriu? Imprimir |
| Pedido de compra ao fornecedor (e-mail) | Olá, Nome! … Por favor, informe preço… | Olá, Nome. … Informe preço… |
| Leitor de QR (foto) | Não achei um QR nessa foto. … | Nenhum QR encontrado nesta foto. … |
| CRLV por foto (aviso de privacidade, encurtado sem perder o sentido) | Lemos apenas os dados do veículo: … | Só os dados do veículo são lidos: … |
| Mensagem do boleto ao cliente | Prezado(a) Cliente, segue o boleto… | Olá. Segue o boleto… |
| E-mail do orçamento (mailto) | Prezados, | Olá. |
| Tipo de OS, ⓘ do prazo padrão | Preenche o "Prazo para finalizar" sozinho … — dá para ajustar à mão em cada uma. | Preenche o "Prazo para concluir" ao criar a OS; cada OS pode ser ajustada à mão. |
| Atraso da OS, ⓘ de "Causa interna" | Foi a nossa equipe (agenda, deslocamento, material, retrabalho). | Equipe da própria empresa: agenda, deslocamento, material, retrabalho. |

Também saíram "Não dá/deu para…" de: bloqueio do portal, rateio de conta a pagar, preço por margem (estoque), nova tentativa de cobrança, cancelamento do cronograma do PMOC, campos de admissão, link da documentação, pessoas do portal, desvincular equipamento, itens ao concluir e recuperação de senha do portal.

## Prints (dados de demonstração)

Em `docs/linguagem/prints/`: portal-obras, portal-orcamentos, portal-perfil e orcamento-imprimir, cada um com `-antes-` e `-depois-`, em 1440 e 390.

## Ficaram de fora de propósito

- Com o pacote B na master, saíram aqui também "Não achei" (leitor de QR), "Lemos apenas" (CRLV) e "nossa equipe" (atraso da OS).
- Rateio de contas a receber: o arquivo está no #1303.
- `mensagemFornecedor` (lib/compras/pedido.ts): o arquivo está no #1297 e no #1260; a frase pronta foi no comentário do #1297.
- "Nosso número" do boleto: é o termo do banco.
- "Precisa de você" do portal: é uma exceção aprovada.
- Mensagens só de log, que não chegam à tela.
