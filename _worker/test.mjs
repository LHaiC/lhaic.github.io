import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const endpoint = new URL(process.argv[2]);
const client = new Client({ name: 'openhai-check', version: '1' });
await client.connect(new StreamableHTTPClientTransport(endpoint));
try {
  const { tools } = await client.listTools();
  assert.equal(tools.length, 6);
  assert(tools.every(t => t.annotations.readOnlyHint));
  async function call(name, args = {}) {
    const start = performance.now();
    const r = await client.callTool({ name, arguments: args });
    assert(!r.isError, JSON.stringify(r.content));
    console.log(name, Math.round(performance.now()-start), 'ms');
    return r.structuredContent;
  }
  const profile = await call('get_profile');
  const contact = await call('get_contact');
  assert.equal(profile.name, contact.name);
  const papers = await call('search_publications', { query:'static timing analysis', year:2027, author:profile.name, venue:'DATE' });
  assert(papers.count>0);
  const id = papers.publications[0].id;
  const paper = await call('get_publication',{id});
  assert.equal((await call('get_bibtex',{id})).bibtex, paper.bibtex);
  assert.equal((await call('search_publications',{year:1900})).count,0);
  assert((await client.callTool({name:'get_publication',arguments:{id:'missing'}})).isError);
  assert((await call('ask_hai',{prompt:'What do you run on?'})).text.includes('Salmon'));
} finally {
  await client.close();
}
