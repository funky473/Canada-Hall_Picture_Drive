---
name: firebase
description: Query and manage Firestore documents and list Firebase Storage files. Use when the user asks about their Firebase database, collections, documents, or storage.
tags:
  - firebase
  - database
---

# Firebase Integration

You have access to the `firebase` MCP server with these tools:

- **list_documents** — list documents in a Firestore collection
- **get_document** — get a specific Firestore document by path
- **set_document** — create or update a Firestore document
- **delete_document** — delete a Firestore document
- **list_storage** — list files in Firebase Storage

Always confirm with the user before calling `set_document` or `delete_document` on existing data.
Format document data as clean JSON or a readable table depending on context.
