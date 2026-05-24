#!/usr/bin/env node
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';

const PROJECT = process.env.FIREBASE_PROJECT_ID;
const API_KEY = process.env.FIREBASE_API_KEY;
const FS_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const ST_BASE = `https://firebasestorage.googleapis.com/v0/b/${PROJECT}.appspot.com/o`;

// ── Firestore helpers ─────────────────────────────────────────────────────────

async function fsGet(docPath, params = {}) {
  const url = new URL(`${FS_BASE}/${docPath}`);
  url.searchParams.set('key', API_KEY);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, String(v)));
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Firestore ${res.status}: ${await res.text()}`);
  return res.json();
}

async function fsPatch(docPath, fields) {
  const url = new URL(`${FS_BASE}/${docPath}`);
  url.searchParams.set('key', API_KEY);
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: toFsFields(fields) }),
  });
  if (!res.ok) throw new Error(`Firestore ${res.status}: ${await res.text()}`);
  return res.json();
}

async function fsDelete(docPath) {
  const url = new URL(`${FS_BASE}/${docPath}`);
  url.searchParams.set('key', API_KEY);
  const res = await fetch(url, { method: 'DELETE' });
  if (!res.ok) throw new Error(`Firestore ${res.status}: ${await res.text()}`);
  return 'Deleted successfully';
}

function fromFsValue(v) {
  if ('stringValue'  in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue'  in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue'    in v) return null;
  if ('mapValue'     in v) return fromFsFields(v.mapValue.fields ?? {});
  if ('arrayValue'   in v) return (v.arrayValue.values ?? []).map(fromFsValue);
  return v;
}

function fromFsFields(fields) {
  return Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, fromFsValue(v)]));
}

function toFsValue(v) {
  if (v === null)             return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number')  return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string')  return { stringValue: v };
  if (Array.isArray(v))       return { arrayValue: { values: v.map(toFsValue) } };
  if (typeof v === 'object')  return { mapValue: { fields: toFsFields(v) } };
  return { stringValue: String(v) };
}

function toFsFields(obj) {
  return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, toFsValue(v)]));
}

// ── Tool definitions ──────────────────────────────────────────────────────────

const TOOLS = [
  {
    name: 'list_documents',
    description: 'List documents in a Firestore collection',
    inputSchema: {
      type: 'object',
      properties: {
        collection: { type: 'string', description: 'Collection path, e.g. "users" or "events/2026/photos"' },
        limit:      { type: 'number', description: 'Max documents to return (default 20)' },
      },
      required: ['collection'],
    },
  },
  {
    name: 'get_document',
    description: 'Get a specific Firestore document by its path',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Document path, e.g. "users/abc123"' },
      },
      required: ['path'],
    },
  },
  {
    name: 'set_document',
    description: 'Create or update (merge) a Firestore document',
    inputSchema: {
      type: 'object',
      properties: {
        path:   { type: 'string', description: 'Document path, e.g. "users/abc123"' },
        fields: { type: 'object', description: 'Key-value data to write' },
      },
      required: ['path', 'fields'],
    },
  },
  {
    name: 'delete_document',
    description: 'Permanently delete a Firestore document',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Document path, e.g. "users/abc123"' },
      },
      required: ['path'],
    },
  },
  {
    name: 'list_storage',
    description: 'List files in Firebase Storage',
    inputSchema: {
      type: 'object',
      properties: {
        prefix: { type: 'string', description: 'Folder prefix to filter by, e.g. "uploads/"' },
        limit:  { type: 'number', description: 'Max files to return (default 50)' },
      },
    },
  },
];

// ── Tool handlers ─────────────────────────────────────────────────────────────

async function handleTool(name, args) {
  switch (name) {
    case 'list_documents': {
      const data = await fsGet(args.collection, { pageSize: args.limit ?? 20 });
      const docs = (data.documents ?? []).map(d => ({
        id:     d.name.split('/').pop(),
        fields: fromFsFields(d.fields ?? {}),
      }));
      return JSON.stringify(docs, null, 2);
    }

    case 'get_document': {
      const doc = await fsGet(args.path);
      return JSON.stringify({
        id:     doc.name.split('/').pop(),
        fields: fromFsFields(doc.fields ?? {}),
      }, null, 2);
    }

    case 'set_document': {
      const result = await fsPatch(args.path, args.fields);
      return `Document written: ${result.name}`;
    }

    case 'delete_document':
      return await fsDelete(args.path);

    case 'list_storage': {
      const url = new URL(ST_BASE);
      url.searchParams.set('key', API_KEY);
      if (args.prefix) url.searchParams.set('prefix', args.prefix);
      url.searchParams.set('maxResults', String(args.limit ?? 50));
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Storage ${res.status}: ${await res.text()}`);
      const data = await res.json();
      return JSON.stringify((data.items ?? []).map(f => ({
        name:        f.name,
        contentType: f.contentType,
        size:        f.size,
        updated:     f.updated,
      })), null, 2);
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

// ── Server ────────────────────────────────────────────────────────────────────

const server = new Server(
  { name: 'firebase', version: '1.0.0' },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  try {
    const text = await handleTool(req.params.name, req.params.arguments ?? {});
    return { content: [{ type: 'text', text }] };
  } catch (err) {
    return { content: [{ type: 'text', text: `Error: ${err.message}` }], isError: true };
  }
});

await server.connect(new StdioServerTransport());
