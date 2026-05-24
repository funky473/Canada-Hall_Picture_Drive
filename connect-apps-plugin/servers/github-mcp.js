#!/usr/bin/env node
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';

const TOKEN = process.env.GITHUB_TOKEN;
const BASE  = 'https://api.github.com';

async function ghFetch(path, params = {}) {
  const url = new URL(BASE + path);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, String(v)));
  const res = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(TOKEN && { Authorization: `Bearer ${TOKEN}` }),
    },
  });
  if (!res.ok) throw new Error(`GitHub ${res.status}: ${await res.text()}`);
  return res.json();
}

const TOOLS = [
  {
    name: 'search_repos',
    description: 'Search GitHub repositories by keyword, language, or topic',
    inputSchema: {
      type: 'object',
      properties: {
        query:    { type: 'string', description: 'Search terms (e.g. "firebase react", "user:octocat")' },
        language: { type: 'string', description: 'Filter by language, e.g. "javascript"' },
        limit:    { type: 'number', description: 'Max results (default 10, max 30)' },
      },
      required: ['query'],
    },
  },
  {
    name: 'list_issues',
    description: 'List issues for a GitHub repository',
    inputSchema: {
      type: 'object',
      properties: {
        owner: { type: 'string', description: 'Repo owner (user or org)' },
        repo:  { type: 'string', description: 'Repository name' },
        state: { type: 'string', enum: ['open', 'closed', 'all'], description: 'Issue state (default: open)' },
        limit: { type: 'number', description: 'Max results (default 20)' },
      },
      required: ['owner', 'repo'],
    },
  },
  {
    name: 'list_pull_requests',
    description: 'List pull requests for a GitHub repository',
    inputSchema: {
      type: 'object',
      properties: {
        owner: { type: 'string' },
        repo:  { type: 'string' },
        state: { type: 'string', enum: ['open', 'closed', 'all'], description: 'PR state (default: open)' },
        limit: { type: 'number', description: 'Max results (default 20)' },
      },
      required: ['owner', 'repo'],
    },
  },
  {
    name: 'get_file',
    description: 'Get the raw contents of a file from a GitHub repository',
    inputSchema: {
      type: 'object',
      properties: {
        owner:  { type: 'string' },
        repo:   { type: 'string' },
        path:   { type: 'string', description: 'File path in repo, e.g. "src/App.jsx"' },
        branch: { type: 'string', description: 'Branch name (default: main)' },
      },
      required: ['owner', 'repo', 'path'],
    },
  },
];

async function handleTool(name, args) {
  switch (name) {
    case 'search_repos': {
      let q = args.query;
      if (args.language) q += ` language:${args.language}`;
      const data = await ghFetch('/search/repositories', { q, per_page: Math.min(args.limit ?? 10, 30), sort: 'stars' });
      return JSON.stringify(data.items.map(r => ({
        repo:        r.full_name,
        description: r.description,
        stars:       r.stargazers_count,
        language:    r.language,
        url:         r.html_url,
      })), null, 2);
    }

    case 'list_issues': {
      const items = await ghFetch(`/repos/${args.owner}/${args.repo}/issues`, {
        state: args.state ?? 'open', per_page: Math.min(args.limit ?? 20, 50),
      });
      return JSON.stringify(items.map(i => ({
        number: i.number, title: i.title, state: i.state,
        labels: i.labels.map(l => l.name), url: i.html_url,
      })), null, 2);
    }

    case 'list_pull_requests': {
      const items = await ghFetch(`/repos/${args.owner}/${args.repo}/pulls`, {
        state: args.state ?? 'open', per_page: Math.min(args.limit ?? 20, 50),
      });
      return JSON.stringify(items.map(p => ({
        number: p.number, title: p.title, state: p.state,
        author: p.user.login, url: p.html_url,
      })), null, 2);
    }

    case 'get_file': {
      const data = await ghFetch(`/repos/${args.owner}/${args.repo}/contents/${args.path}`, {
        ref: args.branch ?? 'main',
      });
      return data.encoding === 'base64'
        ? Buffer.from(data.content, 'base64').toString('utf-8')
        : data.content;
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

const server = new Server(
  { name: 'github', version: '1.0.0' },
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
