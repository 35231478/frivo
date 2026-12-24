# Pedidos da LGPD: o que a empresa cliente faz hoje por uma pessoa

Conferido em 24/12/2026 na base local. A empresa que assina o Frivo é a controladora dos dados dela; este quadro diz o que ela consegue atender sozinha.

| Pessoa | Exportar | Corrigir | Apagar | O que a tela diz |
|---|---|---|---|---|
| Cliente | Ficha para imprimir ou salvar em PDF; lista em planilha. | Ficha do cliente. O histórico guarda o valor anterior. | Só sem histórico, com contatos, locais e anexos. Com histórico, só Inativar. | Excluir: "Sem histórico: sai de vez". Inativar: "nada é apagado". |
| Contato do cliente | Planilha de contatos. Não há arquivo de um contato só. | Na ficha do cliente. | Não há. Só Inativar, que encerra o uso e guarda os dados. | Inativar: "nada é apagado". |
| Colaborador ativo ou desligado | Planilha com o cadastro operacional. Documentos, folha e dados bancários só na exportação completa da empresa. | Ficha do colaborador, também depois da demissão. | Só sem nenhum uso e sem usuário de acesso. Com uso, Inativar ou Demitir. | Demitir: "Nada é apagado". |
| Documento do colaborador | Um a um, na ficha. | Trocar por outro. | Sai da ficha, e o arquivo continua no banco. | "Sai da ficha. Fica registrado no sistema que foi excluído". |
| Anexo de cliente, local ou fornecedor | Um a um. | Trocar por outro. | Recuperável por 30 dias. Sai junto quando o cadastro é excluído de vez. | "Ficam guardados por 30 dias". |

A exportação completa (`docs/exportar-dados.md`) é da empresa inteira, só do administrador, com a senha de novo.

## O que segura a exclusão

- **Notas fiscais:** mínimo legal de 60 meses, já tratado como legal em `docs/prazos-de-guarda.md`. A pessoa que está numa nota não pode ser apagada dela.
- **Registros de acesso:** mínimo de 6 meses.
- **Folha, contratos, PMOC, financeiro e OS:** os prazos são sugestão e aguardam o jurídico.

Por isso o cadastro com histórico só se inativa. Nenhuma rotina apaga ou anonimiza dados.

## Decisões pendentes

Do Edione:

1. Exportar os dados de uma pessoa só (cliente, contato ou colaborador), num arquivo.
2. Excluir de vez o contato que não aparece em nenhum registro.
3. Anonimizar o cadastro com histórico: trocar nome, documento e contato e manter os números.
4. Por quanto tempo guardar o documento do colaborador já excluído da ficha.
5. Limpar o anexo excluído assim que passam os 30 dias. Hoje ele deixa de ser recuperável, mas só sai do banco na próxima exclusão de anexo da empresa.
6. Apagar o arquivo do armazenamento quando o registro sai de vez. Hoje sai a linha do banco e o arquivo fica (Fase 3 de `docs/arquivos-fora-do-banco.md`).
7. Registrar no histórico quem excluiu o cliente, e com que identificação da pessoa.

Do jurídico:

1. Prazos de folha, contratos, PMOC, financeiro e OS.
2. O que responder a quem pede exclusão e tem nota, contrato ou vínculo de trabalho.
3. Se o valor anterior no histórico pode ficar depois de uma correção pedida pela pessoa.
4. A Política de Privacidade diz que, encerrada a assinatura, os dados são eliminados ou anonimizados. Nada faz isso ainda.
5. A Política de Privacidade está com a data de publicação e o e-mail de contato em branco.
