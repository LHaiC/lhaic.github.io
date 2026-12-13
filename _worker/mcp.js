import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { complete, profilePath, readSite } from '../openhai/completion.js';

const term = z.string().trim().min(1).max(400);
const paperId = { id: term.describe('Exact ID from search_publications') };

export async function handleMcp(req, origin) {
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  const caller = req.headers.get('Origin');
  if (caller && caller !== origin && caller !== new URL(req.url).origin) return new Response(null, { status: 403 });

  const server = new McpServer({ name: 'openhai', version: '1.0.0' });
  function register(name, description, inputSchema, run) {
    server.registerTool(name, { description, inputSchema, annotations: { readOnlyHint: true } }, async args => {
      const result = await run(args);
      return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result };
    });
  }
  async function papers() {
    return (await readSite(origin, '/api/publications.json')).publications;
  }
  async function lookup(id) {
    const paper = (await papers()).find(item => item.id === id);
    if (!paper) throw new Error('Unknown publication ID. Use search_publications first.');
    return paper;
  }

  register('get_profile', 'Public academic profile, education and research interests.', {}, async () => {
    const { name, name_zh, bio, employer, school, degree, research, programming, profiles, url } = await readSite(origin, profilePath);
    return { name, name_zh, bio, employer, school, degree, research, programming, profiles, url, cv: new URL('/cv/', origin).href };
  });
  register('get_contact', 'Public email, GitHub and research access. Does not send email.', {}, async () => {
    const { name, email, profiles } = await readSite(origin, profilePath);
    return { name, email: email.personal, github: profiles.github, access: new URL('/openhai/#access', origin).href };
  });
  register('search_publications', 'List papers matching all supplied filters. Query searches title, abstract, venue and authors.', {
    query: term.optional(), author: term.optional(), venue: term.optional(), year: z.number().int().optional()
  }, async ({query, author, venue, year}) => {
    const words = query ? query.toLowerCase().split(/\s+/) : [];
    const publications = [];
    for (const {abstract, bibtex, ...paper} of await papers()) {
      if (year !== undefined && Number(paper.year) !== year) continue;
      if (author && !paper.authors.some(a => a.toLowerCase().includes(author.toLowerCase()))) continue;
      const conference = [paper.venue, paper.venue_short].join(' ').toLowerCase();
      if (venue && !conference.includes(venue.toLowerCase())) continue;
      const text = [paper.title, abstract, conference, ...paper.authors].join(' ').toLowerCase();
      if (words.every(word => text.includes(word))) publications.push(paper);
    }
    return { count: publications.length, publications };
  });
  register('get_publication', 'Get a full paper record including abstract and available DOI and PDF links.', paperId, ({id}) => lookup(id));
  register('get_bibtex', 'Get the official site BibTeX entry for a paper.', paperId, async ({id}) => {
    const { bibtex, url } = await lookup(id);
    return { id, bibtex, url };
  });
  register('ask_hai', 'Ask the HAI-0.1 persona a short question. Use dedicated profile and publication tools for facts.', { prompt: term }, async ({prompt}) => {
    const result = await complete({prompt}, origin);
    return { text: result.choices[0].text, source: result.source };
  });

  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(req);
}
