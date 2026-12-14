import { handleMcp } from './mcp.js';
import weights from '../openhai/models/subword-v2.bin';
import { ParameterError } from '../openhai/sampling.js';
import { installModel, SiteDataError, complete, modelsPath, profilePath, readSite } from '../openhai/completion.js';

installModel(weights);

const headers = { 'Cache-Control': 'no-store' };
const reply = (body, status = 200) => Response.json(body, { status, headers });
const error = (message, status = 400) => reply({ error: { message } }, status);

async function serve(data) {
  try {
    return reply(await data);
  } catch (reason) {
    if (reason instanceof ParameterError) return error(reason.message);
    if (reason instanceof SiteDataError) return error('Site data unavailable', 502);
    throw reason;
  }
}

export default {
  async fetch(req, { SITE_ORIGIN }) {
    const path = new URL(req.url).pathname;
    if (path === '/mcp') return handleMcp(req, SITE_ORIGIN);
    if (req.method === 'GET' && path === '/v1/models') return serve(readSite(SITE_ORIGIN, modelsPath));
    if (req.method === 'GET' && path === '/v1/profile') return serve(readSite(SITE_ORIGIN, profilePath));
    const chat = path === '/v1/chat/completions';
    if (req.method !== 'POST' || !(chat || path === '/v1/completions')) return error('Endpoint not found', 404);

    const raw = await req.text();
    if (raw.length > 16000) return error('Request too large', 413);
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return error('Invalid JSON');
    }
    if (body?.model !== 'hai-0.1' || (body.stream !== undefined && body.stream !== false)) {
      return error('Use model hai-0.1 and stream false');
    }
    return serve(complete(body, SITE_ORIGIN, chat));
  }
};
