## Contacts 2.10.0: the assistant can file people in categories and find them by account / L'assistant range les personnes dans des catégories et les retrouve par compte

*EN: one module changes, Contacts 2.10.0. Nothing changes for a site that gives no AI access to Contacts.*
*FR : un module change, Contacts 2.10.0. Rien ne change pour un site qui ne donne aucun accès IA à Contacts.*

### What changes for you / Ce qui change pour vous

- **EN: the assistant can put a card in categories when it creates or changes it.** An unknown category is refused with its name, never ignored. Categories are not created this way.
- **FR : l'assistant peut mettre une fiche dans des catégories quand il la crée ou la modifie.** Une catégorie inconnue est refusée en la nommant, jamais ignorée. Les catégories ne se créent pas par ce biais.
- **EN: new assistant tool "Find or create a card by account".** Give a network and a handle (or a profile link): the card that owns the account is returned, or created with its account and categories. Two requests at the same time never make two cards. Like the other writing tools, it is not granted by default.
- **FR : nouvel outil de l'assistant « Trouver ou créer une fiche par compte ».** On donne un réseau et un pseudo (ou un lien de profil) : la fiche qui a ce compte est rendue, ou créée avec son compte et ses catégories. Deux demandes en même temps ne font jamais deux fiches. Comme les autres outils d'écriture, il n'est pas accordé d'office.
- **EN: a card read by the assistant shows its categories by name.**
- **FR : une fiche lue par l'assistant montre ses catégories par leur nom.**

### For developers

- `contacts` 2.10.0, `minCore` unchanged, no migration. `book.resolveCategories` and `book.findOrCreateByAccount` (one `withLock`); `contact.book` service results are unchanged (`categories` labels are added by the MCP tools only). `contact_create` and `contact_update` take `categories` (`contact_update` also `addCategories`); results carry `contact` with `categories: [{ id, label }]`.
- Tests: `tests/contacts-mcp-categories.test.mjs` (new); version assertions updated.
